import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { handleMcpMessage, mcpTools } from "./mcp.js";

interface RpcResponse {
  jsonrpc: string;
  id: unknown;
  result?: Record<string, unknown>;
  error?: { code: number; message: string };
}

function deps(over: Partial<Parameters<typeof handleMcpMessage>[1]> = {}) {
  const registered: Array<{ name?: string; version?: string } | undefined> = [];
  return {
    registered,
    d: {
      hasTool: (n: string) => n === "zk_ok" || n === "zk_fail",
      registerAgent: (c: { name?: string; version?: string } | undefined) => registered.push(c),
      callTool: async (n: string, a: Record<string, unknown>) => {
        if (n === "zk_fail") throw new Error("falhou de propósito");
        return { tool: n, args: a };
      },
      ...over,
    },
  };
}

describe("MCP (JSON-RPC)", () => {
  it("initialize registra o agente e devolve protocolo/servidor", async () => {
    const { d, registered } = deps();
    const out = (await handleMcpMessage(
      { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "teste", version: "1.0" } } },
      d,
      "127.0.0.1",
    )) as RpcResponse;
    assert.equal(out.id, 1);
    assert.equal(out.result?.protocolVersion, "2025-06-18");
    assert.deepEqual(out.result?.serverInfo, { name: "zk-server", version: "0.1.0" });
    assert.deepEqual(registered[0], { name: "teste", version: "1.0" });
  });

  it("tools/list expõe as ferramentas reais com descrição", async () => {
    const { d } = deps();
    const out = (await handleMcpMessage({ jsonrpc: "2.0", id: 2, method: "tools/list" }, d, "127.0.0.1")) as RpcResponse;
    const tools = out.result?.tools as Array<{ name: string; description: string }>;
    assert.ok(Array.isArray(tools) && tools.length >= 10);
    assert.ok(tools.every((t) => t.name && t.description));
    assert.equal(tools.length, mcpTools().length);
  });

  it("tools/call executa e serializa o resultado; erro vira isError", async () => {
    const { d } = deps();
    const ok = (await handleMcpMessage(
      { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "zk_ok", arguments: { x: 1 } } },
      d,
      "127.0.0.1",
    )) as RpcResponse;
    const content = (ok.result?.content as Array<{ text: string }>)[0];
    assert.deepEqual(JSON.parse(content.text), { tool: "zk_ok", args: { x: 1 } });

    const fail = (await handleMcpMessage(
      { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "zk_fail", arguments: {} } },
      d,
      "127.0.0.1",
    )) as RpcResponse;
    assert.equal(fail.result?.isError, true);
    assert.match((fail.result?.content as Array<{ text: string }>)[0].text, /falhou/);
  });

  it("recusa ferramenta desconhecida e método desconhecido", async () => {
    const { d } = deps();
    const t = (await handleMcpMessage({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "zk_nada" } }, d, "127.0.0.1")) as RpcResponse;
    assert.equal(t.error?.code, -32602);
    const m = (await handleMcpMessage({ jsonrpc: "2.0", id: 6, method: "resources/list" }, d, "127.0.0.1")) as RpcResponse;
    assert.equal(m.error?.code, -32601);
  });

  it("notificação não gera resposta e jsonrpc inválido gera erro -32600", async () => {
    const { d } = deps();
    assert.equal(await handleMcpMessage({ jsonrpc: "2.0", method: "notifications/initialized" }, d, "127.0.0.1"), null);
    const bad = (await handleMcpMessage({ id: 7, method: "ping" }, d, "127.0.0.1")) as RpcResponse;
    assert.equal(bad.error?.code, -32600);
  });
});
