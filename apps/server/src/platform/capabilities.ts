import type {
  CapabilitiesResponse,
  MetricSource,
  RuntimeInfo,
  ServiceInfo,
  SettingCategoryId,
  SettingCategoryInfo,
  SettingDescriptor,
  SystemMetrics,
} from "@zkshared";

/**
 * System Configuration Engine — descoberta de capacidades (somente leitura + descritores).
 * Monta, a partir das fontes reais (provider de métricas/serviços + detector de runtimes),
 * o que ESTE host suporta: cada config com valor atual, controle, suporte e nível de permissão.
 * Puro/testável: quem monta o contexto é a rota (modules/system-settings.ts).
 */

export interface AiEnvFacts {
  mode: string;
  localConfigured: boolean;
  commercialConfigured: boolean;
  allowExternal: boolean;
}

export interface CapabilitiesContext {
  metrics: SystemMetrics;
  services: ServiceInfo[];
  runtimes: RuntimeInfo[];
  intervalSec: number;
  bindHost: string;
  port: number;
  platformMode: string;
  dataDir: string;
  accent: string;
  ai: AiEnvFacts;
}

type DescriptorInit = Omit<SettingDescriptor, "supported" | "state" | "requiresLevel" | "editable"> &
  Partial<Pick<SettingDescriptor, "supported" | "state" | "requiresLevel" | "editable" | "options" | "min" | "max" | "unit" | "restartRequired" | "message">>;

function d(init: DescriptorInit): SettingDescriptor {
  return {
    supported: true,
    state: "available",
    requiresLevel: 1,
    editable: false,
    ...init,
  };
}

const CATEGORY_LABELS: Record<SettingCategoryId, string> = {
  os: "Sistema operacional",
  hardware: "Hardware",
  "cpu-memory": "CPU e memória",
  storage: "Armazenamento",
  network: "Rede e conectividade",
  "energy-thermal": "Energia e gerenciamento térmico",
  security: "Segurança e permissões",
  services: "Serviços e inicialização",
  "applications-runtimes": "Aplicações e runtimes",
  containers: "Containers",
  "usb-android": "USB e dispositivos Android",
  ai: "Configurações de IA",
  interface: "Interface",
};

