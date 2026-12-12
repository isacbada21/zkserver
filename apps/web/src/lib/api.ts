import type {
  AppModuleInfo,
  MetricSource,
  ServiceAction,
  ServiceControlResult,
  ServiceInfo,
  ServiceStartupType,
  SystemMetrics,
} from "@zkshared";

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
  settings: () => request<SettingsResponse>("/api/settings"),
  saveSetting: (key: string, value: unknown) =>
    request<SettingsResponse>(`/api/settings/${encodeURIComponent(key)}`, {
      method: "PUT",
      body: JSON.stringify({ value }),
    }),
};
