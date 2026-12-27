import variant from "@jitl/quickjs-singlefile-mjs-release-sync";
import { newQuickJSWASMModuleFromVariant } from "quickjs-emscripten-core";
import type { Verdict } from "../types";
import type { Challenge } from "./suite";

const engine = newQuickJSWASMModuleFromVariant(variant);

function extract(answer: string) {
  const stripped = answer.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const block = stripped.match(/```(?:javascript|js)?\s*\n([\s\S]*?)```/i);
  return (block?.[1] ?? stripped).trim().replace(/^export\s+(default\s+)?/, "");
}

export async function grade(
  task: Challenge,
  answer: string,
): Promise<Verdict[]> {
  const vm = await engine;
  const code = extract(answer);
  return task.cases.map(([input, expected]): Verdict => {
    if (!code) return "no_code";
    // A fresh isolated runtime per case. Only the input enters the guest.
    // Compare the serialized result here so the guest never gets the expected answer.
    const source =
      '"use strict";\n' +
      code +
      "\n;JSON.stringify(solve(" +
      JSON.stringify(input) +
      "))";
    const deadline = performance.now() + 150;
    let expired = false;
    try {
      const result = vm.evalCode(source, {
        memoryLimitBytes: 8 * 1024 * 1024,
        maxStackSizeBytes: 256 * 1024,
        shouldInterrupt: () => (expired = performance.now() >= deadline),
      });
      if (expired) return "timeout";
      return result === JSON.stringify(expected) ? "pass" : "wrong";
    } catch {
      return expired ? "timeout" : "error";
    }
  });
}
