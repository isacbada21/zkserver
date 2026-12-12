import fs from "node:fs";
import os from "node:os";
import { execFile, execFileSync, spawnSync } from "node:child_process";
import type {
  BatteryInfo,
  DiskInfo,
  KillProcessResult,
  ProcessInfo,
  ServiceAction,
  ServiceControlResult,
  ServiceInfo,
  ServiceStartupType,
  SystemMetrics,
} from "@zkshared";
import { ProcessControlError, ServiceControlError, type SystemProvider } from "./types.js";
import { assertServiceControllable } from "../core/services-control.js";
import { assertKillable } from "../core/process-guard.js";

/**
 * Provider Windows REAL (Ciclo 1) — sem dependências novas:
 * - CPU/RAM/uptime/host/SO: node:os (delta de `cpus().times` p/ CPU)
 * - Discos: fs.statfs nas raízes existentes (C:, D:, ...)
 * - Rede: `netstat -e` (totais cumulativos -> delta, como /proc/net/dev no Linux)
 * - Bateria: CIM Win32_Battery via PowerShell, cache de 60s com refresh assíncrono
 * - Temperaturas: Windows genérico não expõe sensor -> [] (indisponível, nunca inventado)
 * Serviços reais entram no Ciclo 2; por ora listServices() retorna [].
 */

export interface CpuTimesLike {
  user: number;
  nice: number;
  sys: number;
  idle: number;
  irq: number;
}

/** Percentual de CPU a partir de duas amostras de `os.cpus().times`. null = sem base de cálculo. */
export function cpuPercentFromTimes(prev: CpuTimesLike[], next: CpuTimesLike[]): number | null {
  if (prev.length === 0 || next.length === 0) return null;
  let dTotal = 0;
  let dIdle = 0;
  for (let i = 0; i < next.length; i++) {
    const n = next[i];
    const p = prev[i] ?? { user: 0, nice: 0, sys: 0, idle: 0, irq: 0 };
    const total = (c: CpuTimesLike) => c.user + c.nice + c.sys + c.idle + c.irq;
    dTotal += total(n) - total(p);
    dIdle += n.idle - p.idle;
  }
  if (dTotal <= 0) return null;
  return Math.max(0, Math.min(100, (1 - dIdle / dTotal) * 100));
}

/** Parseia os totais de `netstat -e` (funciona em PT-BR e EN: a linha "Bytes" tem os dois números). */
export function parseNetstatTotals(output: string): { rx: number; tx: number } | null {
  for (const line of output.split(/\r?\n/)) {
    if (!/^\s*bytes\b/i.test(line)) continue;
    const tokens = line.match(/\d[\d.,]*/g) ?? [];
    const [first, second] = tokens;
    if (!first || !second) return null;
    const rx = Number(first.replace(/[^\d]/g, ""));
    const tx = Number(second.replace(/[^\d]/g, ""));
    if (Number.isFinite(rx) && Number.isFinite(tx)) return { rx, tx };
    return null;
  }
  return null;
}

const BATTERY_STATUS_LABELS: Record<number, { label: string; charging: boolean }> = {
  1: { label: "Em descarga", charging: false },
  2: { label: "Na tomada", charging: true },
  3: { label: "Carregada", charging: true },
  4: { label: "Bateria fraca", charging: false },
  5: { label: "Bateria crítica", charging: false },
  6: { label: "Carregando", charging: true },
  7: { label: "Carregando", charging: true },
  8: { label: "Carregando", charging: true },
  9: { label: "Carregando", charging: true },
  10: { label: "Desconhecida", charging: false },
  11: { label: "Carga parcial", charging: false },
};

/** Parseia a saída "<percent>|<BatteryStatus>" do script CIM. Vazio/none -> null (sem bateria). */
export function parseBatteryOutput(text: string): BatteryInfo | null {
  const clean = text.trim();
  if (!clean || clean.toLowerCase() === "none") return null;
  const [pctRaw, codeRaw] = clean.split("|");
  const percent = Number(pctRaw);
  if (!Number.isFinite(percent) || percent < 0 || percent > 100) return null;
  const info = BATTERY_STATUS_LABELS[Number(codeRaw)] ?? { label: "Desconhecida", charging: false };
  return { percent: Math.round(percent), charging: info.charging, status: info.label };
}

