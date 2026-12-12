import fs from "node:fs";
import os from "node:os";
import { execFileSync } from "node:child_process";
import type {
  KillProcessResult,
  ProcessInfo,
  ProcessState,
  ServiceAction,
  ServiceControlResult,
  ServiceInfo,
  ServiceStartupType,
  SystemMetrics,
  TempReading,
} from "@zkshared";
import { ProcessControlError, ServiceControlError, type SystemProvider } from "./types.js";
import { assertServiceControllable } from "../core/services-control.js";
import { assertKillable } from "../core/process-guard.js";

/**
 * Provider Linux real (Arch Linux ARM no S21+ e qualquer distro).
 * Lê /proc e /sys — no t2s as zonas térmicas aparecem em /sys/class/thermal
 * (big/mid/little/g3d/isp/npu/cp — ver docs do projeto de referência).
 * CPU/rede usam delta entre leituras (instância com estado).
 */
export class LinuxProvider implements SystemProvider {
  readonly source = "linux" as const;
  private prevCpu: { total: number; idle: number } | null = null;
  private prevNet: { rx: number; tx: number; at: number } | null = null;

  getMetrics(): SystemMetrics {
    const mem = readMemInfo();
    const totalMem = mem.MemTotal * 1024;
    const avail = (mem.MemAvailable ?? mem.MemFree) * 1024;
    const usedMem = Math.max(0, totalMem - avail);
    const st = fs.statfsSync("/");
    const totalDisk = Number(st.blocks) * st.bsize;
    const freeDisk = Number(st.bfree) * st.bsize;
    const uptime = Number((readFile("/proc/uptime").split(/\s+/)[0] ?? "0")) || 0;
    const battery = readBattery();
    const diskPercent = totalDisk ? ((totalDisk - freeDisk) / totalDisk) * 100 : null;
    const rootDisk = { mount: "/", totalBytes: totalDisk, usedBytes: totalDisk - freeDisk, freeBytes: freeDisk, percent: diskPercent };
    return {
      timestamp: new Date().toISOString(),
      source: this.source,
      host: { hostname: os.hostname(), os: "Linux", osVersion: os.release(), arch: os.arch() },
      cpu: { percent: this.cpuPercent(), cores: Math.max(1, osCpus()), loadAvg: readLoadAvg() },
      memory: { totalBytes: totalMem, usedBytes: usedMem, freeBytes: avail, percent: totalMem ? (usedMem / totalMem) * 100 : null },
      temps: readTemps(),
      storage: rootDisk,
      disks: [rootDisk],
      network: this.network(),
      uptimeSec: Math.floor(uptime),
      battery: battery ?? null,
    };
  }

  listServices(): ServiceInfo[] {
    try {
      const out = execFileSync(
        "systemctl",
        ["show", "--all", "--type=service", "--property=Id,Description,ActiveState,SubState,UnitFileState,MainPID"],
        { encoding: "utf8", timeout: 5000 },
      );
      return parseSystemctlShow(out);
    } catch {
      return [];
    }
  }

  controlService(rawName: string, action: ServiceAction, startupType?: ServiceStartupType): ServiceControlResult {
    const name = assertServiceControllable(this.source, rawName, action);
    const unit = name.endsWith(".service") ? name : `${name}.service`;
    const found = this.listServices().find((s) => `${s.name}.service` === unit);
    if (!found) throw new ServiceControlError(404, `Serviço não encontrado: "${name}"`);

    let argv: string[];
    switch (action) {
      case "start":
      case "stop":
      case "restart":
        argv = [action, unit];
        break;
      case "set-startup":
        if (startupType === "automatic") argv = ["enable", unit];
        else if (startupType === "disabled") argv = ["disable", unit];
        else throw new ServiceControlError(400, "No systemd use automatic ou disabled para inicialização");
        break;
    }

    try {
      execFileSync("systemctl", argv, { encoding: "utf8", timeout: 30000 });
    } catch (err) {
      const detail = errorDetail(err);
      if (/not authorized|interactive authentication|access denied|permission|polkit/i.test(detail)) {
        throw new ServiceControlError(
          403,
          `Permissão negada ao ${action} "${found.name}": o systemd exige privilégio (sudo/polkit). Rode o ZKSERVER como root ou ajuste o polkit.`,
        );
      }
      if (/not found|no such|does not exist|invalid unit/i.test(detail)) {
        throw new ServiceControlError(404, `Serviço não encontrado: "${name}".`);
      }
      throw new ServiceControlError(500, `Falha ao ${action} "${found.name}": ${detail}`);
    }

    const after = this.showOne(unit);
    const messages: Record<ServiceAction, string> = {
      start: `Serviço "${found.name}" iniciado.`,
      stop: `Serviço "${found.name}" parado.`,
      restart: `Serviço "${found.name}" reiniciado.`,
      "set-startup": `Inicialização de "${found.name}" definida como ${startupType}.`,
    };
    return { name: found.name, action, state: after?.state ?? "unknown", startMode: after?.startMode, message: messages[action] };
  }

