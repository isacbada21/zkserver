import type { MetricSource, ServiceAction } from "@zkshared";
import { ServiceControlError } from "../platform/types.js";

/**
 * Guarda central do Service Manager (camada prévia aos providers):
 * - valida formato do nome (nada de injeção: providers usam argv/env, nunca shell com input)
 * - recusa parar/reiniciar serviços críticos de boot/sessão/recuperação
 * Start é sempre permitido (inclusive em crítico parado, ex.: subir um serviço manual).
 */

const WINDOWS_CRITICAL = new Set([
  "rpcss", "dcomlaunch", "plugplay", "power", "eventlog", "winmgmt", "cryptsvc",
  "dhcp", "dnscache", "lanmanworkstation", "lanmanserver", "samss", "gpsvc",
  "profsvc", "sens", "schedule", "lsm", "nlasvc", "netprofm", "seclogon",
  "winhttpautoproxysvc", "wudfsvc",
]);

const LINUX_CRITICAL = new Set([
  "dbus", "polkit", "sshd", "ssh", "systemd-journald", "systemd-logind",
  "systemd-udevd", "systemd-networkd", "systemd-resolved", "systemd-timesyncd",
]);

const WINDOWS_NAME_RE = /^[A-Za-z0-9_.\- ]{1,128}$/;
const LINUX_NAME_RE = /^[A-Za-z0-9_@.\-:]{1,160}$/;

export function normalizeServiceKey(name: string): string {
  return name.trim().toLowerCase().replace(/\.service$/, "");
}

export function isCriticalService(source: MetricSource, name: string): boolean {
  const key = normalizeServiceKey(name);
  if (source === "windows") return WINDOWS_CRITICAL.has(key);
  if (source === "linux") return LINUX_CRITICAL.has(key) || key.startsWith("systemd-");
  return false;
}

export function assertServiceControllable(source: MetricSource, rawName: string, action: ServiceAction): string {
  const name = rawName.trim();
  const re = source === "linux" ? LINUX_NAME_RE : WINDOWS_NAME_RE;
  if (!re.test(name)) {
    throw new ServiceControlError(400, `Nome de serviço inválido: "${rawName}"`);
  }
  if (action !== "start" && isCriticalService(source, name)) {
    throw new ServiceControlError(
      403,
      `Serviço crítico protegido: "${name}" não pode ser parado/reiniciado pelo ZKSERVER.`,
    );
  }
  return name;
}
