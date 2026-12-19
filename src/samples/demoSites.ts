import type { SiteEvidence } from "../types";

export const CLINIC_DEMO_SITE: SiteEvidence = {
  seed_url: "https://clinic-demo.example.com/",
  robots_status: 200,
  robots_txt: `# Clinic Demo Site robots.txt
User-agent: GPTBot
Disallow: /

User-agent: ClaudeBot
Disallow: /

User-agent: OAI-SearchBot
Allow: /

User-agent: PerplexityBot
Allow: /

User-agent: *
Disallow: /admin-backup/
Disallow: /internal-staging/
Allow: /

Sitemap: https://clinic-demo.example.com/sitemap.xml
`,
  llms_txt: `# Clinic Demo Platform

> An intentionally flawed demo website used to showcase Site Doctor's cross-page diagnostics, template clustering, and observer views.

## Core Documentation
- [Getting Started](https://clinic-demo.example.com/articles/getting-started): Quickstart guide for new developers.
- [API Overview](https://clinic-demo.example.com/articles/api-overview): REST and webhook integration details.
- [Pricing](https://clinic-demo.example.com/pricing): Plans and enterprise limits.
`,
  llms_full_txt: null,
  sitemap_urls: [
    { loc: "https://clinic-demo.example.com/" },
    { loc: "https://clinic-demo.example.com/articles/getting-started" },
    { loc: "https://clinic-demo.example.com/legacy-orphan-page" },
    { loc: "https://clinic-demo.example.com/deleted-2024" },
  ],
  sitemap_warnings: [],
  link_statuses: {
    "https://clinic-demo.example.com/deleted-2024": 404,
    "https://clinic-demo.example.com/broken-docs": 404,
  },
  pages: [
    {
      url: "https://clinic-demo.example.com/",
      final_url: "https://clinic-demo.example.com/",
      status: 200,
      headers: {
        "content-type": ["text/html; charset=utf-8"],
        "x-powered-by": ["Express 4.18"],
        "set-cookie": ["session_id=abc123; Path=/"],
      },
      redirect_chain: [
        {
          url: "http://clinic-demo.example.com/",
          status: 301,
          location: "https://www.clinic-demo.example.com/",
          duration_ms: 42,
        },
        {
          url: "https://www.clinic-demo.example.com/",
          status: 301,
          location: "https://clinic-demo.example.com/",
          duration_ms: 38,
        },
      ],
      html: `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Clinic Demo — Observable Web Platform for Modern Engineering Teams</title>
  <meta name="description" content="Ship reliable web apps with instant observability, unified telemetry, and zero-config diagnostics." />
  <meta name="theme-color" content="#0ea5e9" />
  <link rel="canonical" href="https://clinic-demo.example.com/" />
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600&display=swap" />
  <meta property="og:title" content="Clinic Demo — Observable Web Platform" />
  <meta property="og:description" content="Ship reliable web apps with instant observability and unified telemetry." />
  <meta property="og:image" content="/assets/hero-card.png" />
  <meta property="og:url" content="https://clinic-demo.example.com/" />
  <meta name="twitter:card" content="summary_large_image" />
  <script async src="https://www.googletagmanager.com/gtag/js?id=G-DEMO1234"></script>
  <script async src="https://connect.facebook.net/en_US/fbevents.js"></script>
  <script type="application/ld+json">
  {"@context":"https://schema.org","@type":"SoftwareApplication","name":"Clinic Demo","applicationCategory":"DeveloperApplication"}
  </script>
</head>
<body>
  <!-- TODO: remove staging API key before prod launch -->
  <header><nav>
    <a href="/articles/getting-started">Getting Started</a>
    <a href="/articles/api-overview">API Overview</a>
    <a href="/articles/migration-guide">Migration Guide</a>
    <a href="/pricing">Pricing</a>
    <a href="/broken-docs">Old Docs</a>
  </nav></header>
  <main>
    <h1>Observable Web Platform</h1>
    <p>Build, inspect, and ship resilient web experiences with full visibility across search, social, and AI ecosystems.</p>
    <img src="http://cdn.clinic-demo.example.com/banner.jpg" />
  </main>
</body>
</html>`,
      fetch_duration_ms: 145,
      depth: 0,
      image_probes: {
        "https://clinic-demo.example.com/assets/hero-card.png": {
          url: "https://clinic-demo.example.com/assets/hero-card.png",
          status: 200,
          content_type: "image/png",
          byte_size: 1_840_000,
          width: 1200,
          height: 630,
          error: null,
        },
      },
      tls: {
        protocol: "TLSv1_3",
        subject: "CN=clinic-demo.example.com",
        issuer: "CN=R10, O=Let's Encrypt, C=US",
        sans: ["clinic-demo.example.com", "www.clinic-demo.example.com"],
        not_before: "2026-09-28",
        not_after: "2026-12-28",
        days_remaining: 9,
        chain_length: 2,
        hostname_matches: true,
      },
      rendered: {
        viewport_label: "Mobile 375×667",
        viewport_width: 375,
        viewport_height: 667,
        scroll_width: 423,
        client_width: 375,
        overflow_elements: [
          {
            selector: "table.pricing-matrix",
            overflow_px: 48,
            rect_right: 423,
            viewport_width: 375,
          },
        ],
        touch_target_issues: [
          { selector: "nav a.compact-link", text: "Old Docs", width: 19, height: 18 },
        ],
        small_font_count: 3,
        console_errors: ["Uncaught TypeError: Cannot read properties of undefined (reading 'track')"],
        page_errors: [],
        failed_requests: ["GET https://clinic-demo.example.com/broken-widget.js (net::ERR_ABORTED)"],
        third_party_hosts: ["www.googletagmanager.com", "connect.facebook.net", "fonts.googleapis.com"],
        runtime_cookies: [
          { name: "session_id", domain: "clinic-demo.example.com", secure: false, http_only: false, same_site: null },
          { name: "_ga", domain: ".clinic-demo.example.com", secure: true, http_only: false, same_site: "Lax" },
        ],
        rendered_title: "Clinic Demo — Observable Web Platform for Modern Engineering Teams",
        rendered_canonical: "https://clinic-demo.example.com/",
        rendered_link_count: 5,
        axe_violations: [
          {
            id: "color-contrast",
            impact: "serious",
            description: "Elements must meet minimum color contrast ratio thresholds",
            help_url: "https://dequeuniversity.com/rules/axe/4.10/color-contrast",
            nodes: ["footer a.muted-link"],
          },
        ],
        lighthouse: {
          performance: 0.78,
          accessibility: 0.84,
          best_practices: 0.92,
          seo: 0.89,
          lcp_ms: 2850,
          cls: 0.04,
          tbt_ms: 190,
        },
        mobile_screenshot_b64: null,
        desktop_screenshot_b64: null,
      },
    },
    ...["getting-started", "api-overview", "migration-guide"].map((slug) => ({
      url: `https://clinic-demo.example.com/articles/${slug}`,
      final_url: `https://clinic-demo.example.com/articles/${slug}`,
      status: 200,
      headers: {
        "content-type": ["text/html; charset=utf-8"],
        "x-powered-by": ["Express 4.18"],
      },
      redirect_chain: [],
      // Deliberately missing <meta name="viewport"> across all 3 articles (Shared Template issue!)
      html: `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${slug.replace(/-/g, " ")} — Clinic Demo Docs</title>
  <meta name="description" content="Documentation article covering ${slug.replace(/-/g, " ")}." />
  <link rel="stylesheet" href="/assets/article.css" />
  <link rel="canonical" href="https://clinic-demo.example.com/articles/${slug}" />
  <meta property="og:title" content="${slug.replace(/-/g, " ")} — Clinic Demo" />
  <meta property="og:image" content="https://clinic-demo.example.com/assets/docs-card.png" />
</head>
<body><header><nav><a href="/">Home</a></nav></header><main><article><h1>${slug}</h1><p>Comprehensive guide for ${slug}.</p></article></main></body>
</html>`,
      fetch_duration_ms: 70,
      depth: 1,
      image_probes: {},
      tls: null,
      rendered: null,
    })),
    {
      url: "https://clinic-demo.example.com/pricing",
      final_url: "https://clinic-demo.example.com/pricing",
      status: 200,
      headers: {
        "content-type": ["text/html; charset=utf-8"],
        "x-powered-by": ["Express 4.18"],
      },
      redirect_chain: [],
      html: `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Pricing — Clinic Demo</title>
  <meta name="description" content="Transparent pricing for startups and enterprise teams." />
  <link rel="canonical" href="https://clinic-demo.example.com/pricing" />
</head>
<body><main><h1>Pricing</h1><p>Free for open source, $29/mo for teams.</p></main></body>
</html>`,
      fetch_duration_ms: 65,
      depth: 1,
      image_probes: {},
      tls: null,
      rendered: null,
    },
  ],
};