export function diskPercent(used: number | null, total: number | null): number | null {
  if (used === null || total === null || total <= 0) return null;
  return (used / total) * 100;
}

const WIN32_SERVICES_PS =
  "$s=@(Get-CimInstance Win32_Service -ErrorAction Stop | Select-Object Name,DisplayName,State,StartMode,ProcessId); " +
  "ConvertTo-Json -InputObject $s -Compress -Depth 3";

/** Mapeia a saída JSON do CIM (Win32_Service) para o contrato padronizado. */
export function parseWin32Services(jsonText: string): ServiceInfo[] {
  const parsed: unknown = JSON.parse(jsonText.replace(/^﻿/, ""));
  const rows = (Array.isArray(parsed) ? parsed : [parsed]) as Array<Record<string, unknown>>;
  const stateMap: Record<string, ServiceInfo["state"]> = { Running: "running", Stopped: "stopped" };
  const startMap: Record<string, NonNullable<ServiceInfo["startMode"]>> = {
    Auto: "automatic",
    Manual: "manual",
    Disabled: "disabled",
  };
  const out: ServiceInfo[] = [];
  for (const r of rows) {
    if (typeof r.Name !== "string" || r.Name.length === 0) continue;
    const pidRaw = Number(r.ProcessId);
    out.push({
      name: r.Name,
      description: typeof r.DisplayName === "string" && r.DisplayName ? r.DisplayName : r.Name,
      state: stateMap[String(r.State ?? "")] ?? "unknown",
      startMode: startMap[String(r.StartMode ?? "")] ?? "unknown",
      pid: Number.isFinite(pidRaw) && pidRaw > 0 ? Math.round(pidRaw) : null,
    });
  }
  return out;
}

function spawnSyncSafe(command: string, args: string[]): { ok: boolean; detail: string } {
  const r = spawnSync(command, args, { encoding: "utf8", timeout: 15000, windowsHide: true });
  if (r.error) return { ok: false, detail: r.error.message };
  const text = `${r.stdout ?? ""}\n${r.stderr ?? ""}`.trim();
  if (r.status === 0 && !/ERROR:/i.test(text)) return { ok: true, detail: text };
  return { ok: false, detail: text || `exit ${String(r.status)}` };
}

/** Classifica o erro do SCM/PowerShell (EN+PT) para mapear o status HTTP correto. */
export function serviceErrorKind(detail: string): "permission" | "not-found" | "generic" {
  if (/access is denied|access denied|acesso negado|administrator|administrador|elevat|permission|permiss|poss.vel (abrir|iniciar|interromper|configurar)|cannot open/i.test(detail)) {
    return "permission";
  }
  if (/not found|does not exist|no such|n.o foi encontrado|n.o existe/i.test(detail)) return "not-found";
  return "generic";
}

function errorDetail(err: unknown): string {
  const e = err as { stdout?: unknown; stderr?: unknown; message?: string };
  const text = [e?.stdout, e?.stderr].filter(Boolean).map(String).join("\n").trim();
  return (text || e?.message || "erro desconhecido").split(/\r?\n/).filter(Boolean).slice(0, 3).join(" | ").slice(0, 400);
}

export interface ProcSnap {
  pid: number;
  name: string;
  cpuSeconds: number | null;
  memBytes: number | null;
}

/** Parseia a saída JSON de `Get-Process | Select Id,ProcessName,CPU,WorkingSet64`. */
export function parseWin32Processes(jsonText: string): ProcSnap[] {
  const parsed: unknown = JSON.parse(jsonText.replace(/^﻿/, ""));
  const rows = (Array.isArray(parsed) ? parsed : [parsed]) as Array<Record<string, unknown>>;
  const out: ProcSnap[] = [];
  for (const r of rows) {
    const pid = Number(r.Id);
    if (!Number.isInteger(pid) || pid <= 0) continue;
    const cpu = Number(r.CPU);
    const mem = Number(r.WorkingSet64);
    out.push({
      pid,
      name: typeof r.ProcessName === "string" && r.ProcessName ? r.ProcessName : `pid-${pid}`,
      cpuSeconds: Number.isFinite(cpu) ? cpu : null,
      memBytes: Number.isFinite(mem) && mem >= 0 ? mem : null,
    });
  }
  return out;
}

