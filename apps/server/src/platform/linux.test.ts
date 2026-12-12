import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseProcStat, parseSystemctlShow, procCpuPercent } from "./linux.js";

const SHOW = [
  "Id=ssh.service",
  "Description=OpenSSH server daemon",
  "ActiveState=active",
  "SubState=running",
  "UnitFileState=enabled",
  "MainPID=1234",
  "",
  "Id=broken.service",
  "Description=Broken thing",
  "ActiveState=failed",
  "SubState=failed",
  "UnitFileState=disabled",
  "MainPID=0",
  "",
  "Id=cron.service",
  "Description=Regular background program processing",
  "ActiveState=inactive",
  "SubState=dead",
  "UnitFileState=static",
  "MainPID=0",
  "",
  "Id=data.mount",
  "Description=Where the data lives",
  "ActiveState=active",
  "SubState=mounted",
  "UnitFileState=static",
  "MainPID=0",
  "",
].join("\n");

describe("parseProcStat / procCpuPercent", () => {
  it("parseia stat com comm contendo espaços", () => {
    // campos após o parêntese: state(3) ... utime(14) stime(15)
    const rest = ["S", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "150", "50", "0", "0"].join(" ");
    const parsed = parseProcStat(`4242 (my app) ${rest}`);
    assert.deepEqual(parsed, { pid: 4242, name: "my app", stateChar: "S", utimeTicks: 150, stimeTicks: 50 });
  });

  it("retorna null para linha inválida", () => {
    assert.equal(parseProcStat("sem parenteses aqui"), null);
  });

  it("calcula CPU% como fração da capacidade total", () => {
    // 100 ticks em 1s com USER_HZ=100 e 4 núcleos = 25% da capacidade
    assert.equal(procCpuPercent(0, 100, 1, 4), 25);
    assert.equal(procCpuPercent(null, 100, 1, 4), null);
    assert.equal(procCpuPercent(200, 100, 1, 4), null);
  });
});

describe("parseSystemctlShow", () => {
  it("mapeia unidades de serviço e ignora não-service", () => {
    const list = parseSystemctlShow(SHOW);
    assert.equal(list.length, 3);
    const ssh = list.find((s) => s.name === "ssh");
    assert.deepEqual(ssh, {
      name: "ssh",
      description: "OpenSSH server daemon",
      state: "running",
      startMode: "automatic",
      pid: 1234,
    });
  });

  it("marca failed, stopped e startMode corretamente", () => {
    const list = parseSystemctlShow(SHOW);
    const broken = list.find((s) => s.name === "broken");
    assert.equal(broken?.state, "failed");
    assert.equal(broken?.startMode, "disabled");
    assert.equal(broken?.pid, null);
    const cron = list.find((s) => s.name === "cron");
    assert.equal(cron?.state, "stopped");
    assert.equal(cron?.startMode, "unknown");
  });
});
