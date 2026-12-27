import { test, expect } from "vitest";
import { challenges, promptFor, summarize, totalCases } from "./suite";
import { grade } from "./grade";
import type { GradedTask } from "../types";

const references = [
  "function solve(items){return Array.from(new Map(items))}",
  "function solve(a){let out=[];for (const [lo,hi] of a.sort((x,y)=>x[0]-y[0])){let last=out.at(-1);if(last&&lo<=last[1]) last[1]=Math.max(last[1],hi);else out.push([lo,hi]);}return out}",
  "function solve({nums,target}){let best=0;for(let i=0;i<nums.length;i++){let sum=0;for(let j=i;j<nums.length;j++){sum+=nums[j];if(sum===target)best=Math.max(best,j-i+1)}}return best}",
  "function solve(graph){let out=[];while(Object.keys(graph).length){const task=Object.keys(graph).sort().find(k=>graph[k].every(dep=>out.includes(dep)));if(!task)return [];out.push(task);delete graph[task]}return out}",
];

test("the versioned prompts and independent solutions pass all 20 fixtures", async () => {
  expect(totalCases).toBe(20);
  for (const [index, task] of challenges.entries()) {
    expect(promptFor(task).length).toBeLessThan(2048);
    expect(await grade(task, references[index])).toEqual(Array(5).fill("pass"));
  }
});

test("only JavaScript is graded and state is fresh for each case", async () => {
  const task = challenges[0];
  const code =
    "```js\nexport function solve(items){if(globalThis.seen)throw 1;globalThis.seen=true;return Array.from(new Map(items))}\n```";
  expect(await grade(task, code)).toEqual(Array(5).fill("pass"));
  expect(await grade(task, "")).toEqual(Array(5).fill("no_code"));
  expect(await grade(task, "function solve(")).toEqual(Array(5).fill("error"));
  expect(await grade(task, "const solve = () => []")).toEqual([
    "pass",
    "wrong",
    "wrong",
    "wrong",
    "wrong",
  ]);
});

test("sandbox has no host bridge and interrupts loops and excessive allocation", async () => {
  const single = { ...challenges[0], cases: challenges[0].cases.slice(0, 1) };
  expect(
    await grade(
      single,
      "function solve(){return ['process','require','document','fetch','__TAURI_INTERNALS__'].filter(k=>k in globalThis)}",
    ),
  ).toEqual(["pass"]);
  expect(await grade(single, "function solve(){while(true){}}")).toEqual([
    "timeout",
  ]);
  expect(
    await grade(single, "function solve(){return new ArrayBuffer(32000000)}"),
  ).toEqual(["error"]);
  expect(await grade(single, references[0])).toEqual(["pass"]);
});

test("summaries weight throughput by generation time and expose missing readings", () => {
  const tasks: GradedTask[] = [1, 2].map((n) => ({
    tests: n === 1 ? ["pass", "pass"] : ["wrong", "pass"],
    truncated: false,
    metrics: {
      model: "test",
      id: 0,
      ts: 0,
      eval_count: 30,
      eval_ns: n * 1e9,
      prompt_eval_ns: 0,
      prompt_tokens: 0,
      tokens_per_sec: 30 / n,
      prompt_tokens_per_sec: 0,
      total_duration_ns: 3e9,
      time_to_first_token_ms: null,
      resources: {
        peak_bytes: n === 1 ? null : 90,
        baseline_bytes: 45,
        thermal_start: "Nominal",
        thermal_peak: n === 1 ? "Serious" : "Fair",
        thermal_end: "Fair",
      },
    },
  }));
  expect(summarize(tasks)).toMatchObject({
    passed: 3,
    solved: 1,
    count: 4,
    speed: 20,
    duration: 6e9,
    baseline: 45,
    peak: 90,
    worst: "Serious",
    end: "Fair",
  });
  expect(summarize([])).toMatchObject({ peak: null, worst: null, speed: null });
});