  private showOne(unit: string): ServiceInfo | undefined {
    try {
      const out = execFileSync(
        "systemctl",
        ["show", unit, "--property=Id,Description,ActiveState,SubState,UnitFileState,MainPID"],
        { encoding: "utf8", timeout: 5000 },
      );
      return parseSystemctlShow(out)[0];
    } catch {
      return undefined;
    }
  }

  getProcesses(limit = 200): ProcessInfo[] {
    let entries: string[] = [];
    try {
      entries = fs.readdirSync("/proc").filter((e) => /^\d+$/.test(e));
    } catch {
      return [];
    }
    const now = Date.now();
    const dtSec = this.prevProcAt === null ? 0 : (now - this.prevProcAt) / 1000;
    const cores = Math.max(1, osCpus());
    const totalMem = readMemInfo().MemTotal * 1024;
    const stateMap: Record<string, ProcessState> = { R: "running", S: "sleeping", Z: "zombie" };
    const nextTicks = new Map<number, number>();
    const list: ProcessInfo[] = [];
    for (const entry of entries) {
      const statText = readFile(`/proc/${entry}/stat`);
      if (!statText) continue;
      const parsed = parseProcStat(statText);
      if (!parsed) continue;
      const ticks = parsed.utimeTicks + parsed.stimeTicks;
      nextTicks.set(parsed.pid, ticks);
      const statm = readFile(`/proc/${entry}/statm`).split(/\s+/);
      const rssPages = Number(statm[1]);
      const memBytes = Number.isFinite(rssPages) ? rssPages * LINUX_PAGE_BYTES : null;
      list.push({
        pid: parsed.pid,
        name: parsed.name,
        cpuPercent: procCpuPercent(this.prevProcTicks.get(parsed.pid) ?? null, ticks, dtSec, cores),
        memPercent: memBytes !== null && totalMem > 0 ? (memBytes / totalMem) * 100 : null,
        memBytes,
        state: stateMap[parsed.stateChar] ?? "unknown",
      });
    }
    this.prevProcTicks = nextTicks;
    this.prevProcAt = now;
    list.sort((a, b) => (b.cpuPercent ?? -1) - (a.cpuPercent ?? -1) || (b.memBytes ?? 0) - (a.memBytes ?? 0));
    const safeLimit = Math.max(1, Math.min(1000, Math.floor(limit) || 200));
    return list.slice(0, safeLimit);
  }

