import { useEffect, useMemo, useState } from "react";
import type { AdbStatus, AndroidApp, AndroidDevice, AndroidDeviceInfo } from "@zkshared";
import { Icon } from "../components/icons";
import { Badge, Card } from "../components/ui";
import { api } from "../lib/api";

const STATE_LABEL: Record<AndroidDevice["state"], string> = {
  device: "Autorizado",
  unauthorized: "Não autorizado",
  offline: "Offline",
  authorizing: "Autorizando…",
  connecting: "Conectando…",
  unknown: "Estado desconhecido",
};

/**
 * Device Manager — dispositivos Android EXTERNOS via ADB:
 * listar aparelhos, ver apps instalados, abrir um app e ver a tela dele
 * (screenshot). Ambiente Android interno (Waydroid) é o Android Manager (Fase 5).
 */
export function DeviceManager() {
  const [adb, setAdb] = useState<AdbStatus | null>(null);
  const [devices, setDevices] = useState<AndroidDevice[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [info, setInfo] = useState<AndroidDeviceInfo | null>(null);
  const [apps, setApps] = useState<AndroidApp[]>([]);
  const [appQuery, setAppQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [shotBust, setShotBust] = useState(0);
  const [shotError, setShotError] = useState(false);
  const [launching, setLaunching] = useState<string | null>(null);

  const selectedDevice = useMemo(() => devices.find((d) => d.serial === selected) ?? null, [devices, selected]);
  const authorized = selectedDevice?.state === "device";

  async function loadDevices() {
    setLoading(true);
    try {
      const r = await api.devices();
      setAdb(r.adb);
      setDevices(r.devices);
      setError(null);
      setSelected((prev) => {
        if (prev && r.devices.some((d) => d.serial === prev)) return prev;
        return r.devices.find((d) => d.state === "device")?.serial ?? r.devices[0]?.serial ?? null;
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "falha ao listar dispositivos");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDevices();
  }, []);

  useEffect(() => {
    if (!selected || !authorized) {
      setInfo(null);
      setApps([]);
      return;
    }
    let alive = true;
    setShotError(false);
    setShotBust(Date.now());
    (async () => {
      try {
        const [inf, ap] = await Promise.all([api.deviceInfo(selected), api.androidApps(selected)]);
        if (!alive) return;
        setInfo(inf);
        setApps(ap.apps);
        setError(null);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "falha ao consultar o dispositivo");
      }
    })();
    return () => {
      alive = false;
    };
  }, [selected, authorized]);

  const visibleApps = useMemo(() => {
    const q = appQuery.trim().toLowerCase();
    if (!q) return apps;
    return apps.filter((a) => a.package.toLowerCase().includes(q));
  }, [apps, appQuery]);

  async function launch(pkg: string) {
    if (!selected) return;
    setLaunching(pkg);
    setBanner(null);
    try {
      await api.launchAndroidApp(selected, pkg);
      setBanner({ ok: true, text: `Solicitado abrir ${pkg} no aparelho.` });
      window.setTimeout(() => {
        setShotError(false);
        setShotBust(Date.now());
      }, 1800);
    } catch (e) {
      setBanner({ ok: false, text: e instanceof Error ? e.message : "falha ao abrir o app" });
    } finally {
      setLaunching(null);
    }
  }

  return (
    <div className="view">
      <div className="section-head" style={{ marginTop: 2 }}>
        <h2>Device Manager</h2>
        <div className="spacer" />
        <button className="btn" onClick={() => void loadDevices()} disabled={loading || busy}>
          <Icon name="clock" size={15} /> {loading ? "Procurando…" : "Procurar dispositivos"}
        </button>
      </div>

      {adb ? (
        <Card hoverable={false}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <b>ADB</b>
            {adb.available ? <Badge tone="ok">disponível {adb.version ?? ""}</Badge> : <Badge tone="warn">não detectado</Badge>}
            {adb.path ? (
              <span className="widget-sub" style={{ margin: 0, fontFamily: "ui-monospace, Consolas, monospace" }}>
                {adb.path}{adb.source === "bundled" ? " (embutido no projeto)" : ""}
              </span>
            ) : null}
          </div>
          {!adb.available ? (
            <p className="widget-sub" style={{ marginBottom: 0 }}>
              Instale o Android platform-tools no PATH ou defina <code>ZK_ADB_PATH</code> para o caminho do <code>adb</code>.
            </p>
          ) : null}
        </Card>
      ) : null}
      {adb ? <div style={{ height: 14 }} /> : null}

      {banner ? (
        <>
          <Card hoverable={false}>
            <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: banner.ok ? "var(--ok)" : "var(--danger)" }}>{banner.text}</p>
          </Card>
          <div style={{ height: 14 }} />
        </>
      ) : null}
      {error ? (
        <>
          <Card hoverable={false}>
            <p style={{ margin: 0, fontSize: 14, color: "var(--danger)" }}>{error}</p>
          </Card>
          <div style={{ height: 14 }} />
        </>
      ) : null}

      {adb?.available && devices.length === 0 && !loading ? (
        <Card hoverable={false}>
          <p style={{ margin: "0 0 6px", fontWeight: 700 }}>Nenhum dispositivo Android encontrado</p>
          <p className="widget-sub" style={{ margin: 0 }}>
            Conecte o aparelho por USB (ou rede) e ative a <b>depuração USB</b> em Ajustes → Opções do desenvolvedor.
            Na primeira conexão, aceite a autorização na tela do celular. Depois clique em “Procurar dispositivos”.
          </p>
        </Card>
      ) : null}

      {devices.length > 0 ? (
        <div className="dm-devices">
          {devices.map((d) => (
            <button key={d.serial} className={`card dm-device ${selected === d.serial ? "selected" : ""}`} onClick={() => setSelected(d.serial)}>
              <span className="svc-state">
                <span className={`dot ${d.state === "device" ? "running" : d.state === "unauthorized" ? "failed" : "stopped"}`} />
                <b>{d.model ?? d.serial}</b>
              </span>
              <span className="widget-sub" style={{ margin: "4px 0 0" }}>
                {d.serial} · {STATE_LABEL[d.state]}{d.product ? ` · ${d.product}` : ""}
              </span>
            </button>
          ))}
        </div>
      ) : null}

      {selectedDevice && !authorized ? (
        <Card hoverable={false}>
          <p style={{ margin: 0, fontWeight: 700 }}>
            {selectedDevice.serial} — {STATE_LABEL[selectedDevice.state]}
          </p>
          <p className="widget-sub" style={{ marginBottom: 0 }}>
            Para usar este aparelho: ative a depuração USB em Ajustes → Opções do desenvolvedor e aceite a caixa
            “Permitir depuração USB?” na tela do celular. Depois clique em “Procurar dispositivos”.
          </p>
        </Card>
      ) : null}

      {selected && authorized ? (
        <div className="dm-grid">
          <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
            <Card hoverable={false}>
              <div className="widget-title"><Icon name="smartphone" size={16} /> Dispositivo</div>
              {info ? (
                <div>
                  <div className="kv-row"><span className="k">Modelo</span><span className="v">{info.model ?? "—"}{info.brand ? ` (${info.brand})` : ""}</span></div>
                  <div className="kv-row"><span className="k">Android</span><span className="v">{info.androidVersion ?? "—"}{info.sdk ? ` (API ${info.sdk})` : ""}</span></div>
                  <div className="kv-row"><span className="k">Dispositivo</span><span className="v">{info.device ?? "—"}</span></div>
                  <div className="kv-row"><span className="k">ABI</span><span className="v">{info.abi ?? "—"}</span></div>
                  <div className="kv-row"><span className="k">Serial</span><span className="v" style={{ fontFamily: "ui-monospace, Consolas, monospace" }}>{info.serial}</span></div>
                </div>
              ) : (
                <p className="empty-note" style={{ margin: 0 }}>Carregando informações…</p>
              )}
            </Card>

            <Card hoverable={false}>
              <div className="widget-title">
                <Icon name="monitor" size={16} /> Tela do aparelho
                <span style={{ flex: 1 }} />
                <button className="btn sm" onClick={() => { setShotError(false); setShotBust(Date.now()); }}>
                  Atualizar tela
                </button>
              </div>
              {shotError ? (
                <p className="empty-note">Não foi possível capturar a tela agora (o aparelho pode estar com a tela apagada).</p>
              ) : (
                <img
                  className="dm-shot"
                  src={api.deviceScreenshotUrl(selected, shotBust)}
                  alt="Tela atual do dispositivo Android"
                  onError={() => setShotError(true)}
                />
              )}
              <p className="widget-sub">Captura via ADB a cada clique — não é vídeo contínuo (scrcpy chega na Fase 5).</p>
            </Card>
          </div>

          <Card hoverable={false}>
            <div className="widget-title"><Icon name="apps" size={16} /> Aplicativos no aparelho</div>
            <input
              className="am-input"
              style={{ marginBottom: 12 }}
              type="search"
              placeholder="Buscar pacote (ex.: settings, maps)…"
              value={appQuery}
              onChange={(e) => setAppQuery(e.target.value)}
              aria-label="Buscar aplicativos no aparelho"
            />
            <div className="dm-apps">
              {visibleApps.length === 0 ? (
                <p className="empty-note" style={{ margin: 0 }}>Nenhum pacote corresponde à busca.</p>
              ) : (
                visibleApps.map((a) => (
                  <div key={a.package} className="dm-app-row">
                    <code>{a.package}</code>
                    <button className="btn sm" disabled={launching !== null} onClick={() => void launch(a.package)}>
                      {launching === a.package ? "Abrindo…" : "Abrir"}
                    </button>
                  </div>
                ))
              )}
            </div>
            <p className="widget-sub">{apps.length} pacotes instalados · “Abrir” usa a tela inicial do app (launcher).</p>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
