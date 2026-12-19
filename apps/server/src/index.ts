import fs from "node:fs";
import Fastify from "fastify";
import cors from "@fastify/cors";
import fastifyStatic from "@fastify/static";
import { config, serveStaticEnabled } from "./config.js";
import { getProvider } from "./platform/index.js";
import { MetricsCollector } from "./core/metrics.js";
import { systemRoutes } from "./modules/system.js";
import { appsRoutes } from "./modules/apps.js";
import { settingsRoutes } from "./modules/settings.js";
import { servicesRoutes } from "./modules/services.js";
import { applicationsRoutes } from "./modules/applications.js";
import { runtimesRoutes } from "./modules/runtimes.js";
import { systemSettingsRoutes } from "./modules/system-settings.js";
import { devicesRoutes } from "./modules/devices.js";
import { processesRoutes } from "./modules/processes.js";
import { mcpRoutes } from "./modules/mcp.js";
import { getSetting } from "./db.js";

async function main(): Promise<void> {
  const provider = getProvider();
  const savedInterval = getSetting<number>("metrics.intervalSec");
  const collector = new MetricsCollector(provider, typeof savedInterval === "number" ? savedInterval : 2);
  collector.start();

  const app = Fastify({ logger: true });

  // CORS só para o dev (Vite :3000 -> API :3001). Em produção é mesma origem.
  await app.register(cors, { origin: [/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/] });

  await app.register(systemRoutes, { provider, collector });
  await app.register(appsRoutes);
  await app.register(settingsRoutes);
  await app.register(servicesRoutes, { provider });
  await app.register(applicationsRoutes);
  await app.register(runtimesRoutes);
  await app.register(systemSettingsRoutes, { provider, collector });
  await app.register(devicesRoutes);
  await app.register(processesRoutes, { provider });
  await app.register(mcpRoutes);

  const staticEnabled = serveStaticEnabled() && fs.existsSync(`${config.webDistDir}/index.html`);
  if (staticEnabled) {
    await app.register(fastifyStatic, { root: config.webDistDir, prefix: "/", wildcard: false });
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith("/api/")) return reply.code(404).send({ error: "rota não encontrada" });
      return reply.sendFile("index.html");
    });
  }

  const port = config.port();
  await app.listen({ host: config.host, port });
  app.log.info(`ZKSERVER pronto em http://${config.host}:${port} (provider=${provider.source}, static=${staticEnabled})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
