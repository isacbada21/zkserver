import type {
  MetricSource,
  ServiceAction,
  ServiceControlResult,
  ServiceInfo,
  ServiceStartupType,
  SystemMetrics,
} from "@zkshared";

export class ServiceControlError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ServiceControlError";
  }
}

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
  /**
   * Ação administrativa controlada. Implementações DEVEM validar nome/ação,
   * recusar serviços críticos e nunca montar comando de shell livre.
   * Erros esperados: ServiceControlError (400 validação, 403 crítico/permissão, 404 inexistente).
   */
  controlService(name: string, action: ServiceAction, startupType?: ServiceStartupType): ServiceControlResult;
}
