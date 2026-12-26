import { useEffect, useMemo, useState } from "react";
import { ListTree, Search } from "lucide-react";
import type { ProcessInfo, Snapshot } from "../types";
import { Panel, NoBridge } from "../components/primitives";
import { fmtBytes, fmtNum, fmtPct } from "../lib/format";

type SortKey =
  "pid" | "ppid" | "name" | "cpu_pct" | "rss_bytes" | "elapsed" | "state";

export default function Processes({ snapshot: s }: { snapshot: Snapshot }) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("cpu_pct");
  const [desc, setDesc] = useState(true);
  const [selection, setSelected] = useState<ProcessInfo | null>(null);
  const selected =
    selection &&
    s.processes.find(
      (p) => p.pid === selection.pid && p.name === selection.name,
    );
  useEffect(() => {
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelected(null);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? s.processes.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            String(p.pid).includes(q) ||
            String(p.ppid).includes(q),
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

  const toggle = (k: SortKey) => {
    if (sort === k) setDesc(!desc);
    else {
      setSort(k);
      setDesc(true);
    }
  };
  const arrow = (k: SortKey) => (sort === k ? (desc ? " ↓" : " ↑") : "");
  const totalRss = rows.reduce((a, p) => a + p.rss_bytes, 0);

  return (
    <div className="rise">
      <div className="view-head">
        <h1>Processes</h1>
        <p>
          {s.process_count ?? s.processes.length} processes sampled ·{" "}
          {fmtBytes(totalRss)} resident in view
        </p>
        <span style={{ marginLeft: "auto", position: "relative" }}>
          <Search
            size={13}
            style={{
              position: "absolute",
              left: 8,
              top: 8,
              color: "var(--text3)",
            }}
          />
          <input
            className="input"
            placeholder="Search name or PID"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ width: 220, paddingLeft: 26 }}
          />
        </span>
      </div>
      {!s.bridge && (
        <div style={{ marginBottom: 12 }}>
          <NoBridge />
        </div>
      )}

      <Panel
        title="All sampled processes"
        icon={ListTree}
        right={
          <span
            className="mono"
            style={{ fontSize: 11, color: "var(--text3)" }}
          >
            {fmtNum(rows.length)} SHOWN
          </span>
        }
        pad={false}
      >
        {rows.length === 0 ? (
          <div className="empty">
            <b>No processes match</b>Adjust the search query.
          </div>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th onClick={() => toggle("pid")}>PID{arrow("pid")}</th>
                <th onClick={() => toggle("ppid")}>PPID{arrow("ppid")}</th>
                <th onClick={() => toggle("name")}>Name{arrow("name")}</th>
                <th onClick={() => toggle("cpu_pct")}>CPU{arrow("cpu_pct")}</th>
                <th onClick={() => toggle("rss_bytes")}>
                  Memory{arrow("rss_bytes")}
                </th>
                <th onClick={() => toggle("elapsed")}>
                  Elapsed{arrow("elapsed")}
                </th>
                <th onClick={() => toggle("state")}>State{arrow("state")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr
                  key={p.pid}
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") setSelected(p);
                  }}
                  onClick={() => setSelected(p)}
                >
                  <td className="num">{p.pid}</td>
                  <td className="num">{p.ppid}</td>
                  <td>{p.name}</td>
                  <td className="num">{fmtPct(p.cpu_pct, 1)}</td>
                  <td className="num">{fmtBytes(p.rss_bytes)}</td>
                  <td className="num">{p.elapsed}</td>
                  <td className="num">{p.state}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      {selected && (
        <div className="modal-overlay" onClick={() => setSelected(null)}>
          <div
            className="modal"
            onClick={(e) => e.stopPropagation()}
            style={{ padding: "16px" }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <b style={{ fontSize: 14 }}>{selected.name}</b>
              <button className="btn sm" onClick={() => setSelected(null)}>
                Close
              </button>
            </div>
            <dl
              className="kv"
              style={{
                display: "grid",
                gridTemplateColumns: "auto 1fr",
                gap: "7px 20px",
                marginTop: 14,
              }}
            >
              <dt>PID</dt>
              <dd>{selected.pid}</dd>
              <dt>Parent PID</dt>
              <dd>{selected.ppid}</dd>
              <dt>CPU</dt>
              <dd>{fmtPct(selected.cpu_pct, 1)}</dd>
              <dt>Resident memory</dt>
              <dd>{fmtBytes(selected.rss_bytes)}</dd>
              <dt>Elapsed</dt>
              <dd>{selected.elapsed}</dd>
              <dt>State</dt>
              <dd>{selected.state}</dd>
            </dl>
            <p style={{ color: "var(--text2)", fontSize: 12 }}>
              Read-only inspection. sudotop does not signal or kill processes.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
