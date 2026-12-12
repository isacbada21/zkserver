import type { SystemMetrics } from "@zkshared";
import type { SystemProvider } from "../platform/types.js";

/**
 * Coletor central: 1 leitura por intervalo (padrão 2s), ring buffer em memória (sem custo de disco).
 * O intervalo é configurável em runtime pelo System Configuration Engine
 * (`metrics.intervalSec`, 1–30s) — primeiro ajuste real aplicado pelo motor.
 */
export class MetricsCollector {
  private history: SystemMetrics[] = [];
  private latest: SystemMetrics | null = null;
  private timer: NodeJS.Timeout | null = null;
  private intervalMs: number;

  constructor(
    private readonly provider: SystemProvider,
    initialIntervalSec = 2,
    private readonly maxSamples = 180,
  ) {
    this.intervalMs = clampIntervalSec(initialIntervalSec) * 1000;
  }

  start(): void {
    if (this.timer) return;
    this.tick();
    this.timer = setInterval(() => this.tick(), this.intervalMs);
    this.timer.unref?.();
  }

  intervalSec(): number {
    return this.intervalMs / 1000;
  }

  setIntervalSec(sec: number): void {
    const clamped = clampIntervalSec(sec);
    this.intervalMs = clamped * 1000;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = setInterval(() => this.tick(), this.intervalMs);
      this.timer.unref?.();
    }
  }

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

export function clampIntervalSec(sec: number): number {
  if (!Number.isFinite(sec)) return 2;
  return Math.min(30, Math.max(1, Math.round(sec)));
}
