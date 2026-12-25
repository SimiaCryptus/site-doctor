import { expect, test } from "@playwright/test";
import {
  defineEpisode,
  demoClick,
  demoFill,
  resolveSitedrBinDir,
  showIntroSplash,
  showOutroSplash,
  startFixtureTargetSite,
} from "../fixtures/demoHarness";
import {
  openTtyd,
  runTerminalCommand,
  startTtydTerminal,
} from "../fixtures/ttydHelper";

const SAMPLE_DRAFT_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Launch Announcement — Acme Edge</title>
  <meta name="description" content="Introducing zero-cold-start workers across 40 regions.">
  <meta property="og:title" content="Launch Announcement — Acme Edge">
  <meta property="og:description" content="Introducing zero-cold-start workers across 40 regions.">
  <meta name="twitter:card" content="summary_large_image">
</head>
<body>
  <main><h1>Acme Edge 2.0</h1><p>Deploy globally in seconds.</p></main>
</body>
</html>`;

const NARRATION = {
  sandboxIntro:
    "Need to check a draft page before publishing? The Paste HTML Sandbox runs the full Rust analysis engine locally in WebAssembly with zero server calls.",
  analyzeDraft:
    "Paste your HTML, click Analyze HTML, and immediately spot missing Open Graph images or card warnings. You can also switch between dark and light themes at any time.",
  ciAudit:
    "For automated CI pipelines, sitedr audit saves structured JSON reports that you can archive as baselines.",
  ciDiff:
    "When a deployment drops metadata or breaks canonicals, sitedr diff with fail-on-regressions lists every new finding and exits non-zero to block the regression.",
  closing:
    "From local drafting in the browser to automated CI gates in the terminal, Site Doctor keeps your web presence crisp and observable.",
} as const;

defineEpisode(
  test,
  {
    slug: "05-paste-html-and-ci-diff",
    title: "Episode 5 — Offline HTML Sandbox & CI Regression Diff",
    testTitle: "Episode 5: Offline Paste HTML Sandbox and sitedr diff CI regression gate",
    narrationLines: Object.values(NARRATION),
  },
  async ({ page, demo, narrator, timeline, appUrl, paced }) => {
    const fixture = await startFixtureTargetSite("healthy");
    const ttyd = await startTtydTerminal({
      binDirs: [resolveSitedrBinDir()],
    });

    try {
      await showIntroSplash(page, narrator, {
        badge: "Episode 5",
        title: "HTML Sandbox & CI Diff",
        subtitle:
          "Inspect draft HTML 100% offline in WebAssembly and gate CI deployments with sitedr diff.",
        commands: ["Paste HTML", "sitedr audit", "sitedr diff --fail-on-regressions"],
      });

      // Part 1: Offline Paste HTML Sandbox in WebAssembly
      await page.goto(`${appUrl}?view=paste_html`);
      await expect(
        page.getByRole("heading", { name: /Paste Raw HTML/i }),
      ).toBeVisible({ timeout: 15_000 });

      await narrator.say(page, NARRATION.sandboxIntro);
      await demo.capture(page, "paste-html-sandbox", "Offline Paste HTML Sandbox view.");

      await narrator.speakDuring(page, NARRATION.analyzeDraft, async () => {
        const pastePanel = page.locator("#studio-panel-paste_html");
        const baseUrlInput = pastePanel.locator("input[type='url']");
        const htmlArea = pastePanel.locator("textarea");
        await demoFill(page, baseUrlInput, "https://acme-edge.example.com/launch", paced, 300);
        await demoFill(page, htmlArea, SAMPLE_DRAFT_HTML, paced, 350);
        await demoClick(
          page,
          page.getByRole("button", { name: /Analyze HTML & Render Previews/i }),
          paced,
          500,
        );
        await expect(
          page.getByText("Launch Announcement — Acme Edge").first(),
        ).toBeVisible({ timeout: 15_000 });
        await demoClick(
          page,
          page.getByRole("button", { name: "Toggle color theme" }),
          paced,
          450,
        );
      });
      timeline.mark("wasm-html-analyzed");
      await demo.capture(
        page,
        "wasm-analysis-light",
        "Instant offline WASM social preview analysis shown in light theme.",
      );

      // Part 2: CLI CI/CD regression diff in ttyd
      await openTtyd(page, ttyd.url);

      await narrator.speakDuring(page, NARRATION.ciAudit, async () => {
        await runTerminalCommand(
          page,
          `sitedr audit ${fixture.url} --max-pages 10 --out baseline.sitedr.json`,
          {
            paced,
            waitFor: /Wrote Site Doctor report.*baseline\.sitedr\.json/,
            timeoutMs: 15_000,
          },
        );
      });
      demo.logCommand(`sitedr audit ${fixture.url} --max-pages 10 --out baseline.sitedr.json`);

      // Simulate a deployment regression on the target site
      fixture.setMode("regressed");

      await narrator.speakDuring(page, NARRATION.ciDiff, async () => {
        await runTerminalCommand(
          page,
          `sitedr audit ${fixture.url} --max-pages 10 --out current.sitedr.json && sitedr diff baseline.sitedr.json current.sitedr.json --fail-on-regressions; echo "exit_code=$?"`,
          {
            paced,
            waitFor: /exit_code=1/,
            timeoutMs: 15_000,
          },
        );
      });
      demo.logCommand(
        "sitedr diff baseline.sitedr.json current.sitedr.json --fail-on-regressions",
      );
      timeline.mark("ci-regression-detected");
      await demo.capture(
        page,
        "cli-ci-diff",
        "sitedr diff detecting metadata regressions and returning exit code 1 for CI.",
      );

      await narrator.say(page, NARRATION.closing);
      await showOutroSplash(page, narrator);
    } finally {
      await ttyd.stop();
      await fixture.stop();
    }
  },
);
