import type { GradedTask, Thermal } from "../types";

export interface Challenge {
  name: string;
  spec: string;
  cases: [input: unknown, expected: unknown][];
}

// A change to prompts, cases or scoring needs a new version for comparable results.
export const VERSION = 1;
export const challenges: Challenge[] = [
  {
    name: "Deduplicate events",
    spec: "The input is an array of [string ID, integer value] pairs. Return one pair per ID, in order of first appearance, using the last value for that ID. All strings are valid IDs.",
    cases: [
      [[], []],
      [
        [
          ["a", 0],
          ["b", 3],
          ["a", 4],
        ],
        [
          ["a", 4],
          ["b", 3],
        ],
      ],
      [
        [
          ["z", 3],
          ["z", -2],
          ["z", 0],
        ],
        [["z", 0]],
      ],
      [
        [
          ["10", 5],
          ["2", 7],
          ["10", 1],
        ],
        [
          ["10", 1],
          ["2", 7],
        ],
      ],
      [
        [
          ["__proto__", 1],
          ["", 7],
          ["__proto__", 0],
          ["constructor", 2],
        ],
        [
          ["__proto__", 0],
          ["", 7],
          ["constructor", 2],
        ],
      ],
    ],
  },
  {
    name: "Merge time ranges",
    spec: "The input is an unsorted array of closed integer intervals [start,end] with start <= end. Merge overlapping ranges, including shared endpoints. Return the merged pairs in ascending order. A gap of 1 is not an overlap.",
    cases: [
      [[], []],
      [
        [
          [5, 7],
          [1, 5],
          [2, 3],
        ],
        [[1, 7]],
      ],
      [
        [
          [-2, -1],
          [-5, -3],
          [0, 2],
        ],
        [
          [-5, -3],
          [-2, -1],
          [0, 2],
        ],
      ],
      [
        [
          [9, 9],
          [1, 1],
          [1, 1],
          [1, 2],
        ],
        [
          [1, 2],
          [9, 9],
        ],
      ],
      [
        [
          [10, 13],
          [4, 9],
          [2, 6],
          [7, 12],
          [3, 4],
        ],
        [[2, 13]],
      ],
    ],
  },
  {
    name: "Longest matching sum",
    spec: "Input is an object {nums: integer[], target: integer}. Return the length of the longest contiguous subarray with sum exactly target, or 0 if none exists. Integers may be negative, positive or zero.",
    cases: [
      [{ nums: [], target: 0 }, 0],
      [{ nums: [1, -1, 5, -2, 3], target: 3 }, 4],
      [{ nums: [2, 2, 2], target: 3 }, 0],
      [{ nums: [0, 0, 0, 0], target: 0 }, 4],
      [{ nums: [4, -1, -2, 1, 0, -1], target: -3 }, 5],
    ],
  },
  {
    name: "Order dependencies",
    spec: "Input is an object mapping task names to arrays of prerequisite task names. All referenced tasks are keys. Return an array of task names in execution order, always picking the lexicographically smallest currently eligible task (JS string order). Return [] if any cycle exists.",
    cases: [
      [{ b: [], a: [], c: ["a"] }, ["a", "b", "c"]],
      [{ z: [], b: [], a: ["b"] }, ["b", "a", "z"]],
      [{ a: ["b"], b: ["a"], c: [] }, []],
      [{ a: ["a"] }, []],
      [
        {
          test: ["lib", "app"],
          app: ["lib"],
          lib: [],
          deploy: ["test"],
          build: ["lib"],
        },
        ["lib", "app", "build", "test", "deploy"],
      ],
    ],
  },
];

export function promptFor(task: Challenge) {
  return (
    "Write a synchronous JavaScript function solve(input). Return only executable JavaScript declaring solve, without imports, exports, markdown, examples or explanation. Use standard ECMAScript built-ins. " +
    task.spec
  );
}

export const totalCases = challenges.reduce((n, c) => n + c.cases.length, 0);

export function summarize(tasks: GradedTask[]) {
  const states: Thermal[] = ["Nominal", "Fair", "Serious", "Critical"];
  const thermal = tasks.map((t) =>
    states.findIndex((v) => v === t.metrics.resources.thermal_peak),
  );
  const peak = tasks.reduce(
    (max, t) => Math.max(max, t.metrics.resources.peak_bytes ?? 0),
    0,
  );
  const tokens = tasks.reduce((sum, t) => sum + t.metrics.eval_count, 0);
  const generation = tasks.reduce((sum, t) => sum + t.metrics.eval_ns, 0);
  const tests = tasks.flatMap((t) => t.tests);
  return {
    passed: tests.filter((v) => v === "pass").length,
    count: tests.length,
    solved: tasks.filter(
      (t) => t.tests.length > 0 && t.tests.every((v) => v === "pass"),
    ).length,
    speed: generation > 0 ? (tokens * 1e9) / generation : null,
    duration: tasks.reduce((sum, t) => sum + t.metrics.total_duration_ns, 0),
    baseline: tasks[0]?.metrics.resources.baseline_bytes,
    peak: peak || null,
    start: tasks[0]?.metrics.resources.thermal_start,
    worst: states[Math.max(-1, ...thermal)] ?? null,
    end: tasks.at(-1)?.metrics.resources.thermal_end,
  };
}
