# VECTOR

VECTOR is a local-first engineering command center for macOS: machine telemetry, local AI (Ollama), Git repositories, containers, processes, and a keyboard-first command system in one instrument-like interface.

## Develop

```sh
npm install
npm run dev        # web preview of the frontend (native bridge unavailable in a plain browser)
npm run tauri dev  # full desktop app with real telemetry
```

## Build

```sh
npm run build
npm run tauri build
```

## Requirements
- macOS on Apple Silicon
- Node 20 or newer, Rust stable, Xcode command line tools
- Optional, for their respective panels: Ollama, Docker, Apple container CLI

## Notes
- Telemetry is read-only and requires no administrator privileges.
- GPU utilization and power draw have no reliable unprivileged macOS API and are shown as unavailable.
- Benchmarks in Intelligence are user-initiated only, with explicit token and duration limits.
