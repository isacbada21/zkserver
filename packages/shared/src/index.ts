// Contratos compartilhados entre web e server (somente tipos — apagados no build).
// Qualquer DTO que cruze a API mora aqui primeiro.

export type MetricSource = "linux" | "mock";

export interface TempReading {
  label: string;
  celsius: number;
}

export interface NetworkInterfaceStats {
  name: string;
  rxBytesPerSec: number;
  txBytesPerSec: number;
}

export interface SystemMetrics {
  timestamp: string;
  source: MetricSource;
  cpu: { percent: number; cores: number; loadAvg: [number, number, number] };
  memory: { totalBytes: number; usedBytes: number; freeBytes: number; percent: number };
  temps: TempReading[];
  storage: { totalBytes: number; usedBytes: number; freeBytes: number; percent: number; mount: string };
  network: { rxBytesPerSec: number; txBytesPerSec: number; interfaces: NetworkInterfaceStats[] };
  uptimeSec: number;
  battery?: { percent: number; charging: boolean; status: string };
  topProcesses?: { pid: number; name: string; cpuPercent: number; memPercent: number }[];
}

export interface ServiceInfo {
  name: string;
  description: string;
  state: "running" | "stopped" | "unknown";
  demo?: boolean;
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
