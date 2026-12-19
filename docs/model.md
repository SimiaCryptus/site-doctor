# Site Doctor — Model & Diagnostic Specification

## Observation Engine Model

Site Doctor models website auditing as a **three-level observation pipeline** over shared immutable evidence ("fetch once, analyze many ways"):

1. **Level 1 (Static)**: HTTP body + HTML5 DOM extraction (`html5ever` / `scraper`), RFC 9309 `robots.txt` parsing, XML/gzip sitemap parsing, `/llms.txt` parsing, social card fallback resolution, JSON-LD validation, and static third-party resource classification. Runs identically in native Rust and WebAssembly (`sitedr-wasm`).
2. **Level 2 (Rendered)**: Selective Headless Chromium (`--headless=new`) inspection via the isolated NDJSON browser worker (`worker/`) on template-cluster representatives with expand-on-failure: mobile horizontal overflow selectors, WCAG 2.5.8 touch target sizing, font readability, JS runtime exceptions, failed requests, screenshots, `axe-core`, and optional Lighthouse.
3. **Level 3 (Network & Transport)**: Native `rustls` + `x509-parser` TLS certificate chain inspection, hop-by-hop redirect tracing, compression/cache/CORS header analysis, partial-range OG image dimension probing (`imagesize`), plus runtime browser cookies and network beacons.

## Structural Template Clustering & 4-Scope Root-Cause Grouping

Every HTML page receives a deterministic `template_id` hashed from its normalized URL path pattern, semantic landmarks (`header`, `nav`, `main`, `article`, `aside`, `footer`), and stylesheet signatures. Findings are aggregated into four scopes:

1. **Site-Wide Configuration** (`site_wide_config`): Origin-level artifacts (`robots.txt`, TLS, headers) or rules affecting ≥90% of a multi-page site.
2. **Shared Template** (`shared_template`): Same `rule_id` affecting ≥60% of pages within a template cluster (≥2 pages).
3. **Discovery & Navigation** (`discovery_navigation`): Sitemap-vs-link-graph orphans, missing sitemap entries, dirty sitemap URLs, redirect chains, and broken internal links.
4. **Page-Specific** (`page_specific`): Isolated page defects.
