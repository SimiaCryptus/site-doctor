# Site Doctor — Agent Onboarding Reference

- **Repository Root**: `Tools/tools/site-doctor/`
- **Primary CLI Binary**: `sitedr` (`crates/sitedr-cli`)
- **Pure-Rust Analysis Core**: `crates/sitedr-core` (compiles to native and `wasm32-unknown-unknown`)
- **WASM Artifact**: `public/sitedr.wasm` (built from `crates/sitedr-wasm`)
- **Quality Gate**: `node scripts/check.mjs`
- **Dual-Mode Web Build**:
  - Standalone PWA (`sitedr.cognotik.com`): `npm run build` -> `dist/`
  - Embedded Local Server UI: `npm run build:server` -> `dist-server/`
- **Local Server**: `sitedr serve --port 7880` (API at `/api/v1/health`, `/api/v1/inspect`, `/api/v1/audits`, `/api/v1/robots/test`)
