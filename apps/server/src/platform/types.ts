import type { MetricSource, ServiceInfo, SystemMetrics } from "@zkshared";

/**
 * Única camada dependente do sistema operacional.
 * - Linux: lê /proc, /sys/class/thermal, statfs (dados reais)
 * - Mock:  simula com source="mock" (a UI rotula como DEMONSTRAÇÃO)
 * Trocar de hardware = trocar a implementação, nunca a interface.
 */
export interface SystemProvider {
  readonly source: MetricSource;
  getMetrics(): SystemMetrics;
  listServices(): ServiceInfo[];
}
