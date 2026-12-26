import { useEffect, useMemo, useRef, useState } from "react";
import {
  GitBranch,
  RefreshCw,
  GitCommitHorizontal,
  FolderGit2,
} from "lucide-react";
import type { RepoDetail, RepoSummary, Snapshot } from "../types";
import { Panel, NoBridge } from "../components/primitives";
import { api } from "../lib/api";
import { ago, fmtBytes, fmtNum } from "../lib/format";

export default function Repositories({ snapshot: s }: { snapshot: Snapshot }) {
  const [repos, setRepos] = useState<RepoSummary[]>(s.repos);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<RepoDetail | null>(null);
  const request = useRef(0);
  const [scanning, setScanning] = useState(false);

  useEffect(() => {
    setRepos(s.repos);
  }, [s.repos]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q
      ? repos.filter(
          (r) =>
            r.name.toLowerCase().includes(q) ||
            r.path.toLowerCase().includes(q),
        )
      : repos;
  }, [repos, query]);

  async function scan() {
    setScanning(true);
    const r = await api.scanRepos();
    setRepos(r);
    setScanning(false);
  }
  async function open(r: RepoSummary) {
    setSelected(r.path);
    const id = ++request.current;
    setDetail(null);
    const result = await api.repoDetail(r.path);
    if (id === request.current) setDetail(result);
  }

  return (
    <div className="rise">
      <div className="view-head">
        <h1>Repositories</h1>
        <p>
          Local Git data only - {repos.length} repositories scanned -{" "}
          {s.settings.repo_roots.length} root(s) configured
        </p>
        <span style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
          <input
            className="input"
            placeholder="Search repositories"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ width: 200 }}
          />
          <button
            className="btn"
            onClick={() => void scan()}
            disabled={!s.bridge || scanning}
          >
            <RefreshCw size={13} /> {scanning ? "Scanning" : "Scan"}
          </button>
        </span>
      </div>
      {!s.bridge && (
        <div style={{ marginBottom: 12 }}>
          <NoBridge />
        </div>
      )}

      <Panel
        title="Repositories"
        icon={FolderGit2}
        right={
          <span
            className="mono"
            style={{ fontSize: 11, color: "var(--text3)" }}
          >
            GIT CLI
          </span>
        }
      >
        {filtered.length === 0 ? (
          <div className="empty">
            <b>No repositories found</b>Add a directory containing Git
            repositories in Settings, then scan.
          </div>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th>Repository</th>
                <th>Branch</th>
                <th>Dirty</th>
                <th>Ahead / Behind</th>
                <th>Last commit</th>
                <th>30d</th>
                <th>Languages</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => {
                const dirty =
                  r.dirty_count + r.staged_count + r.untracked_count;
                return (
                  <tr
                    key={r.path}
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void open(r);
                    }}
                    onClick={() => void open(r)}
                    style={
                      selected === r.path
                        ? { background: "var(--surface3)" }
                        : undefined
                    }
                  >
                    <td>
                      <div style={{ fontWeight: 600 }}>{r.name}</div>
                      <div
                        className="mono"
                        style={{ fontSize: 11, color: "var(--text3)" }}
                      >
                        {r.path}
                      </div>
                    </td>
                    <td className="mono">
                      {r.detached ? "(detached)" : (r.branch ?? "-")}
                    </td>
                    <td className="num">
                      {r.error ? (
                        <span title={r.error}>Unavailable</span>
                      ) : dirty ? (
                        <span className="chip warn">{dirty} CHANGES</span>
                      ) : (
                        <span className="chip ok">CLEAN</span>
                      )}
                    </td>
                    <td className="num">
                      {r.ahead === null || r.behind === null
                        ? "-"
                        : `+${r.ahead} / -${r.behind}`}
                    </td>
                    <td>
                      {r.last_commit ? (
                        <>
                          <div style={{ fontSize: 12 }}>
                            {r.last_commit.subject}
                          </div>
                          <div
                            className="mono"
                            style={{ fontSize: 11, color: "var(--text3)" }}
                          >
                            {r.last_commit.hash.slice(0, 7)} -{" "}
                            {r.last_commit.author} - {ago(r.last_commit.ts)}
                          </div>
                        </>
                      ) : (
                        "-"
                      )}
                    </td>
                    <td className="num">{fmtNum(r.commit_count_30d)}</td>
                    <td className="num">
                      {r.languages
                        .slice(0, 3)
                        .map((l) => `${l.name} ${fmtBytes(l.bytes)}`)
                        .join(" - ") || "-"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Panel>

      {detail && (
        <div style={{ marginTop: 12, display: "grid", gap: 12 }}>
          <Panel
            title={`Detail - ${detail.summary.name}`}
            icon={GitCommitHorizontal}
          >
            <div className="two">
              <div>
                <h4
                  style={{
                    margin: "0 0 8px",
                    fontSize: 12,
                    textTransform: "uppercase",
                    letterSpacing: ".07em",
                    color: "var(--text3)",
                  }}
                >
                  Branches
                </h4>
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Branch</th>
                      <th>Ahead</th>
                      <th>Behind</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.branches.map((br) => (
                      <tr key={br.name}>
                        <td className="mono">
                          {br.current ? "* " : ""}
                          {br.name}
                        </td>
                        <td className="num">{br.ahead ?? "-"}</td>
                        <td className="num">{br.behind ?? "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div>
                <h4
                  style={{
                    margin: "0 0 8px",
                    fontSize: 12,
                    textTransform: "uppercase",
                    letterSpacing: ".07em",
                    color: "var(--text3)",
                  }}
                >
                  Working tree
                </h4>
                <pre
                  className="log"
                  style={{
                    border: "1px solid var(--border-soft)",
                    borderRadius: "var(--r2)",
                    maxHeight: 160,
                  }}
                >
                  {detail.status_lines.join("\n") || "Clean working tree"}
                </pre>
              </div>
            </div>
          </Panel>
          <Panel
            title="Commit activity"
            right={<span>Latest {detail.log.length} commits</span>}
          >
            <div className="commit-strip">
              {Array.from({ length: 30 }, (_, i) => {
                const day = new Date();
                day.setDate(day.getDate() - 29 + i);
                const n = detail.log.filter(
                  (c) =>
                    new Date(c.ts * 1000).toDateString() === day.toDateString(),
                ).length;
                return (
                  <span
                    key={i}
                    title={day.toDateString() + " · " + n + " commits"}
                    style={{
                      height: n ? Math.min(52, 5 + Math.sqrt(n) * 10) : 2,
                      background: n ? "var(--accent)" : "var(--border)",
                    }}
                  />
                );
              })}
            </div>
            <div className="hint">
              {detail.summary.contributors
                .slice(0, 8)
                .map((c) => c.name + " (" + c.commits + ")")
                .join(" · ") || "No commits yet"}
            </div>
          </Panel>
          <Panel title="Recent commits" icon={GitBranch}>
            <table className="tbl">
              <thead>
                <tr>
                  <th>Hash</th>
                  <th>Subject</th>
                  <th>Author</th>
                  <th>Refs</th>
                  <th>When</th>
                </tr>
              </thead>
              <tbody>
                {detail.log.map((c) => (
                  <tr key={c.hash}>
                    <td className="mono">{c.short}</td>
                    <td>{c.subject}</td>
                    <td>{c.author}</td>
                    <td className="mono">{c.refs}</td>
                    <td className="num">{ago(c.ts)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
          <Panel title="File changes" icon={FolderGit2}>
            {detail.file_changes.length === 0 ? (
              <div className="empty">
                <b>No tracked changes</b>Diff stat will appear when the working
                tree is dirty.
              </div>
            ) : (
              <>
                <details>
                  <summary>
                    Inspect local diff · first 60,000 characters
                  </summary>
                  <pre className="log">{detail.patch}</pre>
                </details>
                <pre
                  className="log"
                  style={{
                    border: "1px solid var(--border-soft)",
                    borderRadius: "var(--r2)",
                    maxHeight: 120,
                  }}
                >
                  {detail.diff_stat}
                </pre>
                <table className="tbl" style={{ marginTop: 8 }}>
                  <thead>
                    <tr>
                      <th>Path</th>
                      <th>Status</th>
                      <th>+</th>
                      <th>-</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.file_changes.map((f) => (
                      <tr key={f.path}>
                        <td className="mono">{f.path}</td>
                        <td className="num">{f.status}</td>
                        <td className="num">{f.insertions}</td>
                        <td className="num">{f.deletions}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
