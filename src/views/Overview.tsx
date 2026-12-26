import { Activity, Bot, Container, GitBranch, History, Layers, Cpu, MemoryStick, HardDrive, BatteryMedium, X, Zap } from "lucide-react";
import type { ActivityEvent, HistorySample, Snapshot, ViewId } from "../types";
import { PerfChart } from "../components/PerfChart";
import { Panel, NoBridge, SevDot, Unavailable } from "../components/primitives";
import { fmtBytes, fmtClock, fmtPct, fmtRate, fmtUptime } from "../lib/format";

const RANGES = [{ secs: 300, label: "5m" }, { secs: 1800, label: "30m" }, { secs: 3600, label: "1h" }, { secs: 86400, label: "24h" }, { secs: 604800, label: "7d" }];

export default function Overview({ snapshot, history, events, rangeSecs, onRange, onNavigate, onSelectEvent, focusTs, onClearFocus }: {
  snapshot: Snapshot; history: HistorySample[]; events: ActivityEvent[]; rangeSecs: number;
  onRange: (s: number) => void; onNavigate: (v: ViewId, focus?: string) => void;
  onSelectEvent: (e: ActivityEvent) => void; focusTs?: number; onClearFocus: () => void;
}) {
  const s = snapshot;
  const memPct = s.memory.total_bytes ? (s.memory.used_bytes / s.memory.total_bytes) * 100 : null;
  const peakCpu = history.reduce((m, h) => Math.max(m, h.cpu_pct ?? 0), 0);
  const running = s.containers.containers.filter((c) => c.state === "running" || c.status.toLowerCase().includes("up"));
  const top = [...s.processes].sort((a, b) => b.cpu_pct - a.cpu_pct).slice(0, 5);
  const loaded = s.ollama.loaded;

  return (
    <div className="rise">
      <div className="view-head">
        <h1>Overview</h1>
        <p>{s.hardware.cpu_brand ?? "Hardware"} - {s.hardware.cpu_cores ?? "-"} cores - uptime {fmtUptime(s.hardware.uptime_secs)}</p>
        <span style={{ marginLeft: "auto" }} className="seg">
          {RANGES.map((r) => <button key={r.secs} className={rangeSecs === r.secs ? "on" : ""} onClick={() => onRange(r.secs)}>{r.label}</button>)}
        </span>
      </div>

      {!s.bridge && <div style={{ marginBottom: 12 }}><NoBridge /></div>}

      <div className="stat-row" style={{ marginBottom: 12 }}>
        <div className="stat"><label>CPU</label><div className="val">{fmtPct(s.cpu_pct, 1)}</div><div className="sub">peak {fmtPct(peakCpu)} in range - user {fmtPct(s.cpu_user)} / sys {fmtPct(s.cpu_sys)}</div></div>
        <div className="stat"><label>Memory</label><div className="val">{fmtPct(memPct)}</div><div className="sub">{fmtBytes(s.memory.used_bytes)} of {fmtBytes(s.memory.total_bytes)} - {s.memory.pressure}</div></div>
        <div className="stat"><label>Disk</label><div className="val num">{fmtRate(s.disk_read_bps)}</div><div className="sub">read - write {fmtRate(s.disk_write_bps)}</div></div>
        <div className="stat"><label>Network</label><div className="val num">{fmtRate(s.net_in_bps)}</div><div className="sub">down - up {fmtRate(s.net_out_bps)}</div></div>
        <div className="stat"><label>Battery</label><div className="val">{fmtPct(s.battery.percent)} {s.battery.state !== "unknown" ? s.battery.state : ""}</div><div className="sub">{s.battery.source || "n/a"} - health {fmtPct(s.battery.health_percent)}</div></div>
        <div className="stat"><label>Load</label><div className="val num">{s.hardware.load_1?.toFixed(2) ?? "-"}</div><div className="sub">1m - 5m {s.hardware.load_5?.toFixed(2) ?? "-"} - 15m {s.hardware.load_15?.toFixed(2) ?? "-"}</div></div>
      </div>

      <Panel title="System Performance" icon={Activity} right={
        <>
          {focusTs && <button className="btn sm" onClick={onClearFocus}><X size={12} /> Focus {fmtClock(focusTs)}</button>}
          <span className="chip">{history.length} samples</span>
          <span className="chip">live - {s.settings.poll_secs}s</span>
        </>
      } pad={false}>
        {history.length < 2
          ? <div className="empty"><Activity size={20} strokeWidth={1.4} /><b>Collecting samples</b><p>sudotop records one sample per poll. The chart appears as history accumulates - keep the app running.</p></div>
          : <div style={{ padding: "12px 12px 4px" }}><PerfChart data={history} height={300} focusTs={focusTs} /></div>}
        <div style={{ display: "flex", gap: 8, padding: "8px 12px 12px", flexWrap: "wrap" }}>
          <button className="btn sm" onClick={() => onNavigate("machine", "cpu")}><Cpu size={13} /> CPU cores</button>
          <button className="btn sm" onClick={() => onNavigate("machine", "memory")}><MemoryStick size={13} /> Memory</button>
          <button className="btn sm" onClick={() => onNavigate("machine", "battery")}><BatteryMedium size={13} /> Battery</button>
          <button className="btn sm" onClick={() => onNavigate("machine", "disk")}><HardDrive size={13} /> Disk / network</button>
          <span style={{ marginLeft: "auto", alignSelf: "center", fontSize: 11.5, color: "var(--text3)" }}>GPU utilization and power draw: no reliable unprivileged macOS API - shown unavailable in Machine.</span>
        </div>
      </Panel>

      <div style={{ display: "grid", gridTemplateColumns: "1.25fr 1fr", gap: 12, marginTop: 12 }} className="two">
        <div style={{ display: "grid", gap: 12 }}>
          <Panel title="AI Models" icon={Bot} right={s.ollama.reachable ? <span className="chip ok">OLLAMA {s.ollama.version ?? ""}</span> : <span className="chip warn">UNREACHABLE</span>}>
            {!s.ollama.reachable ? <Unavailable title="Ollama not reachable" reason={s.ollama.reason ?? "Start Ollama with the ollama serve command."} />
            : loaded.length === 0 ? <div className="empty"><Bot size={20} strokeWidth={1.4} /><b>No models loaded</b><p>{s.ollama.models.length} model(s) installed. Load one from Intelligence to see runtime memory and expiry.</p></div>
            : loaded.map((m) => (
              <div key={m.name} style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 0", borderBottom: "1px solid var(--border-soft)" }}>
                <span className="dot ok" /><span className="mono" style={{ fontSize: 12.5 }}>{m.name}</span>
                <span style={{ marginLeft: "auto", fontSize: 11.5, color: "var(--text2)" }}>{fmtBytes(m.size_vram_bytes ?? m.size_bytes)} in VRAM{m.expires_at ? ` - expires ${new Date(m.expires_at).toLocaleTimeString("en-GB", { hour12: false })}` : ""}</span>
                <button className="btn sm" onClick={() => onNavigate("intelligence", "models")}>Inspect</button>
              </div>))}
            <button className="btn" style={{ marginTop: 10 }} onClick={() => onNavigate("intelligence")}><Zap size={13} /> Open Intelligence - {s.ollama.models.length} installed</button>
          </Panel>

          <Panel title="Recent Events" icon={History} right={<button className="btn sm" onClick={() => onNavigate("activity")}>All events</button>}>
            {events.length === 0
              ? <div className="empty"><History size={20} strokeWidth={1.4} /><b>No events yet</b><p>Model loads, memory pressure, commits, container changes and charger events appear here as they happen.</p></div>
              : events.slice(0, 6).map((e) => (
                <div className="event-row" key={e.id} onClick={() => onSelectEvent(e)}>
                  <span className="t">{fmtClock(e.ts)}</span><SevDot severity={e.severity} />
                  <span className="tt">{e.title}</span><span className="dd">{e.detail}</span>
                </div>))}
          </Panel>
        </div>

        <div style={{ display: "grid", gap: 12, alignContent: "start" }}>
          <Panel title="Repositories" icon={GitBranch} right={<span className="chip">{s.repos.length} tracked</span>} pad={false}>
            {s.repos.length === 0
              ? <div className="empty"><GitBranch size={20} strokeWidth={1.4} /><b>No repositories configured</b><p>Add a parent directory in Settings, then scan. sudotop only reads git data - it never writes.</p></div>
              : s.repos.slice(0, 5).map((r) => (
                <div key={r.path} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 12px", borderBottom: "1px solid var(--border-soft)" }}>
                  <span style={{ fontSize: 13, fontWeight: 600 }}>{r.name}</span>
                  <span className="mono" style={{ fontSize: 11.5, color: "var(--text2)" }}>{r.branch ?? "(detached)"}</span>
                  <span style={{ marginLeft: "auto" }}>{r.dirty_count + r.staged_count + r.untracked_count > 0 ? <span className="chip warn">{r.dirty_count + r.staged_count + r.untracked_count} changed</span> : <span className="chip ok">clean</span>}</span>
                </div>))}
            <div style={{ padding: 10 }}><button className="btn sm" onClick={() => onNavigate("repositories")}>Open Repositories</button></div>
          </Panel>

          <Panel title="Containers" icon={Container} right={<span className="chip">{running.length} running</span>} pad={false}>
            {running.length === 0
              ? <div className="empty"><Container size={20} strokeWidth={1.4} /><b>No containers running</b><p>Docker and Apple Container are polled read-only. Start a container and it will appear here.</p></div>
              : running.slice(0, 5).map((c) => (
                <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 12px", borderBottom: "1px solid var(--border-soft)" }}>
                  <span className="dot ok" /><span className="mono" style={{ fontSize: 12.5 }}>{c.name}</span>
                  <span style={{ marginLeft: "auto", fontSize: 11.5, color: "var(--text2)" }}>{c.image}{c.uptime_secs ? ` - ${fmtUptime(c.uptime_secs)}` : ""}</span>
                </div>))}
            <div style={{ padding: 10 }}><button className="btn sm" onClick={() => onNavigate("containers")}>Open Containers</button></div>
          </Panel>

          <Panel title="Top Processes" icon={Layers} pad={false}>
            {top.length === 0 ? <div className="empty"><b>No process data</b><p>Process telemetry arrives with the next snapshot.</p></div>
            : <table className="tbl"><thead><tr><th>Process</th><th style={{ textAlign: "right" }}>CPU</th><th style={{ textAlign: "right" }}>Memory</th></tr></thead>
              <tbody>{top.map((p) => <tr key={p.pid} onClick={() => onNavigate("processes")}><td className="mono">{p.name}</td><td className="num" style={{ textAlign: "right" }}>{p.cpu_pct.toFixed(1)}%</td><td className="num" style={{ textAlign: "right" }}>{fmtBytes(p.rss_bytes)}</td></tr>)}</tbody></table>}
          </Panel>
        </div>
      </div>
    </div>
  );
}
