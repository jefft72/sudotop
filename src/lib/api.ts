import type {
  ActivityEvent,
  BenchmarkResult,
  CodingRun,
  Generation,
  TokenLimit,
  ContainersStatus,
  HistorySample,
  OllamaStatus,
  RepoDetail,
  RepoSummary,
  Settings,
  Snapshot,
} from "../types";

const isTauri =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export const hasNativeBridge = () => isTauri;

async function invoke<T>(
  cmd: string,
  args?: Record<string, unknown>,
): Promise<T> {
  const { invoke: tauriInvoke } = await import("@tauri-apps/api/core");
  return tauriInvoke<T>(cmd, args);
}

export const api = {
  async getSnapshot(): Promise<Snapshot | null> {
    if (!isTauri) return null;
    return invoke<Snapshot>("get_snapshot");
  },
  async getHistory(rangeSecs: number): Promise<HistorySample[]> {
    if (!isTauri) return [];
    return invoke<HistorySample[]>("get_history", { rangeSecs });
  },
  async getEvents(rangeSecs: number): Promise<ActivityEvent[]> {
    if (!isTauri) return [];
    return invoke<ActivityEvent[]>("get_events", { rangeSecs });
  },
  async getSettings(): Promise<Settings | null> {
    if (!isTauri) return null;
    try {
      return await invoke<Settings>("get_settings");
    } catch {
      return null;
    }
  },
  async setSettings(s: Settings): Promise<boolean> {
    if (!isTauri) return false;
    try {
      await invoke("set_settings", { settings: s });
      return true;
    } catch {
      return false;
    }
  },
  async scanRepos(): Promise<RepoSummary[]> {
    if (!isTauri) return [];
    try {
      return await invoke<RepoSummary[]>("scan_repos");
    } catch {
      return [];
    }
  },
  async repoDetail(path: string): Promise<RepoDetail | null> {
    if (!isTauri) return null;
    try {
      return await invoke<RepoDetail>("repo_detail", { path });
    } catch {
      return null;
    }
  },
  async containerLogs(source: string, id: string): Promise<string> {
    if (!isTauri)
      return "Native bridge unavailable. Launch the desktop app to read container logs.";
    try {
      return await invoke<string>("container_logs", { source, id });
    } catch (e) {
      return String(e);
    }
  },
  async refreshOllama(): Promise<OllamaStatus | null> {
    if (!isTauri) return null;
    try {
      return await invoke<OllamaStatus>("refresh_ollama");
    } catch {
      return null;
    }
  },
  async runBenchmark(
    model: string,
    prompt: string,
    numPredict: number,
  ): Promise<BenchmarkResult | string> {
    if (!isTauri) return "Native bridge unavailable.";
    try {
      return await invoke<BenchmarkResult>("run_benchmark", {
        model,
        prompt,
        numPredict,
      });
    } catch (e) {
      return String(e);
    }
  },
  runCodingTask: (model: string, prompt: string, tokenLimit: TokenLimit) =>
    invoke<Generation>("run_coding_task", { model, prompt, tokenLimit }),
  stopCodingTask: () => invoke<void>("stop_coding_task"),
  saveCodingRun: (run: CodingRun) => invoke<void>("save_coding_run", { run }),
  listCodingRuns: () =>
    isTauri ? invoke<CodingRun[]>("list_coding_runs") : Promise.resolve([]),
  async listBenchmarks(): Promise<BenchmarkResult[]> {
    if (!isTauri) return [];
    try {
      return await invoke<BenchmarkResult[]>("list_benchmarks");
    } catch {
      return [];
    }
  },
  async getContainers(): Promise<ContainersStatus | null> {
    if (!isTauri) return null;
    try {
      return await invoke<ContainersStatus>("get_containers");
    } catch {
      return null;
    }
  },
};
