mod containers;
mod git;
mod history;
mod machine;
pub mod models;
mod ollama;
mod process;
mod resources;

use history::{Result, Store};
use models::*;
use std::{
    sync::{Arc, Mutex, MutexGuard},
    time::{Instant, SystemTime, UNIX_EPOCH},
};
use tauri::{Manager, State};

fn now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64
}
fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

// Run slower integrations independently of the machine sampler. Each cache
// has one writer. A settings change invalidates results still in flight.
struct Slot<T> {
    value: T,
    updated: Option<Instant>,
    busy: bool,
    revision: u64,
}
type Cache<T> = Arc<Mutex<Slot<T>>>;
fn slot<T>(value: T) -> Cache<T> {
    Arc::new(Mutex::new(Slot {
        value,
        updated: None,
        busy: false,
        revision: 0,
    }))
}
fn reset<T>(cell: &Cache<T>, value: T) {
    let mut c = lock(cell);
    c.value = value;
    c.updated = None;
    c.revision += 1;
}
fn read_cached<T: Send + Clone + 'static>(
    cell: &Cache<T>,
    ttl: u64,
    fetch: impl FnOnce(T) -> T + Send + 'static,
) -> T {
    let mut c = lock(cell);
    if !c.busy && c.updated.is_none_or(|t| t.elapsed().as_secs() >= ttl) {
        c.busy = true;
        let old = c.value.clone();
        let revision = c.revision;
        let dest = cell.clone();
        std::thread::spawn(move || {
            let v = fetch(old);
            let mut c = lock(&dest);
            if c.revision == revision {
                c.value = v;
                c.updated = Some(Instant::now());
            }
            c.busy = false;
        });
    }
    c.value.clone()
}

struct App {
    db: Mutex<Store>,
    monitor: Mutex<machine::Monitor>,
    ai: Cache<OllamaStatus>,
    repos: Cache<Vec<RepoSummary>>,
    containers: Cache<ContainersStatus>,
    benchmark: Arc<Mutex<()>>,
    stop_coding: Arc<std::sync::atomic::AtomicBool>,
}
#[tauri::command]
async fn get_snapshot(app: State<'_, App>) -> Result<Snapshot> {
    let mut monitor = lock(&app.monitor);
    let settings = lock(&app.db).settings()?;
    let url = settings.ollama_url.clone();
    let ai = read_cached(&app.ai, 5, move |old| ollama::poll(&url, &old));
    let roots = settings.repo_roots.clone();
    let repos = read_cached(&app.repos, 30, move |old| git::scan(&roots, &old));
    let runtimes = read_cached(&app.containers, 30, |_| containers::inventory());
    let snap = monitor.sample(settings, ai, runtimes, repos)?;
    lock(&app.db).record(&snap)?;
    Ok(snap)
}
#[tauri::command]
fn get_settings(app: State<'_, App>) -> Result<Settings> {
    lock(&app.db).settings()
}
#[tauri::command]
async fn set_settings(app: State<'_, App>, settings: Settings) -> Result<()> {
    let mut s = settings.normalized();
    s.ollama_url = ollama::local_url(&s.ollama_url)?;
    if s.workspace_name.len() > 48 || s.repo_roots.len() > 16 || ![1, 2, 5].contains(&s.poll_secs) {
        return Err("Invalid workspace, interval or number of roots".into());
    }
    s.repo_roots = git::roots(&s.repo_roots)?;
    let _guard = lock(&app.monitor);
    let db = lock(&app.db);
    let old = db.settings()?;
    db.save(&s)?;
    if s.repo_roots != old.repo_roots {
        reset(&app.repos, vec![]);
    }
    if s.ollama_url != old.ollama_url {
        reset(
            &app.ai,
            OllamaStatus::unavailable(s.ollama_url, "Connecting"),
        )
    }
    Ok(())
}
#[tauri::command]
async fn get_history(app: State<'_, App>, range_secs: i64) -> Result<Vec<HistorySample>> {
    lock(&app.db).history(range_secs)
}
#[tauri::command]
async fn get_events(app: State<'_, App>, range_secs: i64) -> Result<Vec<ActivityEvent>> {
    lock(&app.db).events(range_secs)
}
#[tauri::command]
fn refresh_ollama(app: State<'_, App>) -> OllamaStatus {
    let mut c = lock(&app.ai);
    c.updated = None;
    c.value.clone()
}
#[tauri::command]
async fn list_benchmarks(app: State<'_, App>) -> Result<Vec<BenchmarkResult>> {
    lock(&app.db).benchmarks()
}
#[tauri::command]
async fn run_benchmark(
    app: State<'_, App>,
    model: String,
    prompt: String,
    num_predict: i64,
) -> Result<BenchmarkResult> {
    let url = lock(&app.db).settings()?.ollama_url;
    let gate = app.benchmark.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        let _guard = gate.try_lock().map_err(|_| "Benchmark already running")?;
        ollama::benchmark(&url, model, prompt, num_predict)
    })
    .await
    .map_err(|e| e.to_string())??;
    lock(&app.db).bench(result)
}

