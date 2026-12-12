import type { FastifyInstance } from "fastify";
import type { ServiceAction, ServiceStartupType } from "@zkshared";
import { appendAudit, listAudit } from "../db.js";
import { ServiceControlError, type SystemProvider } from "../platform/types.js";

const ACTIONS: ServiceAction[] = ["start", "stop", "restart", "set-startup"];
const STARTUP_TYPES: ServiceStartupType[] = ["automatic", "manual", "disabled"];

/**
 * Ações do Service Manager: POST /api/system/services/:name/actions
 * Toda tentativa (sucesso ou falha) é auditada. Ator "local" até a Etapa 5 (auth).
 * A leitura de serviços continua em GET /api/system/services (modules/system.ts).
 */
export async function servicesRoutes(app: FastifyInstance, ctx: { provider: SystemProvider }): Promise<void> {
  app.get<{ Querystring: { limit?: string } }>("/api/system/audit", async (req) => {
    const limit = Number.parseInt(req.query.limit ?? "50", 10);
    return { entries: listAudit(Number.isFinite(limit) ? limit : 50) };
  });

  app.post<{ Params: { name: string }; Body: { action?: string; startupType?: string } }>(
    "/api/system/services/:name/actions",
    async (req, reply) => {
      const name = decodeURIComponent(req.params.name);
      const action = req.body?.action as ServiceAction | undefined;
      const startupType = req.body?.startupType as ServiceStartupType | undefined;
      const actor = "local";
      const audit = (details: string) =>
        appendAudit(actor, `service.${action ?? "invalid"}`, name, details);

      if (!action || !ACTIONS.includes(action)) {
        audit("ação inválida rejeitada");
        return reply.code(400).send({ error: `action deve ser um de: ${ACTIONS.join(", ")}` });
      }
      if (action === "set-startup" && (!startupType || !STARTUP_TYPES.includes(startupType))) {
        audit(`startupType inválido: ${String(startupType)}`);
        return reply.code(400).send({ error: "startupType deve ser automatic, manual ou disabled" });
      }
      if (action !== "set-startup" && startupType !== undefined) {
        audit("startupType enviado fora de set-startup");
        return reply.code(400).send({ error: "startupType só é aceito com action=set-startup" });
      }

      try {
        const result = ctx.provider.controlService(name, action, startupType);
        audit(`ok -> state=${result.state} startMode=${result.startMode ?? "?"}${startupType ? ` startup=${startupType}` : ""}`);
        return result;
      } catch (err) {
        if (err instanceof ServiceControlError) {
          audit(`erro ${err.status}: ${err.message}`);
          return reply.code(err.status).send({ error: err.message });
        }
        const message = err instanceof Error ? err.message : "erro inesperado";
        audit(`erro 500: ${message}`);
        app.log.error(err);
        return reply.code(500).send({ error: message });
      }
    },
  );
}
