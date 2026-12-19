import React, { useEffect, useState } from "react";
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

type TabId = "previews" | "findings" | "robots_ai" | "paste_html";

export const App: React.FC = () => {
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    const saved = localStorage.getItem("sitedr:theme");
    return saved === "light" ? "light" : "dark";
  });
  const [engine, setEngine] = useState<EngineClient | null>(null);
  const [report, setReport] = useState<SiteAuditReport | null>(null);
  const [activePageUrl, setActivePageUrl] = useState<string>("");
  const [activeTab, setActiveTab] = useState<TabId>("previews");
  const [urlInput, setUrlInput] = useState("https://clinic-demo.example.com/");
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);

  // Paste HTML sandbox state
  const [customUrl, setCustomUrl] = useState("https://my-site.example.com/");
  const [customHtml, setCustomHtml] = useState(CLINIC_DEMO_SITE.pages[0].html);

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

  useEffect(() => {
    let alive = true;
    createEngineClient()
      .then(async (client) => {
        if (!alive) return;
        setEngine(client);
        const initial = await client.analyzeSiteEvidence(CLINIC_DEMO_SITE);
        if (!alive) return;
        setReport(initial);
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
    } catch (e) {
      setErrorMsg(String(e));
    } finally {
      setBusyMsg(null);
    }
  };

  const handleInspectUrl = async (fullCrawl: boolean) => {
    if (!engine || !urlInput.trim()) return;
    setErrorMsg(null);
    setBusyMsg(fullCrawl ? `Crawling ${urlInput}...` : `Inspecting ${urlInput}...`);
    try {
      if (fullCrawl) {
        const res = await engine.crawlSite(urlInput.trim(), {
          maxPages: 40,
          browser: engine.capabilities.browserWorker,
          onProgress: (m) => setBusyMsg(m),
        });
        setReport(res);
        setActivePageUrl(res.pages[0]?.final_url ?? "");
      } else {
        const page = await engine.inspectUrl(urlInput.trim(), {
          browser: engine.capabilities.browserWorker,
        });
        // Wrap single page into a minimal report for unified navigation
        const singleSiteReport = await engine.analyzeSiteEvidence({
          seed_url: page.final_url,
          robots_txt: report?.robots.raw ?? null,
          robots_status: 200,
          llms_txt: null,
          llms_full_txt: null,
          sitemap_urls: [],
          sitemap_warnings: [],
          pages: [
            {
              url: page.url,
              final_url: page.final_url,
              status: page.status,
              headers: {},
              redirect_chain: page.redirect_chain,
              html: customHtml,
              fetch_duration_ms: 0,
              depth: 0,
              image_probes: {},
              tls: page.tls,
              rendered: page.rendered,
            },
          ],
          link_statuses: {},
        });
        singleSiteReport.pages = [page];
        setReport(singleSiteReport);
        setActivePageUrl(page.final_url);
      }
    } catch (e) {
      setErrorMsg(
        e instanceof Error
          ? e.message
          : String(e),
      );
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

  return (
    <div className="min-h-screen pb-14">
      <TopBar
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
        capabilities={engine?.capabilities ?? null}
        onOpenAbout={() => setAboutOpen(true)}
        canInstallPwa={Boolean(deferredPrompt)}
        onInstallPwa={async () => {
          if (!deferredPrompt) return;
          deferredPrompt.prompt();
          await deferredPrompt.userChoice;
          setDeferredPrompt(null);
        }}
      />

      <main className="mx-auto max-w-7xl space-y-6 px-4 pt-5">
        {/* URL & Sample Control Bar */}
        <section className="sd-card p-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://example.com/"
              className="sd-input min-w-[240px] flex-1 px-3 py-2 text-sm"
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
              <label className="flex items-center gap-2">
                <span style={{ color: "var(--text-muted)" }}>Active Page:</span>
                <select
                  value={activePage?.final_url ?? ""}
                  onChange={(e) => setActivePageUrl(e.target.value)}
                  className="sd-input px-2 py-1 text-xs"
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
        <nav className="flex flex-wrap gap-2">
          {[
            { id: "previews" as const, label: "Social Previews & Observers", icon: <Share2 className="h-4 w-4" /> },
            {
              id: "findings" as const,
              label: `Site-Wide Findings & Discovery (${
                (report?.summary.total_errors ?? 0) + (report?.summary.total_warnings ?? 0)
              })`,
              icon: <Activity className="h-4 w-4" />,
            },
            { id: "robots_ai" as const, label: "Robots & AI Agents", icon: <Bot className="h-4 w-4" /> },
            { id: "paste_html" as const, label: "Paste HTML Sandbox", icon: <Code2 className="h-4 w-4" /> },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`sd-pill inline-flex cursor-pointer items-center gap-2 px-3.5 py-2 text-xs font-semibold transition ${
                activeTab === t.id
                  ? "border-sky-400 bg-sky-500/20 text-sky-300"
                  : "hover:opacity-80"
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </nav>

        {/* Active View Body */}
        {activeTab === "previews" && activePage && (
          <div className="space-y-6">
            <SocialPreviewStudio page={activePage} />
            <ObserverSimulator observers={activePage.observers} />
          </div>
        )}

        {activeTab === "findings" && report && (
          <FindingsAndDiscovery
            report={report}
            onSelectPage={(url) => {
              setActivePageUrl(url);
              setActiveTab("previews");
            }}
          />
        )}

        {activeTab === "robots_ai" && report && engine && (
          <RobotsAiPanel engine={engine} robots={report.robots} aiAgents={report.ai_agents} />
        )}

        {activeTab === "paste_html" && (
          <section className="sd-card space-y-3 p-5">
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
        )}
      </main>

      <AboutModal
        open={aboutOpen}
        onClose={() => setAboutOpen(false)}
        capabilities={engine?.capabilities ?? null}
        theme={theme}
      />
    </div>
  );
};
