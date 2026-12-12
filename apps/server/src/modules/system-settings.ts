import type { FastifyInstance } from "fastify";
import { appendAudit, appendSettingHistory, getSetting, listSettingHistory, setSetting } from "../db.js";
import { config } from "../config.js";
import type { MetricsCollector } from "../core/metrics.js";
import {
  buildCapabilities,
  collectSettingKeys,
  validateSettingValue,
  type CapabilitiesContext,
} from "../platform/capabilities.js";
import { detectRuntimes } from "../platform/runtimes.js";
import type { SystemProvider } from "../platform/types.js";

/**
 * System Configuration Engine — rotas:
 *  GET  /api/system/capabilities        descoberta completa (categorias + descritores)
 *  PUT  /api/system/settings/:key       aplica APENAS chaves editáveis validadas (histórico + auditoria)
 *  GET  /api/system/settings/history    trilha de alterações (base p/ restauração)
 * Alterações de SO além das preferências do próprio ZK entram categoria a categoria,
 * sempre via descritores validados — nunca comando livre.
 */
export async function systemSettingsRoutes(
  app: FastifyInstance,
  ctx: { provider: SystemProvider; collector: MetricsCollector },
): Promise<void> {
  function buildCtx(refreshRuntimes: boolean): CapabilitiesContext {
    let services: ReturnType<SystemProvider["listServices"]> = [];
    try {
      services = ctx.provider.listServices();
    } catch {
      services = [];
    }
    return {
      metrics: ctx.collector.current(),
      services,
      runtimes: detectRuntimes(refreshRuntimes),
      intervalSec: ctx.collector.intervalSec(),
      bindHost: config.host,
      port: config.port(),
      platformMode: config.platformMode,
      dataDir: config.dataDir,
      accent: typeof getSetting("ui.accent") === "string" ? (getSetting<string>("ui.accent") as string) : "violet",
      ai: config.ai,
    };
  }

  app.get<{ Querystring: { refresh?: string } }>("/api/system/capabilities", async (req) => {
    return buildCapabilities(buildCtx(req.query.refresh === "1"));
  });

  app.get<{ Querystring: { limit?: string } }>("/api/system/settings/history", async (req) => {
    const limit = Number.parseInt(req.query.limit ?? "30", 10);
    return { history: listSettingHistory(Number.isFinite(limit) ? limit : 30) };
  });

  app.put<{ Params: { key: string }; Body: { value?: unknown } }>(
    "/api/system/settings/:key",
    async (req, reply) => {
      const key = req.params.key;
      if (!req.body || !("value" in req.body)) {
        return reply.code(400).send({ error: "value é obrigatório" });
      }
      const caps = buildCapabilities(buildCtx(false));
      const validation = validateSettingValue(key, req.body.value, collectSettingKeys(caps));
      if (!validation.ok) {
        return reply.code(validation.status).send({ error: validation.message });
      }
      const value = validation.value;
      const actor = "local"; // até a Etapa 5 (auth)

      if (key === "metrics.intervalSec") {
        const oldValue = ctx.collector.intervalSec();
        setSetting(key, value);
        ctx.collector.setIntervalSec(value as number);
        appendSettingHistory(key, oldValue, value, actor);
        appendAudit(actor, "settings.apply", key, `${oldValue} -> ${String(value)}`);
        return {
          key,
          value,
          applied: true,
          restartRequired: false,
          message: `Intervalo de coleta aplicado (${String(value)}s).`,
        };
      }

      // ui.accent e futuras preferências do próprio ZK: persiste na mesma store de settings.
      const oldValue = getSetting(key) ?? null;
      setSetting(key, value);
      appendSettingHistory(key, oldValue, value, actor);
      appendAudit(actor, "settings.apply", key, `${JSON.stringify(oldValue)} -> ${JSON.stringify(value)}`);
      return {
        key,
        value,
        applied: true,
        restartRequired: false,
        message: "Configuração salva.",
      };
    },
  );
}
