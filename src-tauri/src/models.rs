use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Battery {
    pub percent: Option<f64>,
    pub state: String,
    pub source: String,
    pub remaining_minutes: Option<i64>,
    pub health_percent: Option<f64>,
    pub cycle_count: Option<i64>,
    pub condition: Option<String>,
    pub available: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

impl Default for Battery {
    fn default() -> Self {
        Self {
            percent: None,
            state: "unknown".into(),
            source: "unknown".into(),
            remaining_minutes: None,
            health_percent: None,
            cycle_count: None,
            condition: None,
            available: false,
            reason: Some("Battery information unavailable".into()),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MemoryInfo {
    pub total_bytes: u64,
    pub used_bytes: u64,
    pub free_bytes: u64,
    pub wired_bytes: u64,
    pub active_bytes: u64,
    pub inactive_bytes: u64,
    pub compressed_bytes: u64,
    pub swap_used_bytes: u64,
    pub swap_total_bytes: u64,
    pub pressure: String,
    pub page_size: u64,
    pub available: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

impl Default for MemoryInfo {
    fn default() -> Self {
        Self {
            total_bytes: 0,
            used_bytes: 0,
            free_bytes: 0,
            wired_bytes: 0,
            active_bytes: 0,
            inactive_bytes: 0,
            compressed_bytes: 0,
            swap_used_bytes: 0,
            swap_total_bytes: 0,
            pressure: "unknown".into(),
            page_size: 16384,
            available: false,
            reason: Some("vm_stat unavailable".into()),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct Hardware {
    pub cpu_brand: Option<String>,
    pub cpu_cores: Option<u32>,
    pub memory_bytes: Option<u64>,
    pub uptime_secs: Option<i64>,
    pub load_1: Option<f64>,
    pub load_5: Option<f64>,
    pub load_15: Option<f64>,
    pub os_version: Option<String>,
    pub thermal: Option<String>,
    pub disk_free: Option<u64>,
    pub disk_total: Option<u64>,
    pub available: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProcessInfo {
    pub pid: i64,
    pub ppid: i64,
    pub name: String,
    pub cpu_pct: f64,
    pub rss_bytes: u64,
    pub elapsed: String,
    pub state: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct ModelDetails {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub family: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub parameter_size: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub quantization: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub format: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OllamaModel {
    pub name: String,
    pub size_bytes: u64,
    pub modified_at: String,
    pub digest: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub details: Option<ModelDetails>,
    pub loaded: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub size_vram_bytes: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub expires_at: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub context_length: Option<u64>,
    pub max_context: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub capabilities: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OllamaStatus {
    pub reachable: bool,
    pub url: String,
    pub version: Option<String>,
    pub models: Vec<OllamaModel>,
    pub loaded: Vec<OllamaModel>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    pub latency_ms: Option<f64>,
}

impl OllamaStatus {
    pub fn unavailable(url: impl Into<String>, reason: impl Into<String>) -> Self {
        Self {
            reachable: false,
            url: url.into(),
            version: None,
            models: Vec::new(),
            loaded: Vec::new(),
            reason: Some(reason.into()),
            latency_ms: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ContainerInfo {
    pub cpu_limit: Option<f64>,
    pub memory_limit: Option<u64>,
    pub id: String,
    pub name: String,
    pub image: String,
    pub status: String,
    pub state: String,
    pub uptime_secs: Option<i64>,
    pub ports: Vec<String>,
    pub cpu_pct: Option<f64>,
    pub memory_bytes: Option<u64>,
    pub source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ContainerImage {
    pub source: String,
    pub name: String,
    pub size_bytes: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ContainersStatus {
    pub docker_available: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub docker_reason: Option<String>,
    pub apple_available: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub apple_reason: Option<String>,
    pub containers: Vec<ContainerInfo>,
    pub images: Vec<ContainerImage>,
}

impl Default for ContainersStatus {
    fn default() -> Self {
        Self {
            docker_available: false,
            docker_reason: Some("Docker CLI unavailable".into()),
            apple_available: false,
            apple_reason: Some("Apple container CLI unavailable".into()),
            containers: Vec::new(),
            images: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CommitSummary {
    pub hash: String,
    pub subject: String,
    pub author: String,
    pub ts: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Contributor {
    pub name: String,
    pub commits: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LanguageStat {
    pub name: String,
    pub bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct RepoSummary {
    pub path: String,
    pub name: String,
    pub branch: Option<String>,
    pub detached: bool,
    pub dirty_count: i64,
    pub staged_count: i64,
    pub untracked_count: i64,
    pub ahead: Option<i64>,
    pub behind: Option<i64>,
    pub last_commit: Option<CommitSummary>,
    pub contributors: Vec<Contributor>,
    pub commit_count_30d: i64,
    pub languages: Vec<LanguageStat>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Gpu {
    pub utilization: f64,
    pub renderer: Option<f64>,
    pub tiler: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Snapshot {
    pub gpu: Option<Gpu>,
    pub ts: i64,
    pub bridge: bool,
    pub hardware: Hardware,
    pub cpu_pct: Option<f64>,
    pub cpu_user: Option<f64>,
    pub cpu_sys: Option<f64>,
    pub cpu_idle: Option<f64>,
    pub cores: Vec<f64>,
    pub memory: MemoryInfo,
    pub disk_read_bps: Option<f64>,
    pub disk_write_bps: Option<f64>,
    pub net_in_bps: Option<f64>,
    pub net_out_bps: Option<f64>,
    pub battery: Battery,
    pub processes: Vec<ProcessInfo>,
    pub process_count: Option<i64>,
    pub ollama: OllamaStatus,
    pub containers: ContainersStatus,
    pub repos: Vec<RepoSummary>,
    pub settings: Settings,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HistorySample {
    #[serde(default)]
    pub gpu_pct: Option<f64>,
    pub ts: i64,
    pub cpu_pct: Option<f64>,
    pub mem_pct: Option<f64>,
    pub mem_used_bytes: Option<u64>,
    #[serde(default)]
    pub model_bytes: Option<u64>,
    pub disk_read_bps: Option<f64>,
    pub disk_write_bps: Option<f64>,
    pub net_in_bps: Option<f64>,
    pub net_out_bps: Option<f64>,
    pub battery_pct: Option<f64>,
    pub cores: Vec<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ActivityEvent {
    pub id: i64,
    pub ts: i64,
    pub kind: String,
    pub title: String,
    pub detail: String,
    pub severity: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Settings {
    pub workspace_name: String,
    pub poll_secs: i64,
    pub ollama_url: String,
    pub repo_roots: Vec<String>,
    pub reduce_motion: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            workspace_name: "Local".into(),
            poll_secs: 2,
            ollama_url: "http://127.0.0.1:11434".into(),
            repo_roots: Vec::new(),
            reduce_motion: false,
        }
    }
}

impl Settings {
    pub fn normalized(mut self) -> Self {
        self.poll_secs = self.poll_secs.clamp(1, 30);
        if self.ollama_url.trim().is_empty() {
            self.ollama_url = "http://127.0.0.1:11434".into();
        }
        if self.workspace_name.trim().is_empty() {
            self.workspace_name = "Local".into();
        }
        self.repo_roots.retain(|r| !r.trim().is_empty());
        self
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BenchmarkResult {
    pub id: i64,
    pub ts: i64,
    pub model: String,
    pub prompt_tokens: i64,
    pub eval_count: i64,
    pub eval_ns: i64,
    pub prompt_eval_ns: i64,
    pub total_duration_ns: i64,
    pub tokens_per_sec: f64,
    pub prompt_tokens_per_sec: f64,
    pub time_to_first_token_ms: Option<f64>,
    #[serde(default)]
    pub resources: Resources,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Resources {
    pub baseline_bytes: Option<u64>,
    pub peak_bytes: Option<u64>,
    pub thermal_start: Option<Thermal>,
    pub thermal_peak: Option<Thermal>,
    pub thermal_end: Option<Thermal>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
pub enum Thermal {
    Nominal,
    Fair,
    Serious,
    Critical,
}

// The raw answer crosses the bridge once for grading. Only GradedTask is persisted.
#[derive(Serialize)]
pub struct Generation {
    pub metrics: BenchmarkResult,
    pub answer: String,
    pub truncated: bool,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Verdict {
    Pass,
    Wrong,
    Error,
    Timeout,
    NoCode,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct GradedTask {
    pub metrics: BenchmarkResult,
    pub truncated: bool,
    pub tests: [Verdict; 5],
}

fn default_coding_limit() -> u16 {
    1024
}

#[derive(Debug, Serialize, Deserialize)]
pub struct CodingRun {
    pub version: u8,
    #[serde(default = "default_coding_limit")]
    pub token_limit: u16,
    pub tasks: [GradedTask; 4],
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BranchInfo {
    pub name: String,
    pub current: bool,
    pub ahead: Option<i64>,
    pub behind: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LogEntry {
    pub hash: String,
    pub short: String,
    pub subject: String,
    pub author: String,
    pub ts: i64,
    pub refs: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FileChange {
    pub path: String,
    pub status: String,
    pub insertions: i64,
    pub deletions: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RepoDetail {
    pub summary: RepoSummary,
    pub branches: Vec<BranchInfo>,
    pub log: Vec<LogEntry>,
    pub diff_stat: String,
    pub patch: String,
    pub status_lines: Vec<String>,
    pub file_changes: Vec<FileChange>,
}
