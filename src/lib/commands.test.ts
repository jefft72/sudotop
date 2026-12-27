import { expect, test } from "vitest";
import { COMMANDS, searchCommands } from "./commands";

test("every command resolves from its display name", () => {
  for (const cmd of COMMANDS)
    expect(searchCommands(cmd.label.toLowerCase())[0]).toEqual(cmd);
});

test("search handles aliases, subsequences and unmatched input", () => {
  expect(searchCommands("ram")[0].id).toBe("memory");
  expect(searchCommands("prcss")[0].id).toBe("processes");
  expect(searchCommands("no such command xyz")).toEqual([]);
});

test("recent commands lead the list without displacing other commands", () => {
  const results = searchCommands("", ["infra", "gpu", "removed"]);
  expect(results.slice(0, 2).map((c) => c.id)).toEqual(["infra", "gpu"]);
  expect(new Set(results).size).toBe(COMMANDS.length);
});

test("coding benchmarks resolve from the command palette", () => {
  expect(searchCommands("benchmark")[0]).toMatchObject({
    view: "intelligence",
    focus: "benchmark",
  });
});

test("power history opens the battery series directly", () => {
  expect(searchCommands("power history")[0]).toMatchObject({
    view: "overview",
    focus: "power",
  });
});
