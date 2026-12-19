#!/usr/bin/env bash
# Build and install the `sitedr` Rust binary with embedded Web UI into ~/.local/bin.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")"

PREFIX="${SITEDR_INSTALL_DIR:-$HOME/.local/bin}"
mkdir -p "$PREFIX"

echo "==> Building sitedr.wasm"
cargo build --release --target wasm32-unknown-unknown -p sitedr-wasm
cp target/wasm32-unknown-unknown/release/sitedr_wasm.wasm public/sitedr.wasm

echo "==> Building embedded Web UI (dist-server/)"
if [[ ! -d node_modules || ! -d node_modules/vite ]]; then
  echo "==> Installing Web UI dependencies"
  if [[ -f package-lock.json ]]; then
    npm ci
  else
    npm install
  fi
fi
npm run build:server

echo "==> Building sitedr native binary with embedded UI"
SITEDR_DIST_DIR="$(pwd)/dist-server" cargo build --release -p sitedr-cli

cp target/release/sitedr "$PREFIX/sitedr"
chmod +x "$PREFIX/sitedr"
echo "==> Installed sitedr to $PREFIX/sitedr"
