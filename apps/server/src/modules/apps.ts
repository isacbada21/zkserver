import type { FastifyInstance } from "fastify";
import type { AppModuleInfo } from "@zkshared";
import { getSetting, setSetting } from "../db.js";

/**
 * Espelho server-side do registry de apps.
 * O manifesto visual vive no frontend (apps/web/src/config/apps.tsx);
 * aqui só controlamos liga/desliga persistido — a Etapa 3 pluga cada módulo
 * em /api/<id> sem mudar este contrato.
 */
export const APP_IDS = [
  "home",
  "movies",
  "files",
  "photos",
  "music",
  "apps",
  "dev",
  "monitor",
  "services",
  "appmanager",
  "devices",
  "processes",
  "downloads",
  "backups",
  "automations",
  "mcp",
  "jarvis",
  "settings",
] as const;

const CORE_IDS = new Set(["home"]);
const ENABLED_KEY = "apps.enabled.v1";

function listApps(): AppModuleInfo[] {
  const enabled = getSetting<Record<string, boolean>>(ENABLED_KEY) ?? {};
  return APP_IDS.map((id) => ({
    id,
    enabled: enabled[id] !== false,
    core: CORE_IDS.has(id),
  }));
}

export async function appsRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/apps", async () => ({ apps: listApps() }));

  app.patch<{ Params: { id: string }; Body: { enabled?: boolean } }>(
    "/api/apps/:id",
    async (req, reply) => {
      const { id } = req.params;
      if (!(APP_IDS as readonly string[]).includes(id)) return reply.code(404).send({ error: "app desconhecido" });
      if (CORE_IDS.has(id)) return reply.code(400).send({ error: "app central não pode ser desligado" });
      if (typeof req.body?.enabled !== "boolean") return reply.code(400).send({ error: "enabled (boolean) é obrigatório" });
      const enabled = getSetting<Record<string, boolean>>(ENABLED_KEY) ?? {};
      enabled[id] = req.body.enabled;
      setSetting(ENABLED_KEY, enabled);
      return { apps: listApps() };
    },
  );
}
