import React from "react";
import { CircleSlash2, WifiOff, TriangleAlert } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { clamp } from "../lib/format";

export function Logomark({ size = 22 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-label="sudotop"
      role="img"
      style={{ flex: "0 0 auto" }}
    >
      <path d="M1 4h5l8 8-8 8H1l8-8z" fill="#E8EDF2" />
      <path d="M14 16h9v4H10z" fill="#56C7F5" />
    </svg>
  );
}

export function Panel({
  title,
  icon: Icon,
  right,
  children,
  pad = true,
}: {
  title?: string;
  icon?: LucideIcon;
  right?: React.ReactNode;
  children: React.ReactNode;
  pad?: boolean;
}) {
  return (
    <section className="panel">
      {title && (
        <header className="panel-h">
          {Icon && <Icon size={13} color="#8996A5" />}
          <h3>{title}</h3>
          {right && <span className="sp">{right}</span>}
        </header>
      )}
      <div
        className={pad ? "panel-b" : ""}
        style={pad ? undefined : { padding: 0 }}
      >
        {children}
      </div>
    </section>
  );
}

export function Unavailable({
  title,
  reason,
  icon: Icon = CircleSlash2,
}: {
  title: string;
  reason: string;
  icon?: LucideIcon;
}) {
  return (
    <div className="unavail">
      <Icon size={22} strokeWidth={1.4} />
      <b>{title}</b>
      <p>{reason}</p>
    </div>
  );
}

export function NoBridge() {
  return (
    <Unavailable
      title="Native bridge unavailable"
      reason="This browser preview has no access to your Mac. Launch the desktop app with npm run tauri:dev for live telemetry."
      icon={WifiOff}
    />
  );
}

export function Meter({
  pct,
  tone,
}: {
  pct: number | null | undefined;
  tone?: "ok" | "warn" | "crit";
}) {
  const v = pct ?? 0;
  const t = tone ?? (v >= 90 ? "crit" : v >= 70 ? "warn" : "");
  return (
    <div className={`meter ${t}`}>
      <i style={{ width: `${clamp(v)}%` }} />
    </div>
  );
}

export function WarnNote({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        display: "flex",
        gap: 8,
        alignItems: "flex-start",
        color: "var(--warn)",
        fontSize: 12,
        lineHeight: 1.5,
      }}
    >
      <TriangleAlert size={14} style={{ flex: "0 0 auto", marginTop: 1 }} />
      <span>{children}</span>
    </div>
  );
}

export function SevDot({ severity }: { severity: string }) {
  const c =
    severity === "ok"
      ? "ok"
      : severity === "warn"
        ? "warn"
        : severity === "critical"
          ? "crit"
          : "";
  return <span className={`dot ${c}`} />;
}

export function HealthChip({
  pct,
  label,
}: {
  pct: number | null | undefined;
  label: string;
}) {
  if (pct === null || pct === undefined)
    return <span className="chip">{label}: -</span>;
  const cls = pct >= 90 ? "ok" : pct >= 70 ? "warn" : "crit";
  return (
    <span className={`chip ${cls}`}>
      {label} {pct.toFixed(0)}%
    </span>
  );
}
