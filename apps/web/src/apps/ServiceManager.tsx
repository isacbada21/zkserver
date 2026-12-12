import { useEffect, useMemo, useState } from "react";
import type { MetricSource, ServiceAction, ServiceInfo, ServiceStartupType } from "@zkshared";
import { Icon } from "../components/icons";
import { Badge, Card, SourceBadge } from "../components/ui";
import { api } from "../lib/api";

type Filter = "all" | "running" | "stopped" | "failed";

const STATE_LABEL: Record<ServiceInfo["state"], string> = {
  running: "Ativo",
  stopped: "Parado",
  failed: "Falhou",
  unknown: "—",
};

const START_LABEL: Record<string, string> = {
  automatic: "Automático",
  manual: "Manual",
  disabled: "Desativado",
  unknown: "—",
};

interface ConfirmState {
  name: string;
  action: ServiceAction;
  startupType?: ServiceStartupType;
  label: string;
}

/**
 * Service Manager — serviços REAIS do SO via API do servidor.
 * Nenhum comando roda no frontend: toda ação passa por
 * POST /api/system/services/:name/actions, com guarda de críticos + auditoria.
 */
export function ServiceManager() {
  const [services, setServices] = useState<ServiceInfo[]>([]);
  const [source, setSource] = useState<MetricSource | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [drafts, setDrafts] = useState<Record<string, ServiceStartupType>>({});
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);

  async function load() {
    setLoading(true);
    try {
      const r = await api.services();
      setServices(r.services);
      setSource(r.source);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "falha ao listar serviços");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const counts = useMemo(
    () => ({
      running: services.filter((s) => s.state === "running").length,
      stopped: services.filter((s) => s.state === "stopped").length,
      failed: services.filter((s) => s.state === "failed").length,
    }),
    [services],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return services.filter((s) => {
      if (filter !== "all" && s.state !== filter) return false;
      if (q && !`${s.name} ${s.description}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [services, query, filter]);

  const canControl = source !== null && source !== "mock";

  async function execute(c: ConfirmState) {
    setBusy(`${c.name}:${c.action}`);
    setBanner(null);
    try {
      const result = await api.controlService(c.name, { action: c.action, startupType: c.startupType });
      setBanner({ ok: true, text: result.message });
      setConfirm(null);
      await load();
    } catch (e) {
      setBanner({ ok: false, text: e instanceof Error ? e.message : "falha na ação" });
      setConfirm(null);
    } finally {
      setBusy(null);
    }
  }

  const draftFor = (s: ServiceInfo): ServiceStartupType => {
    const d = drafts[s.name];
    if (d) return d;
    return s.startMode === "automatic" || s.startMode === "disabled" ? s.startMode : "manual";
  };

  return (
    <div className="view">
      <div className="section-head" style={{ marginTop: 2 }}>
        <h2>Serviços do sistema</h2>
        <div className="spacer" />
        <SourceBadge source={source} />
        <button className="btn" onClick={() => void load()} disabled={loading}>
          <Icon name="clock" size={15} /> {loading ? "Atualizando…" : "Atualizar"}
        </button>
      </div>

      <p className="widget-sub" style={{ margin: "0 2px 16px" }}>
        {services.length} serviços · <span style={{ color: "var(--ok)" }}>{counts.running} ativos</span> ·{" "}
        <span style={{ color: "var(--muted)" }}>{counts.stopped} parados</span> ·{" "}
        <span style={{ color: counts.failed > 0 ? "var(--danger)" : "var(--muted)" }}>{counts.failed} com falha</span>
        {!canControl && source === "mock" ? " · provedor mock: somente leitura de demonstração" : ""}
      </p>

      {banner ? (
        <Card hoverable={false}>
          <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: banner.ok ? "var(--ok)" : "var(--danger)" }}>{banner.text}</p>
        </Card>
      ) : null}
      {banner ? <div style={{ height: 14 }} /> : null}

      {confirm ? (
        <Card hoverable={false}>
          <p style={{ margin: "0 0 12px", fontSize: 14 }}>
            Confirmar: <b>{confirm.label}</b>?
          </p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button className="btn primary" onClick={() => void execute(confirm)} disabled={busy !== null}>
              {busy ? "Executando…" : "Confirmar"}
            </button>
            <button className="btn" onClick={() => setConfirm(null)} disabled={busy !== null}>
              Cancelar
            </button>
          </div>
        </Card>
      ) : null}
      {confirm ? <div style={{ height: 14 }} /> : null}

      <div className="svc-toolbar">
        <input
          className="svc-search"
          type="search"
          placeholder="Buscar por nome ou descrição…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Buscar serviços"
        />
        <div className="svc-filters" role="tablist" aria-label="Filtrar por estado">
          {(
            [
              ["all", "Todos"],
              ["running", "Ativos"],
              ["stopped", "Parados"],
              ["failed", "Falhas"],
            ] as [Filter, string][]
          ).map(([id, label]) => (
            <button key={id} className={filter === id ? "active" : ""} onClick={() => setFilter(id)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <Card hoverable={false}>
          <p style={{ margin: 0, color: "var(--danger)", fontSize: 14 }}>Não foi possível listar os serviços: {error}</p>
        </Card>
      ) : loading && services.length === 0 ? (
        <div className="skeleton" />
      ) : filtered.length === 0 ? (
        <Card hoverable={false}>
          <p className="empty-note" style={{ margin: 0 }}>
            Nenhum serviço corresponde ao filtro. {services.length === 0 ? "(O provedor atual não listou serviços.)" : ""}
          </p>
        </Card>
      ) : (
        <div className="svc-table-wrap">
          <table className="svc-table">
            <thead>
              <tr>
                <th>Serviço</th>
                <th>Estado</th>
                <th>Inicialização</th>
                <th>PID</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {filtered.slice(0, 250).map((s) => (
                <tr key={s.name}>
                  <td>
                    <div className="svc-name">{s.name}</div>
                    <div className="svc-desc">{s.description}</div>
                  </td>
                  <td>
                    <span className="svc-state">
                      <span className={`dot ${s.state}`} /> {STATE_LABEL[s.state]}
                    </span>
                    {s.demo ? <span style={{ marginLeft: 8 }}><Badge tone="demo">demo</Badge></span> : null}
                    {s.state === "failed" ? <span style={{ marginLeft: 8 }}><Badge tone="warn">falha</Badge></span> : null}
                  </td>
                  <td>
                    <div className="svc-startup">
                      <select
                        value={draftFor(s)}
                        disabled={!canControl || s.demo}
                        onChange={(e) => setDrafts((d) => ({ ...d, [s.name]: e.target.value as ServiceStartupType }))}
                        aria-label={`Inicialização de ${s.name}`}
                      >
                        <option value="automatic">Automático</option>
                        {source !== "linux" ? <option value="manual">Manual</option> : null}
                        <option value="disabled">Desativado</option>
                      </select>
                      <button
                        className="btn sm"
                        disabled={!canControl || s.demo || busy !== null || draftFor(s) === s.startMode}
                        onClick={() =>
                          setConfirm({
                            name: s.name,
                            action: "set-startup",
                            startupType: draftFor(s),
                            label: `definir inicialização de "${s.name}" como ${START_LABEL[draftFor(s)]}`,
                          })
                        }
                      >
                        Aplicar
                      </button>
                    </div>
                    <div className="svc-desc">atual: {START_LABEL[s.startMode ?? "unknown"]}</div>
                  </td>
                  <td>{s.pid ?? "—"}</td>
                  <td>
                    <div className="svc-actions">
                      <button
                        className="btn sm"
                        disabled={!canControl || s.demo || s.state === "running" || busy !== null}
                        onClick={() => setConfirm({ name: s.name, action: "start", label: `iniciar "${s.name}"` })}
                      >
                        Iniciar
                      </button>
                      <button
                        className="btn sm"
                        disabled={!canControl || s.demo || s.state === "stopped" || busy !== null}
                        onClick={() => setConfirm({ name: s.name, action: "stop", label: `parar "${s.name}"` })}
                      >
                        Parar
                      </button>
                      <button
                        className="btn sm"
                        disabled={!canControl || s.demo || s.state === "unknown" || busy !== null}
                        onClick={() => setConfirm({ name: s.name, action: "restart", label: `reiniciar "${s.name}"` })}
                      >
                        Reiniciar
                      </button>
                    </div>
                    {busy === `${s.name}:start` || busy === `${s.name}:stop` || busy === `${s.name}:restart` ? (
                      <div className="svc-desc">executando…</div>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length > 250 ? <p className="empty-note">Mostrando os primeiros 250 — refine a busca.</p> : null}
        </div>
      )}

      <p className="widget-sub" style={{ marginTop: 20 }}>
        Ações passam pela guarda do servidor (serviços críticos de boot/sessão não podem ser parados) e são registradas
        em auditoria. No Windows, controlar serviços exige rodar o ZKSERVER como administrador; no Linux, root/polkit.
        Logs por serviço chegam na próxima etapa do módulo.
      </p>
    </div>
  );
}
