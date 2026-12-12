import { config } from "../config.js";
import { LinuxProvider } from "./linux.js";
import { WindowsProvider } from "./windows.js";
import { MockProvider } from "./mock.js";
import type { SystemProvider } from "./types.js";

/**
 * ZK_PLATFORM=auto|windows|linux|mock
 * auto: win32 -> WindowsProvider (real), linux -> LinuxProvider (real), resto -> mock.
 * O mock só é usado quando pedido explicitamente (ou em SOs sem provider).
 */
export function getProvider(): SystemProvider {
  const mode = config.platformMode;
  if (mode === "mock") return new MockProvider();
  if (mode === "windows") return process.platform === "win32" ? new WindowsProvider() : new MockProvider();
  if (mode === "linux") return new LinuxProvider();
  if (process.platform === "win32") return new WindowsProvider();
  return process.platform === "linux" ? new LinuxProvider() : new MockProvider();
}
