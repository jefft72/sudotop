import { expect, test } from "vitest";
import { fmtBytes, fmtRate, fmtPct, fmtUptime } from "./format";

test("rates are displayed in bytes per second", () => {
  expect(fmtRate(1024)).toBe("1.0 KiB/s");
  expect(fmtRate(0)).toBe("0 B/s");
  expect(fmtBytes(48 * 1024 ** 3)).toBe("48.0 GiB");
});
test("missing readings stay distinguishable from zero", () => {
  expect(fmtRate(null)).toBe("-");
  expect(fmtPct(NaN)).toBe("-");
  expect(fmtPct(0)).toBe("0%");
  expect(fmtUptime(86461)).toBe("1d 0h");
});
