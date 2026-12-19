import { useEffect, useState } from "react";
import type { ServerIdentity } from "@zkshared";
import { Icon } from "../components/icons";
import { SourceBadge } from "../components/ui";
import { Home, type HomeProps } from "../apps/Home";
import { PlaceholderApp } from "../apps/PlaceholderApp";
import { APP_GROUPS, APP_MANIFESTS, getManifest, type AppManifest } from "../config/apps";
import { DEFAULT_HOME_LAYOUT, normalizeLayout, type WidgetDef } from "../config/home";
import { useMetrics } from "../hooks/useMetrics";
import { api } from "../lib/api";
import { SetupWelcome } from "./SetupWelcome";

const ACCENTS = ["violet", "cyan", "emerald", "amber", "rose"] as const;
type Accent = (typeof ACCENTS)[number];

const BOTTOM_NAV_IDS = ["home", "movies", "files", "photos", "apps"];

function readRoute(): string {
  const raw = window.location.hash.replace(/^#\/?/, "");
  return raw.split("/")[0] || "home";
}

/**
 * Shell = moldura do sistema operacional web.
 * Nada aqui conhece um app pelo nome: menu, launcher e títulos derivam de
 * APP_MANIFESTS; a home deriva do layout salvo no servidor.
 */
export function Shell() {
  const [route, setRoute] = useState<string>(() => readRoute());
  const [layout, setLayout] = useState<WidgetDef[]>(DEFAULT_HOME_LAYOUT);
  const [accent, setAccent] = useState<Accent>("violet");
  const [enabledIds, setEnabledIds] = useState<Set<string> | null>(null);
  const [identity, setIdentity] = useState<ServerIdentity | null>(null);
  const [setupNeeded, setSetupNeeded] = useState(false);
  const [identityReady, setIdentityReady] = useState(false);
  const { current, services, history, error, loading } = useMetrics();

  useEffect(() => {
    const onHash = () => setRoute(readRoute());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.accent = accent;
  }, [accent]);

  // Identidade do servidor: no primeiro acesso (nada salvo) abre a tela de boas-vindas.
  useEffect(() => {
    let alive = true;
    const load = () =>
      api
        .identity()
        .then((r) => {
          if (!alive) return;
          setIdentity(r.identity);
          setSetupNeeded(!r.configured);
        })
        .catch(() => undefined)
        .finally(() => {
          if (alive) setIdentityReady(true);
        });
    void load();
    // atualização feita no Centro de Configurações reflete aqui na hora
    const onChange = () => void load();
    window.addEventListener("zk:identity-changed", onChange);
    return () => {
      alive = false;
      window.removeEventListener("zk:identity-changed", onChange);
    };
  }, []);

  // Personalização persistida (Etapa 2): layout da home + accent + apps ativos.
  useEffect(() => {
    let alive = true;
    api
      .settings()
      .then(({ settings }) => {
        if (!alive) return;
        if ("home.layout.v1" in settings) setLayout(normalizeLayout(settings["home.layout.v1"]));
        const a = settings["ui.accent"];
        if (typeof a === "string" && (ACCENTS as readonly string[]).includes(a)) setAccent(a as Accent);
      })
      .catch(() => undefined);
    api
      .apps()
      .then(({ apps }) => {
        if (alive) setEnabledIds(new Set(apps.filter((a) => a.enabled).map((a) => a.id)));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const navigate = (id: string) => {
    window.location.hash = `/${id}`;
  };

  const changeAccent = (a: Accent) => {
    setAccent(a);
    void api.saveSetting("ui.accent", a).catch(() => undefined);
  };

  const changeLayout = (defs: WidgetDef[]) => {
    setLayout(defs);
    void api.saveSetting("home.layout.v1", defs).catch(() => undefined);
  };

  const manifest = getManifest(route);
  const isEnabled = (m: AppManifest) => m.core === true || enabledIds === null || enabledIds.has(m.id);

  // Primeiro acesso: só a tela de identidade, sem o shell atrás.
  if (!identityReady) return null;
  if (setupNeeded) {
    return (
      <SetupWelcome
        onDone={(id) => {
          setIdentity(id);
          setSetupNeeded(false);
        }}
      />
    );
  }

  const serverName = identity?.serverName ?? "ZKSERVER";
  const adminName = identity?.adminName ?? "Administrador";

  const homeProps: HomeProps = {
    metrics: current,
    services,
    history,
    layout,
    onLayoutChange: changeLayout,
    enabledIds,
    navigate,
    loading,
    error,
  };

  return (
    <div className="shell">
      {/* ---------- sidebar (desktop) ---------- */}
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">ZK</div>
          <div className="brand-text">
            <div className="brand-name">{serverName}</div>
            <div className="brand-sub">Personal Server</div>
          </div>
        </div>

        <nav aria-label="Aplicativos">
          {APP_GROUPS.map((group) => {
            const items = APP_MANIFESTS.filter((m) => m.group === group && isEnabled(m));
            if (items.length === 0) return null;
            return (
              <div key={group}>
                <div className="nav-group-label">{group}</div>
                {items.map((m) => (
                  <button key={m.id} className={`nav-item ${route === m.id ? "active" : ""}`} onClick={() => navigate(m.id)}>
                    <Icon name={m.icon} size={19} />
                    <span className="nav-label">{m.label}</span>
                    {m.status === "planned" ? <span className="nav-badge">E{m.etapa}</span> : null}
                  </button>
                ))}
              </div>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="foot-label">Tema</div>
          <div className="accent-dots">
            {ACCENTS.map((a) => (
              <button
                key={a}
                data-accent={a}
                className={a === accent ? "selected" : ""}
                onClick={() => changeAccent(a)}
                aria-label={`Tema ${a}`}
                title={a}
              />
            ))}
          </div>
          <div className="owner-chip">
            <span className="avatar">{adminName.charAt(0).toUpperCase()}</span>
            <span className="owner-texts">
              <span className="owner-name">{adminName}</span>
              <br />
              <span className="owner-sub">Administrador · login na Etapa 5</span>
            </span>
          </div>
        </div>
      </aside>

      {/* ---------- coluna principal ---------- */}
      <div className="main-col">
        <header className="topbar">
          <span className="topbar-brand-mobile">
            <span className="brand-mark" style={{ width: 34, height: 34, fontSize: 13 }}>ZK</span> {serverName}
          </span>
          <span className="topbar-title">{manifest?.label ?? serverName}</span>
          <div className="topbar-right">
            <SourceBadge source={current?.source ?? null} />
            <TopClock />
          </div>
        </header>

        <main className="main">
          {route === "home" ? (
            <Home {...homeProps} />
          ) : manifest ? (
            manifest.component ? (
              <manifest.component {...(homeProps as unknown as Record<string, unknown>)} />
            ) : (
              <PlaceholderApp manifest={manifest} onHome={() => navigate("home")} />
            )
          ) : (
            <div className="view placeholder">
              <h1>Rota não encontrada</h1>
              <p>“#/{route}” não existe no registry de apps.</p>
              <button className="btn primary" onClick={() => navigate("home")}>
                ← Voltar ao launcher
              </button>
            </div>
          )}
        </main>
      </div>

      {/* ---------- navegação inferior (mobile) ---------- */}
      <nav className="bottom-nav" aria-label="Navegação rápida">
        {BOTTOM_NAV_IDS.map((id) => {
          const m = getManifest(id);
          if (!m) return null;
          return (
            <button key={id} className={route === id ? "active" : ""} onClick={() => navigate(id)}>
              <Icon name={m.icon} size={20} />
              <span>{m.label === "Aplicativos" ? "Apps" : m.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

function TopClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return <span className="topbar-clock">{now.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>;
}
