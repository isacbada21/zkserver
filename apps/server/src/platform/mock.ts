import type { ServiceInfo, SystemMetrics } from "@zkshared";
import { ProcessControlError, ServiceControlError, type SystemProvider } from "./types.js";

const GB = 1024 ** 3;

/** Provider de desenvolvimento (Windows): valores plausíveis, SEMPRE rotulados mock. */
export class MockProvider implements SystemProvider {
  readonly source = "mock" as const;
  private readonly startedAt = Date.now();

  getMetrics(): SystemMetrics {
    const t = (Date.now() - this.startedAt) / 1000;
    const wave = (amp: number, period: number, phase = 0) => Math.sin(t / period + phase);
    const cpu = clamp(24 + wave(11, 23) + wave(5, 4.7, 2), 3, 94);
    const memPct = clamp(52 + wave(6, 61, 1), 20, 88);
    const totalMem = 8 * GB;
    const usedMem = (totalMem * memPct) / 100;
    const totalDisk = 128 * GB;
    const usedDisk = 63.4 * GB;
    const netBase = Math.max(0.05, 1.6 + wave(1.1, 17) + wave(0.5, 5.3, 3));
    return {
      timestamp: new Date().toISOString(),
      source: this.source,
      host: { hostname: "demo-zkserver", os: "Demo", osVersion: "simulado", arch: "x64" },
      cpu: { percent: round1(cpu), cores: 8, loadAvg: [round2(cpu / 38), round2(cpu / 55), round2(cpu / 80)] },
      memory: {
        totalBytes: totalMem,
        usedBytes: Math.round(usedMem),
        freeBytes: Math.round(totalMem - usedMem),
        percent: round1(memPct),
      },
      temps: [
        { label: "Big cores", celsius: round1(44 + wave(3, 29)) },
        { label: "GPU (Mali-G78)", celsius: round1(41 + wave(2.4, 37, 1)) },
        { label: "Bateria", celsius: round1(31 + wave(0.8, 120)) },
      ],
      storage: {
        totalBytes: totalDisk,
        usedBytes: usedDisk,
        freeBytes: totalDisk - usedDisk,
        percent: round1((usedDisk / totalDisk) * 100),
        mount: "demo://simulado",
      },
      disks: [
        {
          mount: "demo://simulado",
          totalBytes: totalDisk,
          usedBytes: usedDisk,
          freeBytes: totalDisk - usedDisk,
          percent: round1((usedDisk / totalDisk) * 100),
        },
      ],
      network: {
        rxBytesPerSec: Math.round(netBase * 1024 * 1024),
        txBytesPerSec: Math.round(netBase * 0.62 * 1024 * 1024),
        interfaces: [
          { name: "wlan0 (demo)", rxBytesPerSec: Math.round(netBase * 1024 * 1024), txBytesPerSec: Math.round(netBase * 0.62 * 1024 * 1024) },
        ],
      },
      uptimeSec: Math.floor(3 * 86400 + 7 * 3600 + t),
      battery: { percent: 78, charging: true, status: "Carregando (demo)" },
    };
  }

  getProcesses(limit = 200): import("@zkshared").ProcessInfo[] {
    const t = (Date.now() - this.startedAt) / 1000;
    const demo = (pid: number, name: string, base: number, mem: number) => ({
      pid,
      name,
      cpuPercent: Math.max(0, base + Math.sin(t / 9 + pid) * 3),
      memPercent: mem,
      memBytes: Math.round(8 * 1024 ** 3 * (mem / 100)),
      state: "running" as const,
      demo: true,
    });
    return [
      demo(process.pid, "node (zkserver)", 2, 4),
      demo(4242, "python (demo)", 6, 3),
      demo(5151, "browser (demo)", 12, 18),
      demo(6161, "daemon (demo)", 1, 1),
    ].slice(0, Math.max(1, limit));
  }

  killProcess(): never {
    throw new ProcessControlError(501, "O provedor mock não encerra processos — use ZK_PLATFORM=windows|linux para dados reais.");
  }

  controlService(): never {
    throw new ServiceControlError(501, "O provedor mock não controla serviços — use ZK_PLATFORM=windows|linux para dados reais.");
  }

  listServices(): ServiceInfo[] {
    return [
      { name: "zkserver", description: "ZKSERVER (API + web)", state: "running", demo: true },
      { name: "sshd", description: "SSH (acesso/recuperação)", state: "running", demo: true },
      { name: "tailscaled", description: "Tailscale (acesso remoto)", state: "stopped", demo: true },
      { name: "openvscode", description: "OpenVSCode Server (opcional)", state: "stopped", demo: true },
    ];
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}
function round1(v: number): number {
  return Math.round(v * 10) / 10;
}
function round2(v: number): number {
  return Math.round(v * 100) / 100;
}
