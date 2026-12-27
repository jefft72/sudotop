import { useEffect, useMemo, useState } from "react";
import { Bot, Cpu, Gauge, RefreshCw, Play, Layers } from "lucide-react";
import type {
  BenchmarkResult,
  HistorySample,
  OllamaModel,
  Snapshot,
} from "../types";
import { Panel, Unavailable, NoBridge } from "../components/primitives";
import { CodingBench } from "./CodingBench";
import type { SuiteController } from "../bench/useCodingSuite";
import { api } from "../lib/api";
import { ago, fmtBytes, fmtDurationNs, fmtNum, fmtPct } from "../lib/format";

export default function Intelligence({
  snapshot: s,
  history,
  focus,
  coding,
  onFocus,
}: {
  coding: SuiteController;
  onFocus: (value: string | undefined) => void;
  snapshot: Snapshot;
  history: HistorySample[];
  focus?: string;
}) {
  const [benchmarks, setBenchmarks] = useState<BenchmarkResult[]>([]);
  const [modelA, setModelA] = useState("");
  const [modelB, setModelB] = useState("");
  const [prompt, setPrompt] = useState(
    "Explain what a hash table is in three sentences.",
  );
  const [numPredict, setNumPredict] = useState(64);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    void api.listBenchmarks().then(setBenchmarks);
  }, []);
  useEffect(() => {
    if (!modelA && s.ollama.models.length) setModelA(s.ollama.models[0].name);
    if (!modelB && s.ollama.models.length > 1)
      setModelB(s.ollama.models[1].name);
  }, [s.ollama.models, modelA, modelB]);

  useEffect(() => {
    if (focus === "benchmark") document.querySelector(".main")?.scrollTo(0, 0);
    if (focus === "compare" && s.ollama.reachable)
      document.getElementById("compare")?.scrollIntoView({ block: "center" });
  }, [focus, s.ollama.reachable]);
  const loads = history.filter((h) => h.model_bytes != null).slice(-180);
  const peak = Math.max(1, ...loads.map((h) => h.model_bytes ?? 0));
  const models = s.ollama.models;
  const a = models.find((m) => m.name === modelA);
  const b = models.find((m) => m.name === modelB);
  const best = useMemo(() => {
    const m = new Map<string, BenchmarkResult>();
    for (const r of benchmarks)
      if (!m.has(r.model) || r.tokens_per_sec > m.get(r.model)!.tokens_per_sec)
        m.set(r.model, r);
    return m;
  }, [benchmarks]);

  async function doRefresh() {
    setRefreshing(true);
    await api.refreshOllama();
    setRefreshing(false);
  }
  async function doBenchmark() {
    if (!modelA || running) return;
    setRunning(true);
    setError("");
    const r = await api.runBenchmark(modelA, prompt, numPredict);
    if (typeof r === "string") setError(r);
    else setBenchmarks((prev) => [r, ...prev]);
    setRunning(false);
  }

  const modelRow = (m: OllamaModel) => (
    <tr key={m.name}>
      <td className="mono">{m.name}</td>
      <td>
        {m.loaded ? (
          <span className="chip ok">LOADED</span>
        ) : (
          <span className="chip">NOT LOADED</span>
        )}
      </td>
      <td className="num">{fmtBytes(m.size_bytes)}</td>
      <td className="num">{m.details?.parameter_size ?? "-"}</td>
      <td className="num">{m.details?.quantization ?? "-"}</td>
      <td className="num">
        {fmtNum(m.context_length)} / {fmtNum(m.max_context)}
      </td>
      <td className="num">{fmtBytes(m.size_vram_bytes)}</td>
      <td>{m.capabilities?.join(", ") || "-"}</td>
      <td className="num">
        {m.expires_at ? new Date(m.expires_at).toLocaleTimeString() : "-"}
      </td>
    </tr>
  );

  const compareCol = (
    label: string,
    m: OllamaModel | undefined,
    other: OllamaModel | undefined,
  ) => {
    const bench = m ? best.get(m.name) : undefined;
    const otherBench = other ? best.get(other.name) : undefined;
    return (
      <div style={{ flex: 1, minWidth: 220 }}>
        <div
          style={{ fontFamily: "var(--mono)", fontSize: 13, marginBottom: 8 }}
        >
          {label}: {m ? m.name : "-"}
        </div>
        {!m ? (
          <p style={{ color: "var(--text2)", fontSize: 12 }}>Select a model.</p>
        ) : (
          <dl
            className="kv"
            style={{
              display: "grid",
              gridTemplateColumns: "auto 1fr",
              gap: "5px 16px",
            }}
          >
            <dt>Status</dt>
            <dd>{m.loaded ? "Loaded" : "Not loaded"}</dd>
            <dt>Size</dt>
            <dd>{fmtBytes(m.size_bytes)}</dd>
            <dt>VRAM</dt>
            <dd>{fmtBytes(m.size_vram_bytes)}</dd>
            <dt>Parameters</dt>
            <dd>{m.details?.parameter_size ?? "-"}</dd>
            <dt>Quantization</dt>
            <dd>{m.details?.quantization ?? "-"}</dd>
            <dt>Max context</dt>
            <dd>{fmtNum(m.max_context)}</dd>
            <dt>Running context</dt>
            <dd>{fmtNum(m.context_length)}</dd>
            <dt>Reasoning</dt>
            <dd>
              {m.capabilities?.includes("thinking")
                ? "Supported"
                : "Not reported"}
            </dd>
            <dt>Family</dt>
            <dd>{m.details?.family ?? "-"}</dd>
            <dt>Capabilities</dt>
            <dd>{m.capabilities?.join(", ") || "unknown"}</dd>
            <dt>Best tokens/s</dt>
            <dd>
              {bench
                ? fmtPct(bench.tokens_per_sec, 1).replace("%", "") + " tok/s"
                : "no benchmark"}
            </dd>
            <dt>Prompt tok/s</dt>
            <dd>
              {bench
                ? fmtPct(bench.prompt_tokens_per_sec, 1).replace("%", "") +
                  " tok/s"
                : "-"}
            </dd>
          </dl>
        )}
        {bench && otherBench && (
          <p
            style={{
              fontSize: 12,
              color:
                bench.tokens_per_sec >= otherBench.tokens_per_sec
                  ? "var(--ok)"
                  : "var(--text2)",
              marginTop: 10,
            }}
          >
            {bench.tokens_per_sec >= otherBench.tokens_per_sec
              ? "Faster"
              : "Slower"}{" "}
            than the other model in recorded benchmarks.
          </p>
        )}
      </div>
    );
  };

  return (
    <div className="rise">
      <div className="view-head">
        <h1>Intelligence</h1>
        <p>
          Ollama {s.ollama.url} -{" "}
          {s.ollama.reachable
            ? `v${s.ollama.version ?? "?"} - ${s.ollama.latency_ms ?? "-"} ms`
            : (s.ollama.reason ?? "unreachable")}
        </p>
        <span
          style={{
            marginLeft: "auto",
            display: "flex",
            gap: 8,
            alignItems: "center",
          }}
        >
          <span className="seg">
            <button
              aria-pressed={focus !== "benchmark"}
              className={focus !== "benchmark" ? "on" : ""}
              onClick={() => onFocus(undefined)}
            >
              Models
            </button>
            <button
              aria-pressed={focus === "benchmark"}
              className={focus === "benchmark" ? "on" : ""}
              onClick={() => onFocus("benchmark")}
            >
              Coding benchmark
            </button>
          </span>
          {s.ollama.reachable && (
            <span className="chip ok">{s.ollama.loaded.length} LOADED</span>
          )}
          <button
            className="btn"
            onClick={() => void doRefresh()}
            disabled={!s.bridge || refreshing}
          >
            <RefreshCw size={13} /> {refreshing ? "Refreshing" : "Refresh"}
          </button>
        </span>
      </div>
      {!s.bridge && (
        <div style={{ marginBottom: 12 }}>
          <NoBridge />
        </div>
      )}

      {focus === "benchmark" ? (
        <CodingBench suite={coding} snapshot={s} busy={running} />
      ) : !s.ollama.reachable ? (
        <Panel title="Ollama service" icon={Bot}>
          <Unavailable
            title="Ollama unreachable"
            reason={
              s.ollama.reason ??
              "The local Ollama daemon is not responding. Start it with ollama serve."
            }
          />
        </Panel>
      ) : (
        <>
          <div className="model-tables">
            <Panel
              title="Installed models"
              icon={Layers}
              right={
                <span
                  className="mono"
                  style={{ fontSize: 11, color: "var(--text3)" }}
                >
                  {models.length} MODELS
                </span>
              }
            >
              {models.length === 0 ? (
                <div className="empty">
                  <b>No models installed</b>Ollama responded but reports no
                  installed models.
                </div>
              ) : (
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Model</th>
                      <th>State</th>
                      <th>Size</th>
                      <th>Params</th>
                      <th>Quant</th>
                      <th>Active / max ctx</th>
                      <th>VRAM</th>
                      <th>Capabilities</th>
                      <th>Expires</th>
                    </tr>
                  </thead>
                  <tbody>{models.map(modelRow)}</tbody>
                </table>
              )}
            </Panel>
            <Panel title="Loaded models" icon={Cpu}>
              {s.ollama.loaded.length === 0 ? (
                <div className="empty">
                  <b>Nothing loaded</b>Models appear here only while Ollama has
                  them resident.
                </div>
              ) : (
                <div style={{ display: "grid", gap: 10 }}>
                  {s.ollama.loaded.map((m) => (
                    <div
                      key={m.name}
                      style={{
                        border: "1px solid var(--border-soft)",
                        borderRadius: "var(--r2)",
                        padding: "10px 12px",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          gap: 12,
                        }}
                      >
                        <b className="mono" style={{ fontSize: 13 }}>
                          {m.name}
                        </b>
                        <span className="chip ok">RESIDENT</span>
                      </div>
                      <dl
                        className="kv"
                        style={{
                          display: "grid",
                          gridTemplateColumns: "auto 1fr",
                          gap: "4px 16px",
                          marginTop: 8,
                        }}
                      >
                        <dt>VRAM</dt>
                        <dd>{fmtBytes(m.size_vram_bytes)}</dd>
                        <dt>Expires</dt>
                        <dd>{m.expires_at ?? "unknown"}</dd>
                        <dt>Max context</dt>
                        <dd>{fmtNum(m.max_context)}</dd>
                        <dt>Running context</dt>
                        <dd>{fmtNum(m.context_length)}</dd>
                        <dt>Reasoning</dt>
                        <dd>
                          {m.capabilities?.includes("thinking")
                            ? "Supported"
                            : "Not reported"}
                        </dd>
                      </dl>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          </div>

          <div id="compare" className="workload">
            <span>Resident model memory</span>
            <svg
              viewBox="0 0 540 36"
              preserveAspectRatio="none"
              role="img"
              aria-label="Model memory history"
            >
              {loads.map((h, i) => (
                <rect
                  key={h.ts}
                  x={540 - (loads.length - i) * 3}
                  y={35 - (34 * (h.model_bytes ?? 0)) / peak}
                  width="2"
                  height={1 + (34 * (h.model_bytes ?? 0)) / peak}
                  fill="#56C7F5"
                >
                  <title>
                    {new Date(h.ts * 1000).toLocaleString()} ·{" "}
                    {fmtBytes(h.model_bytes)}
                  </title>
                </rect>
              ))}
            </svg>
            <span className="num">
              {loads.length ? fmtBytes(loads.at(-1)?.model_bytes) : "Waiting"}
            </span>
          </div>
          <Panel title="Model comparison" icon={Gauge}>
            <div
              style={{
                display: "flex",
                gap: 8,
                marginBottom: 14,
                flexWrap: "wrap",
              }}
            >
              <select
                className="select"
                value={modelA}
                onChange={(e) => setModelA(e.target.value)}
              >
                {models.map((m) => (
                  <option key={m.name} value={m.name}>
                    {m.name}
                  </option>
                ))}
              </select>
              <span style={{ color: "var(--text3)", alignSelf: "center" }}>
                vs
              </span>
              <select
                className="select"
                value={modelB}
                onChange={(e) => setModelB(e.target.value)}
              >
                {models.map((m) => (
                  <option key={m.name} value={m.name}>
                    {m.name}
                  </option>
                ))}
              </select>
              <span className="chip" style={{ alignSelf: "center" }}>
                Benchmarks are opt-in
              </span>
            </div>
            <div style={{ display: "flex", gap: 24, flexWrap: "wrap" }}>
              {compareCol("A", a, b)}
              {compareCol("B", b, a)}
            </div>
          </Panel>

          <div className="two" style={{ marginTop: 12 }}>
            <Panel title="Run benchmark" icon={Play}>
              <div className="field">
                <label>Model</label>
                <select
                  className="select"
                  value={modelA}
                  onChange={(e) => setModelA(e.target.value)}
                >
                  {models.map((m) => (
                    <option key={m.name} value={m.name}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Prompt</label>
                <input
                  className="input"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Max output tokens (bounded)</label>
                <select
                  className="select"
                  value={numPredict}
                  onChange={(e) => setNumPredict(Number(e.target.value))}
                >
                  {[16, 32, 64, 128].map((n) => (
                    <option key={n} value={n}>
                      {n} tokens
                    </option>
                  ))}
                </select>
              </div>
              {error && (
                <p style={{ color: "var(--crit)", fontSize: 12 }}>{error}</p>
              )}
              <button
                className="btn primary"
                onClick={() => void doBenchmark()}
                disabled={
                  s.ollama.loaded.length > 0 ||
                  !a ||
                  running ||
                  !!coding.progress ||
                  !prompt.trim()
                }
              >
                {running ? "Running..." : "Run benchmark"}
              </button>
              <p
                style={{ color: "var(--text2)", fontSize: 12, lineHeight: 1.5 }}
              >
                Requires no resident models. 2,048 context tokens, 90 s timeout
                and immediate unload requested. Saves timings, counts, Mac RAM
                and thermal readings.
              </p>
            </Panel>
            <Panel title="Benchmark history" icon={Gauge}>
              {benchmarks.length === 0 ? (
                <div className="empty">
                  <b>No benchmarks recorded</b>Run a benchmark to record
                  measured tokens per second.
                </div>
              ) : (
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Model</th>
                      <th>Tok/s</th>
                      <th>Prompt tok/s</th>
                      <th>In / out</th>
                      <th>First token</th>
                      <th>Duration</th>
                      <th>Peak Mac RAM</th>
                      <th>Peak thermal</th>
                      <th>When</th>
                    </tr>
                  </thead>
                  <tbody>
                    {benchmarks.slice(0, 12).map((r) => (
                      <tr key={r.id}>
                        <td className="mono">{r.model}</td>
                        <td className="num">{r.tokens_per_sec.toFixed(1)}</td>
                        <td className="num">
                          {r.prompt_tokens_per_sec.toFixed(1)}
                        </td>
                        <td className="num">
                          {r.prompt_tokens} / {r.eval_count}
                        </td>
                        <td className="num">
                          {fmtNum(r.time_to_first_token_ms)} ms
                        </td>
                        <td className="num">
                          {fmtDurationNs(r.total_duration_ns)}
                        </td>
                        <td className="num">
                          {fmtBytes(r.resources.peak_bytes)}
                        </td>
                        <td>{r.resources.thermal_peak ?? "-"}</td>
                        <td className="num">{ago(r.ts)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
