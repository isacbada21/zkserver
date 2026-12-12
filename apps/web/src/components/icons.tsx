import type { ReactNode } from "react";

/** Ícones próprios do ZKSERVER (stroke, estilo consistente 24px). */
export type IconName =
  | "home" | "film" | "folder" | "image" | "music" | "apps" | "code"
  | "activity" | "download" | "archive" | "bot" | "sparkles" | "sliders"
  | "cpu" | "thermo" | "database" | "wifi" | "clock" | "battery"
  | "memory" | "harddrive" | "server" | "shield" | "smartphone"
  | "check" | "x" | "play" | "monitor" | "boxes";

const PATHS: Record<IconName, ReactNode> = {
  home: (<><path d="M4 11.5 12 4l8 7.5" /><path d="M6.5 9.5V20h11V9.5" /><path d="M10 20v-5h4v5" /></>),
  film: (<><rect x="3.5" y="4" width="17" height="16" rx="2.5" /><path d="M3.5 9h17M3.5 15h17M8 4v16M16 4v16" /></>),
  folder: (<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />),
  image: (<><rect x="3" y="4" width="18" height="16" rx="2.5" /><circle cx="9" cy="10" r="1.6" /><path d="M3.5 18 9 12l3.5 3.5L16 12l4.5 4.5" /></>),
  music: (<><path d="M9 18V5l10-2v13" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="16.5" cy="16" r="2.5" /></>),
  apps: (<><rect x="4" y="4" width="6.5" height="6.5" rx="1.8" /><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.8" /><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.8" /><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.8" /></>),
  code: (<path d="m8 7-5 5 5 5M16 7l5 5-5 5" />),
  activity: (<path d="M3 12h4l2.5-6.5 4 13L16 12h5" />),
  download: (<><path d="M12 4v11m0 0-4-4m4 4 4-4" /><path d="M4.5 19.5h15" /></>),
  archive: (<><rect x="3.5" y="4.5" width="17" height="4.5" rx="1.2" /><path d="M5.5 9v10.5h13V9M10 13h4" /></>),
  bot: (<><path d="M12 5V3.2" /><circle cx="12" cy="2.6" r="1" /><rect x="4.5" y="8" width="15" height="11" rx="3" /><circle cx="9.3" cy="13" r="1.1" fill="currentColor" stroke="none" /><circle cx="14.7" cy="13" r="1.1" fill="currentColor" stroke="none" /><path d="M9.5 16.4h5" /></>),
  sparkles: (<><path d="M11 4l1.7 4.8L17.5 10.5l-4.8 1.7L11 17l-1.7-4.8L4.5 10.5l4.8-1.7z" /><path d="M18.5 15l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" /></>),
  sliders: (<><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></>),
  cpu: (<><rect x="7" y="7" width="10" height="10" rx="2" /><rect x="10.2" y="10.2" width="3.6" height="3.6" rx="1" /><path d="M9 7V4M12 7V4M15 7V4M9 20v-3M12 20v-3M15 20v-3M7 9H4M7 12H4M7 15H4M20 9h-3M20 12h-3M20 15h-3" /></>),
  thermo: (<><path d="M14 13.8V5a2 2 0 1 0-4 0v8.8a4.5 4.5 0 1 0 4 0Z" /><circle cx="12" cy="17.5" r="1.4" fill="currentColor" stroke="none" /></>),
  database: (<><ellipse cx="12" cy="5.5" rx="7.5" ry="3" /><path d="M4.5 5.5v13c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-13" /><path d="M4.5 12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3" /></>),
  wifi: (<><path d="M4 10.5a12 12 0 0 1 16 0M6.8 13.8a7.5 7.5 0 0 1 10.4 0M9.6 17a3 3 0 0 1 4.8 0" /><circle cx="12" cy="19.4" r="1" fill="currentColor" stroke="none" /></>),
  clock: (<><circle cx="12" cy="12" r="8.5" /><path d="M12 8v4.5l3 2" /></>),
  battery: (<><rect x="2.5" y="8" width="17" height="8" rx="2.5" /><path d="M21.8 10.8v2.4" /><rect x="5" y="10.6" width="9" height="2.8" rx="1" fill="currentColor" stroke="none" /></>),
  memory: (<path d="M5 20v-9M12 20V5M19 20v-6" />),
  harddrive: (<><rect x="3" y="7" width="18" height="10" rx="2.5" /><circle cx="7.5" cy="12" r="1.2" fill="currentColor" stroke="none" /><path d="M14 12h4" /></>),
  server: (<><rect x="4" y="4" width="16" height="7" rx="2" /><rect x="4" y="13" width="16" height="7" rx="2" /><circle cx="7.5" cy="7.5" r="1" fill="currentColor" stroke="none" /><circle cx="7.5" cy="16.5" r="1" fill="currentColor" stroke="none" /></>),
  shield: (<><path d="M12 3.5 5 6v5c0 4.6 3 7.8 7 9.5 4-1.7 7-4.9 7-9.5V6z" /><path d="m9 11.5 2 2 4-4" /></>),
  smartphone: (<><rect x="7" y="3" width="10" height="18" rx="2.5" /><path d="M11 18h2" /></>),
  monitor: (<><rect x="3.5" y="4.5" width="17" height="12" rx="2" /><path d="M9 20.5h6M12 16.5v4" /></>),
  boxes: (<><path d="M12 3.2 20 7.4v9.2L12 20.8 4 16.6V7.4z" /><path d="M4 7.4 12 11.6l8-4.2M12 11.6v9.2" /></>),
  check: (<path d="m5 12.5 4.5 4.5L19 7.5" />),
  x: (<path d="M6 6l12 12M18 6L6 18" />),
  play: (<path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none" />),
};

export function Icon({ name, size = 20, strokeWidth = 1.8 }: { name: IconName; size?: number; strokeWidth?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flex: "none" }}
    >
      {PATHS[name]}
    </svg>
  );
}
