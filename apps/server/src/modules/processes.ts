import type { FastifyInstance } from "fastify";
import { appendAudit } from "../db.js";
import { ProcessControlError, type SystemProvider } from "../platform/types.js";

/**
 * Process Manager:
 *  GET  /api/system/processes            processos reais (CPU% é delta — 1ª chamada pode vir null)
 *  POST /api/system/processes/:pid/kill  encerra com {confirm:true} obrigatório + guarda + auditoria
 */
export async function processesRoutes(app: FastifyInstance, ctx: { provider: SystemProvider }): Promise<void> {
  app.get<{ Querystring: { limit?: string } }>("/api/system/processes", async (req) => {
    const limit = Number.parseInt(req.query.limit ?? "200", 10);
    return { source: ctx.provider.source, processes: ctx.provider.getProcesses(Number.isFinite(limit) ? limit : 200) };
  });

  app.post<{ Params: { pid: string }; Body: { confirm?: unknown } }>(
    "/api/system/processes/:pid/kill",
    async (req, reply) => {
      const pid = Number(req.params.pid);
      const actor = "local";
      if (!Number.isInteger(pid) || pid <= 0) {
        return reply.code(400).send({ error: "PID inválido" });
      }
      if (req.body?.confirm !== true) {
        appendAudit(actor, "process.kill.rejected", String(pid), "sem confirmação explícita");
        return reply.code(400).send({ error: 'encerrar processo exige confirmação explícita: envie {"confirm":true}' });
      }
      try {
        const result = ctx.provider.killProcess(pid);
        appendAudit(actor, "process.kill", String(pid), result.name);
        return result;
      } catch (err) {
        if (err instanceof ProcessControlError) {
          appendAudit(actor, "process.kill", String(pid), `erro ${err.status}: ${err.message}`);
          return reply.code(err.status).send({ error: err.message });
        }
        const message = err instanceof Error ? err.message : "erro inesperado";
        appendAudit(actor, "process.kill", String(pid), `erro 500: ${message}`);
        app.log.error(err);
        return reply.code(500).send({ error: message });
      }
    },
  );
}
