import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { McpAgentInfo, McpStatus, McpToolInfo } from "@zkshared";
import { appendAudit } from "../db.js";
import { config } from "../config.js";

/**
 * MCP (Model Context Protocol) sobre HTTP JSON-RPC 2.0.
 * Agentes de IA (OpenCode, DeepSeek Harness etc.) descobrem ferramentas e
 * administram o ZK Server pelas mesmas rotas REST da interface.
 *
 * Segurança: requisição local (loopback) dispensa token; qualquer acesso pela
 * rede (Wi-Fi/Tailscale) exige Authorization: Bearer <token>. O token fica em
 * ZK_MCP_TOKEN ou em <dataDir>/mcp-token.txt (gerado no primeiro uso).
 * Sem autenticação de usuário ainda (Etapa 5) o MCP NÃO expõe nada fora do que
 * a própria API já permite, e operações destrutivas exigem confirm=true.
 */

const PROTOCOL_VERSION = "2025-06-18";
const SERVER_INFO = { name: "zk-server", version: "0.1.0" };

/* ---------- token ---------- */

export function mcpToken(): string {
  if (process.env.ZK_MCP_TOKEN && process.env.ZK_MCP_TOKEN.length >= 16) return process.env.ZK_MCP_TOKEN;
  const file = path.join(config.dataDir, "mcp-token.txt");
  try {
    const saved = fs.readFileSync(file, "utf8").trim();
    if (saved.length >= 16) return saved;
  } catch {
    /* ainda não existe */
  }
  fs.mkdirSync(config.dataDir, { recursive: true });
  const token = crypto.randomBytes(24).toString("hex");
  fs.writeFileSync(file, token, { mode: 0o600 });
  return token;
}

function isLoopback(req: FastifyRequest): boolean {
  const ip = req.ip;
  return ip === "127.0.0.1" || ip === "::1" || ip === "::ffff:127.0.0.1";
}

