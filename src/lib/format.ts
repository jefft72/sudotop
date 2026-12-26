export const clamp = (n: number, a = 0, b = 100) => Math.min(b, Math.max(a, n));

export function fmtBytes(
  n: number | null | undefined,
  unit: "B" | "bit" = "B",
): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "-";
  const units =
    unit === "B"
      ? ["B", "KiB", "MiB", "GiB", "TiB"]
      : ["bps", "Kbps", "Mbps", "Gbps"];
  let v = n;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v >= 100 || i === 0 ? v.toFixed(0) : v.toFixed(1)} ${units[i]}`;
}
export function fmtRate(bps: number | null | undefined): string {
  if (bps === null || bps === undefined || !Number.isFinite(bps)) return "-";
  return fmtBytes(bps) + "/s";
}
export function fmtPct(n: number | null | undefined, digits = 0): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "-";
  return `${n.toFixed(digits)}%`;
}
export function fmtNum(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "-";
  return Math.round(n).toLocaleString("en-US");
}
export function fmtUptime(secs: number | null | undefined): string {
  if (!secs) return "-";
  const d = Math.floor(secs / 86400),
    h = Math.floor((secs % 86400) / 3600),
    m = Math.floor((secs % 3600) / 60);
  return d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m}m` : `${m}m`;
}
export function fmtClock(ts: number): string {
  const d = new Date(ts * 1000);
  return d.toLocaleTimeString("en-GB", { hour12: false });
}
export function fmtTime(ts: number): string {
  const d = new Date(ts * 1000);
  return d.toLocaleString("en-GB", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}
export function ago(ts: number, now = Date.now() / 1000): string {
  const s = Math.max(0, Math.round(now - ts));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
export function fmtDurationNs(ns: number): string {
  if (!ns) return "-";
  const s = ns / 1e9;
  return s >= 1 ? `${s.toFixed(2)}s` : `${Math.round(ns / 1e6)}ms`;
}
export function initialBarColor(pct: number): string {
  return pct >= 90
    ? "var(--crit)"
    : pct >= 70
      ? "var(--warn)"
      : "var(--accent)";
}
