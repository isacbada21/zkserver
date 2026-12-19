import type { ComponentType } from "react";
import type { IconName } from "../components/icons";
import { ServiceManager } from "../apps/ServiceManager";
import { AppManager } from "../apps/AppManager";
import { SystemSettings } from "../apps/SystemSettings";
import { DeviceManager } from "../apps/DeviceManager";
import { ProcessManager } from "../apps/ProcessManager";
import { McpPanel } from "../apps/McpPanel";

/**
 * REGISTRY DE APPS — fonte única da verdade da navegação.
 *
 * Cada app é um manifesto: id, rótulo, ícone, gradiente, grupo (menu),
 * rota (#/<id>), módulo de backend previsto (/api/<apiModule>) e status.
 * Sidebar, launcher (home) e navegação mobile são TODOS derivados daqui.
 *
 * Para adicionar um app na Etapa 3:
 *   1) criar a tela em src/apps/<Nome>.tsx exportando o componente;
 *   2) importar aqui e preencher `component` + status:"ready";
 *   3) criar o módulo no servidor em apps/server/src/modules/<id>.ts.
 * Nenhuma mudança no shell é necessária.
 *
 * Obs.: `component` é opcional de propósito — sem ele, o shell exibe o
 * PlaceholderApp honesto ("previsto para a Etapa X"), nunca uma tela falsa.
 */
export interface AppManifest {
  id: string;
  label: string;
  description: string;
  icon: IconName;
  accent: [string, string];
  group: string;
  apiModule: string;
  status: "ready" | "planned";
  /** Etapa do roadmap em que o app funcional chega (string para permitir "7" etc.) */
  etapa: string;
  plannedFeatures: string[];
  core?: boolean;
  component?: ComponentType<Record<string, unknown>>;
}

export const APP_GROUPS = ["Sistema", "Mídia", "Ferramentas", "Inteligência"] as const;

