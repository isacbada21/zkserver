import fs from "node:fs";
import path from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import type {
  ApplicationLogLine,
  ApplicationRecord,
  ApplicationRuntime,
} from "@zkshared";
import { config } from "../config.js";

/**
 * Supervisor de aplicações (Application Manager Fase 2).
 * Execução controlada: spawn com argv (shell:false), cwd preso à raiz gerenciada,
 * logs em cauda de memória por app. Nada de shell livre, nada de PATH adivinhado:
 * o executável vem do cadastro (validado na Fase 1).
 */

export class AppRunnerError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "AppRunnerError";
  }
}

interface RunningEntry {
  child: ChildProcess;
  pid: number;
  startedAt: Date;
  exitPromise: Promise<{ code: number | null; signal: NodeJS.Signals | null }>;
}

interface LastExit {
  code: number | null;
  signal: string | null;
  at: Date;
}

const MAX_LOG_LINES = 500;
const STOP_GRACE_MS = 5000;
/** Backoff do reinício automático: 1s, 2s, 4s… limitado a 30s. */
const RESTART_BASE_MS = 1000;
const RESTART_MAX_MS = 30_000;
/** Depois deste tempo rodando, a contagem de tentativas de reinício zera. */
const RESTART_RESET_MS = 60_000;
/** Após N reinícios seguidos com falha, desiste (evita loop de crash no telefone). */
const RESTART_MAX_ATTEMPTS = 10;

export class AppRunner {
  private running = new Map<number, RunningEntry>();
  private logs = new Map<number, ApplicationLogLine[]>();
  private lastExit = new Map<number, LastExit>();
  private everStarted = new Set<number>();
  /** Registro mais recente por app, necessário para reiniciar com a mesma config. */
  private records = new Map<number, ApplicationRecord>();
  /** Apps parados pelo usuário: nunca reiniciar automaticamente. */
  private stopping = new Set<number>();
  private restartTimers = new Map<number, ReturnType<typeof setTimeout>>();
  private restartAttempts = new Map<number, number>();

  start(record: ApplicationRecord, fromRestart = false): { pid: number; startedAt: Date } {
    if (this.running.has(record.id)) {
      throw new AppRunnerError(409, `Aplicação "${record.name}" já está em execução`);
    }
    if (!record.executable) {
      throw new AppRunnerError(400, `Aplicação "${record.name}" não tem executável cadastrado — cadastre o comando para executar`);
    }
    if (/\.(bat|cmd)$/i.test(record.executable)) {
      throw new AppRunnerError(400, "Arquivos .bat/.cmd não são executados (segurança): cadastre node/python/java ou um .exe diretamente");
    }
    const cwd = this.resolveCwd(record);
    const extraEnv = this.extraEnv(record);

    // Reinício manual cancela reinício pendente e zera as tentativas.
    if (!fromRestart) this.restartAttempts.delete(record.id);
    this.stopping.delete(record.id);
    const pendente = this.restartTimers.get(record.id);
    if (pendente) {
      clearTimeout(pendente);
      this.restartTimers.delete(record.id);
    }
    this.records.set(record.id, record);
    const startedAt = new Date();

    const child = spawn(record.executable, record.args, {
      cwd,
      env: { ...process.env, ...extraEnv },
      shell: false,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });

    this.logs.set(record.id, []);

    // Listeners PRIMEIRO: spawn ENOENT emite 'error' assíncrono e, sem handler, derruba o servidor.
    let resolveExit!: (v: { code: number | null; signal: NodeJS.Signals | null }) => void;
    const exitPromise = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((res) => {
      resolveExit = res;
    });
    child.on("error", (err) => {
      this.everStarted.add(record.id);
      this.lastExit.set(record.id, { code: null, signal: null, at: new Date() });
      this.appendLog(record.id, "system", `erro no processo: ${err.message}`);
      resolveExit({ code: null, signal: null });
    });
    child.once("exit", (code, signal) => {
      this.running.delete(record.id);
      this.lastExit.set(record.id, { code, signal, at: new Date() });
      this.appendLog(record.id, "system", `encerrado code=${code ?? "?"} signal=${signal ?? "-"}`);
      resolveExit({ code, signal });
      this.maybeRestart(record.id, code, signal, startedAt);
    });

    if (child.pid === undefined) {
      throw new AppRunnerError(502, `Executável não encontrado ou não executável: "${record.executable}"`);
    }

    this.appendLog(record.id, "system", `iniciado pid=${child.pid} cmd=${record.executable} ${record.args.join(" ")}`.trim());
    this.everStarted.add(record.id);
    child.stdout?.on("data", (chunk: Buffer) => this.appendChunk(record.id, "stdout", chunk));
    child.stderr?.on("data", (chunk: Buffer) => this.appendChunk(record.id, "stderr", chunk));

    const entry: RunningEntry = { child, pid: child.pid, startedAt, exitPromise };
    this.running.set(record.id, entry);
    return { pid: child.pid, startedAt: entry.startedAt };
  }

