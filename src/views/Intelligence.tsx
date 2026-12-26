import { useEffect, useMemo, useState } from "react";
import { Bot, Cpu, Gauge, RefreshCw, Play, Layers } from "lucide-react";
import type { BenchmarkResult, OllamaModel, Snapshot } from "../types";
import { Panel, Unavailable, NoBridge } from "../components/primitives";
import { api } from "../lib/api";
import { ago, fmtBytes, fmtDurationNs, fmtNum, fmtPct } from "../lib/format";

export default function Intelligence({ snapshot: s }: { snapshot: Snapshot }) {
  const [benchmarks, setBenchmarks] = useState<BenchmarkResult[]>([]);
  const [modelA, setModelA] = useState("");
  const [modelB, setModelB] = useState("");
  const [prompt, setPrompt] = useState("Explain what a hash table is in three sentences.");
  const [numPredict, setNumPredict] = useState(64);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => { void api.listBenchmarks().then(setBenchmarks); }, []);
  useEffect(() => {
    if (!modelA && s.ollama.models.length) setModelA(s.ollama.models[0].name);
    if (!modelB && s.ollama.models.length > 1) setModelB(s.ollama.models[1].name);
  }, [s.ollama.models, modelA, modelB]);

  const models = s.ollama.models;
  const a = models.find((m) => m.name === modelA);
  const b = models.find((m) => m.name === modelB);
  const best = useMemo(() => {
    const m = new Map<string, BenchmarkResult>();
    for (const r of benchmarks) if (!m.has(r.model) || r.tokens_per_sec > m.get(r.model)!.tokens_per_sec) m.set(r.model, r);
    return m;
  }, [benchmarks]);

  async function doRefresh() {
    setRefreshing(true);
    await api.refreshOllama();
    setRefreshing(false);
  }
  async function doBenchmark() {
    if (!modelA || running) return;
    setRunning(true); setError("");
    const r = await api.runBenchmark(modelA, prompt, numPredict);
    if (typeof r === "string") setError(r);
    else setBenchmarks((prev) => [r, ...prev]);
    setRunning(false);
  }

  const modelRow = (m: OllamaModel) => (
    <tr key={m.name}>
      <td className="mono">{m.name}</td>
      <td>{m.loaded ? <span className="chip ok">LOADED</span> : <span className="chip">NOT LOADED</span>}</td>
      <td className="num">{fmtBytes(m.size_bytes)}</td>
      <td className="num">{m.details?.parameter_size ?? "-"}</td>
      <td className="num">{m.details?.quantization ?? "-"}</td>
      <td className="num">{m.context_length ?? "-"}</td>
      <td className="num">{fmtBytes(m.size_vram_bytes)}</td>
      <td>{m.capabilities?.join(", ") || "-"}</td>
      <td className="num">{m.expires_at ? ago(Math.floor(Date.parse(m.expires_at) / 1000)) : "-"}</td>
    </tr>
  );

  const compareCol = (label: string, m: OllamaModel | undefined, other: OllamaModel | undefined) => {
    const bench = m ? best.get(m.name) : undefined;
    const otherBench = other ? best.get(other.name) : undefined;
    return (
      <div style={{ flex: 1, minWidth: 220 }}>
        <div style={{ fontFamily: "var(--mono)", fontSize: 13, marginBottom: 8 }}>{label}: {m ? m.name : "-"}</div>
        {!m ? <p style={{ color: "var(--text2)", fontSize: 12 }}>Select a model.</p> : (
          <dl className="kv" style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "5px 16px" }}>
            <dt>Status</dt><dd>{m.loaded ? "Loaded" : "Not loaded"}</dd>
            <dt>Size</dt><dd>{fmtBytes(m.size_bytes)}</dd>
            <dt>VRAM</dt><dd>{fmtBytes(m.size_vram_bytes)}</dd>
            <dt>Parameters</dt><dd>{m.details?.parameter_size ?? "-"}</dd>
            <dt>Quantization</dt><dd>{m.details?.quantization ?? "-"}</dd>
            <dt>Context</dt><dd>{m.context_length ?? "unknown"}</dd>
            <dt>Family</dt><dd>{m.details?.family ?? "-"}</dd>
            <dt>Capabilities</dt><dd>{m.capabilities?.join(", ") || "unknown"}</dd>
            <dt>Best tokens/s</dt><dd>{bench ? fmtPct(bench.tokens_per_sec, 1).replace("%", "") + " tok/s" : "no benchmark"}</dd>
            <dt>Prompt tok/s</dt><dd>{bench ? fmtPct(bench.prompt_tokens_per_sec, 1).replace("%", "") + " tok/s" : "-"}</dd>
          </dl>
        )}
        {bench && otherBench && (
          <p style={{ fontSize: 12, color: bench.tokens_per_sec >= otherBench.tokens_per_sec ? "var(--ok)" : "var(--text2)", marginTop: 10 }}>
            {bench.tokens_per_sec >= otherBench.tokens_per_sec ? "Faster" : "Slower"} than the other model in recorded benchmarks.
          </p>
        )}
      </div>
    );
  };

  return (
    <div className="rise">
      <div className="view-head">
        <h1>Intelligence</h1>
        <p>Ollama {s.ollama.url} - {s.ollama.reachable ? `v${s.ollama.version ?? "?"} - ${s.ollama.latency_ms ?? "-"} ms` : s.ollama.reason ?? "unreachable"}</p>
        <span style={{ marginLeft: "auto", display: "flex", gap: 8, alignItems: "center" }}>
          {s.ollama.reachable && <span className="chip ok">{s.ollama.loaded.length} LOADED</span>}
          <button className="btn" onClick={() => void doRefresh()} disabled={refreshing}><RefreshCw size={13} /> {refreshing ? "Refreshing" : "Refresh"}</button>
        </span>
      </div>
      {!s.bridge && <div style={{ marginBottom: 12 }}><NoBridge /></div>}

      {!s.ollama.reachable ? (
        <Panel title="Ollama service" icon={Bot}><Unavailable title="Ollama unreachable" reason={s.ollama.reason ?? "The local Ollama daemon is not responding. Start it with ollama serve."} /></Panel>
      ) : (
        <>
          <div className="two" style={{ marginBottom: 12 }}>
            <Panel title="Installed models" icon={Layers} right={<span className="mono" style={{ fontSize: 11, color: "var(--text3)" }}>{models.length} MODELS</span>}>
              {models.length === 0 ? <div className="empty"><b>No models installed</b>Ollama responded but reports no installed models.</div> : (
                <table className="tbl"><thead><tr><th>Model</th><th>State</th><th>Size</th><th>Params</th><th>Quant</th><th>Ctx</th><th>VRAM</th><th>Capabilities</th><th>Expires</th></tr></thead>
                <tbody>{models.map(modelRow)}</tbody></table>
              )}
            </Panel>
            <Panel title="Loaded models" icon={Cpu}>
              {s.ollama.loaded.length === 0 ? <div className="empty"><b>Nothing loaded</b>Models appear here only while Ollama has them resident.</div> : (
                <div style={{ display: "grid", gap: 10 }}>
                  {s.ollama.loaded.map((m) => (
                    <div key={m.name} style={{ border: "1px solid var(--border-soft)", borderRadius: "var(--r2)", padding: "10px 12px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}><b className="mono" style={{ fontSize: 13 }}>{m.name}</b><span className="chip ok">RESIDENT</span></div>
                      <dl className="kv" style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "4px 16px", marginTop: 8 }}>
                        <dt>VRAM</dt><dd>{fmtBytes(m.size_vram_bytes)}</dd>
                        <dt>Expires</dt><dd>{m.expires_at ?? "unknown"}</dd>
                        <dt>Context</dt><dd>{m.context_length ?? "unknown"}</dd>
                      </dl>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          </div>

          <Panel title="Model comparison" icon={Gauge}>
            <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
              <select className="select" value={modelA} onChange={(e) => setModelA(e.target.value)}>{models.map((m) => <option key={m.name} value={m.name}>{m.name}</option>)}</select>
              <span style={{ color: "var(--text3)", alignSelf: "center" }}>vs</span>
              <select className="select" value={modelB} onChange={(e) => setModelB(e.target.value)}>{models.map((m) => <option key={m.name} value={m.name}>{m.name}</option>)}</select>
              <span className="chip" style={{ alignSelf: "center" }}>Measured data only - benchmarks run only when you start them</span>
            </div>
            <div style={{ display: "flex", gap: 24, flexWrap: "wrap" }}>
              {compareCol("A", a, b)}{compareCol("B", b, a)}
            </div>
          </Panel>

          <div className="two" style={{ marginTop: 12 }}>
            <Panel title="Run benchmark" icon={Play}>
              <div className="field"><label>Model</label>
                <select className="select" value={modelA} onChange={(e) => setModelA(e.target.value)}>{models.map((m) => <option key={m.name} value={m.name}>{m.name}</option>)}</select></div>
              <div className="field"><label>Prompt</label>
                <input className="input" value={prompt} onChange={(e) => setPrompt(e.target.value)} /></div>
              <div className="field"><label>Max output tokens (bounded)</label>
                <select className="select" value={numPredict} onChange={(e) => setNumPredict(Number(e.target.value))}>
                  {[16, 32, 64, 128].map((n) => <option key={n} value={n}>{n} tokens</option>)}
                </select></div>
              {error && <p style={{ color: "var(--crit)", fontSize: 12 }}>{error}</p>}
              <button className="btn primary" onClick={() => void doBenchmark()} disabled={!modelA || running || !prompt.trim()}>
                {running ? "Running..." : "Run benchmark"}
              </button>
              <p style={{ color: "var(--text2)", fontSize: 12, lineHeight: 1.5 }}>This sends one bounded request to Ollama. It does not download models or interrupt other sessions.</p>
            </Panel>
            <Panel title="Benchmark history" icon={Gauge}>
              {benchmarks.length === 0 ? <div className="empty"><b>No benchmarks recorded</b>Run a benchmark to record measured tokens per second.</div> : (
                <table className="tbl"><thead><tr><th>Model</th><th>Tok/s</th><th>Prompt tok/s</th><th>Output</th><th>Duration</th><th>When</th></tr></thead>
                <tbody>{benchmarks.slice(0, 12).map((r) => (
                  <tr key={r.id}><td className="mono">{r.model}</td><td className="num">{r.tokens_per_sec.toFixed(1)}</td>
                    <td className="num">{r.prompt_tokens_per_sec.toFixed(1)}</td><td className="num">{r.eval_count}</td>
                    <td className="num">{fmtDurationNs(r.total_duration_ns)}</td><td className="num">{fmtNum(r.ts ? Math.round(r.ts) : null)} {ago(r.ts)}</td></tr>
                ))}</tbody></table>
              )}
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
