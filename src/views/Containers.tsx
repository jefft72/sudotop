import { useEffect, useState } from "react";
import { Boxes, Container, RefreshCw, ScrollText } from "lucide-react";
import type { ContainerInfo, ContainersStatus, Snapshot } from "../types";
import { Panel, NoBridge, Unavailable } from "../components/primitives";
import { api } from "../lib/api";
import { fmtBytes, fmtUptime } from "../lib/format";

export default function Containers({ snapshot: s }: { snapshot: Snapshot }) {
  const [status, setStatus] = useState<ContainersStatus>(s.containers);
  const [logs, setLogs] = useState<{ c: ContainerInfo; text: string } | null>(
    null,
  );
  const [selected, setSelected] = useState<string>();
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setStatus(s.containers);
  }, [s.containers]);

  async function refresh() {
    setLoading(true);
    const c = await api.getContainers();
    if (c) setStatus(c);
    setLoading(false);
  }
  async function showLogs(c: ContainerInfo) {
    setLogs({ c, text: "Loading..." });
    const text = await api.containerLogs(c.source, c.id);
    setLogs((prev) => (prev?.c === c ? { c, text } : prev));
  }

  useEffect(() => {
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLogs(null);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);
  const current = status.containers.find(
    (c) => c.source + ":" + c.id === selected,
  );
  const running = status.containers.filter(
    (c) => c.state === "running" || c.status.toLowerCase().includes("up"),
  );

  return (
    <div className="rise">
      <div className="view-head">
        <h1>Containers</h1>
        <p>
          Read-only - {running.length} running - {status.containers.length}{" "}
          total
        </p>
        <span style={{ marginLeft: "auto" }}>
          <button
            className="btn"
            onClick={() => void refresh()}
            disabled={!s.bridge || loading}
          >
            <RefreshCw size={13} /> {loading ? "Refreshing" : "Refresh"}
          </button>
        </span>
      </div>
      {!s.bridge && (
        <div style={{ marginBottom: 12 }}>
          <NoBridge />
        </div>
      )}

      <div className="two" style={{ marginBottom: 12 }}>
        <Panel title="Docker" icon={Container}>
          {status.docker_available ? (
            <p style={{ color: "var(--text2)", fontSize: 12, margin: 0 }}>
              Docker CLI available.
            </p>
          ) : (
            <Unavailable
              title="Docker unavailable"
              reason={
                status.docker_reason ??
                "Docker CLI not found or daemon unreachable."
              }
            />
          )}
        </Panel>
        <Panel title="Apple Container" icon={Boxes}>
          {status.apple_available ? (
            <p style={{ color: "var(--text2)", fontSize: 12, margin: 0 }}>
              Apple container CLI available.
            </p>
          ) : (
            <Unavailable
              title="Apple container unavailable"
              reason={
                status.apple_reason ?? "container CLI not found or not running."
              }
            />
          )}
        </Panel>
      </div>

      <Panel title="Containers" icon={Boxes}>
        {status.containers.length === 0 ? (
          <div className="empty">
            <b>No containers detected</b>Start a container with Docker or Apple
            Container and it will appear here.
          </div>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th>Name</th>
                <th>Image</th>
                <th>Source</th>
                <th>Status</th>
                <th>Uptime</th>
                <th>CPU</th>
                <th>Memory</th>
                <th>Ports</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {status.containers.map((c) => (
                <tr key={`${c.source}:${c.id}`}>
                  <td className="mono">
                    <button
                      className="link"
                      onClick={() => setSelected(c.source + ":" + c.id)}
                    >
                      {c.name}
                    </button>
                  </td>
                  <td className="mono">{c.image}</td>
                  <td className="num">{c.source}</td>
                  <td>
                    {c.state === "running" ||
                    c.status.toLowerCase().includes("up") ? (
                      <span className="chip ok">RUNNING</span>
                    ) : (
                      <span className="chip">{c.status}</span>
                    )}
                  </td>
                  <td className="num">{fmtUptime(c.uptime_secs)}</td>
                  <td className="num">
                    {c.cpu_pct === null || c.cpu_pct === undefined
                      ? "-"
                      : `${c.cpu_pct.toFixed(1)}%`}
                  </td>
                  <td className="num">{fmtBytes(c.memory_bytes)}</td>
                  <td className="num">{c.ports.join(", ") || "-"}</td>
                  <td>
                    <button className="btn sm" onClick={() => void showLogs(c)}>
                      <ScrollText size={12} /> Logs
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      {current && (
        <Panel
          title={current.name}
          right={
            <button className="btn sm" onClick={() => setSelected(undefined)}>
              Close
            </button>
          }
        >
          <dl className="kv">
            <dt>Container ID</dt>
            <dd>{current.id}</dd>
            <dt>CPU limit</dt>
            <dd>{current.cpu_limit ?? "Unreported"}</dd>
            <dt>Memory limit</dt>
            <dd>{fmtBytes(current.memory_limit)}</dd>
            <dt>Runtime</dt>
            <dd>{current.source}</dd>
            <dt>Image</dt>
            <dd>{current.image}</dd>
          </dl>
        </Panel>
      )}
      {running.some((c) => c.ports.length > 0) && (
        <Panel title="Published ports">
          {running.flatMap((c) =>
            c.ports.map((p) => (
              <div key={c.id + p} className="route">
                <b>{c.source}</b>
                <span>{p}</span>
                <b>{c.name}</b>
              </div>
            )),
          )}
        </Panel>
      )}
      <Panel title="Images" icon={Boxes}>
        {status.images.length === 0 ? (
          <div className="empty">
            <b>No images listed</b>Images appear when a runtime reports them.
          </div>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th>Image</th>
                <th>Source</th>
                <th>Size</th>
              </tr>
            </thead>
            <tbody>
              {status.images.map((im, i) => (
                <tr key={`${im.source}:${im.name}:${i}`}>
                  <td className="mono">{im.name}</td>
                  <td className="num">{im.source}</td>
                  <td className="num">{fmtBytes(im.size_bytes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      {logs && (
        <div className="modal-overlay" onClick={() => setLogs(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "12px 14px",
                borderBottom: "1px solid var(--border)",
              }}
            >
              <b className="mono" style={{ fontSize: 13 }}>
                {logs.c.name} - logs
              </b>
              <button className="btn sm" onClick={() => setLogs(null)}>
                Close
              </button>
            </div>
            <pre className="log">{logs.text || "No recent log lines"}</pre>
          </div>
        </div>
      )}
    </div>
  );
}
