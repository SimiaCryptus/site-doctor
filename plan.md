# Site Doctor (`site-doctor` / `sitedr`) — Architecture & Implementation Plan

## 1. Vision & Product Framing

**Site Doctor** (`site-doctor`, CLI binary `sitedr`, web portal `https://sitedr.cognotik.com`) is a **website visibility, identity, exposure, and compatibility inspector**—a debugger for how the outside world sees a website.

Rather than functioning as an opaque "SEO score" generator, Site Doctor answers one unifying question:

> **When an external system encounters this website—a search engine, a social platform, an AI agent, a privacy auditor, or an ordinary visitor on mobile—what does it see, what can it access, and how will it represent the site?**

### Core Design Principles

1. **Fetch Once, Analyze Many Ways (Observation Engine)**: Collect raw HTTP, TLS, HTML, sitemap, `robots.txt`, `llms.txt`, and optional rendered DOM/network evidence once per observation run, store it immutably, and run independent diagnostic analyzers over that shared evidence so every finding is reproducible and inspectable.
2. **Site-Wide Root-Cause Grouping with Page-Level Evidence**: Never dump 200 repetitive per-page warnings. Cluster pages by structural template similarity and classify findings into four scopes—**Site-Wide Configuration**, **Shared Template**, **Discovery & Navigation**, and **Page-Specific**—with representative pages, affected counts, and exact remediation snippets.
3. **No Arbitrary Composite Scores**: Replace meaningless `73/100` scores with concrete, clickable domain counts (e.g., _Discovery: 42 pages, 3 sitemap inconsistencies · Compatibility: 4 mobile overflow issues · Social: 6 pages missing OG images · Privacy: 2 unexpected third-party domains · Robots/AI: 1 conflicting crawler policy · Technical: 3 broken internal links_).
4. **Honest Epistemic Boundaries**: Explicitly distinguish:
   - _Simulated previews_ vs. _live platform rendering_ (social networks cache and transform cards).
   - _Established standards_ (RFC 9309 `robots.txt`, Open Graph, Schema.org JSON-LD, WCAG 2.2) vs. _emerging conventions_ (`llms.txt`, `llms-full.txt`, `tdmrep.json`, `Content-Signal`).
   - _Static exposure_ (script/resource declarations in HTML) vs. _runtime execution_ (observed network requests, cookies, and JS exceptions in a real browser).
5. **Social Previews as the Landing Experience**: Paste a URL (or HTML) and immediately inspect rendered preview cards across X/Twitter, Facebook/OG, LinkedIn, Discord, and Slack—then pivot seamlessly into the **External Observer Simulator** and full-site diagnostics.
6. **Custom Rust Discovery Engine (No Unlighthouse Dependency)**: Instead of wrapping `Unlighthouse`, Site Doctor implements a purpose-built, high-concurrency Rust discovery, sitemap reconciliation, template-clustering, and selective browser-audit orchestrator. This eliminates Node-bound crawl bottlenecks, gives first-class HTTP/TLS/header visibility, and enables surgical rendered audits without redundant full-site Lighthouse runs.

---

## 2. Dual-Mode Architecture: Local Rust Host + Standalone PWA

Following the proven dual-mode pattern established by `Tools/tools/git-tools/gitscope/`, Site Doctor ships a single React + TypeScript + Vite web application built in two modes:

| Mode                                               | Distribution                                                                                                                                       | Engine & Capabilities                                                                                                                                                                                                                                                                                                                                                                                                                          |
| :------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Local Rust Host (`sitedr`)**                     | Single native Rust binary (`sitedr serve` / `sitedr audit` / `sitedr check`) embedding the `dist-server/` web UI via `build.rs` `include_bytes!()` | Unrestricted native HTTP/1.1/2 crawling, full TLS/X.509 inspection, SQLite audit persistence, live SSE crawl progress, interactive robots/observer API, CLI CI/CD exit codes, and optional headless browser worker (mobile layout, screenshots, `axe-core`, Lighthouse).                                                                                                                                                                       |
| **Standalone PWA (`https://sitedr.cognotik.com`)** | Static S3 + CloudFront PWA (`dist/`) with Service Worker offline caching and `sitedr-wasm` (`wasm32-unknown-unknown`)                              | 100% client-side execution of the exact same `sitedr-core` analysis rules compiled to WASM: pasted HTML / uploaded `.html`, `robots.txt`, `sitemap.xml`, `llms.txt`, `.sitedr.json` report viewer, built-in sample site snapshots, CORS-permitting live URL fetches, optional user-supplied Google PageSpeed Insights API v5 remote mobile/desktop Lighthouse audits, and automatic local-agent pairing if `http://127.0.0.1:7880` is running. |

### High-Level System Data Flow

```text
                    Target Website / URL / Local Snapshot
                                     │
         ┌───────────────────────────┴───────────────────────────┐
         ▼                                                       ▼
┌─────────────────────────────────────────┐   ┌──────────────────────────────────────┐
│  Level 1 & 3A: Rust Native Transport    │   │  Level 2 & 3B: Optional Browser      │
│  (reqwest + rustls + x509-parser)       │   │  Worker (NDJSON JSON-RPC over stdio) │
│  • Hop-by-hop redirects & HTTP headers  │   │  • Headless Chromium (--headless=new)│
│  • TLS handshake & X.509 cert chain     │   │  • Mobile/desktop viewport emulation │
│  • robots.txt, sitemaps (.xml/.gz)      │   │  • Horizontal overflow & touch sizes │
│  • llms.txt, llms-full.txt, manifest    │   │  • JS console errors & failed reqs   │
│  • Concurrent polite BFS link crawler   │   │  • Runtime cookies & 3P network log  │
│  • OG image HEAD/range dimension probes │   │  • axe-core WCAG 2.2 + Lighthouse    │
└────────────────────┬────────────────────┘   └──────────────────┬───────────────────┘
                     │                                           │
                     └────────────────────┬──────────────────────┘
                                          ▼
                         ┌─────────────────────────────────┐
                         │   Evidence Store (SQLite / RAM) │
                         │   Immutable raw responses, DOM  │
                         │   extracts, certs, screenshots  │
                         └────────────────┬────────────────┘
                                          │
              ┌───────────────────────────┴───────────────────────────┐
              ▼                                                       ▼
┌─────────────────────────────────────────┐   ┌──────────────────────────────────────┐
│  sitedr-core Analyzers (Rust + WASM)    │   │  Site-Wide Aggregation & Clustering  │
│  1. Social Previews & Identity          │   │  • Sitemap vs. Link Graph diff       │
│  2. Search Visibility & Structured Data │   │  • Structural DOM template hashing   │
│  3. Robots & Interactive Policy Engine  │   │  • Root-cause grouping (4 scopes)    │
│  4. AI Agents & Discovery Conventions   │   │  • Representative-page sampling for  │
│  5. Privacy, Trackers & Security Headers│   │    selective Level 2 browser audits  │
│  6. HTTP, TLS & Delivery Diagnostics    │   │  • Cross-run diffing & regression    │
└────────────────────┬────────────────────┘   └──────────────────┬───────────────────┘
                     └────────────────────┬──────────────────────┘
                                          ▼
              ┌───────────────────────────────────────────────────────┐
              │  Unified Report & Interactive Web UI                  │
              │  • Social Card Landing Studio & Observer Simulator    │
              │  • Interactive Robots / AI Policy Tester              │
              │  • Site Graph, Sitemap Diff & Template-Grouped Issues │
              │  • Export: .sitedr.json, Markdown, SARIF 2.1, HTML    │
              └───────────────────────────────────────────────────────┘
```

