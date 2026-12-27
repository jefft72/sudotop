import { useRef, useState, useEffect } from "react";
import { api } from "../lib/api";
import type { CodingRun, GradedTask, TokenLimit } from "../types";
import { challenges, promptFor, VERSION } from "./suite";
import { evaluate } from "./runner";

interface Progress {
  model: string;
  index: number;
  completed: GradedTask[];
  grading: boolean;
}

export async function runModels(
  models: string[],
  limit: TokenLimit,
  signal: AbortSignal,
  setProgress: (progress: Progress) => void,
  onSaved: (run: CodingRun) => void,
) {
  for (const model of new Set(models)) {
    const completed: GradedTask[] = [];
    for (const [index, challenge] of challenges.entries()) {
      signal.throwIfAborted();
      const current = { model, index, completed: [...completed] };
      setProgress({ ...current, grading: false });
      const { metrics, answer, truncated } = await api.runCodingTask(
        model,
        promptFor(challenge),
        limit,
      );
      signal.throwIfAborted();
      setProgress({ ...current, grading: true });
      const tests = await evaluate(index, answer);
      signal.throwIfAborted();
      completed.push({ tests, truncated, metrics });
      if (metrics.resources.thermal_end === "Critical")
        throw new Error(
          "Stopped because macOS reported critical thermal pressure.",
        );
    }
    const run = { version: VERSION, token_limit: limit, tasks: completed };
    await api.saveCodingRun(run);
    onSaved(run);
    void api.refreshOllama();
  }
}
export function useCodingSuite() {
  const [runs, setRuns] = useState<CodingRun[]>([]);
  const [limit, setLimit] = useState<TokenLimit>(1024);
  const [first, selectFirst] = useState("");
  const [second, selectSecond] = useState("");
  const [progress, setProgress] = useState<Progress | null>(null);
  const [stopping, setStopping] = useState(false);
  const [notice, setNotice] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(() => {
    let mounted = true;
    api
      .listCodingRuns()
      .then((rows) => {
        if (!mounted) return;
        const matching = rows.filter((r) => r.version === VERSION);
        setRuns(matching);
        const latest = matching[0];
        if (latest && !active.current) {
          setLimit(latest.token_limit);
          selectFirst(latest.tasks[0].metrics.model);
          const previous = matching[1];
          if (
            previous?.token_limit === latest.token_limit &&
            previous.tasks[0].metrics.model !== latest.tasks[0].metrics.model
          ) {
            selectSecond(previous.tasks[0].metrics.model);
          }
        }
      })
      .catch(() => {
        if (mounted) setNotice("Could not load saved coding results.");
      });
    return () => {
      mounted = false;
    };
  }, []);

  function stop() {
    if (!active.current || active.current.signal.aborted) return;
    active.current.abort();
    setStopping(true);
    void api
      .stopCodingTask()
      .catch(() => setNotice("Stopping after the current request."));
  }

  async function start(models: string[]) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    const signal = controller.signal;
    setNotice("");
    try {
      await runModels(models, limit, signal, setProgress, (run) =>
        setRuns((prev) => [run, ...prev].slice(0, 50)),
      );
    } catch (e) {
      setNotice(
        signal.aborted
          ? "Stopped. Only complete runs were saved."
          : "Run interrupted. " + String(e),
      );
    } finally {
      active.current = null;
      setStopping(false);
      setProgress(null);
    }
  }

  return {
    runs,
    limit,
    setLimit,
    first,
    second,
    selectFirst,
    selectSecond,
    progress,
    stopping,
    notice,
    start,
    stop,
  };
}
export type SuiteController = ReturnType<typeof useCodingSuite>;
