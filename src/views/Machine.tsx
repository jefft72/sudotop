import { useEffect, useMemo, useRef, useState } from "react";
import {
  BatteryCharging,
  BatteryMedium,
  Cpu,
  Gauge,
  HardDrive,
  MemoryStick,
  Monitor,
  Network,
  Zap,
} from "lucide-react";
import type { HistorySample, ProcessInfo, Snapshot } from "../types";
import { Panel, Unavailable, Meter } from "../components/primitives";
import {
  clamp,
  fmtBytes,
  fmtNum,
  fmtPct,
  fmtRate,
  fmtUptime,
} from "../lib/format";

type SortKey = "cpu_pct" | "rss_bytes" | "name" | "pid";

function CoreCell({
  index,
  pct,
  history,
}: {
  history: HistorySample[];
  index: number;
  pct: number;
}) {
  const lit = Math.round((clamp(pct) / 100) * 10);
  return (
    <div className="core" title={`Core ${index}: ${pct.toFixed(1)}%`}>
      <div className="cid">C{String(index).padStart(2, "0")}</div>
      <div className="segs">
        {Array.from({ length: 10 }, (_, i) => (
          <i
            key={i}
            className={
              i < lit ? (pct >= 90 ? "crit" : pct >= 70 ? "warn" : "on") : ""
            }
          />
        ))}
      </div>
      <div className="cv num">{pct.toFixed(0)}%</div>
      <svg
        width="100%"
        height="26"
        viewBox="0 0 90 26"
        preserveAspectRatio="none"
      >
        {history
          .slice(-30)
          .reverse()
          .map((h, i) =>
            h.cores[index] == null ? null : (
              <rect
                key={h.ts}
                x={87 - i * 3}
                width={2}
                y={25 - h.cores[index] * 0.24}
                height={1 + h.cores[index] * 0.24}
                fill="#64899d"
              />
            ),
          )}
      </svg>
    </div>
  );
}

