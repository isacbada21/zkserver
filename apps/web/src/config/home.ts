import type { IconName } from "../components/icons";

/**
 * Layout da home híbrida — declarativo e persistido no servidor
 * (settings "home.layout.v1"). Reordenar/remover widget = mexer aqui
 * ou no painel "Personalizar" da própria home.
 */
export type WidgetId = "cpu" | "memory" | "temp" | "storage" | "network" | "services" | "battery" | "clock";

export interface WidgetDef {
  id: WidgetId;
  visible: boolean;
}

export const WIDGET_META: Record<WidgetId, { title: string; icon: IconName; description: string }> = {
  cpu: { title: "CPU", icon: "cpu", description: "Uso do processador e carga" },
  memory: { title: "Memória", icon: "memory", description: "RAM usada e livre" },
  temp: { title: "Temperatura", icon: "thermo", description: "Sensores térmicos do aparelho" },
  storage: { title: "Armazenamento", icon: "harddrive", description: "Disco usado e disponível" },
  network: { title: "Rede", icon: "wifi", description: "Download e upload agora" },
  services: { title: "Serviços", icon: "server", description: "O que está rodando no sistema" },
  battery: { title: "Bateria", icon: "battery", description: "Nível e estado de carga" },
  clock: { title: "Relógio", icon: "clock", description: "Hora e data do servidor" },
};

export const DEFAULT_HOME_LAYOUT: WidgetDef[] = [
  { id: "cpu", visible: true },
  { id: "memory", visible: true },
  { id: "temp", visible: true },
  { id: "storage", visible: true },
  { id: "network", visible: true },
  { id: "services", visible: true },
  { id: "battery", visible: true },
  { id: "clock", visible: true },
];

/** Normaliza qualquer valor salvo (inclusive de versões futuras) para um layout válido. */
export function normalizeLayout(raw: unknown): WidgetDef[] {
  if (!Array.isArray(raw)) return DEFAULT_HOME_LAYOUT;
  const seen = new Set<WidgetId>();
  const out: WidgetDef[] = [];
  for (const item of raw as { id?: unknown; visible?: unknown }[]) {
    const id = item?.id as WidgetId;
    if (id && id in WIDGET_META && !seen.has(id)) {
      seen.add(id);
      out.push({ id, visible: item.visible !== false });
    }
  }
  for (const def of DEFAULT_HOME_LAYOUT) {
    if (!seen.has(def.id)) out.push({ ...def, visible: false });
  }
  return out;
}
