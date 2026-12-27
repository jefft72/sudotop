import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity as ActivityIcon,
  Boxes,
  Cpu,
  Gauge,
  GitBranch,
  LayoutDashboard,
  ListTree,
  MemoryStick,
  PanelLeftClose,
  PanelLeftOpen,
  Server,
  Settings as SettingsIcon,
  Search,
  Zap,
} from "lucide-react";
import { Logomark } from "./components/primitives";
import { CommandPalette } from "./components/CommandPalette";
import type { AppCommand } from "./lib/commands";
import { api, hasNativeBridge } from "./lib/api";
import { fmtPct } from "./lib/format";
import type { ActivityEvent, HistorySample, Snapshot, ViewId } from "./types";
import Overview from "./views/Overview";
import Machine from "./views/Machine";
import { useCodingSuite } from "./bench/useCodingSuite";
import Intelligence from "./views/Intelligence";
import Repositories from "./views/Repositories";
import Containers from "./views/Containers";
import Processes from "./views/Processes";
import Infrastructure from "./views/Infrastructure";
import Activity from "./views/Activity";
import Settings from "./views/Settings";

const NAV: { id: ViewId; label: string; icon: typeof Gauge }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "machine", label: "Machine", icon: Cpu },
  { id: "intelligence", label: "Intelligence", icon: Zap },
  { id: "repositories", label: "Repositories", icon: GitBranch },
  { id: "containers", label: "Containers", icon: Boxes },
  { id: "processes", label: "Processes", icon: ListTree },
  { id: "infrastructure", label: "Infrastructure", icon: Server },
  { id: "activity", label: "Activity", icon: ActivityIcon },
  { id: "settings", label: "Settings", icon: SettingsIcon },
];

const CRUMBS: Record<ViewId, string> = {
  overview: "System Overview",
  machine: "Machine Telemetry",
  intelligence: "AI Operations",
  repositories: "Local Git Workspace",
  containers: "Containers & Images",
  processes: "Process Monitor",
  infrastructure: "Infrastructure",
  activity: "Unified Event Stream",
  settings: "Preferences",
};

const emptySnapshot = (): Snapshot => ({
  ts: 0,
  bridge: false,
  hardware: {
    cpu_brand: null,
    cpu_cores: null,
    memory_bytes: null,
    uptime_secs: null,
    load_1: null,
    load_5: null,
    load_15: null,
    os_version: null,
    available: false,
  },
  cpu_pct: null,
  cpu_user: null,
  cpu_sys: null,
  cpu_idle: null,
  cores: [],
  memory: {
    total_bytes: 0,
    used_bytes: 0,
    free_bytes: 0,
    wired_bytes: 0,
    active_bytes: 0,
    inactive_bytes: 0,
    compressed_bytes: 0,
    swap_used_bytes: 0,
    swap_total_bytes: 0,
    pressure: "unknown",
    page_size: 4096,
    available: false,
  },
  disk_read_bps: null,
  disk_write_bps: null,
  net_in_bps: null,
  net_out_bps: null,
  battery: {
    percent: null,
    state: "unknown",
    source: "",
    remaining_minutes: null,
    health_percent: null,
    cycle_count: null,
    condition: null,
    available: false,
  },
  processes: [],
  process_count: null,
  ollama: {
    reachable: false,
    url: "http://127.0.0.1:11434",
    version: null,
    models: [],
    loaded: [],
    reason: "Native bridge unavailable",
    latency_ms: null,
  },
  containers: {
    docker_available: false,
    apple_available: false,
    containers: [],
    images: [],
  },
  repos: [],
  settings: {
    workspace_name: "Local",
    poll_secs: 2,
    ollama_url: "http://127.0.0.1:11434",
    repo_roots: [],
    reduce_motion: false,
  },
});

