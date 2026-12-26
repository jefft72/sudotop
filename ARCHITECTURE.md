# VECTOR - Architecture

## Boundaries
- Rust backend (src-tauri/src): native data collection only. Collectors parse read-only system commands and local service APIs, then return typed serde JSON. No presentation logic.
- Frontend (src): application state, command registry, visualization, and views. It never shells out and never fabricates values.
- Persistence: SQLite file in the app data directory. Samples are inserted on each poll and pruned to a 7 day retention window. Events are derived by diffing consecutive snapshots.
- Integrations: Ollama HTTP client (plain TcpStream, no extra crate), git CLI, Docker CLI, Apple container CLI. Each adapter returns an explicit unavailable result when the service is missing or unreachable.
- Commands: a typed registry in src/lib/commands.ts. Command input is matched against registry entries only. Arbitrary input is never executed.

## Telemetry sources (macOS, unprivileged)
- Hardware and uptime: sysctl (machdep.cpu.brand_string, hw.ncpu, hw.memsize, kern.boottime).
- Memory: vm_stat page counts, plus top PhysMem line for compressor and swap counters.
- CPU aggregate and load: top -l 1 -n 0. Per-core: Mach host_processor_info.
- Disk throughput: iostat -d -c 2 (second sample is the interval rate).
- Network: netstat -ib, summed over non-loopback physical interfaces, differenced between polls.
- Battery: pmset -g batt for charge state, system_profiler SPPowerDataType (cached 10 minutes) for health and cycle count.
- Processes: ps -A -o pid,ppid,comm,%cpu,rss,etime,state.
- GPU and power draw: no reliable unprivileged public API. Reported as unavailable rather than estimated.

## Polling
The frontend polls get_snapshot every 2 seconds by default (1s, 2s, 5s selectable in Settings). Each snapshot appends one history sample. Hidden windows do not poll faster than 5 seconds.

## Data model
HistorySample: ts, cpu_pct, mem_used_bytes, mem_pct, mem_pressure, disk_read_bps, disk_write_bps, net_in_bps, net_out_bps, battery_pct, core_pcts (JSON).
Event: id, ts, kind, title, detail, severity.
Repo: path, name, branch, status counts, ahead/behind, last commit, contributors, languages.
