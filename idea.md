Arch: Rust-hosted local tool which hosts a web ui; the web ui should also have standalone packaging we will deploy to sitedr.cognotik.com similar to the other tools

Disregard `Unlighthouse` - we can do better

---

---

Ah, that changes the framing substantially.

**This isn't an SEO tool. It's a website visibility, identity, and exposure inspector.**

SEO is just one consumer of the information. The more general question is:

> **When an external system encounters my website, what does it see, what can it access, and how will it represent me?**

That encompasses search engines, social networks, AI agents, crawlers, and ordinary visitors.

## **I'd organize it into six areas**

### **1\. Social previews**

Arguably the most visually compelling feature, and an excellent centerpiece for the demo.

- Open Graph metadata
- Twitter/X Cards
- LinkedIn previews
- Facebook previews
- Discord embeds
- Slack unfurls
- Image dimensions and aspect ratios
- Favicon and application icons
- Missing or conflicting metadata

**Show actual rendered preview cards**, not merely a list of metadata fields.

Distinguish between a simulated preview and what a platform actually renders, since platforms can cache metadata or apply their own transformations.

### **2\. Search visibility**

- Titles and descriptions
- Canonical URLs
- Sitemaps
- Indexing directives
- Structured data
- Internal linking
- Search-engine accessibility

No arbitrary SEO scores.

### **3\. Robots and crawlers**

- `robots.txt` parsing
- User-agent-specific rules
- Sitemap declarations
- Crawl-delay directives where applicable
- Bot-specific access policies
- Conflicting rules

I'd make this interactive:

**Select a crawler → Enter a URL → See whether robots.txt permits it and which rule applies.**

### **4\. AI agents**

A distinct area, although it overlaps with robots.

- AI crawler permissions
- AI-oriented metadata and discovery conventions
- `llms.txt` inspection
- Agent-accessible content
- Machine-readable structured data
- Differences between crawler access and actual authorization

Importantly, distinguish established standards from emerging conventions.

### **5\. Privacy and exposure**

This is potentially the most interesting category.

- Third-party scripts
- External fonts and resources
- Analytics and tracking integrations
- Cookie declarations
- Referrer policy
- Content Security Policy
- Permissions Policy
- Exposed metadata
- Accidental indexing of sensitive paths

A static inspection can identify potential exposure, but it cannot establish complete privacy compliance or prove that a tracker executes.

### **6\. HTTP and delivery**

- Redirects
- Response headers
- HTTPS
- MIME types
- Compression
- Cache behavior
- Certificate information
- CORS configuration

This is where the native Rust transport becomes particularly valuable.

---

## **The architectural implication**

I would change the earlier design slightly.

Instead of an SEO audit engine, build a **website observation engine**.

      	Website / URL
            	\|
    	Observation Layer
            	\|
    Collected Evidence
            	\|
    \+-----------+-----------+
    \|       	\|       	\|

Search Social Privacy  
\| \| \|  
Robots Agents HTTP  
\| \| \|  
\+-----------+-----------+  
\|  
Unified Report

The distinction matters because multiple analyses depend on the same evidence.

For example, a single HTML document might contain:

- A canonical URL relevant to search.
- An Open Graph image relevant to social previews.
- A robots directive relevant to indexing.
- Third-party scripts relevant to privacy.
- JSON-LD relevant to search engines and AI consumers.

**Fetch once, analyze many ways.**

And retain the raw evidence so findings are reproducible.

## **One feature I'd particularly emphasize**

### **The external observer simulator**

Rather than organizing everything around abstract diagnostics, let users select a perspective:

- 🔎 Search engine
- 💬 Social platform
- 🤖 AI crawler
- 🕵️ Privacy inspector
- 🌐 Ordinary visitor

Then show what that observer can discover and how it interprets the page.

This is a much more intuitive mental model than six unrelated audit dashboards.

It also provides a natural progression from the browser demo to the native application.

The PWA can simulate representations from accessible HTML and metadata. The native version can additionally examine HTTP behavior and network exposure.

**My strongest recommendation:** Make social preview the landing experience. Paste a URL, immediately see beautiful previews across platforms, and then explore the deeper diagnostics.

