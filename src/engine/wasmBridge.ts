import type {
  LlmsTxtReport,
  PageEvidence,
  PageInspectionResult,
  RobotsEvaluation,
  RobotsReport,
  SiteAuditReport,
  SiteEvidence,
} from "../types";

interface WasmExports {
  memory: WebAssembly.Memory;
  sitedr_alloc(len: number): number;
  sitedr_dealloc(ptr: number, len: number): void;
  sitedr_last_len(): number;
  sitedr_analyze_page(ptr: number, len: number): number;
  sitedr_analyze_site(ptr: number, len: number): number;
  sitedr_evaluate_robots(ptr: number, len: number): number;
  sitedr_parse_sitemap(ptr: number, len: number): number;
  sitedr_parse_llms_txt(ptr: number, len: number): number;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export class SitedrWasmBridge {
  private exports: WasmExports;

  private constructor(exports: WasmExports) {
    this.exports = exports;
  }

  static async load(wasmUrl = "./sitedr.wasm"): Promise<SitedrWasmBridge> {
    const resp = await fetch(wasmUrl);
    if (!resp.ok) {
      throw new Error(`Failed to fetch WASM (${resp.status}) from ${wasmUrl}`);
    }
    const bytes = await resp.arrayBuffer();
    const { instance } = await WebAssembly.instantiate(bytes, {});
    return new SitedrWasmBridge(instance.exports as unknown as WasmExports);
  }

  static async loadFromBytes(bytes: BufferSource): Promise<SitedrWasmBridge> {
    const { instance } = await WebAssembly.instantiate(bytes, {});
    return new SitedrWasmBridge(instance.exports as unknown as WasmExports);
  }

  private callJson<T>(fn: (ptr: number, len: number) => number, input: string): T {
    const inBytes = encoder.encode(input);
    const inPtr = this.exports.sitedr_alloc(inBytes.length);
    new Uint8Array(this.exports.memory.buffer, inPtr, inBytes.length).set(inBytes);

    const outPtr = fn(inPtr, inBytes.length);
    const outLen = this.exports.sitedr_last_len();
    this.exports.sitedr_dealloc(inPtr, inBytes.length);

    const outBytes = new Uint8Array(this.exports.memory.buffer, outPtr, outLen).slice();
    this.exports.sitedr_dealloc(outPtr, outLen);

    const parsed = JSON.parse(decoder.decode(outBytes)) as T & { error?: string };
    if (parsed && typeof parsed === "object" && "error" in parsed && parsed.error) {
      throw new Error(parsed.error);
    }
    return parsed;
  }

  analyzePage(
    page: PageEvidence,
    robotsTxt?: string,
    llmsTxt?: string,
  ): PageInspectionResult {
    return this.callJson(
      (p, l) => this.exports.sitedr_analyze_page(p, l),
      JSON.stringify({
        page,
        robots_txt: robotsTxt ?? null,
        llms_txt: llmsTxt ?? null,
      }),
    );
  }

  analyzeSite(site: SiteEvidence, runId?: string): SiteAuditReport {
    return this.callJson(
      (p, l) => this.exports.sitedr_analyze_site(p, l),
      JSON.stringify({
        site,
        run_id: runId ?? `wasm-${Date.now()}`,
        generated_at: new Date().toISOString(),
      }),
    );
  }

  evaluateRobots(
    robotsTxt: string,
    userAgent: string,
    url: string,
  ): { report: RobotsReport; evaluation: RobotsEvaluation } {
    return this.callJson(
      (p, l) => this.exports.sitedr_evaluate_robots(p, l),
      JSON.stringify({ robots_txt: robotsTxt, user_agent: userAgent, url }),
    );
  }

  parseLlmsTxt(raw: string, fullRaw?: string, url?: string): LlmsTxtReport {
    return this.callJson(
      (p, l) => this.exports.sitedr_parse_llms_txt(p, l),
      JSON.stringify({ raw, full_raw: fullRaw ?? null, url: url ?? null }),
    );
  }
}
