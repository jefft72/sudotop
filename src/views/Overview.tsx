import { ArrowUpRight, ChevronRight, X } from "lucide-react";
import type { ActivityEvent, HistorySample, Snapshot, ViewId } from "../types";
import { PerfChart } from "../components/PerfChart";
import { SevDot } from "../components/primitives";
import { fmtBytes, fmtClock, fmtPct, fmtRate, fmtUptime } from "../lib/format";
import { hasNativeBridge } from "../lib/api";

const ranges = [
  [300, "5m"],
  [1800, "30m"],
  [3600, "1h"],
  [86400, "24h"],
  [604800, "7d"],
] as const;

function Spark({ points }: { points: (number | null)[] }) {
  const valid = points.filter((p): p is number => p != null);
  if (valid.length < 2) return null;
  const lo = Math.min(...valid),
    hi = Math.max(...valid);
  return (
    <svg className="spark" viewBox="0 0 72 22" aria-hidden>
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinejoin="round"
        d={points
          .map((p, i) =>
            p == null
              ? ""
              : (points[i - 1] == null ? "M" : "L") +
                (i * 72) / (points.length - 1) +
                " " +
                (hi === lo ? 13 : 20 - ((p - lo) * 17) / (hi - lo)),
          )
          .join(" ")}
      />
    </svg>
  );
}

