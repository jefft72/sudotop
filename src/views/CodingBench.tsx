import { useEffect, useState } from "react";
import { Play, Square, Check, ChevronRight, CircleAlert } from "lucide-react";
import type { CodingRun, GradedTask, Snapshot, Verdict } from "../types";
import type { SuiteController } from "../bench/useCodingSuite";
import { challenges, summarize, totalCases, VERSION } from "../bench/suite";
import { evaluate } from "../bench/runner";
import { fmtBytes, fmtDurationNs, fmtNum, fmtTime } from "../lib/format";
import "./coding.css";

const outcomes: Record<Verdict, string> = {
  pass: "Passed",
  wrong: "Wrong answer",
  error: "Code error",
  timeout: "Timed out",
  no_code: "No code",
};

function modelOf(run: CodingRun) {
  return run.tasks[0].metrics.model;
}
function dateOf(run: CodingRun) {
  return fmtTime(run.tasks[run.tasks.length - 1].metrics.ts);
}

function Score({
  tasks,
  name,
  live,
}: {
  tasks: GradedTask[];
  name: string;
  live: boolean;
}) {
  const s = summarize(tasks);
  return (
    <section className="panel score">
      <header>
        <strong>{name || "Model"}</strong>
        <span>
          {live
            ? "In progress"
            : tasks.length
              ? fmtTime(tasks.at(-1)!.metrics.ts)
              : "No runs yet"}
        </span>
      </header>
      <div className="score-stats">
        <div>
          <span>Tests passed</span>
          <b>
            {s.count ? s.passed : "-"}
            <small> / {live && s.count ? s.count : totalCases}</small>
          </b>
        </div>
        <div>
          <span>Solved</span>
          <b>
            {s.count ? s.solved : "-"}
            <small> / {challenges.length}</small>
          </b>
        </div>
        <div>
          <span>Tokens/s</span>
          <b>{s.speed?.toFixed(1) ?? "-"}</b>
        </div>
        <div>
          <span>Peak Mac RAM</span>
          <b>{fmtBytes(s.peak)}</b>
        </div>
      </div>
      <footer>
        <span>
          Start RAM <b>{fmtBytes(s.baseline)}</b>
        </span>
        <span title="macOS thermal pressure at start, peak and finish">
          Thermal{" "}
          <b>
            {s.start ?? "-"} → {s.worst ?? "-"} → {s.end ?? "-"}
          </b>
        </span>
        <span>
          Time <b>{fmtDurationNs(s.duration)}</b>
        </span>
      </footer>
    </section>
  );
}

function CaseStrip({
  result,
  pending,
}: {
  result?: GradedTask;
  pending: string;
}) {
  const n = result?.tests.filter((v) => v === "pass").length ?? 0;
  return (
    <div className="case-strip">
      <div aria-hidden>
        {Array.from({ length: 5 }, (_, i) => (
          <i key={i} className={result?.tests[i]} />
        ))}
      </div>
      {result ? (
        <span>
          {n}/5 {n === 5 && <Check size={12} />}
          {result.truncated && <span className="limit"> · Token limit</span>}
        </span>
      ) : (
        <span className={pending ? "working" : ""}>{pending || "Ready"}</span>
      )}
    </div>
  );
}

function taskNote(task: GradedTask) {
  const misses = Array.from(
    new Set(task.tests.filter((t) => t !== "pass")),
  ).map((t) => outcomes[t]);
  if (task.truncated) misses.push("Output limit");
  return misses.join(" · ") || "All passed";
}