/** % da capacidade total: delta de CPU (s) / intervalo (s) / nº de threads lógicas. */
export function processCpuPercent(
  prevSeconds: number | null,
  currSeconds: number | null,
  dtSec: number,
  cores: number,
): number | null {
  if (prevSeconds === null || currSeconds === null || dtSec <= 0 || cores <= 0) return null;
  const delta = currSeconds - prevSeconds;
  if (delta < 0) return null;
  return Math.max(0, Math.min(100, (delta / dtSec / cores) * 100));
}

const WIN32_PROCESSES_PS =
  "$p=@(Get-Process -ErrorAction SilentlyContinue | Select-Object Id,ProcessName,CPU,WorkingSet64); " +
  "ConvertTo-Json -InputObject $p -Compress -Depth 3";

const BATTERY_PS =
  '$b = Get-CimInstance Win32_Battery -ErrorAction SilentlyContinue | Select-Object -First 1; ' +
  'if ($b) { Write-Output "$($b.EstimatedChargeRemaining)|$($b.BatteryStatus)" }';

export class WindowsProvider implements SystemProvider {
  readonly source = "windows" as const;
  private prevCpuTimes: CpuTimesLike[] = [];
  private prevNet: { rx: number; tx: number; at: number } | null = null;
  private disksCache: DiskInfo[] | null = null;
  private disksCheckedAt = 0;
  private batteryCache: BatteryInfo | null = null;
  private batteryCheckedAt = 0;
  private batteryRefreshInFlight = false;
  private servicesCache: { at: number; list: ServiceInfo[] } | null = null;
  private prevProcCpu = new Map<number, number>();
  private prevProcAt: number | null = null;

  getMetrics(): SystemMetrics {
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = Math.max(0, totalMem - freeMem);
    const disks = this.readDisks();
    const systemDrive = `${process.env.SystemDrive ?? "C:"}\\`;
    const primary =
      disks.find((d) => d.mount.toLowerCase() === systemDrive.toLowerCase()) ??
      disks[0] ?? { mount: systemDrive, totalBytes: null, usedBytes: null, freeBytes: null, percent: null };
    const nextCpuTimes = os.cpus().map((c) => c.times);
    const cpuPercent = cpuPercentFromTimes(this.prevCpuTimes, nextCpuTimes);
    this.prevCpuTimes = nextCpuTimes;
    this.maybeRefreshBattery();

    return {
      timestamp: new Date().toISOString(),
      source: this.source,
      host: {
        hostname: os.hostname(),
        os: os.type() === "Windows_NT" ? "Windows" : os.type(),
        osVersion: os.version() || os.release(),
        arch: os.arch(),
      },
      cpu: { percent: cpuPercent, cores: nextCpuTimes.length, loadAvg: [null, null, null] },
      memory: {
        totalBytes: totalMem,
        usedBytes: usedMem,
        freeBytes: freeMem,
        percent: totalMem > 0 ? (usedMem / totalMem) * 100 : null,
      },
      temps: [],
      storage: primary,
      disks,
      network: this.network(),
      uptimeSec: Math.floor(os.uptime()),
      battery: this.batteryCache,
    };
  }

