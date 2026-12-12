import type { FastifyInstance } from "fastify";
import { getAllSettings, setSetting } from "../db.js";

/**
 * Settings genéricos (Etapa 2): layout da home, accent, apps ligados.
 * A Etapa 5 adiciona autenticação — até lá o servidor deve rodar só em
 * localhost/LAN confiável (padrão: ZK_HOST=127.0.0.1).
 */
const KEY_RE = /^[a-z0-9_.-]{1,80}$/i;

export async function settingsRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/settings", async () => ({ settings: getAllSettings() }));

  app.put<{ Params: { key: string }; Body: { value?: unknown } }>(
    "/api/settings/:key",
    async (req, reply) => {
      const { key } = req.params;
      if (!KEY_RE.test(key) || key.startsWith("__")) return reply.code(400).send({ error: "chave inválida" });
      if (!("value" in (req.body ?? {}))) return reply.code(400).send({ error: "value é obrigatório" });
      setSetting(key, req.body?.value);
      return { settings: getAllSettings() };
    },
  );
}
