import { useEffect, useState } from "react";
import { Boxes, Container, RefreshCw, ScrollText } from "lucide-react";
import type { ContainerInfo, ContainersStatus, Snapshot } from "../types";
import { Panel, NoBridge, Unavailable } from "../components/primitives";
import { api } from "../lib/api";
import { fmtBytes, fmtUptime } from "../lib/format";

export default function Containers({ snapshot: s }: { snapshot: Snapshot }) {
  const [status, setStatus] = useState<ContainersStatus>(s.containers);
  const [logs, setLogs] = useState<{ c: ContainerInfo; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => { setStatus(s.containers); }, [s.containers]);

  async function refresh() {
    setLoading(true);
    const c = await api.getContainers();
    if (c) setStatus(c);
    setLoading(false);
  }
  async function showLogs(c: ContainerInfo) {
    setLogs({ c, text: "Loading..." });
    setLogs({ c, text: await api.containerLogs(c.source, c.id) });
  }

  const running = status.containers.filter((c) => c.state === "running" || c.status.toLowerCase().includes("up"));

  return (
    <div className="rise">
      <div className="view-head">
        <h1>Containers</h1>
        <p>Read-only - {running.length} running - {status.containers.length} total - sudotop never starts, stops, or deletes containers</p>
        <span style={{ marginLeft: "auto" }}><button className="btn" onClick={() => void refresh()} disabled={loading}><RefreshCw size={13} /> {loading ? "Refreshing" : "Refresh"}</button></span>
      </div>
      {!s.bridge && <div style={{ marginBottom: 12 }}><NoBridge /></div>}

      <div className="two" style={{ marginBottom: 12 }}>
        <Panel title="Docker" icon={Container}>
          {status.docker_available ? <p style={{ color: "var(--text2)", fontSize: 12, margin: 0 }}>Docker CLI available.</p>
            : <Unavailable title="Docker unavailable" reason={status.docker_reason ?? "Docker CLI not found or daemon unreachable."} />}
        </Panel>
        <Panel title="Apple Container" icon={Boxes}>
          {status.apple_available ? <p style={{ color: "var(--text2)", fontSize: 12, margin: 0 }}>Apple container CLI available.</p>
            : <Unavailable title="Apple container unavailable" reason={status.apple_reason ?? "container CLI not found or not running."} />}
        </Panel>
      </div>

      <Panel title="Containers" icon={Boxes}>
        {status.containers.length === 0 ? <div className="empty"><b>No containers detected</b>Start a container with Docker or Apple Container and it will appear here.</div> : (
          <table className="tbl"><thead><tr><th>Name</th><th>Image</th><th>Source</th><th>Status</th><th>Uptime</th><th>CPU</th><th>Memory</th><th>Ports</th><th></th></tr></thead>
          <tbody>{status.containers.map((c) => (
            <tr key={`${c.source}:${c.id}`}>
              <td className="mono">{c.name}</td><td className="mono">{c.image}</td><td className="num">{c.source}</td>
              <td>{c.state === "running" || c.status.toLowerCase().includes("up") ? <span className="chip ok">RUNNING</span> : <span className="chip">{c.status}</span>}</td>
              <td className="num">{fmtUptime(c.uptime_secs)}</td>
              <td className="num">{c.cpu_pct === null || c.cpu_pct === undefined ? "-" : `${c.cpu_pct.toFixed(1)}%`}</td>
              <td className="num">{fmtBytes(c.memory_bytes)}</td>
              <td className="num">{c.ports.join(", ") || "-"}</td>
              <td><button className="btn sm" onClick={() => void showLogs(c)}><ScrollText size={12} /> Logs</button></td>
            </tr>
          ))}</tbody></table>
        )}
      </Panel>

      <Panel title="Images" icon={Boxes}>
        {status.images.length === 0 ? <div className="empty"><b>No images listed</b>Images appear when a runtime reports them.</div> : (
          <table className="tbl"><thead><tr><th>Image</th><th>Source</th><th>Size</th></tr></thead>
          <tbody>{status.images.map((im, i) => <tr key={`${im.source}:${im.name}:${i}`}><td className="mono">{im.name}</td><td className="num">{im.source}</td><td className="num">{fmtBytes(im.size_bytes)}</td></tr>)}</tbody></table>
        )}
      </Panel>

      {logs && (
        <div className="modal-overlay" onClick={() => setLogs(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 14px", borderBottom: "1px solid var(--border)" }}>
              <b className="mono" style={{ fontSize: 13 }}>{logs.c.name} - logs</b>
              <button className="btn sm" onClick={() => setLogs(null)}>Close</button>
            </div>
            <pre className="log">{logs.text}</pre>
          </div>
        </div>
      )}
    </div>
  );
}
