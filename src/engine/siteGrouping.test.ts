import { describe, expect, it } from "vitest";
import {
  canonicalGithubPagesSiteKey,
  collapseGithubPagesSites,
  githubPagesOwner,
  isGithubPagesHost,
} from "../../worker/site-grouping.mjs";

describe("GitHub Pages owner-domain grouping", () => {
  it("identifies <owner>.github.io hosts and extracts owners", () => {
    expect(isGithubPagesHost("simiacryptus.github.io")).toBe(true);
    expect(isGithubPagesHost("ACHARNESKI.GITHUB.IO")).toBe(true);
    expect(isGithubPagesHost("github.io")).toBe(false);
    expect(isGithubPagesHost("notgithub.io")).toBe(false);
    expect(isGithubPagesHost("games.cognotik.com")).toBe(false);

    expect(githubPagesOwner("SimiaCryptus.github.io")).toBe("simiacryptus");
    expect(githubPagesOwner("acharneski.github.io")).toBe("acharneski");
    expect(githubPagesOwner("games.cognotik.com")).toBeNull();

    expect(canonicalGithubPagesSiteKey("SimiaCryptus.github.io")).toBe(
      "https://simiacryptus.github.io/",
    );
  });

  it("collapses same-owner GitHub Pages repos under the owner domain while keeping different owners separate", () => {
    const rawReport = {
      summary: {
        totalSites: 4,
        byCategory: { webring: 1, cognotikLinked: 0, githubPages: 3 },
        totalPages: 4,
      },
      sites: [
        {
          key: "https://games.cognotik.com/",
          seedUrl: "https://games.cognotik.com/",
          host: "games.cognotik.com",
          scopePrefix: "/",
          category: "webring",
          label: "games.cognotik.com",
          modulePath: null,
          repoSlug: null,
          discoveredFrom: ["webring"],
          crawlError: null,
          robotsStatus: 200,
          hasLlmsTxt: true,
          sitemapUrlCount: 10,
          sitedrSummary: { total_errors: 0, total_warnings: 0 },
          findingGroups: [],
          stats: {
            pageCount: 1,
            healthy: 1,
            warning: 0,
            error: 0,
            consoleErrors: 0,
            consoleWarnings: 0,
            pageErrors: 0,
          },
          status: "healthy",
        },
        {
          key: "https://simiacryptus.github.io/0x800/",
          seedUrl: "https://simiacryptus.github.io/0x800/",
          host: "simiacryptus.github.io",
          scopePrefix: "/0x800/",
          category: "github-pages",
          label: "Games/games/0x800",
          modulePath: "Games/games/0x800",
          repoSlug: "SimiaCryptus/0x800",
          discoveredFrom: ["module-health"],
          crawlError: null,
          robotsStatus: 404,
          hasLlmsTxt: false,
          sitemapUrlCount: 1,
          sitedrSummary: { total_errors: 0, total_warnings: 1 },
          findingGroups: [
            {
              id: "missing-csp",
              domain: "privacy_security",
              severity: "warning",
              scope: "site_wide_config",
              title: "Missing CSP",
              affectedCount: 1,
              fix: null,
            },
          ],
          stats: {
            pageCount: 1,
            healthy: 0,
            warning: 1,
            error: 0,
            consoleErrors: 0,
            consoleWarnings: 1,
            pageErrors: 0,
          },
          status: "warning",
        },
        {
          key: "https://simiacryptus.github.io/bridges/",
          seedUrl: "https://simiacryptus.github.io/bridges/",
          host: "simiacryptus.github.io",
          scopePrefix: "/bridges/",
          category: "github-pages",
          label: "Games/games/bridges",
          modulePath: "Games/games/bridges",
          repoSlug: "SimiaCryptus/bridges",
          discoveredFrom: ["module-health"],
          crawlError: null,
          robotsStatus: 404,
          hasLlmsTxt: false,
          sitemapUrlCount: 2,
          sitedrSummary: { total_errors: 1, total_warnings: 1 },
          findingGroups: [
            {
              id: "missing-csp",
              domain: "privacy_security",
              severity: "warning",
              scope: "site_wide_config",
              title: "Missing CSP",
              affectedCount: 1,
              fix: null,
            },
          ],
          stats: {
            pageCount: 1,
            healthy: 0,
            warning: 0,
            error: 1,
            consoleErrors: 2,
            consoleWarnings: 0,
            pageErrors: 1,
          },
          status: "error",
        },
        {
          key: "https://acharneski.github.io/essays/",
          seedUrl: "https://acharneski.github.io/essays/",
          host: "acharneski.github.io",
          scopePrefix: "/essays/",
          category: "github-pages",
          label: "essays",
          modulePath: "essays",
          repoSlug: "acharneski/essays",
          discoveredFrom: ["module-health"],
          crawlError: null,
          robotsStatus: 200,
          hasLlmsTxt: true,
          sitemapUrlCount: 5,
          sitedrSummary: { total_errors: 0, total_warnings: 0 },
          findingGroups: [],
          stats: {
            pageCount: 1,
            healthy: 1,
            warning: 0,
            error: 0,
            consoleErrors: 0,
            consoleWarnings: 0,
            pageErrors: 0,
          },
          status: "healthy",
        },
      ],
      siteEdges: [
        {
          from: "https://games.cognotik.com/",
          to: "https://simiacryptus.github.io/0x800/",
          count: 2,
        },
        {
          from: "https://games.cognotik.com/",
          to: "https://simiacryptus.github.io/bridges/",
          count: 3,
        },
        {
          from: "https://simiacryptus.github.io/0x800/",
          to: "https://simiacryptus.github.io/bridges/",
          count: 1,
        },
      ],
      pages: [
        {
          siteKey: "https://games.cognotik.com/",
          siteHost: "games.cognotik.com",
          siteCategory: "webring",
          siteLabel: "games.cognotik.com",
          finalUrl: "https://games.cognotik.com/",
          health: { status: "healthy", issues: [] },
          playwright: { consoleCounts: { error: 0, warning: 0 }, pageErrorCount: 0 },
        },
        {
          siteKey: "https://simiacryptus.github.io/0x800/",
          siteHost: "simiacryptus.github.io",
          siteCategory: "github-pages",
          siteLabel: "Games/games/0x800",
          finalUrl: "https://simiacryptus.github.io/0x800/",
          health: { status: "warning", issues: [] },
          playwright: { consoleCounts: { error: 0, warning: 1 }, pageErrorCount: 0 },
        },
        {
          siteKey: "https://simiacryptus.github.io/bridges/",
          siteHost: "simiacryptus.github.io",
          siteCategory: "github-pages",
          siteLabel: "Games/games/bridges",
          finalUrl: "https://simiacryptus.github.io/bridges/",
          health: { status: "error", issues: [] },
          playwright: { consoleCounts: { error: 2, warning: 0 }, pageErrorCount: 1 },
        },
        {
          siteKey: "https://acharneski.github.io/essays/",
          siteHost: "acharneski.github.io",
          siteCategory: "github-pages",
          siteLabel: "essays",
          finalUrl: "https://acharneski.github.io/essays/",
          health: { status: "healthy", issues: [] },
          playwright: { consoleCounts: { error: 0, warning: 0 }, pageErrorCount: 0 },
        },
      ],
    };

    const collapsed = collapseGithubPagesSites(rawReport);

    // 1 webring + 2 distinct GitHub Pages owner domains
    expect(collapsed.sites.map((s: any) => s.key)).toEqual([
      "https://games.cognotik.com/",
      "https://acharneski.github.io/",
      "https://simiacryptus.github.io/",
    ]);
    expect(collapsed.summary.totalSites).toBe(3);
    expect(collapsed.summary.byCategory).toEqual({
      webring: 1,
      cognotikLinked: 0,
      githubPages: 2,
    });

    const simia = collapsed.sites.find((s: any) => s.key === "https://simiacryptus.github.io/");
    expect(simia).toBeDefined();
    expect(simia!.label).toBe("simiacryptus.github.io");
    expect(simia!.scopePrefix).toBe("/");
    expect(simia!.seedUrls).toEqual([
      "https://simiacryptus.github.io/0x800/",
      "https://simiacryptus.github.io/bridges/",
    ]);
    expect(simia!.repoSlugs).toEqual(["SimiaCryptus/0x800", "SimiaCryptus/bridges"]);
    expect(simia!.repoSlug).toBeNull();
    expect(simia!.sitemapUrlCount).toBe(3);
    expect(simia!.sitedrSummary).toEqual({ total_errors: 1, total_warnings: 2 });
    expect(simia!.findingGroups[0].affectedCount).toBe(2);
    expect(simia!.stats).toEqual({
      pageCount: 2,
      healthy: 0,
      warning: 1,
      error: 1,
      consoleErrors: 2,
      consoleWarnings: 1,
      pageErrors: 1,
    });
    expect(simia!.status).toBe("error");

    // Different owner stays separate
    const ach = collapsed.sites.find((s: any) => s.key === "https://acharneski.github.io/");
    expect(ach).toBeDefined();
    expect(ach!.label).toBe("acharneski.github.io");
    expect(ach!.stats.pageCount).toBe(1);

    // Pages remapped to owner domain siteKey
    const simiaPages = collapsed.pages.filter((p: any) => p.siteHost === "simiacryptus.github.io");
    expect(simiaPages.every((p: any) => p.siteKey === "https://simiacryptus.github.io/")).toBe(true);
    expect(simiaPages.every((p: any) => p.siteLabel === "simiacryptus.github.io")).toBe(true);

    // Site edges merged & self-edges dropped
    expect(collapsed.siteEdges).toEqual([
      {
        from: "https://games.cognotik.com/",
        to: "https://simiacryptus.github.io/",
        count: 5,
      },
    ]);

    // Idempotent
    const secondPass = collapseGithubPagesSites(collapsed);
    expect(secondPass).toEqual(collapsed);
  });
});
