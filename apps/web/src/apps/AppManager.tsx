import { useEffect, useState } from "react";
import type {
  ApplicationLogLine,
  ApplicationRecord,
  ApplicationTechnology,
  RestartPolicy,
  RuntimeInfo,
} from "@zkshared";
import { Icon, type IconName } from "../components/icons";
import { Badge, Card } from "../components/ui";
import { api as apiClient, APPLICATION_TECHNOLOGY_LABELS } from "../lib/api";

type TabId = "applications" | "environments" | "android" | "devices" | "terminal" | "runtimes";

const TABS: { id: TabId; label: string; icon: IconName; phase?: string }[] = [
  { id: "applications", label: "Applications", icon: "apps" },
  { id: "environments", label: "Environments", icon: "database", phase: "Fase 4" },
  { id: "android", label: "Android Manager", icon: "smartphone", phase: "Fase 5" },
  { id: "devices", label: "Device Manager", icon: "monitor", phase: "Fase 5" },
  { id: "terminal", label: "Terminal", icon: "code", phase: "Fase 3+" },
  { id: "runtimes", label: "Runtime Manager", icon: "cpu" },
];

/**
 * Application Manager (Fase 1): cadastro persistido de aplicações + detecção
 * de runtimes. Execução/instalação/containers/Android chegam nas fases 2–5 —
 * as abas correspondentes são placeholders honestos, sem controles falsos.
 * (Distinto do app "Aplicativos", que liga/desliga os módulos do próprio ZK.)
 */
export function AppManager() {
  const [tab, setTab] = useState<TabId>("applications");
  return (
    <div className="view">
      <div className="section-head" style={{ marginTop: 2 }}>
        <h2>Application Manager</h2>
        <div className="spacer" />
        <Badge tone="accent">Fase 1 — cadastro + runtimes</Badge>
      </div>

      <div className="am-tabs" role="tablist" aria-label="Áreas do Application Manager">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? "active" : ""} onClick={() => setTab(t.id)}>
            <Icon name={t.icon} size={16} />
            {t.label}
            {t.phase ? <span className="am-tab-phase">{t.phase}</span> : null}
          </button>
        ))}
      </div>

      {tab === "applications" && <ApplicationsTab />}
      {tab === "runtimes" && <RuntimesTab />}
      {tab === "environments" && (
        <PlaceholderTab
          icon="database"
          title="Environments (containers)"
          phase="Fase 4"
          bullets={[
            "Ambientes isolados com limites de CPU/RAM e armazenamento próprio",
            "Integração com Docker avaliada quanto ao kernel ARM64 do S21+ — não é requisito da Fase 1",
            "Portas/redes e logs por ambiente",
          ]}
          note="O Runtime Manager já detecta se o Docker existe neste host; gerenciar ambientes vem depois."
        />
      )}
      {tab === "android" && (
        <PlaceholderTab
          icon="smartphone"
          title="Android Manager (Waydroid)"
          phase="Fase 5"
          bullets={[
            "Ambiente Android separado do Linux hospedeiro (Waydroid como primeira possibilidade)",
            "Antes de implementar: validar Binder, namespaces, Wayland/gráficos e consumo de RAM no t2s",
            "APKs e jogos: compatibilidade varia — nada será prometido sem teste no hardware",
          ]}
          note="Ambiente Android é um mundo separado: não confunde com ADB de dispositivos externos (Device Manager)."
        />
      )}
      {tab === "devices" && (
        <PlaceholderTab
          icon="monitor"
          title="Device Manager (ADB / USB / scrcpy)"
          phase="Fase 5"
          bullets={[
            "Detectar dispositivos Android externos via USB/ADB e seu estado de autorização",
            "Operações ADB autorizadas e espelhamento via scrcpy",
            "Se o S21+ virar Linux nativo, ele sai do papel de dispositivo ADB e vira o hospedeiro",
          ]}
          note="O Runtime Manager já mostra se adb/scrcpy estão instalados nesta máquina (hoje: não)."
        />
      )}
      {tab === "terminal" && (
        <PlaceholderTab
          icon="code"
          title="Terminal administrativo"
          phase="Fase 3+"
          bullets={[
            "Execução apenas de comandos/ações autorizados — nunca shell livre pelo frontend ou pela IA",
            "Amarrado à camada de permissões (Leitura → Operação → Administração → Crítica) e à auditoria",
            "Serviços já administráveis sem terminal na tela de Serviços",
          ]}
          note="Até lá, toda operação administrativa passa pelas APIs controladas (Serviços, Applications, Settings)."
        />
      )}
    </div>
  );
}