interface Props {
  power: boolean;
  snapshot: Snapshot;
  history: HistorySample[];
  events: ActivityEvent[];
  rangeSecs: number;
  onRange: (s: number) => void;
  onNavigate: (v: ViewId, focus?: string) => void;
  onSelectEvent: (e: ActivityEvent) => void;
  focusTs?: number;
  onClearFocus: () => void;
}
export default function Overview({
  snapshot: s,
  history,
  events,
  rangeSecs,
  onRange,
  onNavigate: go,
  onSelectEvent,
  focusTs,
  onClearFocus,
  power,
}: Props) {
  const { hardware: hw, memory: m, battery: b, ollama: ai, containers: c } = s;
  const tail = history.slice(-42);
  const dispatch = (title: string, view: ViewId) => (
    <button className="jump" onClick={() => go(view)}>
      {title}
      <ArrowUpRight size={14} />
    </button>
  );
  const metric = (
    label: string,
    value: string,
    detail: string,
    focus: string,
    key: keyof HistorySample,
  ) => (
    <button
      className="reading"
      data-metric={focus}
      onClick={() => go("machine", focus)}
    >
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
      <Spark
        points={tail.map((h) =>
          typeof h[key] === "number" ? (h[key] as number) : null,
        )}
      />
    </button>
  );
  const idle = !s.bridge;
  const models = [...ai.models].sort(
    (a, b) => Number(b.loaded) - Number(a.loaded),
  );
  return (
    <div className="overview rise">
      <div className="instrument-head">
        <h1>{hw.cpu_brand ?? "System overview"}</h1>
        <span>
          {idle
            ? hasNativeBridge()
              ? "Connecting to macOS"
              : "Browser preview · open the desktop app for live readings"
            : [
                hw.cpu_cores + " cores",
                fmtBytes(hw.memory_bytes),
                fmtUptime(hw.uptime_secs) + " uptime",
                hw.thermal && hw.thermal + " thermals",
              ]
                .filter(Boolean)
                .join("   ·   ")}
        </span>
        {focusTs && (
          <button className="event-focus" onClick={onClearFocus}>
            {fmtClock(focusTs)} <X size={12} />
          </button>
        )}
        <div className="seg">
          {ranges.map(([sec, label]) => (
            <button
              key={sec}
              aria-pressed={rangeSecs === sec}
              className={rangeSecs === sec ? "on" : ""}
              onClick={() => {
                onClearFocus();
                onRange(sec);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <section className="instrument">
        <div className="readings">
          {metric(
            "Processor",
            fmtPct(s.cpu_pct, 1),
            s.cpu_user == null
              ? "User / system"
              : fmtPct(s.cpu_user, 1) +
                  " user · " +
                  fmtPct(s.cpu_sys, 1) +
                  " sys",
            "cpu",
            "cpu_pct",
          )}
          {metric(
            "Graphics",
            fmtPct(s.gpu?.utilization, 1),
            s.gpu ? "Renderer " + fmtPct(s.gpu.renderer) : "No GPU data",
            "gpu",
            "gpu_pct",
          )}
          {metric(
            "Memory",
            fmtBytes(m.available ? m.used_bytes : null),
            m.available
              ? m.pressure + " · " + fmtBytes(m.swap_used_bytes) + " swap"
              : "Unified memory",
            "memory",
            "mem_pct",
          )}
          {metric(
            "Disk read",
            fmtRate(s.disk_read_bps),
            "Write  " + fmtRate(s.disk_write_bps),
            "disk",
            "disk_read_bps",
          )}
          {metric(
            "Network in",
            fmtRate(s.net_in_bps),
            "Out  " + fmtRate(s.net_out_bps),
            "network",
            "net_in_bps",
          )}
          {metric(
            "Battery",
            fmtPct(b.percent),
            b.available
              ? b.source.replace(" Power", "") + " · " + b.state
              : "Power source",
            "battery",
            "battery_pct",
          )}
        </div>
        <PerfChart
          key={String(power)}
          power={power}
          data={history}
          focusTs={focusTs}
        />
      </section>
      <div className="desk">
        <section className="work">
          {dispatch("Top processes", "processes")}
          <table className="tbl">
            <thead>
              <tr>
                <th>Process</th>
                <th>PID</th>
                <th>CPU</th>
                <th>RSS</th>
              </tr>
            </thead>
            <tbody>
              {s.processes.slice(0, 7).map((p) => (
                <tr key={p.pid}>
                  <td title={p.name}>{p.name}</td>
                  <td>{p.pid}</td>
                  <td>
                    <span
                      className="heat"
                      style={{
                        backgroundSize: Math.min(100, p.cpu_pct) + "% 100%",
                      }}
                    >
                      {fmtPct(p.cpu_pct, 1)}
                    </span>
                  </td>
                  <td>{fmtBytes(p.rss_bytes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!s.processes.length && (
            <p className="hint">Process readings unavailable</p>
          )}
        </section>
        <section>
          {dispatch("Local inference", "intelligence")}
          {models.length === 0 && (
            <p className="hint">
              {ai.reachable
                ? "No models installed"
                : idle
                  ? "Ollama requires the desktop app"
                  : "Ollama unavailable"}
            </p>
          )}
          {models.slice(0, 4).map((model) => (
            <button
              className="model-line"
              key={model.name}
              onClick={() => go("intelligence", "compare")}
            >
              <b>{model.name}</b>
              <small>
                {model.loaded
                  ? "Loaded · " + fmtBytes(model.size_vram_bytes) + " resident"
                  : "Idle · " + fmtBytes(model.size_bytes) + " on disk"}
              </small>
              <span className={"dot " + (model.loaded ? "ok" : "")} />
            </button>
          ))}
          <div className="shortcuts">
            <button
              onClick={() =>
                go(s.settings.repo_roots.length ? "repositories" : "settings")
              }
            >
              Repositories
              <span>
                {s.repos.length ||
                  (s.settings.repo_roots.length ? "Scan" : "Add folder")}
              </span>
              <ChevronRight size={13} />
            </button>
            <button onClick={() => go("containers")}>
              Containers
              <span>
                {c.docker_available || c.apple_available
                  ? c.containers.filter((x) => x.state === "running").length +
                    " running"
                  : "Offline"}
              </span>
              <ChevronRight size={13} />
            </button>
          </div>
        </section>
        <section>
          {dispatch("Activity", "activity")}
          {events.length === 0 && (
            <p className="hint">No events in this range</p>
          )}
          {events.slice(0, 5).map((e) => (
            <button
              className="event-line"
              key={e.id}
              onClick={() => onSelectEvent(e)}
            >
              <SevDot severity={e.severity} />
              <b>{e.title}</b>
              <time>{fmtClock(e.ts)}</time>
              <small>{e.detail}</small>
            </button>
          ))}
        </section>
      </div>
    </div>
  );
}
