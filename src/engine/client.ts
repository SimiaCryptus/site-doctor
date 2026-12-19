import type {
  PageEvidence,
  PageInspectionResult,
  RobotsEvaluation,
  RobotsReport,
  SiteAuditReport,
  SiteEvidence,
} from "../types";
import { SitedrWasmBridge } from "./wasmBridge";

export interface EngineCapabilities {
  mode: "local-rust" | "standalone-wasm";
  apiBase: string | null;
  unrestrictedCrawl: boolean;
  tlsInspection: boolean;
  browserWorker: boolean;
  sqlitePersistence: boolean;
}

export interface EngineClient {
  readonly capabilities: EngineCapabilities;
  inspectUrl(url: string, opts?: { browser?: boolean }): Promise<PageInspectionResult>;
  inspectHtml(
    url: string,
    html: string,
    robotsTxt?: string,
    llmsTxt?: string,
  ): Promise<PageInspectionResult>;
  analyzeSiteEvidence(site: SiteEvidence): Promise<SiteAuditReport>;
  crawlSite(
    seedUrl: string,
    opts: { maxPages?: number; browser?: boolean; onProgress?: (msg: string) => void },
  ): Promise<SiteAuditReport>;
  evaluateRobots(
    robotsTxt: string,
    userAgent: string,
    url: string,
  ): Promise<{ report: RobotsReport; evaluation: RobotsEvaluation }>;
}

/**
 * Probes for an embedded or localhost `sitedr` Rust agent; gracefully falls back to
 * client-side `sitedr.wasm` for 100% offline standalone PWA operation.
 */
export async function createEngineClient(): Promise<EngineClient> {
  const isServerBuild = import.meta.env.VITE_SITEDR_MODE === "server";
  const isLocalHost =
    typeof window !== "undefined" &&
    /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(window.location.hostname);
  const forcedLocal =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("backend") === "local";
  const candidateBases = isServerBuild
    ? [""]
    : isLocalHost || forcedLocal
      ? ["", "http://127.0.0.1:7880"]
      : [];

  for (const base of candidateBases) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 900);
      const resp = await fetch(`${base}/api/v1/health`, { signal: controller.signal });
      clearTimeout(timer);
      if (resp.ok) {
        const health = (await resp.json()) as {
          status: string;
          browser_worker_available?: boolean;
        };
        if (health.status === "ok") {
          const wasm = await SitedrWasmBridge.load("./sitedr.wasm").catch(() => null);
          return new LocalRustClient(base, Boolean(health.browser_worker_available), wasm);
        }
      }
    } catch {
      // Not running local agent at this base; continue probing
    }
  }

  const wasm = await SitedrWasmBridge.load("./sitedr.wasm");
  return new WasmStandaloneClient(wasm);
}

class LocalRustClient implements EngineClient {
  readonly capabilities: EngineCapabilities;
  private apiBase: string;
  private wasm: SitedrWasmBridge | null;

  constructor(apiBase: string, browserWorker: boolean, wasm: SitedrWasmBridge | null) {
    this.apiBase = apiBase;
    this.wasm = wasm;
    this.capabilities = {
      mode: "local-rust",
      apiBase,
      unrestrictedCrawl: true,
      tlsInspection: true,
      browserWorker,
      sqlitePersistence: true,
    };
  }

