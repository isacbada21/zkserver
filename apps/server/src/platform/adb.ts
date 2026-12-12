import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import type {
  AdbStatus,
  AndroidApp,
  AndroidDevice,
  AndroidDeviceInfo,
  AndroidDeviceState,
  LaunchAppResult,
} from "@zkshared";
import { ROOT } from "../config.js";
import { parseRuntimeVersion } from "./runtimes.js";

/**
 * Adaptador ADB (Device Manager) — fala com dispositivos Android EXTERNOS
 * conectados (USB/rede), nunca com um "Android interno" do hospedeiro.
 * Binário resolvido nesta ordem: ZK_ADB_PATH -> tools/platform-tools (bundled)
 * -> PATH. Sem shell: tudo via spawnSync com argv.
 */

export class DeviceError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "DeviceError";
  }
}

const ADB_EXE = process.platform === "win32" ? "adb.exe" : "adb";

export function bundledAdbPath(): string {
  return path.join(ROOT, "tools", "platform-tools", ADB_EXE);
}

export function resolveAdbBinary(): { binary: string; source: AdbStatus["source"] } {
  const fromEnv = process.env.ZK_ADB_PATH?.trim();
  if (fromEnv) return { binary: fromEnv, source: "env" };
  const bundled = bundledAdbPath();
  if (fs.existsSync(bundled)) return { binary: bundled, source: "bundled" };
  return { binary: "adb", source: "path" };
}

export function isValidSerial(serial: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._:\-]{0,127}$/.test(serial);
}

export function isValidPackageName(pkg: string): boolean {
  return pkg.length <= 255 && /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)+$/.test(pkg);
}

/** Parse de `adb devices -l`. Linhas não reconhecidas/daemon são ignoradas. */
export function parseAdbDevices(output: string): AndroidDevice[] {
  const out: AndroidDevice[] = [];
  for (const raw of output.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("List of devices") || line.startsWith("*")) continue;
    const m = line.match(/^(\S+)\s+(\S+)(?:\s+(.*))?$/);
    if (!m) continue;
    const [, serial, stateRaw, attrsRaw] = m;
    if (!serial || !stateRaw) continue;
    const attrs = new Map<string, string>();
    for (const pair of (attrsRaw ?? "").matchAll(/(\w+):([^\s]+)/g)) {
      if (pair[1] && pair[2]) attrs.set(pair[1], pair[2]);
    }
    const known: AndroidDeviceState[] = ["device", "offline", "unauthorized", "authorizing", "connecting"];
    out.push({
      serial,
      state: known.includes(stateRaw as AndroidDeviceState) ? (stateRaw as AndroidDeviceState) : "unknown",
      model: prettyModel(attrs.get("model")),
      product: attrs.get("product") ?? null,
      device: attrs.get("device") ?? null,
    });
  }
  return out;
}

function prettyModel(model: string | undefined): string | null {
  if (!model) return null;
  return model.replace(/_/g, " ");
}

/** Parse de `pm list packages [-f]`: "package:<pkg>" ou "package:<path>=<pkg>". */
export function parsePmListPackages(output: string): AndroidApp[] {
  const out: AndroidApp[] = [];
  const seen = new Set<string>();
  for (const raw of output.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line.startsWith("package:")) continue;
    const rest = line.slice("package:".length);
    const eq = rest.lastIndexOf("=");
    const pkg = (eq >= 0 ? rest.slice(eq + 1) : rest).trim();
    const apkPath = eq >= 0 ? rest.slice(0, eq).trim() : null;
    if (!pkg || seen.has(pkg)) continue;
    seen.add(pkg);
    out.push({ package: pkg, path: apkPath && apkPath.length > 0 ? apkPath : null });
  }
  out.sort((a, b) => a.package.localeCompare(b.package));
  return out;
}

function mapAdbError(text: string): DeviceError {
  const detail = text.trim().split(/\r?\n/).filter(Boolean).slice(0, 3).join(" | ").slice(0, 400);
  if (/unauthorized|not authorized|device unauthorized/i.test(text)) {
    return new DeviceError(403, "Dispositivo não autorizado: ative a depuração USB e aceite a autorização na tela do Android.");
  }
  if (/device offline|offline/i.test(text)) {
    return new DeviceError(409, "Dispositivo offline: reconecte o cabo/rede e tente novamente.");
  }
  if (/device not found|no devices|more than one device|device .* not found/i.test(text)) {
    return new DeviceError(404, "Dispositivo ADB não encontrado (verifique a conexão USB/rede).");
  }
  return new DeviceError(502, `Falha no ADB: ${detail || "erro desconhecido"}`);
}

