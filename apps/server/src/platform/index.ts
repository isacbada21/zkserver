import { config } from "../config.js";
import { LinuxProvider } from "./linux.js";
import { MockProvider } from "./mock.js";
import type { SystemProvider } from "./types.js";

/** ZK_PLATFORM=auto|linux|mock — auto usa Linux somente em process.platform=linux. */
export function getProvider(): SystemProvider {
  const mode = config.platformMode;
  if (mode === "mock") return new MockProvider();
  if (mode === "linux") return new LinuxProvider();
  return process.platform === "linux" ? new LinuxProvider() : new MockProvider();
}