#[tauri::command]
async fn run_coding_task(
    app: State<'_, App>,
    model: String,
    prompt: String,
    token_limit: u16,
) -> Result<Generation> {
    let url = lock(&app.db).settings()?.ollama_url;
    let gate = app.benchmark.clone();
    let stop = app.stop_coding.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = gate.try_lock().map_err(|_| "Benchmark already running")?;
        stop.store(false, std::sync::atomic::Ordering::Relaxed);
        ollama::coding_task(&url, model, prompt, token_limit, &stop)
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
fn stop_coding_task(app: State<'_, App>) {
    app.stop_coding
        .store(true, std::sync::atomic::Ordering::Relaxed);
}
#[tauri::command]
fn list_coding_runs(app: State<'_, App>) -> Result<Vec<CodingRun>> {
    lock(&app.db).coding_runs()
}
#[tauri::command]
fn save_coding_run(app: State<'_, App>, run: CodingRun) -> Result<()> {
    lock(&app.db).save_coding_run(run)
}

#[tauri::command]
async fn scan_repos(app: State<'_, App>) -> Result<Vec<RepoSummary>> {
    let roots = lock(&app.db).settings()?.repo_roots;
    let requested = roots.clone();
    let result = tauri::async_runtime::spawn_blocking(move || git::scan(&requested, &[]))
        .await
        .map_err(|e| e.to_string())?;
    let _guard = lock(&app.monitor);
    if lock(&app.db).settings()?.repo_roots != roots {
        return Err("Workspace changed".into());
    }
    reset(&app.repos, result.clone());
    lock(&app.repos).updated = Some(Instant::now());
    Ok(result)
}
#[tauri::command]
async fn repo_detail(app: State<'_, App>, path: String) -> Result<RepoDetail> {
    let roots = lock(&app.db).settings()?.repo_roots;
    tauri::async_runtime::spawn_blocking(move || git::detail(&roots, &path))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn get_containers(app: State<'_, App>) -> Result<ContainersStatus> {
    let result = tauri::async_runtime::spawn_blocking(containers::inventory)
        .await
        .map_err(|e| e.to_string())?;
    reset(&app.containers, result.clone());
    lock(&app.containers).updated = Some(Instant::now());
    Ok(result)
}
#[tauri::command]
async fn container_logs(app: State<'_, App>, source: String, id: String) -> Result<String> {
    let known = lock(&app.containers).value.clone();
    tauri::async_runtime::spawn_blocking(move || containers::logs(&source, &id, &known))
        .await
        .map_err(|e| e.to_string())?
}

pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let store = Store::open(rusqlite::Connection::open(dir.join("sudotop.sqlite3"))?)?;
            let url = store.settings()?.ollama_url;
            app.manage(App {
                db: Mutex::new(store),
                monitor: Mutex::default(),
                repos: slot(vec![]),
                containers: slot(ContainersStatus::default()),
                ai: slot(OllamaStatus::unavailable(url, "Connecting")),
                benchmark: Arc::new(Mutex::new(())),
                stop_coding: Arc::default(),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_snapshot,
            get_history,
            get_events,
            get_settings,
            set_settings,
            refresh_ollama,
            run_benchmark,
            run_coding_task,
            stop_coding_task,
            list_coding_runs,
            save_coding_run,
            scan_repos,
            repo_detail,
            get_containers,
            container_logs,
            list_benchmarks
        ])
        .run(tauri::generate_context!())
        .expect("Could not start sudotop");
}
