import { useEffect, useMemo, useState } from "react";
import type { MetricSource, ProcessInfo } from "@zkshared";
import { Icon } from "../components/icons";
import { Badge, Card, Meter, SourceBadge, fmtBytes } from "../components/ui";
import { api } from "../lib/api";

type SortKey = "cpu" | "mem" | "pid" | "name";

const STATE_LABEL: Record<ProcessInfo["state"], string> = {
  running: "Executando",
  sleeping: "Dormindo",
  zombie: "Zumbi",
  unknown: "—",
};

/**
 * Process Manager — processos reais do host (Nível 1 leitura; encerrar = Nível 2
 * com confirmação no servidor + guarda de protegidos + auditoria).
 * CPU% é calculado por delta entre atualizações: na 1ª leitura pode vir "—".
 */
export function ProcessManager() {
  const [processes, setProcesses] = useState<ProcessInfo[]>([]);
  const [source, setSource] = useState<MetricSource | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("cpu");
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmKill, setConfirmKill] = useState<ProcessInfo | null>(null);
  const [busyPid, setBusyPid] = useState<number | null>(null);

  async function load() {
    try {
      const r = await api.processes(300);
      setProcesses(r.processes);
      setSource(r.source);
      setError(null);
      if (confirmKill && !r.processes.some((p) => p.pid === confirmKill.pid)) setConfirmKill(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "falha ao listar processos");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!autoRefresh) return;
    const t = setInterval(() => void load(), 5000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRefresh]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = processes.filter(
      (p) => !q || p.name.toLowerCase().includes(q) || String(p.pid).includes(q),
    );
    const sorted = [...filtered];
    switch (sort) {
      case "cpu":
        sorted.sort((a, b) => (b.cpuPercent ?? -1) - (a.cpuPercent ?? -1));
        break;
      case "mem":
        sorted.sort((a, b) => (b.memBytes ?? 0) - (a.memBytes ?? 0));
        break;
      case "pid":
        sorted.sort((a, b) => a.pid - b.pid);
        break;
      case "name":
        sorted.sort((a, b) => a.name.localeCompare(b.name));
        break;
    }
    return sorted;
  }, [processes, query, sort]);

  const topCpu = useMemo(
    () => [...processes].filter((p) => p.cpuPercent !== null).sort((a, b) => (b.cpuPercent ?? 0) - (a.cpuPercent ?? 0))[0],
    [processes],
  );

  async function executeKill(p: ProcessInfo) {
    setBusyPid(p.pid);
    setBanner(null);
    try {
      const r = await api.killProcess(p.pid);
      setBanner({ ok: true, text: r.message });
      setConfirmKill(null);
      await load();
    } catch (e) {
      setBanner({ ok: false, text: e instanceof Error ? e.message : "falha ao encerrar" });
      setConfirmKill(null);
    } finally {
      setBusyPid(null);
    }
  }

  return (
    <div className="view">
      <div className="section-head" style={{ marginTop: 2 }}>
        <h2>Processos</h2>
        <div className="spacer" />
        <SourceBadge source={source} />
        <label className="am-check" style={{ paddingBottom: 0 }}>
          <input type="checkbox" checked={autoRefresh} onChange={(e) => setAutoRefresh(e.target.checked)} />
          Auto (5s)
        </label>
        <button className="btn" onClick={() => void load()} disabled={loading}>
          <Icon name="clock" size={15} /> {loading ? "Lendo…" : "Atualizar"}
        </button>
      </div>

      <p className="widget-sub" style={{ margin: "0 2px 16px" }}>
        {processes.length} processos visíveis
        {topCpu ? (
          <>
            {" "}· maior CPU: <b style={{ color: "var(--text)" }}>{topCpu.name}</b> (PID {topCpu.pid}){" "}
            {(topCpu.cpuPercent ?? 0).toFixed(1)}%
          </>
        ) : (
          " · CPU% aparece na segunda atualização (é calculada entre leituras)"
        )}
        {source === "mock" ? " · provedor mock: lista de demonstração, encerrar desativado" : ""}
      </p>

      {banner ? (
        <>
          <Card hoverable={false}>
            <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: banner.ok ? "var(--ok)" : "var(--danger)" }}>{banner.text}</p>
          </Card>
          <div style={{ height: 14 }} />
        </>
      ) : null}

      {confirmKill ? (
        <>
          <Card hoverable={false}>
            <p style={{ margin: "0 0 12px", fontSize: 14 }}>
              Encerrar <b>{confirmKill.name}</b> (PID {confirmKill.pid})? Dados não salvos do programa serão perdidos.
            </p>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button className="btn primary" disabled={busyPid !== null} onClick={() => void executeKill(confirmKill)}>
                {busyPid !== null ? "Encerrando…" : "Encerrar processo"}
              </button>
              <button className="btn" disabled={busyPid !== null} onClick={() => setConfirmKill(null)}>Cancelar</button>
            </div>
          </Card>
          <div style={{ height: 14 }} />
        </>
      ) : null}

      <div className="svc-toolbar">
        <input
          className="svc-search"
          type="search"
          placeholder="Buscar por nome ou PID…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Buscar processos"
        />
        <div className="svc-filters" role="tablist" aria-label="Ordenar por">
          {(
            [
              ["cpu", "CPU"],
              ["mem", "RAM"],
              ["name", "Nome"],
              ["pid", "PID"],
            ] as [SortKey, string][]
          ).map(([id, label]) => (
            <button key={id} className={sort === id ? "active" : ""} onClick={() => setSort(id)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <Card hoverable={false}><p style={{ margin: 0, color: "var(--danger)", fontSize: 14 }}>Falha ao listar processos: {error}</p></Card>
      ) : loading && processes.length === 0 ? (
        <div className="skeleton" />
      ) : visible.length === 0 ? (
        <Card hoverable={false}><p className="empty-note" style={{ margin: 0 }}>Nenhum processo corresponde à busca.</p></Card>
      ) : (
        <div className="svc-table-wrap">
          <table className="svc-table">
            <thead>
              <tr>
                <th>Processo</th>
                <th>CPU</th>
                <th>Memória</th>
                <th>Estado</th>
                <th>Ação</th>
              </tr>
            </thead>
            <tbody>
              {visible.slice(0, 250).map((p) => (
                <tr key={p.pid}>
                  <td>
                    <div className="svc-name">{p.name}</div>
                    <div className="svc-desc">PID {p.pid}{p.demo ? " · demo" : ""}</div>
                  </td>
                  <td>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 150 }}>
                      <span style={{ flex: "1 1 70px", maxWidth: 110 }}><Meter percent={p.cpuPercent ?? 0} /></span>
                      <b>{p.cpuPercent === null ? "—" : `${p.cpuPercent.toFixed(1)}%`}</b>
                    </div>
                  </td>
                  <td>
                    {p.memBytes !== null ? fmtBytes(p.memBytes) : "—"}
                    {p.memPercent !== null ? <span className="svc-desc"> · {p.memPercent.toFixed(1)}%</span> : null}
                  </td>
                  <td><span className="svc-state"><span className={`dot ${p.state === "running" ? "running" : p.state === "zombie" ? "failed" : "unknown"}`} />{STATE_LABEL[p.state]}</span></td>
                  <td>
                    <button
                      className="btn sm"
                      disabled={source === "mock" || p.demo === true || p.pid <= 4 || busyPid !== null}
                      title={p.pid <= 4 ? "Processo protegido do sistema" : "Encerrar processo"}
                      onClick={() => setConfirmKill(p)}
                      style={{ color: "var(--danger)" }}
                    >
                      Encerrar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {visible.length > 250 ? <p className="empty-note">Mostrando os primeiros 250 — refine a busca.</p> : null}
        </div>
      )}

      <p className="widget-sub" style={{ marginTop: 20 }}>
        Encerrar exige confirmação, passa pela guarda (processos críticos e o próprio ZKSERVER são recusados) e é
        registrado em auditoria. CPU% é a fração da capacidade total, calculada entre atualizações.
      </p>
    </div>
  );
}
