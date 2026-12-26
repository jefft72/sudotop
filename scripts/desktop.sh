#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
if [ -z "${DEVELOPER_DIR:-}" ] && [ -d /Library/Developer/CommandLineTools/SDKs/MacOSX.sdk ]; then
  export DEVELOPER_DIR=/Library/Developer/CommandLineTools
fi
export CARGO_BUILD_JOBS="${CARGO_BUILD_JOBS:-6}"
app="src-tauri/target/release/bundle/macos/sudotop.app"
case "${1:-start}" in
  dev) exec ./node_modules/.bin/tauri dev ;;
  build) exec ./node_modules/.bin/tauri build --bundles app ;;
  check)
    cd src-tauri
    cargo fmt --all -- --check
    cargo clippy --workspace --all-targets --locked -- -D warnings
    exec cargo test --workspace --locked ;;
  start)
    if [ ! -x "$app/Contents/MacOS/sudotop" ]; then
      if [ ! -x node_modules/.bin/tauri ]; then npm ci; fi
      npm run tauri:build
    fi
    exec open "$app" ;;
  *) exit 2 ;;
esac
