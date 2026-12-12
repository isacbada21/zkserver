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
  CREATE TABLE IF NOT EXISTS settings_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    key TEXT NOT NULL,
    old_value TEXT,
    new_value TEXT,
    actor TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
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

function parseStoredJson(text: string | null): unknown {
  if (text === null) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

export function appendSettingHistory(key: string, oldValue: unknown, newValue: unknown, actor: string): void {
  try {
    db.prepare("INSERT INTO settings_history (key, old_value, new_value, actor) VALUES (?, ?, ?, ?)").run(
      key,
      JSON.stringify(oldValue ?? null),
      JSON.stringify(newValue ?? null),
      actor,
    );
  } catch {
    // histórico nunca derruba a aplicação
  }
}

export function listSettingHistory(limit = 30): import("@zkshared").SettingHistoryEntry[] {
  const safe = Math.max(1, Math.min(200, Math.floor(limit) || 30));
  interface HRow { id: number; key: string; old_value: string | null; new_value: string | null; actor: string; created_at: string }
  const rows = db
    .prepare("SELECT id, key, old_value, new_value, actor, created_at FROM settings_history ORDER BY id DESC LIMIT ?")
    .all(safe) as unknown as HRow[];
  return rows.map((r) => ({
    id: r.id,
    key: r.key,
    oldValue: parseStoredJson(r.old_value),
    newValue: parseStoredJson(r.new_value),
    actor: r.actor,
    createdAt: r.created_at,
  }));
}

export function listAudit(limit = 50): import("@zkshared").AuditEntry[] {
  const safe = Math.max(1, Math.min(200, Math.floor(limit) || 50));
  const rows = db
    .prepare("SELECT id, actor, action, target, details, created_at FROM audit_log ORDER BY id DESC LIMIT ?")
    .all(safe) as unknown as AuditRow[];
  return rows.map((r) => ({ id: r.id, actor: r.actor, action: r.action, target: r.target, details: r.details, createdAt: r.created_at }));
}
