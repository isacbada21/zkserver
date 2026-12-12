// Produção: um processo só na porta 3000 servindo API + frontend buildado.
import { spawn } from "node:child_process";

const child = spawn("node", ["apps/server/dist/server.cjs"], {
  stdio: "inherit",
  env: { ...process.env, ZK_PORT: process.env.ZK_PORT ?? "3000", ZK_SERVE_STATIC: "1" },
});
child.on("exit", (code) => process.exit(code ?? 0));