  async inspectUrl(url: string, opts?: { browser?: boolean }): Promise<PageInspectionResult> {
    const resp = await fetch(`${this.apiBase}/api/v1/inspect`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url,
        enable_browser_worker: Boolean(opts?.browser),
        run_lighthouse: false,
      }),
    });
    if (!resp.ok) throw new Error(await resp.text());
    return (await resp.json()) as PageInspectionResult;
  }

  async inspectHtml(
    url: string,
    html: string,
    robotsTxt?: string,
    llmsTxt?: string,
  ): Promise<PageInspectionResult> {
    if (!this.wasm) {
      throw new Error("Offline WASM bridge unavailable for raw HTML inspection.");
    }
    return this.wasm.analyzePage(blankPageEvidence(url, html), robotsTxt, llmsTxt);
  }

  async analyzeSiteEvidence(site: SiteEvidence): Promise<SiteAuditReport> {
    if (!this.wasm) {
      throw new Error("Offline WASM bridge unavailable for snapshot analysis.");
    }
    return this.wasm.analyzeSite(site);
  }

  async crawlSite(
    seedUrl: string,
    opts: { maxPages?: number; browser?: boolean; onProgress?: (msg: string) => void },
  ): Promise<SiteAuditReport> {
    const startResp = await fetch(`${this.apiBase}/api/v1/audits`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        seed_url: seedUrl,
        max_pages: opts.maxPages ?? 40,
        enable_browser_worker: Boolean(opts.browser),
      }),
    });
    if (!startResp.ok) throw new Error(await startResp.text());
    const { run_id } = (await startResp.json()) as { run_id: string };

    await new Promise<void>((resolve, reject) => {
      const es = new EventSource(`${this.apiBase}/api/v1/audits/${run_id}/stream`);
      es.onmessage = (ev) => {
        try {
          const data = JSON.parse(ev.data) as {
            type: string;
            url?: string;
            fetched?: number;
            max_pages?: number;
            message?: string;
          };
          if (data.type === "page_fetched") {
            opts.onProgress?.(`Fetched ${data.fetched}/${data.max_pages}: ${data.url}`);
          } else if (data.type === "browser_audited") {
            opts.onProgress?.(`Browser audited: ${data.url}`);
          } else if (data.type === "completed" || data.type === "cancelled") {
            es.close();
            resolve();
          } else if (data.type === "error") {
            opts.onProgress?.(`Error: ${data.message}`);
          }
        } catch {
          // ignore keepalive
        }
      };
      es.onerror = () => {
        es.close();
        resolve();
      };
    });

    const reportResp = await fetch(`${this.apiBase}/api/v1/audits/${run_id}`);
    if (!reportResp.ok) throw new Error("Failed to retrieve completed audit report.");
    return (await reportResp.json()) as SiteAuditReport;
  }

  async evaluateRobots(
    robotsTxt: string,
    userAgent: string,
    url: string,
  ): Promise<{ report: RobotsReport; evaluation: RobotsEvaluation }> {
    const resp = await fetch(`${this.apiBase}/api/v1/robots/test`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ robots_txt: robotsTxt, user_agent: userAgent, url }),
    });
    if (!resp.ok) throw new Error(await resp.text());
    return (await resp.json()) as { report: RobotsReport; evaluation: RobotsEvaluation };
  }
}

class WasmStandaloneClient implements EngineClient {
  readonly capabilities: EngineCapabilities = {
    mode: "standalone-wasm",
    apiBase: null,
    unrestrictedCrawl: false,
    tlsInspection: false,
    browserWorker: false,
    sqlitePersistence: false,
  };

  constructor(private wasm: SitedrWasmBridge) {}

  async inspectUrl(url: string): Promise<PageInspectionResult> {
    const resp = await fetch(url);
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status} fetching ${url}`);
    }
    const finalUrl = resp.url || url;
    const html = await resp.text();
    let robotsTxt: string | undefined;
    let llmsTxt: string | undefined;
    try {
      const origin = new URL(finalUrl).origin;
      const [robResp, llmsResp] = await Promise.all([
        fetch(`${origin}/robots.txt`).catch(() => null),
        fetch(`${origin}/llms.txt`).catch(() => null),
      ]);
      if (robResp?.ok) robotsTxt = await robResp.text();
      if (llmsResp?.ok) llmsTxt = await llmsResp.text();
    } catch {
      // Cross-origin robots.txt / llms.txt unavailable in browser mode
    }
    return this.wasm.analyzePage(
      blankPageEvidence(finalUrl, html, resp.status),
      robotsTxt ?? "",
      llmsTxt,
    );
  }

  async inspectHtml(
    url: string,
    html: string,
    robotsTxt?: string,
    llmsTxt?: string,
  ): Promise<PageInspectionResult> {
    return this.wasm.analyzePage(blankPageEvidence(url, html), robotsTxt, llmsTxt);
  }

  async analyzeSiteEvidence(site: SiteEvidence): Promise<SiteAuditReport> {
    return this.wasm.analyzeSite(site);
  }

  async crawlSite(): Promise<SiteAuditReport> {
    throw new Error(
      "Full-site unrestricted crawling requires the local `sitedr` Rust agent (`sitedr serve`). In standalone browser mode, load a sample site, paste HTML, or import a .sitedr.json snapshot.",
    );
  }

  async evaluateRobots(
    robotsTxt: string,
    userAgent: string,
    url: string,
  ): Promise<{ report: RobotsReport; evaluation: RobotsEvaluation }> {
    return this.wasm.evaluateRobots(robotsTxt, userAgent, url);
  }
}

function blankPageEvidence(url: string, html: string, status = 200): PageEvidence {
  return {
    url,
    final_url: url,
    status,
    headers: {},
    redirect_chain: [],
    html,
    fetch_duration_ms: 0,
    depth: 0,
    image_probes: {},
    tls: null,
    rendered: null,
  };
}