export function CodingBench({
  snapshot: s,
  suite,
  busy,
}: {
  snapshot: {
    hardware: Pick<Snapshot["hardware"], "thermal">;
    ollama: Pick<Snapshot["ollama"], "reachable" | "loaded"> & {
      models: { name: string }[];
    };
  };
  suite: SuiteController;
  busy: boolean;
}) {
  const { runs, progress, notice, stopping, limit } = suite;
  const [selected, setSelected] = useState<CodingRun | null>(null);
  const [sandbox, setSandbox] = useState<"checking" | "ready" | "failed">(
    "checking",
  );
  useEffect(() => {
    // Check the packaged worker and WASM runtime before asking Ollama to load anything.
    let here = true;
    evaluate(0, "function solve(items){return [...new Map(items)]}")
      .then((tests) => {
        if (here)
          setSandbox(
            tests.length === 5 && tests.every((t) => t === "pass")
              ? "ready"
              : "failed",
          );
      })
      .catch(() => {
        if (here) setSandbox("failed");
      });
    return () => {
      here = false;
    };
  }, []);
  const models = s.ollama.models.map((m) => m.name);
  const first = suite.first || models[0] || "";
  const second = first === suite.second ? "" : suite.second;
  const choices = [first, second].filter(Boolean);
  function blockedReason() {
    if (sandbox === "failed")
      return "JavaScript sandbox unavailable. Reopen Coding benchmark to retry.";
    if (sandbox === "checking") return "Checking local sandbox…";
    if (!s.ollama.reachable) return "Start Ollama to run the suite.";
    if (!first || choices.some((name) => !models.includes(name)))
      return "Select an installed model.";
    if (busy) return "Speed test in progress.";
    if (s.ollama.loaded.length)
      return "Wait for loaded models to unload before starting.";
    if (s.hardware.thermal === "Critical")
      return "Waiting for the Mac to cool down.";
    return "";
  }
  const blocked = blockedReason();
  const reports = (
    selected ? [modelOf(selected)] : choices.length ? choices : [""]
  ).map((name) => {
    const live = progress?.model === name;
    const report =
      selected ??
      runs.find((r) => modelOf(r) === name && r.token_limit === limit);
    return {
      name,
      live,
      tasks: live ? progress.completed : (report?.tasks ?? []),
    };
  });

  return (
    <div className="coding">
      <div className="suite-head">
        <div>
          <h2>
            JavaScript <span>v{VERSION}</span>
          </h2>
          <p>
            {challenges.length} challenges · {totalCases} hidden tests · local
            execution
          </p>
        </div>
        <div className="bench-controls">
          <select
            aria-label="First model"
            className="select"
            value={first}
            disabled={!!progress}
            onChange={(e) => {
              suite.selectFirst(e.target.value);
              if (e.target.value === second) suite.selectSecond("");
              setSelected(null);
            }}
          >
            {!models.includes(first) && (
              <option value={first}>{first || "Select model"}</option>
            )}
            {models.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
          <span>{second ? "vs" : "+"}</span>
          <select
            aria-label="Compare with"
            className="select"
            value={second}
            disabled={!!progress}
            onChange={(e) => {
              suite.selectSecond(e.target.value);
              setSelected(null);
            }}
          >
            <option value="">Single model</option>
            {second && !models.includes(second) && <option>{second}</option>}
            {models
              .filter((m) => m !== first)
              .map((m) => (
                <option key={m}>{m}</option>
              ))}
          </select>
          <select
            className="select"
            aria-label="Token limit per challenge"
            value={limit}
            disabled={!!progress}
            onChange={(e) => {
              suite.setLimit(e.target.value === "2048" ? 2048 : 1024);
              setSelected(null);
            }}
          >
            <option value={1024}>1,024 tokens</option>
            <option value={2048}>2,048 tokens</option>
          </select>
          {progress ? (
            <button className="btn" disabled={stopping} onClick={suite.stop}>
              <Square size={12} />
              {stopping ? "Stopping…" : "Stop"}
            </button>
          ) : (
            <button
              className="btn start-run"
              disabled={!!blocked}
              onClick={() => {
                setSelected(null);
                suite.selectFirst(first);
                void suite.start(choices);
              }}
            >
              <Play size={13} />
              {second ? "Run both" : "Run suite"}
            </button>
          )}
        </div>
      </div>
      <div className="bench-status" role="status">
        {progress ? (
          <>
            <i className="dot accent" />
            {stopping
              ? "Stopping at the next stream update"
              : (progress.grading ? "Grading" : "Generating") +
                " · " +
                progress.model +
                " · " +
                (progress.index + 1) +
                "/" +
                challenges.length +
                " · " +
                challenges[progress.index].name}
          </>
        ) : selected ? (
          <>
            <span>Saved run · {dateOf(selected)}</span>
            <button className="link" onClick={() => setSelected(null)}>
              Back to latest
            </button>
          </>
        ) : (
          blocked ||
          (second
            ? "Runs sequentially. Showing the latest complete run for each model."
            : "One model at a time. Choose a second model to compare.")
        )}
      </div>
      {notice && !selected && (
        <p role="alert" className="warning">
          <CircleAlert size={13} /> {notice}
        </p>
      )}
      <div className="score-row">
        {reports.map((r) => (
          <Score key={r.name} {...r} />
        ))}
      </div>
      <section className="panel challenges">
        <div className="task-line task-head">
          <strong>Challenge</strong>
          {reports.map((r) => (
            <span key={r.name}>{r.name || "Tests"}</span>
          ))}
        </div>
        {challenges.map((task, i) => (
          <details key={task.name}>
            <summary className="task-line">
              <span>
                <ChevronRight size={14} />
                <small>0{i + 1}</small>
                {task.name}
              </span>
              {reports.map((r) => (
                <CaseStrip
                  key={r.name}
                  result={r.tasks[i]}
                  pending={
                    r.live && progress?.index === i
                      ? progress.grading
                        ? "Grading"
                        : "Running"
                      : ""
                  }
                />
              ))}
            </summary>
            <div className="task-details">
              <p>{task.spec}</p>
              {reports.map((r) => {
                const t = r.tasks[i];
                if (!t) return null;
                const m = t.metrics;
                return (
                  <div key={r.name}>
                    <strong>{r.name}</strong> · {taskNote(t)} · {m.eval_count}{" "}
                    tokens · {m.tokens_per_sec.toFixed(1)} tok/s ·{" "}
                    {fmtNum(m.time_to_first_token_ms)} ms to first token ·{" "}
                    {fmtDurationNs(m.total_duration_ns)} ·{" "}
                    {fmtBytes(m.resources.peak_bytes)} peak ·{" "}
                    {m.resources.thermal_peak ?? "-"}
                    <p>
                      {t.tests.map((v, index) => (
                        <span className={v} key={index}>
                          {index + 1} {outcomes[v]}
                        </span>
                      ))}
                    </p>
                  </div>
                );
              })}
            </div>
          </details>
        ))}
      </section>
      <p className="method">
        Each challenge starts unloaded with a 4,096-token context, up to{" "}
        {fmtNum(limit)}
        tokens for reasoning and code, and a 90s timeout. RAM covers the whole
        Mac. Thermal shows start, peak and finish. Only scores and metrics are
        saved.
      </p>
      {runs.length > 0 && (
        <section className="panel coding-history">
          <h3>Run history</h3>
          {runs.map((run, i) => {
            const stats = summarize(run.tasks);
            return (
              <button
                key={i}
                disabled={!!progress}
                aria-pressed={selected === run}
                onClick={() => {
                  suite.setLimit(run.token_limit);
                  setSelected(run);
                  document.querySelector(".main")?.scrollTo(0, 0);
                }}
              >
                <span>
                  {modelOf(run)} · {fmtNum(run.token_limit)} tokens
                </span>
                <b>
                  {stats.passed}/{stats.count} passed
                </b>
                <span>{stats.speed?.toFixed(1)} tok/s</span>
                <span>{fmtBytes(stats.peak)} peak</span>
                <span>{stats.worst ?? "-"}</span>
                <time>{dateOf(run)}</time>
                <ChevronRight size={13} />
              </button>
            );
          })}
        </section>
      )}
    </div>
  );
}