export function buildCapabilities(ctx: CapabilitiesContext): CapabilitiesResponse {
  const m = ctx.metrics;
  const byId = (id: string) => ctx.runtimes.find((r) => r.id === id);
  const docker = byId("docker");
  const adb = byId("adb");
  const scrcpy = byId("scrcpy");

  const categories: SettingCategoryInfo[] = [
    {
      id: "os",
      label: CATEGORY_LABELS.os,
      settings: [
        d({ key: "os.hostname", category: "os", label: "Nome do computador", description: "Identificação do host na rede", control: "readonly", value: m.host.hostname }),
        d({ key: "os.name", category: "os", label: "Sistema operacional", description: "SO detectado pelo provider", control: "readonly", value: m.host.os }),
        d({ key: "os.version", category: "os", label: "Versão do SO", description: "Versão/build reportada pelo sistema", control: "readonly", value: m.host.osVersion }),
        d({ key: "os.arch", category: "os", label: "Arquitetura", description: "Arquitetura do processo/kernel", control: "readonly", value: m.host.arch }),
        d({ key: "os.uptimeSec", category: "os", label: "Tempo de atividade", description: "Segundos desde a inicialização do sistema", control: "readonly", value: m.uptimeSec, unit: "s" }),
      ],
    },
    {
      id: "hardware",
      label: CATEGORY_LABELS.hardware,
      settings: [
        d({ key: "hardware.cpu.cores", category: "hardware", label: "Núcleos de CPU", description: "Threads lógicas visíveis ao sistema", control: "readonly", value: m.cpu.cores }),
        d({
          key: "hardware.memory.totalBytes", category: "hardware", label: "Memória RAM total", description: "Capacidade física detectada",
          control: "readonly", value: m.memory.totalBytes,
          supported: m.memory.totalBytes !== null,
          state: m.memory.totalBytes !== null ? "available" : "unsupported",
          message: m.memory.totalBytes === null ? "Provider não conseguiu ler a memória total" : undefined,
        }),
      ],
    },
    {
      id: "cpu-memory",
      label: CATEGORY_LABELS["cpu-memory"],
      settings: [
        d({ key: "cpu.percent", category: "cpu-memory", label: "Uso de CPU agora", description: "Percentual agregado (null = primeira amostra)", control: "readonly", value: m.cpu.percent, unit: "%" }),
        d({ key: "memory.percent", category: "cpu-memory", label: "Uso de memória agora", description: "Percentual da RAM em uso", control: "readonly", value: m.memory.percent, unit: "%" }),
        d({
          key: "metrics.intervalSec", category: "cpu-memory", label: "Intervalo de coleta de métricas",
          description: "Frequência com que o coletor lê CPU/RAM/rede (aplica na hora, sem reiniciar)",
          control: "number", value: ctx.intervalSec, min: 1, max: 30, unit: "s",
          editable: true, requiresLevel: 2,
        }),
      ],
    },
    {
      id: "storage",
      label: CATEGORY_LABELS.storage,
      settings: [
        d({
          key: "storage.disks", category: "storage", label: "Discos e montagens", description: "Total/usado/livre por unidade detectada",
          control: "readonly", value: m.disks,
          supported: m.disks.length > 0, state: m.disks.length > 0 ? "available" : "unsupported",
          message: m.disks.length === 0 ? "Nenhum disco legível pelo provider" : undefined,
        }),
        d({ key: "storage.dataDir", category: "storage", label: "Diretório de dados do ZKSERVER", description: "Onde ficam banco e arquivos (ZK_DATA_DIR)", control: "readonly", value: ctx.dataDir }),
      ],
    },
    {
      id: "network",
      label: CATEGORY_LABELS.network,
      settings: [
        d({ key: "network.bindHost", category: "network", label: "Endereço de escuta", description: "ZK_HOST — alteração exige ciclo de permissões + restart do serviço", control: "readonly", value: ctx.bindHost, restartRequired: true }),
        d({ key: "network.port", category: "network", label: "Porta do servidor", description: "Porta HTTP do ZKSERVER", control: "readonly", value: ctx.port, restartRequired: true }),
        d({ key: "network.rxBytesPerSec", category: "network", label: "Download agora", description: "Taxa de recebimento (null na primeira amostra)", control: "readonly", value: m.network.rxBytesPerSec, unit: "B/s" }),
        d({ key: "network.txBytesPerSec", category: "network", label: "Upload agora", description: "Taxa de envio (null na primeira amostra)", control: "readonly", value: m.network.txBytesPerSec, unit: "B/s" }),
      ],
    },
    {
      id: "energy-thermal",
      label: CATEGORY_LABELS["energy-thermal"],
      settings: [
        d({
          key: "energy.battery", category: "energy-thermal", label: "Bateria", description: "Percentual e estado de carga, quando o host tem bateria legível",
          control: "readonly", value: m.battery,
          supported: m.battery !== null, state: m.battery !== null ? "available" : "unsupported",
          message: m.battery === null ? "Nenhuma bateria detectada neste host (desktop/sem sensor)" : undefined,
        }),
        d({
          key: "thermal.zones", category: "energy-thermal", label: "Zonas térmicas", description: "Sensores expostos pelo kernel/TPM do SO",
          control: "readonly", value: m.temps,
          supported: m.temps.length > 0, state: m.temps.length > 0 ? "available" : "unsupported",
          message: m.temps.length === 0
            ? m.source === "windows"
              ? "O Windows genérico não expõe sensores térmicos por API padrão"
              : "Nenhuma zona térmica exposta por este provider"
            : undefined,
        }),
      ],
    },
    {
      id: "security",
      label: CATEGORY_LABELS.security,
      settings: [
        d({ key: "security.authEnabled", category: "security", label: "Autenticação de usuários", description: "Login próprio do ZKSERVER (chega na etapa de segurança)", control: "readonly", value: false, message: "Ainda não implementado — rode apenas em localhost/LAN confiável" }),
        d({ key: "security.bindAddress", category: "security", label: "Endereço exposto", description: "Interface onde o servidor escuta", control: "readonly", value: `${ctx.bindHost}:${ctx.port}` }),
        d({ key: "security.platformMode", category: "security", label: "Modo de plataforma", description: "ZK_PLATFORM em vigor (auto/windows/linux/mock)", control: "readonly", value: ctx.platformMode }),
      ],
    },
    {
      id: "services",
      label: CATEGORY_LABELS.services,
      settings: [
        d({
          key: "services.count", category: "services", label: "Serviços do sistema", description: "Total de serviços enumerados pelo provider (detalhes na tela Serviços)",
          control: "readonly", value: ctx.services.length,
          supported: ctx.services.length > 0 || m.source !== "mock",
          state: ctx.services.length > 0 ? "available" : "unsupported",
          message: ctx.services.length === 0 ? "Provider não enumerou serviços" : undefined,
        }),
      ],
    },
    {
      id: "applications-runtimes",
      label: CATEGORY_LABELS["applications-runtimes"],
      settings: [
        d({ key: "applications.runtimes", category: "applications-runtimes", label: "Runtimes detectados", description: "Node/Python/Java/Git/Docker/adb/scrcpy/Waydroid presentes no host (detalhes no App Manager)", control: "readonly", value: ctx.runtimes }),
      ],
    },
    {
      id: "containers",
      label: CATEGORY_LABELS.containers,
      settings: [
        d({
          key: "containers.docker", category: "containers", label: "Docker disponível", description: "Daemon/CLI de containers presente no host",
          control: "readonly", value: docker?.available ?? false,
          supported: docker?.available ?? false,
          state: docker?.available ? "available" : "unsupported",
          message: docker?.available ? docker.version ?? undefined : "Docker não detectado neste host (Fase 4 avalia integração)",
        }),
      ],
    },
    {
      id: "usb-android",
      label: CATEGORY_LABELS["usb-android"],
      settings: [
        d({
          key: "usb.adb", category: "usb-android", label: "ADB disponível", description: "Android Debug Bridge para dispositivos externos (Fase 5)",
          control: "readonly", value: adb?.available ?? false,
          supported: adb?.available ?? false, state: adb?.available ? "available" : "unsupported",
          message: adb?.available ? adb.version ?? undefined : "adb não detectado no PATH deste host",
        }),
        d({
          key: "usb.scrcpy", category: "usb-android", label: "scrcpy disponível", description: "Espelhamento/controle de tela de dispositivos Android (Fase 5)",
          control: "readonly", value: scrcpy?.available ?? false,
          supported: scrcpy?.available ?? false, state: scrcpy?.available ? "available" : "unsupported",
          message: scrcpy?.available ? scrcpy.version ?? undefined : "scrcpy não detectado no PATH deste host",
        }),
      ],
    },
    {
      id: "ai",
      label: CATEGORY_LABELS.ai,
      settings: [
        d({ key: "ai.mode", category: "ai", label: "Modo da IA administradora", description: "local | hybrid | commercial (Etapa 7 — desenho em docs/AI-ADMIN.md)", control: "readonly", value: ctx.ai.mode }),
        d({ key: "ai.localConfigured", category: "ai", label: "Modelo local configurado", description: "Endpoint local (Ollama/llama.cpp) definido no ambiente", control: "readonly", value: ctx.ai.localConfigured }),
        d({ key: "ai.commercialConfigured", category: "ai", label: "API comercial configurada", description: "Chave NVIDIA/OpenAI presente no ambiente (o valor nunca sai do servidor)", control: "readonly", value: ctx.ai.commercialConfigured }),
        d({ key: "ai.allowExternal", category: "ai", label: "Egresso para APIs permitido", description: "ZK_AI_ALLOW_EXTERNAL — padrão desligado", control: "readonly", value: ctx.ai.allowExternal }),
      ],
    },
    {
      id: "interface",
      label: CATEGORY_LABELS.interface,
      settings: [
        d({
          key: "ui.accent", category: "interface", label: "Tema (accent)", description: "Cor de destaque da interface — aplicada na hora",
          control: "select", value: ctx.accent, editable: true, requiresLevel: 2,
          options: [
            { label: "Violeta", value: "violet" },
            { label: "Ciano", value: "cyan" },
            { label: "Esmeralda", value: "emerald" },
            { label: "Âmbar", value: "amber" },
            { label: "Rosa", value: "rose" },
          ],
        }),
      ],
    },
  ];

  return { generatedAt: new Date().toISOString(), platform: m.source as MetricSource, categories };
}