function runAdbText(args: string[], timeoutMs = 15000): string {
  const { binary } = resolveAdbBinary();
  const r = spawnSync(binary, args, { encoding: "utf8", timeout: timeoutMs, windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
  if (r.error) {
    throw new DeviceError(503, `ADB não executável (${binary}): instale o platform-tools ou defina ZK_ADB_PATH.`);
  }
  if (r.status !== 0) throw mapAdbError(`${r.stdout ?? ""}\n${r.stderr ?? ""}`);
  return r.stdout ?? "";
}

function runAdbBuffer(args: string[], timeoutMs = 20000): Buffer {
  const { binary } = resolveAdbBinary();
  const r = spawnSync(binary, args, { timeout: timeoutMs, windowsHide: true, maxBuffer: 32 * 1024 * 1024 });
  if (r.error) {
    throw new DeviceError(503, `ADB não executável (${binary}): instale o platform-tools ou defina ZK_ADB_PATH.`);
  }
  if (r.status !== 0) throw mapAdbError(r.stderr?.toString("utf8") ?? "");
  return (r.stdout ?? Buffer.alloc(0)) as Buffer;
}

export function getAdbStatus(): AdbStatus {
  const { binary, source } = resolveAdbBinary();
  try {
    const r = spawnSync(binary, ["version"], { encoding: "utf8", timeout: 3000, windowsHide: true });
    if (r.error || r.status !== 0) return { available: false, version: null, path: binary, source };
    return { available: true, version: parseRuntimeVersion("adb", `${r.stdout ?? ""}\n${r.stderr ?? ""}`), path: binary, source };
  } catch {
    return { available: false, version: null, path: binary, source };
  }
}

export function listDevices(): AndroidDevice[] {
  if (!getAdbStatus().available) {
    throw new DeviceError(503, "ADB não disponível neste host (instale o platform-tools ou defina ZK_ADB_PATH).");
  }
  return parseAdbDevices(runAdbText(["devices", "-l"]));
}

function assertSerial(serial: string): string {
  if (!isValidSerial(serial)) throw new DeviceError(400, `Serial de dispositivo inválido: "${serial}"`);
  return serial;
}

/** Garante estado "device" (autorizado) antes de operar; mapeia os demais estados. */
function ensureAuthorized(serial: string): void {
  assertSerial(serial);
  let state: string;
  try {
    state = runAdbText(["-s", serial, "get-state"], 10000).trim();
  } catch (err) {
    if (err instanceof DeviceError) throw err;
    throw mapAdbError(String(err));
  }
  if (state !== "device") {
    if (state === "unauthorized") {
      throw new DeviceError(403, "Dispositivo não autorizado: ative a depuração USB e aceite a autorização na tela do Android.");
    }
    if (state === "offline") throw new DeviceError(409, "Dispositivo offline: reconecte e tente novamente.");
    throw new DeviceError(409, `Dispositivo em estado inesperado: ${state || "desconhecido"}.`);
  }
}

const PROP_KEYS = [
  ["ro.product.brand", "brand"],
  ["ro.product.model", "model"],
  ["ro.product.device", "device"],
  ["ro.build.version.release", "androidVersion"],
  ["ro.build.version.sdk", "sdk"],
  ["ro.product.cpu.abi", "abi"],
] as const;

export function getDeviceInfo(serial: string): AndroidDeviceInfo {
  ensureAuthorized(serial);
  const command = PROP_KEYS.map(([key]) => `getprop ${key}`).join(";");
  const out = runAdbText(["-s", serial, "shell", command], 15000);
  const lines = out.split(/\r?\n/);
  const get = (i: number): string | null => {
    const v = (lines[i] ?? "").trim();
    return v.length > 0 ? v : null;
  };
  return {
    serial,
    brand: get(0),
    model: get(1),
    device: get(2),
    androidVersion: get(3),
    sdk: get(4),
    abi: get(5),
  };
}

export function listAndroidApps(serial: string): AndroidApp[] {
  ensureAuthorized(serial);
  const out = runAdbText(["-s", serial, "shell", "pm", "list", "packages", "-f"], 30000);
  return parsePmListPackages(out);
}

export function launchApp(serial: string, pkg: string): LaunchAppResult {
  ensureAuthorized(serial);
  if (!isValidPackageName(pkg)) throw new DeviceError(400, `Nome de pacote inválido: "${pkg}"`);
  const out = runAdbText(
    ["-s", serial, "shell", "monkey", "-p", pkg, "-c", "android.intent.category.LAUNCHER", "1"],
    20000,
  );
  if (/No activities found|monkey aborted/i.test(out)) {
    throw new DeviceError(422, `O app "${pkg}" não tem tela inicial (launcher) para abrir.`);
  }
  return { serial, package: pkg, launched: true };
}

/** Screenshot da tela atual do aparelho (PNG via adb exec-out screencap). */
export function captureScreenshot(serial: string): Buffer {
  ensureAuthorized(serial);
  const buf = runAdbBuffer(["-s", serial, "exec-out", "screencap", "-p"], 20000);
  if (buf.length < 8 || buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) {
    throw new DeviceError(502, "Resposta inesperada do screencap (não é PNG).");
  }
  return buf;
}
