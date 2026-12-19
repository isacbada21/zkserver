// Contratos compartilhados entre web e server (somente tipos — apagados no build).
// Qualquer DTO que cruze a API mora aqui primeiro.

export type MetricSource = "linux" | "windows" | "mock";

export interface TempReading {
  label: string;
  celsius: number;
}

export interface NetworkInterfaceStats {
  name: string;
  /** null = indisponível nesta leitura (ex.: primeira amostra de um delta). */
  rxBytesPerSec: number | null;
  txBytesPerSec: number | null;
}

export interface DiskInfo {
  mount: string;
  totalBytes: number | null;
  usedBytes: number | null;
  freeBytes: number | null;
  percent: number | null;
}

export interface HostInfo {
  hostname: string;
  /** Ex.: "Windows", "Linux". */
  os: string;
  /** Ex.: "Windows 11 Home", release do kernel/build. */
  osVersion: string;
  arch: string;
}

export interface BatteryInfo {
  percent: number;
  charging: boolean;
  status: string;
}

/**
 * Métricas padronizadas de qualquer SO.
 * Convenção (Ciclo 1): `null` = indisponível/não mensurável — NUNCA usar 0
 * para "não sei". Arrays vazios (ex.: temps) também significam indisponível.
 */
export interface SystemMetrics {
  timestamp: string;
  source: MetricSource;
  host: HostInfo;
  cpu: { percent: number | null; cores: number; loadAvg: (number | null)[] };
  memory: { totalBytes: number | null; usedBytes: number | null; freeBytes: number | null; percent: number | null };
  temps: TempReading[];
  /** Disco primário (compatibilidade) — a lista completa está em `disks`. */
  storage: DiskInfo & { mount: string };
  disks: DiskInfo[];
  network: { rxBytesPerSec: number | null; txBytesPerSec: number | null; interfaces: NetworkInterfaceStats[] };
  uptimeSec: number;
  battery: BatteryInfo | null;
  topProcesses?: { pid: number; name: string; cpuPercent: number; memPercent: number }[];
}

export interface ServiceInfo {
  /** Nome técnico do serviço (Windows: Name; Linux: unidade sem sufixo .service). */
  name: string;
  /** Nome de exibição/descrição. */
  description: string;
  state: "running" | "stopped" | "failed" | "unknown";
  startMode?: "automatic" | "manual" | "disabled" | "unknown";
  pid?: number | null;
  demo?: boolean;
}

export type ServiceAction = "start" | "stop" | "restart" | "set-startup";

export type ServiceStartupType = "automatic" | "manual" | "disabled";

export interface ServiceControlRequest {
  action: ServiceAction;
  /** Obrigatório quando action === "set-startup". */
  startupType?: ServiceStartupType;
}

export interface ServiceControlResult {
  name: string;
  action: ServiceAction;
  state: ServiceInfo["state"];
  startMode?: ServiceInfo["startMode"];
  message: string;
}

export type ProcessState = "running" | "sleeping" | "zombie" | "unknown";

export interface ProcessInfo {
  pid: number;
  name: string;
  /** % da capacidade TOTAL de CPU (todas as threads). null = sem amostra anterior p/ delta. */
  cpuPercent: number | null;
  memPercent: number | null;
  memBytes: number | null;
  state: ProcessState;
  demo?: boolean;
}

export interface KillProcessResult {
  pid: number;
  name: string;
  message: string;
}

export interface AuditEntry {
  id: number;
  actor: string;
  action: string;
  target: string;
  details: string | null;
  createdAt: string;
}

/* ---------- Application Manager (Fase 1: cadastro + persistência) ---------- */

export type ApplicationTechnology =
  | "node" | "python" | "java" | "binary" | "web" | "service" | "container" | "other";

export type RestartPolicy = "never" | "on-failure" | "always";

