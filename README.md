<div align="center">

# ZK Server

**Seu celular antigo. Seu servidor pessoal. Uma nova vida para hardware esquecido.**

_Personal web OS para transformar um smartphone Android sem uso em um servidor pessoal._

![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A522-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Fastify](https://img.shields.io/badge/Fastify-5-000000?logo=fastify&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-node%3Asqlite-003B57?logo=sqlite&logoColor=white)
![Arch Linux ARM](https://img.shields.io/badge/Arch%20Linux%20ARM-alvo-1793D1?logo=arch-linux&logoColor=white)

</div>

---

## 💡 A ideia

Todo mundo tem um celular antigo numa gaveta. Ele ainda tem CPU, RAM, armazenamento, bateria e Wi-Fi funcionando — só não serve mais como telefone.

O **ZK Server** dá uma segunda vida a esse hardware: ele roda como um servidor pessoal no próprio aparelho, com uma interface web que parece um sistema operacional, acessível de qualquer navegador da sua rede.

Sem nuvem, sem mensalidade, sem depender de terceiros. O servidor é seu, os dados são seus.

> Destino final: **Samsung Galaxy S21+ (SM-G996B, Exynos 2100)** rodando **Arch Linux ARM**.
> O projeto de kernel é mantido separadamente; este repositório é apenas a plataforma ZK Server.

## 🔋 Por que reaproveitar?

- **Hardware já pago** vira infraestrutura útil em vez de lixo eletrônico.
- **Consumo baixo** comparado a um PC ligado 24 h.
- **Privacidade por padrão**: arquivos, fotos e mídia ficam na sua casa, não em servidor alheio.
- **Aprendizado real**: Linux, redes, processos, banco de dados e desenvolvimento web num aparelho que caberia no seu bolso.
- **Sustentável**: menos um aparelho descartado no mundo.

## ✅ O que já funciona

| Área | Estado |
|---|---|
| **Shell / launcher** | Web OS com sidebar, topbar, navegação mobile, roteamento por hash e 5 temas de destaque |
| **Home híbrida** | 8 widgets (CPU, memória, temperatura, armazenamento, rede, serviços, bateria, relógio) com layout persistido no servidor |
| **Monitoramento** | Provider real do sistema operacional: CPU, RAM, discos, rede, host e uptime (Linux lê `/proc` e `/sys`; Windows usa as APIs do SO). Dado ausente é exibido como “indisponível” — nunca inventado |
| **Serviços** | Listar, iniciar, parar, reiniciar e mudar inicialização de serviços reais (Windows/Linux), com guarda de serviços críticos e auditoria |
| **Processos** | Processos reais com CPU/RAM/PID e encerramento controlado (confirmação + guarda + auditoria) |
| **App Manager** | Cadastro de aplicações em SQLite, detecção de runtimes (Node, Python, Java, Git, Docker, adb, scrcpy, Waydroid), execução supervisionada com PID, logs, iniciar/parar/reiniciar e **reinício automático** (`on-failure`/`always`, com backoff e limite) |
| **MCP — administração por IA** | Servidor MCP embutido (`POST /mcp`, JSON-RPC): 15 ferramentas para agentes de IA administrarem o servidor, token para acesso remoto e painel próprio no menu |
| **Identidade do servidor** | Primeiro acesso pede nome do administrador e do servidor (sem cadastro nem senha); editável depois em Configurações |
| **Configurações** | Motor de configuração do host: descoberta de capacidades (13 categorias), validação, aplicação controlada, histórico e restauração |
| **Device Manager** | Dispositivos Android externos via ADB: listar aparelhos e apps, abrir app e capturar a tela |
| **API central** | Fastify + SQLite (`node:sqlite`) com log de auditoria e testes automatizados (`node:test`) |

> Dados de demonstração são sempre rotulados na interface com o selo **DEMONSTRAÇÃO**.

## 🗺️ Roadmap

| Etapa | Entrega |
|---|---|
| ✅ 1 | Arquitetura e documentação |
| ✅ 2 | Estrutura central: shell, registry de apps, home híbrida, temas |
| 🔄 3 | Apps um a um — Filmes, Arquivos, Fotos, Músicas, Downloads, Backups, Bots, Desenvolvimento |
| ⏳ 4 | Backend completo de cada app (APIs, módulos, banco) |
| ⏳ 5 | Autenticação, permissões e acesso remoto seguro (Tailscale/WireGuard) |
| ⏳ 6 | systemd no Arch Linux ARM do Galaxy S21+ |
| ⏳ 7 | JARVIS — assistente de IA com permissões controladas |

## 🏗️ Como funciona

```mermaid
flowchart LR
    B[Navegador<br/>web OS] --> S[ZK Server<br/>Fastify + React]
    S --> M[Módulos /api/*]
    M --> P[SystemProvider]
    P --> L[Linux<br/>/proc · /sys]
    P --> W[Windows<br/>APIs do SO]
    M --> D[(SQLite<br/>dados + auditoria)]
```

- **Um processo só em produção**: o servidor Node entrega API + WebSocket + frontend buildado na mesma porta.
- **Apps como módulos**: cada app é um manifesto no frontend + um módulo no backend, registrados por um *registry* central.
- **Plataforma isolada**: métricas e controle do SO passam por uma interface `SystemProvider` — trocar de hardware é trocar o provider.
- **Zero dependência nativa**: SQLite embutido do Node ≥ 22, criptografia do próprio Node. Instalar no Arch ARM é `pacman -S nodejs` + copiar o build.
- **Recurso escasso é premissa**: sem transcodificação de mídia, métricas com *throttle* e carregamento por app.

## 🧰 Tecnologias

| Camada | Stack |
|---|---|
| Frontend | React 19, TypeScript, Vite 6 |
| Backend | Node.js ≥ 22, Fastify 5, TypeScript |
| Banco | SQLite (`node:sqlite`, WAL) |
| Deploy | Arch Linux ARM + systemd (`deploy/zkserver.service`) |
| Testes | `node:test` |

## 📁 Estrutura do repositório

```
zkserver/
├── apps/
│   ├── web/        # shell, launcher, apps e design system (React)
│   └── server/     # API Fastify, módulos, core e providers de plataforma
├── packages/
│   └── shared/     # tipos e contratos compartilhados
├── deploy/         # unidade systemd para o telefone
├── docs/           # arquitetura e desenho da IA administradora
├── scripts/        # dev e start
└── tools/          # platform-tools (adb) embutido
```

## 🤖 Administração por IA (MCP)

O servidor embute um endpoint [MCP](https://modelcontextprotocol.io) (Model Context Protocol) em `POST /mcp`, então agentes compatíveis (OpenCode, DeepSeek Harness e outros) podem administrar o ZK Server de verdade, pela mesma API da interface:

- **15 ferramentas reais**: métricas do sistema, serviços, processos, aplicações (criar/iniciar/parar/reiniciar/logs/remover), runtimes, capacidades e configurações.
- **Local sem token**; acesso pela rede Wi-Fi ou remoto exige `Authorization: Bearer <token>` (em `data/mcp-token.txt` ou `ZK_MCP_TOKEN`).
- **Painel MCP** no menu mostra endereço de conexão, estado do serviço, ferramentas disponíveis e agentes conectados.
- Operações destrutivas exigem confirmação explícita (`confirm=true`) e tudo que altera o servidor fica na auditoria.

```
URL local:  http://127.0.0.1:3001/mcp
Na rede:    http://<ip-do-servidor>:3001/mcp
```

## 🚀 Rodando

**Desenvolvimento (Windows/Linux):**

```bash
npm install
npm run dev        # http://localhost:3000  (API interna em :3001)
```

**Produção local:**

```bash
npm run build
npm start          # http://localhost:3000 — um processo (API + web)
npm run typecheck  # checagem de tipos web + server
npm test           # testes do servidor
```

**No telefone (Arch Linux ARM):**

```bash
sudo cp deploy/zkserver.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now zkserver
```

## 📸 Capturas de tela

> Em breve: capturas reais da interface rodando no aparelho.
> Nenhuma imagem fictícia é usada como se fosse o sistema real.

<!--
Quando as capturas reais estiverem em docs/screenshots/, descomentar:

| Início | Monitoramento | Serviços |
|---|---|---|
| ![Início](docs/screenshots/home.png) | ![Monitoramento](docs/screenshots/monitor.png) | ![Serviços](docs/screenshots/services.png) |
-->

## 📚 Documentação

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — arquitetura, camadas e princípios.
- [`docs/AI-ADMIN.md`](docs/AI-ADMIN.md) — desenho da IA administradora híbrida.

## ⚠️ Estado do projeto

Projeto pessoal em desenvolvimento ativo. Ainda **sem autenticação** (Etapa 5) — por padrão o servidor escuta apenas em `127.0.0.1` e não deve ser exposto diretamente à internet.

---

<div align="center">

Feito com ☕ e um celular velho que se recusou a virar lixo eletrônico.

</div>
