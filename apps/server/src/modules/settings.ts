import type { FastifyInstance } from "fastify";
import type { ServerIdentity } from "@zkshared";
import { appendAudit, getAllSettings, getSetting, setSetting } from "../db.js";

/**
 * Settings genéricos (Etapa 2): layout da home, accent, apps ligados.
 * A Etapa 5 adiciona autenticação — até lá o servidor deve rodar só em
 * localhost/LAN confiável (padrão: ZK_HOST=127.0.0.1).
 */
const KEY_RE = /^[a-z0-9_.-]{1,80}$/i;

/** Identidade do servidor definida no primeiro acesso (não é cadastro/login). */
const IDENTITY_KEY = "server.identity.v1";

function readIdentity(): ServerIdentity | null {
  const raw = getSetting<Partial<ServerIdentity>>(IDENTITY_KEY);
  if (!raw || typeof raw.adminName !== "string" || typeof raw.serverName !== "string") return null;
  return { adminName: raw.adminName, serverName: raw.serverName };
}

function validName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  if (value.length < 1 || value.length > 40) return null;
  if (/[\r\n<>]/.test(value)) return null;
  return value;
}

export async function settingsRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/settings", async () => ({ settings: getAllSettings() }));

  app.get("/api/identity", async () => {
    const identity = readIdentity();
    return { configured: identity !== null, identity };
  });

  app.put<{ Body: unknown }>("/api/identity", async (req, reply) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const adminName = validName(body.adminName);
    const serverName = validName(body.serverName);
    if (!adminName || !serverName) {
      return reply.code(400).send({ error: "informe os dois nomes (1 a 40 caracteres, sem < > ou quebra de linha)" });
    }
    setSetting(IDENTITY_KEY, { adminName, serverName });
    appendAudit("local", "identity.update", serverName, `admin=${adminName}`);
    return { configured: true, identity: { adminName, serverName } };
  });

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
