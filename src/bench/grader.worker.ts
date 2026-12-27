import { grade } from "./grade";
import { challenges } from "./suite";

self.onmessage = async ({
  data,
}: {
  data: { index: number; answer: string };
}) => {
  try {
    const tests = await grade(challenges[data.index], data.answer);
    self.postMessage({ tests });
  } catch {
    self.postMessage({
      error: "Could not initialize the local JavaScript sandbox.",
    });
  }
};
