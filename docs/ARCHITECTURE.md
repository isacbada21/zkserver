# ZKSERVER — Arquitetura (Etapa 1, aprovada)

Plataforma pessoal de servidor com cara de sistema operacional, acessível pelo
navegador. Destino final: Samsung Galaxy S21+ (SM-G996B, Exynos 2100) com
Arch Linux ARM mainline (projeto de referência `t2s-mainline-linux` em
`D:\zakserv\`, **somente leitura** — o ZKSERVER nunca mistura código com o kernel).

## Princípios

1. **Um processo só em produção:** o servidor Node serve API + WebSocket + o
   frontend buildado na porta 3000. Sem nginx, sem banco de servidor, sem
   Docker no telefone.
2. **Apps como módulos:** cada app tem `manifest` no frontend
   (`apps/web/src/apps/<id>`) e módulo no backend (`apps/server/src/modules/<id>`),
   registrado sob `/api/<id>`. A home/launcher é dirigida por um registry —
   criar/remover apps e rearranjar a home não exige tocar no shell.
3. **Plataforma isolada:** métricas/serviços do SO passam pela interface
   `SystemProvider`. `linux.ts` lê `/proc` e `/sys`; `windows-mock.ts` simula
   e devolve `source:"mock"` (a UI exibe o selo DEMONSTRAÇÃO). Trocar de
   hardware = trocar o provider.
4. **Zero dependência nativa:** SQLite é o `node:sqlite` embutido do Node ≥22,
   senhas via `node:crypto` (scrypt). Instalar no Arch ARM é `pacman -S nodejs`
   + copiar o build.
5. **Recurso escasso é premissa:** o t2s roda CPU em frequência fixa boost
   (DVFS dinâmico corrompe execução no 2100 — ver `docs/PROJECT_STATUS.md` do
   projeto de referência). Logo: sem transcodificação de mídia (player nativo
   do navegador via Range), métricas com throttle, lazy-loading por app.
6. **Nada falso:** dado simulado é rotulado; funcionalidade que depende de
   serviço externo (OpenVSCode, LLM do JARVIS) mostra o estado real e funciona
   apenas quando configurada.

## Camadas

| Camada | Onde | Responsabilidade |
|---|---|---|
| Shell | `apps/web/src/shell` | launcher/home, navegação por hash, temas |
| Design system | `apps/web/src/components` | tokens, ícones, componentes, gráficos |
| Apps (web) | `apps/web/src/apps/<id>` | uma tela por app, independente |
| API cliente | `apps/web/src/lib` | fetch com CSRF, WebSocket de métricas |
| Core (server) | `apps/server/src/core` | config, HTTP helpers, confirmações destrutivas |
| Plataforma | `apps/server/src/platform` | provider Linux/mock de métricas e serviços |
| Módulos | `apps/server/src/modules/<id>` | rotas + regras + persistência do app |
| Banco | `apps/server/src/db.ts` | SQLite (WAL), schema, audit log |

## Segurança (Etapa 5)

Usuário único (owner) criado no primeiro acesso; senha scrypt; sessão em
cookie httpOnly com token opaco (hash no banco); CSRF por header em toda
mutação; escopo por app (liga/desliga); log de auditoria de toda ação
mutante; operações destrutivas exigem token de confirmação emitido pelo
servidor (curto, vinculado ao alvo). Acesso remoto: **Tailscale/WireGuard** —
nunca expor a porta direto à internet.

## Execução

- Dev (Windows): `npm run dev` → http://localhost:3000 (Vite, proxy p/ API :3001)
- Produção local/telefone: `npm run build && npm start` → http://localhost:3000
- Semeadura demo: `npm run seed` (vídeos, músicas WAV geradas, fotos SVG,
  arquivos e workspace — tudo em `data/`, rotulado DEMO)

## Etapas

1. Arquitetura ✓ · 2. Estrutura visual ✓ · 3. Apps · 4. Backend ·
5. Segurança · 6. systemd/Linux ARM (deploy/zkserver.service) ·
7. JARVIS (modo local por regras sobre dados reais + LLM opcional via
`ZK_JARVIS_LLM_URL`; modelo local 3B só na CPU do 2100 — decisão com números).

**Etapa 2 entregue:** shell completo (sidebar/topbar/nav mobile, router por
hash), home híbrida com 8 widgets dirigidos por config persistida no servidor
(`home.layout.v1`), 5 temas de accent, registry de 13 apps em
`apps/web/src/config/apps.tsx` (todos os previstos já navegáveis; telas
funcionais chegam na Etapa 3 via `component` no manifesto), backend central
Fastify+SQLite (`/api/health`, `/api/system/*`, `/api/apps`, `/api/settings`),
providers mock (Windows, rotulado) e Linux (`/proc`+`/sys`). Sem auth ainda
(Etapa 5) — padrão de bind continua `127.0.0.1`.