/** Registro de aplicação do usuário. Fase 1: apenas cadastro — execução chega na Fase 2. */
export interface ApplicationRecord {
  id: number;
  name: string;
  description: string;
  technology: ApplicationTechnology;
  version: string | null;
  /** Relativo à raiz gerenciada (ZK_APPS_DIR) — nunca absoluto, nunca com "..". */
  workingDir: string;
  executable: string | null;
  args: string[];
  dependencies: string[];
  autoStart: boolean;
  restartPolicy: RestartPolicy;
  config: Record<string, unknown>;
  /** Fase 1: "registered". Fase 2: estado derivado do supervisor em memória. */
  state: "registered" | "running" | "stopped" | "failed";
  runtime?: ApplicationRuntime;
  createdAt: string;
  updatedAt: string;
}

export interface ApplicationRuntime {
  state: "registered" | "running" | "stopped" | "failed";
  pid: number | null;
  startedAt: string | null;
  lastExitCode: number | null;
  lastExitSignal: string | null;
  lastExitAt: string | null;
}

export interface ApplicationActionResult {
  application: ApplicationRecord;
  pid: number | null;
  message: string;
}

export interface ApplicationLogLine {
  at: string;
  stream: "stdout" | "stderr" | "system";
  text: string;
}

export interface ApplicationInput {
  name?: string;
  description?: string;
  technology?: ApplicationTechnology;
  version?: string | null;
  workingDir?: string;
  executable?: string | null;
  args?: string[];
  dependencies?: string[];
  autoStart?: boolean;
  restartPolicy?: RestartPolicy;
  config?: Record<string, unknown>;
}

export type RuntimeId = "node" | "python" | "java" | "git" | "docker" | "adb" | "scrcpy" | "waydroid";

/* ---------- Device Manager (ADB p/ dispositivos Android externos) ---------- */

export interface AdbStatus {
  available: boolean;
  version: string | null;
  path: string | null;
  source: "env" | "bundled" | "path" | null;
}

export type AndroidDeviceState = "device" | "offline" | "unauthorized" | "authorizing" | "connecting" | "unknown";

export interface AndroidDevice {
  serial: string;
  state: AndroidDeviceState;
  model: string | null;
  product: string | null;
  device: string | null;
}

export interface AndroidDeviceInfo {
  serial: string;
  brand: string | null;
  model: string | null;
  device: string | null;
  androidVersion: string | null;
  sdk: string | null;
  abi: string | null;
}

export interface AndroidApp {
  package: string;
  /** Caminho no aparelho quando obtido com `pm list packages -f`; senão null. */
  path: string | null;
}

export interface LaunchAppResult {
  serial: string;
  package: string;
  launched: true;
}

/** Runtime/ferramenta detectado no host (somente leitura — instalar é Fase 3+). */
export interface RuntimeInfo {
  id: RuntimeId;
  label: string;
  available: boolean;
  version: string | null;
  path: string | null;
  checkedAt: string;
}

export type MediaKind = "movie" | "photo" | "music";

export interface MediaItem {
  id: number;
  kind: MediaKind;
  title: string;
  subtitle: string | null;
  genre: string | null;
  year: number | null;
  description: string | null;
  artist: string | null;
  album: string | null;
  durationSec: number | null;
  posterKey: string | null;
  isDemo: boolean;
  favorite: boolean;
  progressSec: number | null;
  sizeBytes: number | null;
}

export interface FileEntry {
  name: string;
  path: string;
  type: "file" | "directory";
  sizeBytes: number | null;
  modifiedAt: string;
}

export interface DownloadJob {
  id: number;
  url: string;
  filename: string;
  status: "queued" | "downloading" | "done" | "error";
  bytesReceived: number;
  bytesTotal: number | null;
  error: string | null;
  createdAt: string;
  finishedAt: string | null;
}

export interface BackupInfo {
  id: number;
  name: string;
  sizeBytes: number;
  createdAt: string;
  note: string | null;
}

export type AutomationAction = "ping" | "cleanup_downloads" | "backup";

export interface Automation {
  id: number;
  name: string;
  action: AutomationAction;
  config: { url?: string; maxAgeDays?: number };
  enabled: boolean;
  intervalMin: number;
  lastRunAt: string | null;
  lastResult: string | null;
  createdAt: string;
}

