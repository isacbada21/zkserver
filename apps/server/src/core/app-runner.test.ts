import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, it } from "node:test";
import type { ApplicationRecord } from "@zkshared";
import { config } from "../config.js";
import { AppRunner } from "./app-runner.js";

function record(patch: Partial<ApplicationRecord>): ApplicationRecord {
  return {
    id: 9901,
    name: "teste-runner",
    description: "",
    technology: "node",
    version: null,
    workingDir: ".",
    executable: "node",
    args: ["-e", "console.log('zk-runner-ok'); setTimeout(()=>{}, 30000)"],
    dependencies: [],
    autoStart: false,
    restartPolicy: "never",
    config: {},
    state: "registered",
    createdAt: "2026-12-12T00:00:00.000Z",
    updatedAt: "2026-12-12T00:00:00.000Z",
    ...patch,
  };
}

describe("AppRunner (Fase 2)", () => {
  it("inicia, captura log, expõe PID e para", async () => {
    fs.mkdirSync(config.appsDir, { recursive: true });
    const runner = new AppRunner();
    const rec = record({});
    const { pid } = runner.start(rec);
    assert.ok(pid > 0);
    assert.equal(runner.snapshot(rec).state, "running");
    assert.equal(runner.snapshot(rec).pid, pid);
    assert.throws(() => runner.start(rec), (err: unknown) => (err as { status?: number }).status === 409);

    await new Promise((r) => setTimeout(r, 400));
    const logs = runner.getLogs(rec.id);
    assert.ok(logs.some((l) => l.text.includes("zk-runner-ok")), `logs: ${JSON.stringify(logs)}`);

    await runner.stop(rec.id, rec.name);
    assert.equal(runner.snapshot(rec).state, "stopped");
    assert.equal(runner.snapshot(rec).pid, null);
  });

  it("recusa executável .bat e comando inexistente", () => {
    const runner = new AppRunner();
    assert.throws(
      () => runner.start(record({ executable: "tarefa.bat", args: [] })),
      (err: unknown) => (err as { status?: number }).status === 400,
    );
    assert.throws(
      () => runner.start(record({ executable: "zk-binario-inexistente-12345", args: [] })),
      (err: unknown) => (err as { status?: number }).status === 502,
    );
  });

  it("recusa workingDir fora da raiz gerenciada", () => {
    const runner = new AppRunner();
    assert.throws(
      () => runner.start(record({ workingDir: "../fora" })),
      (err: unknown) => (err as { status?: number }).status === 400,
    );
  });

  it("reinicia sozinho com restartPolicy on-failure e para ao cancelar", async () => {
    fs.mkdirSync(config.appsDir, { recursive: true });
    const runner = new AppRunner();
    const rec = record({
      id: 9902,
      restartPolicy: "on-failure",
      args: ["-e", "console.log('vai cair'); setTimeout(() => process.exit(1), 100)"],
    });
    runner.start(rec);
    await new Promise((r) => setTimeout(r, 1600));
    const logs = runner.getLogs(rec.id);
    assert.ok(logs.some((l) => /reiniciando em \d+s/.test(l.text)), `logs: ${JSON.stringify(logs)}`);
    runner.cancel(rec.id);
    const antes = runner.getLogs(rec.id).length;
    await new Promise((r) => setTimeout(r, 2200));
    assert.equal(runner.getLogs(rec.id).length, antes, "não deveria reiniciar depois do cancel");
  });

  it("parada do usuário nunca reinicia, mesmo com restartPolicy always", async () => {
    fs.mkdirSync(config.appsDir, { recursive: true });
    const runner = new AppRunner();
    const rec = record({
      id: 9903,
      restartPolicy: "always",
      args: ["-e", "setTimeout(() => {}, 30000)"],
    });
    runner.start(rec);
    await runner.stop(rec.id, rec.name);
    await new Promise((r) => setTimeout(r, 1300));
    assert.equal(runner.snapshot(rec).state, "stopped");
    assert.ok(!runner.getLogs(rec.id).some((l) => l.text.includes("reiniciando")));
  });
});
