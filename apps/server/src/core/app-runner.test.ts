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
});