### Three Levels of Observation

| Level                      | Mechanism                                                                                               |                    Native `sitedr`                     |                       Standalone PWA                       | What It Establishes                                                                                                                                                                              |
| :------------------------- | :------------------------------------------------------------------------------------------------------ | :----------------------------------------------------: | :--------------------------------------------------------: | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Static**              | HTTP + HTML5 parsing (`html5ever`/`scraper`), XML/robots/llms parsers                                   |                          Full                          | Full (via WASM on uploaded/pasted/CORS-accessible content) | Metadata, social tags, canonicals, JSON-LD, links, sitemaps, `robots.txt`, `llms.txt`, static third-party declarations, basic HTML/a11y lints.                                                   |
| **2. Rendered**            | Headless Chromium (`--headless=new`) via optional Browser Worker (Playwright + `axe-core` + Lighthouse) | Full (selective template sampling + expand-on-failure) |  Remote single-URL via optional PageSpeed Insights v5 API  | Mobile horizontal overflow, WCAG 2.5.8 touch target sizing, font readability, rendered DOM vs. raw HTML diff, JS exceptions, mobile/desktop screenshots, `axe-core` violations, Core Web Vitals. |
| **3. Network & Transport** | Native `rustls` + redirect tracer + CDP network/cookie instrumentation                                  |                          Full                          |       Limited (browser `fetch` / PSI telemetry only)       | Redirect chains, HTTP/2/3 & compression, `Cache-Control`/`ETag`/`Vary`, CORS preflight, full X.509 cert chain & expiry, runtime cookies, actual third-party network beacons, mixed content.      |

---

## 3. Workspace Layout & Crate Architecture

Following the Cognotik Tools standard (`Tools/docs/standards.md`) and sibling hybrid Rust/Web tools (`Tools/tools/git-tools/gitscope/`, `Tools/tools/img-pgp/`):

```text
Tools/tools/site-doctor/
├── Cargo.toml                        # Rust workspace manifest (edition 2021, resolver = "2")
├── build.rs                          # Embeds web/dist-server/ into sitedr-server binary
├── package.json                      # Web UI + TypeScript scripts (build, build:server, test, lint)
├── vite.config.ts                    # Dual-mode Vite config (standalone PWA vs. embedded server)
├── tsconfig.json
├── theme.themecad.js                 # ThemeCAD OKLab/OKLCH palette (light + dark themes)
├── entry.json                        # Cognotik Tools portal manifest sidecar
├── logo.svg                          # 512x512 Site Doctor emblem
├── README.md                         # Developer/GitHub documentation (install, CLI, architecture)
├── COGNOTIK.md                       # Portal end-user overview for tools.cognotik.com
├── LICENSE                           # MIT OR Apache-2.0
├── idea.md                           # Original concept notes
├── plan.md                           # This architecture & implementation plan
├── deploy.sh                         # Idempotent S3 + CloudFront deploy for sitedr.cognotik.com
├── install.sh                        # Prebuilt / local installer for `sitedr` CLI binary
├── terraform/                        # S3, CloudFront, ACM, Route53 IaC for sitedr.cognotik.com
├── docs/
│   ├── model.md                      # Observation model, template clustering, and diagnostic rules
│   ├── format.md                     # .sitedr.json snapshot schema, NDJSON worker protocol, SARIF
│   ├── architecture.md               # Crate boundaries, dual-mode UI, and browser worker design
│   ├── embedding.md                  # Embedding reports / social preview widgets & CI integration
│   └── onboarding.md                 # Machine-readable quickstart for AI agents
├── crates/
│   ├── sitedr-core/                  # Pure-Rust analysis engine (no network/FS; compiles to WASM)
│   │   ├── Cargo.toml
│   │   └── src/
│   │       ├── lib.rs
│   │       ├── model/                # Evidence, PageObservation, Diagnostic, FindingGroup, ObserverView
│   │       ├── html/                 # HTML5 parser (scraper), DOM fingerprint, head/meta/link extraction
│   │       ├── social/               # OG, Twitter/X, LinkedIn, Discord, Slack card resolver & validator
│   │       ├── search/               # Titles, descriptions, canonicals, JSON-LD/Microdata, hreflang
│   │       ├── robots/               # RFC 9309 robots.txt parser, rule matcher, conflict detector
│   │       ├── ai/                   # AI crawler taxonomy, llms.txt / llms-full.txt parser, agent signals
│   │       ├── privacy/              # Static tracker DB, CSP/Referrer/Permissions/HSTS header analyzers
│   │       ├── http/                 # Redirect chain, cache, compression, MIME, CORS, TLS cert rules
│   │       ├── sitemap/              # Sitemap XML & index parser, URL canonicalization, graph diff
│   │       ├── cluster/              # Structural DOM template fingerprinting & root-cause grouper
│   │       └── observers/            # External Observer Simulator projections (5 personas)
│   ├── sitedr-wasm/                  # wasm32-unknown-unknown cdylib exposing sitedr-core to the PWA
│   │   ├── Cargo.toml
│   │   └── src/lib.rs
│   ├── sitedr-crawl/                 # Native async Tokio + reqwest + rustls observation & crawl engine
│   │   ├── Cargo.toml
│   │   └── src/
│   │       ├── lib.rs
│   │       ├── transport.rs          # Custom redirect tracer, timing, HTTP version, compression
│   │       ├── tls.rs                # rustls peer cert capture + x509-parser chain/SAN/expiry audit
│   │       ├── crawler.rs            # Polite concurrent BFS crawler, rate limits, robots.txt enforcement
│   │       ├── media.rs              # Fast image probe (HEAD + partial range header) for OG image dims/size
│   │       ├── discovery.rs          # Sitemap (.xml/.gz) recursive loader + robots.txt + llms.txt fetcher
│   │       └── worker_client.rs      # Optional NDJSON JSON-RPC client for headless browser worker
│   ├── sitedr-store/                 # SQLite persistence (rusqlite, bundled) for runs, evidence & diffs
│   │   ├── Cargo.toml
│   │   └── src/
│   │       ├── lib.rs
│   │       ├── schema.sql            # Versioned SQLite schema + migrations
│   │       └── export.rs             # .sitedr.json, Markdown, SARIF 2.1.0, standalone HTML export
│   └── sitedr-cli/                   # Main binary `sitedr`: CLI + Axum local web server + embedded UI
│       ├── Cargo.toml
│       └── src/
│           ├── main.rs               # clap CLI: `serve`, `audit`, `preview`, `robots`, `diff`, `export`
│           ├── server.rs             # Axum HTTP API + SSE live crawl stream + embedded static UI
│           └── api.rs                # REST/SSE endpoints for runs, pages, observers, robots tester
├── worker/                           # Optional Node.js browser worker (Playwright + axe-core + Lighthouse)
│   ├── package.json
│   └── src/
│       ├── index.ts                  # NDJSON JSON-RPC loop over stdin/stdout
│       ├── mobile_audit.ts           # Viewport emulation, overflow, touch targets, font size, screenshots
│       ├── network_audit.ts          # Runtime cookies, 3P beacons, JS console exceptions, failed requests
│       ├── axe_audit.ts              # @axe-core/playwright WCAG 2.1/2.2 A/AA audit
│       └── lighthouse_audit.ts       # Programmatic Lighthouse JSON runner (selective representatives)
├── src/                              # React 19 + TypeScript + Tailwind v4 + ThemeCAD Web UI
│   ├── main.tsx
│   ├── App.tsx
│   ├── pwa-noop.ts                   # Server-mode stub for virtual:pwa-register
│   ├── engine/                       # Unified EngineClient (LocalRustClient vs. WasmStandaloneClient)
│   ├── components/
│   │   ├── TopBar.tsx                # Standard Cognotik topbar + mode indicator + local-agent status
│   │   ├── AboutModal.tsx            # Standard Cognotik About dialog + log level + Copy Diagnostics
│   │   ├── SocialPreviewStudio.tsx   # Landing view: X, FB, LinkedIn, Discord, Slack rendered cards
│   │   ├── ObserverSimulator.tsx     # 5-persona perspective switcher
│   │   ├── RobotsTester.tsx          # Interactive Crawler × URL rule evaluator
│   │   ├── AiAgentsPanel.tsx         # AI crawler matrix + llms.txt inspector
│   │   ├── SiteDiscoveryView.tsx     # Sitemap vs. Link Graph diff + orphan/broken link explorer
│   │   ├── FindingsBoard.tsx         # Site-wide grouped findings (4 scopes) + clickable evidence
│   │   ├── PrivacySecurityPanel.tsx  # Trackers, cookies, CSP/headers, TLS certificate viewer
│   │   └── MobileCompatPanel.tsx     # Screenshots, overflow overlays, axe-core & Lighthouse details
│   └── samples/                      # Built-in realistic demo site snapshots for instant PWA exploration
├── scripts/
│   └── check.mjs                     # Unified fail-at-end quality gate (Rust + WASM + Web + Lint + Tests)
├── e2e/                              # @cognotik/e2e-demo-kit Playwright narrated demo suite
├── demo/                             # Generated episode gallery + HyperFrames main showcase video
└── .github/workflows/ci.yml          # Rust, WASM, Web, and E2E CI pipeline
```

