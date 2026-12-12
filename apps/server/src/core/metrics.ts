import type { SystemMetrics } from "@zkshared";
import type { SystemProvider } from "../platform/types.js";

/** Coletor central: 1 leitura a cada 2s, ring buffer em memória (sem custo de disco). */
export class MetricsCollector {
  private history: SystemMetrics[] = [];
  private latest: SystemMetrics | null = null;

  constructor(
    private readonly provider: SystemProvider,
    private readonly maxSamples = 180,
  ) {}

  tick(): SystemMetrics {
    const m = this.provider.getMetrics();
    this.latest = m;
    this.history.push(m);
    if (this.history.length > this.maxSamples) this.history.splice(0, this.history.length - this.maxSamples);
    return m;
  }

  current(): SystemMetrics {
    return this.latest ?? this.tick();
  }

  samples(): SystemMetrics[] {
    return this.history;
  }
}