It's visually satisfying, instantly understandable, and demonstrates the product's usefulness without requiring users to understand SEO terminology.

The larger product is essentially **a debugger for how the outside world sees your website.**

Absolutely. And I'd elevate **sitemaps and site-wide crawling to core architectural components**, not just individual checks.

We're building a **website auditing and diagnostics tool**, with social previews as its most immediately appealing feature.

## **Revised functional scope**

### **1\. Site discovery and crawling**

This is the foundation.

- Discover and parse `sitemap.xml`.
- Support sitemap indexes, nested sitemaps, and compressed sitemaps.
- Discover sitemaps declared in `robots.txt`.
- Crawl internal links to find pages absent from sitemaps.
- Detect sitemap entries returning errors or redirects.
- Detect orphaned pages, where discoverable through sitemaps or other inputs.
- Identify duplicate URLs and canonical conflicts.
- Detect broken internal and external links.
- Respect robots rules and configurable crawl limits.
- Track crawl progress and support cancellation.

**Crucially, compare the sitemap inventory against the actual link graph.**

That reveals inconsistencies neither method discovers independently.

### **2\. Page quality and compatibility**

Every discovered page should undergo a configurable audit.

**Mobile compatibility**

- Viewport configuration.
- Responsive CSS indicators.
- Fixed-width elements.
- Horizontal overflow.
- Touch target sizing.
- Font readability.
- Mobile rendering errors.

**Technical correctness**

- HTTP errors and redirects.
- Missing resources.
- JavaScript exceptions.
- Mixed content.
- Invalid HTML.
- Duplicate IDs.
- Missing image alternatives.
- Accessibility problems.
- Performance indicators.

Some checks require actual browser rendering. Static HTML inspection alone cannot reliably determine whether a page works on mobile.

### **3\. Social previews**

- Open Graph.
- Twitter/X cards.
- LinkedIn, Discord, Slack, Facebook previews.
- Image accessibility and dimensions.
- Simulated mobile and desktop previews.
- Missing metadata and fallback behavior.

### **4\. Search and indexing**

- Titles and descriptions.
- Canonicals.
- Meta robots and `X-Robots-Tag`.
- Structured data.
- Indexability.
- Internal linking.
- Sitemap consistency.

### **5\. Robots and AI agents**

- Robots rules by user agent.
- AI crawler permissions.
- `llms.txt`.
- Agent discovery conventions.
- Machine-readable content.
- Conflicting or ambiguous policies.

### **6\. Privacy and security**

- Cookies and third-party requests.
- Tracking scripts.
- CSP, referrer, and permissions policies.
- Sensitive metadata exposure.
- HTTPS and TLS diagnostics.
- Security-related HTTP headers.

---

## **One architectural refinement**

I'd separate **three levels of observation**:

| Level        | Mechanism                                   | What it establishes                    |
| ------------ | ------------------------------------------- | -------------------------------------- |
| 1\. Static   | HTTP \+ HTML parsing                        | Metadata, links, directives, resources |
| 2\. Rendered | Headless browser                            | Layout, JavaScript, mobile behavior    |
| 3\. Network  | Browser instrumentation \+ HTTP diagnostics | Requests, cookies, redirects, failures |

This matters for the PWA/Rust split.

### **PWA demo**

- Sitemap inspection where CORS permits.
- HTML and metadata analysis.
- Social preview simulation.
- Static accessibility checks.
- Limited crawling.
- Uploaded HTML and sitemap analysis.

### **Native Rust application**

Everything above, plus:

- Unrestricted HTTP crawling, subject to network access and site policies.
- Browser-based mobile rendering tests.
- JavaScript error collection.
- Network request inspection.
- Detailed redirect and TLS diagnostics.
- Full-site audit persistence.

For rendered audits, I'd use a browser automation component rather than trying to recreate browser layout behavior in Rust.

---

## **The most important design choice**

**Make findings site-wide, but preserve page-level evidence.**

For example:

> ⚠️ Mobile viewport missing on 18 of 42 pages.

> Likely shared template issue.

> Affected pages: 18  
> Representative page: `/articles/example`

> Suggested fix: Add the viewport declaration to the shared HTML template.

