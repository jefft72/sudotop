import type { Verdict } from "../types";
import { challenges } from "./suite";

export async function evaluate(
  index: number,
  answer: string,
): Promise<Verdict[]> {
  const { default: Grader } = await import("./grader.worker?worker&inline");
  return new Promise((resolve, reject) => {
    const worker = new Grader();
    // Terminate the entire worker as a second bound on expensive native operations.
    const timer = setTimeout(() => {
      worker.terminate();
      resolve(challenges[index].cases.map(() => "timeout"));
    }, 4000);
    const finish = () => {
      clearTimeout(timer);
      worker.terminate();
    };
    worker.onerror = () => {
      finish();
      reject(new Error("JavaScript sandbox failed to start."));
    };
    worker.onmessage = ({ data }) => {
      finish();
      if (data.error) reject(new Error(data.error));
      else resolve(data.tests);
    };
    worker.postMessage({ index, answer });
  });
}
