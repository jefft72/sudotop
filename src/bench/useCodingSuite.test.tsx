import { expect, test, vi, afterEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { api } from "../lib/api";
import { runModels, useCodingSuite } from "./useCodingSuite";
import { challenges, promptFor } from "./suite";
import { CodingBench } from "../views/CodingBench";
import type { CodingRun, Generation } from "../types";
import * as grader from "./runner";

afterEach(() => vi.restoreAllMocks());

function fakeTask(model: string): Generation {
  return {
    answer: "private code",
    truncated: false,
    metrics: {
      id: 0,
      ts: 1,
      model,
      prompt_tokens: 100,
      eval_count: 40,
      eval_ns: 1e9,
      prompt_eval_ns: 1e9,
      total_duration_ns: 2e9,
      prompt_tokens_per_sec: 100,
      tokens_per_sec: 40,
      time_to_first_token_ms: 500,
      resources: {
        baseline_bytes: 2 ** 30,
        peak_bytes: 2 ** 31,
        thermal_start: "Nominal",
        thermal_peak: "Fair",
        thermal_end: "Nominal",
      },
    },
  };
}

test("runs each model serially and renders matching budgets and stored history", async () => {
  const log: string[] = [];
  const runs: CodingRun[] = [];
  vi.spyOn(api, "runCodingTask").mockImplementation(
    async (model, prompt, limit) => {
      expect(limit).toBe(2048);
      expect(challenges.map(promptFor)).toContain(prompt);
      log.push(model);
      return fakeTask(model);
    },
  );
  vi.spyOn(grader, "evaluate").mockImplementation(async () => [
    "pass",
    "pass",
    "pass",
    "pass",
    "pass",
  ]);
  vi.spyOn(api, "saveCodingRun").mockImplementation(async (r) => {
    log.push("saved");
    expect(JSON.stringify(r)).not.toContain("private code");
  });
  await runModels(
    ["a", "b", "b"],
    2048,
    new AbortController().signal,
    () => {},
    (r) => runs.push(r),
  );
  expect(log).toEqual([
    "a",
    "a",
    "a",
    "a",
    "saved",
    "b",
    "b",
    "b",
    "b",
    "saved",
  ]);
  expect(runs).toHaveLength(2);
  expect(runs[0].token_limit).toBe(2048);
  function Report() {
    const suite = useCodingSuite();
    const snapshot = {
      ollama: {
        models: [{ name: "a" }, { name: "b" }],
        loaded: [],
        reachable: true,
      },
      hardware: { thermal: "Nominal" },
    };
    return (
      <CodingBench
        snapshot={snapshot}
        busy={false}
        suite={{
          ...suite,
          runs: [runs[0], { ...runs[1], token_limit: 1024 }],
          first: "a",
          second: "b",
          limit: 2048,
        }}
      />
    );
  }
  const markup = renderToStaticMarkup(<Report />);
  expect(markup).toContain("Run both");
  expect(markup).toContain("No runs yet");
  expect(markup).toContain("Nominal → Fair → Nominal");
  expect(markup).toContain("20/20 passed");
  expect(markup).not.toContain("private code");
});

test("stopping skips the remaining tasks and never saves a partial run", async () => {
  const stop = new AbortController();
  const generate = vi
    .spyOn(api, "runCodingTask")
    .mockImplementation(async (model) => {
      stop.abort();
      return fakeTask(model);
    });
  const save = vi.spyOn(api, "saveCodingRun");
  await expect(
    runModels(
      ["a", "b"],
      1024,
      stop.signal,
      () => {},
      () => {},
    ),
  ).rejects.toHaveProperty("name", "AbortError");
  expect(generate).toHaveBeenCalledTimes(1);
  expect(save).not.toHaveBeenCalled();
});