export default function Machine({
  snapshot: s,
  focus,
  history,
}: {
  history: HistorySample[];
  snapshot: Snapshot;
  focus?: string;
}) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("cpu_pct");
  const [desc, setDesc] = useState(true);
  const [selected, setSelected] = useState<ProcessInfo | null>(null);
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});

  useEffect(() => {
    if (focus && sectionRefs.current[focus]) {
      sectionRefs.current[focus]?.scrollIntoView({
        behavior: s.settings.reduce_motion ? "auto" : "smooth",
        block: "start",
      });
    }
  }, [focus]);

  const mem = s.memory;
  const memPct = mem.total_bytes
    ? (mem.used_bytes / mem.total_bytes) * 100
    : null;
  const busy = s.cpu_pct ?? 0;

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? s.processes.filter(
          (p) => p.name.toLowerCase().includes(q) || String(p.pid).includes(q),
        )
      : s.processes;
    return [...filtered].sort((a, b) => {
      const va = a[sort],
        vb = b[sort];
      const cmp =
        typeof va === "string"
          ? va.localeCompare(vb as string)
          : (va as number) - (vb as number);
      return desc ? -cmp : cmp;
    });
  }, [s.processes, query, sort, desc]);

  const toggleSort = (k: SortKey) => {
    if (sort === k) setDesc(!desc);
    else {
      setSort(k);
      setDesc(true);
    }
  };
  const arrow = (k: SortKey) => (sort === k ? (desc ? " v" : " ^") : "");

  const hw = s.hardware;

  return (
    <div className="rise">
      <div className="view-head">
        <h1>Machine</h1>
        <p>
          {hw.cpu_brand ?? "Hardware unavailable"} - {hw.cpu_cores ?? "-"}{" "}
          logical cores - {fmtBytes(hw.memory_bytes)} unified memory
        </p>
        <span style={{ marginLeft: "auto" }} className="chip">
          {hw.os_version ?? "macOS"}
        </span>
      </div>

      {!s.bridge && (
        <div style={{ marginBottom: 12 }}>
          <Unavailable
            title="Native bridge unavailable"
            reason="Machine telemetry is collected by the Rust core. Launch with npm run tauri:dev."
          />
        </div>
      )}

      <div
        className="three"
        style={{
          display: "grid",
          gridTemplateColumns: "1.35fr 1fr 1fr",
          gap: 12,
        }}
      >
        <Panel
          title="Processor"
          icon={Cpu}
          right={<span className="chip">{fmtPct(s.cpu_pct, 1)} busy</span>}
        >
          <div
            ref={(el) => {
              sectionRefs.current.cpu = el;
            }}
          />
          <div
            style={{
              display: "flex",
              gap: 18,
              marginBottom: 12,
              flexWrap: "wrap",
            }}
          >
            <div>
              <div className="mono" style={{ fontSize: 22 }}>
                {fmtPct(s.cpu_pct, 1)}
              </div>
              <div style={{ fontSize: 11, color: "var(--text2)" }}>
                UTILIZATION
              </div>
            </div>
            <div>
              <div className="mono" style={{ fontSize: 22 }}>
                {fmtPct(s.cpu_user)}
              </div>
              <div style={{ fontSize: 11, color: "var(--text2)" }}>USER</div>
            </div>
            <div>
              <div className="mono" style={{ fontSize: 22 }}>
                {fmtPct(s.cpu_sys)}
              </div>
              <div style={{ fontSize: 11, color: "var(--text2)" }}>SYSTEM</div>
            </div>
            <div>
              <div className="mono" style={{ fontSize: 22 }}>
                {fmtPct(s.cpu_idle)}
              </div>
              <div style={{ fontSize: 11, color: "var(--text2)" }}>IDLE</div>
            </div>
            <div>
              <div className="mono" style={{ fontSize: 22 }}>
                {hw.load_1?.toFixed(2) ?? "-"}
              </div>
              <div style={{ fontSize: 11, color: "var(--text2)" }}>LOAD 1M</div>
            </div>
          </div>
          <Meter pct={busy} />
          <p
            style={{
              fontSize: 11.5,
              color: "var(--text3)",
              margin: "10px 0 0",
            }}
          >
            Cores are ordered by logical index. Each trace shows the last 30
            readings.
          </p>
        </Panel>

        <Panel
          title="Memory"
          icon={MemoryStick}
          right={<span className="chip">{mem.pressure}</span>}
        >
          <div
            ref={(el) => {
              sectionRefs.current.memory = el;
            }}
          />
          <div style={{ display: "flex", gap: 18, flexWrap: "wrap" }}>
            <div>
              <div className="mono" style={{ fontSize: 22 }}>
                {fmtPct(memPct)}
              </div>
              <div style={{ fontSize: 11, color: "var(--text2)" }}>USED</div>
            </div>
            <div>
              <div className="mono" style={{ fontSize: 22 }}>
                {fmtBytes(mem.used_bytes)}
              </div>
              <div style={{ fontSize: 11, color: "var(--text2)" }}>
                OF {fmtBytes(mem.total_bytes)}
              </div>
            </div>
          </div>
          <div style={{ marginTop: 10 }}>
            <div
              style={{
                display: "flex",
                height: 8,
                borderRadius: 2,
                overflow: "hidden",
                background: "var(--surface3)",
              }}
            >
              <i
                style={{
                  width: `${mem.total_bytes ? (mem.wired_bytes / mem.total_bytes) * 100 : 0}%`,
                  background: "#56C7F5",
                }}
              />
              <i
                style={{
                  width: `${mem.total_bytes ? (mem.active_bytes / mem.total_bytes) * 100 : 0}%`,
                  background: "#9FB2C2",
                }}
              />
              <i
                style={{
                  width: `${mem.total_bytes ? (mem.inactive_bytes / mem.total_bytes) * 100 : 0}%`,
                  background: "#46525F",
                }}
              />
              <i
                style={{
                  width: `${mem.total_bytes ? (mem.compressed_bytes / mem.total_bytes) * 100 : 0}%`,
                  background: "#FFB454",
                }}
              />
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "5px 14px",
                marginTop: 10,
                fontSize: 12,
              }}
            >
              <span>
                Active <b className="num">{fmtBytes(mem.active_bytes)}</b>
              </span>
              <span>
                Inactive <b className="num">{fmtBytes(mem.inactive_bytes)}</b>
              </span>
              <span>
                Wired <b className="num">{fmtBytes(mem.wired_bytes)}</b>
              </span>
              <span>
                Compressed{" "}
                <b className="num">{fmtBytes(mem.compressed_bytes)}</b>
              </span>
              <span>
                Free <b className="num">{fmtBytes(mem.free_bytes)}</b>
              </span>
              <span>
                Swap{" "}
                <b className="num">
                  {fmtBytes(mem.swap_used_bytes)} /{" "}
                  {fmtBytes(mem.swap_total_bytes)}
                </b>
              </span>
            </div>
          </div>
        </Panel>

        <Panel
          title="Battery"
          icon={
            s.battery.state === "charging" ? BatteryCharging : BatteryMedium
          }
          right={<span className="chip">{s.battery.state}</span>}
        >
          <div
            ref={(el) => {
              sectionRefs.current.battery = el;
            }}
          />
          {!s.battery.available ? (
            <Unavailable
              title="Battery data unavailable"
              reason={
                s.battery.reason ??
                "No battery detected or pmset returned no data."
              }
            />
          ) : (
            <>
              <div style={{ display: "flex", gap: 18, flexWrap: "wrap" }}>
                <div>
                  <div className="mono" style={{ fontSize: 22 }}>
                    {fmtPct(s.battery.percent)}
                  </div>
                  <div style={{ fontSize: 11, color: "var(--text2)" }}>
                    CHARGE
                  </div>
                </div>
                <div>
                  <div className="mono" style={{ fontSize: 22 }}>
                    {s.battery.remaining_minutes != null
                      ? `${s.battery.remaining_minutes}m`
                      : "-"}
                  </div>
                  <div style={{ fontSize: 11, color: "var(--text2)" }}>
                    REMAINING
                  </div>
                </div>
              </div>
              <Meter pct={s.battery.percent} />
              <div className="kv" style={{ marginTop: 10 }}>
                <span>Source</span>
                <b>{s.battery.source || "Unknown"}</b>
                <span>Health</span>
                <b>{fmtPct(s.battery.health_percent)}</b>
                <span>Cycles</span>
                <b className="num">{fmtNum(s.battery.cycle_count)}</b>
                <span>Condition</span>
                <b>{s.battery.condition ?? "-"}</b>
              </div>
            </>
          )}
        </Panel>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1.35fr 1fr 1fr",
          gap: 12,
          marginTop: 12,
        }}
        className="three"
      >
        <Panel
          title="CPU Cores"
          icon={Cpu}
          right={<span className="chip">{s.cores.length} logical cores</span>}
          pad={false}
        >
          {s.cores.length === 0 ? (
            <div className="empty">
              <Cpu size={20} strokeWidth={1.4} />
              <b>Per-core data not yet available</b>
              <p>Per-core sampling arrives with the next native snapshot.</p>
            </div>
          ) : (
            <div className="core-grid" style={{ padding: 12 }}>
              {s.cores.map((v, i) => (
                <CoreCell key={i} index={i} pct={v} history={history} />
              ))}
            </div>
          )}
        </Panel>

        <Panel title="Disk and Network" icon={HardDrive}>
          <div
            ref={(el) => {
              sectionRefs.current.disk = el;
              sectionRefs.current.network = el;
            }}
          />
          <div className="kv">
            <span>Available SSD</span>
            <b>
              {fmtBytes(hw.disk_free)} / {fmtBytes(hw.disk_total)}
            </b>
            <span>Disk read</span>
            <b className="num">{fmtRate(s.disk_read_bps)}</b>
            <span>Disk write</span>
            <b className="num">{fmtRate(s.disk_write_bps)}</b>
            <span>Network down</span>
            <b className="num">{fmtRate(s.net_in_bps)}</b>
            <span>Network up</span>
            <b className="num">{fmtRate(s.net_out_bps)}</b>
            <span>Processes</span>
            <b className="num">{fmtNum(s.process_count)}</b>
            <span>Uptime</span>
            <b>{fmtUptime(hw.uptime_secs)}</b>
          </div>
          <p
            style={{
              fontSize: 11.5,
              color: "var(--text3)",
              margin: "10px 0 0",
              display: "flex",
              gap: 6,
            }}
          >
            <Network size={13} /> Network totals cover Ethernet and Wi-Fi. Disk
            rates combine block devices.
          </p>
        </Panel>

        <div style={{ display: "grid", gap: 12, alignContent: "start" }}>
          <Panel title="GPU" icon={Gauge}>
            <div
              ref={(el) => {
                sectionRefs.current.gpu = el;
              }}
            />
            {s.gpu ? (
              <>
                <div className="num" style={{ fontSize: 22, marginBottom: 10 }}>
                  {fmtPct(s.gpu.utilization, 1)}
                </div>
                <Meter pct={s.gpu.utilization} />
                <div className="kv" style={{ marginTop: 12 }}>
                  <span>Renderer</span>
                  <b>{fmtPct(s.gpu.renderer)}</b>
                  <span>Tiler</span>
                  <b>{fmtPct(s.gpu.tiler)}</b>
                </div>
              </>
            ) : (
              <Unavailable
                title="GPU utilization unavailable"
                reason="No utilization counters from the graphics driver."
              />
            )}
          </Panel>
          <Panel title="Power and Thermal" icon={Zap}>
            <div className="kv">
              <span>Thermal state</span>
              <b>{hw.thermal ?? "-"}</b>
              <span>Power source</span>
              <b>{s.battery.source || "-"}</b>
            </div>
            <p className="hint">
              Package wattage is unavailable without additional access.
            </p>
          </Panel>
        </div>
      </div>

      <div style={{ marginTop: 12 }}>
        <Panel
          title="Top Processes"
          icon={Monitor}
          right={
            <input
              className="input"
              placeholder="Filter by name or PID"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              style={{ width: 220 }}
            />
          }
          pad={false}
        >
          <table className="tbl">
            <thead>
              <tr>
                <th
                  style={{ cursor: "pointer" }}
                  onClick={() => toggleSort("pid")}
                >
                  PID{arrow("pid")}
                </th>
                <th
                  style={{ cursor: "pointer" }}
                  onClick={() => toggleSort("name")}
                >
                  Process{arrow("name")}
                </th>
                <th
                  style={{ textAlign: "right", cursor: "pointer" }}
                  onClick={() => toggleSort("cpu_pct")}
                >
                  CPU{arrow("cpu_pct")}
                </th>
                <th
                  style={{ textAlign: "right", cursor: "pointer" }}
                  onClick={() => toggleSort("rss_bytes")}
                >
                  Memory{arrow("rss_bytes")}
                </th>
                <th>Elapsed</th>
                <th>State</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 20).map((p) => (
                <tr key={p.pid} onClick={() => setSelected(p)}>
                  <td className="mono">{p.pid}</td>
                  <td className="mono">{p.name}</td>
                  <td className="num" style={{ textAlign: "right" }}>
                    {p.cpu_pct.toFixed(1)}%
                  </td>
                  <td className="num" style={{ textAlign: "right" }}>
                    {fmtBytes(p.rss_bytes)}
                  </td>
                  <td className="mono">{p.elapsed}</td>
                  <td className="mono">{p.state}</td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    style={{ padding: 16, color: "var(--text2)" }}
                  >
                    No processes match.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Panel>
      </div>

      {selected && (
        <div className="modal-overlay" onClick={() => setSelected(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                marginBottom: 12,
              }}
            >
              <b className="mono" style={{ fontSize: 15 }}>
                {selected.name}
              </b>
              <span className="chip" style={{ marginLeft: 10 }}>
                PID {selected.pid}
              </span>
              <button
                className="btn sm"
                style={{ marginLeft: "auto" }}
                onClick={() => setSelected(null)}
              >
                Close
              </button>
            </div>
            <div className="kv">
              <span>Parent PID</span>
              <b className="num">{selected.ppid}</b>
              <span>CPU</span>
              <b className="num">{selected.cpu_pct.toFixed(1)}%</b>
              <span>Resident memory</span>
              <b className="num">{fmtBytes(selected.rss_bytes)}</b>
              <span>Elapsed</span>
              <b className="mono">{selected.elapsed}</b>
              <span>State</span>
              <b className="mono">{selected.state}</b>
            </div>
            <p
              style={{
                fontSize: 11.5,
                color: "var(--text3)",
                margin: "12px 0 0",
              }}
            >
              Read-only inspector. sudotop never signals or terminates
              processes.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
