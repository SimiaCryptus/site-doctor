import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SitedrWasmBridge } from "./wasmBridge";
import { CLINIC_DEMO_SITE, HEALTHY_REFERENCE_SITE } from "../samples/demoSites";

const wasmPath = path.resolve(import.meta.dirname, "../../public/sitedr.wasm");

describe("sitedr-wasm parity & site observation tests", () => {
  it("analyzes Clinic Demo Site with shared-template grouping and sitemap reconciliation", async () => {
    const bytes = fs.readFileSync(wasmPath);
    const bridge = await SitedrWasmBridge.loadFromBytes(bytes);

    const report = bridge.analyzeSite(CLINIC_DEMO_SITE, "parity-clinic");
    expect(report.summary.pages_analyzed).toBe(5);
    expect(report.summary.rendered_pages).toBe(1);
    expect(report.sitemap_diff.orphans_in_sitemap_only).toContain(
      "https://clinic-demo.example.com/legacy-orphan-page",
    );
    expect(report.sitemap_diff.dirty_sitemap_urls.some(([u]) => u.includes("deleted-2024"))).toBe(
      true,
    );
    expect(report.ai_agents.llms_txt.present).toBe(true);
    expect(report.ai_agents.llms_txt.links.length).toBe(3);

    const vpGroup = report.finding_groups.find((g) => g.rule_id === "compat.missing_viewport");
    expect(vpGroup).toBeDefined();
    expect(vpGroup?.scope).toBe("shared_template");
    expect(vpGroup?.affected_count).toBe(3);

    const overflowGroup = report.finding_groups.find(
      (g) => g.rule_id === "compat.mobile_horizontal_overflow",
    );
    expect(overflowGroup).toBeDefined();
  });

  it("analyzes Healthy Reference Site with zero errors", async () => {
    const bytes = fs.readFileSync(wasmPath);
    const bridge = await SitedrWasmBridge.loadFromBytes(bytes);
    const report = bridge.analyzeSite(HEALTHY_REFERENCE_SITE, "parity-healthy");
    expect(report.summary.total_errors).toBe(0);
    expect(report.pages[0].social.cards.length).toBe(6);
    const googleCard = report.pages[0].social.cards.find((c) => c.platform === "Google Search");
    expect(googleCard).toBeDefined();
    expect(googleCard?.card_type).toBe("serp_snippet");
    expect(report.pages[0].observers.length).toBe(5);
  });

  it("evaluates RFC 9309 robots.txt rules with exact line numbers", async () => {
    const bytes = fs.readFileSync(wasmPath);
    const bridge = await SitedrWasmBridge.loadFromBytes(bytes);
    const { evaluation } = bridge.evaluateRobots(
      CLINIC_DEMO_SITE.robots_txt ?? "",
      "GPTBot",
      "/articles/getting-started",
    );
    expect(evaluation.allowed).toBe(false);
    expect(evaluation.matched_group).toBe("GPTBot");
    expect(evaluation.matched_line).toBe(3);

    const searchEval = bridge.evaluateRobots(
      CLINIC_DEMO_SITE.robots_txt ?? "",
      "OAI-SearchBot",
      "/articles/getting-started",
    );
    expect(searchEval.evaluation.allowed).toBe(true);
  });

  it("includes parsed robots and ai_agents in single-page analyzePage results", async () => {
    const bytes = fs.readFileSync(wasmPath);
    const bridge = await SitedrWasmBridge.loadFromBytes(bytes);
    const res = bridge.analyzePage(
      HEALTHY_REFERENCE_SITE.pages[0],
      "User-agent: GPTBot\nDisallow: /\n",
      "# Custom\n\n> Summary\n",
    );
    expect(res.robots?.present).toBe(true);
    expect(res.robots?.raw).toContain("User-agent: GPTBot");
    expect(res.ai_agents?.llms_txt.present).toBe(true);
    expect(res.ai_agents?.crawler_matrix.find((c) => c.agent === "GPTBot")?.allowed_root).toBe(
      false,
    );
  });
});
