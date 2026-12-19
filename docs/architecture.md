# Site Doctor — System Architecture

## Crate & Module Boundaries

- **`crates/sitedr-core`**: Pure-Rust observation and diagnostic library (zero network/FS dependencies; compiles natively and to `wasm32-unknown-unknown`).
- **`crates/sitedr-wasm`**: Zero-bundler linear-memory JSON ABI exposing `sitedr-core` to browsers (`public/sitedr.wasm`) and Node.js parity tests.
- **`crates/sitedr-crawl`**: Native Tokio + `reqwest` + `rustls` + `x509-parser` transport, recursive `.xml`/`.gz` sitemap loader, polite BFS crawler, OG image prober, and NDJSON browser worker client.
- **`crates/sitedr-store`**: Bundled `rusqlite` SQLite persistence, cross-run regression diffing, and Markdown/SARIF/HTML exporters.
- **`crates/sitedr-cli`**: `sitedr` binary providing CLI subcommands (`serve`, `audit`, `preview`, `robots`, `diff`) and an Axum local HTTP/SSE server embedding `dist-server/` via `build.rs`.
- **`worker/`**: Isolated optional Node.js Playwright + `@axe-core/playwright` + Lighthouse sidecar.
- **`src/`**: React 19 + TypeScript + Tailwind v4 Web UI built in dual modes (`dist/` standalone PWA for `sitedr.cognotik.com` and `dist-server/` embedded in `sitedr`).