interface AppForm {
  name: string;
  description: string;
  technology: ApplicationTechnology;
  version: string;
  workingDir: string;
  executable: string;
  argsText: string;
  dependenciesText: string;
  autoStart: boolean;
  restartPolicy: RestartPolicy;
}

const EMPTY_FORM: AppForm = {
  name: "",
  description: "",
  technology: "node",
  version: "",
  workingDir: ".",
  executable: "",
  argsText: "",
  dependenciesText: "",
  autoStart: false,
  restartPolicy: "never",
};

function ApplicationsTab() {
  const [apps, setApps] = useState<ApplicationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [form, setForm] = useState<AppForm>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [logsForId, setLogsForId] = useState<number | null>(null);
  const [appLogs, setAppLogs] = useState<ApplicationLogLine[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);

  async function loadLogs(id: number) {
    setLogsLoading(true);
    try {
      const r = await apiClient.applicationLogs(id, 200);
      setAppLogs(r.logs);
    } catch (e) {
      setBanner({ ok: false, text: e instanceof Error ? e.message : "falha ao ler logs" });
    } finally {
      setLogsLoading(false);
    }
  }

  async function runAction(a: ApplicationRecord, action: "start" | "stop" | "restart") {
    setBusyAction(`${a.id}:${action}`);
    setBanner(null);
    try {
      const r =
        action === "start"
          ? await apiClient.startApplication(a.id)
          : action === "stop"
            ? await apiClient.stopApplication(a.id)
            : await apiClient.restartApplication(a.id);
      setBanner({ ok: true, text: r.message });
      await load();
      if (logsForId === a.id) await loadLogs(a.id);
    } catch (e) {
      setBanner({ ok: false, text: e instanceof Error ? e.message : "falha na ação" });
    } finally {
      setBusyAction(null);
    }
  }

  function toggleLogs(a: ApplicationRecord) {
    if (logsForId === a.id) {
      setLogsForId(null);
      return;
    }
    setLogsForId(a.id);
    void loadLogs(a.id);
  }

  async function load() {
    setLoading(true);
    try {
      const r = await apiClient.applications();
      setApps(r.applications);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "falha ao listar aplicações");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const set = <K extends keyof AppForm>(k: K, v: AppForm[K]) => setForm((f) => ({ ...f, [k]: v }));

  function resetForm() {
    setForm(EMPTY_FORM);
    setEditingId(null);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    const input = {
      name: form.name.trim(),
      description: form.description.trim(),
      technology: form.technology,
      version: form.version.trim() ? form.version.trim() : null,
      workingDir: form.workingDir.trim() || ".",
      executable: form.executable.trim() ? form.executable.trim() : null,
      args: form.argsText.split("\n").map((a) => a.trim()).filter(Boolean),
      dependencies: form.dependenciesText.split(",").map((d) => d.trim()).filter(Boolean),
      autoStart: form.autoStart,
      restartPolicy: form.restartPolicy,
    };
    try {
      if (editingId === null) {
        const r = await apiClient.createApplication(input);
        setBanner({ ok: true, text: `Aplicação "${r.application.name}" cadastrada.` });
      } else {
        const r = await apiClient.updateApplication(editingId, input);
        setBanner({ ok: true, text: `Aplicação "${r.application.name}" atualizada.` });
      }
      resetForm();
      await load();
    } catch (err) {
      setBanner({ ok: false, text: err instanceof Error ? err.message : "falha ao salvar" });
    } finally {
      setBusy(false);
    }
  }

  function startEdit(a: ApplicationRecord) {
    setEditingId(a.id);
    setForm({
      name: a.name,
      description: a.description,
      technology: a.technology,
      version: a.version ?? "",
      workingDir: a.workingDir,
      executable: a.executable ?? "",
      argsText: a.args.join("\n"),
      dependenciesText: a.dependencies.join(", "),
      autoStart: a.autoStart,
      restartPolicy: a.restartPolicy,
    });
    setBanner(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function doDelete(a: ApplicationRecord) {
    setBusy(true);
    try {
      await apiClient.deleteApplication(a.id);
      setBanner({ ok: true, text: `Aplicação "${a.name}" removida do cadastro.` });
      setConfirmDeleteId(null);
      if (editingId === a.id) resetForm();
      await load();
    } catch (err) {
      setBanner({ ok: false, text: err instanceof Error ? err.message : "falha ao remover" });
      setConfirmDeleteId(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      {banner ? (
        <Card hoverable={false}>
          <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: banner.ok ? "var(--ok)" : "var(--danger)" }}>{banner.text}</p>
        </Card>
      ) : null}
      {banner ? <div style={{ height: 14 }} /> : null}

      <Card hoverable={false}>
        <div className="widget-title">
          <Icon name="apps" size={16} /> {editingId === null ? "Cadastrar aplicação" : "Editar aplicação"}
        </div>
        <form onSubmit={submit}>
          <div className="am-form-grid">
            <label className="am-field">
              <span>Nome *</span>
              <input className="am-input" value={form.name} onChange={(e) => set("name", e.target.value)} required placeholder="ex.: meu-servidor" />
            </label>
            <label className="am-field">
              <span>Tecnologia</span>
              <select className="am-input" value={form.technology} onChange={(e) => set("technology", e.target.value as ApplicationTechnology)}>
                {Object.entries(APPLICATION_TECHNOLOGY_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
            <label className="am-field">
              <span>Versão</span>
              <input className="am-input" value={form.version} onChange={(e) => set("version", e.target.value)} placeholder="ex.: 1.0.0" />
            </label>
            <label className="am-field">
              <span>Diretório (relativo à raiz de apps)</span>
              <input className="am-input" value={form.workingDir} onChange={(e) => set("workingDir", e.target.value)} placeholder="." />
            </label>
            <label className="am-field">
              <span>Executável/comando</span>
              <input className="am-input" value={form.executable} onChange={(e) => set("executable", e.target.value)} placeholder="ex.: node, python, ./app" />
            </label>
            <label className="am-field">
              <span>Dependências (separadas por vírgula)</span>
              <input className="am-input" value={form.dependenciesText} onChange={(e) => set("dependenciesText", e.target.value)} placeholder="ex.: git, sqlite" />
            </label>
            <label className="am-field am-field-wide">
              <span>Descrição</span>
              <input className="am-input" value={form.description} onChange={(e) => set("description", e.target.value)} />
            </label>
            <label className="am-field am-field-wide">
              <span>Argumentos (um por linha)</span>
              <textarea className="am-input" rows={2} value={form.argsText} onChange={(e) => set("argsText", e.target.value)} placeholder={"--port\n3000"} />
            </label>
            <label className="am-field">
              <span>Política de reinicialização</span>
              <select className="am-input" value={form.restartPolicy} onChange={(e) => set("restartPolicy", e.target.value as RestartPolicy)}>
                <option value="never">Nunca (manual)</option>
                <option value="on-failure">Em caso de falha</option>
                <option value="always">Sempre</option>
              </select>
            </label>
            <label className="am-check">
              <input type="checkbox" checked={form.autoStart} onChange={(e) => set("autoStart", e.target.checked)} />
              Iniciar automaticamente (política da Fase 3)
            </label>
          </div>
          <div style={{ display: "flex", gap: 10, marginTop: 16, flexWrap: "wrap" }}>
            <button className="btn primary" type="submit" disabled={busy}>
              {busy ? "Salvando…" : editingId === null ? "Cadastrar" : "Salvar alterações"}
            </button>
            {editingId !== null ? (
              <button className="btn" type="button" onClick={resetForm}>Cancelar edição</button>
            ) : null}
          </div>
          <p className="widget-sub" style={{ marginBottom: 0 }}>
            Execução controlada (Fase 2): iniciar/parar/reiniciar pelos botões do card — sem shell, com PID, logs ao
            vivo e auditoria. O comando cadastrado é validado e executado via argv, nunca como texto de shell.
          </p>
        </form>
      </Card>

      <div className="section-head">
        <h2>Aplicações cadastradas</h2>
        <div className="spacer" />
        <Badge>{`${apps.length} registro(s)`}</Badge>
      </div>

      {error ? (
        <Card hoverable={false}><p style={{ margin: 0, color: "var(--danger)", fontSize: 14 }}>Falha ao listar: {error}</p></Card>
      ) : loading && apps.length === 0 ? (
        <div className="skeleton" />
      ) : apps.length === 0 ? (
        <Card hoverable={false}><p className="empty-note" style={{ margin: 0 }}>Nenhuma aplicação cadastrada ainda. Use o formulário acima.</p></Card>
      ) : (
        <div className="am-cards">
          {apps.map((a) => (
            <Card key={a.id} hoverable>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
                <b>{a.name}</b>
                <Badge tone="accent">{APPLICATION_TECHNOLOGY_LABELS[a.technology]}</Badge>
                {a.state === "running" ? (
                  <Badge tone="ok">em execução</Badge>
                ) : a.state === "failed" ? (
                  <Badge tone="warn">falhou</Badge>
                ) : a.state === "stopped" ? (
                  <Badge>parado</Badge>
                ) : (
                  <Badge>registrado</Badge>
                )}
                {a.runtime?.pid ? <Badge>{`PID ${a.runtime.pid}`}</Badge> : null}
                {a.version ? <Badge>{a.version}</Badge> : null}
              </div>
              {a.description ? <p className="widget-sub" style={{ marginTop: 0 }}>{a.description}</p> : null}
              <div className="am-meta">
                <span>dir: <code>{a.workingDir}</code></span>
                {a.executable ? <span>cmd: <code>{a.executable}{a.args.length ? ` ${a.args.join(" ")}` : ""}</code></span> : <span>cmd: —</span>}
                <span>auto-start: {a.autoStart ? "sim" : "não"} · restart: {a.restartPolicy}</span>
                {a.dependencies.length ? <span>deps: {a.dependencies.join(", ")}</span> : null}
                {a.runtime?.startedAt ? <span>iniciada: {a.runtime.startedAt}</span> : null}
                {a.runtime?.lastExitAt ? <span>última saída: {a.runtime.lastExitAt} (code={a.runtime.lastExitCode ?? "?"}{a.runtime.lastExitSignal ? ` signal=${a.runtime.lastExitSignal}` : ""})</span> : null}
              </div>
              <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap", alignItems: "center" }}>
                <button className="btn sm primary" disabled={a.state === "running" || busyAction !== null} onClick={() => void runAction(a, "start")}>
                  {busyAction === `${a.id}:start` ? "Iniciando…" : "Iniciar"}
                </button>
                <button className="btn sm" disabled={a.state !== "running" || busyAction !== null} onClick={() => void runAction(a, "stop")}>
                  {busyAction === `${a.id}:stop` ? "Parando…" : "Parar"}
                </button>
                <button className="btn sm" disabled={busyAction !== null} onClick={() => void runAction(a, "restart")}>
                  {busyAction === `${a.id}:restart` ? "Reiniciando…" : "Reiniciar"}
                </button>
                <button className="btn sm" onClick={() => toggleLogs(a)}>
                  {logsForId === a.id ? "Ocultar logs" : "Logs"}
                </button>
                <button className="btn sm" onClick={() => startEdit(a)}>Editar</button>
                {confirmDeleteId === a.id ? (
                  <>
                    <span style={{ fontSize: 13, color: "var(--danger)", fontWeight: 600 }}>Remover do cadastro?</span>
                    <button className="btn sm" disabled={busy} onClick={() => void doDelete(a)} style={{ color: "var(--danger)" }}>Confirmar</button>
                    <button className="btn sm" onClick={() => setConfirmDeleteId(null)}>Cancelar</button>
                  </>
                ) : (
                  <button className="btn sm" onClick={() => setConfirmDeleteId(a.id)}>Remover</button>
                )}
              </div>
              {logsForId === a.id ? (
                <div style={{ marginTop: 12 }}>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8 }}>
                    <b style={{ fontSize: 13 }}>Logs</b>
                    <button className="btn sm" disabled={logsLoading} onClick={() => void loadLogs(a.id)}>
                      {logsLoading ? "Lendo…" : "Atualizar logs"}
                    </button>
                  </div>
                  <pre className="am-logs">
                    {appLogs.length === 0
                      ? "Nenhuma linha capturada ainda."
                      : appLogs.map((l, i) => `[${l.at}] ${l.stream}: ${l.text}`).join("\n")}
                  </pre>
                </div>
              ) : null}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function RuntimesTab() {
  const [runtimes, setRuntimes] = useState<RuntimeInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function load(refresh = false) {
    setLoading(true);
    try {
      const r = await apiClient.runtimes(refresh);
      setRuntimes(r.runtimes);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "falha ao detectar runtimes");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  return (
    <div>
      <div className="section-head" style={{ marginTop: 2 }}>
        <h2>Runtimes detectados</h2>
        <div className="spacer" />
        <button className="btn" onClick={() => void load(true)} disabled={loading}>
          <Icon name="clock" size={15} /> {loading ? "Detectando…" : "Detectar novamente"}
        </button>
      </div>
      <p className="widget-sub" style={{ margin: "0 2px 16px" }}>
        Detecção somente-leitura (cache de 60s no servidor). Instalar/atualizar runtimes é ação autorizada de fase posterior — nada é instalado por esta tela.
      </p>
      {error ? (
        <Card hoverable={false}><p style={{ margin: 0, color: "var(--danger)", fontSize: 14 }}>Falha na detecção: {error}</p></Card>
      ) : loading && runtimes.length === 0 ? (
        <div className="skeleton" />
      ) : (
        <div className="am-cards">
          {runtimes.map((r) => (
            <Card key={r.id} hoverable>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
                <b>{r.label}</b>
                {r.available ? <Badge tone="ok">instalado</Badge> : <Badge>Não detectado</Badge>}
              </div>
              <div className="am-meta">
                <span>versão: <code>{r.version ?? "—"}</code></span>
                <span>caminho: <code>{r.path ?? "—"}</code></span>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function PlaceholderTab({ icon, title, phase, bullets, note }: { icon: IconName; title: string; phase: string; bullets: string[]; note: string }) {
  return (
    <Card hoverable={false}>
      <div style={{ textAlign: "center", padding: "18px 6px 6px" }}>
        <span className="icon-orb" style={{ width: 64, height: 64, background: "linear-gradient(135deg, var(--a1), var(--a2))", marginBottom: 16 }}>
          <Icon name={icon} size={28} />
        </span>
        <h3 style={{ margin: "0 0 8px", fontSize: 20 }}>{title}</h3>
        <Badge tone="warn">Planejado — {phase}</Badge>
        <ul className="placeholder-features" style={{ marginTop: 22 }}>
          {bullets.map((b) => (
            <li key={b}>{b}</li>
          ))}
        </ul>
        <p className="widget-sub" style={{ maxWidth: 560, margin: "0 auto" }}>{note}</p>
      </div>
    </Card>
  );
}
