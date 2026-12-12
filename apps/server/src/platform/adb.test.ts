import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isValidPackageName,
  isValidSerial,
  parseAdbDevices,
  parsePmListPackages,
} from "./adb.js";

describe("parseAdbDevices", () => {
  it("parseia devices -l com atributos", () => {
    const out = [
      "List of devices attached",
      "R58M1234567 device usb:1-2 product:a54xins model:SM_A546E device:a54x transport_id:1",
      "emulator-5554 device product:sdk_gphone model:sdk_gphone_x86_64 device:emu64xa transport_id:2",
      "10.0.0.5:5555 unauthorized transport_id:3",
      "",
    ].join("\n");
    const list = parseAdbDevices(out);
    assert.equal(list.length, 3);
    assert.equal(list[0]?.serial, "R58M1234567");
    assert.equal(list[0]?.state, "device");
    assert.equal(list[0]?.model, "SM A546E");
    assert.equal(list[1]?.state, "device");
    assert.equal(list[2]?.state, "unauthorized");
    assert.equal(list[2]?.model, null);
  });

  it("ignora linhas de daemon e vazias", () => {
    const out = "* daemon not running; starting now at tcp:5037\n* daemon started successfully\n\n";
    assert.equal(parseAdbDevices(out).length, 0);
  });
});

describe("parsePmListPackages", () => {
  it("parseia formato com -f (path=pacote) e sem path, ordenando e deduplicando", () => {
    const out = [
      "package:/data/app/~~x/com.android.settings/base.apk=com.android.settings",
      "package:com.google.android.apps.maps",
      "package:com.android.settings",
      "linha qualquer",
    ].join("\n");
    const apps = parsePmListPackages(out);
    assert.equal(apps.length, 2);
    assert.equal(apps[0]?.package, "com.android.settings");
    assert.equal(apps[0]?.path, "/data/app/~~x/com.android.settings/base.apk");
    assert.equal(apps[1]?.path, null);
  });
});

describe("validadores", () => {
  it("serial", () => {
    assert.equal(isValidSerial("R58M1234567"), true);
    assert.equal(isValidSerial("emulator-5554"), true);
    assert.equal(isValidSerial("192.168.0.10:5555"), true);
    assert.equal(isValidSerial("a;b"), false);
    assert.equal(isValidSerial(""), false);
  });

  it("pacote android", () => {
    assert.equal(isValidPackageName("com.android.settings"), true);
    assert.equal(isValidPackageName("com.google.android.apps.maps"), true);
    assert.equal(isValidPackageName("single"), false);
    assert.equal(isValidPackageName("com.exemplo;rm"), false);
    assert.equal(isValidPackageName("1bad.pkg"), false);
  });
});
