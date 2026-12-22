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

const DEAD_HOSTS = new Set(["gitscope.cognotik.com", "hosted.cognotik.com"]);

function stripDeadHosts(report) {
  const isDeadUrl = (u) => {
    if (!u || typeof u !== "string") return false;
    try {
      return DEAD_HOSTS.has(new URL(u).hostname.toLowerCase());
    } catch {
      return [...DEAD_HOSTS].some((h) => u.includes(h));
    }
  };
  const out = structuredClone(report);
  if (Array.isArray(out.sites)) {
    out.sites = out.sites.filter((s) => !DEAD_HOSTS.has(String(s.host || "").toLowerCase()) && !isDeadUrl(s.siteKey));
  }
  if (Array.isArray(out.pages)) {
    out.pages = out.pages.filter((p) => !DEAD_HOSTS.has(String(p.siteHost || "").toLowerCase()) && !isDeadUrl(p.url) && !isDeadUrl(p.finalUrl));
  }
  if (Array.isArray(out.siteEdges)) {
    out.siteEdges = out.siteEdges.filter((e) => !isDeadUrl(e.from) && !isDeadUrl(e.to));
  }
  return out;
}

fs.mkdirSync(demoDir, { recursive: true });

// Sanitize staged report JSON (remove dead DNS hosts like gitscope/hosted)
const cleanedReport = stripDeadHosts(collapseGithubPagesSites(JSON.parse(fs.readFileSync(jsonSrc, "utf8"))));
const stagedJsonPath = path.join(demoDir, ".staged-site-map.json");
fs.writeFileSync(stagedJsonPath, JSON.stringify(cleanedReport), "utf8");

// Re-render HTML using our first-class `sitedr map --from-json` (or worker fallback)
const sitedrBin = path.join(root, "target", "release", "sitedr");
if (fs.existsSync(sitedrBin)) {
  execFileSync(
    sitedrBin,
    [
      "map",
      "--from-json",
      stagedJsonPath,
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
      stagedJsonPath,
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
fs.rmSync(stagedJsonPath, { force: true });

// Ensure SEO metadata (description, canonical, og:image) is present in the staged demo HTML
const demoCanonical = "https://sitedr.cognotik.com/demos/cognotik-crawl/";
const demoOgImage = "https://tools.cognotik.com/companion/site-doctor/og-image.png";
const demoDesc = "Interactive Site Doctor full-site crawl map of the Cognotik Webring with page health, SEO diagnostics, social previews, link graph, and visual snapshots.";
if (fs.existsSync(demoHtmlOut)) {
  let demoHtml = fs.readFileSync(demoHtmlOut, "utf8");
  const headInject = [];
  if (!/<meta\s+name="description"/i.test(demoHtml)) {
    headInject.push(`  <meta name="description" content="${demoDesc}" />`);
  }
  if (!/<link\s+rel="canonical"/i.test(demoHtml)) {
    headInject.push(`  <link rel="canonical" href="${demoCanonical}" />`);
  }
  if (!/<meta\s+property="og:image"/i.test(demoHtml)) {
    headInject.push(`  <meta property="og:type" content="website" />`);
    headInject.push(`  <meta property="og:title" content="Cognotik Webring Full-Site Crawl Map (Site Doctor Demo)" />`);
    headInject.push(`  <meta property="og:description" content="${demoDesc}" />`);
    headInject.push(`  <meta property="og:url" content="${demoCanonical}" />`);
    headInject.push(`  <meta property="og:image" content="${demoOgImage}" />`);
    headInject.push(`  <meta name="twitter:card" content="summary_large_image" />`);
    headInject.push(`  <meta name="twitter:image" content="${demoOgImage}" />`);
  }
  if (headInject.length > 0) {
    demoHtml = demoHtml.replace("</title>", `</title>\n${headInject.join("\n")}`);
    fs.writeFileSync(demoHtmlOut, demoHtml, "utf8");
  }
}

// Sync updated vendor assets (e.g. lazy-loading report-app.js)
const vendorSrc = path.join(root, "worker", "vendor");
const vendorOut = path.join(demoDir, "vendor");
if (fs.existsSync(vendorSrc)) {
  fs.cpSync(vendorSrc, vendorOut, { recursive: true, force: true });
}

// Copy snapshots into dist/demos/cognotik-crawl/snapshots/ (excluding dead hosts)
if (fs.existsSync(snapshotsSrc)) {
  console.log(`Copying snapshots from ${snapshotsSrc} -> ${demoSnapOut}...`);
  fs.cpSync(snapshotsSrc, demoSnapOut, { recursive: true, force: true });
  for (const deadDir of ["gitscope-cognotik-com", "hosted-cognotik-com"]) {
    fs.rmSync(path.join(demoSnapOut, deadDir), { recursive: true, force: true });
  }
}

// Write lightweight demo-summary.json for HomeLanding.tsx
const report = cleanedReport;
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
