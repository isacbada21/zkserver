import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assertKillable, isProtectedProcess } from "./process-guard.js";
import { ProcessControlError } from "../platform/types.js";

describe("process-guard", () => {
  it("protege PIDs do sistema e o próprio servidor", () => {
    assert.equal(isProtectedProcess({ pid: 0, name: "System Idle", source: "windows", selfPid: 9999 }), true);
    assert.equal(isProtectedProcess({ pid: 4, name: "Registry", source: "windows", selfPid: 9999 }), true);
    assert.equal(isProtectedProcess({ pid: 9999, name: "node", source: "windows", selfPid: 9999 }), true);
    assert.equal(isProtectedProcess({ pid: 800, name: "lsass.exe", source: "windows", selfPid: 9999 }), true);
    assert.equal(isProtectedProcess({ pid: 800, name: "svchost.exe", source: "windows", selfPid: 9999 }), true);
    assert.equal(isProtectedProcess({ pid: 1, name: "systemd", source: "linux", selfPid: 9999 }), true);
  });

  it("permite processo comum e rejeita PID inválido", () => {
    assert.equal(assertKillable({ pid: 4242, name: "node", source: "windows", selfPid: 9999 }), "node");
    assert.throws(
      () => assertKillable({ pid: 0, name: "x", source: "linux", selfPid: 9999 }),
      (err: unknown) => err instanceof ProcessControlError && err.status === 400,
    );
  });

  it("rejeita protegido com 403", () => {
    assert.throws(
      () => assertKillable({ pid: 9999, name: "node", source: "windows", selfPid: 9999 }),
      (err: unknown) => err instanceof ProcessControlError && err.status === 403,
    );
  });
});
