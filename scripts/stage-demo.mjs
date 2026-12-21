#!/usr/bin/env node
/**
 * scripts/stage-demo.mjs
 *
 * Stages the published Cognotik full-site crawl report into `dist/demos/cognotik-crawl/`
 * (re-rendered via `sitedr map --from-json` with a "← Back to Site Doctor" header link)
 * and writes a compact `demo-summary.json` for the homepage wrapper.
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { collapseGithubPagesSites } from "../worker/site-grouping.mjs";

const root = path.resolve(import.meta.dirname, "..");
const uberrepoRoot = path.resolve(root, "../../..");

const jsonSrc = process.env.SITEDR_DEMO_JSON
  ? path.resolve(process.env.SITEDR_DEMO_JSON)
  : path.join(uberrepoRoot, "reports", "site-map.json");
const snapshotsSrc = process.env.SITEDR_DEMO_SNAPSHOTS
  ? path.resolve(process.env.SITEDR_DEMO_SNAPSHOTS)
  : path.join(uberrepoRoot, "reports", "snapshots");

const distDir = path.join(root, "dist");
const demoDir = path.join(distDir, "demos", "cognotik-crawl");
const demoHtmlOut = path.join(demoDir, "index.html");
const demoSnapOut = path.join(demoDir, "snapshots");

if (!fs.existsSync(jsonSrc)) {
  console.log(`Skipping demo staging: ${jsonSrc} not found.`);
  process.exit(0);
}

fs.mkdirSync(demoDir, { recursive: true });

// Re-render HTML using our first-class `sitedr map --from-json` (or worker fallback)
const sitedrBin = path.join(root, "target", "release", "sitedr");
if (fs.existsSync(sitedrBin)) {
  execFileSync(
    sitedrBin,
    [
      "map",
      "--from-json",
      jsonSrc,
      "--title",
      "Cognotik Webring Full-Site Crawl Map (Site Doctor Demo)",
      "--home-url",
      "/",
      "--out",
      demoHtmlOut,
    ],
    { stdio: "inherit" },
  );
} else {
  execFileSync(
    "node",
    [
      path.join(root, "worker", "crawl-map.mjs"),
      "--from-json",
      jsonSrc,
      "--title",
      "Cognotik Webring Full-Site Crawl Map (Site Doctor Demo)",
      "--home-url",
      "/",
      "--output",
      demoHtmlOut,
    ],
    { stdio: "inherit" },
  );
}

// Copy snapshots into dist/demos/cognotik-crawl/snapshots/
if (fs.existsSync(snapshotsSrc)) {
  console.log(`Copying snapshots from ${snapshotsSrc} -> ${demoSnapOut}...`);
  fs.cpSync(snapshotsSrc, demoSnapOut, { recursive: true, force: true });
}

// Write lightweight demo-summary.json for HomeLanding.tsx
const report = collapseGithubPagesSites(JSON.parse(fs.readFileSync(jsonSrc, "utf8")));
const totalAssets =
  report.summary?.totalAssets ??
  (report.pages || []).reduce(
    (acc, p) => acc + (p.playwright?.networkSummary?.totalRequests || p.playwright?.networkAssets?.length || 0),
    0,
  );
const summary = {
  generatedAt: report.meta?.generatedAt || new Date().toISOString(),
  totalSites: report.summary?.totalSites ?? 0,
  totalPages: report.summary?.totalPages ?? 0,
  snapshotsCaptured: report.summary?.snapshotsCaptured ?? 0,
  totalAssets,
  pagesWithConsoleErrors: report.summary?.pagesWithConsoleErrors ?? 0,
  pagesWithConsoleWarnings: report.summary?.pagesWithConsoleWarnings ?? 0,
  httpErrorPages: report.summary?.httpErrorPages ?? 0,
  webringCount: report.summary?.byCategory?.webring ?? 0,
  linkedCount: report.summary?.byCategory?.cognotikLinked ?? 0,
  githubPagesCount: report.summary?.byCategory?.githubPages ?? 0,
};

fs.writeFileSync(path.join(distDir, "demo-summary.json"), JSON.stringify(summary, null, 2));
fs.writeFileSync(path.join(root, "public", "demo-summary.json"), JSON.stringify(summary, null, 2));
console.log(`Staged Cognotik demo report -> ${demoDir}`);
