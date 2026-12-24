import React, { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Code2,
  Globe,
  Layers,
  Map as MapIcon,
  Terminal,
} from "lucide-react";

interface DemoSummary {
  generatedAt?: string;
  totalSites: number;
  totalPages: number;
  snapshotsCaptured: number;
  totalAssets: number;
  pagesWithConsoleErrors: number;
  pagesWithConsoleWarnings: number;
  httpErrorPages: number;
  webringCount: number;
  linkedCount: number;
  githubPagesCount: number;
}

const FALLBACK_SUMMARY: DemoSummary = {
  totalSites: 23,
  totalPages: 816,
  snapshotsCaptured: 815,
  totalAssets: 21984,
  pagesWithConsoleErrors: 86,
  pagesWithConsoleWarnings: 22,
  httpErrorPages: 28,
  webringCount: 4,
  linkedCount: 17,
  githubPagesCount: 2,
};

interface HomeLandingProps {
  onSelectSample: (which: "clinic" | "healthy") => void;
  onOpenPasteHtml: () => void;
  onOpenStudio: () => void;
  isLocalServer: boolean;
}

export const HomeLanding: React.FC<HomeLandingProps> = ({
  onSelectSample,
  onOpenPasteHtml,
  onOpenStudio,
  isLocalServer,
}) => {
  const [summary, setSummary] = useState<DemoSummary>(FALLBACK_SUMMARY);

  useEffect(() => {
    let alive = true;
    fetch("./demo-summary.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (alive && data && typeof data.totalPages === "number") {
          setSummary(data);
        }
      })
      .catch(() => {
        // use fallback summary
      });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <main className="mx-auto max-w-6xl min-w-0 space-y-8 px-4 py-8" aria-label="Site Doctor Home">
      {/* Hero */}
      <section
        className="sd-card relative min-w-0 overflow-hidden p-6 sm:p-8"
        style={{
          background:
            "radial-gradient(circle at top right, color-mix(in srgb, var(--accent) 16%, transparent), transparent 55%), var(--surface)",
        }}
      >
        <div className="flex min-w-0 flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 max-w-2xl space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="sd-pill inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-semibold">
                <Globe className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
                Rust CLI + Playwright + Offline WASM Studio
              </span>
              {isLocalServer && (
                <span
                  className="sd-pill inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-semibold"
                  style={{ color: "var(--ok)" }}
                >
                  Local Rust Agent Connected
                </span>
              )}
            </div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              Choose a Site Doctor Demo Report
            </h1>
            <p className="text-sm leading-relaxed" style={{ color: "var(--text-muted)" }}>
              Site Doctor inspects how search engines, social platforms, AI crawlers, privacy
              auditors, and real browsers see your websites. Explore a published full-site crawl
              map below, or launch the interactive WASM studio with a sample audit or your own HTML.
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <a
              href="./demos/cognotik-crawl/index.html"
              className="sd-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold"
            >
              <MapIcon className="h-4 w-4" />
              Open Cognotik Crawl Map
              <ArrowRight className="h-4 w-4" />
            </a>
            <button
              type="button"
              onClick={onOpenStudio}
              className="sd-btn inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium"
            >
              <Activity className="h-4 w-4" />
              Open Interactive Studio
            </button>
          </div>
        </div>

        {/* First-class CLI quickstart */}
        <div
          className="mt-6 flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3 font-mono text-xs"
          style={{
            background: "var(--surface-2, rgba(0,0,0,0.22))",
            borderColor: "var(--border)",
          }}
        >
          <span
            className="inline-flex items-center gap-1.5 font-sans font-semibold"
            style={{ color: "var(--accent)" }}
          >
            <Terminal className="h-3.5 w-3.5" />
            Run locally via CLI:
          </span>
          <code className="break-all" style={{ color: "var(--text)" }}>
            sitedr map https://example.com --allow-domain example.com --out site-map.html
          </code>
        </div>
      </section>

      {/* Featured Published Crawl Map Demo */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
            Published Multi-Site Crawl Map Demo
          </h2>
          {summary.generatedAt && (
            <span className="text-xs" style={{ color: "var(--text-muted)" }}>
              Snapshot: {new Date(summary.generatedAt).toLocaleDateString()}
            </span>
          )}
        </div>

        <a
          href="./demos/cognotik-crawl/index.html"
          className="sd-card group block p-6 transition hover:border-sky-400/70"
          style={{ textDecoration: "none", color: "inherit" }}
        >
          <div className="flex min-w-0 flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="sd-pill inline-flex items-center gap-1 px-2.5 py-0.5 text-xs font-semibold"
                  style={{ color: "var(--accent)" }}
                >
                  <MapIcon className="h-3.5 w-3.5" />
                  sitedr map Output
                </span>
                <span className="sd-pill px-2.5 py-0.5 text-xs font-medium">
                  {summary.webringCount} Webring Hubs • {summary.linkedCount} *.cognotik.com •{" "}
                  {summary.githubPagesCount} GitHub Pages
                </span>
              </div>

              <h3 className="text-xl font-bold tracking-tight group-hover:text-sky-400">
                Cognotik Webring Full-Site Crawl Map
              </h3>
              <p className="max-w-3xl text-sm leading-relaxed" style={{ color: "var(--text-muted)" }}>
                A complete page-level map generated by{" "}
                <code className="font-mono text-xs">sitedr map</code> across{" "}
                <strong>games</strong>, <strong>math</strong>, <strong>tools</strong>,{" "}
                <strong>essays</strong>, every linked{" "}
                <code className="font-mono text-xs">*.cognotik.com</code> subdomain, and all
                GitHub Pages modules. Includes Playwright viewport snapshots, captured console
                logs, Social Preview cards across 5 platforms, Network &amp; Assets waterfalls, and
                Site Doctor diagnostics.
              </p>

              <div className="flex flex-wrap gap-2 pt-1 text-xs">
                <span className="sd-pill px-2.5 py-1 font-mono">
                  {summary.totalSites} sites
                </span>
                <span className="sd-pill px-2.5 py-1 font-mono">
                  {summary.totalPages} pages
                </span>
                <span className="sd-pill px-2.5 py-1 font-mono">
                  {summary.snapshotsCaptured} snapshots
                </span>
                <span className="sd-pill px-2.5 py-1 font-mono">
                  {summary.totalAssets.toLocaleString()} network assets
                </span>
                <span className="sd-pill px-2.5 py-1 font-mono" style={{ color: "var(--crit)" }}>
                  {summary.pagesWithConsoleErrors} pages w/ console errors
                </span>
                <span className="sd-pill px-2.5 py-1 font-mono" style={{ color: "var(--warn)" }}>
                  {summary.pagesWithConsoleWarnings} pages w/ warnings
                </span>
              </div>
            </div>

            <div className="flex shrink-0 items-center self-start lg:self-center">
              <span className="sd-btn-primary inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold">
                Explore Crawl Map
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </span>
            </div>
          </div>
        </a>
      </section>

      {/* Interactive WASM Studio Demo Picker */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
          Interactive WASM Studio Demos
        </h2>

        <div className="grid min-w-0 gap-4 md:grid-cols-3">
          {/* Clinic Demo */}
          <button
            type="button"
            onClick={() => onSelectSample("clinic")}
            className="sd-card group flex min-w-0 flex-col justify-between p-5 text-left transition hover:border-amber-400/70"
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span
                  className="sd-pill inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-semibold"
                  style={{ color: "var(--warn)" }}
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Issues Demo
                </span>
                <Layers className="h-4 w-4 opacity-50" />
              </div>
              <h3 className="text-base font-bold group-hover:text-amber-400">
                Clinic Demo Site (Broken SEO &amp; AI)
              </h3>
              <p className="text-xs leading-relaxed" style={{ color: "var(--text-muted)" }}>
                Explore how Site Doctor diagnoses missing Open Graph images, broken canonicals,
                overly broad robots.txt disallows, sensitive path leaks, and 5-persona observer
                warnings.
              </p>
            </div>
            <div
              className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold"
              style={{ color: "var(--accent)" }}
            >
              Launch Clinic Demo <ArrowRight className="h-3.5 w-3.5" />
            </div>
          </button>

          {/* Healthy Reference Demo */}
          <button
            type="button"
            onClick={() => onSelectSample("healthy")}
            className="sd-card group flex min-w-0 flex-col justify-between p-5 text-left transition hover:border-emerald-400/70"
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span
                  className="sd-pill inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-semibold"
                  style={{ color: "var(--ok)" }}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Reference Baseline
                </span>
                <Layers className="h-4 w-4 opacity-50" />
              </div>
              <h3 className="text-base font-bold group-hover:text-emerald-400">
                Healthy Reference Site
              </h3>
              <p className="text-xs leading-relaxed" style={{ color: "var(--text-muted)" }}>
                Compare against a clean best-practice baseline with verified social preview cards,
                structured JSON-LD, valid RFC 9309 robots.txt, and a curated{" "}
                <code className="font-mono">/llms.txt</code> manifest.
              </p>
            </div>
            <div
              className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold"
              style={{ color: "var(--accent)" }}
            >
              Launch Healthy Baseline <ArrowRight className="h-3.5 w-3.5" />
            </div>
          </button>

          {/* Paste HTML Sandbox */}
          <button
            type="button"
            onClick={onOpenPasteHtml}
            className="sd-card group flex min-w-0 flex-col justify-between p-5 text-left transition hover:border-sky-400/70"
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span
                  className="sd-pill inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-semibold"
                  style={{ color: "var(--accent)" }}
                >
                  <Code2 className="h-3.5 w-3.5" />
                  Interactive Sandbox
                </span>
                <Layers className="h-4 w-4 opacity-50" />
              </div>
              <h3 className="text-base font-bold group-hover:text-sky-400">
                Paste HTML / Live Inspector
              </h3>
              <p className="text-xs leading-relaxed" style={{ color: "var(--text-muted)" }}>
                Paste any page&apos;s HTML directly into the offline Rust/WASM engine to preview
                social cards and diagnostics instantly—zero server required.
              </p>
            </div>
            <div
              className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold"
              style={{ color: "var(--accent)" }}
            >
              Open Sandbox <ArrowRight className="h-3.5 w-3.5" />
            </div>
          </button>
        </div>
      </section>
    </main>
  );
};
