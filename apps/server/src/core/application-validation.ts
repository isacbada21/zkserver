import type {
  ApplicationInput,
  ApplicationTechnology,
  RestartPolicy,
} from "@zkshared";

/**
 * Validação pura do cadastro de aplicações (Fase 1 — sem efeitos colaterais,
 * testável isoladamente). O comando é apenas REGISTRADO nesta fase;
 * na Fase 2 ele será executado via argv, sem shell — por isso metacaracteres
 * de shell são rejeitados já no cadastro.
 */

export const APPLICATION_TECHNOLOGIES: ApplicationTechnology[] = [
  "node", "python", "java", "binary", "web", "service", "container", "other",
];

export const RESTART_POLICIES: RestartPolicy[] = ["never", "on-failure", "always"];

export type ValidationResult =
  | { ok: true; value: Record<string, unknown> }
  | { ok: false; message: string };

function fail(message: string): ValidationResult {
  return { ok: false, message };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function hasControl(v: string): boolean {
  return /[\r\n\0]/.test(v);
}

/** Normaliza workingDir para caminho relativo POSIX seguro; null = inválido. */
export function normalizeWorkingDir(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > 200) return null;
  if (/^[a-zA-Z]:[\\/]/.test(trimmed) || trimmed.startsWith("\\\\") || trimmed.startsWith("/") || trimmed.startsWith("\\")) {
    return null; // absoluto (Windows ou POSIX) não é aceito
  }
  const segments = trimmed.split(/[\\/]+/).filter((s) => s !== "" && s !== ".");
  if (segments.some((s) => s === "..")) return null;
  return segments.length === 0 ? "." : segments.join("/");
}

function stringList(v: unknown, maxItems: number, maxLen: number): string[] | null {
  if (!Array.isArray(v) || v.length > maxItems) return null;
  const out: string[] = [];
  for (const item of v) {
    if (typeof item !== "string" || item.length > maxLen || hasControl(item)) return null;
    const t = item.trim();
    if (t.length > 0) out.push(t);
  }
  return out;
}

export function validateApplicationInput(input: unknown, opts: { partial: boolean }): ValidationResult {
  if (!isRecord(input)) return fail("corpo deve ser um objeto JSON");
  const has = (k: string) => k in input;
  const out: Record<string, unknown> = {};

  if (!opts.partial || has("name")) {
    const name = input.name;
    if (typeof name !== "string" || name.trim().length === 0 || name.trim().length > 120 || hasControl(name)) {
      return fail("name é obrigatório (1–120 caracteres, sem quebras de linha)");
    }
    out.name = name.trim();
  }

  if (!opts.partial || has("technology")) {
    const tech = input.technology;
    if (typeof tech !== "string" || !(APPLICATION_TECHNOLOGIES as string[]).includes(tech)) {
      return fail(`technology deve ser um de: ${APPLICATION_TECHNOLOGIES.join(", ")}`);
    }
    out.technology = tech;
  }

  if (has("description")) {
    const d = input.description;
    if (typeof d !== "string" || d.length > 500 || hasControl(d)) return fail("description deve ter até 500 caracteres");
    out.description = d.trim();
  } else if (!opts.partial) out.description = "";

  if (has("version")) {
    const v = input.version;
    if (v === null) out.version = null;
    else if (typeof v !== "string" || v.length > 64 || hasControl(v)) return fail("version deve ter até 64 caracteres ou ser null");
    else out.version = v.trim().length > 0 ? v.trim() : null;
  } else if (!opts.partial) out.version = null;

  if (has("workingDir")) {
    const wd = normalizeWorkingDir(input.workingDir);
    if (wd === null) return fail("workingDir deve ser um caminho RELATIVO dentro da raiz de aplicações (sem '..' e sem caminho absoluto)");
    out.workingDir = wd;
  } else if (!opts.partial) out.workingDir = ".";

  if (has("executable")) {
    const e = input.executable;
    if (e === null) out.executable = null;
    else if (typeof e !== "string" || e.length > 260 || hasControl(e) || /[;&|`$<>]/.test(e)) {
      return fail("executable inválido (sem metacaracteres de shell: ; & | ` $ < >)");
    } else out.executable = e.trim().length > 0 ? e.trim() : null;
  } else if (!opts.partial) out.executable = null;

  if (has("args")) {
    const args = stringList(input.args, 64, 500);
    if (args === null) return fail("args deve ser uma lista de até 64 strings de até 500 caracteres");
    out.args = args;
  } else if (!opts.partial) out.args = [];

  if (has("dependencies")) {
    const deps = stringList(input.dependencies, 64, 120);
    if (deps === null) return fail("dependencies deve ser uma lista de até 64 strings de até 120 caracteres");
    out.dependencies = [...new Set(deps)];
  } else if (!opts.partial) out.dependencies = [];

  if (has("autoStart")) {
    if (typeof input.autoStart !== "boolean") return fail("autoStart deve ser boolean");
    out.autoStart = input.autoStart;
  } else if (!opts.partial) out.autoStart = false;

  if (has("restartPolicy")) {
    const rp = input.restartPolicy;
    if (typeof rp !== "string" || !(RESTART_POLICIES as string[]).includes(rp)) {
      return fail(`restartPolicy deve ser um de: ${RESTART_POLICIES.join(", ")}`);
    }
    out.restartPolicy = rp;
  } else if (!opts.partial) out.restartPolicy = "never";

  if (has("config")) {
    const c = input.config;
    if (!isRecord(c)) return fail("config deve ser um objeto JSON");
    let serialized: string;
    try {
      serialized = JSON.stringify(c);
    } catch {
      return fail("config não é serializável em JSON");
    }
    if (serialized.length > 4000) return fail("config excede 4000 caracteres ao serializar");
    out.config = c;
  } else if (!opts.partial) out.config = {};

  // Campos extras conhecidos de tipagem (ApplicationInput) — garantia p/ o TS:
  const _typed: ApplicationInput = {};
  void _typed;
  return { ok: true, value: out };
}