That's much more useful than 18 independent warnings.

The system should distinguish:

1. **Page-specific errors**
2. **Site-wide configuration errors**
3. **Shared-template errors**
4. **Discovery and navigation errors**

The shared-template classification can initially be heuristic rather than requiring sophisticated page clustering.

### **I'd also avoid a single SEO score**

Instead, show independently meaningful results:

- **Discovery:** 42 pages found, 3 sitemap inconsistencies.
- **Compatibility:** 4 mobile rendering problems.
- **Social:** 6 pages missing preview images.
- **Privacy:** 2 unexpected third-party domains.
- **Robots:** 1 conflicting crawler policy.
- **Technical:** 3 broken internal links.

And make each number clickable.

**The product's real value isn't telling someone their website is 73/100. It's telling them that one broken template is responsible for 27 problems across their site, and showing exactly how to fix it.**

Yes. **We should be orchestrating existing diagnostic engines, not implementing browser compatibility testing ourselves.**

And there are some surprisingly good open-source options. One in particular, **Unlighthouse**, is already doing a substantial portion of what we discussed.

## **1\. The tools I'd seriously consider**

| Tool                       | What we'd outsource                                    | Integration               |
| -------------------------- | ------------------------------------------------------ | ------------------------- |
| **Lighthouse**             | Mobile performance, accessibility, SEO, best practices | Node CLI / JSON           |
| **Unlighthouse**           | Site-wide Lighthouse audits, crawling, sampling        | Node CLI / library        |
| **Playwright**             | Mobile emulation, screenshots, browser errors          | Node / browser automation |
| **axe-core**               | Accessibility diagnostics                              | JS / Playwright           |
| **Spider**                 | Fast site crawling and link discovery                  | Rust crate                |
| **PageSpeed Insights API** | Remote mobile performance audits                       | HTTP / JSON               |

### **Lighthouse**

Google's open-source auditing engine.

It already handles substantial portions of:

- Mobile performance
- Rendering performance
- Accessibility
- SEO
- Browser best practices
- Performance recommendations

