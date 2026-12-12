import type { FastifyInstance } from "fastify";
import { appendAudit } from "../db.js";
import {
  DeviceError,
  captureScreenshot,
  getAdbStatus,
  getDeviceInfo,
  isValidPackageName,
  launchApp,
  listAndroidApps,
  listDevices,
} from "../platform/adb.js";

/**
 * Device Manager — dispositivos Android EXTERNOS via ADB (doc. §7):
 * listar aparelhos, ver apps instalados, abrir um app e ver a tela (screenshot).
 * Separado do Android Manager (ambientes tipo Waydroid — Fase 5).
 */
export async function devicesRoutes(app: FastifyInstance): Promise<void> {
  function fail(reply: { code: (n: number) => { send: (b: unknown) => unknown } }, err: unknown) {
    if (err instanceof DeviceError) return reply.code(err.status).send({ error: err.message });
    app.log.error(err);
    return reply.code(500).send({ error: err instanceof Error ? err.message : "erro inesperado" });
  }

  app.get("/api/devices/adb/status", async () => getAdbStatus());

  app.get("/api/devices", async () => {
    const adb = getAdbStatus();
    if (!adb.available) return { devices: [], adb };
    try {
      return { devices: listDevices(), adb };
    } catch (err) {
      if (err instanceof DeviceError && err.status === 503) return { devices: [], adb };
      throw err;
    }
  });

  app.get<{ Params: { serial: string } }>("/api/devices/:serial/info", async (req, reply) => {
    try {
      return getDeviceInfo(decodeURIComponent(req.params.serial));
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.get<{ Params: { serial: string } }>("/api/devices/:serial/apps", async (req, reply) => {
    try {
      const serial = decodeURIComponent(req.params.serial);
      return { serial, apps: listAndroidApps(serial) };
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.post<{ Params: { serial: string }; Body: { package?: unknown } }>(
    "/api/devices/:serial/launch",
    async (req, reply) => {
      const serial = decodeURIComponent(req.params.serial);
      const pkg = req.body?.package;
      appendAudit("local", "device.launch.attempt", serial, `package=${String(pkg)}`);
      if (typeof pkg !== "string" || !isValidPackageName(pkg)) {
        return reply.code(400).send({ error: "package inválido (esperado algo como com.exemplo.app)" });
      }
      try {
        const result = launchApp(serial, pkg);
        appendAudit("local", "device.launch", serial, `package=${pkg}`);
        return result;
      } catch (err) {
        return fail(reply, err);
      }
    },
  );

  app.get<{ Params: { serial: string } }>("/api/devices/:serial/screenshot", async (req, reply) => {
    try {
      const serial = decodeURIComponent(req.params.serial);
      const png = captureScreenshot(serial);
      return reply.header("Content-Type", "image/png").header("Cache-Control", "no-store").send(png);
    } catch (err) {
      return fail(reply, err);
    }
  });
}
