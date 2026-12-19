import fs from "node:fs";
import type { FastifyInstance } from "fastify";
import type { ApplicationRecord } from "@zkshared";
import { appendAudit, db } from "../db.js";
import { config } from "../config.js";
import { validateApplicationInput } from "../core/application-validation.js";
import { AppRunnerError, appRunner, withRuntime } from "../core/app-runner.js";

/**
 * Application Manager — Fase 1: cadastro e persistência (SQLite).
 * Execução/instalação NÃO acontecem aqui (Fase 2+): o comando é só registrado,
 * validado para ser executável via argv no futuro (sem shell).
 */

interface AppRow {
  id: number;
  name: string;
  description: string;
  technology: string;
  version: string | null;
  working_dir: string;
  executable: string | null;
  args_json: string;
  dependencies_json: string;
  auto_start: number;
  restart_policy: string;
  config_json: string;
  created_at: string;
  updated_at: string;
}

function parseJsonArray(text: string): string[] {
  try {
    const v = JSON.parse(text) as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function parseJsonObject(text: string): Record<string, unknown> {
  try {
    const v = JSON.parse(text) as unknown;
    return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function toRecord(r: AppRow): ApplicationRecord {
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    technology: r.technology as ApplicationRecord["technology"],
    version: r.version,
    workingDir: r.working_dir,
    executable: r.executable,
    args: parseJsonArray(r.args_json),
    dependencies: parseJsonArray(r.dependencies_json),
    autoStart: r.auto_start === 1,
    restartPolicy: r.restart_policy as ApplicationRecord["restartPolicy"],
    config: parseJsonObject(r.config_json),
    state: "registered",
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function getById(id: number): ApplicationRecord | undefined {
  const row = db.prepare("SELECT * FROM applications WHERE id = ?").get(id) as unknown as AppRow | undefined;
  return row ? toRecord(row) : undefined;
}

function parseId(raw: string): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export async function applicationsRoutes(app: FastifyInstance): Promise<void> {
  fs.mkdirSync(config.appsDir, { recursive: true });

  app.get("/api/applications", async () => {
    const rows = db.prepare("SELECT * FROM applications ORDER BY name COLLATE NOCASE").all() as unknown as AppRow[];
    return { applications: rows.map(toRecord).map(withRuntime) };
  });

  app.post<{ Body: unknown }>("/api/applications", async (req, reply) => {
    const validation = validateApplicationInput(req.body, { partial: false });
    if (!validation.ok) return reply.code(400).send({ error: validation.message });
    const v = validation.value as {
      name: string; description: string; technology: string; version: string | null;
      workingDir: string; executable: string | null; args: string[]; dependencies: string[];
      autoStart: boolean; restartPolicy: string; config: Record<string, unknown>;
    };
    const info = db
      .prepare(
        `INSERT INTO applications
           (name, description, technology, version, working_dir, executable, args_json, dependencies_json, auto_start, restart_policy, config_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        v.name, v.description, v.technology, v.version, v.workingDir, v.executable,
        JSON.stringify(v.args), JSON.stringify(v.dependencies), v.autoStart ? 1 : 0,
        v.restartPolicy, JSON.stringify(v.config),
      );
    const created = getById(Number(info.lastInsertRowid));
    appendAudit("local", "application.create", v.name, `technology=${v.technology} workingDir=${v.workingDir}`);
    return reply.code(201).send({ application: created ? withRuntime(created) : created });
  });

  app.get<{ Params: { id: string } }>("/api/applications/:id", async (req, reply) => {
    const id = parseId(req.params.id);
    if (id === null) return reply.code(400).send({ error: "id inválido" });
    const found = getById(id);
    if (!found) return reply.code(404).send({ error: "aplicação não encontrada" });
    return { application: withRuntime(found) };
  });

  app.patch<{ Params: { id: string }; Body: unknown }>("/api/applications/:id", async (req, reply) => {
    const id = parseId(req.params.id);
    if (id === null) return reply.code(400).send({ error: "id inválido" });
    const existing = getById(id);
    if (!existing) return reply.code(404).send({ error: "aplicação não encontrada" });
    const validation = validateApplicationInput(req.body, { partial: true });
    if (!validation.ok) return reply.code(400).send({ error: validation.message });
    const v = validation.value;

    const colOf: Record<string, string> = {
      name: "name", description: "description", technology: "technology", version: "version",
      workingDir: "working_dir", executable: "executable", restartPolicy: "restart_policy",
    };
    const sets: string[] = [];
    const params: Array<string | number | null> = [];
    for (const [field, col] of Object.entries(colOf)) {
      if (field in v) { sets.push(`${col} = ?`); params.push(v[field] as string | number | null); }
    }
    if ("args" in v) { sets.push("args_json = ?"); params.push(JSON.stringify(v.args)); }
    if ("dependencies" in v) { sets.push("dependencies_json = ?"); params.push(JSON.stringify(v.dependencies)); }
    if ("autoStart" in v) { sets.push("auto_start = ?"); params.push(v.autoStart ? 1 : 0); }
    if ("config" in v) { sets.push("config_json = ?"); params.push(JSON.stringify(v.config)); }
    if (sets.length === 0) return reply.code(400).send({ error: "nenhum campo para atualizar" });

    db.prepare(`UPDATE applications SET ${sets.join(", ")}, updated_at = datetime('now') WHERE id = ?`).run(...params, id);
    const updated = getById(id);
    appendAudit("local", "application.update", updated?.name ?? String(id), `fields=${Object.keys(v).join(",")}`);
    return { application: updated ? withRuntime(updated) : updated };
  });

  // ---- Fase 2: execução controlada (supervisor em core/app-runner.ts) ----

  function runnerFail(reply: { code: (n: number) => { send: (b: unknown) => unknown } }, err: unknown, auditTarget: string, action: string) {
    if (err instanceof AppRunnerError) {
      appendAudit("local", `application.${action}`, auditTarget, `erro ${err.status}: ${err.message}`);
      return reply.code(err.status).send({ error: err.message });
    }
    app.log.error(err);
    return reply.code(500).send({ error: err instanceof Error ? err.message : "erro inesperado" });
  }

  app.post<{ Params: { id: string } }>("/api/applications/:id/start", async (req, reply) => {
    const id = parseId(req.params.id);
    if (id === null) return reply.code(400).send({ error: "id inválido" });
    const record = getById(id);
    if (!record) return reply.code(404).send({ error: "aplicação não encontrada" });
    try {
      const { pid } = appRunner.start(record);
      appendAudit("local", "application.start", record.name, `pid=${pid}`);
      return { application: withRuntime(record), pid, message: `Aplicação "${record.name}" iniciada (PID ${pid}).` };
    } catch (err) {
      return runnerFail(reply, err, record.name, "start");
    }
  });

  app.post<{ Params: { id: string } }>("/api/applications/:id/stop", async (req, reply) => {
    const id = parseId(req.params.id);
    if (id === null) return reply.code(400).send({ error: "id inválido" });
    const record = getById(id);
    if (!record) return reply.code(404).send({ error: "aplicação não encontrada" });
    try {
      await appRunner.stop(id, record.name);
      appendAudit("local", "application.stop", record.name, "parada pelo usuário");
      return { application: withRuntime(record), pid: null, message: `Aplicação "${record.name}" parada.` };
    } catch (err) {
      return runnerFail(reply, err, record.name, "stop");
    }
  });

  app.post<{ Params: { id: string } }>("/api/applications/:id/restart", async (req, reply) => {
    const id = parseId(req.params.id);
    if (id === null) return reply.code(400).send({ error: "id inválido" });
    const record = getById(id);
    if (!record) return reply.code(404).send({ error: "aplicação não encontrada" });
    try {
      const { pid } = await appRunner.restart(record);
      appendAudit("local", "application.restart", record.name, `pid=${pid}`);
      return { application: withRuntime(record), pid, message: `Aplicação "${record.name}" reiniciada (PID ${pid}).` };
    } catch (err) {
      return runnerFail(reply, err, record.name, "restart");
    }
  });

  app.get<{ Params: { id: string }; Querystring: { lines?: string } }>("/api/applications/:id/logs", async (req, reply) => {
    const id = parseId(req.params.id);
    if (id === null) return reply.code(400).send({ error: "id inválido" });
    if (!getById(id)) return reply.code(404).send({ error: "aplicação não encontrada" });
    const lines = Number.parseInt(req.query.lines ?? "200", 10);
    return { logs: appRunner.getLogs(id, Number.isFinite(lines) ? lines : 200) };
  });

  app.delete<{ Params: { id: string }; Body: { confirm?: unknown } }>("/api/applications/:id", async (req, reply) => {
    const id = parseId(req.params.id);
    if (id === null) return reply.code(400).send({ error: "id inválido" });
    if (req.body?.confirm !== true) {
      return reply.code(400).send({ error: 'exclusão exige confirmação explícita: envie {"confirm":true}' });
    }
    const existing = getById(id);
    if (!existing) return reply.code(404).send({ error: "aplicação não encontrada" });
    if (appRunner.isRunning(id)) {
      return reply.code(409).send({ error: `Aplicação "${existing.name}" está em execução — pare-a antes de remover` });
    }
    db.prepare("DELETE FROM applications WHERE id = ?").run(id);
    appRunner.cancel(id);
    appendAudit("local", "application.delete", existing.name, `technology=${existing.technology}`);
    return { deleted: true, id, name: existing.name };
  });
}
