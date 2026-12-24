import React, { useEffect, useRef, useState } from "react";
import {
  Activity,
  Bot,
  Code2,
  Download,
  Play,
  Share2,
  Upload,
} from "lucide-react";
import { createEngineClient, type EngineClient } from "./engine/client";
import type { PageInspectionResult, SiteAuditReport } from "./types";
import { CLINIC_DEMO_SITE, HEALTHY_REFERENCE_SITE } from "./samples/demoSites";
import { TopBar } from "./components/TopBar";
import { AboutModal } from "./components/AboutModal";
import { SocialPreviewStudio } from "./components/SocialPreviewStudio";
import { ObserverSimulator } from "./components/ObserverSimulator";
import { RobotsAiPanel } from "./components/RobotsAiPanel";
import { FindingsAndDiscovery } from "./components/FindingsAndDiscovery";
import { HomeLanding } from "./components/HomeLanding";

type TabId = "previews" | "findings" | "robots_ai" | "paste_html";
type ViewMode = "home" | "studio";

const STUDIO_TAB_ORDER: readonly TabId[] = [
  "previews",
  "findings",
  "robots_ai",
  "paste_html",
];

export const App: React.FC = () => {
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("url") || params.get("sample") || params.get("view")) {
      return "studio";
    }
    return "home";
  });
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    const saved = localStorage.getItem("sitedr:theme");
    return saved === "light" ? "light" : "dark";
  });
  const [engine, setEngine] = useState<EngineClient | null>(null);
  const [report, setReport] = useState<SiteAuditReport | null>(null);
  const [activePageUrl, setActivePageUrl] = useState<string>("");
  const [activeTab, setActiveTab] = useState<TabId>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get("view") === "paste_html" ? "paste_html" : "previews";
  });
  const [urlInput, setUrlInput] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get("url") || "https://clinic-demo.example.com/";
  });
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);

  // Paste HTML sandbox state
  const [customUrl, setCustomUrl] = useState("https://my-site.example.com/");
  const [customHtml, setCustomHtml] = useState(CLINIC_DEMO_SITE.pages[0].html);
  const tabRefs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({});

  const handleStudioTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    currentIndex: number,
  ) => {
    let nextIndex: number | null = null;
    if (e.key === "ArrowRight") {
      nextIndex = (currentIndex + 1) % STUDIO_TAB_ORDER.length;
    } else if (e.key === "ArrowLeft") {
      nextIndex = (currentIndex - 1 + STUDIO_TAB_ORDER.length) % STUDIO_TAB_ORDER.length;
    } else if (e.key === "Home") {
      nextIndex = 0;
    } else if (e.key === "End") {
      nextIndex = STUDIO_TAB_ORDER.length - 1;
    }
    if (nextIndex === null) return;
    e.preventDefault();
    const nextTab = STUDIO_TAB_ORDER[nextIndex];
    setActiveTab(nextTab);
    tabRefs.current[nextTab]?.focus();
  };

  // PWA install prompt
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("sitedr:theme", theme);
  }, [theme]);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  const syncUrlParam = (params: { url?: string; mode?: "inspect" | "crawl"; sample?: string; view?: string }) => {
    const next = new URL(window.location.href);
    next.searchParams.delete("url");
    next.searchParams.delete("mode");
    next.searchParams.delete("sample");
    next.searchParams.delete("view");
    if (params.url) {
      next.searchParams.set("url", params.url);
      if (params.mode === "crawl") next.searchParams.set("mode", "crawl");
    } else if (params.sample) {
      next.searchParams.set("sample", params.sample);
    } else if (params.view) {
      next.searchParams.set("view", params.view);
    }
    window.history.replaceState(null, "", next.toString());
  };

  const buildSinglePageReport = (page: PageInspectionResult): SiteAuditReport => {
    const robots = page.robots ?? {
      present: false,
      status: null,
      raw: "",
      groups: [],
      sitemaps: [],
      byte_size: 0,
      warnings: [],
    };
    const ai_agents = page.ai_agents ?? {
      crawler_matrix: [],
      llms_txt: {
        present: false,
        url: null,
        title: null,
        summary: null,
        sections: [],
        links: [],
        estimated_tokens: 0,
        llms_full_present: false,
        llms_full_tokens: null,
        warnings: [],
      },
      ai_meta_signals: [],
      sensitive_robots_paths: [],
    };
    const finding_groups = page.diagnostics.map((d, idx) => ({
      group_id: `single-${idx}-${d.rule_id}`,
      rule_id: d.rule_id,
      domain: d.domain,
      severity: d.severity,
      scope: d.scope,
      maturity: d.maturity,
      title: d.title,
      summary: d.message,
      remediation: d.remediation,
      affected_count: 1,
      total_in_scope: 1,
      template_label: page.extracted.template_label,
      representative_url: page.final_url,
      affected_urls: [page.final_url],
      sample_evidence: d.evidence,
    }));
    const countDomain = (dom: string) =>
      finding_groups.filter(
        (g) => g.domain === dom && (g.severity === "error" || g.severity === "warning"),
      ).length;

    return {
      schema_version: page.schema_version,
      run_id: `inspect-${Date.now()}`,
      seed_url: page.final_url,
      generated_at: new Date().toISOString(),
      summary: {
        discovery_issues: countDomain("discovery"),
        compatibility_issues: countDomain("compatibility"),
        social_issues: countDomain("social"),
        search_issues: countDomain("search"),
        robots_ai_issues: countDomain("robots_ai"),
        privacy_security_issues: countDomain("privacy_security"),
        http_tls_issues: countDomain("http_tls"),
        total_errors: finding_groups.filter((g) => g.severity === "error").length,
        total_warnings: finding_groups.filter((g) => g.severity === "warning").length,
        pages_analyzed: 1,
        rendered_pages: page.rendered ? 1 : 0,
      },
      robots,
      ai_agents,
      sitemap_diff: {
        sitemap_url_count: 0,
        crawled_url_count: 1,
        in_both_count: 0,
        orphans_in_sitemap_only: [],
        linked_missing_from_sitemap: [],
        dirty_sitemap_urls: [],
        broken_internal_links: [],
      },
      template_clusters: [
        {
          template_id: page.extracted.template_id,
          label: page.extracted.template_label,
          page_count: 1,
          representative_urls: [page.final_url],
          sample_urls: [page.final_url],
        },
      ],
      finding_groups,
      pages: [page],
    };
  };

  useEffect(() => {
    let alive = true;
    createEngineClient()
      .then(async (client) => {
        if (!alive) return;
        setEngine(client);

        const params = new URLSearchParams(window.location.search);
        const queryUrl = params.get("url")?.trim();
        const queryMode = params.get("mode");
        const querySample = params.get("sample");

        if (queryUrl) {
          setUrlInput(queryUrl);
          setBusyMsg(
            queryMode === "crawl" && client.capabilities.unrestrictedCrawl
              ? `Crawling ${queryUrl}...`
              : `Inspecting ${queryUrl}...`,
          );
          try {
            if (queryMode === "crawl" && client.capabilities.unrestrictedCrawl) {
              const res = await client.crawlSite(queryUrl, {
                maxPages: 40,
                browser: client.capabilities.browserWorker,
                onProgress: (m) => alive && setBusyMsg(m),
              });
              if (!alive) return;
              setReport(res);
              setActivePageUrl(res.pages[0]?.final_url ?? "");
            } else {
              const page = await client.inspectUrl(queryUrl, {
                browser: client.capabilities.browserWorker,
              });
              if (!alive) return;
              const rep = buildSinglePageReport(page);
              setReport(rep);
              setActivePageUrl(page.final_url);
            }
          } catch (err) {
            if (alive) setErrorMsg(err instanceof Error ? err.message : String(err));
          } finally {
            if (alive) setBusyMsg(null);
          }
          return;
        }

        const sample = querySample === "healthy" ? HEALTHY_REFERENCE_SITE : CLINIC_DEMO_SITE;
        const initial = await client.analyzeSiteEvidence(sample);
        if (!alive) return;
        setReport(initial);
        setUrlInput(initial.seed_url);
        setActivePageUrl(initial.pages[0]?.final_url ?? "");
      })
      .catch((err) => {
        if (alive) setErrorMsg(`Engine initialization failed: ${String(err)}`);
      });
    return () => {
      alive = false;
    };
  }, []);

  const activePage: PageInspectionResult | null =
    report?.pages.find((p) => p.final_url === activePageUrl) ?? report?.pages[0] ?? null;

  const loadSample = async (which: "clinic" | "healthy") => {
    if (!engine) return;
    setErrorMsg(null);
    setBusyMsg("Analyzing sample site snapshot via Rust/WASM engine...");
    try {
      const sample = which === "clinic" ? CLINIC_DEMO_SITE : HEALTHY_REFERENCE_SITE;
      const res = await engine.analyzeSiteEvidence(sample);
      setReport(res);
      setUrlInput(res.seed_url);
      setActivePageUrl(res.pages[0]?.final_url ?? "");
      syncUrlParam({ sample: which });
    } catch (e) {
      setErrorMsg(String(e));
    } finally {
      setBusyMsg(null);
    }
  };

  const handleInspectUrl = async (fullCrawl: boolean) => {
    if (!engine || !urlInput.trim()) return;
    const targetUrl = urlInput.trim();
    setErrorMsg(null);
    syncUrlParam({ url: targetUrl, mode: fullCrawl ? "crawl" : "inspect" });
    setBusyMsg(fullCrawl ? `Crawling ${targetUrl}...` : `Inspecting ${targetUrl}...`);
    try {
      if (fullCrawl) {
        const res = await engine.crawlSite(targetUrl, {
          maxPages: 40,
          browser: engine.capabilities.browserWorker,
          onProgress: (m) => setBusyMsg(m),
        });
        setReport(res);
        setActivePageUrl(res.pages[0]?.final_url ?? "");
      } else {
        const page = await engine.inspectUrl(targetUrl, {
          browser: engine.capabilities.browserWorker,
        });
        const singleSiteReport = buildSinglePageReport(page);
        setReport(singleSiteReport);
        setActivePageUrl(page.final_url);
      }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyMsg(null);
    }
  };

  const handleAnalyzeCustomHtml = async () => {
    if (!engine) return;
    setErrorMsg(null);
    try {
      const res = await engine.analyzeSiteEvidence({
        seed_url: customUrl.trim() || "https://custom.example.com/",
        robots_txt: report?.robots.raw ?? null,
        robots_status: 200,
        llms_txt: null,
        llms_full_txt: null,
        sitemap_urls: [],
        sitemap_warnings: [],
        pages: [
          {
            url: customUrl.trim() || "https://custom.example.com/",
            final_url: customUrl.trim() || "https://custom.example.com/",
            status: 200,
            headers: {},
            redirect_chain: [],
            html: customHtml,
            fetch_duration_ms: 0,
            depth: 0,
            image_probes: {},
            tls: null,
            rendered: null,
          },
        ],
        link_statuses: {},
      });
      setReport(res);
      setActivePageUrl(res.pages[0]?.final_url ?? "");
      setActiveTab("previews");
    } catch (e) {
      setErrorMsg(String(e));
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !engine) return;
    setErrorMsg(null);
    try {
      const text = await file.text();
      if (file.name.endsWith(".json")) {
        const parsed = JSON.parse(text) as SiteAuditReport;
        if (parsed.schema_version && parsed.pages) {
          setReport(parsed);
          setUrlInput(parsed.seed_url);
          setActivePageUrl(parsed.pages[0]?.final_url ?? "");
          return;
        }
      }
      setCustomUrl(`https://uploaded.local/${file.name}`);
      setCustomHtml(text);
      setActiveTab("paste_html");
    } catch (err) {
      setErrorMsg(`Import failed: ${String(err)}`);
    }
  };

  const handleExportJson = () => {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `site-doctor-${report.run_id}.sitedr.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const studioTabs: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
    { id: "previews", label: "Social Previews & Observers", icon: <Share2 className="h-4 w-4 shrink-0" /> },
    {
      id: "findings",
      label: `Site-Wide Findings & Discovery (${
        (report?.summary.total_errors ?? 0) + (report?.summary.total_warnings ?? 0)
      })`,
      icon: <Activity className="h-4 w-4 shrink-0" />,
    },
    { id: "robots_ai", label: "Robots & AI Agents", icon: <Bot className="h-4 w-4 shrink-0" /> },
    { id: "paste_html", label: "Paste HTML Sandbox", icon: <Code2 className="h-4 w-4 shrink-0" /> },
  ];

  return (
    <div className="sd-app-shell">
      <TopBar
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
        capabilities={engine?.capabilities ?? null}
        onOpenAbout={() => setAboutOpen(true)}
        canInstallPwa={Boolean(deferredPrompt)}
        isHome={viewMode === "home"}
        onGoHome={() => {
          setViewMode("home");
          syncUrlParam({});
        }}
        onInstallPwa={async () => {
          if (!deferredPrompt) return;
          deferredPrompt.prompt();
          await deferredPrompt.userChoice;
          setDeferredPrompt(null);
        }}
      />

      {viewMode === "home" ? (
        <HomeLanding
          isLocalServer={engine?.capabilities.mode === "local-rust"}
          onSelectSample={(which) => {
            setViewMode("studio");
            setActiveTab("previews");
            void loadSample(which);
          }}
          onOpenPasteHtml={() => {
            setViewMode("studio");
            setActiveTab("paste_html");
            syncUrlParam({ view: "paste_html" });
          }}
          onOpenStudio={() => {
            setViewMode("studio");
            syncUrlParam({ view: "studio" });
          }}
        />
      ) : (
      <main className="mx-auto max-w-7xl min-w-0 space-y-6 px-4 pt-5" aria-label="Workspace">
        {/* URL & Sample Control Bar */}
        <section className="sd-card min-w-0 p-4">
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://example.com/"
              className="sd-input min-w-0 flex-1 basis-[240px] px-3 py-2 text-sm"
            />
            <button
              type="button"
              onClick={() => handleInspectUrl(false)}
              disabled={!engine || Boolean(busyMsg)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" /> Inspect URL
            </button>
            {engine?.capabilities.unrestrictedCrawl && (
              <button
                type="button"
                onClick={() => handleInspectUrl(true)}
                disabled={Boolean(busyMsg)}
                className="sd-pill inline-flex cursor-pointer items-center gap-1.5 px-3.5 py-2 text-xs font-semibold hover:border-sky-400"
              >
                <Activity className="h-3.5 w-3.5 text-sky-400" /> Full Site Crawl
              </button>
            )}
            <label className="sd-pill inline-flex cursor-pointer items-center gap-1.5 px-3 py-2 text-xs font-medium hover:opacity-80">
              <Upload className="h-3.5 w-3.5" />
              <span>Import HTML / .sitedr.json</span>
              <input type="file" accept=".html,.htm,.json" onChange={handleImportFile} className="hidden" />
            </label>
            {report && (
              <button
                type="button"
                onClick={handleExportJson}
                className="sd-pill inline-flex cursor-pointer items-center gap-1.5 px-3 py-2 text-xs font-medium hover:opacity-80"
              >
                <Download className="h-3.5 w-3.5" /> Export
              </button>
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span style={{ color: "var(--text-muted)" }}>Built-in snapshots:</span>
              <button
                type="button"
                onClick={() => loadSample("clinic")}
                className="sd-pill cursor-pointer px-2.5 py-1 hover:border-sky-400"
              >
                Clinic Demo Site (with defects)
              </button>
              <button
                type="button"
                onClick={() => loadSample("healthy")}
                className="sd-pill cursor-pointer px-2.5 py-1 hover:border-sky-400"
              >
                Cognotik Reference (healthy)
              </button>
            </div>

            {report && report.pages.length > 1 && (
              <label className="flex min-w-0 max-w-full items-center gap-2">
                <span className="shrink-0" style={{ color: "var(--text-muted)" }}>Active Page:</span>
                <select
                  value={activePage?.final_url ?? ""}
                  onChange={(e) => setActivePageUrl(e.target.value)}
                  className="sd-input min-w-0 max-w-full px-2 py-1 text-xs"
                >
                  {report.pages.map((p) => (
                    <option key={p.final_url} value={p.final_url}>
                      {p.final_url} ({p.status})
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          {busyMsg && (
            <div className="mt-3 rounded-lg bg-sky-500/15 px-3 py-2 text-xs text-sky-300">
              {busyMsg}
            </div>
          )}
          {errorMsg && (
            <div className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {errorMsg}
            </div>
          )}
        </section>

        {/* Primary View Tabs */}
        <div
          role="tablist"
          aria-label="Studio views"
          className="sd-tablist flex min-w-0 flex-nowrap gap-2 pb-1"
        >
          {studioTabs.map((t, idx) => {
            const isSelected = activeTab === t.id;
            return (
              <button
                key={t.id}
                ref={(el) => {
                  tabRefs.current[t.id] = el;
                }}
                id={`studio-tab-${t.id}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-controls={`studio-panel-${t.id}`}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => setActiveTab(t.id)}
                onKeyDown={(e) => handleStudioTabKeyDown(e, idx)}
                className={`sd-pill inline-flex shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap px-3.5 py-2 text-xs font-semibold transition ${
                  isSelected
                    ? "border-sky-400 bg-sky-500/20 text-sky-300"
                    : "hover:opacity-80"
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Active View Bodies (kept mounted to preserve tab state) */}
        <div
          id="studio-panel-previews"
          role="tabpanel"
          aria-labelledby="studio-tab-previews"
          hidden={activeTab !== "previews"}
          tabIndex={0}
          className="min-w-0 space-y-6 outline-none"
        >
          {activePage && (
            <>
              <SocialPreviewStudio page={activePage} />
              <ObserverSimulator observers={activePage.observers} />
            </>
          )}
        </div>

        <div
          id="studio-panel-findings"
          role="tabpanel"
          aria-labelledby="studio-tab-findings"
          hidden={activeTab !== "findings"}
          tabIndex={0}
          className="min-w-0 outline-none"
        >
          {report && (
            <FindingsAndDiscovery
              report={report}
              onSelectPage={(url) => {
                setActivePageUrl(url);
                setActiveTab("previews");
              }}
            />
          )}
        </div>

        <div
          id="studio-panel-robots_ai"
          role="tabpanel"
          aria-labelledby="studio-tab-robots_ai"
          hidden={activeTab !== "robots_ai"}
          tabIndex={0}
          className="min-w-0 outline-none"
        >
          {report && engine && (
            <RobotsAiPanel
              key={`${report.run_id}:${report.seed_url}`}
              engine={engine}
              robots={report.robots}
              aiAgents={report.ai_agents}
            />
          )}
        </div>

        <div
          id="studio-panel-paste_html"
          role="tabpanel"
          aria-labelledby="studio-tab-paste_html"
          hidden={activeTab !== "paste_html"}
          tabIndex={0}
          className="min-w-0 outline-none"
        >
          <section className="sd-card min-w-0 space-y-3 p-5">
            <div>
              <h2 className="text-base font-semibold">Paste Raw HTML (100% Offline WASM Analysis)</h2>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                Paste any HTML document to inspect social previews, observer views, canonicals, JSON-LD, and privacy exposure directly in your browser.
              </p>
            </div>
            <input
              type="url"
              value={customUrl}
              onChange={(e) => setCustomUrl(e.target.value)}
              className="sd-input w-full px-3 py-2 text-xs"
              placeholder="Base URL for resolving relative og:image and links"
            />
            <textarea
              value={customHtml}
              onChange={(e) => setCustomHtml(e.target.value)}
              rows={14}
              className="sd-input w-full p-3 font-mono text-xs"
            />
            <button
              type="button"
              onClick={handleAnalyzeCustomHtml}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
            >
              <Play className="h-3.5 w-3.5" /> Analyze HTML &amp; Render Previews
            </button>
          </section>
        </div>
      </main>
      )}

      <AboutModal
        open={aboutOpen}
        onClose={() => setAboutOpen(false)}
        capabilities={engine?.capabilities ?? null}
        theme={theme}
      />
    </div>
  );
};
