import { expect, test } from "@playwright/test";
import {
  defineEpisode,
  demoClick,
  showIntroSplash,
  showOutroSplash,
} from "../fixtures/demoHarness";

const NARRATION = {
  intro:
    "Instead of an opaque 73 out of 100 SEO score, Site Doctor organizes findings by diagnostic domain and root-cause scope.",
  domainFilter:
    "Click any domain card, such as Social or Discovery, to isolate findings in that category, then clear the filter to view the full site summary.",
  scopeFilter:
    "Filter by scope to separate site-wide configuration bugs from shared template issues that affect multiple pages at once.",
  sitemapAndTemplates:
    "Further down, Site Doctor reconciles sitemap.xml against the real internal link graph to flag orphan pages, missing URLs, and dirty entries alongside structural template clusters.",
  drilldown:
    "Clicking Inspect on any finding jumps directly to the representative page in the Social Preview Studio so you can verify the exact evidence.",
} as const;

defineEpisode(
  test,
  {
    slug: "03-findings-and-discovery",
    title: "Episode 3 — Root-Cause Findings, Sitemap Diff & Templates",
    testTitle: "Episode 3: Findings filtering, sitemap reconciliation, and template clusters",
    narrationLines: Object.values(NARRATION),
  },
  async ({ page, demo, narrator, timeline, appUrl, paced }) => {
    await showIntroSplash(page, narrator, {
      badge: "Episode 3",
      title: "Findings & Site Discovery",
      subtitle:
        "Filter template-clustered root causes and reconcile sitemap.xml against the real internal link graph.",
      commands: ["Domain Filter", "Scope Clustering", "Sitemap Diff"],
    });

    await page.goto(`${appUrl}?sample=clinic`);
    await expect(
      page.getByRole("button", { name: /Site-Wide Findings & Discovery/i }),
    ).toBeVisible({ timeout: 15_000 });

    await narrator.speakDuring(page, NARRATION.intro, async () => {
      await demoClick(
        page,
        page.getByRole("button", { name: /Site-Wide Findings & Discovery/i }),
        paced,
        500,
      );
      await expect(
        page.getByRole("heading", { name: "Site-Wide Diagnostic Summary" }),
      ).toBeVisible();
    });
    timeline.mark("findings-tab");
    await demo.capture(
      page,
      "findings-summary",
      "Site-Wide Diagnostic Summary grouped by domain without arbitrary scores.",
    );

    await narrator.speakDuring(page, NARRATION.domainFilter, async () => {
      await demoClick(
        page,
        page.getByRole("button", { name: /^Social\s+\d+$/i }),
        paced,
        500,
      );
      if (paced) await page.waitForTimeout(800);
      await demoClick(
        page,
        page.getByRole("button", { name: /^Clear Filter$/i }),
        paced,
        450,
      );
    });

    await narrator.speakDuring(page, NARRATION.scopeFilter, async () => {
      await demoClick(
        page,
        page.getByRole("button", { name: /^Shared Template$/i }),
        paced,
        500,
      );
      if (paced) await page.waitForTimeout(800);
      await demoClick(
        page,
        page.getByRole("button", { name: /^All Scopes$/i }),
        paced,
        450,
      );
    });
    timeline.mark("scope-filtered");
    await demo.capture(
      page,
      "findings-grouped",
      "Root-cause findings clustered by scope with suggested remediation.",
    );

    const sitemapHeading = page.getByRole("heading", {
      name: "Sitemap vs. Internal Link Graph",
    });
    await sitemapHeading.scrollIntoViewIfNeeded();
    await narrator.say(page, NARRATION.sitemapAndTemplates);
    timeline.mark("sitemap-reconciliation");
    await demo.capture(
      page,
      "sitemap-and-templates",
      "Sitemap vs. internal link graph diff and structural template clusters.",
    );

    await narrator.speakDuring(page, NARRATION.drilldown, async () => {
      const topSummary = page.getByRole("heading", {
        name: "Site-Wide Diagnostic Summary",
      });
      await topSummary.scrollIntoViewIfNeeded();
      await demoClick(
        page,
        page.getByRole("button", { name: /^Inspect \d+\/\d+$/i }).first(),
        paced,
        500,
      );
      await expect(
        page.getByRole("heading", { name: "Social Preview Studio" }),
      ).toBeVisible();
    });
    timeline.mark("finding-drilldown");
    await demo.capture(
      page,
      "drilldown-preview",
      "Drilling down from a finding directly into the representative page preview.",
    );

    await showOutroSplash(page, narrator);
  },
);
