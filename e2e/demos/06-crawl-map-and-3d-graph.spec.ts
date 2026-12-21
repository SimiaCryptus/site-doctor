import { expect, test } from "@playwright/test";
import {
  defineEpisode,
  demoClick,
  demoFill,
  showIntroSplash,
  showOutroSplash,
} from "../fixtures/demoHarness";

const NARRATION = {
  openMap:
    "Beyond single-page audits, sitedr map crawls entire multi-site networks with Playwright and compiles a self-contained interactive report. Let's open the published Cognotik Crawl Map.",
  overview:
    "At the top, KPI cards summarize total sites, pages, captured snapshots, network assets, and runtime warnings—followed by a clickable summary of every console and HTTP error.",
  filterAndExpand:
    "Filter the page-level map by site, category, or search term, then click any row to inspect its Playwright snapshot, Google SERP and social previews, icon probe, and network waterfall.",
  graph3d:
    "Switch to the 3D Site Map tab to explore how domains link together in an interactive Three.js layout, complete with per-site health rollups and inter-page link graphs.",
  closing:
    "Because sitedr map writes both JSON and standalone HTML, you can archive crawls, re-render reports with from-json, and publish them anywhere with zero backend.",
} as const;

defineEpisode(
  test,
  {
    slug: "06-crawl-map-and-3d-graph",
    title: "Episode 6 — Full-Site Crawl Map & 3D Site Graph",
    testTitle: "Episode 6: Interactive full-site crawl map, page details, and 3D Three.js site graph",
    narrationLines: Object.values(NARRATION),
  },
  async ({ page, demo, narrator, timeline, appUrl, paced }) => {
    await showIntroSplash(page, narrator, {
      badge: "Episode 6",
      title: "Crawl Map & 3D Site Graph",
      subtitle:
        "Inspect multi-site Playwright snapshots, SERP & social previews, network waterfalls, and an interactive Three.js link graph.",
      commands: ["sitedr map", "Page-Level Map", "3D Site Graph"],
    });

    await page.goto(appUrl);
    const mapLink = page.getByRole("link", { name: /Open Cognotik Crawl Map/i });
    await expect(mapLink).toBeVisible({ timeout: 15_000 });

    await narrator.speakDuring(page, NARRATION.openMap, async () => {
      await demoClick(page, mapLink, paced, 500);
      await expect(page.locator("#kpiGrid .kpi").first()).toBeVisible({ timeout: 20_000 });
      await expect(page.locator("#pagesBody tr.data-row").first()).toBeVisible({ timeout: 15_000 });
    });
    timeline.mark("crawl-map-loaded");
    await demo.capture(
      page,
      "crawl-map-overview",
      "Full-site crawl map KPI summary, runtime alerts, and searchable page table.",
    );

    await narrator.say(page, NARRATION.overview);

    await narrator.speakDuring(page, NARRATION.filterAndExpand, async () => {
      const searchBox = page.locator("#searchInput");
      await demoFill(page, searchBox, "sitedr.cognotik.com", paced, 400);
      await expect(page.locator("#pagesBody tr.data-row").first()).toBeVisible({ timeout: 10_000 });
      const firstRow = page.locator("#pagesBody tr.data-row").first();
      await demoClick(page, firstRow, paced, 500);
      await expect(page.locator("#pagesBody tr.detail-row").first()).toBeVisible({
        timeout: 15_000,
      });
      await page.locator("#pagesBody tr.detail-row").first().scrollIntoViewIfNeeded();
    });
    timeline.mark("page-detail-expanded");
    await demo.capture(
      page,
      "page-detail-drawer",
      "Expanded page detail with Playwright snapshot, SERP/social previews, and network waterfall.",
    );

    await narrator.speakDuring(page, NARRATION.graph3d, async () => {
      const sitesTab = page.locator('button[data-tab="sites"]');
      await sitesTab.scrollIntoViewIfNeeded();
      await demoClick(page, sitesTab, paced, 500);
      await expect(page.locator("#graphCanvas")).toBeVisible({ timeout: 15_000 });
      if (paced) await page.waitForTimeout(1200);
      await demoClick(page, page.locator("#graphResetCamBtn"), paced, 450);
    });
    timeline.mark("3d-site-graph");
    await demo.capture(
      page,
      "3d-site-map",
      "Interactive Three.js 3D Site Map visualizing inter-domain relationships.",
    );

    // Quick toggle back to clean theme check / closing
    await narrator.say(page, NARRATION.closing);
    await showOutroSplash(page, narrator);
  },
);
