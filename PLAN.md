# VECTOR - Plan

## Product
VECTOR is a local-first engineering command center for a MacBook Pro (Apple Silicon, Ollama, Codex/Claude Code, Docker, Apple container).

## Stack
- Tauri 2, Rust backend, React + TypeScript + Vite frontend, SQLite (rusqlite bundled) for history, lucide-react icons, purpose-built Canvas chart.

## Milestones
1. Architecture and design system - tokens, shell primitives, logomark.
2. Application shell and Overview - top bar, nav rail, status bar, command palette entry, overview layout.
3. Real machine telemetry - sysctl, vm_stat, top, iostat, netstat, pmset, Mach per-core CPU, process table.
4. Live Ollama monitoring - /api/tags, /api/ps, /api/show, model compare, user-initiated bounded benchmarks only.
5. Command system - typed registry, fuzzy search, Cmd+K, recents, keyboard-first.
6. Local Git repositories - real git CLI, drill-down, history, diff, language composition.
7. Containers and infrastructure - Docker CLI and Apple container CLI, logs, honest unconfigured states.
8. Persistent history and event correlation - SQLite samples, derived events, ranges 5m/1h/24h/7d, event-to-chart focus.
9. Quality pass - typecheck, lint, Rust tests, production build, visual inspection at 1280x800, 1440x900, 1512x982, 1920x1080.

## Priorities if constrained
Overview, machine telemetry, AI monitoring, command palette, everything else.

## Rules
- Never fabricate telemetry. Unavailable metrics show an explicit unavailable state with what is required.
- Read-only system interfaces. No admin privileges, no auto-starting models or containers, no shell passthrough from command input.
- 90 percent neutral UI. Accent sparingly.
