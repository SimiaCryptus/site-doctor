import * as readline from "node:readline";
import { chromium } from "playwright";

interface WorkerRequest {
  id: string;
  method: string;
  params: {
    url: string;
    run_lighthouse?: boolean;
    timeout_ms?: number;
  };
}

async function auditPage(url: string, timeoutMs = 25_000) {
  const browser = await chromium.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  try {
    const context = await browser.newContext({
      viewport: { width: 375, height: 667 },
      isMobile: true,
      hasTouch: true,
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1 SiteDoctor/0.1",
    });

    const page = await context.newPage();
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const failedRequests: string[] = [];
    const thirdPartyHosts = new Set<string>();
    const originHost = new URL(url).hostname;

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("requestfailed", (req) => {
      failedRequests.push(`${req.method()} ${req.url()} (${req.failure()?.errorText ?? "failed"})`);
    });
    page.on("request", (req) => {
      try {
        const h = new URL(req.url()).hostname;
        if (h && h !== originHost) thirdPartyHosts.add(h);
      } catch {
        // ignore data/blob URLs
      }
    });

    await page.goto(url, { waitUntil: "networkidle", timeout: timeoutMs }).catch(async () => {
      await page.goto(url, { waitUntil: "load", timeout: timeoutMs });
    });

    const layout = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      const sw = document.documentElement.scrollWidth;
      const overflowElements: Array<{
        selector: string;
        overflow_px: number;
        rect_right: number;
        viewport_width: number;
      }> = [];

      const makeSelector = (el: Element): string => {
        if (el.id) return `#${el.id}`;
        const cls = Array.from(el.classList).slice(0, 2).join(".");
        return cls ? `${el.tagName.toLowerCase()}.${cls}` : el.tagName.toLowerCase();
      };

      for (const el of Array.from(document.querySelectorAll("body *"))) {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.right > vw + 1) {
          overflowElements.push({
            selector: makeSelector(el),
            overflow_px: Math.round((rect.right - vw) * 10) / 10,
            rect_right: Math.round(rect.right * 10) / 10,
            viewport_width: vw,
          });
          if (overflowElements.length >= 15) break;
        }
      }

      const touchTargetIssues: Array<{
        selector: string;
        text: string;
        width: number;
        height: number;
      }> = [];
      for (const el of Array.from(
        document.querySelectorAll('a, button, input, select, textarea, [role="button"]'),
      )) {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0 && (rect.width < 24 || rect.height < 24)) {
          touchTargetIssues.push({
            selector: makeSelector(el),
            text: (el.textContent ?? "").trim().slice(0, 40),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
          });
          if (touchTargetIssues.length >= 20) break;
        }
      }

      let smallFontCount = 0;
      for (const el of Array.from(document.querySelectorAll("p, li, span, a"))) {
        const fs = parseFloat(window.getComputedStyle(el).fontSize || "16");
        if (fs > 0 && fs < 12) smallFontCount++;
      }

      const canonical =
        document.querySelector('link[rel="canonical"]')?.getAttribute("href") ?? null;

      return {
        client_width: vw,
        scroll_width: sw,
        overflow_elements: overflowElements,
        touch_target_issues: touchTargetIssues,
        small_font_count: smallFontCount,
        rendered_title: document.title || null,
        rendered_canonical: canonical,
        rendered_link_count: document.querySelectorAll("a[href]").length,
      };
    });

    const mobileBuf = await page.screenshot({ type: "png", fullPage: false });
    const cookies = await context.cookies();

    // Optional @axe-core/playwright pass if installed
    let axeViolations: Array<{
      id: string;
      impact: string;
      description: string;
      help_url: string;
      nodes: string[];
    }> = [];
    try {
      const axeMod = await import("@axe-core/playwright");
      const AxeBuilder = axeMod.default ?? axeMod.AxeBuilder;
      const axeRes = await new AxeBuilder({ page }).analyze();
      axeViolations = (axeRes.violations ?? []).map((v: any) => ({
        id: String(v.id),
        impact: String(v.impact ?? "minor"),
        description: String(v.description ?? ""),
        help_url: String(v.helpUrl ?? ""),
        nodes: (v.nodes ?? []).slice(0, 5).map((n: any) => String(n.target?.join(" ") ?? "")),
      }));
    } catch {
      // @axe-core/playwright not installed; gracefully omit
    }

    // Desktop screenshot pass
    await page.setViewportSize({ width: 1440, height: 900 });
    const desktopBuf = await page.screenshot({ type: "png", fullPage: false });

    return {
      viewport_label: "Mobile 375×667",
      viewport_width: 375,
      viewport_height: 667,
      scroll_width: layout.scroll_width,
      client_width: layout.client_width,
      overflow_elements: layout.overflow_elements,
      touch_target_issues: layout.touch_target_issues,
      small_font_count: layout.small_font_count,
      console_errors: consoleErrors,
      page_errors: pageErrors,
      failed_requests: failedRequests,
      third_party_hosts: Array.from(thirdPartyHosts).sort(),
      runtime_cookies: cookies.map((c) => ({
        name: c.name,
        domain: c.domain,
        secure: c.secure,
        http_only: c.httpOnly,
        same_site: c.sameSite ?? null,
      })),
      rendered_title: layout.rendered_title,
      rendered_canonical: layout.rendered_canonical,
      rendered_link_count: layout.rendered_link_count,
      axe_violations: axeViolations,
      lighthouse: null,
      mobile_screenshot_b64: mobileBuf.toString("base64"),
      desktop_screenshot_b64: desktopBuf.toString("base64"),
    };
  } finally {
    await browser.close();
  }
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let req: WorkerRequest;
  try {
    req = JSON.parse(trimmed) as WorkerRequest;
  } catch (err) {
    process.stdout.write(
      JSON.stringify({ id: "unknown", error: `Invalid JSON: ${String(err)}` }) + "\n",
    );
    return;
  }

  try {
    if (req.method === "audit_page") {
      const result = await auditPage(req.params.url, req.params.timeout_ms ?? 25_000);
      process.stdout.write(JSON.stringify({ id: req.id, result }) + "\n");
    } else {
      process.stdout.write(
        JSON.stringify({ id: req.id, error: `Unknown method: ${req.method}` }) + "\n",
      );
    }
  } catch (err) {
    process.stdout.write(
      JSON.stringify({
        id: req.id,
        error: err instanceof Error ? err.message : String(err),
      }) + "\n",
    );
  }
});