---

## 4. Detailed Specification of the Six Inspection Domains

### 4.1 Social Previews & Identity (`sitedr-core::social`)

Social previews are the **landing experience**. Rather than listing raw `<meta>` tags, Site Doctor resolves each platform's exact fallback chain and renders faithful simulated preview cards (desktop and mobile) with a clear banner distinguishing _Simulated Preview_ from _Live Platform Render_ (which may reflect platform-side caches or crops).

#### Platform Specification Matrix

| Platform                                | Card / Layout                                 | Recommended Image                 | Aspect Ratio    | Minimum Size                                     | Max File Size                             | Formats                         | Text Truncation Heuristics                         |
| :-------------------------------------- | :-------------------------------------------- | :-------------------------------- | :-------------- | :----------------------------------------------- | :---------------------------------------- | :------------------------------ | :------------------------------------------------- |
| **Open Graph / Facebook**               | Large link card                               | `1200 × 630` px                   | `1.91:1`        | `600 × 315` px (floor `200 × 200`)               | `8 MB`                                    | JPG, PNG, WebP                  | Title ~60–88 chars, Desc ~110–200 chars            |
| **X / Twitter** (`summary_large_image`) | Large top image                               | `1200 × 675` px (or `1200 × 600`) | `16:9` or `2:1` | `300 × 157` px (downgrades below)                | `5 MB`                                    | JPG, PNG, WebP, GIF (1st frame) | Title ~70 chars, Desc ~200 chars                   |
| **X / Twitter** (`summary`)             | Small left square                             | `400 × 400` px                    | `1:1`           | `144 × 144` px                                   | `5 MB`                                    | JPG, PNG, WebP, GIF             | Title ~70 chars, Desc ~200 chars                   |
| **LinkedIn**                            | Feed link preview                             | `1200 × 627` px (or `1200 × 630`) | `1.91:1`        | Width `≥ 200` px (collapses to side thumb below) | `5 MB`                                    | JPG, PNG                        | Title ~100 chars; requires `og:image`, `og:title`  |
| **Discord**                             | Rich embed w/ left accent bar (`theme-color`) | `1200 × 630` px                   | `1.91:1`        | Any valid image                                  | `< 1 MB` recommended (proxy timeout risk) | PNG, JPG, WebP, GIF             | Uses `theme-color` meta for embed sidebar          |
| **Slack**                               | Link unfurl card                              | `1200 × 630` px                   | `1.91:1`        | `300 × 157` px                                   | `< 1 MB` strict proxy limit               | JPEG, PNG                       | Supports `twitter:label1` / `twitter:data1` fields |

#### Resolution & Diagnostic Checks

- **Deterministic Fallback Chains**:
  - Title: `twitter:title` → `og:title` → `<title>` → first `<h1>` (for X); `og:title` → `<title>` (for OG/FB/LinkedIn/Discord/Slack).
  - Description: `twitter:description` → `og:description` → `<meta name="description">`.
  - Image: `twitter:image` → `og:image:secure_url` → `og:image` (resolved against `<base href>` or final URL; flag relative URLs because several scrapers reject non-absolute `og:image` URLs).
- **Safe-Zone Crop Overlay**: Toggleable `1080 × 600` central safe-zone guide over the preview image so authors immediately see if text/logos will clip on mobile feeds.
- **Image Accessibility & Header Probe (Native)**: Fast `HEAD` + partial `Range` header decode (`imagesize` crate) verifies HTTP 200, non-blocked `robots.txt` for social bots (`Twitterbot`, `facebookexternalhit`, `LinkedInBot`, `Discordbot`, `Slackbot-LinkExpanding`), actual pixel dimensions, aspect-ratio distortion, byte size, and MIME type without downloading multi-megabyte bodies unnecessarily.
- **Icons & App Identity**: Inspects `<link rel="icon">`, `apple-touch-icon`, `mask-icon`, `manifest.json` / `.webmanifest` icons, and `theme-color`.
- **Conflict Detection**: Flags duplicate/conflicting `og:*` tags, `twitter:card` mismatch with image aspect ratio, missing `og:image:alt`, and `og:url` disagreeing with `<link rel="canonical">`.

---

### 4.2 Search Visibility & Indexing (`sitedr-core::search`)

