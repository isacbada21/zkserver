import { useEffect, useState } from "react";
import type { McpStatus } from "@zkshared";
import { Badge, Card, fmtUptime } from "../components/ui";
import { Icon } from "../components/icons";
import { api } from "../lib/api";

/**
 * Painel do MCP: mostra o estado real do servidor MCP embutido no ZK Server
 * (endereço, ferramentas expostas e agentes que se conectaram).
 */
export function McpPanel() {
  const [status, setStatus] = useState<McpStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiado, setCopiado] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    api
      .mcpStatus()
      .then((s) => {
        if (alive) {
          setStatus(s);
          setError(null);
        }
      })
      .catch((e: unknown) => {
        if (alive) setError(e instanceof Error ? e.message : "falha ao consultar o MCP");
      });
    return () => {
      alive = false;
    };
  }, []);

  async function copiar(texto: string) {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(texto);
      setTimeout(() => setCopiado(null), 1500);
    } catch {
      setCopiado(null);
    }
  }

  if (error) {
    return (
      <div className="view">
        <Card hoverable={false}>
          <p style={{ margin: 0, color: "var(--danger)", fontSize: 14 }}>Não foi possível consultar o MCP: {error}</p>
        </Card>
      </div>
    );
  }
  if (!status) {
    return (
      <div className="view">
        <div className="skeleton" />
      </div>
    );
  }

  const enderecos = [status.address, status.localAddress].filter((e): e is string => !!e);

  return (
    <div className="view">
      <div className="section-head" style={{ marginTop: 2 }}>
        <h2>MCP · administração por IA</h2>
        <div className="spacer" />
        <Badge tone="ok">online</Badge>
      </div>
      <p className="widget-sub" style={{ margin: "0 2px 18px" }}>
        Agentes de IA compatíveis com MCP (OpenCode, DeepSeek Harness…) conectam neste endereço e usam as ferramentas
        abaixo para administrar o servidor de verdade. Acesso pela rede exige token; na própria máquina não.
      </p>

      <div style={{ display: "grid", gap: 12 }}>
        <Card hoverable={false}>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
            <Icon name="server" size={18} />
            <b style={{ fontSize: 15 }}>Endereço de conexão</b>
            <Badge tone="warn">token obrigatório na rede</Badge>
          </div>
          <div style={{ display: "grid", gap: 8 }}>
            {enderecos.map((e) => (
              <div key={e} style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <code style={{ fontSize: 13 }}>{e}</code>
                <button className="btn sm" onClick={() => void copiar(e)}>
                  {copiado === e ? "copiado ✓" : "copiar"}
                </button>
              </div>
            ))}
          </div>
          <p className="widget-sub" style={{ margin: "10px 0 0" }}>
            O token fica em <code>data/mcp-token.txt</code> (ou na variável <code>ZK_MCP_TOKEN</code>). Para acesso
            remoto, use Tailscale/WireGuard e envie <code>Authorization: Bearer &lt;token&gt;</code>.
          </p>
        </Card>

        <Card hoverable={false}>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
            <Icon name="activity" size={18} />
            <b style={{ fontSize: 15 }}>Estado do serviço</b>
          </div>
          <div style={{ display: "flex", gap: 18, flexWrap: "wrap", fontSize: 13 }}>
            <span>estado: <b>{status.service.state}</b></span>
            <span>PID: <b>{status.service.pid}</b></span>
            <span>no ar há: <b>{fmtUptime(status.service.uptimeSec)}</b></span>
            <span>endpoint: <b>{status.endpoint}</b></span>
          </div>
        </Card>

        <Card hoverable={false}>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
            <Icon name="bot" size={18} />
            <b style={{ fontSize: 15 }}>Agentes conectados</b>
            <Badge>{status.agents.length}</Badge>
          </div>
          {status.agents.length === 0 ? (
            <p className="empty-note" style={{ margin: 0 }}>
              Nenhum agente conectou ainda. Ao conectar, ele aparece aqui com nome, IP e última atividade.
            </p>
          ) : (
            <div style={{ display: "grid", gap: 8 }}>
              {status.agents.map((a) => (
                <div key={`${a.ip}-${a.name}`} style={{ display: "flex", gap: 10, flexWrap: "wrap", fontSize: 13 }}>
                  <b>{a.name}</b>
                  {a.version ? <span>v{a.version}</span> : null}
                  <span>{a.ip}</span>
                  <span className="widget-sub" style={{ margin: 0 }}>último contato: {new Date(a.lastSeen).toLocaleString("pt-BR")}</span>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card hoverable={false}>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
            <Icon name="boxes" size={18} />
            <b style={{ fontSize: 15 }}>Ferramentas disponíveis</b>
            <Badge>{status.tools.length}</Badge>
          </div>
          <div style={{ display: "grid", gap: 7 }}>
            {status.tools.map((t) => (
              <div key={t.name} style={{ fontSize: 13 }}>
                <code style={{ fontWeight: 700 }}>{t.name}</code>
                <span className="widget-sub" style={{ margin: "0 0 0 8px" }}>{t.description}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
