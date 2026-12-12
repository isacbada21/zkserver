import { useEffect, useState } from "react";
import type { ServiceInfo, SystemMetrics } from "@zkshared";
import { Icon } from "../components/icons";
import { Badge, Card, Gauge, Meter, SourceBadge, Sparkline, fmtBytes, fmtRate, fmtUptime, tempColor } from "../components/ui";
import { APP_MANIFESTS } from "../config/apps";
import { WIDGET_META, type WidgetDef, type WidgetId } from "../config/home";
import type { MetricsHistory } from "../hooks/useMetrics";

export interface HomeProps {
  metrics: SystemMetrics | null;
  services: ServiceInfo[];
  history: MetricsHistory;
  layout: WidgetDef[];
  onLayoutChange: (defs: WidgetDef[]) => void;
  enabledIds: Set<string> | null;
  navigate: (id: string) => void;
  loading: boolean;
  error: string | null;
}

export function Home(props: HomeProps) {
  const { metrics, services, history, layout, enabledIds, navigate, loading, error } = props;
  const [customizing, setCustomizing] = useState(false);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
  const dateStr = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });

  const visibleWidgets = layout.filter((w) => w.visible);
  const launcherApps = APP_MANIFESTS.filter((m) => m.id !== "home" && (enabledIds === null || enabledIds.has(m.id)));

  return (
    <div className="view">
      <header className="home-hero">
        <div style={{ flex: "1 1 320px" }}>
          <h1>
            {greeting}, <span className="grad">Isac</span>
          </h1>
          <p style={{ textTransform: "capitalize" }}>{dateStr} — este é o seu ZKSERVER.</p>
        </div>
        <div className="home-hero-pills">
          <SourceBadge source={metrics?.source ?? null} />
          {metrics?.host ? <Badge>{`${metrics.host.hostname} · ${metrics.host.osVersion}`}</Badge> : null}
          {metrics ? <Badge>{`Uptime ${fmtUptime(metrics.uptimeSec)}`}</Badge> : null}
          <Badge tone="accent">v0.1.0 · Etapa 2</Badge>
        </div>
      </header>

      {error && !metrics ? (
        <Card>
          <div className="widget-title" style={{ color: "var(--danger)" }}>
            <Icon name="server" size={16} /> Servidor inacessível
          </div>
          <p className="widget-sub" style={{ marginTop: 0 }}>
            {error}. Na raiz do projeto, rode <b>npm run dev</b> (desenvolvimento) ou <b>npm start</b> (produção).
          </p>
        </Card>
      ) : null}

      <div className="section-head">
        <h2>Status do sistema</h2>
        <div className="spacer" />
        <button className="btn" onClick={() => setCustomizing((v) => !v)} aria-expanded={customizing}>
          <Icon name="sliders" size={15} /> Personalizar home
        </button>
      </div>

      {customizing ? (
        <Card hoverable={false} className="" >
          <div style={{ marginBottom: 6 }}>
            {layout.map((def, i) => (
              <CustomizeRow key={def.id} def={def} index={i} total={layout.length} onChange={props.onLayoutChange} layout={layout} />
            ))}
          </div>
          <p className="widget-sub" style={{ margin: 0 }}>
            Ordem e visibilidade são salvas no servidor (settings) e aplicadas na próxima abertura.
          </p>
        </Card>
      ) : null}

      {loading && !metrics ? (
        <div className="widgets-grid" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton" />
          ))}
        </div>
      ) : metrics ? (
        <div className="widgets-grid">
          {visibleWidgets.map((def) => (
            <WidgetCard key={def.id} id={def.id} metrics={metrics} services={services} history={history} />
          ))}
        </div>
      ) : null}

      <div className="section-head">
        <h2>Aplicativos</h2>
        <div className="spacer" />
        <Badge>{`${launcherApps.length} módulos registrados`}</Badge>
      </div>
      <div className="launcher-grid">
        {launcherApps.map((m) => (
          <button key={m.id} className="app-tile" onClick={() => navigate(m.id)}>
            <span className="icon-orb" style={{ width: 58, height: 58, background: `linear-gradient(135deg, ${m.accent[0]}, ${m.accent[1]})` }}>
              <Icon name={m.icon} size={26} />
            </span>
            <span className="tile-label">{m.label}</span>
            <span className="tile-badge">{m.status === "ready" ? "pronto" : `Etapa ${m.etapa}`}</span>
          </button>
        ))}
      </div>

      <p className="widget-sub" style={{ marginTop: 28, textAlign: "center" }}>
        O launcher e os widgets são montados a partir das configurações em <code>src/config</code> — nenhum app está fixo no shell.
      </p>
    </div>
  );
}