export interface AppModuleInfo {
  id: string;
  enabled: boolean;
  core: boolean;
}

export interface JarvisAction {
  id: string;
  label: string;
  /** endpoint REST executado pelo frontend ao clicar */
  endpoint: string;
  method: string;
  body?: Record<string, unknown>;
  requiresConfirm: boolean;
}

export interface JarvisReply {
  mode: "local" | "llm";
  source: MetricSource | null;
  text: string;
  actions: JarvisAction[];
}

export interface AuthMe {
  username: string;
  csrfToken: string;
}

/* ---------- Identidade do servidor (personalização inicial) ---------- */

/** Nomes escolhidos no primeiro acesso e reutilizados em toda a interface. */
export interface ServerIdentity {
  adminName: string;
  serverName: string;
}

/* ---------- MCP (administração por agentes de IA) ---------- */

export interface McpToolInfo {
  name: string;
  description: string;
}

export interface McpAgentInfo {
  name: string;
  version: string | null;
  ip: string;
  firstSeen: string;
  lastSeen: string;
  calls: number;
}

export interface McpStatus {
  enabled: boolean;
  endpoint: string;
  /** Endereço utilizável na rede local (quando detectável). */
  address: string | null;
  /** Endereço local sem token (agentes rodando na mesma máquina). */
  localAddress: string;
  tokenRequiredForRemote: boolean;
  tools: McpToolInfo[];
  agents: McpAgentInfo[];
  service: { state: "online" | "offline"; pid: number; startedAt: string; uptimeSec: number };
}

/* ---------- IA administradora (Etapa 7 — somente contrato nesta fase) ---------- */

/** Modo de operação da IA: modelo local, API comercial ou híbrido com escalonamento. */
export type AiMode = "local" | "commercial" | "hybrid";

export type AiProviderId = "local" | "nvidia" | "openai" | "custom";

/**
 * Descritor de provedor de IA visto pela API. A chave NUNCA trafega aqui —
 * `configured` diz apenas se ela existe no ambiente do servidor.
 */
export interface AiProviderInfo {
  id: AiProviderId;
  label: string;
  /** Endpoint OpenAI-compatible (local: Ollama/llama.cpp; comercial: URL do provedor). */
  baseUrl: string | null;
  model: string | null;
  configured: boolean;
  kind: "local" | "commercial";
}

export interface AiStatus {
  mode: AiMode;
  providers: AiProviderInfo[];
}

/* ---------- System Configuration Engine / Centro de Configurações ---------- */

export type SettingCategoryId =
  | "os" | "hardware" | "cpu-memory" | "storage" | "network" | "energy-thermal"
  | "security" | "services" | "applications-runtimes" | "containers" | "usb-android" | "ai" | "interface";

export type SettingControl = "readonly" | "toggle" | "select" | "number" | "text";

export type SettingState = "available" | "unsupported" | "insufficient-permission" | "requires-restart";

/** Um item configurável descoberto no host — título, valor atual, controle e suporte reais. */
export interface SettingDescriptor {
  key: string;
  category: SettingCategoryId;
  label: string;
  description: string;
  control: SettingControl;
  value: unknown;
  options?: { label: string; value: string }[];
  min?: number;
  max?: number;
  unit?: string;
  supported: boolean;
  state: SettingState;
  /** 1 leitura · 2 operação · 3 administração · 4 crítica (ver docs/AI-ADMIN.md). */
  requiresLevel: 1 | 2 | 3 | 4;
  editable: boolean;
  restartRequired?: boolean;
  message?: string;
}

export interface SettingCategoryInfo {
  id: SettingCategoryId;
  label: string;
  settings: SettingDescriptor[];
}

export interface CapabilitiesResponse {
  generatedAt: string;
  platform: MetricSource;
  categories: SettingCategoryInfo[];
}

export interface SettingHistoryEntry {
  id: number;
  key: string;
  oldValue: unknown;
  newValue: unknown;
  actor: string;
  createdAt: string;
}

export interface ApplySettingResult {
  key: string;
  value: unknown;
  applied: boolean;
  restartRequired: boolean;
  message: string;
}
