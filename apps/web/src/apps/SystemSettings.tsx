import { useEffect, useMemo, useState } from "react";
import type {
  CapabilitiesResponse,
  ServerIdentity,
  SettingCategoryId,
  SettingDescriptor,
  SettingHistoryEntry,
} from "@zkshared";
import { Icon, type IconName } from "../components/icons";
import { Badge, Card, SourceBadge, fmtBytes, fmtUptime } from "../components/ui";
import { api } from "../lib/api";

const CATEGORY_ICONS: Record<SettingCategoryId, IconName> = {
  os: "monitor",
  hardware: "cpu",
  "cpu-memory": "activity",
  storage: "database",
  network: "wifi",
  "energy-thermal": "battery",
  security: "shield",
  services: "server",
  "applications-runtimes": "boxes",
  containers: "database",
  "usb-android": "smartphone",
  ai: "sparkles",
  interface: "sliders",
};

const EDITABLE_KEYS = new Set(["metrics.intervalSec", "ui.accent"]);

/**
 * Centro de Configurações — consome o System Configuration Engine.
 * Nada aqui monta comando: só lê descritores (discovery real do host) e
 * aplica chaves editáveis via PUT validado (com histórico e restauração).
 */
export function SystemSettings() {
  const [caps, setCaps] = useState<CapabilitiesResponse | null>(null);
  const [history, setHistory] = useState<SettingHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [selectedCat, setSelectedCat] = useState<SettingCategoryId | null>(null);
  const [query, setQuery] = useState("");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmRestoreId, setConfirmRestoreId] = useState<number | null>(null);
  const [identity, setIdentity] = useState<ServerIdentity | null>(null);
  const [idDraft, setIdDraft] = useState({ adminName: "", serverName: "" });
  const [idBusy, setIdBusy] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const [c, h] = await Promise.all([api.capabilities(), api.settingsHistory(30)]);
      setCaps(c);
      setHistory(h.history);
      setSelectedCat((prev) => prev ?? c.categories[0]?.id ?? null);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "falha ao carregar configurações");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    api
      .identity()
      .then((r) => {
        setIdentity(r.identity);
        if (r.identity) setIdDraft({ adminName: r.identity.adminName, serverName: r.identity.serverName });
      })
      .catch(() => undefined);
  }, []);

  async function saveIdentity() {
    setIdBusy(true);
    setBanner(null);
    try {
      const r = await api.saveIdentity({ adminName: idDraft.adminName.trim(), serverName: idDraft.serverName.trim() });
      setIdentity(r.identity);
      setIdDraft(r.identity);
      setBanner({ ok: true, text: "Identidade do servidor atualizada." });
      // reflete na hora na sidebar/topbar
      window.dispatchEvent(new Event("zk:identity-changed"));
    } catch (e) {
      setBanner({ ok: false, text: e instanceof Error ? e.message : "falha ao salvar identidade" });
    } finally {
      setIdBusy(false);
    }
  }

  const category = useMemo(
    () => caps?.categories.find((c) => c.id === selectedCat) ?? caps?.categories[0] ?? null,
    [caps, selectedCat],
  );

  const visibleSettings = useMemo(() => {
    if (!category) return [];
    const q = query.trim().toLowerCase();
    if (!q) return category.settings;
    return category.settings.filter((s) => `${s.label} ${s.description} ${s.key}`.toLowerCase().includes(q));
  }, [category, query]);

  async function apply(key: string, value: unknown) {
    setBusyKey(key);
    setBanner(null);
    try {
      const r = await api.applySetting(key, value);
      if (key === "ui.accent" && typeof value === "string") {
        document.documentElement.dataset.accent = value;
      }
      setBanner({ ok: true, text: r.message });
      await load();
    } catch (e) {
      setBanner({ ok: false, text: e instanceof Error ? e.message : "falha ao aplicar" });
    } finally {
      setBusyKey(null);
      setConfirmRestoreId(null);
    }
  }

  if (loading && !caps) {
    return (
      <div className="view">
        <div className="skeleton" />
      </div>
    );
  }

  if (error && !caps) {
    return (
      <div className="view">
        <Card hoverable={false}>
          <p style={{ margin: 0, color: "var(--danger)", fontSize: 14 }}>Não foi possível carregar as configurações: {error}</p>
        </Card>
      </div>
    );
  }
  if (!caps || !category) return null;

  return (
    <div className="view">
      <div className="section-head" style={{ marginTop: 2 }}>
        <h2>Centro de Configurações</h2>
        <div className="spacer" />
        <SourceBadge source={caps.platform} />
        <button className="btn" onClick={() => void load()} disabled={loading}>
          <Icon name="clock" size={15} /> {loading ? "Atualizando…" : "Atualizar"}
        </button>
      </div>
      <p className="widget-sub" style={{ margin: "0 2px 18px" }}>
        Descoberta real deste host — o que está indisponível aparece como indisponível, nunca como zero. Alterações
        passam pelo motor de configurações (validação → aplicação → histórico) e ficam registradas.
      </p>

      <Card hoverable={false}>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 6 }}>
          <b style={{ fontSize: 15 }}>Identidade do servidor</b>
          <Badge tone="accent">personalização</Badge>
        </div>
        <p className="widget-sub" style={{ margin: "0 0 10px" }}>
          Nomes usados no painel e na identificação do servidor. Não é cadastro nem login.
        </p>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <input
            className="am-input"
            style={{ width: 180 }}
            value={idDraft.adminName}
            maxLength={40}
            placeholder="Administrador"
            aria-label="Nome do administrador"
            onChange={(e) => setIdDraft((d) => ({ ...d, adminName: e.target.value }))}
          />
          <input
            className="am-input"
            style={{ width: 220 }}
            value={idDraft.serverName}
            maxLength={40}
            placeholder="Nome do servidor"
            aria-label="Nome do servidor"
            onChange={(e) => setIdDraft((d) => ({ ...d, serverName: e.target.value }))}
          />
          <button
            className="btn sm primary"
            disabled={idBusy || idDraft.adminName.trim().length === 0 || idDraft.serverName.trim().length === 0}
            onClick={() => void saveIdentity()}
          >
            {idBusy ? "Salvando…" : "Salvar nomes"}
          </button>
          {identity ? (
            <span className="widget-sub" style={{ margin: 0 }}>
              atual: <b style={{ color: "var(--text)" }}>{identity.adminName}</b> · {identity.serverName}
            </span>
          ) : null}
        </div>
      </Card>
      <div style={{ height: 14 }} />

      {banner ? (
        <>
          <Card hoverable={false}>
            <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: banner.ok ? "var(--ok)" : "var(--danger)" }}>{banner.text}</p>
          </Card>
          <div style={{ height: 14 }} />
        </>
      ) : null}

      <div className="settings-layout">
        <nav className="card set-cats" aria-label="Categorias de configuração">
          {caps.categories.map((c) => (
            <button
              key={c.id}
              className={category.id === c.id ? "active" : ""}
              onClick={() => {
                setSelectedCat(c.id);
                setQuery("");
              }}
            >
              <Icon name={CATEGORY_ICONS[c.id]} size={17} />
              <span>{c.label}</span>
              <span className="set-cat-count">{c.settings.length}</span>
            </button>
          ))}
        </nav>

        <div>
          <input
            className="svc-search"
            style={{ width: "100%", marginBottom: 14 }}
            type="search"
            placeholder={`Buscar em ${category.label}…`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Buscar configurações na categoria"
          />
          <div style={{ display: "grid", gap: 12 }}>
            {visibleSettings.length === 0 ? (
              <Card hoverable={false}><p className="empty-note" style={{ margin: 0 }}>Nada nesta categoria para a busca.</p></Card>
            ) : (
              visibleSettings.map((s) => (
                <SettingRow key={s.key} desc={s} busy={busyKey === s.key} onApply={(v) => void apply(s.key, v)} />
              ))
            )}
          </div>
        </div>
      </div>

      <div className="section-head">
        <h2>Histórico de alterações</h2>
        <div className="spacer" />
        <Badge>{`${history.length} registro(s)`}</Badge>
      </div>
      {history.length === 0 ? (
        <Card hoverable={false}><p className="empty-note" style={{ margin: 0 }}>Nenhuma alteração aplicada ainda nesta instalação.</p></Card>
      ) : (
        <div style={{ display: "grid", gap: 10 }}>
          {history.map((h) => (
            <Card key={h.id} hoverable={false}>
              <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <code style={{ fontWeight: 700 }}>{h.key}</code>
                <span className="widget-sub" style={{ margin: 0 }}>
                  {formatValue(h.oldValue)} → <b style={{ color: "var(--text)" }}>{formatValue(h.newValue)}</b>
                </span>
                <span style={{ flex: 1 }} />
                <span className="widget-sub" style={{ margin: 0 }}>{h.createdAt} · {h.actor}</span>
                {EDITABLE_KEYS.has(h.key) ? (
                  confirmRestoreId === h.id ? (
                    <>
                      <button className="btn sm" disabled={busyKey !== null} onClick={() => void apply(h.key, h.oldValue)} style={{ color: "var(--warn)" }}>
                        Confirmar restauração
                      </button>
                      <button className="btn sm" onClick={() => setConfirmRestoreId(null)}>Cancelar</button>
                    </>
                  ) : (
                    <button className="btn sm" disabled={busyKey !== null} onClick={() => setConfirmRestoreId(h.id)}>
                      Restaurar
                    </button>
                  )
                ) : null}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function SettingRow({ desc, busy, onApply }: { desc: SettingDescriptor; busy: boolean; onApply: (v: unknown) => void }) {
  const [draft, setDraft] = useState<string>(String(desc.value ?? ""));
  useEffect(() => {
    setDraft(String(desc.value ?? ""));
  }, [desc.value]);

  const changed = String(draft) !== String(desc.value ?? "");
  const stateBadge =
    desc.state === "available" ? (
      <Badge tone="ok">disponível</Badge>
    ) : desc.state === "requires-restart" ? (
      <Badge tone="warn">requer reinício</Badge>
    ) : desc.state === "insufficient-permission" ? (
      <Badge tone="warn">sem permissão</Badge>
    ) : (
      <Badge>indisponível</Badge>
    );

  return (
    <Card hoverable={false}>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 6 }}>
        <b style={{ fontSize: 15 }}>{desc.label}</b>
        {stateBadge}
        {desc.editable ? <Badge tone="accent">editável · nível {desc.requiresLevel}</Badge> : null}
        {desc.restartRequired ? <Badge tone="warn">requer reinício</Badge> : null}
      </div>
      <p className="widget-sub" style={{ margin: "0 0 10px" }}>{desc.description}</p>

      {desc.editable && desc.control === "number" ? (
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <input
            className="am-input"
            style={{ width: 140 }}
            type="number"
            min={desc.min}
            max={desc.max}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-label={desc.label}
          />
          {desc.unit ? <span className="widget-sub" style={{ margin: 0 }}>{desc.unit}{desc.min !== undefined && desc.max !== undefined ? ` (${desc.min}–${desc.max})` : ""}</span> : null}
          <button className="btn sm primary" disabled={busy || !changed} onClick={() => onApply(Number(draft))}>
            {busy ? "Aplicando…" : "Aplicar"}
          </button>
        </div>
      ) : desc.editable && desc.control === "select" ? (
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <select className="am-input" style={{ width: 200 }} value={draft} onChange={(e) => setDraft(e.target.value)} aria-label={desc.label}>
            {(desc.options ?? []).map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
          <button className="btn sm primary" disabled={busy || !changed} onClick={() => onApply(draft)}>
            {busy ? "Aplicando…" : "Aplicar"}
          </button>
        </div>
      ) : (
        <div className="set-value">{formatDescriptorValue(desc)}</div>
      )}

      {desc.message ? <p className="widget-sub" style={{ margin: "8px 0 0" }}>{desc.message}</p> : null}
    </Card>
  );
}

function formatDescriptorValue(desc: SettingDescriptor): string {
  const v = desc.value;
  if (v === null || v === undefined) return "indisponível";
  if (typeof v === "boolean") return v ? "Sim" : "Não";
  if (typeof v === "number") {
    if (desc.key.includes("Bytes")) return fmtBytes(v);
    if (desc.key.endsWith("uptimeSec")) return fmtUptime(v);
    if (desc.key.includes("percent") || desc.key.includes("Percent")) return `${Math.round(v)}%`;
    if (desc.unit) return `${v} ${desc.unit}`;
    return String(v);
  }
  if (Array.isArray(v)) {
    if (v.length === 0) return "indisponível";
    if (desc.key === "storage.disks") {
      return (v as Array<{ mount: string; percent: number | null; freeBytes: number | null }>).map(
        (d) => `${d.mount} ${d.percent === null ? "—" : `${Math.round(d.percent)}%`}${d.freeBytes !== null ? ` (${fmtBytes(d.freeBytes)} livres)` : ""}`,
      ).join(" · ");
    }
    if (desc.key === "thermal.zones") {
      return (v as Array<{ label: string; celsius: number }>).map((t) => `${t.label}: ${t.celsius}°C`).join(" · ");
    }
    if (desc.key === "applications.runtimes") {
      const list = v as Array<{ available: boolean }>;
      return `${list.filter((r) => r.available).length}/${list.length} detectados`;
    }
    return `${v.length} item(ns)`;
  }
  if (typeof v === "object") {
    const b = v as { percent?: number; status?: string };
    if (typeof b.percent === "number") return `${b.percent}%${b.status ? ` · ${b.status}` : ""}`;
    return "—";
  }
  return String(v);
}

function formatValue(v: unknown): string {
  if (v === null || v === undefined) return "indisponível";
  if (typeof v === "boolean") return v ? "Sim" : "Não";
  if (typeof v === "number") return String(v);
  if (typeof v === "string") return v;
  return JSON.stringify(v);
}
