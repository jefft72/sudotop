# sudotop status

The macOS application builds and opens with `npm start`.
All nine views are connected to the desktop shell.
The current implementation collects live host counters, discovers Ollama models, reads selected Git folders, probes local container services and stores bounded SQLite history.

Verified on an M5 Pro with both local models installed.
The native build, Rust tests, frontend tests, type checks and browser viewport checks passed.
The packaged app displayed real CPU, GPU, memory, battery and model data.
Verified keyboard-only Power History navigation, preference saving and Git drill-down against this checkout.
The temporary repository selection was cleared after testing.

Docker and Apple Container were stopped during verification.
Live container workloads and an actual inference benchmark still need an opt-in test.
Cloud services, databases and virtual machines have setup states only.
