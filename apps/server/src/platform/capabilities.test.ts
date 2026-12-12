import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SystemMetrics } from "@zkshared";
import {
  buildCapabilities,
  collectSettingKeys,
  validateSettingValue,
  type CapabilitiesContext,
} from "./capabilities.js";

const METRICS: SystemMetrics = {
  timestamp: "2026-12-12T00:00:00.000Z",
  source: "windows",
  host: { hostname: "TEST-PC", os: "Windows", osVersion: "Windows 11", arch: "x64" },
  cpu: { percent: 12.5, cores: 12, loadAvg: [null, null, null] },
  memory: { totalBytes: 34_000_000_000, usedBytes: 17_000_000_000, freeBytes: 17_000_000_000, percent: 50 },
  temps: [],
  storage: { mount: "C:\\", totalBytes: 100, usedBytes: 50, freeBytes: 50, percent: 50 },
  disks: [{ mount: "C:\\", totalBytes: 100, usedBytes: 50, freeBytes: 50, percent: 50 }],
  network: { rxBytesPerSec: 1000, txBytesPerSec: 500, interfaces: [] },
  uptimeSec: 3600,
  battery: null,
};

function ctx(): CapabilitiesContext {
  return {
    metrics: METRICS,
    services: [{ name: "Spooler", description: "Spooler", state: "running", startMode: "automatic", pid: 42 }],
    runtimes: [
      { id: "node", label: "Node.js", available: true, version: "v26.0.0", path: "C:\\node.exe", checkedAt: "2026-12-12T00:00:00.000Z" },
      { id: "docker", label: "Docker", available: false, version: null, path: null, checkedAt: "2026-12-12T00:00:00.000Z" },
    ],
    intervalSec: 2,
    bindHost: "127.0.0.1",
    port: 3000,
    platformMode: "auto",
    dataDir: "D:\\data",
    accent: "violet",
    ai: { mode: "local", localConfigured: false, commercialConfigured: false, allowExternal: false },
  };
}

describe("buildCapabilities", () => {
  it("monta as categorias do documento com chaves únicas", () => {
    const caps = buildCapabilities(ctx());
    const ids = caps.categories.map((c) => c.id);
    for (const expected of ["os", "hardware", "cpu-memory", "storage", "network", "energy-thermal", "security", "services", "applications-runtimes", "containers", "usb-android", "ai"]) {
      assert.ok(ids.includes(expected as never), `categoria faltando: ${expected}`);
    }
    const keys = caps.categories.flatMap((c) => c.settings.map((s) => s.key));
    assert.equal(new Set(keys).size, keys.length);
  });

  it("expõe intervalo editável e marca indisponíveis corretamente", () => {
    const caps = buildCapabilities(ctx());
    const all = caps.categories.flatMap((c) => c.settings);
    const interval = all.find((s) => s.key === "metrics.intervalSec");
    assert.equal(interval?.editable, true);
    assert.equal(interval?.value, 2);
    assert.equal(interval?.min, 1);
    assert.equal(interval?.max, 30);
    const battery = all.find((s) => s.key === "energy.battery");
    assert.equal(battery?.supported, false);
    assert.equal(battery?.state, "unsupported");
    const thermal = all.find((s) => s.key === "thermal.zones");
    assert.equal(thermal?.state, "unsupported");
    const docker = all.find((s) => s.key === "containers.docker");
    assert.equal(docker?.value, false);
    assert.equal(docker?.state, "unsupported");
  });
});

describe("validateSettingValue", () => {
  const keys = collectSettingKeys(buildCapabilities(ctx()));

  it("aceita intervalo válido e accent válido", () => {
    assert.deepEqual(validateSettingValue("metrics.intervalSec", 5, keys), { ok: true, value: 5 });
    assert.deepEqual(validateSettingValue("ui.accent", "cyan", keys), { ok: true, value: "cyan" });
  });

  it("rejeita fora da faixa, não-número e opção inválida (400)", () => {
    for (const bad of [0, 31, 2.5, "5", null]) {
      const r = validateSettingValue("metrics.intervalSec", bad, keys);
      assert.equal(r.ok, false);
      if (!r.ok) assert.equal(r.status, 400);
    }
    const accent = validateSettingValue("ui.accent", "pink", keys);
    assert.equal(accent.ok, false);
    if (!accent.ok) assert.equal(accent.status, 400);
  });

  it("rejeita somente-leitura com 409 e desconhecida com 404", () => {
    const ro = validateSettingValue("os.hostname", "outro-pc", keys);
    assert.equal(ro.ok, false);
    if (!ro.ok) assert.equal(ro.status, 409);
    const unknown = validateSettingValue("nao.existe", 1, keys);
    assert.equal(unknown.ok, false);
    if (!unknown.ok) assert.equal(unknown.status, 404);
  });
});