  /** Serviços reais via CIM (cache de 15s — a consulta leva ~1-3s). */
  listServices(force = false): ServiceInfo[] {
    if (!force && this.servicesCache && Date.now() - this.servicesCache.at < 15_000) {
      return this.servicesCache.list;
    }
    try {
      const out = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", WIN32_SERVICES_PS], {
        encoding: "utf8",
        timeout: 15000,
        windowsHide: true,
      });
      const list = parseWin32Services(out);
      this.servicesCache = { at: Date.now(), list };
      return list;
    } catch {
      return this.servicesCache?.list ?? [];
    }
  }

  controlService(rawName: string, action: ServiceAction, startupType?: ServiceStartupType): ServiceControlResult {
    const name = assertServiceControllable(this.source, rawName, action);
    const found = this.listServices(true).find((s) => s.name.toLowerCase() === name.toLowerCase());
    if (!found) throw new ServiceControlError(404, `Serviço não encontrado: "${name}"`);

    const verbs: Record<ServiceAction, string> = {
      start: "iniciar",
      stop: "parar",
      restart: "reiniciar",
      "set-startup": "alterar a inicialização de",
    };
    let script: string;
    const env: NodeJS.ProcessEnv = { ...process.env, ZK_SVC_NAME: found.name };
    switch (action) {
      case "start":
        script = "Start-Service -Name $env:ZK_SVC_NAME -ErrorAction Stop";
        break;
      case "stop":
        script = "Stop-Service -Name $env:ZK_SVC_NAME -Force -ErrorAction Stop";
        break;
      case "restart":
        script = "Restart-Service -Name $env:ZK_SVC_NAME -Force -ErrorAction Stop";
        break;
      case "set-startup": {
        const map: Record<ServiceStartupType, string> = { automatic: "Automatic", manual: "Manual", disabled: "Disabled" };
        if (!startupType || !(startupType in map)) {
          throw new ServiceControlError(400, "startupType deve ser automatic, manual ou disabled");
        }
        env.ZK_SVC_STARTUP = map[startupType];
        script = "Set-Service -Name $env:ZK_SVC_NAME -StartupType $env:ZK_SVC_STARTUP -ErrorAction Stop";
        break;
      }
    }

    try {
      execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
        encoding: "utf8",
        timeout: 30000,
        windowsHide: true,
        env,
      });
    } catch (err) {
      const detail = errorDetail(err);
      const kind = serviceErrorKind(detail);
      if (kind === "permission") {
        throw new ServiceControlError(
          403,
          `Permissão negada ao ${verbs[action]} "${found.name}". Rode o ZKSERVER como administrador para controlar serviços do Windows.`,
        );
      }
      if (kind === "not-found") throw new ServiceControlError(404, `Serviço não encontrado: "${name}".`);
      throw new ServiceControlError(500, `Falha ao ${verbs[action]} "${found.name}": ${detail}`);
    }

    this.servicesCache = null;
    const after = this.listServices(true).find((s) => s.name.toLowerCase() === found.name.toLowerCase());
    const messages: Record<ServiceAction, string> = {
      start: `Serviço "${found.name}" iniciado.`,
      stop: `Serviço "${found.name}" parado.`,
      restart: `Serviço "${found.name}" reiniciado.`,
      "set-startup": `Inicialização de "${found.name}" definida como ${startupType}.`,
    };
    return { name: found.name, action, state: after?.state ?? "unknown", startMode: after?.startMode, message: messages[action] };
  }

  getProcesses(limit = 200): ProcessInfo[] {
    let snaps: ProcSnap[] = [];
    try {
      const out = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", WIN32_PROCESSES_PS], {
        encoding: "utf8",
        timeout: 15000,
        windowsHide: true,
        maxBuffer: 16 * 1024 * 1024,
      });
      snaps = parseWin32Processes(out);
    } catch {
      return [];
    }
    const now = Date.now();
    const dtSec = this.prevProcAt === null ? 0 : (now - this.prevProcAt) / 1000;
    const cores = Math.max(1, os.cpus().length);
    const totalMem = os.totalmem();
    const list: ProcessInfo[] = snaps.map((s) => ({
      pid: s.pid,
      name: s.name,
      cpuPercent: processCpuPercent(this.prevProcCpu.get(s.pid) ?? null, s.cpuSeconds, dtSec, cores),
      memPercent: s.memBytes !== null && totalMem > 0 ? (s.memBytes / totalMem) * 100 : null,
      memBytes: s.memBytes,
      state: "unknown",
    }));
    const next = new Map<number, number>();
    for (const s of snaps) if (s.cpuSeconds !== null) next.set(s.pid, s.cpuSeconds);
    this.prevProcCpu = next;
    this.prevProcAt = now;
    list.sort((a, b) => (b.cpuPercent ?? -1) - (a.cpuPercent ?? -1) || (b.memBytes ?? 0) - (a.memBytes ?? 0));
    const safeLimit = Math.max(1, Math.min(1000, Math.floor(limit) || 200));
    return list.slice(0, safeLimit);
  }

  killProcess(pid: number): KillProcessResult {
    const found = this.getProcesses(1000).find((p) => p.pid === pid);
    if (!found) throw new ProcessControlError(404, `Processo não encontrado: PID ${pid}`);
    assertKillable({ pid, name: found.name, source: "windows", selfPid: process.pid });

    const attempts: string[][] = [
      ["taskkill", "/PID", String(pid)],
      ["taskkill", "/PID", String(pid), "/F"],
    ];
    let lastDetail = "";
    for (const [cmd, ...args] of attempts) {
      const r = spawnSyncSafe(cmd, args);
      if (r.ok) {
        return { pid, name: found.name, message: `Processo "${found.name}" (PID ${pid}) encerrado.` };
      }
      lastDetail = r.detail;
    }
    if (/acesso negado|access is denied|permission|permiss/i.test(lastDetail)) {
      throw new ProcessControlError(403, `Permissão negada para encerrar "${found.name}" (PID ${pid}). Rode o ZKSERVER como administrador.`);
    }
    if (/not found|n.o (?:foi )?encontrado/i.test(lastDetail)) {
      throw new ProcessControlError(404, `Processo não encontrado: PID ${pid}`);
    }
    throw new ProcessControlError(500, `Falha ao encerrar "${found.name}" (PID ${pid}): ${lastDetail || "erro desconhecido"}`);
  }

  private readDisks(): DiskInfo[] {
    const now = Date.now();
    if (this.disksCache && now - this.disksCheckedAt < 60 * 60 * 1000) return this.disksCache;
    const disks: DiskInfo[] = [];
    for (let code = 65; code <= 90; code++) {
      const mount = `${String.fromCharCode(code)}:\\`;
      try {
        const st = fs.statfsSync(mount);
        const total = Number(st.blocks) * st.bsize;
        const free = Number(st.bavail) * st.bsize;
        if (total <= 0) continue;
        const used = Math.max(0, total - free);
        disks.push({ mount, totalBytes: total, usedBytes: used, freeBytes: free, percent: diskPercent(used, total) });
      } catch {
        // letra sem unidade/drive inacessível: simplesmente não existe no sistema
      }
    }
    this.disksCache = disks;
    this.disksCheckedAt = now;
    return disks;
  }

  private network(): SystemMetrics["network"] {
    let totals: { rx: number; tx: number } | null = null;
    try {
      const out = execFileSync("netstat", ["-e"], { encoding: "utf8", timeout: 2000, windowsHide: true });
      totals = parseNetstatTotals(out);
    } catch {
      totals = null;
    }
    if (!totals) return { rxBytesPerSec: null, txBytesPerSec: null, interfaces: [] };
    const now = Date.now();
    const prev = this.prevNet;
    this.prevNet = { ...totals, at: now };
    if (!prev) {
      return {
        rxBytesPerSec: null,
        txBytesPerSec: null,
        interfaces: [{ name: "all (netstat -e)", rxBytesPerSec: null, txBytesPerSec: null }],
      };
    }
    const dt = (now - prev.at) / 1000;
    if (dt <= 0) return { rxBytesPerSec: null, txBytesPerSec: null, interfaces: [] };
    const rxRate = Math.max(0, (totals.rx - prev.rx) / dt);
    const txRate = Math.max(0, (totals.tx - prev.tx) / dt);
    return {
      rxBytesPerSec: Math.round(rxRate),
      txBytesPerSec: Math.round(txRate),
      interfaces: [{ name: "all (netstat -e)", rxBytesPerSec: Math.round(rxRate), txBytesPerSec: Math.round(txRate) }],
    };
  }

  private maybeRefreshBattery(): void {
    if (this.batteryRefreshInFlight) return;
    if (Date.now() - this.batteryCheckedAt < 60_000) return;
    this.batteryRefreshInFlight = true;
    this.batteryCheckedAt = Date.now();
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", BATTERY_PS],
      { timeout: 8000, windowsHide: true },
      (err, stdout) => {
        this.batteryRefreshInFlight = false;
        if (!err) this.batteryCache = parseBatteryOutput(stdout.toString());
      },
    );
  }
}