  killProcess(pid: number): KillProcessResult {
    const statText = readFile(`/proc/${pid}/stat`);
    const parsed = statText ? parseProcStat(statText) : null;
    if (!parsed) throw new ProcessControlError(404, `Processo não encontrado: PID ${pid}`);
    assertKillable({ pid, name: parsed.name, source: "linux", selfPid: process.pid });
    try {
      process.kill(pid, "SIGTERM");
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === "ESRCH") throw new ProcessControlError(404, `Processo não encontrado: PID ${pid}`);
      if (code === "EPERM") {
        throw new ProcessControlError(403, `Permissão negada ao encerrar "${parsed.name}" (PID ${pid}). Rode o ZKSERVER como root ou ajuste permissões.`);
      }
      throw new ProcessControlError(500, `Falha ao encerrar "${parsed.name}" (PID ${pid}): ${err instanceof Error ? err.message : String(err)}`);
    }
    return { pid, name: parsed.name, message: `Sinal SIGTERM enviado para "${parsed.name}" (PID ${pid}).` };
  }

  private cpuPercent(): number | null {
    const line = readFile("/proc/stat").split("\n").find((l) => l.startsWith("cpu ")) ?? "";
    const nums = line.split(/\s+/).slice(1).map(Number);
    const idle = (nums[3] ?? 0) + (nums[4] ?? 0);
    const total = nums.reduce((a, b) => a + b, 0);
    const prev = this.prevCpu;
    this.prevCpu = { total, idle };
    if (!prev || total === prev.total) return null;
    const dTotal = total - prev.total;
    const dIdle = idle - prev.idle;
    return Math.max(0, Math.min(100, (1 - dIdle / dTotal) * 100));
  }

  private network() {
    const lines = readFile("/proc/net/dev").split("\n");
    let rx = 0;
    let tx = 0;
    const ifaces: { name: string; rxBytesPerSec: number; txBytesPerSec: number }[] = [];
    const now = Date.now();
    const prevByName = this.prevNetByName;
    const nextByName = new Map<string, { rx: number; tx: number }>();
    for (const line of lines) {
      const m = line.match(/^\s*([^:]+):\s*(\d+)\s+\d+\s+\d+\s+\d+\s+\d+\s+\d+\s+\d+\s+\d+\s+(\d+)/);
      if (!m) continue;
      const name = m[1].trim();
      if (name === "lo") continue;
      const cur = { rx: Number(m[2]), tx: Number(m[3]) };
      nextByName.set(name, cur);
      const prev = prevByName.get(name);
      const dt = prev && this.prevNetAt ? (now - this.prevNetAt) / 1000 : 0;
      const rxRate = prev && dt > 0 ? Math.max(0, (cur.rx - prev.rx) / dt) : 0;
      const txRate = prev && dt > 0 ? Math.max(0, (cur.tx - prev.tx) / dt) : 0;
      rx += rxRate;
      tx += txRate;
      ifaces.push({ name, rxBytesPerSec: Math.round(rxRate), txBytesPerSec: Math.round(txRate) });
    }
    this.prevNetByName = nextByName;
    this.prevNetAt = now;
    this.prevNet = { rx, tx, at: now };
    return { rxBytesPerSec: Math.round(rx), txBytesPerSec: Math.round(tx), interfaces: ifaces };
  }
  private prevNetByName = new Map<string, { rx: number; tx: number }>();
  private prevNetAt = 0;
  private prevProcTicks = new Map<number, number>();
  private prevProcAt: number | null = null;
}

/** Parseia `systemctl show --property=...`: blocos separados por linha em branco, chave=valor. */
export function parseSystemctlShow(output: string): ServiceInfo[] {
  const out: ServiceInfo[] = [];
  for (const block of output.split(/\r?\n\r?\n/)) {
    const props = new Map<string, string>();
    for (const line of block.split(/\r?\n/)) {
      const idx = line.indexOf("=");
      if (idx > 0) props.set(line.slice(0, idx).trim(), line.slice(idx + 1).trim());
    }
    const id = props.get("Id") ?? "";
    if (!id.endsWith(".service")) continue;
    const name = id.replace(/\.service$/, "");
    const active = props.get("ActiveState") ?? "";
    const sub = props.get("SubState") ?? "";
    const state: ServiceInfo["state"] =
      active === "active" ? (sub === "failed" ? "failed" : "running") : active === "failed" ? "failed" : active === "inactive" ? "stopped" : "unknown";
    const ufs = props.get("UnitFileState") ?? "";
    const startMode: NonNullable<ServiceInfo["startMode"]> = ufs === "enabled" ? "automatic" : ufs === "disabled" || ufs === "masked" ? "disabled" : "unknown";
    const pidRaw = Number(props.get("MainPID"));
    out.push({
      name,
      description: props.get("Description") || name,
      state,
      startMode,
      pid: Number.isFinite(pidRaw) && pidRaw > 0 ? Math.round(pidRaw) : null,
    });
  }
  return out;
}

