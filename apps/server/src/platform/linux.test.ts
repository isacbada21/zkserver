import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseSystemctlShow } from "./linux.js";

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
