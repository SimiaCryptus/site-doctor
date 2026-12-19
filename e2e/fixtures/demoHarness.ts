import { existsSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import {
  createDemoHarness,
  demoClick,
  demoFill,
  demoPressKey,
  demoSelect,
  demoType,
  installDemoCursor,
  type EpisodeContext,
} from "@cognotik/e2e-demo-kit";

export {
  demoClick,
  demoFill,
  demoPressKey,
  demoSelect,
  demoType,
  installDemoCursor,
  type EpisodeContext,
};

export const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..");
export const SITEDR_RELEASE_DIR = path.join(REPO_ROOT, "target", "release");
export const SITEDR_BIN = path.join(SITEDR_RELEASE_DIR, "sitedr");

export function resolveSitedrBinDir(): string {
  if (existsSync(SITEDR_BIN)) {
    return SITEDR_RELEASE_DIR;
  }
  const debugDir = path.join(REPO_ROOT, "target", "debug");
  if (existsSync(path.join(debugDir, "sitedr"))) {
    return debugDir;
  }
  throw new Error(
    `sitedr binary not found in ${SITEDR_RELEASE_DIR} or ${debugDir}. Build it with "./install.sh" or "cargo build --release -p sitedr-cli".`,
  );
}

export const harness = createDemoHarness({
  projectName: "Site Doctor",
  brandLabel: "Site Doctor · Visibility & Exposure Inspector",
  repoRoot: REPO_ROOT,
  repoUrl: "https://sitedr.cognotik.com/",
  installCmd: "./install.sh && sitedr serve --port 7880",
  defaultTheme: "dark",
  server: {
    rootDir: path.join(REPO_ROOT, "dist"),
    mimeTypes: {
      ".wasm": "application/wasm",
      ".webmanifest": "application/manifest+json; charset=utf-8",
      ".svg": "image/svg+xml",
    },
  },
});

export const {
  DEMO_ROOT,
  SERIES_DIR,
  setupEpisode,
  defineEpisode,
  showIntroSplash,
  showOutroSplash,
  buildSeriesIndex,
} = harness;

export interface FixtureSiteHandle {
  url: string;
  port: number;
  setMode: (mode: "healthy" | "regressed") => void;
  stop: () => Promise<void>;
}

/**
 * Deterministic local HTTP fixture website for offline-safe CLI & local-server demos.
 * Supports switching between "healthy" and "regressed" states for `sitedr diff` demos.
 */
export async function startFixtureTargetSite(
  initialMode: "healthy" | "regressed" = "healthy",
): Promise<FixtureSiteHandle> {
  let mode: "healthy" | "regressed" = initialMode;

  const server = http.createServer((req, res) => {
    const reqUrl = req.url || "/";
    const host = req.headers.host || "127.0.0.1";
    const origin = `http://${host}`;

    if (reqUrl === "/robots.txt") {
      res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(
        [
          "User-agent: GPTBot",
          "Disallow: /",
          "",
          "User-agent: OAI-SearchBot",
          "Allow: /",
          "",
          "User-agent: *",
          "Allow: /",
          `Sitemap: ${origin}/sitemap.xml`,
          "",
        ].join("\n"),
      );
      return;
    }

    if (reqUrl === "/sitemap.xml") {
      res.writeHead(200, { "Content-Type": "application/xml; charset=utf-8" });
      res.end(
        `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${origin}/</loc></url>
  <url><loc>${origin}/docs</loc></url>
</urlset>`,
      );
      return;
    }

    if (reqUrl === "/llms.txt") {
      res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(
        `# Acme Docs\n\n> Developer documentation and API guides.\n\n## Core Guides\n- [Getting Started](${origin}/docs): Quickstart and installation.\n`,
      );
      return;
    }

    if (reqUrl === "/docs") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      if (mode === "healthy") {
        res.end(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Acme Docs — Getting Started</title>
  <meta name="description" content="Install Acme CLI and deploy your first service in two minutes.">
  <link rel="canonical" href="${origin}/docs">
  <meta property="og:title" content="Acme Docs — Getting Started">
  <meta property="og:description" content="Install Acme CLI and deploy your first service in two minutes.">
  <meta property="og:image" content="${origin}/og.png">
  <meta name="twitter:card" content="summary_large_image">
</head>
<body>
  <main><h1>Getting Started</h1><p>Install the CLI and run your first check.</p><a href="/">Home</a></main>
</body>
</html>`);
      } else {
        // Regressed: missing og:image, missing description, missing canonical
        res.end(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Docs</title>
</head>
<body>
  <main><h1>Getting Started</h1><p>Install the CLI and run your first check.</p><a href="/">Home</a></main>
</body>
</html>`);
      }
      return;
    }

    if (reqUrl === "/og.png") {
      // Minimal valid 1x1 PNG
      const png = Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
        "base64",
      );
      res.writeHead(200, { "Content-Type": "image/png" });
      res.end(png);
      return;
    }

    // Default "/" homepage
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    if (mode === "healthy") {
      res.end(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Acme Cloud — Fast Edge Infrastructure</title>
  <meta name="description" content="Deploy globally distributed services with zero-config TLS and observability.">
  <link rel="canonical" href="${origin}/">
  <meta property="og:type" content="website">
  <meta property="og:title" content="Acme Cloud — Fast Edge Infrastructure">
  <meta property="og:description" content="Deploy globally distributed services with zero-config TLS and observability.">
  <meta property="og:image" content="${origin}/og.png">
  <meta name="twitter:card" content="summary_large_image">
</head>
<body>
  <main>
    <h1>Acme Cloud</h1>
    <p>Global edge infrastructure built for reliability and speed.</p>
    <nav><a href="/docs">Documentation</a></nav>
  </main>
</body>
</html>`);
    } else {
      // Regressed homepage: dropped og:image, og:description, canonical, and twitter:card
      res.end(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Acme Cloud</title>
</head>
<body>
  <main>
    <h1>Acme Cloud</h1>
    <p>Global edge infrastructure built for reliability and speed.</p>
    <nav><a href="/docs">Documentation</a></nav>
  </main>
</body>
</html>`);
    }
  });

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = server.address() as AddressInfo;
  const url = `http://127.0.0.1:${addr.port}`;

  return {
    url,
    port: addr.port,
    setMode(next) {
      mode = next;
    },
    stop: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
