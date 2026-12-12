import { Icon } from "../components/icons";
import { Badge } from "../components/ui";
import type { AppManifest } from "../config/apps";

/**
 * Tela gerada pelo registry para apps ainda não desenvolvidos.
 * É o comportamento padrão de qualquer manifesto sem `component` —
 * garante que menu/launcher já funcionem antes da Etapa 3 de cada app.
 */
export function PlaceholderApp({ manifest, onHome }: { manifest: AppManifest; onHome: () => void }) {
  return (
    <div className="view placeholder">
      <span className="icon-orb" style={{ background: `linear-gradient(135deg, ${manifest.accent[0]}, ${manifest.accent[1]})` }}>
        <Icon name={manifest.icon} size={40} strokeWidth={1.6} />
      </span>
      <h1>{manifest.label}</h1>
      <p>{manifest.description}</p>
      <div style={{ display: "flex", gap: 8, justifyContent: "center", marginBottom: 26 }}>
        <Badge tone="warn">Planejado — Etapa {manifest.etapa}</Badge>
        <Badge>grupo: {manifest.group}</Badge>
      </div>

      {manifest.plannedFeatures.length > 0 ? (
        <ul className="placeholder-features">
          {manifest.plannedFeatures.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      ) : null}

      <div className="placeholder-info">
        <div className="info-card">
          <div className="info-k">Rota no shell</div>
          <div className="info-v">#/apps/{manifest.id}</div>
        </div>
        <div className="info-card">
          <div className="info-k">Módulo de backend</div>
          <div className="info-v">/api/{manifest.apiModule}</div>
        </div>
        <div className="info-card">
          <div className="info-k">Status</div>
          <div className="info-v">registrado · tela pendente</div>
        </div>
        <div className="info-card">
          <div className="info-k">Acesso</div>
          <div className="info-v">Owner (login na Etapa 5)</div>
        </div>
      </div>

      <button className="btn primary" onClick={onHome}>
        ← Voltar ao launcher
      </button>
      <p className="widget-sub" style={{ marginTop: 18 }}>
        Este módulo já aparece no menu e na home porque está no registry — a tela funcional chega na etapa indicada, sem mudar o shell.
      </p>
    </div>
  );
}