function CustomizeRow({ def, index, total, layout, onChange }: { def: WidgetDef; index: number; total: number; layout: WidgetDef[]; onChange: (d: WidgetDef[]) => void }) {
  const meta = WIDGET_META[def.id];
  const move = (dir: -1 | 1) => {
    const next = [...layout];
    const j = index + dir;
    if (j < 0 || j >= next.length) return;
    [next[index], next[j]] = [next[j], next[index]];
    onChange(next);
  };
  const toggle = () => onChange(layout.map((d) => (d.id === def.id ? { ...d, visible: !d.visible } : d)));
  return (
    <div className="customize-row">
      <Icon name={meta.icon} size={17} />
      <span className="grow">{meta.title}</span>
      <button className="icon-btn" onClick={() => move(-1)} disabled={index === 0} aria-label={`Subir ${meta.title}`} style={{ opacity: index === 0 ? 0.35 : 1 }}>↑</button>
      <button className="icon-btn" onClick={() => move(1)} disabled={index === total - 1} aria-label={`Descer ${meta.title}`} style={{ opacity: index === total - 1 ? 0.35 : 1 }}>↓</button>
      <button className={`switch ${def.visible ? "on" : ""}`} onClick={toggle} role="switch" aria-checked={def.visible} aria-label={`Mostrar widget ${meta.title}`} />
    </div>
  );
}

