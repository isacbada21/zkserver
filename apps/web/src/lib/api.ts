import type {
  AppModuleInfo,
  ApplicationInput,
  ApplicationActionResult,
  ApplicationLogLine,
  ApplicationRecord,
  ApplicationTechnology,
  ApplySettingResult,
  CapabilitiesResponse,
  AdbStatus,
  AndroidApp,
  AndroidDevice,
  AndroidDeviceInfo,
  LaunchAppResult,
  KillProcessResult,
  MetricSource,
  ProcessInfo,
  RuntimeInfo,
  ServiceAction,
  ServiceControlResult,
  ServiceInfo,
  ServiceStartupType,
  SettingHistoryEntry,
  ServerIdentity,
  McpStatus,
  SystemMetrics,
} from "@zkshared";

export const APPLICATION_TECHNOLOGY_LABELS: Record<ApplicationTechnology, string> = {
  node: "Node.js",
  python: "Python",
  java: "Java",
  binary: "Binário",
  web: "Web",
  service: "Serviço",
  container: "Container",
  other: "Outro",
};

/** Cliente da API REST. Em dev, o Vite faz proxy de /api para :3001. */

export interface MetricsResponse {
  source: MetricSource;
  current: SystemMetrics;
}

export interface ServicesResponse {
  source: MetricSource;
  services: ServiceInfo[];
}

export interface AppsResponse {
  apps: AppModuleInfo[];
}

export interface SettingsResponse {
  settings: Record<string, unknown>;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    headers: { Accept: "application/json", ...(init?.body ? { "Content-Type": "application/json" } : {}) },
    ...init,
  });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const j = (await res.json()) as { error?: string };
      if (j.error) msg = j.error;
    } catch {
      /* corpo não-JSON */
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export const api = {
  health: () => request<{ status: string; platform: MetricSource }>("/api/health"),
  metrics: () => request<MetricsResponse>("/api/system/metrics"),
  services: () => request<ServicesResponse>("/api/system/services"),
  controlService: (name: string, body: { action: ServiceAction; startupType?: ServiceStartupType }) =>
    request<ServiceControlResult>(`/api/system/services/${encodeURIComponent(name)}/actions`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  apps: () => request<AppsResponse>("/api/apps"),
  identity: () => request<{ configured: boolean; identity: ServerIdentity | null }>("/api/identity"),
  saveIdentity: (identity: ServerIdentity) =>
    request<{ configured: boolean; identity: ServerIdentity }>("/api/identity", {
      method: "PUT",
      body: JSON.stringify(identity),
    }),
  mcpStatus: () => request<McpStatus>("/api/mcp/status"),
  settings: () => request<SettingsResponse>("/api/settings"),
  saveSetting: (key: string, value: unknown) =>
    request<SettingsResponse>(`/api/settings/${encodeURIComponent(key)}`, {
      method: "PUT",
      body: JSON.stringify({ value }),
    }),
  applications: () => request<{ applications: ApplicationRecord[] }>("/api/applications"),
  createApplication: (input: ApplicationInput) =>
    request<{ application: ApplicationRecord }>("/api/applications", { method: "POST", body: JSON.stringify(input) }),
  updateApplication: (id: number, input: ApplicationInput) =>
    request<{ application: ApplicationRecord }>(`/api/applications/${id}`, { method: "PATCH", body: JSON.stringify(input) }),
  deleteApplication: (id: number) =>
    request<{ deleted: boolean; id: number; name: string }>(`/api/applications/${id}`, {
      method: "DELETE",
      body: JSON.stringify({ confirm: true }),
    }),
  startApplication: (id: number) =>
    request<ApplicationActionResult>(`/api/applications/${id}/start`, { method: "POST" }),
  stopApplication: (id: number) =>
    request<ApplicationActionResult>(`/api/applications/${id}/stop`, { method: "POST" }),
  restartApplication: (id: number) =>
    request<ApplicationActionResult>(`/api/applications/${id}/restart`, { method: "POST" }),
  applicationLogs: (id: number, lines = 200) =>
    request<{ logs: ApplicationLogLine[] }>(`/api/applications/${id}/logs?lines=${lines}`),
  runtimes: (refresh = false) =>
    request<{ runtimes: RuntimeInfo[] }>(refresh ? "/api/runtimes?refresh=1" : "/api/runtimes"),
  capabilities: () => request<CapabilitiesResponse>("/api/system/capabilities"),
  applySetting: (key: string, value: unknown) =>
    request<ApplySettingResult>(`/api/system/settings/${encodeURIComponent(key)}`, {
      method: "PUT",
      body: JSON.stringify({ value }),
    }),
  settingsHistory: (limit = 30) =>
    request<{ history: SettingHistoryEntry[] }>(`/api/system/settings/history?limit=${limit}`),
  devices: () => request<{ devices: AndroidDevice[]; adb: AdbStatus }>("/api/devices"),
  deviceInfo: (serial: string) => request<AndroidDeviceInfo>(`/api/devices/${encodeURIComponent(serial)}/info`),
  androidApps: (serial: string) =>
    request<{ serial: string; apps: AndroidApp[] }>(`/api/devices/${encodeURIComponent(serial)}/apps`),
  launchAndroidApp: (serial: string, pkg: string) =>
    request<LaunchAppResult>(`/api/devices/${encodeURIComponent(serial)}/launch`, {
      method: "POST",
      body: JSON.stringify({ package: pkg }),
    }),
  deviceScreenshotUrl: (serial: string, bust: number) =>
    `/api/devices/${encodeURIComponent(serial)}/screenshot?t=${bust}`,
  processes: (limit = 300) =>
    request<{ source: MetricSource; processes: ProcessInfo[] }>(`/api/system/processes?limit=${limit}`),
  killProcess: (pid: number) =>
    request<KillProcessResult>(`/api/system/processes/${pid}/kill`, {
      method: "POST",
      body: JSON.stringify({ confirm: true }),
    }),
};
