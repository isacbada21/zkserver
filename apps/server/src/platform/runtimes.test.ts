import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseRuntimeVersion } from "./runtimes.js";

describe("parseRuntimeVersion", () => {
  it("node", () => {
    assert.equal(parseRuntimeVersion("node", "v26.13.1\n"), "v26.13.1");
  });

  it("python", () => {
    assert.equal(parseRuntimeVersion("python", "Python 3.12.10"), "3.12.10");
  });

  it("java (stderr do -version)", () => {
    const text = 'openjdk version "17.0.21.1" 2026-11-17\nOpenJDK Runtime Environment Temurin-17.0.21.1+2';
    assert.equal(parseRuntimeVersion("java", text), "17.0.21.1");
  });

  it("git", () => {
    assert.equal(parseRuntimeVersion("git", "git version 2.56.1.windows.2"), "2.56.1.windows.2");
  });

  it("docker", () => {
    assert.equal(parseRuntimeVersion("docker", "Docker version 27.3.1, build 123abc"), "27.3.1");
  });

  it("adb (primeira menção de version)", () => {
    const text = "Android Debug Bridge version 1.0.41\nVersion 35.0.2-11144383";
    assert.equal(parseRuntimeVersion("adb", text), "1.0.41");
  });

  it("scrcpy", () => {
    assert.equal(parseRuntimeVersion("scrcpy", "scrcpy 2.7 <https://github.com/Genymobile/scrcpy>"), "2.7");
  });

  it("waydroid (versão crua na primeira linha)", () => {
    assert.equal(parseRuntimeVersion("waydroid", "1.4.0"), "1.4.0");
  });

  it("retorna null para saída vazia", () => {
    assert.equal(parseRuntimeVersion("node", ""), null);
    assert.equal(parseRuntimeVersion("docker", "   \n  "), null);
  });
});
