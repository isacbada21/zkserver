import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cpuPercentFromTimes, diskPercent, parseBatteryOutput, parseNetstatTotals } from "./windows.js";

describe("cpuPercentFromTimes", () => {
  it("retorna null sem amostra anterior", () => {
    assert.equal(cpuPercentFromTimes([], [{ user: 10, nice: 0, sys: 5, idle: 100, irq: 0 }]), null);
  });

  it("retorna null quando não houve passagem de tempo", () => {
    const s = [{ user: 10, nice: 0, sys: 5, idle: 100, irq: 0 }];
    assert.equal(cpuPercentFromTimes(s, s), null);
  });

  it("calcula 0% quando só o idle avançou", () => {
    const prev = [{ user: 0, nice: 0, sys: 0, idle: 100, irq: 0 }];
    const next = [{ user: 0, nice: 0, sys: 0, idle: 300, irq: 0 }];
    assert.equal(cpuPercentFromTimes(prev, next), 0);
  });

  it("calcula ~100% quando só o trabalho avançou (agregado de 2 núcleos)", () => {
    const prev = [
      { user: 0, nice: 0, sys: 0, idle: 100, irq: 0 },
      { user: 0, nice: 0, sys: 0, idle: 100, irq: 0 },
    ];
    const next = [
      { user: 100, nice: 0, sys: 0, idle: 100, irq: 0 },
      { user: 0, nice: 0, sys: 0, idle: 200, irq: 0 },
    ];
    assert.equal(cpuPercentFromTimes(prev, next), 50);
  });
});

describe("parseNetstatTotals", () => {
  it("parseia a saída em português", () => {
    const out = "Estatísticas de interface\r\n\r\n   Recebido   Enviado\r\nBytes    3053160932   1816024208\r\n";
    assert.deepEqual(parseNetstatTotals(out), { rx: 3053160932, tx: 1816024208 });
  });

  it("parseia a saída em inglês com separadores de milhar", () => {
    const out = "Interface Statistics\n\n           Received            Sent\nBytes        1,234,567        8,910\n";
    assert.deepEqual(parseNetstatTotals(out), { rx: 1234567, tx: 8910 });
  });

  it("retorna null quando a linha Bytes não existe", () => {
    assert.equal(parseNetstatTotals("sem nada aqui"), null);
  });
});

describe("parseBatteryOutput", () => {
  it("mapeia percentual e status de carga", () => {
    assert.deepEqual(parseBatteryOutput("78|6"), { percent: 78, charging: true, status: "Carregando" });
    assert.deepEqual(parseBatteryOutput("45|1"), { percent: 45, charging: false, status: "Em descarga" });
  });

  it("retorna null para desktop sem bateria (saída vazia)", () => {
    assert.equal(parseBatteryOutput(""), null);
    assert.equal(parseBatteryOutput("  \n"), null);
  });
});

describe("diskPercent", () => {
  it("calcula e trata nulos", () => {
    assert.equal(diskPercent(50, 200), 25);
    assert.equal(diskPercent(null, 200), null);
    assert.equal(diskPercent(50, 0), null);
  });
});