  async stop(appId: number, name: string): Promise<void> {
    // Parada do usuário: cancela reinício pendente e impede reinício automático.
    this.stopping.add(appId);
    this.restartAttempts.delete(appId);
    const timer = this.restartTimers.get(appId);
    if (timer) {
      clearTimeout(timer);
      this.restartTimers.delete(appId);
    }
    const entry = this.running.get(appId);
    if (!entry) throw new AppRunnerError(404, `Aplicação "${name}" não está em execução`);
    entry.child.kill("SIGTERM");
    const exited = await Promise.race([
      entry.exitPromise.then(() => true),
      new Promise<false>((res) => setTimeout(() => res(false), STOP_GRACE_MS)),
    ]);
    if (!exited) {
      entry.child.kill("SIGKILL");
      await Promise.race([
        entry.exitPromise.then(() => true),
        new Promise((res) => setTimeout(() => res(false), 3000)),
      ]);
    }
  }

  /** Cancela reinício pendente e esquece o app (ex.: removido do cadastro). */
  cancel(appId: number): void {
    const timer = this.restartTimers.get(appId);
    if (timer) clearTimeout(timer);
    this.restartTimers.delete(appId);
    this.restartAttempts.delete(appId);
    this.records.delete(appId);
    this.stopping.delete(appId);
  }

  /**
   * Reinicia conforme a política do app (never / on-failure / always).
   * Parada pedida pelo usuário nunca reinicia. Backoff crescente até 30s e
   * desiste após RESTART_MAX_ATTEMPTS seguidos (o log diz o motivo).
   */
  private maybeRestart(appId: number, code: number | null, signal: NodeJS.Signals | null, startedAt: Date): void {
    const record = this.records.get(appId);
    if (!record || this.stopping.has(appId)) return;
    const cleanExit = code === 0;
    if (record.restartPolicy === "never") return;
    if (record.restartPolicy === "on-failure" && cleanExit) return;

    let attempts = this.restartAttempts.get(appId) ?? 0;
    // Se rodou bastante antes de cair, considera que o problema não é um loop.
    if (Date.now() - startedAt.getTime() >= RESTART_RESET_MS) attempts = 0;
    if (attempts >= RESTART_MAX_ATTEMPTS) {
      this.appendLog(appId, "system", `limite de ${RESTART_MAX_ATTEMPTS} reinícios seguidos atingido - desistindo (política ${record.restartPolicy})`);
      return;
    }
    attempts += 1;
    this.restartAttempts.set(appId, attempts);
    const delay = Math.min(RESTART_BASE_MS * 2 ** (attempts - 1), RESTART_MAX_MS);
    this.appendLog(appId, "system", `reiniciando em ${Math.round(delay / 1000)}s (política ${record.restartPolicy}, tentativa ${attempts})`);
    const timer = setTimeout(() => {
      this.restartTimers.delete(appId);
      if (this.stopping.has(appId) || this.running.has(appId)) return;
      try {
        this.start(record, true);
      } catch (err) {
        this.appendLog(appId, "system", `falha ao reiniciar: ${err instanceof Error ? err.message : String(err)}`);
      }
    }, delay);
    timer.unref?.();
    this.restartTimers.set(appId, timer);
  }

