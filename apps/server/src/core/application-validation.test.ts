import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { normalizeWorkingDir, validateApplicationInput } from "./application-validation.js";

describe("validateApplicationInput (create)", () => {
  it("aceita cadastro mínimo e aplica padrões", () => {
    const r = validateApplicationInput({ name: " Meu App ", technology: "python" }, { partial: false });
    assert.equal(r.ok, true);
    if (r.ok) {
      assert.equal(r.value.name, "Meu App");
      assert.equal(r.value.workingDir, ".");
      assert.deepEqual(r.value.args, []);
      assert.equal(r.value.restartPolicy, "never");
      assert.equal(r.value.autoStart, false);
    }
  });

  it("rejeita sem nome ou com tecnologia inválida", () => {
    assert.equal(validateApplicationInput({ technology: "node" }, { partial: false }).ok, false);
    assert.equal(validateApplicationInput({ name: "x", technology: "ruby" }, { partial: false }).ok, false);
  });

  it("rejeita workingDir com traversal ou absoluto", () => {
    assert.equal(normalizeWorkingDir("../fora"), null);
    assert.equal(normalizeWorkingDir("C:\\windows\\system32"), null);
    assert.equal(normalizeWorkingDir("/etc/passwd"), null);
    assert.equal(normalizeWorkingDir("apps/meu-app"), "apps/meu-app");
    assert.equal(normalizeWorkingDir("./apps\\\\meu-app/"), "apps/meu-app");
    assert.equal(normalizeWorkingDir("."), ".");
  });

  it("rejeita executable com metacaracteres de shell", () => {
    const r = validateApplicationInput(
      { name: "x", technology: "binary", executable: "app; rm -rf /" },
      { partial: false },
    );
    assert.equal(r.ok, false);
  });

  it("normaliza args/dependencies e deduplica dependências", () => {
    const r = validateApplicationInput(
      { name: "x", technology: "node", args: [" --port ", "", "3000"], dependencies: ["a", "a", " b "] },
      { partial: false },
    );
    assert.equal(r.ok, true);
    if (r.ok) {
      assert.deepEqual(r.value.args, ["--port", "3000"]);
      assert.deepEqual(r.value.dependencies, ["a", "b"]);
    }
  });
});

describe("validateApplicationInput (patch)", () => {
  it("aceita parcial só com campos presentes", () => {
    const r = validateApplicationInput({ version: "1.2.3" }, { partial: true });
    assert.equal(r.ok, true);
    if (r.ok) assert.deepEqual(Object.keys(r.value), ["version"]);
  });

  it("rejeita restartPolicy inválido", () => {
    assert.equal(validateApplicationInput({ restartPolicy: "sometimes" }, { partial: true }).ok, false);
  });
});
