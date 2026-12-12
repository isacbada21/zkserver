# IA Administradora — desenho (Etapa 7, requisitos registrados)

Objetivo: uma IA que **administra e evolui o próprio ZKSERVER** — lê o estado
real, executa tarefas (downloads, arquivos, apps, serviços) e constrói/melhora
módulos **sem reiniciar o aparelho**, sempre dentro da camada de permissões.

## Cérebro híbrido: local + APIs comerciais

| Modo | Comportamento |
|---|---|
| `local` (padrão) | Só o modelo local (Ollama/llama.cpp, endpoint OpenAI-compatible). Funciona offline. O endpoint pode estar em qualquer máquina da rede — ex.: GPU do PC — não precisa rodar no telefone. |
| `hybrid` | Local resolve o rotineiro; escala para NVIDIA/OpenAI nas tarefas complexas ou quando o local falha — apenas com `ZK_AI_ALLOW_EXTERNAL=1`. |
| `commercial` | Força a API comercial (NVIDIA/OpenAI) quando configurada; sem chave, volta ao local. |

- Chaves (`ZK_AI_NVIDIA_API_KEY`, `ZK_AI_OPENAI_API_KEY`) vivem **somente no
  ambiente do servidor** (`.env` com permissão restrita). A API jamais devolve
  a chave ao frontend — no máximo `configured: true/false` (contrato em
  `packages/shared/src/index.ts: AiProviderInfo/AiStatus`).
- **Egresso de dados:** métricas agregadas podem sair quando autorizado;
  conteúdo de arquivos, logs com dados sensíveis e segredos **nunca** saem sem
  aprovação explícita por tarefa. Um redator no caminho limpa o contexto.
- **Custo:** limites de chamadas/tokens por dia; modelo barato no rotineiro,
  modelo forte só no escalonamento.

## Permissões (a IA nunca contorna)

| Nível | Exemplos | Regra |
|---|---|---|
| 1 Leitura | métricas, listar processos/arquivos/serviços | livre (auditado) |
| 2 Operação | baixar arquivo, renomear, reiniciar app | confirmação simples |
| 3 Administração | apagar em massa, desinstalar, mudar config | aprovação explícita do diff/ação |
| 4 Crítica | kernel, boot, partições, poweroff | **IA nunca executa sozinha** — só prepara o roteiro manual |

Toda proposta da IA é uma ação estruturada (JSON tipado) validada pelo policy
engine; **não existe executor de shell livre**. Prompt, proposta e resultado
vão para o log de auditoria.

## Auto-evolução sem reboot

1. IA lê o código e propõe um **diff**; o usuário aprova (nível 3).
2. Build + testes rodam numa cópia; falhou → nada é aplicado.
3. Frontend/módulo novo entra a quente (troca atômica do build); mudança no
   núcleo reinicia **só o serviço** (systemd, segundos) — nunca o aparelho.
4. Health-check pós-aplicação; se falhar, **rollback automático** para o
   commit anterior (cada mudança é um commit Git versionado).

## Pré-requisitos (ordem obrigatória)

1. Monitoramento real ✅ (Ciclo 1: `WindowsProvider`; Linux já lê `/proc`/`/sys`)
2. Processos/serviços reais (leitura) → 3. **Auth + permissões + auditoria** →
4. Supervisor de apps (execução controlada) e arquivos sandbox →
5. **Esta camada de IA**, consumindo tudo acima como ferramentas tipadas.

Sem os passos 2–4, a IA não ganha mãos: primeiro ela enxerga, depois pede
permissão, só então executa.