/* ---------- validação/aplicação (parte mutável do motor) ---------- */

export const ACCENT_VALUES = ["violet", "cyan", "emerald", "amber", "rose"] as const;

interface EditableDef {
  kind: "number" | "select";
  min?: number;
  max?: number;
  options?: readonly string[];
}

export const EDITABLE_SETTINGS: Record<string, EditableDef> = {
  "metrics.intervalSec": { kind: "number", min: 1, max: 30 },
  "ui.accent": { kind: "select", options: ACCENT_VALUES },
};

type Validation = { ok: true; value: unknown } | { ok: false; status: number; message: string };

/** Valida um valor contra o registro de chaves conhecidas/editáveis. Pura/testável. */
export function validateSettingValue(key: string, raw: unknown, knownKeys: ReadonlySet<string>): Validation {
  if (!knownKeys.has(key)) return { ok: false, status: 404, message: `configuração desconhecida: "${key}"` };
  const def = EDITABLE_SETTINGS[key];
  if (!def) return { ok: false, status: 409, message: `"${key}" é somente leitura neste host` };
  if (def.kind === "number") {
    if (typeof raw !== "number" || !Number.isFinite(raw) || !Number.isInteger(raw)) {
      return { ok: false, status: 400, message: `"${key}" deve ser um número inteiro` };
    }
    if (def.min !== undefined && raw < def.min) return { ok: false, status: 400, message: `"${key}" mínimo é ${def.min}` };
    if (def.max !== undefined && raw > def.max) return { ok: false, status: 400, message: `"${key}" máximo é ${def.max}` };
    return { ok: true, value: raw };
  }
  // select
  if (typeof raw !== "string" || !def.options?.includes(raw)) {
    return { ok: false, status: 400, message: `"${key}" deve ser um de: ${(def.options ?? []).join(", ")}` };
  }
  return { ok: true, value: raw };
}

export function collectSettingKeys(caps: CapabilitiesResponse): Set<string> {
  const keys = new Set<string>();
  for (const c of caps.categories) for (const s of c.settings) keys.add(s.key);
  return keys;
}
