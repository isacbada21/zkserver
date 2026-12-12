import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import type { RuntimeId, RuntimeInfo } from "@zkshared";
import { ROOT } from "../config.js";

/**
 * Detecção SOMENTE-LEITURA de runtimes/ferramentas no host (Application Manager Fase 1).
 * Probes allowlistados com argv fixo e timeout curto; nada é instalado aqui.
 * Resultado em cache por 60s (a detecção completa leva ~0,5-2s).
 */

interface ProbeCandidate {
  command: string;
  args: string[];
}

interface RuntimeProbe {
  id: RuntimeId;
  label: string;
  candidates: ProbeCandidate[];
  /** Caminho absoluto alternativo quando o binário não está no PATH (ex.: Git no Windows). */
  fallbackPath?: () => string | null;
}

const GIT_FALLBACK = "C:\\Program Files\\Git\\cmd\\git.exe";

const PROBES: RuntimeProbe[] = [
  { id: "node", label: "Node.js", candidates: [{ command: "node", args: ["--version"] }] },
  {
    id: "python",
    label: "Python",
    candidates: [
      { command: "python", args: ["--version"] },
      { command: "py", args: ["-3", "--version"] },
    ],
  },
  { id: "java", label: "Java (JDK/JRE)", candidates: [{ command: "java", args: ["-version"] }] },
  {
    id: "git",
    label: "Git",
    candidates: [{ command: "git", args: ["--version"] }],
    fallbackPath: () => (process.platform === "win32" && fs.existsSync(GIT_FALLBACK) ? GIT_FALLBACK : null),
  },
  { id: "docker", label: "Docker", candidates: [{ command: "docker", args: ["--version"] }] },
  {
    id: "adb",
    label: "ADB (Android SDK)",
    candidates: [{ command: "adb", args: ["version"] }],
    fallbackPath: () => {
      const p = path.join(ROOT, "tools", "platform-tools", process.platform === "win32" ? "adb.exe" : "adb");
      return fs.existsSync(p) ? p : null;
    },
  },
  { id: "scrcpy", label: "scrcpy", candidates: [{ command: "scrcpy", args: ["--version"] }] },
  { id: "waydroid", label: "Waydroid", candidates: [{ command: "waydroid", args: ["--version"] }] },
];

/** Extrai a versão da saída típica de `<binário> --version` de cada runtime. Pura/testável. */
export function parseRuntimeVersion(id: RuntimeId, text: string): string | null {
  const firstLine = text.split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? "";
  const match = (re: RegExp): string | null => {
    const m = text.match(re);
    return m?.[1]?.trim() ? m[1].trim() : null;
  };
  switch (id) {
    case "node":
      return match(/(v\d+\.\d+\.\d+)/) ?? (firstLine || null);
    case "python":
      return match(/Python\s+([\d.]+)/) ?? (firstLine || null);
    case "java":
      return match(/version\s+"([^"]+)"/) ?? match(/version\s+(\S+)/) ?? (firstLine || null);
    case "git":
      return match(/git version\s+(\S+)/) ?? (firstLine || null);
    case "docker":
      return match(/Docker version\s+v?([^,\s]+)/) ?? (firstLine || null);
    case "adb":
      return match(/version\s+(\d+\.\d+\.\d+)/) ?? (firstLine || null);
    case "scrcpy":
      return match(/scrcpy\s+v?(\d+\.\d+(?:\.\d+)?)/i) ?? (firstLine || null);
    case "waydroid":
      return match(/[Ww]aydroid\s+v?(\d+\.\d+(?:\.\d+)?)/) ?? (firstLine || null);
  }
}

function lookupPath(command: string): string | null {
  try {
    const tool = process.platform === "win32" ? "where.exe" : "which";
    const r = spawnSync(tool, [command], { encoding: "utf8", timeout: 2000, windowsHide: true });
    if (r.error) return null;
    const line = (r.stdout ?? "").split(/\r?\n/).map((l) => l.trim()).find(Boolean);
    return line ?? null;
  } catch {
    return null;
  }
}

function runCandidate(c: ProbeCandidate): string | null {
  try {
    const r = spawnSync(c.command, c.args, { encoding: "utf8", timeout: 2500, windowsHide: true });
    if (r.error) return null;
    const text = `${r.stdout ?? ""}\n${r.stderr ?? ""}`;
    return text.trim().length > 0 ? text : null;
  } catch {
    return null;
  }
}

function detectOne(probe: RuntimeProbe, checkedAt: string): RuntimeInfo {
  for (const cand of probe.candidates) {
    const text = runCandidate(cand);
    if (!text) continue;
    const version = parseRuntimeVersion(probe.id, text);
    if (version) {
      return { id: probe.id, label: probe.label, available: true, version, path: lookupPath(cand.command), checkedAt };
    }
  }
  const fallback = probe.fallbackPath?.() ?? null;
  if (fallback) {
    const text = runCandidate({ command: fallback, args: ["--version"] });
    const version = text ? parseRuntimeVersion(probe.id, text) : null;
    if (version) {
      return { id: probe.id, label: probe.label, available: true, version, path: fallback, checkedAt };
    }
  }
  return { id: probe.id, label: probe.label, available: false, version: null, path: null, checkedAt };
}

let cache: { at: number; list: RuntimeInfo[] } | null = null;
const CACHE_TTL_MS = 60_000;

export function detectRuntimes(force = false): RuntimeInfo[] {
  const now = Date.now();
  if (!force && cache && now - cache.at < CACHE_TTL_MS) return cache.list;
  const checkedAt = new Date().toISOString();
  const list = PROBES.map((p) => detectOne(p, checkedAt));
  cache = { at: now, list };
  return list;
}