- **Metadata**: `<title>` presence, length, pixel-width estimate, site-wide duplicate detection; `<meta name="description">` presence, length, duplication.
- **Canonicalization**: `<link rel="canonical">` and HTTP `Link: <...>; rel="canonical"` header; detects missing canonicals, relative canonicals, canonical chains (A → B → C), canonical loops, canonicals pointing to non-200 or `noindex` pages, and cross-domain canonicals.
- **Indexing Directives**: Combines `<meta name="robots">`, bot-specific `<meta name="googlebot">`, and HTTP `X-Robots-Tag` headers (including `noindex`, `nofollow`, `noarchive`, `nosnippet`, `max-snippet`, `noimageindex`); highlights conflicts between `robots.txt` `Disallow` and `noindex` (noting that disallowing a URL prevents crawlers from seeing a page-level `noindex`).
- **Structured Data**: Extracts and validates **JSON-LD** (`<script type="application/ld+json">`), basic **Microdata** (`itemscope`/`itemtype`), and **RDFa**; validates JSON syntax, `@context` (`https://schema.org`), `@type`, required properties for common types (`Article`, `WebSite`, `Organization`, `SoftwareApplication`, `Product`, `BreadcrumbList`, `FAQPage`), and cross-checks URLs against canonicals.
- **Internationalization (`hreflang`)**: Validates `<link rel="alternate" hreflang="...">` BCP-47 tags, `x-default`, self-referencing links, and bidirectional reciprocity across crawled pages.
- **Internal Link Graph**: Computes in-degree, out-degree, click depth from homepage, anchor text quality (e.g., generic "click here"), `rel="nofollow"`/`ugc`/`sponsored` distribution, and orphan pages.

---

### 4.3 Site Discovery, Sitemaps & Crawling (`sitedr-crawl` + `sitedr-core::sitemap`)

Site discovery is a first-class architectural pillar.

1. **Multi-Source Discovery**:
   - Parse `robots.txt` for all `Sitemap:` directives; also probe standard `/sitemap.xml` and `/sitemap_index.xml` fallbacks.
   - Recursively parse XML sitemaps, sitemap indexes, and `.xml.gz` compressed sitemaps (`sitemap` + `flate2`), plus plain-text sitemaps and Atom/RSS feeds when present.
   - Run a polite, concurrent Tokio BFS internal link crawler starting from the seed URL(s), respecting configurable `max_pages`, `max_depth`, `concurrency`, per-host rate limiting, and `robots.txt` (with an explicit opt-in override flag for auditing staging/private sites).
   - Support live progress streaming (SSE) and cooperative cancellation via `tokio_util::sync::CancellationToken`.
2. **Sitemap vs. Link Graph Reconciliation** (the high-value cross-check):
   - **In Sitemap, Not Linked (Orphans)**: Pages declared in `sitemap.xml` with zero inbound internal links from the crawl graph.
   - **Linked, Missing from Sitemap**: Indexable `200 OK` HTML pages reachable via navigation that are omitted from `sitemap.xml`.
   - **Dirty Sitemap Entries**: Sitemap URLs returning `3xx` redirects, `4xx`/`5xx` errors, non-canonical URLs, `noindex` pages, or URLs blocked by `robots.txt`.
   - **Stale / Invalid Metadata**: Malformed `<lastmod>` dates, duplicate `<loc>` entries, or sitemaps exceeding the 50,000-URL / 50 MB protocol limit.
3. **Broken Link & Redirect Graph**:
   - Checks all internal links and optionally verifies external links (rate-limited `HEAD` with `GET` fallback, grouped by target domain to avoid hammering third-party hosts).
   - Detects redirect chains (>1 hop), redirect loops, HTTP→HTTPS→www double hops, and mixed-case / trailing-slash duplicate URLs.

---

### 4.4 Robots & AI Agents (`sitedr-core::robots` + `sitedr-core::ai`)

#### Interactive Robots Policy Inspector

- **RFC 9309 Compliant Parser**: Implements full Google/RFC 9309 longest-match precedence (`Allow` vs. `Disallow`, `*` and `$` wildcards, `Allow` wins on equal length, line-numbered AST retention so the UI can highlight the **exact winning rule and line number**).
- **Interactive Tester**: `Select Crawler (preset or custom UA) → Enter URL path → Verdict (Allowed / Disallowed) + Winning Group + Winning Rule + Line # + Crawl-Delay`.
- **Conflict & Footgun Detector**: Flags shadowed rules, invalid syntax, accidental `Disallow: /` on production, missing `Sitemap:` declarations, oversized `robots.txt` (>500 KiB Google limit), and `robots.txt` returning `5xx` (which causes search engines to halt crawling).

#### AI Agent & Crawler Matrix

Site Doctor maintains a curated, versioned registry of AI crawlers explicitly categorized by **operational purpose**:

| Category                    | Representative User-Agents                                                                                                                              | Purpose & Impact                                                                                                                                            |
| :-------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **AI Model Training**       | `GPTBot`, `ClaudeBot`, `Google-Extended`, `Applebot-Extended`, `CCBot`, `meta-externalagent`, `Bytespider`, `Amazonbot`, `cohere-training-data-crawler` | Scraping public content to train foundation models. Blocking these generally does **not** remove a site from traditional search.                            |
| **AI Search & Grounding**   | `OAI-SearchBot`, `Claude-SearchBot`, `PerplexityBot`, `Meta-ExternalFetcher`                                                                            | Indexing and retrieving content for live AI search answers and citations. Blocking these reduces AI search visibility.                                      |
| **User-Triggered Fetchers** | `ChatGPT-User`, `Claude-User`, `Perplexity-User`                                                                                                        | On-demand retrieval when a human explicitly asks an assistant to read a URL (some providers note these may not always follow automated `robots.txt` rules). |
| **Search & Social Bots**    | `Googlebot`, `Bingbot`, `Applebot`, `DuckDuckBot`, `Twitterbot`, `facebookexternalhit`, `LinkedInBot`, `Discordbot`, `Slackbot-LinkExpanding`           | Traditional search indexing and social link unfurling.                                                                                                      |

#### AI Discovery Conventions (Clearly Labeled: _Established_ vs. _Emerging_)

- **`/llms.txt` & `/llms-full.txt`** _(Emerging convention — `llmstxt.org`)_:
  - Fetches and parses `/llms.txt` Markdown structure: validates H1 project title, blockquote summary, H2/H3 link sections, verifies linked Markdown/HTML endpoints return `200 OK`, estimates token count of `/llms.txt` and `/llms-full.txt`, and previews the clean agent-readable roadmap.
- **AI Opt-Out & Licensing Signals** _(Emerging conventions)_:
  - Checks `<meta name="robots" content="noai, noimageai">`, HTTP `X-Robots-Tag` AI directives, W3C TDM Reservation Protocol (`/.well-known/tdmrep.json`, `tdm-reservation` header), and `Content-Signal` / `robots.txt` comments.
- **Machine-Readable Content Readiness**:
  - Measures text-to-HTML ratio, semantic landmark structure (`<main>`, `<article>`, `<nav>`), presence of clean Markdown alternates (`<link rel="alternate" type="text/markdown">`), and whether critical content is present in static HTML vs. hidden behind client-side JS hydration (comparing Level 1 static HTML vs. Level 2 rendered DOM).
