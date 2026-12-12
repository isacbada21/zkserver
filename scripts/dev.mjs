// Sobe API (tsx watch, :3001) + Vite (:3000 com proxy /api). Ctrl+C encerra os dois.
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const children = [];

function run(command, args, cwd, extraEnv) {
  const child = spawn(command, args, {
    cwd,
    shell: true,
    env: { ...process.env, ...extraEnv },
    stdio: "inherit",
  });
  children.push(child);
  return child;
}

run("npx", ["tsx", "watch", "apps/server/src/index.ts"], root, { ZK_PORT: "3001", ZK_SERVE_STATIC: "0" });
run("npx", ["vite"], path.join(root, "apps/web"), { ZK_API_PORT: "3001", ZK_WEB_PORT: "3000" });

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    for (const c of children) c.kill();
    process.exit(0);
  });
}
