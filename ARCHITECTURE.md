# sudotop architecture

## Sampling

React schedules the next sample after the previous request settles.
Polling defaults to two seconds and slows to ten seconds when the document is hidden.
The Tauri host serializes machine sampling, but refreshes cached Ollama, repository and runtime inventories independently.
The normal refresh intervals are five seconds for Ollama and thirty seconds for repositories and containers.
The monitor records observations only while the app is open.

## Machine counters

The Objective-C bridge in `host.m` exports one owned JSON buffer per sample.
Mach provides CPU ticks and VM page counts.
Used memory combines nonpurgeable internal pages, wired pages and the compressor footprint.
Activity categories and used memory describe different views of these pages.
IOKit supplies block device totals and optional driver utilization counters.
The route interface table supplies cumulative bytes for en interfaces.
Foundation provides thermal state and hardware information.
Rust computes deltas using elapsed time and rejects a missing baseline or reset counter.
The process table reads names and resource usage from ps without command arguments.
Battery state refreshes every five seconds, while profiler health data is cached for ten minutes.

## Integrations

The frontend invokes typed Tauri commands through `src/lib/api.ts`.
The command palette searches a fixed registry.
Ollama requests are restricted to loopback with proxy use and redirects disabled.
Only the benchmark paths request generation.
Both modes use the same Rust mutex, check the loaded-model list and request unload after each task.
A scoped sampler records whole-host RAM and macOS thermal pressure independently of the UI refresh rate.
Coding tasks send the final answer to a dedicated worker that runs a fresh QuickJS WebAssembly runtime per test.
The worker compares the result outside the guest, which has no host callbacks or module loader.
The app records complete sets of four tasks with the suite version, token limit, test verdicts and request metrics.
The Git adapter accepts configured folders, avoids remote fetches and disables optional locks, external diff tools and text conversion.
The container adapter reads local runtime inventories, published ports, resource information and bounded logs.
Container IDs must belong to the current inventory.
External commands use argument arrays, timeouts and output limits.

## Persistence

A local SQLite database in WAL mode stores preferences, time-indexed samples, derived events and benchmark summaries.
History requests select the latest reading per time bucket for roughly 900 points or fewer per chart.
Raw samples older than an hour are thinned to one per minute.
Pruning runs during collection at five-minute intervals.
Event detection compares successive snapshots and avoids treating a lost runtime connection as a model unload or container stop.
The database retains the latest 50 complete coding runs separately from speed benchmarks.
No process lists, repository diffs, inference prompts, generated code or container logs are persisted.