export const APP_MANIFESTS: AppManifest[] = [
  {
    id: "home",
    label: "Início",
    description: "Centro de controle: status do sistema e todos os apps.",
    icon: "home",
    accent: ["#a78bfa", "#22d3ee"],
    group: "Sistema",
    apiModule: "system",
    status: "ready",
    etapa: "2",
    plannedFeatures: [],
    core: true,
  },
  {
    id: "apps",
    label: "Aplicativos",
    description: "Biblioteca de módulos instalados: ligar/desligar e abrir cada ambiente.",
    icon: "apps",
    accent: ["#818cf8", "#38bdf8"],
    group: "Sistema",
    apiModule: "apps",
    status: "planned",
    etapa: "3",
    plannedFeatures: ["Grade de apps com ícone, estado e acesso", "Liga/desliga persistido no servidor", "Metadados de cada módulo (versão, rota, API)"],
  },
  {
    id: "monitor",
    label: "Monitoramento",
    description: "Gráficos de CPU/RAM/temperatura/rede, serviços e logs do servidor.",
    icon: "activity",
    accent: ["#34d399", "#22d3ee"],
    group: "Sistema",
    apiModule: "system",
    status: "planned",
    etapa: "3",
    plannedFeatures: ["Histórico em gráficos (CPU, RAM, rede)", "Sensores térmicos por zona (big/mid/gpu…)", "Serviços systemd e alertas de temperatura"],
  },
  {
    id: "processes",
    label: "Processos",
    description: "Processos reais: CPU/RAM por processo, PID e encerramento controlado.",
    icon: "monitor",
    accent: ["#fb923c", "#f87171"],
    group: "Sistema",
    apiModule: "system",
    status: "ready",
    etapa: "3",
    plannedFeatures: [],
    component: ProcessManager,
  },
  {
    id: "services",
    label: "Serviços",
    description: "Serviços reais do sistema: iniciar, parar, reiniciar e inicialização automática — com auditoria.",
    icon: "server",
    accent: ["#f87171", "#fbbf24"],
    group: "Sistema",
    apiModule: "system",
    status: "ready",
    etapa: "3",
    plannedFeatures: [],
    component: ServiceManager,
  },
  {
    id: "settings",
    label: "Configurações",
    description: "Centro de configurações: descoberta real do host e alterações pelo motor, com histórico.",
    icon: "sliders",
    accent: ["#94a3b8", "#64748b"],
    group: "Sistema",
    apiModule: "settings",
    status: "ready",
    etapa: "3",
    plannedFeatures: [],
    component: SystemSettings,
  },
  {
    id: "movies",
    label: "Filmes",
    description: "Sua biblioteca de filmes e séries, com player no navegador.",
    icon: "film",
    accent: ["#fb7185", "#f59e0b"],
    group: "Mídia",
    apiModule: "media",
    status: "planned",
    etapa: "3",
    plannedFeatures: ["Capas, gêneros, temporadas e busca", "Player com continuar assistindo", "Streaming com Range, sem transcodificar"],
  },
  {
    id: "files",
    label: "Arquivos",
    description: "Gerenciador de arquivos completo do servidor.",
    icon: "folder",
    accent: ["#fbbf24", "#fb923c"],
    group: "Mídia",
    apiModule: "files",
    status: "planned",
    etapa: "3",
    plannedFeatures: ["Pastas, upload/download, busca", "Renomear, mover, copiar e excluir (com confirmação)", "Pré-visualização de documentos e imagens"],
  },
  {
    id: "photos",
    label: "Fotos e Vídeos",
    description: "Galeria pessoal com álbuns e miniaturas.",
    icon: "image",
    accent: ["#38bdf8", "#a78bfa"],
    group: "Mídia",
    apiModule: "media",
    status: "planned",
    etapa: "3",
    plannedFeatures: ["Grade com miniaturas e álbuns", "Visualização em tela cheia", "Busca por nome e organização"],
  },
  {
    id: "music",
    label: "Músicas",
    description: "Biblioteca musical com álbuns, playlists e player.",
    icon: "music",
    accent: ["#34d399", "#a3e635"],
    group: "Mídia",
    apiModule: "media",
    status: "planned",
    etapa: "3",
    plannedFeatures: ["Álbuns, artistas e capas", "Playlists próprias", "Player com fila e controles"],
  },
  {
    id: "devices",
    label: "Device Manager",
    description: "Dispositivos Android via ADB: ver apps instalados, abrir um app e enxergar a tela.",
    icon: "smartphone",
    accent: ["#a3e635", "#22d3ee"],
    group: "Ferramentas",
    apiModule: "devices",
    status: "ready",
    etapa: "5",
    plannedFeatures: [],
    component: DeviceManager,
  },
  {
    id: "appmanager",
    label: "App Manager",
    description: "Aplicações, ambientes, runtimes e dispositivos — cadastro e detecção (Fase 1).",
    icon: "boxes",
    accent: ["#34d399", "#38bdf8"],
    group: "Ferramentas",
    apiModule: "applications",
    status: "ready",
    etapa: "3",
    plannedFeatures: [],
    component: AppManager,
  },
  {
    id: "dev",
    label: "Desenvolvimento",
    description: "Editor e ferramentas de programação no navegador (OpenVSCode opcional).",
    icon: "code",
    accent: ["#60a5fa", "#34d399"],
    group: "Ferramentas",
    apiModule: "dev",
    status: "planned",
    etapa: "3",
    plannedFeatures: ["Workspace do servidor editável no navegador", "Integração com OpenVSCode Server quando configurado", "Sem pesar no núcleo: serviço separado e opcional"],
  },
  {
    id: "downloads",
    label: "Downloads",
    description: "Fila de downloads do servidor com progresso.",
    icon: "download",
    accent: ["#22d3ee", "#38bdf8"],
    group: "Ferramentas",
    apiModule: "downloads",
    status: "planned",
    etapa: "3",
    plannedFeatures: ["Adicionar URL e acompanhar progresso", "Retomar/baixar para a pasta de mídia", "Histórico com erros detalhados"],
  },
  {
    id: "backups",
    label: "Backups",
    description: "Snapshots dos dados do ZKSERVER com restauração assistida.",
    icon: "archive",
    accent: ["#f59e0b", "#fb7185"],
    group: "Ferramentas",
    apiModule: "backups",
    status: "planned",
    etapa: "3",
    plannedFeatures: ["Backup completo (banco + arquivos + mídia)", "Restauração com confirmação", "Agendamento via Bots e Automações"],
  },
  {
    id: "automations",
    label: "Bots e Automações",
    description: "Tarefas agendadas executadas pelo próprio servidor.",
    icon: "bot",
    accent: ["#a3e635", "#34d399"],
    group: "Ferramentas",
    apiModule: "automations",
    status: "planned",
    etapa: "3",
    plannedFeatures: ["Agendar tarefas com intervalo", "Ações: ping, limpeza, backup", "Histórico de execuções"],
  },
  {
    id: "mcp",
    label: "MCP",
    description: "Administração do servidor por agentes de IA (Model Context Protocol): endereço, ferramentas e agentes conectados.",
    icon: "bot",
    accent: ["#a78bfa", "#22d3ee"],
    group: "Inteligência",
    apiModule: "mcp",
    status: "ready",
    etapa: "3",
    plannedFeatures: [],
    component: McpPanel,
  },
  {
    id: "jarvis",
    label: "JARVIS",
    description: "Assistente pessoal de IA com permissões controladas.",
    icon: "sparkles",
    accent: ["#a78bfa", "#fb7185"],
    group: "Inteligência",
    apiModule: "jarvis",
    status: "planned",
    etapa: "7",
    plannedFeatures: ["Consultar métricas e diagnosticar em linguagem natural", "Sugerir ações e pedir confirmação antes de executar", "Modo local por regras + LLM opcional configurado"],
  },
];

export function getManifest(id: string): AppManifest | undefined {
  return APP_MANIFESTS.find((m) => m.id === id);
}
