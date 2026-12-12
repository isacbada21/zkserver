import type { FastifyInstance } from "fastify";
import type { MetricsCollector } from "../core/metrics.js";
import type { SystemProvider } from "../platform/types.js";

export interface CoreContext {
  provider: SystemProvider;
  collector: MetricsCollector;
}

/** Módulo de sistema: saúde, métricas atuais/histórico e serviços (Etapa 2). */
export async function systemRoutes(app: FastifyInstance, ctx: CoreContext): Promise<void> {
  app.get("/api/health", async () => ({
    status: "ok",
    name: "ZKSERVER",
    version: "0.1.0",
    stage: 2,
    platform: ctx.provider.source,
    uptimeSec: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  }));

  app.get("/api/system/metrics", async () => ({
    source: ctx.provider.source,
    current: ctx.collector.current(),
  }));

  app.get("/api/system/metrics/history", async () => ({
    source: ctx.provider.source,
    samples: ctx.collector.samples(),
  }));

  app.get("/api/system/services", async () => ({
    source: ctx.provider.source,
    services: ctx.provider.listServices(),
  }));
}
