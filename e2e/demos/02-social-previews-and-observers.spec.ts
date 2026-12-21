import { expect, test } from "@playwright/test";
import {
  defineEpisode,
  demoClick,
  showIntroSplash,
  showOutroSplash,
} from "../fixtures/demoHarness";

const NARRATION = {
  home:
    "Welcome to Site Doctor. From the home screen you can explore published crawl maps or launch built-in snapshots directly in the offline WebAssembly studio.",
  clinic:
    "Let's open the Clinic Demo Site, which intentionally includes common SEO, social, and privacy defects.",
  mobileAndSafeZone:
    "Search and Social Preview Studio renders a live Google SERP snippet alongside link cards for X, Open Graph, LinkedIn, Discord, and Slack. Toggle Desktop and Mobile layouts, or enable the 1080 by 600 safe-zone overlay.",
  healthy:
    "Switch to the Cognotik Reference snapshot to compare against a healthy baseline with verified preview images, clean metadata, and zero card warnings.",
  observers:
    "Below the cards, the External Observer Simulator projects five distinct perspectives from the same evidence: Search Engine, Social Platform, AI Crawler, Privacy Inspector, and Ordinary Visitor.",
  closing:
    "Every verdict shows exact highlights and agent-readable body text so you can see your site the way external systems do.",
} as const;

defineEpisode(
  test,
  {
    slug: "02-social-previews-and-observers",
    title: "Episode 2 — Search & Social Preview Studio & 5-Persona Observers",
    testTitle: "Episode 2: Search & Social Preview Studio and External Observer Simulator",
    narrationLines: Object.values(NARRATION),
  },
  async ({ page, demo, narrator, timeline, appUrl, paced }) => {
    await showIntroSplash(page, narrator, {
      badge: "Episode 2",
      title: "Search, Social & Observers",
      subtitle:
        "Preview Google SERP snippets and 5 social unfurls, then simulate how search, AI, and privacy auditors read your page.",
      commands: ["Google SERP", "Social Cards", "5 Observers"],
    });

    await page.goto(appUrl);
    await expect(
      page.getByRole("heading", { name: /Choose a Site Doctor Demo Report/i }),
    ).toBeVisible({ timeout: 15_000 });

    await narrator.say(page, NARRATION.home);
    await demo.capture(page, "home-landing", "Site Doctor home landing and demo picker.");

    await narrator.speakDuring(page, NARRATION.clinic, async () => {
      await demoClick(
        page,
        page.getByRole("button", { name: /Clinic Demo Site/i }),
        paced,
        500,
      );
      await expect(
        page.getByRole("heading", { name: "Search & Social Preview Studio" }),
      ).toBeVisible({ timeout: 15_000 });
    });
    timeline.mark("clinic-loaded");
    await demo.capture(
      page,
      "clinic-social-cards",
      "Social Preview Studio highlighting defects on the Clinic Demo Site.",
    );

    await narrator.speakDuring(page, NARRATION.mobileAndSafeZone, async () => {
      await demoClick(
        page,
        page.getByRole("button", { name: /^Mobile$/i }),
        paced,
        500,
      );
      if (paced) await page.waitForTimeout(700);
      await demoClick(
        page,
        page.getByRole("button", { name: /^Desktop$/i }),
        paced,
        450,
      );
      await demoClick(
        page,
        page.getByRole("button", { name: /Show Safe Zone/i }),
        paced,
        450,
      );
    });
    timeline.mark("safe-zone-enabled");
    await demo.capture(
      page,
      "social-safe-zone",
      "Desktop social cards with 1080×600 safe-zone overlay toggled on.",
    );

    await narrator.speakDuring(page, NARRATION.healthy, async () => {
      await demoClick(
        page,
        page.getByRole("button", { name: /Cognotik Reference \(healthy\)/i }),
        paced,
        500,
      );
      await expect(
        page.getByText("All core Open Graph & Twitter Card tags are present."),
      ).toBeVisible({ timeout: 15_000 });
    });
    timeline.mark("healthy-loaded");
    await demo.capture(
      page,
      "healthy-social-cards",
      "Healthy reference baseline with complete Open Graph and Twitter metadata.",
    );

    const observerHeading = page.getByRole("heading", {
      name: "External Observer Simulator",
    });
    await observerHeading.scrollIntoViewIfNeeded();

    await narrator.speakDuring(page, NARRATION.observers, async () => {
      await demoClick(
        page,
        page.getByRole("button", { name: /AI Crawler/i }),
        paced,
        500,
      );
      if (paced) await page.waitForTimeout(900);
      await demoClick(
        page,
        page.getByRole("button", { name: /Privacy Inspector/i }),
        paced,
        500,
      );
    });
    timeline.mark("observer-personas");
    await demo.capture(
      page,
      "observer-simulator",
      "External Observer Simulator inspecting the Privacy Inspector persona.",
    );

    await narrator.say(page, NARRATION.closing);
    await showOutroSplash(page, narrator);
  },
);
