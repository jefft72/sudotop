export type ViewId =
  | "overview"
  | "machine"
  | "intelligence"
  | "repositories"
  | "containers"
  | "processes"
  | "infrastructure"
  | "activity"
  | "settings";

export interface Battery {
  percent: number | null;
  state: string; // charging | discharging | charged | unknown
  source: string;
  remaining_minutes: number | null;
  health_percent: number | null;
  cycle_count: number | null;
  condition: string | null;
  available: boolean;
  reason?: string;
}

export interface MemoryInfo {
  total_bytes: number;
  used_bytes: number;
  free_bytes: number;
  wired_bytes: number;
  active_bytes: number;
  inactive_bytes: number;
  compressed_bytes: number;
  swap_used_bytes: number;
  swap_total_bytes: number;
  pressure: "normal" | "warning" | "critical" | "unknown";
  page_size: number;
  available: boolean;
  reason?: string;
}

export interface Hardware {
  cpu_brand: string | null;
  cpu_cores: number | null;
  memory_bytes: number | null;
  uptime_secs: number | null;
  load_1: number | null;
  load_5: number | null;
  load_15: number | null;
  thermal?: string;
  disk_total?: number;
  disk_free?: number;
  os_version: string | null;
  available: boolean;
}

export interface ProcessInfo {
  pid: number;
  ppid: number;
  name: string;
  cpu_pct: number;
  rss_bytes: number;
  elapsed: string;
  state: string;
}

export interface OllamaModel {
  name: string;
  size_bytes: number;
  modified_at: string;
  digest: string;
  details?: {
    family?: string;
    parameter_size?: string;
    quantization?: string;
    format?: string;
  };
  loaded: boolean;
  size_vram_bytes?: number;
  expires_at?: string;
  context_length?: number | null;
  max_context?: number | null;
  capabilities?: string[];
}

export interface OllamaStatus {
  reachable: boolean;
  url: string;
  version: string | null;
  models: OllamaModel[];
  loaded: OllamaModel[];
  reason?: string;
  latency_ms: number | null;
}

export interface ContainerInfo {
  memory_limit: number | null;
  cpu_limit: number | null;
  id: string;
  name: string;
  image: string;
  status: string;
  state: string;
  uptime_secs: number | null;
  ports: string[];
  cpu_pct: number | null;
  memory_bytes: number | null;
  source: "docker" | "apple";
}

export interface ContainersStatus {
  docker_available: boolean;
  docker_reason?: string;
  apple_available: boolean;
  apple_reason?: string;
  containers: ContainerInfo[];
  images: { source: string; name: string; size_bytes: number | null }[];
}

export interface RepoSummary {
  path: string;
  name: string;
  branch: string | null;
  detached: boolean;
  dirty_count: number;
  staged_count: number;
  untracked_count: number;
  ahead: number | null;
  behind: number | null;
  last_commit: {
    hash: string;
    subject: string;
    author: string;
    ts: number;
  } | null;
  contributors: { name: string; commits: number }[];
  commit_count_30d: number;
  languages: { name: string; bytes: number }[];
  error?: string;
}

export interface Snapshot {
  gpu?: {
    utilization: number;
    renderer: number | null;
    tiler: number | null;
  } | null;
  ts: number;
  bridge: boolean;
  hardware: Hardware;
  cpu_pct: number | null;
  cpu_user: number | null;
  cpu_sys: number | null;
  cpu_idle: number | null;
  cores: number[];
  memory: MemoryInfo;
  disk_read_bps: number | null;
  disk_write_bps: number | null;
  net_in_bps: number | null;
  net_out_bps: number | null;
  battery: Battery;
  processes: ProcessInfo[];
  process_count: number | null;
  ollama: OllamaStatus;
  containers: ContainersStatus;
  repos: RepoSummary[];
  settings: Settings;
}

export interface HistorySample {
  gpu_pct: number | null;
  ts: number;
  cpu_pct: number | null;
  mem_pct: number | null;
  mem_used_bytes: number | null;
  model_bytes?: number | null;
  disk_read_bps: number | null;
  disk_write_bps: number | null;
  net_in_bps: number | null;
  net_out_bps: number | null;
  battery_pct: number | null;
  cores: number[];
}

export interface ActivityEvent {
  id: number;
  ts: number;
  kind: string;
  title: string;
  detail: string;
  severity: "info" | "ok" | "warn" | "critical";
}

export interface Settings {
  workspace_name: string;
  poll_secs: number;
  ollama_url: string;
  repo_roots: string[];
  reduce_motion: boolean;
}

export type Thermal = "Nominal" | "Fair" | "Serious" | "Critical";
export interface Resources {
  baseline_bytes: number | null;
  peak_bytes: number | null;
  thermal_start: Thermal | null;
  thermal_peak: Thermal | null;
  thermal_end: Thermal | null;
}
export type Verdict = "pass" | "wrong" | "error" | "timeout" | "no_code";
export interface Generation {
  metrics: BenchmarkResult;
  answer: string;
  truncated: boolean;
}
export interface GradedTask {
  metrics: BenchmarkResult;
  truncated: boolean;
  tests: Verdict[];
}
export type TokenLimit = 1024 | 2048;
export interface CodingRun {
  version: number;
  token_limit: TokenLimit;
  tasks: GradedTask[];
}
export interface BenchmarkResult {
  resources: Resources;
  id: number;
  ts: number;
  model: string;
  prompt_tokens: number;
  eval_count: number;
  eval_ns: number;
  prompt_eval_ns: number;
  total_duration_ns: number;
  tokens_per_sec: number;
  prompt_tokens_per_sec: number;
  time_to_first_token_ms: number | null;
}

export interface RepoDetail {
  summary: RepoSummary;
  branches: {
    name: string;
    current: boolean;
    ahead: number | null;
    behind: number | null;
  }[];
  log: {
    hash: string;
    short: string;
    subject: string;
    author: string;
    ts: number;
    refs: string;
  }[];
  patch: string;
  diff_stat: string;
  status_lines: string[];
  file_changes: {
    path: string;
    status: string;
    insertions: number;
    deletions: number;
  }[];
}
