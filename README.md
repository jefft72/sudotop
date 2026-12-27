# sudotop

A local desktop monitor for macOS that puts CPU, GPU, memory pressure, storage, network, battery, processes, Ollama, Git and containers on a single timeline.

## Launch

From the repository root, run

```sh
npm start
```

This opens the local release bundle at `src-tauri/target/release/bundle/macos/sudotop.app`.
On the first launch, the script installs missing Node dependencies and builds the bundle.
After changing source code, use `npm run tauri:build` to refresh the release bundle or `npm run tauri:dev` for live development.
Quit the old copy before reopening a rebuilt bundle.

Building requires macOS 12 or later, Node 22 or later, npm, a current stable Rust toolchain and the Apple Command Line Tools.
The launcher prefers an explicitly set `DEVELOPER_DIR` and otherwise uses standalone Command Line Tools when installed.
It leaves system developer settings untouched.

## Everyday controls

- Press **⌘K**, type a command, then press Return.
  Use Tab to complete, the arrow keys to select, and Escape to dismiss.
- Try `CPU`, `GPU`, `MEMORY`, `POWER HISTORY`, `AI COMPARE`, `AI BENCHMARK`, `GIT STATUS`, `PROCESSES` or `EVENTS`.
- Toggle series with the chart legend.
  Hover to inspect a sample.
  The left axis shows percentages and the right axis shows bytes per second.
- Select an event to mark its time on Overview.
  A gap means no continuous sample was available.
- In Settings, add a trusted local repository or a folder containing repositories, one path per line.
  Save, then use Scan under Repositories.
- Select a process to inspect its latest CPU and resident memory.
  Process CPU can exceed 100% across cores.
- Choose a five-second interval to reduce collection frequency.
  Hidden windows request one reading every ten seconds when macOS allows timers to run.

## Coding benchmark

Press **⌘K**, enter `AI BENCHMARK` and select one installed model or a pair to run sequentially.
The app checks its isolated grader before enabling **Run suite** or **Run both**.
Wait for any resident models to unload before starting.
You can continue using the dashboard while a run is active.
Stop requests take effect at a stream update or when the current request ends.

JavaScript v1 covers deduplication, merging intervals, subarray sums and dependency ordering.
Each challenge asks for a synchronous `solve(input)` function and has five hidden cases.
Every passing case earns one point out of 20 and a solved challenge requires all five.
Expand a row for the problem, individual verdicts, truncation and timing.
Scores describe these four short tasks only.
They do not measure repository editing or long agent sessions.

Each task starts unloaded and requests a 4,096-token context, a 1,024 or 2,048 token generation limit and temperature zero.
The comparison shows the latest complete run for each model at the selected limit.
The budget includes reasoning, so a thinking model can hit its limit before returning code.
Tokens per second uses total generated tokens divided by total generation time.
Reported duration sums Ollama request times, including loads.
The app samples whole-Mac RAM and macOS thermal pressure before, during and after each request at 500 ms intervals.
Short peaks can be missed and other apps affect these readings.
Thermal state uses macOS pressure categories.

The grader runs in a dedicated worker using QuickJS compiled to WebAssembly.
Each test gets a fresh runtime with an 8 MiB heap limit, a 256 KiB stack limit and a 150 ms interrupt deadline.
The worker terminates after four seconds per challenge.
The app stores the latest 50 complete coding reports locally, excluding prompts, answers and reasoning.

## Local data and limits

Telemetry is read-only.
The app requests no administrator permissions.
CPU and I/O rates need two readings.
GPU counters depend on the Mac graphics driver.
Package wattage is unavailable.

Ollama discovery uses the loopback API at `http://127.0.0.1:11434` by default.
Installed context capacity and active context are separate.
Only an explicit benchmark requests generation.
Both benchmark modes check for resident models, set a 90-second timeout per request and request immediate unload after completion.
The custom speed test requests 2,048 context tokens and 16 to 128 output tokens.
The model server controls actual memory use and cancellation.
The first-token timer includes model loading and the first response or reasoning chunk.
The client saves timings, counts and resource readings, excluding prompts and responses.

Git reads up to 64 repositories from configured paths and direct children.
History displays the latest 100 commits and tracked changes against HEAD.
Ahead and behind counts reflect local tracking refs.
Docker uses a local Unix socket and Apple Container uses its local CLI.
Stop or start services separately.
Logs are fetched on demand and do not enter the history database.
Cloud, database and VM connections are future integrations.

The app stores settings, samples, benchmark metrics and events under `~/Library/Application Support/com.jefft72.sudotop/`.
The database keeps raw readings for one hour, minute samples for seven days, up to 10,000 events over seven days and up to 500 benchmarks over 30 days.
Recent command names stay in the webview's local storage.

## Development checks

```sh
npm ci
npm run lint
npm test
npm run build
npm run check:rust
npm run tauri:build
```

Run native tests on a Mac where the test process can read host counters.
Use `npm run dev` for a browser-only preview without telemetry.
Open `/tests/layout.html` on that server to inspect the four target viewport sizes.
Run `npm run format` for the frontend and `cargo fmt --manifest-path src-tauri/Cargo.toml` for Rust.