- **Authorization Reality Check**: Explicitly warns when `robots.txt` is used to "hide" sensitive paths (e.g., `/admin`, `/staging`, `/internal-api`), reminding the user that `robots.txt` is an advisory crawl policy, not access control—and actually _advertises_ those paths to curious actors.

---

### 4.5 Privacy, Security & Exposure (`sitedr-core::privacy`)

- **Third-Party Resource & Tracker Inventory**:
  - Classifies external `<script>`, `<iframe>`, `<img>`, `<link>` (fonts, stylesheets, `preconnect`/`dns-prefetch`) by eTLD+1 domain (`psl` crate) against a bundled, locally updated tracker/vendor signature table (analytics, ad networks, session replay, tag managers, CDNs, font hosts like `fonts.googleapis.com`).
  - **Static vs. Runtime Clarity**: Level 1 flags _declared_ third-party references in HTML; Level 2/3 (browser worker) reports _actually executed_ network requests, dynamically injected scripts, and runtime cookies (`document.cookie` + `Set-Cookie`).
- **Cookie Audit**: Parses `Set-Cookie` headers and runtime browser cookies for `Secure`, `HttpOnly`, `SameSite`, domain scope, and expiration lifetime.
- **Security & Privacy Headers**:
  - `Content-Security-Policy` (parses directives, flags `unsafe-inline`, `unsafe-eval`, wildcard `*`, missing `object-src`/`base-uri`, report-only vs. enforced).
  - `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security` (max-age, `includeSubDomains`, `preload`), `X-Content-Type-Options`, `X-Frame-Options` / CSP `frame-ancestors`, `Cross-Origin-Opener-Policy`, `Cross-Origin-Embedder-Policy`, `Cross-Origin-Resource-Policy`.
- **Accidental Exposure Checks**:
  - Mixed content (`http://` subresources on `https://` pages).
  - Exposed server/framework version headers (`Server`, `X-Powered-By`, `X-AspNet-Version`).
  - Publicly linked source maps (`//# sourceMappingURL=`), HTML comments containing TODOs/credentials/emails, exposed `/.git/HEAD` or `/.env` **only** if explicitly enabled in an opt-in "Safe Exposure Probe" toggle (off by default to remain strictly non-intrusive).
  - Sensitive paths accidentally listed in `sitemap.xml` or `robots.txt` (e.g., `/admin`, `/backup`, `/api-keys`, `/private`).

---

### 4.6 HTTP, TLS Delivery & Page Quality / Mobile Compatibility (`sitedr-core::http` + `worker/`)

#### Native HTTP & TLS Diagnostics (Level 1 & 3A)

- **Redirect Hop Tracer**: Captures every hop (`301`, `302`, `307`, `308`), status code, `Location` header, latency, and whether HTTP→HTTPS upgrade preserves path/query cleanly.
- **TLS & X.509 Inspection (`rustls` + `x509-parser`)**: Protocol version (TLS 1.2 / 1.3), cipher suite, leaf & intermediate certificate chain, Subject/Issuer, SANs (Subject Alternative Names), days until expiry (warn <30d, error <7d), hostname match, and signature algorithm.
- **Delivery & Caching**: `Content-Type` / MIME accuracy, `Content-Encoding` (`br`, `zstd`, `gzip`, uncompressed HTML/JS/CSS), `Cache-Control` / `ETag` / `Last-Modified` / `Vary`, and CORS (`Access-Control-Allow-Origin`, wildcard + credentials footgun).

#### Rendered Page Quality & Mobile Compatibility (Level 2 & 3B — Browser Worker)

- **Mobile Emulation Profiles**: Standard presets (e.g., `Mobile 375×667` iPhone SE / `390×844` iPhone 14, `Tablet 768×1024`, `Desktop 1440×900`) using Headless Chromium (`--headless=new`).
- **Concrete Mobile Layout Checks** (things Lighthouse alone does not capture well):
  - **Horizontal Overflow**: Evaluates `document.documentElement.scrollWidth > document.documentElement.clientWidth` and identifies the exact offending DOM elements (`getBoundingClientRect().right > viewportWidth`) with CSS selectors.
  - **Viewport Meta Audit**: Missing `<meta name="viewport">`, missing `width=device-width`, or accessibility-harming `user-scalable=no` / `maximum-scale=1`.
  - **Touch Target Sizing (WCAG 2.5.8)**: Flags interactive elements (`a`, `button`, `input`, `[role="button"]`) smaller than `24×24 CSS px` (minimum AA) or `44×44 CSS px` (recommended) with insufficient spacing.
  - **Font Readability**: Detects body copy computed `font-size < 12px` or text clipping.
  - **Visual Evidence**: Captures compressed WebP/PNG mobile & desktop above-the-fold screenshots stored in SQLite/artifact dir for side-by-side inspection.
- **Runtime Correctness**: Uncaught JS exceptions (`pageerror`), `console.error` entries, failed subresource requests (`4xx`/`5xx`/network errors), and raw-vs-rendered DOM comparison (detecting CSR-only titles/canonicals/links that non-JS crawlers miss).
- **Accessibility & Performance Providers**:
  - **`axe-core`** (`@axe-core/playwright`): WCAG 2.1/2.2 A & AA violations with exact DOM selectors, HTML snippets, and impact severity.
  - **Lighthouse (Programmatic JSON)**: Runs selectively on template-cluster representative pages for Core Web Vitals (LCP, CLS, TBT/INP) and best-practice audits—never blindly on every URL of a 500-page site.

---

## 5. Template Clustering, Selective Sampling & Root-Cause Grouping

This is the key architectural differentiator over naive page-by-page crawlers and Unlighthouse.

### 5.1 Structural Template Fingerprinting (`sitedr-core::cluster`)

During the cheap Level 1 static crawl, every HTML page receives a deterministic **Template Fingerprint**:

1. Extract a normalized structural skeleton of the DOM:
   - URL path pattern (replacing numeric IDs, UUIDs, and date slugs with `:id` / `:slug`, e.g., `/articles/:slug`, `/docs/:section/:page`).
   - Top-level semantic tag hierarchy (`<header>`, `<nav>`, `<main>`, `<article>`, `<aside>`, `<footer>`) and key `<head>` asset signatures (shared stylesheet/script bundle URLs + body/root CSS class prefix).
2. Hash `(url_pattern_prefix, dom_skeleton_signature)` into a `template_id` and assign a human-readable cluster label (e.g., `Blog Article (/articles/*) — 18 pages`).

### 5.2 Selective Level 2 Rendered Auditing (Representative Sampling + Expand-on-Failure)

For a site with 245 pages across 4 templates:

1. **Crawl all 245 pages cheaply** at Level 1 (Rust native HTTP + HTML5 parsing takes seconds).
2. **Cluster into templates** (e.g., Homepage, Landing Pages, Docs, Blog Posts).
3. **Select representatives** for Level 2 browser auditing:
   - Always include the homepage and top-level navigation hubs.
   - Pick `k` representatives per template cluster (default `k = 2`: shortest and longest/most complex DOM in the cluster).
   - User can pin any specific URL for forced rendered inspection.
