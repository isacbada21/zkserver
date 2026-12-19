import { useState } from "react";
import type { ServerIdentity } from "@zkshared";
import { api } from "../lib/api";

/**
 * Primeiro acesso: personalização mínima do servidor.
 * Não é cadastro nem login (nada de e-mail, senha ou dados pessoais) —
 * apenas os dois nomes usados na interface, salvos no servidor.
 */
export function SetupWelcome({ onDone }: { onDone: (identity: ServerIdentity) => void }) {
  const [adminName, setAdminName] = useState("");
  const [serverName, setServerName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const podeSalvar = adminName.trim().length > 0 && serverName.trim().length > 0 && !busy;

  async function salvar() {
    if (!podeSalvar) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.saveIdentity({ adminName: adminName.trim(), serverName: serverName.trim() });
      onDone(r.identity);
    } catch (e) {
      setError(e instanceof Error ? e.message : "não foi possível salvar");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="setup-welcome">
      <div className="setup-card">
        <div className="setup-brand">
          <span className="brand-mark">ZK</span>
          <span className="setup-brand-text">ZK Server</span>
        </div>
        <h1>Bem-vindo ao seu servidor</h1>
        <p className="setup-sub">
          Dois nomes e pronto. Você pode mudar depois em <b>Configurações</b>. Nada de e-mail, senha ou cadastro.
        </p>

        <label className="setup-field">
          <span>Seu nome (administrador)</span>
          <input
            className="am-input"
            value={adminName}
            maxLength={40}
            placeholder="ex.: Isac"
            autoFocus
            onChange={(e) => setAdminName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void salvar()}
          />
        </label>

        <label className="setup-field">
          <span>Nome do servidor</span>
          <input
            className="am-input"
            value={serverName}
            maxLength={40}
            placeholder="ex.: Meu ZK Server"
            onChange={(e) => setServerName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void salvar()}
          />
        </label>

        {error ? <p className="setup-error">{error}</p> : null}

        <button className="btn primary setup-btn" disabled={!podeSalvar} onClick={() => void salvar()}>
          {busy ? "Salvando…" : "Começar"}
        </button>
      </div>
    </div>
  );
}
