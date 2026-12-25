import { expect, test } from "@playwright/test";
import {
  defineEpisode,
  demoClick,
  demoFill,
  demoSelect,
  showIntroSplash,
  showOutroSplash,
} from "../fixtures/demoHarness";

const NARRATION = {
  intro:
    "Site Doctor includes an RFC 9309 robots.txt simulator and an AI crawler policy matrix so you can verify exact bot access before shipping.",
  testAgents:
    "Select a crawler user-agent such as OAI-SearchBot and enter any path. The engine evaluates longest-match rules and highlights the exact winning line number.",
  editRules:
    "Edit robots.txt live in the sandbox to separate AI training crawlers from AI search bots, and watch the verdict flip immediately.",
  matrix:
    "The AI and External Crawler Policy Matrix summarizes every major bot and flags sensitive paths accidentally advertised in robots.txt.",
  llmsTxt:
    "Switching to the healthy reference snapshot also lets you inspect a curated /llms.txt manifest, including estimated token count and indexed documentation links.",
} as const;

defineEpisode(
  test,
  {
    slug: "04-robots-and-ai-policy",
    title: "Episode 4 — Interactive Robots.txt & AI Crawler Matrix",
    testTitle: "Episode 4: RFC 9309 robots.txt evaluator, AI matrix, and /llms.txt inspector",
    narrationLines: Object.values(NARRATION),
  },
  async ({ page, demo, narrator, timeline, appUrl, paced }) => {
    await showIntroSplash(page, narrator, {
      badge: "Episode 4",
      title: "Robots & AI Agent Policy",
      subtitle:
        "Test RFC 9309 longest-match rules live, audit AI training vs. search bots, and inspect /llms.txt.",
      commands: ["RFC 9309", "AI Matrix", "/llms.txt"],
    });

    await page.goto(`${appUrl}?sample=clinic`);
    await expect(
      page.getByRole("tab", { name: /Robots & AI Agents/i }),
    ).toBeVisible({ timeout: 15_000 });

    await narrator.speakDuring(page, NARRATION.intro, async () => {
      await demoClick(
        page,
        page.getByRole("tab", { name: /Robots & AI Agents/i }),
        paced,
        500,
      );
      await expect(
        page.getByRole("heading", { name: /Interactive Robots & Crawler Policy Tester/i }),
      ).toBeVisible();
    });
    timeline.mark("robots-tab");
    await demo.capture(
      page,
      "robots-initial",
      "Interactive RFC 9309 robots.txt simulator with line-numbered match highlight.",
    );

    await narrator.speakDuring(page, NARRATION.testAgents, async () => {
      const agentSelect = page.getByLabel("Crawler User-Agent");
      const pathInput = page.getByLabel("Target URL or Path");
      await demoSelect(page, agentSelect, "OAI-SearchBot", paced, 450);
      await demoFill(page, pathInput, "/admin/export", paced, 450);
      if (paced) await page.waitForTimeout(700);
      await demoFill(page, pathInput, "/articles/getting-started", paced, 450);
    });
    timeline.mark("robots-agent-tested");
    await demo.capture(
      page,
      "robots-oai-search",
      "Evaluating OAI-SearchBot against /articles/getting-started.",
    );

    await narrator.speakDuring(page, NARRATION.editRules, async () => {
      const robotsArea = page.locator("#studio-panel-robots_ai textarea");
      const updatedRules = [
        "User-agent: GPTBot",
        "Disallow: /",
        "",
        "User-agent: OAI-SearchBot",
        "Allow: /articles/",
        "Disallow: /admin/",
        "",
        "User-agent: *",
        "Allow: /",
      ].join("\n");
      await demoFill(page, robotsArea, updatedRules, paced, 400);
      await expect(page.getByText(/ALLOWED for/i)).toBeVisible({ timeout: 10_000 });
    });
    timeline.mark("robots-live-edited");
    await demo.capture(
      page,
      "robots-live-edit",
      "Live robots.txt edit allowing OAI-SearchBot on /articles/ while blocking GPTBot.",
    );

    const matrixHeading = page.getByRole("heading", {
      name: /AI & External Crawler Policy Matrix/i,
    });
    await matrixHeading.scrollIntoViewIfNeeded();
    await narrator.say(page, NARRATION.matrix);
    timeline.mark("ai-matrix");
    await demo.capture(
      page,
      "ai-crawler-matrix",
      "AI & External Crawler Policy Matrix with sensitive path advisory.",
    );

    await narrator.speakDuring(page, NARRATION.llmsTxt, async () => {
      const healthyBtn = page.getByRole("button", {
        name: /Cognotik Reference \(healthy\)/i,
      });
      await healthyBtn.scrollIntoViewIfNeeded();
      await demoClick(page, healthyBtn, paced, 500);
      const llmsHeading = page.getByRole("heading", {
        name: /\/llms\.txt Discovery Inspector/i,
      });
      await llmsHeading.scrollIntoViewIfNeeded();
      await expect(page.getByText(/Estimated tokens:/i)).toBeVisible({ timeout: 10_000 });
    });
    timeline.mark("llms-txt-inspected");
    await demo.capture(
      page,
      "llms-txt-inspector",
      "Parsed /llms.txt roadmap with token estimate and indexed links.",
    );

    await showOutroSplash(page, narrator);
  },
);