4. **Expand on Failure**: If a representative page exhibits a mobile overflow, JS exception, or critical `axe-core` violation, automatically sample up to `N` additional pages in that cluster (configurable) to confirm whether the defect is **Shared Template** or **Page-Specific**.

### 5.3 Four-Scope Root-Cause Grouping

Every emitted `Diagnostic` carries `(rule_id, domain, severity, url, evidence_json, template_id)`. The grouper aggregates them into `FindingGroup` cards:

| Scope                          | Classification Rule                                                                                                                        | Example Presentation                                                                                                                     |
| :----------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Site-Wide Configuration** | Origin-level artifacts (`robots.txt`, `sitemap.xml`, `llms.txt`, TLS cert, root redirect, HSTS/CSP applied across ≥90% of pages).          | _"TLS certificate expires in 9 days"_ or _"All 42 pages missing `Referrer-Policy` header."_                                              |
| **2. Shared Template**         | Same `rule_id` fires on ≥60% of pages within a `template_id` cluster (with ≥2 pages).                                                      | _"Mobile viewport meta missing on 18 of 18 pages in `/articles/*` — Likely shared template issue. Representative: `/articles/example`."_ |
| **3. Discovery & Navigation**  | Cross-page graph anomalies (sitemap vs. link graph mismatches, orphan pages, redirect chains, canonical conflicts, broken internal links). | _"3 sitemap URLs return 404; 5 linked pages are missing from `sitemap.xml`."_                                                            |
| **4. Page-Specific**           | Isolated defects affecting individual pages or `<60%` of a cluster.                                                                        | _"Missing `og:image` on `/pricing`"_ or _"Horizontal overflow (`+48px`) on `/docs/tables` (`table.wide-matrix`)."_                       |

---

## 6. External Observer Simulator & Web UI Architecture

### 6.1 Landing Flow & Navigation

Following `Tools/docs/standards.md` §2:

- **Standard Topbar (`<header class="topbar">`)**:
  - Left: Site Doctor emblem (`logo.svg`) + **Site Doctor** title + `Cognotik Tools ↗` back-link (`https://tools.cognotik.com`) + URL / Snapshot input bar + mode badge (`Local Agent Connected` vs. `Standalone Browser Mode`).
  - Right: ThemeCAD theme switcher (Light / Dark / System), `Docs` menu, `Demo Series` link, PWA `Install App` button, and `About` button (opening the standard accessible `<dialog>` with version/SHA, links, local-first privacy statement, live log level selector, and Copy Diagnostics).
- **Immediate Landing Experience (Social Preview Studio)**:
  - Users can paste any URL (or paste raw HTML / load a built-in sample site like `tools.cognotik.com` or an intentionally broken "Clinic Demo Site" with real defects).
  - Immediately displays rendered **X/Twitter**, **Facebook/OG**, **LinkedIn**, **Discord**, and **Slack** preview cards side-by-side with desktop/mobile toggle, safe-zone overlay, image metadata badges, and one-click copyable HTML fix snippets.
- **The External Observer Simulator**:
  - A prominent 5-lens perspective switcher that re-projects the collected evidence through a specific observer's eyes:
    1. **Search Engine (`Googlebot` / `Bingbot`)**: Shows crawlability (`robots.txt`), final canonical URL, SERP snippet preview, structured data graph, and indexability verdict.
    2. **Social Platform (`OG` / `X` / `Discord` / `Slack`)**: Shows rendered unfurl cards, fallback resolution trace, and image probe diagnostics.
    3. **AI Crawler (`GPTBot` / `OAI-SearchBot` / `ClaudeBot` / `PerplexityBot`)**: Shows training vs. search access matrix, parsed `llms.txt` roadmap, extracted clean Markdown/text view (what an LLM actually reads), and JSON-LD entities.
    4. **Privacy Inspector**: Shows third-party domain map, tracker classifications, cookies (static vs. runtime), security/privacy header grades, and exposed metadata/paths.
    5. **Ordinary Visitor (Mobile & Desktop)**: Shows mobile/desktop screenshots, viewport overflow highlights, touch-target/font issues, TLS certificate status, redirect latency, and `axe-core` / Web Vitals findings.
- **Site-Wide Audit Views** (when a crawl or multi-page snapshot is loaded):
  - **Findings Board**: Clickable domain summary bar (Discovery, Compatibility, Social, Privacy, Robots/AI, Technical) → grouped by the 4 root-cause scopes → expandable page-level evidence & raw HTML/header inspector.
  - **Discovery & Graph View**: Sitemap vs. Link Graph Venn/diff table, orphan pages, broken links, and redirect chains.
  - **Interactive Robots & AI Policy Tester**: Split view with syntax-highlighted `robots.txt` (with winning line highlighted) + crawler dropdown + URL input + batch test matrix.

### 6.2 Shared Engine Abstraction (`src/engine/`)

The React UI never branches ad-hoc on "am I local or PWA?"; it talks to a single TypeScript `EngineClient` interface:

```ts
export interface EngineClient {
  readonly mode: 'local-rust' | 'standalone-wasm';
  readonly capabilities: EngineCapabilities; // { unrestrictedCrawl, tlsInspection, browserWorker, psiApi, sqlitePersistence }
  inspectSingle(input: InspectInput): Promise<PageInspectionResult>;
  startSiteAudit(config: CrawlConfig, onEvent: (ev: AuditEvent) => void): Promise<AuditRunHandle>;
  evaluateRobots(robotsTxt: string, userAgent: string, url: string): Promise<RobotsVerdict>;
  getAuditRun(runId: string): Promise<SiteAuditReport>;
  exportReport(runId: string, format: 'sitedr-json' | 'markdown' | 'sarif' | 'html'): Promise<Blob>;
}
```

