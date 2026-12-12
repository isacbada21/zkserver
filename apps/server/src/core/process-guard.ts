import { ProcessControlError } from "../platform/types.js";

/**
 * Guarda do Process Manager: nenhum processo é encerrado sem passar por aqui.
 * Protegidos: PIDs do sistema, o próprio servidor ZKSERVER e processos
 * críticos de sessão/boot do SO. A recusa é sempre explícita (403), nunca silenciosa.
 */

const WINDOWS_PROTECTED_NAMES = new Set([
  "system",
  "registry",
  "smss.exe",
  "csrss.exe",
  "wininit.exe",
  "winlogon.exe",
  "services.exe",
  "lsass.exe",
  "svchost.exe",
  "fontdrvhost.exe",
  "dwm.exe",
]);

export interface GuardContext {
  pid: number;
  name: string;
  source: "windows" | "linux" | "mock";
  selfPid: number;
}

export function isProtectedProcess(ctx: GuardContext): boolean {
  if (ctx.pid <= 4) return true;
  if (ctx.pid === ctx.selfPid) return true;
  const name = ctx.name.toLowerCase();
  if (ctx.source === "windows") return WINDOWS_PROTECTED_NAMES.has(name);
  if (ctx.source === "linux") return ctx.pid === 1 || name === "systemd";
  return false;
}

/** Lança ProcessControlError(403) se o alvo é protegido; senão retorna o nome. */
export function assertKillable(ctx: GuardContext): string {
  if (!Number.isInteger(ctx.pid) || ctx.pid <= 0) {
    throw new ProcessControlError(400, `PID inválido: ${ctx.pid}`);
  }
  if (isProtectedProcess(ctx)) {
    throw new ProcessControlError(
      403,
      `Processo protegido: "${ctx.name}" (PID ${ctx.pid}) é crítico ou é o próprio ZKSERVER e não pode ser encerrado por aqui.`,
    );
  }
  return ctx.name;
}
