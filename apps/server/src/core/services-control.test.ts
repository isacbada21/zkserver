import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assertServiceControllable, isCriticalService } from "./services-control.js";
import { ServiceControlError } from "../platform/types.js";

describe("guarda de serviços críticos", () => {
  it("reconhece críticos do Windows/Linux sem diferenciar maiúsculas", () => {
    assert.equal(isCriticalService("windows", "RpcSs"), true);
    assert.equal(isCriticalService("windows", "winmgmt"), true);
    assert.equal(isCriticalService("linux", "systemd-logind.service"), true);
    assert.equal(isCriticalService("linux", "sshd"), true);
    assert.equal(isCriticalService("windows", "Spooler"), false);
    assert.equal(isCriticalService("linux", "nginx"), false);
  });

  it("permite start, mas bloqueia stop/restart/set-startup em crítico (403)", () => {
    assert.equal(assertServiceControllable("windows", "Winmgmt", "start"), "Winmgmt");
    for (const action of ["stop", "restart", "set-startup"] as const) {
      assert.throws(
        () => assertServiceControllable("windows", "Winmgmt", action),
        (err: unknown) => err instanceof ServiceControlError && err.status === 403,
      );
    }
  });

  it("rejeita nome com caracteres de shell (400)", () => {
    assert.throws(
      () => assertServiceControllable("linux", "nginx; rm -rf /", "restart"),
      (err: unknown) => err instanceof ServiceControlError && err.status === 400,
    );
    assert.throws(
      () => assertServiceControllable("windows", "x$(calc)", "start"),
      (err: unknown) => err instanceof ServiceControlError && err.status === 400,
    );
  });
});
