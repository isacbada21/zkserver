# ZKSERVER

Plataforma pessoal de servidor com interface de sistema operacional no navegador —
launcher de aplicativos + widgets de monitoramento, apps independentes e modulares.

Destino final: Samsung Galaxy S21+ (SM-G996B, Exynos 2100) com Arch Linux ARM mainline.
O projeto do kernel fica **separado** em `D:\zakserv\t2s-mainline-linux-main (1)\` (somente
leitura para nós); este repositório é só a plataforma ZKSERVER. Arquitetura completa em
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Rodar no Windows (desenvolvimento)

```powershell
cd D:\zakserv\zkserver
npm install
npm run dev        # http://localhost:3000  (API interna em :3001)
```

## Rodar em produção local

```powershell
npm run build
npm start          # http://localhost:3000 — 1 processo (API + web)
npm run typecheck  # checagem de tipos web + server
```

No Windows as métricas são **simuladas** e a UI mostra o selo
“DEMONSTRAÇÃO — dados simulados”. No Linux o provider lê `/proc` e `/sys` (dados reais).

## Estado por etapa

- [x] **Etapa 1** — análise e arquitetura (`docs/ARCHITECTURE.md`)
- [x] **Etapa 2** — estrutura central: identidade visual, shell/launcher híbrido,
      navegação por registry, layout de widgets persistido, temas
- [x] **Ciclo 1 (núcleo administrativo)** — monitoramento real: `WindowsProvider`
      (CPU/RAM/discos/rede/host pelas APIs do SO; bateria/temperaturas = indisponível
      quando ausentes), contrato com nulos honestos, testes `node:test`.
      Desenho da IA administradora híbrida em `docs/AI-ADMIN.md` (sem runtime ainda)
- [x] **Service Manager** — serviços reais Windows/Linux (iniciar/parar/reiniciar/
      inicialização), guarda de críticos e auditoria
- [x] **Application Manager (Fase 1)** — cadastro/persistência de aplicações em
      SQLite + detecção somente-leitura de runtimes (Node/Python/Java/Git/Docker/
      adb/scrcpy/Waydroid). Execução controlada entregue (Fase 2: supervisor com
      PID/logs/iniciar/parar/reiniciar); ambientes/Android, Fases 4–5
- [x] **System Configuration Engine + Centro de Configurações** — descoberta de
      capacidades do host (13 categorias/31 configs), validação, aplicação controlada
      com histórico e restauração; intervalo de coleta é a 1ª config mutável real
- [x] **Device Manager (ADB)** — dispositivos Android externos: listar aparelhos,
      apps instalados, abrir app e screenshot da tela via platform-tools embutido
- [x] **Process Manager** — processos reais (CPU/RAM/PID) no Windows/Linux e
      encerramento controlado com guarda de críticos + confirmação + auditoria
- [ ] **Etapa 3** — apps um a um (Filmes, Arquivos, Fotos/Vídeos, Músicas,
      Aplicativos, Desenvolvimento, Monitoramento, Downloads, Backups, Bots)
- [ ] **Etapa 4** — backend completo (APIs/módulos de cada app, banco)
- [ ] **Etapa 5** — autenticação, permissões, acesso remoto (Tailscale/WireGuard)
- [ ] **Etapa 6** — systemd no Arch Linux ARM do S21+ (`deploy/zkserver.service`)
- [ ] **Etapa 7** — JARVIS (assistente com permissões; modelo local opcional)

## Como adicionar um app (Etapa 3+)

1. Crie a tela em `apps/web/src/apps/<Nome>.tsx`.
2. Em `apps/web/src/config/apps.tsx`, preencha `component` e `status: "ready"` no manifesto.
3. Crie `apps/server/src/modules/<id>.ts` e registre as rotas `/api/<id>`
   em `apps/server/src/index.ts`.

Menu, launcher e navegação mobile atualizam sozinhos a partir do registry.