function authorized(req: FastifyRequest): boolean {
  if (isLoopback(req)) return true;
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return false;
  const expected = mcpToken();
  const given = header.slice("Bearer ".length);
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/* ---------- agentes conectados (memória do processo) ---------- */

interface AgentEntry extends McpAgentInfo {}

const agents = new Map<string, AgentEntry>();

function registerAgent(client: { name?: string; version?: string } | undefined, ip: string): void {
  const name = client?.name?.trim() || "agente desconhecido";
  const key = `${ip}|${name}`;
  const now = new Date().toISOString();
  const existing = agents.get(key);
  if (existing) {
    existing.lastSeen = now;
    existing.version = client?.version ?? existing.version;
  } else {
    agents.set(key, { name, version: client?.version ?? null, ip, firstSeen: now, lastSeen: now, calls: 0 });
  }
}

export function listAgents(): McpAgentInfo[] {
  return [...agents.values()].sort((a, b) => b.lastSeen.localeCompare(a.lastSeen));
}

/* ---------- ponte para a API REST existente ---------- */

async function callApi(method: string, apiPath: string, body?: unknown): Promise<unknown> {
  const url = `http://127.0.0.1:${config.port()}${apiPath}`;
  const res = await fetch(url, {
    method,
    headers: {
      Accept: "application/json",
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data: unknown = text;
  try {
    data = JSON.parse(text) as unknown;
  } catch {
    /* resposta não-JSON */
  }
  if (!res.ok) {
    const msg =
      typeof data === "object" && data !== null && "error" in data
        ? String((data as { error: unknown }).error)
        : `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data;
}

/* ---------- ferramentas ---------- */

interface McpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  /** Muda estado do servidor? Vai para a auditoria. */
  mutates?: boolean;
  handler: (args: Record<string, unknown>) => Promise<unknown>;
}

const obj = (properties: Record<string, unknown>, required: string[] = []): Record<string, unknown> => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});

const str = (description: string) => ({ type: "string", description });
const num = (description: string) => ({ type: "number", description });
const bool = (description: string) => ({ type: "boolean", description });

function requireConfirm(args: Record<string, unknown>, what: string): void {
  if (args.confirm !== true) throw new Error(`operação destrutiva (${what}): envie confirm=true para executar`);
}

const TOOLS: McpTool[] = [
  {
    name: "zk_system_metrics",
    description: "Métricas reais do servidor: CPU, memória, discos, rede, bateria, temperatura e host.",
    inputSchema: obj({}),
    handler: () => callApi("GET", "/api/system/metrics"),
  },
  {
    name: "zk_services_list",
    description: "Lista os serviços do sistema operacional com estado e modo de inicialização.",
    inputSchema: obj({}),
    handler: () => callApi("GET", "/api/system/services"),
  },
  {
    name: "zk_service_action",
    description: "Inicia, para, reinicia ou muda a inicialização de um serviço do sistema. Serviços críticos são protegidos pelo servidor.",
    inputSchema: obj(
      {
        name: str("Nome técnico do serviço"),
        action: { type: "string", enum: ["start", "stop", "restart", "set-startup"] },
        startupType: { type: "string", enum: ["automatic", "manual", "disabled"], description: "Obrigatório quando action=set-startup" },
      },
      ["name", "action"],
    ),
    mutates: true,
    handler: (a) =>
      callApi("POST", `/api/system/services/${encodeURIComponent(String(a.name))}/actions`, {
        action: a.action,
        ...(a.startupType !== undefined ? { startupType: a.startupType } : {}),
      }),
  },
  {
    name: "zk_processes_list",
    description: "Lista processos reais com CPU, memória e PID.",
    inputSchema: obj({ limit: num("Máximo de processos (padrão 100)") }),
    handler: (a) => callApi("GET", `/api/system/processes?limit=${Math.min(500, Number(a.limit) || 100)}`),
  },
  {
    name: "zk_process_kill",
    description: "Encerra um processo pelo PID. Exige confirm=true; processos críticos são recusados pelo servidor.",
    inputSchema: obj({ pid: num("PID do processo"), confirm: bool("Confirmação explícita") }, ["pid", "confirm"]),
    mutates: true,
    handler: (a) => {
      requireConfirm(a, `encerrar processo ${a.pid}`);
      return callApi("POST", `/api/system/processes/${Number(a.pid)}/kill`, { confirm: true });
    },
  },
  {
    name: "zk_applications_list",
    description: "Lista as aplicações cadastradas no App Manager com estado de execução.",
    inputSchema: obj({}),
    handler: () => callApi("GET", "/api/applications"),
  },
  {
    name: "zk_application_create",
    description: "Cadastra uma aplicação (ex.: bot Node.js) para execução supervisionada. workingDir é relativo a data/applications.",
    inputSchema: obj(
      {
        name: str("Nome da aplicação"),
        description: str("Descrição curta"),
        technology: { type: "string", enum: ["node", "python", "java", "binary", "web", "service", "container", "other"] },
        workingDir: str("Pasta da aplicação (relativa a data/applications)"),
        executable: str("Executável (ex.: node, python)"),
        args: { type: "array", items: { type: "string" }, description: "Argumentos do executável" },
        restartPolicy: { type: "string", enum: ["never", "on-failure", "always"] },
        env: { type: "object", additionalProperties: { type: "string" }, description: "Variáveis de ambiente do app" },
      },
      ["name", "workingDir"],
    ),
    mutates: true,
    handler: (a) =>
      callApi("POST", "/api/applications", {
        name: a.name,
        description: a.description ?? "",
        technology: a.technology ?? "node",
        workingDir: a.workingDir,
        executable: a.executable ?? null,
        args: Array.isArray(a.args) ? a.args : [],
        restartPolicy: a.restartPolicy ?? "never",
        ...(a.env && typeof a.env === "object" ? { config: { env: a.env } } : {}),
      }),
  },
  {
    name: "zk_application_start",
    description: "Inicia uma aplicação cadastrada.",
    inputSchema: obj({ id: num("ID da aplicação") }, ["id"]),
    mutates: true,
    handler: (a) => callApi("POST", `/api/applications/${Number(a.id)}/start`, {}),
  },
  {
    name: "zk_application_stop",
    description: "Para uma aplicação em execução (SIGTERM e, se preciso, SIGKILL).",
    inputSchema: obj({ id: num("ID da aplicação") }, ["id"]),
    mutates: true,
    handler: (a) => callApi("POST", `/api/applications/${Number(a.id)}/stop`, {}),
  },
  {
    name: "zk_application_restart",
    description: "Reinicia uma aplicação cadastrada.",
    inputSchema: obj({ id: num("ID da aplicação") }, ["id"]),
    mutates: true,
    handler: (a) => callApi("POST", `/api/applications/${Number(a.id)}/restart`, {}),
  },
  {
    name: "zk_application_logs",
    description: "Lê as últimas linhas de log (stdout/stderr) de uma aplicação.",
    inputSchema: obj({ id: num("ID da aplicação"), lines: num("Linhas (padrão 200, máx 500)") }, ["id"]),
    handler: (a) => callApi("GET", `/api/applications/${Number(a.id)}/logs?lines=${Math.min(500, Number(a.lines) || 200)}`),
  },
  {
    name: "zk_application_delete",
    description: "Remove uma aplicação do cadastro. Exige confirm=true e ela não pode estar em execução.",
    inputSchema: obj({ id: num("ID da aplicação"), confirm: bool("Confirmação explícita") }, ["id", "confirm"]),
    mutates: true,
    handler: (a) => {
      requireConfirm(a, `remover aplicação ${a.id}`);
      return callApi("DELETE", `/api/applications/${Number(a.id)}`, { confirm: true });
    },
  },
  {
    name: "zk_runtimes_list",
    description: "Runtimes detectados no servidor (Node, Python, Java, Git, Docker, adb, scrcpy, Waydroid).",
    inputSchema: obj({ refresh: bool("Forçar nova detecção") }),
    handler: (a) => callApi("GET", a.refresh === true ? "/api/runtimes?refresh=1" : "/api/runtimes"),
  },
  {
    name: "zk_capabilities",
    description: "Capacidades configuráveis descobertas no host (somente leitura aqui).",
    inputSchema: obj({}),
    handler: () => callApi("GET", "/api/system/capabilities"),
  },
  {
    name: "zk_setting_apply",
    description: "Aplica uma configuração do sistema descoberta em zk_capabilities. Exige confirm=true; pode exigir reinício.",
    inputSchema: obj({ key: str("Chave da configuração"), value: {}, confirm: bool("Confirmação explícita") }, ["key", "confirm"]),
    mutates: true,
    handler: (a) => {
      requireConfirm(a, `aplicar configuração ${a.key}`);
      return callApi("PUT", `/api/system/settings/${encodeURIComponent(String(a.key))}`, { value: a.value });
    },
  },
];

export function mcpTools(): McpToolInfo[] {
  return TOOLS.map((t) => ({ name: t.name, description: t.description }));
}

/* ---------- JSON-RPC ---------- */

interface RpcRequest {
  jsonrpc?: unknown;
  id?: unknown;
  method?: unknown;
  params?: unknown;
}

interface McpDeps {
  callTool: (name: string, args: Record<string, unknown>) => Promise<unknown>;
  registerAgent: (client: { name?: string; version?: string } | undefined, ip: string) => void;
  hasTool: (name: string) => boolean;
}

const rpcError = (id: unknown, code: number, message: string) => ({
  jsonrpc: "2.0",
  id: id ?? null,
  error: { code, message },
});

/**
 * Trata uma mensagem MCP. Retorna o objeto de resposta ou null para
 * notificações (sem id) que não devem responder nada.
 */
export async function handleMcpMessage(raw: unknown, deps: McpDeps, ip: string): Promise<unknown | null> {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return rpcError(null, -32700, "esperado um objeto JSON-RPC");
  }
  const msg = raw as RpcRequest;
  if (msg.jsonrpc !== "2.0") return rpcError(msg.id, -32600, "jsonrpc deve ser \"2.0\"");
  if (typeof msg.method !== "string") return rpcError(msg.id, -32600, "method é obrigatório");
  const isNotification = msg.id === undefined;

  const params = (msg.params ?? {}) as Record<string, unknown>;

  switch (msg.method) {
    case "initialize": {
      const client = params.clientInfo as { name?: string; version?: string } | undefined;
      deps.registerAgent(client, ip);
      return {
        jsonrpc: "2.0",
        id: msg.id ?? null,
        result: {
          protocolVersion: typeof params.protocolVersion === "string" ? params.protocolVersion : PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: SERVER_INFO,
        },
      };
    }
    case "notifications/initialized":
    case "notifications/cancelled":
      return null;
    case "ping":
      return { jsonrpc: "2.0", id: msg.id ?? null, result: {} };
    case "tools/list":
      return { jsonrpc: "2.0", id: msg.id ?? null, result: { tools: mcpTools() } };
    case "tools/call": {
      const name = typeof params.name === "string" ? params.name : "";
      const args = (params.arguments ?? {}) as Record<string, unknown>;
      if (!deps.hasTool(name)) return rpcError(msg.id, -32602, `ferramenta desconhecida: ${name}`);
      try {
        const result = await deps.callTool(name, args);
        return {
          jsonrpc: "2.0",
          id: msg.id ?? null,
          result: { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] },
        };
      } catch (err) {
        return {
          jsonrpc: "2.0",
          id: msg.id ?? null,
          result: {
            isError: true,
            content: [{ type: "text", text: err instanceof Error ? err.message : "erro ao executar a ferramenta" }],
          },
        };
      }
    }
    default:
      if (isNotification) return null;
      return rpcError(msg.id, -32601, `método não suportado: ${msg.method}`);
  }
}

/* ---------- rotas ---------- */

function lanAddress(port: number): string | null {
  for (const nets of Object.values(os.networkInterfaces())) {
    for (const n of nets ?? []) {
      if (n.family === "IPv4" && !n.internal) return `http://${n.address}:${port}/mcp`;
    }
  }
  return null;
}

const startedAt = new Date();

export async function mcpRoutes(app: FastifyInstance): Promise<void> {
  const deps: McpDeps = {
    hasTool: (name) => TOOLS.some((t) => t.name === name),
    registerAgent,
    callTool: async (name, args) => {
      const tool = TOOLS.find((t) => t.name === name);
      if (!tool) throw new Error(`ferramenta desconhecida: ${name}`);
      const result = await tool.handler(args);
      if (tool.mutates) {
        appendAudit("mcp", "mcp.tool", name, JSON.stringify(args).slice(0, 300));
        for (const a of agents.values()) a.calls += 1;
      }
      return result;
    },
  };

  app.post("/mcp", async (req, reply) => {
    reply.header("Access-Control-Allow-Origin", "*");
    if (!authorized(req)) {
      appendAudit("mcp", "mcp.auth", req.ip, "token ausente ou inválido");
      return reply.code(401).send({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "não autorizado: envie Authorization: Bearer <token>" } });
    }
    const out = await handleMcpMessage(req.body, deps, req.ip);
    if (out === null) return reply.code(202).send();
    return reply.send(out);
  });

  // preflight simples para clientes MCP no navegador
  app.options("/mcp", async (_req, reply) => {
    reply
      .header("Access-Control-Allow-Origin", "*")
      .header("Access-Control-Allow-Headers", "authorization, content-type")
      .header("Access-Control-Allow-Methods", "POST, OPTIONS");
    return reply.code(204).send();
  });

  app.get("/api/mcp/status", async (req): Promise<McpStatus> => {
    const port = config.port();
    return {
      enabled: true,
      endpoint: "/mcp",
      address: lanAddress(port),
      localAddress: `http://127.0.0.1:${port}/mcp`,
      tokenRequiredForRemote: true,
      tools: mcpTools(),
      agents: listAgents(),
      service: {
        state: "online",
        pid: process.pid,
        startedAt: startedAt.toISOString(),
        uptimeSec: Math.round(process.uptime()),
      },
    };
  });
}
