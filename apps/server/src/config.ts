import path from "node:path";

// O processo é executado a partir da raiz do repo (scripts dev/start garantem isso),
// então caminhos relativos são resolvidos de forma previsível em Windows e Linux.
export const ROOT = process.cwd();

function resolveFromRoot(value: string | undefined, fallback: string): string {
  return path.resolve(ROOT, value && value.length > 0 ? value : fallback);
}

export const config = {
  host: process.env.ZK_HOST ?? "127.0.0.1",
  /** Porta explícita (ZK_PORT) ou padrão por modo: prod+estático=3000, dev API=3001. */
  port: (): number => {
    if (process.env.ZK_PORT) return Number.parseInt(process.env.ZK_PORT, 10);
    return serveStaticEnabled() ? 3000 : 3001;
  },
  dataDir: resolveFromRoot(process.env.ZK_DATA_DIR, "data"),
  /** Raiz gerenciada das aplicações cadastradas (workingDir é sempre relativo a ela). */
  appsDir: resolveFromRoot(process.env.ZK_APPS_DIR, "data/applications"),
  webDistDir: resolveFromRoot(process.env.ZK_WEB_DIST, "apps/web/dist"),
  platformMode: (process.env.ZK_PLATFORM ?? "auto").toLowerCase(),
  /** Fatos de IA para o Configuration Engine — apenas booleanos/listos; chaves nunca saem do processo. */
  ai: {
    mode: process.env.ZK_AI_MODE ?? "local",
    localConfigured: Boolean(process.env.ZK_AI_LOCAL_URL || process.env.ZK_JARVIS_LLM_URL),
    commercialConfigured: Boolean(
      process.env.ZK_AI_NVIDIA_API_KEY || process.env.ZK_AI_OPENAI_API_KEY || process.env.ZK_JARVIS_API_KEY,
    ),
    allowExternal: process.env.ZK_AI_ALLOW_EXTERNAL === "1",
  },
};

export function serveStaticEnabled(): boolean {
  return process.env.ZK_SERVE_STATIC === "1";
}
