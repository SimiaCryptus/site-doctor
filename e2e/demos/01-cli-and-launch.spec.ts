import { expect, test } from "@playwright/test";
import {
  defineEpisode,
  demoClick,
  demoFill,
  installDemoCursor,
  resolveSitedrBinDir,
  showIntroSplash,
  showOutroSplash,
  startFixtureTargetSite,
} from "../fixtures/demoHarness";
import {
  getFreePort,
  openTtyd,
  runTerminalCommand,
  startTtydTerminal,
} from "../fixtures/ttydHelper";

const NARRATION = {
  version:
    "Site Doctor ships as a single native Rust binary called sitedr. Let's check the version and available subcommands.",
  preview:
    "Run sitedr preview against any URL to inspect social link cards and five external observer verdicts right from your terminal.",
  launch:
    "Now launch sitedr serve to start the local Rust host with its embedded Web UI, SQLite history, and unrestricted HTTP crawling.",
  handoff:
    "Opening the local URL connects straight to the Local Rust Agent. Let's open the Interactive Studio and inspect our local site live.",
  inspect:
    "Enter the target URL and click Inspect URL. The native Rust engine fetches the page, probes social images, and renders every platform card immediately.",
  closing:
    "You get full native crawling locally, or zero-install offline analysis via WebAssembly in the browser.",
} as const;

defineEpisode(
  test,
  {
    slug: "01-cli-and-launch",
    title: "Episode 1 — CLI Quickstart & Local Server Launch",
    testTitle: "Episode 1: CLI quickstart and launch handoff to Local Rust Agent UI",
    narrationLines: Object.values(NARRATION),
    autoCursor: false,
  },
  async ({ page, demo, narrator, timeline, paced }) => {
    const fixture = await startFixtureTargetSite("healthy");
    const servePort = await getFreePort();
    const ttyd = await startTtydTerminal({
      binDirs: [resolveSitedrBinDir()],
    });

    try {
      await showIntroSplash(page, narrator, {
        badge: "Episode 1",
        title: "CLI Quickstart & Local Launch",
        subtitle:
          "Run single-page previews from the terminal and launch the embedded Rust web server.",
        commands: ["sitedr --help", "sitedr preview", "sitedr serve"],
      });

      await openTtyd(page, ttyd.url);

      await narrator.speakDuring(page, NARRATION.version, async () => {
        await runTerminalCommand(page, "sitedr --version && sitedr --help", {
          paced,
          waitFor: /Commands:/,
        });
      });
      demo.logCommand("sitedr --version && sitedr --help");
      timeline.mark("cli-help");
      await demo.capture(page, "cli-help", "Site Doctor CLI version and subcommands.");

      await narrator.speakDuring(page, NARRATION.preview, async () => {
        await runTerminalCommand(page, `sitedr preview ${fixture.url}`, {
          paced,
          waitFor: /Observer Verdicts:/,
        });
      });
      demo.logCommand(`sitedr preview ${fixture.url}`);
      timeline.mark("cli-preview");
      await demo.capture(
        page,
        "cli-preview",
        "Single-page social preview and 5-persona observer summary in the terminal.",
      );

      let localServerUrl = "";
      await narrator.speakDuring(page, NARRATION.launch, async () => {
        const out = await runTerminalCommand(
          page,
          `(trap '' HUP; exec sitedr serve --port ${servePort} --db ./sitedr.db)`,
          {
            paced,
            waitFor: /Site Doctor local server listening at http:\/\/127\.0\.0\.1:\d+/,
            timeoutMs: 15_000,
          },
        );
        const match = out.match(
          /Site Doctor local server listening at (http:\/\/127\.0\.0\.1:\d+)/,
        );
        if (!match) throw new Error("Local server URL not found in terminal output");
        localServerUrl = match[1];
      });
      demo.logCommand(`sitedr serve --port ${servePort} --db ./sitedr.db`);
      timeline.mark("cli-serve-started");
      await demo.capture(
        page,
        "cli-serve",
        "Launching the local Site Doctor Rust server with embedded Web UI.",
      );

      // Seamless handoff from ttyd to the live Local Rust Agent Web UI
      await page.goto(localServerUrl);
      await installDemoCursor(page);
      await expect(page.getByText("Local Rust Agent", { exact: true }).first()).toBeVisible({
        timeout: 15_000,
      });

      await narrator.speakDuring(page, NARRATION.handoff, async () => {
        await demoClick(
          page,
          page.getByRole("button", { name: /Open Interactive Studio/i }),
          paced,
          500,
        );
      });
      await expect(page.getByRole("button", { name: /Inspect URL/i })).toBeVisible();
      await demo.capture(
        page,
        "local-studio-connected",
        "Interactive Studio connected to the Local Rust Agent.",
      );

      await narrator.speakDuring(page, NARRATION.inspect, async () => {
        const urlBox = page.locator('input[type="url"]').first();
        await demoFill(page, urlBox, fixture.url, paced, 350);
        await demoClick(
          page,
          page.getByRole("button", { name: /^Inspect URL$/i }),
          paced,
          500,
        );
        await expect(
          page.getByText("Acme Cloud — Fast Edge Infrastructure").first(),
        ).toBeVisible({ timeout: 15_000 });
      });
      timeline.mark("live-url-inspected");
      await demo.capture(
        page,
        "live-inspect-result",
        "Live URL inspection rendered by the local Rust server.",
      );

      await narrator.say(page, NARRATION.closing);
      await showOutroSplash(page, narrator);
    } finally {
      await ttyd.stop();
      await fixture.stop();
    }
  },
);
