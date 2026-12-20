# Site Doctor (`sitedr`)

[![Web App](https://img.shields.io/badge/app-sitedr.cognotik.com-0ea5e9.svg)](https://sitedr.cognotik.com/)
[![License](https://img.shields.io/badge/license-MIT%20OR%20Apache--2.0-blue.svg)](LICENSE)

**Site Doctor** is a local-first **website visibility, identity, exposure, and compatibility inspector**—a debugger for how search engines, social platforms, AI crawlers, privacy auditors, and mobile visitors see your website.

- **Local Rust Host (`sitedr`)**: Single native binary embedding the web UI (`dist-server/`) with unrestricted HTTP/TLS crawling (`reqwest` + `rustls` + `x509-parser`), recursive `.xml`/`.gz` sitemap reconciliation, SQLite persistence (`rusqlite`), live SSE crawl streaming, CLI CI/CD exit codes, and an optional Playwright/`axe-core`/Lighthouse browser worker.
- **Standalone Offline PWA (`https://sitedr.cognotik.com`)**: Runs the exact same Rust analysis engine compiled to WebAssembly (`sitedr-wasm`) directly in the browser—zero server required.

## Quick Start

### Install & Run Local Rust Host

```bash
./install.sh --local
sitedr serve --port 7880
```

### CLI Examples

```bash
# Single-page social preview & 5-persona observer summary
sitedr preview https://example.com

# Full site crawl, sitemap-vs-link-graph diff, and template-clustered findings
sitedr audit https://example.com --max-pages 100 --format markdown --out report.md

# Interactive page-level site map with Playwright snapshots, console logs, social previews, & network waterfall
sitedr map https://example.com --allow-domain example.com --out site-map.html

# Re-render HTML map report from an existing JSON snapshot without re-crawling
sitedr map --from-json site-map.json --out site-map.html

# Interactive RFC 9309 robots.txt & AI crawler check
sitedr robots https://example.com --agent GPTBot --path /articles/hello

# Regression diff for CI/CD
sitedr diff baseline.sitedr.json current.sitedr.json --fail-on-regressions
```

### Build & Verify Locally

```bash
node scripts/check.mjs
```

## Documentation

- [Model & Diagnostics](docs/model.md)
- [Format & Worker Protocol](docs/format.md)
- [Architecture](docs/architecture.md)
- [Embedding & CI Integration](docs/embedding.md)
- [Agent Onboarding](docs/onboarding.md)
