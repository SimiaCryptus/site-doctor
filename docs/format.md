# Site Doctor — Data Formats & Wire Protocols

## 1. `.sitedr.json` Audit Snapshot (`schema_version: "1.0.0"`)

A self-contained JSON export of `SiteAuditReport` containing:

- `summary`: Clickable domain issue counts (no composite SEO score).
- `robots`: Parsed RFC 9309 groups, line-numbered rules, sitemaps, and warnings.
- `ai_agents`: Curated crawler policy matrix + parsed `/llms.txt` report + sensitive path alerts.
- `sitemap_diff`: Sitemap vs. internal link graph reconciliation.
- `template_clusters`: Structural DOM clusters and representative URLs.
- `finding_groups`: Root-cause grouped findings across 4 scopes.
- `pages`: Full per-page extracted metadata, social card previews, 5 observer projections, TLS info, redirect chains, and optional rendered evidence.

## 2. Optional Browser Worker Protocol (NDJSON JSON-RPC over `stdio`)

The Rust host spawns `node worker/dist/index.js` and exchanges newline-delimited JSON messages:

```json
{
  "id": "req-1",
  "method": "audit_page",
  "params": { "url": "https://example.com/", "run_lighthouse": false, "timeout_ms": 25000 }
}
```

The worker responds with a single JSON line containing `{ "id": "req-1", "result": RenderedEvidence }` or `{ "id": "req-1", "error": "..." }`.

## 3. CI/CD Exports

- **Markdown** (`--format markdown`): Human-readable report with domain table and root-cause grouped findings.
- **SARIF 2.1.0** (`--format sarif`): Directly uploadable to GitHub Code Scanning.
- **Standalone HTML** (`--format html`): Self-contained shareable report.