function errorDetail(err: unknown): string {
  const e = err as { stdout?: unknown; stderr?: unknown; message?: string };
  const text = [e?.stdout, e?.stderr].filter(Boolean).map(String).join("\n").trim();
  return (text || e?.message || "erro desconhecido").split(/\r?\n/).filter(Boolean).slice(0, 3).join(" | ").slice(0, 400);
}

export interface ProcStatParsed {
  pid: number;
  name: string;
  stateChar: string;
  utimeTicks: number;
  stimeTicks: number;
}

/** Parse de /proc/<pid>/stat — comm fica entre parênteses e pode conter espaços/parênteses. */
export function parseProcStat(text: string): ProcStatParsed | null {
  const open = text.indexOf("(");
  const close = text.lastIndexOf(")");
  if (open < 0 || close <= open) return null;
  const pid = Number.parseInt(text.slice(0, open).trim(), 10);
  if (!Number.isInteger(pid)) return null;
  const fields = text.slice(close + 1).trim().split(/\s+/);
  // fields[0]=state(3) ... fields[11]=utime(14), fields[12]=stime(15)
  const utime = Number(fields[11]);
  const stime = Number(fields[12]);
  if (!Number.isFinite(utime) || !Number.isFinite(stime)) return null;
  return { pid, name: text.slice(open + 1, close), stateChar: fields[0] ?? "?", utimeTicks: utime, stimeTicks: stime };
}

export function procCpuPercent(prevTicks: number | null, currTicks: number, dtSec: number, cores: number): number | null {
  if (prevTicks === null || dtSec <= 0 || cores <= 0) return null;
  const delta = currTicks - prevTicks;
  if (delta < 0) return null;
  const USER_HZ = 100;
  return Math.max(0, Math.min(100, (delta / USER_HZ / dtSec / cores) * 100));
}

const LINUX_PAGE_BYTES = 4096;

function readFile(p: string): string {
  try {
    return fs.readFileSync(p, "utf8");
  } catch {
    return "";
  }
}

function readMemInfo(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const line of readFile("/proc/meminfo").split("\n")) {
    const m = line.match(/^(\w+):\s+(\d+)/);
    if (m) out[m[1]] = Number(m[2]);
  }
  return out;
}

function readLoadAvg(): [number, number, number] {
  const p = readFile("/proc/loadavg").split(/\s+/).map(Number);
  return [p[0] ?? 0, p[1] ?? 0, p[2] ?? 0];
}

function osCpus(): number {
  return os.cpus().length || 8;
}

function readTemps(): TempReading[] {
  const base = "/sys/class/thermal";
  let zones: string[] = [];
  try {
    zones = fs.readdirSync(base).filter((z) => z.startsWith("thermal_zone"));
  } catch {
    return [];
  }
  const temps: TempReading[] = [];
  for (const z of zones) {
    const type = readFile(`${base}/${z}/type`).trim();
    const raw = Number(readFile(`${base}/${z}/temp`).trim());
    if (!type || !Number.isFinite(raw) || raw === 0) continue;
    // t2s/ACPM expõe °C×1000; alguns sensores expõem °C direto.
    temps.push({ label: type, celsius: Math.round((raw > 500 ? raw / 1000 : raw) * 10) / 10 });
  }
  return temps.slice(0, 12);
}

function readBattery(): { percent: number; charging: boolean; status: string } | undefined {
  const base = "/sys/class/power_supply";
  let names: string[] = [];
  try {
    names = fs.readdirSync(base);
  } catch {
    return undefined;
  }
  for (const name of names) {
    if (!/^bms$|^battery$|^BAT/i.test(name)) continue;
    const cap = Number(readFile(`${base}/${name}/capacity`).trim());
    const status = readFile(`${base}/${name}/status`).trim() || "Unknown";
    if (Number.isFinite(cap)) {
      return { percent: cap, charging: /charg/i.test(status), status };
    }
  }
  return undefined;
}
