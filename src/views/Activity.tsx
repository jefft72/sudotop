import { useMemo, useState } from "react";
import { Activity as ActivityIcon } from "lucide-react";
import type { ActivityEvent } from "../types";
import { Panel, SevDot } from "../components/primitives";
import { fmtClock, ago } from "../lib/format";

const RANGES = [
  { secs: 300, label: "5m" },
  { secs: 1800, label: "30m" },
  { secs: 3600, label: "1h" },
  { secs: 86400, label: "24h" },
  { secs: 604800, label: "7d" },
];
const SEVERITIES = ["all", "info", "ok", "warn", "critical"] as const;

export default function Activity({
  events,
  rangeSecs,
  onRange,
  onSelectEvent,
}: {
  events: ActivityEvent[];
  rangeSecs: number;
  onRange: (s: number) => void;
  onSelectEvent: (e: ActivityEvent) => void;
}) {
  const [severity, setSeverity] = useState<(typeof SEVERITIES)[number]>("all");
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return events.filter(
      (e) =>
        (severity === "all" || e.severity === severity) &&
        (!q ||
          e.title.toLowerCase().includes(q) ||
          e.detail.toLowerCase().includes(q) ||
          e.kind.toLowerCase().includes(q)),
    );
  }, [events, severity, query]);
  const counts = useMemo(() => {
    const c: Record<string, number> = { info: 0, ok: 0, warn: 0, critical: 0 };
    for (const e of events) c[e.severity] = (c[e.severity] ?? 0) + 1;
    return c;
  }, [events]);

  return (
    <div className="rise">
      <div className="view-head">
        <h1>Activity</h1>
        <p>
          {filtered.length} of {events.length} events · select to inspect
          history
        </p>
        <span
          style={{
            marginLeft: "auto",
            display: "flex",
            gap: 8,
            alignItems: "center",
          }}
        >
          <input
            className="input"
            placeholder="Filter events"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ width: 180 }}
          />
          <span className="seg">
            {RANGES.map((r) => (
              <button
                key={r.secs}
                className={rangeSecs === r.secs ? "on" : ""}
                onClick={() => onRange(r.secs)}
              >
                {r.label}
              </button>
            ))}
          </span>
        </span>
      </div>

      <div className="stat-row" style={{ marginBottom: 12 }}>
        <div className="stat">
          <label>Total</label>
          <div className="val num">{events.length}</div>
          <div className="sub">in range</div>
        </div>
        <div className="stat">
          <label>Info</label>
          <div className="val num">{counts.info}</div>
          <div className="sub">routine</div>
        </div>
        <div className="stat">
          <label>OK</label>
          <div className="val num">{counts.ok}</div>
          <div className="sub">healthy change</div>
        </div>
        <div className="stat">
          <label>Warnings</label>
          <div className="val num">{counts.warn}</div>
          <div className="sub">attention</div>
        </div>
        <div className="stat">
          <label>Critical</label>
          <div className="val num">{counts.critical}</div>
          <div className="sub">action needed</div>
        </div>
      </div>

      <Panel
        title="Event stream"
        icon={ActivityIcon}
        right={
          <span className="seg">
            {SEVERITIES.map((sv) => (
              <button
                key={sv}
                className={severity === sv ? "on" : ""}
                onClick={() => setSeverity(sv)}
              >
                {sv.toUpperCase()}
              </button>
            ))}
          </span>
        }
        pad={false}
      >
        {filtered.length === 0 ? (
          <div className="empty">
            <b>No events in this range</b>sudotop records model, memory,
            repository, container and charger changes as they are observed.
          </div>
        ) : (
          <div>
            {filtered.map((e) => (
              <div
                key={e.id}
                className="event-row"
                onClick={() => onSelectEvent(e)}
              >
                <SevDot severity={e.severity} />
                <span className="t">{fmtClock(e.ts)}</span>
                <span className={`tt sev-${e.severity}`}>{e.title}</span>
                <span className="dd">
                  {e.detail} - {ago(e.ts)}
                </span>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
