import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { config } from "./config.js";

// SQLite embutido do Node (>=22): zero módulo nativo para compilar no ARM.
fs.mkdirSync(config.dataDir, { recursive: true });
const dbPath = path.join(config.dataDir, "zkserver.sqlite");

export const db = new DatabaseSync(dbPath);
db.exec("PRAGMA journal_mode = WAL");
db.exec("PRAGMA foreign_keys = ON");
db.exec(`
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor TEXT NOT NULL,
    action TEXT NOT NULL,
    target TEXT NOT NULL,
    details TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS applications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    technology TEXT NOT NULL,
    version TEXT,
    working_dir TEXT NOT NULL DEFAULT '.',
    executable TEXT,
    args_json TEXT NOT NULL DEFAULT '[]',
    dependencies_json TEXT NOT NULL DEFAULT '[]',
    auto_start INTEGER NOT NULL DEFAULT 0,
    restart_policy TEXT NOT NULL DEFAULT 'never',
    config_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

interface SettingRow {
  key: string;
  value: string;
}

export function getSetting<T>(key: string): T | undefined {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(key) as unknown as SettingRow | undefined;
  if (!row) return undefined;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return row.value as T;
  }
}

export function setSetting(key: string, value: unknown): void {
  db.prepare(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')",
  ).run(key, JSON.stringify(value));
}

export function getAllSettings(): Record<string, unknown> {
  const rows = db.prepare("SELECT key, value FROM settings ORDER BY key").all() as unknown as SettingRow[];
  const out: Record<string, unknown> = {};
  for (const r of rows) {
    try {
      out[r.key] = JSON.parse(r.value);
    } catch {
      out[r.key] = r.value;
    }
  }
  return out;
}

interface AuditRow {
  id: number;
  actor: string;
  action: string;
  target: string;
  details: string | null;
  created_at: string;
}

/** Registra uma ação administrativa (sucesso ou tentativa). Ator "local" até existir auth (Etapa 5). */
export function appendAudit(actor: string, action: string, target: string, details: string | null): void {
  try {
    db.prepare("INSERT INTO audit_log (actor, action, target, details) VALUES (?, ?, ?, ?)").run(actor, action, target, details);
  } catch {
    // auditoria nunca derruba a operação principal
  }
}

export function listAudit(limit = 50): import("@zkshared").AuditEntry[] {
  const safe = Math.max(1, Math.min(200, Math.floor(limit) || 50));
  const rows = db
    .prepare("SELECT id, actor, action, target, details, created_at FROM audit_log ORDER BY id DESC LIMIT ?")
    .all(safe) as unknown as AuditRow[];
  return rows.map((r) => ({ id: r.id, actor: r.actor, action: r.action, target: r.target, details: r.details, createdAt: r.created_at }));
}