- **`LocalRustClient`**: Calls `/api/v1/*` on the embedded Axum server (or `http://127.0.0.1:7880` when the PWA detects a running local `sitedr` daemon via opt-in CORS localhost handshake).
- **`WasmStandaloneClient`**: Loads `sitedr_wasm.wasm` directly in the browser for offline HTML/robots/sitemap/llms/header analysis, supports CORS-allowed URL fetches, file/folder/snapshot uploads (`.html`, `robots.txt`, `sitemap.xml`, `.sitedr.json`), and optional Google PageSpeed Insights v5 API calls (with clear disclosure that the URL is sent to Google's API).

---

## 7. Local Rust Server API, Browser Worker Protocol & CLI

### 7.1 CLI Interface (`sitedr`)

```bash
# Launch local web UI and open browser (default: http://127.0.0.1:7880)
sitedr serve [--port 7880] [--open] [--db ~/.local/share/site-doctor/audits.db]

# Run a headless full-site audit (CI/CD friendly)
sitedr audit https://example.com \
  --max-pages 200 \
  --concurrency 8 \
  --browser auto|on|off \
  --lighthouse representatives|off \
  --format json|markdown|sarif|html \
  --out ./site-report.sitedr.json \
  --fail-on error|warning|none

# Quick single-page social preview + observer summary in terminal
sitedr preview https://example.com [--json]

# Interactive or one-shot robots.txt / AI crawler policy test
sitedr robots https://example.com --agent GPTBot --path /articles/hello

# Diff two saved audit snapshots (regression detection for CI)
sitedr diff baseline.sitedr.json current.sitedr.json --fail-on-regressions
```

### 7.2 Local Axum HTTP & SSE API (`/api/v1`)

| Endpoint                            | Method      | Purpose                                                                                                             |
| :---------------------------------- | :---------- | :------------------------------------------------------------------------------------------------------------------ |
| `/api/v1/health`                    | `GET`       | Version, build SHA, browser worker availability (`playwright`, `lighthouse`, `axe-core`), SQLite status.            |
| `/api/v1/inspect`                   | `POST`      | Fast single-URL observation (HTTP/TLS/HTML/social/robots/llms + optional browser pass).                             |
| `/api/v1/audits`                    | `POST`      | Start a site-wide crawl & audit; returns `{ run_id }`.                                                              |
| `/api/v1/audits`                    | `GET`       | List persisted historical audit runs from SQLite.                                                                   |
| `/api/v1/audits/:id`                | `GET`       | Fetch full `SiteAuditReport` (summary counts, grouped findings, sitemap diff, template clusters).                   |
| `/api/v1/audits/:id/stream`         | `GET` (SSE) | Real-time progress events (`page_fetched`, `sitemap_loaded`, `cluster_updated`, `browser_audit_done`, `completed`). |
| `/api/v1/audits/:id/cancel`         | `POST`      | Cooperatively cancel an active crawl via `CancellationToken`.                                                       |
| `/api/v1/audits/:id/pages/:page_id` | `GET`       | Full raw evidence for one page (headers, redirect hops, TLS cert, extracted tags, rendered DOM diff, screenshots).  |
| `/api/v1/robots/test`               | `POST`      | Evaluate `(robots_txt                                                                                               | origin, user_agent, path)` and return verdict + exact matching line. |
| `/api/v1/audits/:id/export`         | `GET`       | Export `.sitedr.json`, Markdown, SARIF 2.1.0, or self-contained HTML report.                                        |
| `/*`                                | `GET`       | Serves embedded `dist-server/` SPA assets with SPA fallback to `index.html`.                                        |

### 7.3 Optional Browser Worker Protocol (NDJSON JSON-RPC over `stdio`)

To keep the Rust core fast, memory-safe, and free of embedded Node/Chromium bloat, Level 2 browser diagnostics run in an isolated child process (`node worker/dist/index.js`) spawned on demand when `--browser on` (or `auto` when Node + Chromium are detected):

- **Transport**: Newline-delimited JSON (`NDJSON`) over `stdin` / `stdout` (logs on `stderr`).
- **Request**:
  ```json
  {
    "id": "req-42",
    "method": "audit_page",
    "params": {
      "url": "https://example.com/articles/demo",
      "viewports": ["mobile_375", "desktop_1440"],
      "checks": ["overflow", "touch_targets", "console", "network", "axe", "screenshots"],
      "run_lighthouse": false,
      "timeout_ms": 25000
    }
  }
  ```
- **Response**: Structured JSON containing overflow elements (CSS selectors + bounding rects), touch-target violations, JS console errors, failed network requests, runtime cookies & third-party domains, `axe-core` violations, base64/file-path screenshots, and optional Lighthouse LHR JSON.
- **Graceful Degradation**: If Node or Chromium is absent, `sitedr` still delivers 100% of Level 1 & Level 3A diagnostics (crawling, sitemaps, social previews, robots/AI, privacy headers, TLS certs) and clearly marks Level 2 checks as `"skipped: browser worker not installed"` with a one-line setup hint.

### 7.4 SQLite Persistence Schema (`sitedr-store`)

Using `rusqlite` (bundled SQLite, WAL mode) in `$XDG_DATA_HOME/site-doctor/audits.db`:

- `audit_runs` (`id`, `seed_url`, `started_at`, `finished_at`, `status`, `config_json`, `summary_json`)
- `site_artifacts` (`run_id`, `kind` [`robots_txt` | `sitemap` | `llms_txt` | `llms_full_txt` | `tls_cert` | `manifest`], `url`, `status_code`, `raw_body`, `parsed_json`)
- `pages` (`id`, `run_id`, `url`, `final_url`, `status_code`, `template_id`, `depth`, `in_sitemap`, `in_link_graph`, `headers_json`, `redirect_chain_json`, `extracted_json`, `rendered_json`, `fetched_at`)
- `links` (`run_id`, `source_page_id`, `target_url`, `rel`, `anchor_text`, `is_internal`, `target_status`)
- `diagnostics` (`id`, `run_id`, `page_id`, `rule_id`, `domain`, `severity`, `scope`, `template_id`, `message`, `evidence_json`, `remediation`)
- `blobs` (`sha256`, `mime_type`, `bytes` — deduplicated screenshots & OG image thumbnails)

---

## 8. Key Rust & Web Dependencies

| Layer                           | Crate / Package                                                                                            | Rationale                                                                                                                 |
| :------------------------------ | :--------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------ |
| **Async Runtime & HTTP**        | `tokio`, `reqwest` (with `rustls-tls`, `gzip`, `brotli`, `zstd`, `cookies`), `axum`, `tower-http`          | Memory-safe pure-Rust TLS, modern compression, high-concurrency crawling, ergonomic SSE/REST server.                      |
| **TLS & Cert Parsing**          | `rustls`, `tokio-rustls`, `x509-parser`                                                                    | Direct peer certificate chain capture and X.509 SAN/expiry/issuer inspection without OpenSSL.                             |
| **HTML, XML & URLs**            | `scraper` (`html5ever`), `sitemap`, `flate2`, `url`, `psl`, `imagesize`                                    | Spec-compliant HTML5 parsing, gzipped sitemap support, eTLD+1 domain classification, zero-decode image dimension probing. |
| **Persistence & Serialization** | `rusqlite` (`bundled`), `serde`, `serde_json`, `clap`, `tracing`                                           | Zero-external-dependency local SQLite storage, typed JSON/SARIF exports, structured logging.                              |
| **WASM Bridge**                 | `wasm-bindgen` (or minimal linear-memory JSON ABI in `sitedr-wasm`)                                        | Runs the exact same `sitedr-core` analyzers client-side in `sitedr.cognotik.com`.                                         |
| **Web UI**                      | `react` 19, `typescript`, `vite`, `tailwindcss` v4, `vite-plugin-pwa`, `lucide-react`, `zustand`, ThemeCAD | Matches `Tools/tools/git-tools/gitscope/` stack and Cognotik UX/a11y/theming standards.                                   |
| **Optional Browser Worker**     | `playwright`, `@axe-core/playwright`, `lighthouse`                                                         | Industry-standard headless Chromium emulation, WCAG 2.2 accessibility, and selective Core Web Vitals.                     |

---

## 9. Deployment, Infrastructure & Cognotik Portal Integration

To integrate cleanly into `Tools/` (`deploy-all.sh`, `manifest.json`, and `tools.cognotik.com`):

1. **Standalone Web Deployment (`https://sitedr.cognotik.com`)**:
   - `terraform/` provisions S3 bucket (`sitedr.cognotik.com`), CloudFront distribution with SPA rewrite + security headers, ACM certificate, and Route53 alias (mirroring `Tools/terraform/` and `Tools/tools/git-tools/gitscope/terraform/`).
   - `deploy.sh` runs `scripts/check.mjs`, builds `sitedr-wasm`, runs `npm run build` (standalone PWA mode), syncs `dist/` to `s3://sitedr.cognotik.com` with `application/wasm` MIME type and proper `Cache-Control`, and invalidates CloudFront.
   - Register `site-doctor` in `Tools/deploy-all.sh` (`ALL_SITES`) and `Tools/tools/site-doctor/entry.json` (with `href: "https://sitedr.cognotik.com/"`, `thumbnail: "logo.svg"`, `readme: "COGNOTIK.md"`, `demo: "demo/series/index.html"`, `video: "demo/demo.mp4"`).
2. **Local Binary Distribution (`sitedr`)**:
   - `build.rs` embeds `dist-server/` (built via `npm run build:server`) directly into the `sitedr` executable.
   - `install.sh` supports both prebuilt GitHub Release binaries and `--local` source builds into `~/.local/bin/sitedr`.
   - GitHub Actions CI/CD (`.github/workflows/ci.yml` + release workflow) builds cross-platform binaries (`x86_64-unknown-linux-gnu`, `aarch64-apple-darwin`, `x86_64-pc-windows-msvc`).
3. **E2E Narrated Demos**:
   - `e2e/` uses `@cognotik/e2e-demo-kit` with deterministic local fixture sites (an exemplary healthy site + a deliberately flawed "Clinic Demo Site" showcasing broken OG images, sitemap orphans, conflicting AI crawler policies, and mobile overflow) so demos are 100% reproducible offline.
   - `demo/main-video/` uses HyperFrames to produce the `1920×1080` showcase trailer (`demo/demo.mp4`).

---

## 10. Phased Implementation Roadmap

### Phase 1: Workspace Scaffold & `sitedr-core` Static Observation Engine

- Initialize Cargo workspace (`sitedr-core`, `sitedr-wasm`, `sitedr-crawl`, `sitedr-store`, `sitedr-cli`) and Vite + React + TypeScript + ThemeCAD web scaffold.
- Implement `sitedr-core` data model (`PageObservation`, `Diagnostic`, `FindingGroup`, `ObserverView`).
- Implement HTML5 extractor (`scraper`): metadata, canonicals, JSON-LD, icons, links, third-party resources, and structural DOM template fingerprinter.
- Implement Social Preview resolver (OG, X/Twitter, LinkedIn, Discord, Slack) + RFC 9309 `robots.txt` parser with line-numbered rule matching + `llms.txt` parser + AI crawler registry + static privacy/security header analyzer.
- Add comprehensive unit tests & golden fixtures for all 6 domains in `sitedr-core`.

### Phase 2: WASM Bridge & Standalone PWA MVP (`sitedr.cognotik.com`)

- Compile `sitedr-core` via `sitedr-wasm` (`wasm32-unknown-unknown`) and wire `WasmStandaloneClient`.
- Build the **Social Preview Studio** landing view (rendered cards for all 5 platforms, desktop/mobile toggle, safe-zone overlay, copyable fix tags).
- Build the **External Observer Simulator** (5 personas) and **Interactive Robots & AI Policy Tester**.
- Add built-in sample site snapshots, pasted HTML / file upload / `.sitedr.json` import, and optional PageSpeed Insights v5 integration.
- Wire standard Cognotik topbar, ThemeCAD themes, PWA manifest/Service Worker, and About modal.

### Phase 3: Native Rust Transport, Sitemap Reconciliation & Local Web Server

- Implement `sitedr-crawl`: custom redirect hop tracer, `rustls` + `x509-parser` TLS certificate inspector, fast OG image dimension/size prober (`imagesize`), recursive `.xml`/`.gz` sitemap loader, and polite concurrent BFS crawler with cancellation.
- Implement Sitemap vs. Link Graph reconciler and 4-scope Root-Cause Grouper (`sitedr-core::cluster`).
- Implement `sitedr-store` (SQLite persistence + `.sitedr.json`, Markdown, SARIF 2.1.0, and HTML export + cross-run diffing).
- Implement `sitedr-cli` (`serve`, `audit`, `preview`, `robots`, `diff`) + Axum `/api/v1` + SSE live progress streaming + `build.rs` embedded `dist-server/` UI.
- Wire `LocalRustClient` and automatic localhost pairing in the Web UI.

### Phase 4: Optional Headless Browser Worker (Mobile Compatibility, `axe-core`, Lighthouse)

- Build `worker/` NDJSON JSON-RPC sidecar using Playwright (`--headless=new`), `@axe-core/playwright`, and programmatic Lighthouse.
- Implement mobile viewport overflow detection (with exact offending CSS selectors), WCAG 2.5.8 touch-target & font readability audits, mobile/desktop screenshot capture, JS console/network error capture, runtime cookie/tracker logging, and raw-vs-rendered DOM diffing.
- Connect selective template-cluster representative sampling + expand-on-failure orchestration in `sitedr-crawl`.
- Build the **Mobile Compatibility & Visual Evidence** UI panel.

### Phase 5: Hardening, Docs, Infrastructure & Narrated Demos

- Author `README.md`, `COGNOTIK.md`, `docs/{model,format,architecture,embedding,onboarding}.md`, `entry.json`, and `logo.svg`.
- Add `scripts/check.mjs` unified quality gate (`cargo test`, `cargo clippy`, `wasm` build & parity test, `tsc`, `eslint`, `vitest`, ThemeCAD `--strict`).
- Provision `terraform/` + `deploy.sh` for `https://sitedr.cognotik.com` and integrate into `Tools/deploy-all.sh`.
- Build `e2e/` Playwright test & narrated demo suite against deterministic local fixture sites and render `demo/demo.mp4`.

---

## 11. Verification & Quality Strategy

- **Deterministic Fixture Server**: All integration and E2E tests run against a local Axum test fixture server serving controlled edge cases (redirect chains, self-signed/expiring TLS certs, malformed sitemaps, conflicting `robots.txt` rules, `llms.txt`, missing/oversized OG images, mobile horizontal overflow, and third-party tracker stubs) so tests never depend on external internet state.
- **Native ↔ WASM Parity Tests**: Run identical HTML, `robots.txt`, `sitemap.xml`, and `llms.txt` fixtures through native `sitedr-core` tests and `sitedr-wasm` in Node/Vitest, asserting byte-for-byte identical JSON diagnostics.
- **RFC 9309 & Real-World Corpus Tests**: Validate the `robots.txt` engine against Google's official RFC 9309 test vectors (longest-match precedence, `$` anchors, wildcards, UTF-8/percent-encoding).
- **CI/CD Gate (`scripts/check.mjs`)**: Zero-warning `cargo clippy`, `cargo test --workspace`, `wasm32-unknown-unknown` build, `tsc --noEmit`, `eslint --max-warnings=0`, `vitest run`, ThemeCAD `--strict`, and Playwright E2E smoke tests.
