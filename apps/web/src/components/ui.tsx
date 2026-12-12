import type { ReactNode } from "react";
import type { MetricSource } from "@zkshared";

export function Card({ children, className = "", hoverable = false }: { children: ReactNode; className?: string; hoverable?: boolean }) {
  return <div className={`card ${hoverable ? "hoverable" : ""} ${className}`}>{children}</div>;
}

export function Badge({ tone = "default", children }: { tone?: "default" | "ok" | "warn" | "demo" | "accent"; children: ReactNode }) {
  return <span className={`badge ${tone !== "default" ? tone : ""}`}>{children}</span>;
}

/** Selo de origem dos dados — mock NUNCA passa por real. */
export function SourceBadge({ source }: { source: MetricSource | null }) {
  if (source === "mock") return <Badge tone="demo">● DEMONSTRAÇÃO — dados simulados</Badge>;
  if (source === "linux") return <Badge tone="ok">● Linux — dados reais</Badge>;
  if (source === "windows") return <Badge tone="ok">● Windows — dados reais</Badge>;
  return <Badge>conectando…</Badge>;
}

export function Gauge({ percent, size = 124 }: { percent: number; size?: number }) {
  const p = Math.max(0, Math.min(100, percent));
  const r = size / 2 - 10;
  const c = 2 * Math.PI * r;
  const offset = c - (p / 100) * c;
  return (
    <svg className="gauge" width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <defs>
        <linearGradient id="gaugeGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" style={{ stopColor: "var(--a1)" }} />
          <stop offset="100%" style={{ stopColor: "var(--a2)" }} />
        </linearGradient>
      </defs>
      <circle className="track" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth="9" />
      <circle
        className="value"
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        strokeWidth="9"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={offset}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
    </svg>
  );
}

export function Sparkline({ values, width = 260, height = 56 }: { values: number[]; width?: number; height?: number }) {
  if (values.length < 2) return <div className="empty-note">coletando amostras…</div>;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pad = span * 0.15;
  const pts = values.map((v, i) => {
    const x = (i / (values.length - 1)) * width;
    const y = height - ((v - (min - pad)) / (span + pad * 2)) * height;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return (
    <svg width="100%" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" style={{ display: "block", marginTop: 10 }}>
      <polygon points={`0,${height} ${pts.join(" ")} ${width},${height}`} fill="var(--a1)" opacity="0.12" />
      <polyline points={pts.join(" ")} fill="none" stroke="var(--a1)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function Meter({ percent }: { percent: number }) {
  return (
    <div className="meter" role="progressbar" aria-valuenow={Math.round(percent)} aria-valuemin={0} aria-valuemax={100}>
      <i style={{ width: `${Math.max(0, Math.min(100, percent))}%` }} />
    </div>
  );
}

/* ---------- formatação ---------- */

export function fmtBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v >= 100 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

export function fmtRate(bytesPerSec: number): string {
  return `${fmtBytes(bytesPerSec)}/s`;
}

export function fmtUptime(totalSec: number): string {
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}min`;
}

export function tempColor(celsius: number): string {
  if (celsius >= 75) return "var(--danger)";
  if (celsius >= 60) return "var(--warn)";
  return "var(--ok)";
}