export const HEALTHY_REFERENCE_SITE: SiteEvidence = {
  seed_url: "https://sitedr.cognotik.com/",
  robots_status: 200,
  robots_txt: `User-agent: GPTBot
Disallow: /

User-agent: OAI-SearchBot
Allow: /

User-agent: *
Allow: /

Sitemap: https://sitedr.cognotik.com/sitemap.xml
`,
  llms_txt: `# Site Doctor

> Website visibility, identity, exposure, and compatibility inspector for search engines, social platforms, AI crawlers, and mobile visitors.

## Documentation
- [Model & Diagnostics](https://sitedr.cognotik.com/docs/model.md): Observation layers, template clustering, and rules.
- [Format & Protocol](https://sitedr.cognotik.com/docs/format.md): .sitedr.json schema and browser worker JSON-RPC.
`,
  llms_full_txt: null,
  sitemap_urls: [{ loc: "https://sitedr.cognotik.com/" }],
  sitemap_warnings: [],
  link_statuses: {},
  pages: [
    {
      url: "https://sitedr.cognotik.com/",
      final_url: "https://sitedr.cognotik.com/",
      status: 200,
      headers: {
        "content-type": ["text/html; charset=utf-8"],
        "content-encoding": ["br"],
        "content-security-policy": ["default-src 'self'; img-src 'self' https: data:;"],
        "strict-transport-security": ["max-age=31536000; includeSubDomains; preload"],
        "referrer-policy": ["strict-origin-when-cross-origin"],
        "permissions-policy": ["camera=(), microphone=(), geolocation=()"],
        "x-content-type-options": ["nosniff"],
      },
      redirect_chain: [],
      html: `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Site Doctor — Website Visibility & Identity Inspector</title>
  <meta name="description" content="Debug how search engines, social platforms, AI crawlers, privacy auditors, and mobile visitors see your website." />
  <meta name="theme-color" content="#0b1120" />
  <link rel="canonical" href="https://sitedr.cognotik.com/" />
  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="https://sitedr.cognotik.com/" />
  <meta property="og:title" content="Site Doctor — Website Visibility & Identity Inspector" />
  <meta property="og:description" content="A debugger for how the outside world sees your website: social previews, observer simulator, robots/AI policy tester, and sitemap diff." />
  <meta property="og:image" content="https://tools.cognotik.com/og-image.png" />
  <meta property="og:image:alt" content="Site Doctor dashboard preview" />
  <meta name="twitter:card" content="summary_large_image" />
  <script type="application/ld+json">
  {"@context":"https://schema.org","@type":"WebApplication","name":"Site Doctor","url":"https://sitedr.cognotik.com/"}
  </script>
</head>
<body>
  <header><nav><a href="https://tools.cognotik.com">Cognotik Tools</a></nav></header>
  <main><h1>Site Doctor</h1><p>Local-first website observation engine in Rust and WebAssembly.</p></main>
  <footer><p>MIT OR Apache-2.0</p></footer>
</body>
</html>`,
      fetch_duration_ms: 48,
      depth: 0,
      image_probes: {
        "https://tools.cognotik.com/og-image.png": {
          url: "https://tools.cognotik.com/og-image.png",
          status: 200,
          content_type: "image/png",
          byte_size: 239_335,
          width: 1200,
          height: 630,
          error: null,
        },
      },
      tls: {
        protocol: "TLSv1_3",
        subject: "CN=sitedr.cognotik.com",
        issuer: "CN=Amazon RSA 2048 M02, O=Amazon, C=US",
        sans: ["sitedr.cognotik.com"],
        not_before: "2026-10-01",
        not_after: "2027-10-30",
        days_remaining: 315,
        chain_length: 3,
        hostname_matches: true,
      },
      rendered: {
        viewport_label: "Mobile 375×667",
        viewport_width: 375,
        viewport_height: 667,
        scroll_width: 375,
        client_width: 375,
        overflow_elements: [],
        touch_target_issues: [],
        small_font_count: 0,
        console_errors: [],
        page_errors: [],
        failed_requests: [],
        third_party_hosts: [],
        runtime_cookies: [],
        rendered_title: "Site Doctor — Website Visibility & Identity Inspector",
        rendered_canonical: "https://sitedr.cognotik.com/",
        rendered_link_count: 1,
        axe_violations: [],
        lighthouse: {
          performance: 0.99,
          accessibility: 1.0,
          best_practices: 1.0,
          seo: 1.0,
          lcp_ms: 680,
          cls: 0.0,
          tbt_ms: 10,
        },
        mobile_screenshot_b64: null,
        desktop_screenshot_b64: null,
      },
    },
  ],
};