export default function App() {
  const [view, setView] = useState<ViewId>("overview");
  const [focus, setFocus] = useState<string | undefined>(undefined);
  const [focusTs, setFocusTs] = useState<number | undefined>(undefined);
  const [snapshot, setSnapshot] = useState<Snapshot>(emptySnapshot);
  const [history, setHistory] = useState<HistorySample[]>([]);
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [rangeSecs, setRangeSecs] = useState(1800);
  const [palette, setPalette] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [clock, setClock] = useState(() => new Date());
  const coding = useCodingSuite();
  const [warning, setWarning] = useState("");
  const pending = useRef(false);
  const range = useRef(rangeSecs);
  range.current = rangeSecs;

  const refreshSnapshot = useCallback(async () => {
    if (pending.current || !hasNativeBridge()) return;
    pending.current = true;
    try {
      const snap = await api.getSnapshot();
      if (!snap) throw new Error("No samples received");
      setSnapshot(snap);
      const secs = range.current;
      const [h, ev] = await Promise.all([
        api.getHistory(secs),
        api.getEvents(secs),
      ]);
      if (secs === range.current) {
        setHistory(h);
        setEvents(ev);
      }
      setWarning("");
    } catch (e) {
      setWarning(String(e));
    } finally {
      pending.current = false;
    }
  }, []);

  useEffect(() => {
    let active = true,
      iteration = 0;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      clearTimeout(timer);
      const id = ++iteration;
      await refreshSnapshot();
      if (active && id === iteration)
        timer = setTimeout(
          poll,
          1000 * (document.hidden ? 10 : snapshot.settings.poll_secs),
        );
    }
    if (hasNativeBridge()) void poll();
    const changed = () => {
      if (!document.hidden) void poll();
    };
    document.addEventListener("visibilitychange", changed);
    return () => {
      active = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", changed);
    };
  }, [refreshSnapshot, snapshot.settings.poll_secs, rangeSecs]);

  useEffect(() => {
    if (!focus) document.querySelector(".main")?.scrollTo(0, 0);
  }, [view, focus]);

  useEffect(() => {
    const t = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const navigate = useCallback(
    (v: ViewId, f?: string) => {
      setFocusTs(undefined);
      setView(v);
      setFocus(
        f ??
          (v === "intelligence" && coding.progress ? "benchmark" : undefined),
      );
    },
    [coding.progress],
  );

  const runCommand = useCallback(
    (cmd: AppCommand) => {
      setPalette(false);
      navigate(cmd.view, cmd.focus);
    },
    [navigate],
  );

  const selectEvent = useCallback((ev: ActivityEvent) => {
    setFocusTs(ev.ts);
    document.querySelector(".main")?.scrollTo(0, 0);
    setView("overview");
    setFocus(undefined);
  }, []);

  const runningContainers = snapshot.containers.containers.filter(
    (c) => c.state === "running",
  ).length;
  const dirtyRepos = snapshot.repos.filter(
    (r) => r.dirty_count + r.staged_count + r.untracked_count > 0,
  ).length;
  const loadedModels = snapshot.ollama.loaded.length;

  const badge = (id: ViewId): { n: number; hot?: boolean } | undefined => {
    if (id === "containers" && runningContainers)
      return { n: runningContainers };
    if (id === "repositories" && dirtyRepos)
      return { n: dirtyRepos, hot: true };
    if (id === "intelligence" && coding.progress)
      return { n: coding.progress.index + 1, hot: true };
    if (id === "intelligence" && loadedModels) return { n: loadedModels };
    if (id === "processes" && snapshot.process_count)
      return { n: snapshot.process_count };
    return undefined;
  };

  const connected = snapshot.bridge;
  const clockStr = clock.toLocaleTimeString("en-GB", { hour12: false });
  const dateStr = clock.toLocaleDateString("en-GB", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });

  return (
    <div className={snapshot.settings.reduce_motion ? "app reduced" : "app"}>
      <header
        className={hasNativeBridge() ? "topbar native" : "topbar"}
        data-tauri-drag-region
      >
        <div className="brand">
          <Logomark size={22} />
          <span className="brand-name">sudotop</span>
        </div>
        <div className="workspace" title={snapshot.settings.workspace_name}>
          {snapshot.settings.workspace_name}
        </div>
        <nav className="crumb" aria-label="Breadcrumb">
          <span>/</span>
          <b>{CRUMBS[view]}</b>
          {focus && (
            <>
              <span>/</span>
              <span>{focus}</span>
            </>
          )}
        </nav>
        <button
          className="cmd-trigger"
          onClick={() => setPalette(true)}
          aria-label="Open command palette"
        >
          <Search size={14} /> Search commands
          <kbd>⌘K</kbd>
        </button>
        <div className="top-right">
          <span className="clock">
            {dateStr} {clockStr}
          </span>
          <span className={`dot ${connected ? "ok" : "crit"}`} />
          <span className="conn">
            {connected ? "Live" : hasNativeBridge() ? "Connecting" : "Preview"}
          </span>
          <button
            className="rail-toggle"
            onClick={() => setCollapsed((c) => !c)}
            aria-label="Toggle navigation"
          >
            {collapsed ? (
              <PanelLeftOpen size={14} />
            ) : (
              <PanelLeftClose size={14} />
            )}
          </button>
        </div>
      </header>

      <div className="body">
        <aside className={`rail ${collapsed ? "collapsed" : ""}`}>
          {NAV.map(({ id, label, icon: Icon }) => {
            const b = badge(id);
            return (
              <button
                key={id}
                className={`rail-btn ${view === id ? "active" : ""}`}
                onClick={() => navigate(id)}
                aria-current={view === id ? "page" : undefined}
                aria-label={collapsed ? label : undefined}
                title={collapsed ? label : undefined}
              >
                <Icon size={15} />
                {!collapsed && <span>{label}</span>}
                {!collapsed && b && (
                  <span className={`badge ${b.hot ? "hot" : ""}`}>{b.n}</span>
                )}
              </button>
            );
          })}
          <div className="rail-foot">
            <div className="rail-btn" style={{ cursor: "default" }}>
              <MemoryStick size={15} />
              {!collapsed && (
                <span className="mono" style={{ fontSize: 11.5 }}>
                  {fmtPct(
                    snapshot.memory.total_bytes
                      ? (snapshot.memory.used_bytes /
                          snapshot.memory.total_bytes) *
                          100
                      : null,
                  )}{" "}
                  RAM
                </span>
              )}
            </div>
          </div>
        </aside>

        <main className="main">
          {warning && (
            <p className="warning" role="alert">
              Sampling paused · {warning} · retrying
            </p>
          )}
          {view === "overview" && (
            <Overview
              snapshot={snapshot}
              history={history}
              events={events}
              rangeSecs={rangeSecs}
              onRange={setRangeSecs}
              onNavigate={navigate}
              onSelectEvent={selectEvent}
              focusTs={focusTs}
              onClearFocus={() => setFocusTs(undefined)}
              power={focus === "power"}
            />
          )}
          {view === "machine" && (
            <Machine snapshot={snapshot} history={history} focus={focus} />
          )}
          {view === "intelligence" && (
            <Intelligence
              snapshot={snapshot}
              history={history}
              focus={focus}
              coding={coding}
              onFocus={setFocus}
            />
          )}
          {view === "repositories" && <Repositories snapshot={snapshot} />}
          {view === "containers" && <Containers snapshot={snapshot} />}
          {view === "processes" && <Processes snapshot={snapshot} />}
          {view === "infrastructure" && <Infrastructure snapshot={snapshot} />}
          {view === "activity" && (
            <Activity
              events={events}
              rangeSecs={rangeSecs}
              onRange={setRangeSecs}
              onSelectEvent={selectEvent}
            />
          )}
          {view === "settings" && (
            <Settings
              snapshot={snapshot}
              onSaved={() => void refreshSnapshot()}
            />
          )}
        </main>
      </div>

      <footer className="statusbar">
        {connected ? (
          <>
            <span className="dot ok" /> CONNECTED
          </>
        ) : (
          <>
            <span className="dot" /> PREVIEW
          </>
        )}
        <span className="sep" />
        <span>CPU {fmtPct(snapshot.cpu_pct, 1)}</span>
        <span>MEM {snapshot.memory.pressure.toUpperCase()}</span>
        <span>PROCS {snapshot.process_count ?? "-"}</span>
        <span className="sep" />
        <span>SAMPLE {snapshot.settings.poll_secs}s</span>
        <span>OLLAMA {snapshot.ollama.reachable ? "OK" : "OFFLINE"}</span>
        <span>CONTAINERS {runningContainers} RUN</span>
        <span className="right">
          <span>GPU {fmtPct(snapshot.gpu?.utilization)}</span>
          <span>{snapshot.hardware.thermal ?? "THERMAL N/A"}</span>
          <span>{snapshot.hardware.cpu_brand ?? "HARDWARE UNKNOWN"}</span>
          {coding.progress ? (
            <button
              className="warning"
              onClick={coding.stop}
              disabled={coding.stopping}
            >
              {coding.stopping ? "Stopping…" : "Stop benchmark"}
            </button>
          ) : (
            <span>⌘K COMMAND</span>
          )}
          <span>ESC CLOSE</span>
        </span>
      </footer>

      <CommandPalette
        open={palette}
        onClose={() => setPalette(false)}
        onRun={runCommand}
      />
    </div>
  );
}