It supports programmatic execution and structured reports. [\[github.com\]](https://github.com/GoogleChrome/lighthouse/blob/main/readme.md), [\[github.com\]](https://github.com/GoogleChrome/lighthouse/tree/master/docs)

**Verdict:** Absolutely use it. Don't reproduce its audits.

### **Unlighthouse**

This one is particularly interesting.

[Unlighthouse](https://unlighthouse.dev/) already provides:

- Sitemap discovery
- Internal link crawling
- Parallel Lighthouse audits
- Representative-page sampling
- Site-wide aggregation
- Interactive reporting

It even has a developing architecture with interchangeable crawler, auditor, and storage components. [\[unlighthouse.dev\]](https://unlighthouse.dev/guide/getting-started/installation), [\[unlighthouse.dev\]](https://unlighthouse.dev/v1/architecture)

That overlaps significantly with our proposed crawler.

**Verdict:** Investigate this before building a custom site-wide Lighthouse orchestrator.

We might want its engine without its UI.

### **Playwright**

[Playwright](https://playwright.dev/docs/emulation) can emulate mobile device characteristics including viewport, touch input, and user agent. [\[raw.github...ontent.com\]](https://raw.githubusercontent.com/microsoft/playwright/refs/heads/main/docs/src/emulation.md)

I'd use it for things Lighthouse doesn't adequately characterize:

- Actual mobile screenshots
- Horizontal overflow
- JavaScript exceptions
- Failed resource requests
- Responsive layout comparisons
- Interactive behavior

**Verdict:** Use selectively, not on every page by default.

### **axe-core**

[axe-core with Playwright](https://playwright.dev/docs/accessibility-testing) provides automated accessibility checks against rendered pages. [\[playwright.dev\]](https://playwright.dev/docs/accessibility-testing)

This is useful for detecting specific violations and identifying affected DOM elements.

**Verdict:** Use it as a separate diagnostic provider, potentially alongside Lighthouse.

### **Spider**

[https\://github.com/spider-rs/spider](https://github.com/spider-rs/spider) is a concurrent crawler with streaming page results, configurable crawl behavior, and optional JavaScript rendering. [\[github.com\]](https://github.com/spider-rs/spider/blob/main/README.md)

That makes it an appealing candidate for the native transport.

**Verdict:** Worth evaluating before writing our own crawler.

---

## **2\. The PWA has another interesting option**

**Google's PageSpeed Insights API.**

It supports remote mobile and desktop Lighthouse audits and returns structured JSON. [\[developers...google.com\]](https://developers.google.com/speed/docs/insights/rest/v5/pagespeedapi/runpagespeed)

This means our browser-only demo could potentially offer real mobile audits without running a local headless browser.

The distinction:

- Browser fetch: constrained by CORS.
- Remote API: analysis executes on Google's infrastructure.
- Native application: analysis executes locally.

The API can be used without an API key, although Google recommends one for frequent automated requests. [\[developers...google.com\]](https://developers.google.com/speed/docs/insights/v5/get-started)

A pure PWA would still need to account for the API's own cross-origin accessibility and usage limits. A small proxy could be an optional deployment component.

---

## **3\. I'd introduce diagnostic providers**

Rather than tightly coupling the product to any particular tool:

interface DiagnosticProvider {  
id: string;  
capabilities: string\[\];  
analyze(  
target: AuditTarget,  
context: AuditContext  
): Promise\<DiagnosticResult\[\]\>;  
}

Example providers:

| Provider                | Browser     | Native |
| ----------------------- | ----------- | ------ |
| Metadata inspector      | ✅          | ✅     |
| Sitemap validator       | ✅\*        | ✅     |
| Robots inspector        | ✅\*        | ✅     |
| Social preview renderer | ✅          | ✅     |
| PageSpeed API           | Conditional | ✅     |
| Lighthouse local        | ❌          | ✅     |
| Playwright              | ❌          | ✅     |
| axe-core                | ✅\*        | ✅     |
| Spider crawler          | ❌          | ✅     |

_Subject to accessible content and browser restrictions._

The important architectural decision is that providers return **evidence and findings**, not just scores.

---

## **4\. One optimization I'd definitely make**

Don't run Lighthouse against every page indiscriminately.

Suppose a site contains:

- 200 blog posts
- 30 documentation pages
- 10 interactive applications
- 5 landing pages

Running full mobile audits against all 245 pages could be wasteful.

Instead:

1. Crawl every page cheaply.
2. Extract metadata and basic structural information.
3. Group pages by likely template or structural similarity.
4. Run expensive rendered audits on representative pages.
5. Expand testing when a representative fails.

Unlighthouse already implements forms of sampling, so we should evaluate whether its behavior is sufficient before implementing our own. [\[http\://unl...e-sites.md\]](http://unlighthouse.dev/guide/recipes/large-sites.md)

## **5\. My preferred stack now**

| Component                    | Choice                  |
| ---------------------------- | ----------------------- |
| Core application             | Rust                    |
| Desktop packaging            | Tauri                   |
| Browser interface            | TypeScript              |
| Browser-compatible analysis  | Rust/WASM or TypeScript |
| Native crawling              | Spider                  |
| Site-wide mobile auditing    | Unlighthouse            |
| Detailed browser diagnostics | Playwright              |
| Accessibility                | axe-core                |
| Remote mobile audits         | PageSpeed Insights      |
| Persistence                  | SQLite                  |

### **One architectural caution**

Unlighthouse, Lighthouse, and Playwright introduce a Node/browser automation ecosystem alongside Rust.

That's not necessarily bad, but I wouldn't embed all of it directly into the Rust process.

I'd treat browser auditing as an **optional worker process** communicating through a simple JSON protocol.

That keeps the Rust crawler lightweight and makes the expensive browser components replaceable.

---

### **My strongest recommendation**

**Prototype with Unlighthouse before writing any crawler orchestration.**

It already combines sitemap discovery, crawling, Lighthouse, and site-wide reporting.

Then concentrate our original engineering on what those tools don't provide together:

- Social preview simulation
- Robots and AI-agent policy inspection
- Privacy diagnostics
- Cross-page consistency analysis
- Unified, actionable reporting
- A genuinely lightweight PWA experience

That's where the product becomes distinctive, rather than becoming another implementation of Lighthouse.
