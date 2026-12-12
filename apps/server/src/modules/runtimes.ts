import type { FastifyInstance } from "fastify";
import { detectRuntimes } from "../platform/runtimes.js";

/** Runtime Manager (leitura): o que está instalado no host, via probes allowlistados. */
export async function runtimesRoutes(app: FastifyInstance): Promise<void> {
  app.get<{ Querystring: { refresh?: string } }>("/api/runtimes", async (req) => {
    const force = req.query.refresh === "1" || req.query.refresh === "true";
    return { runtimes: detectRuntimes(force) };
  });
}