  async restart(record: ApplicationRecord): Promise<{ pid: number; startedAt: Date }> {
    if (this.running.has(record.id)) await this.stop(record.id, record.name);
    return this.start(record);
  }

  isRunning(appId: number): boolean {
    return this.running.has(appId);
  }

  snapshot(record: ApplicationRecord): ApplicationRuntime {
    const entry = this.running.get(record.id);
    const last = this.lastExit.get(record.id);
    if (entry) {
      return {
        state: "running",
        pid: entry.pid,
        startedAt: entry.startedAt.toISOString(),
        lastExitCode: last?.code ?? null,
        lastExitSignal: last?.signal ?? null,
        lastExitAt: last?.at.toISOString() ?? null,
      };
    }
    if (!this.everStarted.has(record.id)) {
      return { state: "registered", pid: null, startedAt: null, lastExitCode: null, lastExitSignal: null, lastExitAt: null };
    }
    const failed = last !== undefined && ((last.code !== null && last.code !== 0) || (last.signal !== null && last.signal !== "SIGTERM"));
    return {
      state: failed ? "failed" : "stopped",
      pid: null,
      startedAt: null,
      lastExitCode: last?.code ?? null,
      lastExitSignal: last?.signal ?? null,
      lastExitAt: last?.at.toISOString() ?? null,
    };
  }

  getLogs(appId: number, limit = 200): ApplicationLogLine[] {
    const lines = this.logs.get(appId) ?? [];
    const safe = Math.max(1, Math.min(500, Math.floor(limit) || 200));
    return lines.slice(-safe);
  }

  private resolveCwd(record: ApplicationRecord): string {
    const root = path.resolve(config.appsDir);
    const cwd = path.resolve(root, record.workingDir);
    if (cwd !== root && !cwd.startsWith(root + path.sep)) {
      throw new AppRunnerError(400, `Diretório de trabalho fora da raiz gerenciada: "${record.workingDir}"`);
    }
    if (!fs.existsSync(cwd) || !fs.statSync(cwd).isDirectory()) {
      throw new AppRunnerError(404, `Diretório de trabalho não existe: ${record.workingDir} (crie a pasta em data/applications)`);
    }
    return cwd;
  }

  private extraEnv(record: ApplicationRecord): Record<string, string> {
    const raw = record.config?.env;
    if (raw === undefined) return {};
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
      throw new AppRunnerError(400, "config.env deve ser um objeto de variáveis de ambiente");
    }
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(k)) throw new AppRunnerError(400, `Variável de ambiente inválida no cadastro: "${k}"`);
      if (typeof v !== "string" && typeof v !== "number" && typeof v !== "boolean") {
        throw new AppRunnerError(400, `Valor inválido para a variável "${k}" no cadastro`);
      }
      out[k] = String(v);
    }
    return out;
  }

  private appendChunk(appId: number, stream: "stdout" | "stderr", chunk: Buffer): void {
    for (const line of chunk.toString("utf8").split(/\r?\n/)) {
      if (line.length > 0) this.appendLog(appId, stream, line);
    }
  }

  private appendLog(appId: number, stream: ApplicationLogLine["stream"], text: string): void {
    const lines = this.logs.get(appId) ?? [];
    lines.push({ at: new Date().toISOString(), stream, text: text.slice(0, 2000) });
    if (lines.length > MAX_LOG_LINES) lines.splice(0, lines.length - MAX_LOG_LINES);
    this.logs.set(appId, lines);
  }
}

/** Instância única do processo servidor. */
export const appRunner = new AppRunner();

/** Anexa estado de execução (supervisor) ao registro persistido. */
export function withRuntime(record: ApplicationRecord): ApplicationRecord {
  const runtime = appRunner.snapshot(record);
  return { ...record, state: runtime.state, runtime };
}