function WidgetCard({ id, metrics, services, history }: { id: WidgetId; metrics: SystemMetrics; services: ServiceInfo[]; history: MetricsHistory }) {
  const meta = WIDGET_META[id];
  return (
    <Card hoverable>
      <div className="widget-title">
        <Icon name={meta.icon} size={16} /> {meta.title}
      </div>
      {id === "cpu" &&
        (metrics.cpu.percent === null ? (
          <p className="empty-note">Uso de CPU indisponível nesta leitura.</p>
        ) : (
        <div className="widget-center">
          <div style={{ position: "relative", width: 124, margin: "0 auto" }}>
            <Gauge percent={metrics.cpu.percent} />
            <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
              <span className="widget-big" style={{ fontSize: 24 }}>{`${Math.round(metrics.cpu.percent)}%`}</span>
            </div>
          </div>
          <Sparkline values={history.cpu} />
          <p className="widget-sub">{`${metrics.cpu.cores} núcleos · load ${metrics.cpu.loadAvg.map((v) => (v === null ? "—" : v.toFixed(2))).join(" / ")}`}</p>
        </div>
        ))}
      {id === "memory" &&
        (metrics.memory.percent === null || metrics.memory.totalBytes === null ? (
          <p className="empty-note">Memória indisponível nesta leitura.</p>
        ) : (
        <div className="widget-center">
          <div style={{ position: "relative", width: 124, margin: "0 auto" }}>
            <Gauge percent={metrics.memory.percent} />
            <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
              <span className="widget-big" style={{ fontSize: 24 }}>{`${Math.round(metrics.memory.percent)}%`}</span>
            </div>
          </div>
          <Sparkline values={history.memory} />
          <p className="widget-sub">{`${fmtBytes(metrics.memory.usedBytes ?? 0)} de ${fmtBytes(metrics.memory.totalBytes ?? 0)}`}</p>
        </div>
        ))}
      {id === "temp" &&
        (metrics.temps.length > 0 ? (
          <div>
            <div className="widget-big" style={{ color: tempColor(Math.max(...metrics.temps.map((t) => t.celsius))) }}>
              {`${Math.max(...metrics.temps.map((t) => t.celsius)).toFixed(0)}°C`}
              <span style={{ fontSize: 14, color: "var(--muted)", fontWeight: 500 }}> pico</span>
            </div>
            <div style={{ marginTop: 8 }}>
              {metrics.temps.slice(0, 5).map((t) => (
                <div key={t.label} className="kv-row">
                  <span className="k">{t.label}</span>
                  <span className="v" style={{ color: tempColor(t.celsius) }}>{`${t.celsius.toFixed(1)}°C`}</span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="empty-note">Nenhum sensor térmico exposto nesta plataforma ainda.</p>
        ))}
      {id === "storage" &&
        (metrics.storage.percent === null ? (
          <p className="empty-note">Armazenamento indisponível nesta leitura.</p>
        ) : (
        <div>
          <div className="widget-big">{`${Math.round(metrics.storage.percent)}%`}</div>
          <div style={{ margin: "12px 0" }}>
            <Meter percent={metrics.storage.percent} />
          </div>
          <div className="kv-row"><span className="k">Usado</span><span className="v">{fmtBytes(metrics.storage.usedBytes ?? 0)}</span></div>
          <div className="kv-row"><span className="k">Disponível</span><span className="v">{fmtBytes(metrics.storage.freeBytes ?? 0)}</span></div>
          <div className="kv-row"><span className="k">Total</span><span className="v">{fmtBytes(metrics.storage.totalBytes ?? 0)}</span></div>
          {metrics.disks.length > 1
            ? metrics.disks.slice(0, 6).map((d) => (
                <div key={d.mount} className="kv-row">
                  <span className="k">{d.mount}</span>
                  <span className="v">{d.percent === null ? "—" : `${Math.round(d.percent)}% · ${fmtBytes(d.freeBytes ?? 0)} livres`}</span>
                </div>
              ))
            : null}
        </div>
        ))}
      {id === "network" && (
        <div>
          <div className="kv-row"><span className="k">Download</span><span className="v" style={{ color: "var(--a2)" }}>{metrics.network.rxBytesPerSec === null ? "indisponível" : fmtRate(metrics.network.rxBytesPerSec)}</span></div>
          <div className="kv-row"><span className="k">Upload</span><span className="v" style={{ color: "var(--a1)" }}>{metrics.network.txBytesPerSec === null ? "indisponível" : fmtRate(metrics.network.txBytesPerSec)}</span></div>
          <Sparkline values={history.rx} />
          <p className="widget-sub">{metrics.network.interfaces.length > 0 ? metrics.network.interfaces.map((i) => i.name).join(", ") : "sem interfaces (exceto loopback)"}</p>
        </div>
      )}
      {id === "services" && (
        <div>
          <div className="widget-big">
            {services.filter((s) => s.state === "running").length}
            <span style={{ fontSize: 16, color: "var(--muted)", fontWeight: 500 }}>{`/${services.length} ativos`}</span>
          </div>
          <div style={{ marginTop: 8 }}>
            {services.slice(0, 5).map((s) => (
              <div key={s.name} className="kv-row">
                <span className="k" style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span className={`dot ${s.state}`} /> {s.name}
                </span>
                <span className="v">{s.demo ? "demo" : s.state}</span>
              </div>
            ))}
            {services.length === 0 ? <p className="empty-note">Nenhum serviço listado pelo provider.</p> : null}
          </div>
        </div>
      )}
      {id === "battery" &&
        (metrics.battery ? (
          <div className="widget-center">
            <div className="widget-big">{`${metrics.battery.percent}%`}</div>
            <p className="widget-sub">{metrics.battery.status}</p>
            <div style={{ marginTop: 12, textAlign: "left" }}>
              <Meter percent={metrics.battery.percent} />
            </div>
          </div>
        ) : (
          <p className="empty-note">Sem sensor de bateria nesta plataforma.</p>
        ))}
      {id === "clock" && <ClockWidget />}
    </Card>
  );
}

function ClockWidget() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="widget-center">
      <div className="widget-big" style={{ fontVariantNumeric: "tabular-nums" }}>
        {now.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
      </div>
      <p className="widget-sub" style={{ textTransform: "capitalize" }}>
        {now.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
      </p>
    </div>
  );
}
