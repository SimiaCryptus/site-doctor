# Site Doctor

**A debugger for how the outside world sees your website.**

When an external system encounters your website—a search engine, a social network unfurling a link, an AI agent reading your docs, a privacy auditor inspecting trackers, or an ordinary visitor on a mobile phone—what does it actually see, what can it access, and how will it represent you?

## What Site Doctor Inspects

1. **Social Preview Studio**: Live simulated preview cards for **X / Twitter**, **Open Graph / Facebook**, **LinkedIn**, **Discord**, and **Slack** with desktop/mobile toggles, `1080×600` safe-zone overlays, image dimension/size probes, fallback resolution traces, and copyable `<meta>` fix snippets.
2. **External Observer Simulator**: Switch between 5 perspectives—**Search Engine**, **Social Platform**, **AI Crawler**, **Privacy Inspector**, and **Ordinary Visitor**—projected from the exact same collected evidence.
3. **Interactive Robots & AI Policy Tester**: RFC 9309 longest-match `robots.txt` simulator with exact winning-line highlights, an AI crawler matrix separating **AI Training** (`GPTBot`, `ClaudeBot`, `Google-Extended`) from **AI Search** (`OAI-SearchBot`, `PerplexityBot`) and **Social Bots**, plus `/llms.txt` inspection.
4. **Site Discovery & Template-Clustered Findings**: Compares `sitemap.xml` against the real internal link graph to surface orphans, missing pages, and dirty entries, and groups findings into **Site-Wide Config**, **Shared Template**, **Discovery & Navigation**, and **Page-Specific** root causes—no arbitrary `73/100` SEO scores.
5. **Privacy, TLS & Mobile Compatibility**: Audits third-party trackers, cookies, CSP/HSTS/Referrer/Permissions headers, X.509 certificate chains, and (via the optional local browser worker) mobile horizontal overflow selectors, WCAG 2.5.8 touch targets, and `axe-core` violations.

## Two Ways to Run

- **In Your Browser (`https://sitedr.cognotik.com`)**: Runs 100% locally via WebAssembly (`sitedr.wasm`) with built-in demo snapshots, pasted HTML sandbox, and `.sitedr.json` report import.
- **Locally on Your Machine (`sitedr serve`)**: Unrestricted native Rust HTTP/TLS crawling, SQLite history, and optional headless Chromium rendering.
