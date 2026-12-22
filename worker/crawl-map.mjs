#!/usr/bin/env node
/**
 * worker/crawl-map.mjs
 *
 * First-class Site Doctor multi-site page-level map crawler & report generator
 * (invoked by `sitedr map ...` or directly via Node.js).
 *
 * Combines:
 *   - Site Doctor (`sitedr audit` / `sitedr preview`) for HTTP/TLS/SEO/social/robots/AI diagnostics
 *   - Playwright for rendering every discovered page, capturing JPEG snapshots,
 *     recording all console logs, uncaught page errors, and full network asset waterfalls.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { renderCrawlHtmlReport } from './crawl-report-html.mjs';
import { createIconProber } from './icon-probe.mjs';
import {
  DEFAULT_DOM_THRESHOLDS,
  captureAnnotatedDom,
  parseViewportsSpec,
} from './dom-annotator.mjs';
import {
  collapseGithubPagesSites,
  isGithubPagesHost,
  mergeFindingGroups,
  mergeSitedrSummaries,
} from './site-grouping.mjs';

const iconProber = createIconProber();

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SITEDR_ROOT = path.resolve(__dirname, '..');

const DEFAULT_SITEDR_BIN = path.join(SITEDR_ROOT, 'target', 'release', 'sitedr');

const USE_COLOR = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
const c = {
  reset: USE_COLOR ? '\x1b[0m' : '',
  bold: USE_COLOR ? '\x1b[1m' : '',
  dim: USE_COLOR ? '\x1b[2m' : '',
  green: USE_COLOR ? '\x1b[32m' : '',
  red: USE_COLOR ? '\x1b[31m' : '',
  yellow: USE_COLOR ? '\x1b[33m' : '',
  cyan: USE_COLOR ? '\x1b[36m' : '',
};

const NON_HTML_EXT_RE =
  /\.(?:md|markdown|mdx|rst|tex|bib|log|yaml|yml|toml|png|jpe?g|gif|webp|avif|svg|ico|bmp|tiff|pdf|zip|gz|tar|tgz|7z|rar|mp3|wav|ogg|flac|mp4|webm|mov|avi|mkv|woff2?|ttf|otf|eot|css|js|mjs|cjs|map|json|xml|rss|atom|txt|csv|tsv|wasm|bin|exe|dmg|apk|deb|rpm|webmanifest|tartlet|ecdc|bpe|stl|obj|glb|gltf|py|rs|ts|tsx|jsx|sh|sql)$/i;

function printHelp() {
  console.log(`
${c.bold}Site Doctor — Page-Level Site Map Crawler${c.reset}

Usage:
  sitedr map [URL...] [options]

Options:
  --allow-domain <domain>     Recursively discover & crawl linked subdomains of <domain> (repeatable)
  --seeds-file <path>         Load extra seed URLs from a text file, JSON array, or module-health.json
  -o, --output <path>         HTML report output path (default: site-map.html)
  --json <path>               JSON report output path (default: <output-stem>.json)
  --snapshots-dir <path>      Directory for Playwright snapshots (default: <output-dir>/snapshots)
  --from-json <path>          Re-render HTML report from an existing JSON file (no crawl)
  --title <text>              Custom report title
  --home-url <url>            Optional back-link URL displayed in the report header
  --sitedr <path>             Path to sitedr binary
  --max-pages <n>             Max pages per site (default: 120)
  --max-depth <n>             Max BFS crawl depth per site (default: 4)
  --max-query-variants <n>    Max distinct query-string variants per base path (default: 5)
  --max-orphans <n>           Max sitemap-only / JS-only extra pages per site (default: 40)
  --site-concurrency <n>      Concurrent sitedr site audits (default: 3)
  --pw-concurrency <n>        Concurrent Playwright page loads (default: 4)
  --pw-timeout <ms>           Playwright navigation timeout in ms (default: 20000)
  --filter <text>             Only crawl sites whose URL, host, or label matches <text>
  --no-playwright             Skip Playwright rendering, snapshots, console & network capture
  --no-sitemap-orphans        Skip inspecting sitemap-only orphan pages
  --viewports <spec>          Comma-separated viewports (default: desktop,laptop,tablet,mobile or name:WxH)
  --dom-min-px <n>            Min element width & height in px for annotated DOM (default: 16)
  --dom-max-parent-pct <n>    Max element area % of nearest annotated parent (default: 90)
  -h, --help                  Show this help text
`.trim());
}

function parseArgs(argv) {
  const args = argv.slice(2);
  const opts = {
    urls: [],
    allowDomains: [],
    seedsFiles: [],
    output: path.resolve('site-map.html'),
    json: null,
    snapshotsDir: null,
    fromJson: null,
    title: null,
    homeUrl: null,
    sitedrBin: process.env.SITEDR_BIN || DEFAULT_SITEDR_BIN,
    maxPages: 120,
    maxDepth: 4,
    maxQueryVariants: 5,
    maxOrphans: 40,
    siteConcurrency: 3,
    pwConcurrency: 4,
    pwTimeout: 20000,
    filter: null,
    usePlaywright: true,
    includeSitemapOrphans: true,
    viewportsSpec: null,
    domMinPx: DEFAULT_DOM_THRESHOLDS.minPx,
    domMaxParentPct: DEFAULT_DOM_THRESHOLDS.maxParentPct,
    help: false,
  };

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '-h' || a === '--help') {
      opts.help = true;
    } else if (a === '--allow-domain' && args[i + 1]) {
      opts.allowDomains.push(args[++i].toLowerCase().replace(/^\*\./, '').replace(/^\./, ''));
    } else if (a.startsWith('--allow-domain=')) {
      opts.allowDomains.push(a.slice('--allow-domain='.length).toLowerCase().replace(/^\*\./, '').replace(/^\./, ''));
    } else if (a === '--seeds-file' && args[i + 1]) {
      opts.seedsFiles.push(path.resolve(args[++i]));
    } else if (a.startsWith('--seeds-file=')) {
      opts.seedsFiles.push(path.resolve(a.slice('--seeds-file='.length)));
    } else if ((a === '-o' || a === '--output' || a === '--out') && args[i + 1]) {
      opts.output = path.resolve(args[++i]);
    } else if (a.startsWith('--output=')) {
      opts.output = path.resolve(a.slice('--output='.length));
    } else if (a.startsWith('--out=')) {
      opts.output = path.resolve(a.slice('--out='.length));
    } else if (a === '--json' && args[i + 1]) {
      opts.json = path.resolve(args[++i]);
    } else if (a.startsWith('--json=')) {
      opts.json = path.resolve(a.slice('--json='.length));
    } else if (a === '--snapshots-dir' && args[i + 1]) {
      opts.snapshotsDir = path.resolve(args[++i]);
    } else if (a.startsWith('--snapshots-dir=')) {
      opts.snapshotsDir = path.resolve(a.slice('--snapshots-dir='.length));
    } else if (a === '--from-json' && args[i + 1]) {
      opts.fromJson = path.resolve(args[++i]);
    } else if (a.startsWith('--from-json=')) {
      opts.fromJson = path.resolve(a.slice('--from-json='.length));
    } else if (a === '--title' && args[i + 1]) {
      opts.title = args[++i];
    } else if (a.startsWith('--title=')) {
      opts.title = a.slice('--title='.length);
    } else if (a === '--home-url' && args[i + 1]) {
      opts.homeUrl = args[++i];
    } else if (a.startsWith('--home-url=')) {
      opts.homeUrl = a.slice('--home-url='.length);
    } else if (a === '--sitedr' && args[i + 1]) {
      opts.sitedrBin = path.resolve(args[++i]);
    } else if (a.startsWith('--sitedr=')) {
      opts.sitedrBin = path.resolve(a.slice('--sitedr='.length));
    } else if (a === '--max-pages' && args[i + 1]) {
      opts.maxPages = Math.max(1, Number.parseInt(args[++i], 10) || 120);
    } else if (a.startsWith('--max-pages=')) {
      opts.maxPages = Math.max(1, Number.parseInt(a.slice('--max-pages='.length), 10) || 120);
    } else if (a === '--max-depth' && args[i + 1]) {
      const v = Number.parseInt(args[++i], 10);
      opts.maxDepth = Number.isNaN(v) ? 4 : Math.max(0, v);
    } else if (a.startsWith('--max-depth=')) {
      const v = Number.parseInt(a.slice('--max-depth='.length), 10);
      opts.maxDepth = Number.isNaN(v) ? 4 : Math.max(0, v);
    } else if (a === '--max-query-variants' && args[i + 1]) {
      const v = Number.parseInt(args[++i], 10);
      opts.maxQueryVariants = Number.isNaN(v) ? 5 : Math.max(0, v);
    } else if (a.startsWith('--max-query-variants=')) {
      const v = Number.parseInt(a.slice('--max-query-variants='.length), 10);
      opts.maxQueryVariants = Number.isNaN(v) ? 5 : Math.max(0, v);
    } else if (a === '--max-orphans' && args[i + 1]) {
      const v = Number.parseInt(args[++i], 10);
      opts.maxOrphans = Number.isNaN(v) ? 40 : Math.max(0, v);
    } else if (a.startsWith('--max-orphans=')) {
      const v = Number.parseInt(a.slice('--max-orphans='.length), 10);
      opts.maxOrphans = Number.isNaN(v) ? 40 : Math.max(0, v);
    } else if (a === '--site-concurrency' && args[i + 1]) {
      opts.siteConcurrency = Math.max(1, Number.parseInt(args[++i], 10) || 3);
    } else if (a.startsWith('--site-concurrency=')) {
      opts.siteConcurrency = Math.max(1, Number.parseInt(a.slice('--site-concurrency='.length), 10) || 3);
    } else if (a === '--pw-concurrency' && args[i + 1]) {
      opts.pwConcurrency = Math.max(1, Number.parseInt(args[++i], 10) || 4);
    } else if (a.startsWith('--pw-concurrency=')) {
      opts.pwConcurrency = Math.max(1, Number.parseInt(a.slice('--pw-concurrency='.length), 10) || 4);
    } else if (a === '--pw-timeout' && args[i + 1]) {
      opts.pwTimeout = Math.max(3000, Number.parseInt(args[++i], 10) || 20000);
    } else if (a.startsWith('--pw-timeout=')) {
      opts.pwTimeout = Math.max(3000, Number.parseInt(a.slice('--pw-timeout='.length), 10) || 20000);
    } else if (a === '--filter' && args[i + 1]) {
      opts.filter = args[++i];
    } else if (a.startsWith('--filter=')) {
      opts.filter = a.slice('--filter='.length);
    } else if (a === '--no-playwright') {
      opts.usePlaywright = false;
    } else if (a === '--no-sitemap-orphans') {
      opts.includeSitemapOrphans = false;
    } else if (a === '--viewports' && args[i + 1]) {
      opts.viewportsSpec = args[++i];
    } else if (a.startsWith('--viewports=')) {
      opts.viewportsSpec = a.slice('--viewports='.length);
    } else if (a === '--dom-min-px' && args[i + 1]) {
      const v = Number.parseInt(args[++i], 10);
      if (!Number.isNaN(v) && v >= 1) opts.domMinPx = v;
    } else if (a.startsWith('--dom-min-px=')) {
      const v = Number.parseInt(a.slice('--dom-min-px='.length), 10);
      if (!Number.isNaN(v) && v >= 1) opts.domMinPx = v;
    } else if (a === '--dom-max-parent-pct' && args[i + 1]) {
      const v = Number.parseInt(args[++i], 10);
      if (!Number.isNaN(v) && v >= 1 && v <= 100) opts.domMaxParentPct = v;
    } else if (a.startsWith('--dom-max-parent-pct=')) {
      const v = Number.parseInt(a.slice('--dom-max-parent-pct='.length), 10);
      if (!Number.isNaN(v) && v >= 1 && v <= 100) opts.domMaxParentPct = v;
    } else if (!a.startsWith('-')) {
      opts.urls.push(a);
    } else {
      throw new Error(`Unknown argument: ${a}`);
    }
  }

  if (!opts.json) {
    const ext = path.extname(opts.output);
    const stem = ext ? opts.output.slice(0, -ext.length) : opts.output;
    opts.json = `${stem}.json`;
  }
  if (!opts.snapshotsDir) {
    opts.snapshotsDir = path.join(path.dirname(opts.output), 'snapshots');
  }
  opts.viewports = parseViewportsSpec(opts.viewportsSpec);
  opts.domThresholds = {
    minPx: opts.domMinPx,
    maxParentPct: opts.domMaxParentPct,
  };
  return opts;
}

function matchesAllowedDomain(hostname, allowDomains) {
  if (!hostname || !allowDomains.length) return false;
  const h = hostname.toLowerCase();
  return allowDomains.some((d) => h === d || h.endsWith(`.${d}`));
}

function isHtmlLikeUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    if (NON_HTML_EXT_RE.test(u.pathname)) return false;
    return true;
  } catch {
    return false;
  }
}

function normalizePageUrl(rawUrl, allowDomains = []) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    u.hash = '';
    if (matchesAllowedDomain(u.hostname, allowDomains) || isGithubPagesHost(u.hostname)) {
      u.protocol = 'https:';
    }
    if (u.pathname.endsWith('/index.html')) {
      u.pathname = u.pathname.slice(0, -'index.html'.length);
    }
    return u.toString();
  } catch {
    return null;
  }
}

function pageKey(rawUrl, allowDomains = []) {
  const norm = normalizePageUrl(rawUrl, allowDomains);
  if (!norm) return String(rawUrl || '').trim();
  return norm.replace(/\/+$/, '');
}

function slugifySite(siteKey) {
  return siteKey
    .replace(/^https?:\/\//i, '')
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, 80);
}

function hashShort(str) {
  return crypto.createHash('sha1').update(String(str)).digest('hex').slice(0, 12);
}

function hostSiteKey(hostname) {
  return `https://${hostname.toLowerCase()}/`;
}

function makeSiteDescriptor(rawUrl, { category = 'seed', label = null, modulePath = null, repoSlug = null, discoveredFrom = ['cli'] } = {}, allowDomains = []) {
  const u = new URL(rawUrl);
  const host = u.hostname.toLowerCase();
  const hostWithPort = u.host.toLowerCase();
  if (isGithubPagesHost(host)) {
    const domainKey = `https://${hostWithPort}/`;
    let basePath = u.pathname || '/';
    if (!basePath.endsWith('/')) basePath += '/';
    const seedEntry = `https://${hostWithPort}${basePath}`;
    return {
      key: domainKey,
      seedUrl: domainKey,
      seedUrls: [seedEntry],
      host,
      scopePrefix: '/',
      category: matchesAllowedDomain(host, allowDomains) ? category : category === 'seed' ? 'github-pages' : category,
      label: hostWithPort,
      modulePath: modulePath || null,
      modulePaths: modulePath ? [modulePath] : [],
      repoSlug: repoSlug || null,
      repoSlugs: repoSlug ? [repoSlug] : [],
      discoveredFrom: [...discoveredFrom],
    };
  }
  if (matchesAllowedDomain(host, allowDomains) || u.pathname === '/' || u.pathname === '') {
    const key = `${u.protocol === 'http:' && !matchesAllowedDomain(host, allowDomains) ? 'http:' : 'https:'}//${hostWithPort}/`;
    return {
      key,
      seedUrl: key,
      seedUrls: [key],
      host,
      scopePrefix: '/',
      category,
      label: label || hostWithPort,
      modulePath,
      modulePaths: modulePath ? [modulePath] : [],
      repoSlug,
      repoSlugs: repoSlug ? [repoSlug] : [],
      discoveredFrom: [...discoveredFrom],
    };
  }
  let basePath = u.pathname || '/';
  if (!basePath.endsWith('/')) basePath += '/';
  const key = `${u.protocol}//${hostWithPort}${basePath}`;
  return {
    key,
    seedUrl: key,
    seedUrls: [key],
    host,
    scopePrefix: basePath,
    category,
    label: label || `${hostWithPort}${basePath}`,
    modulePath,
    modulePaths: modulePath ? [modulePath] : [],
    repoSlug,
    repoSlugs: repoSlug ? [repoSlug] : [],
    discoveredFrom: [...discoveredFrom],
  };
}

function isInSiteScope(rawUrl, site) {
  try {
    const u = new URL(rawUrl);
    if (u.hostname.toLowerCase() !== site.host.toLowerCase()) return false;
    if (site.scopePrefix && site.scopePrefix !== '/') {
      const p = u.pathname.endsWith('/') ? u.pathname : `${u.pathname}/`;
      return p.startsWith(site.scopePrefix) || u.pathname === site.scopePrefix.slice(0, -1);
    }
    return true;
  } catch {
    return false;
  }
}

function loadSeedSites(opts) {
  const sitesByKey = new Map();

  const upsert = (desc) => {
    const existing = sitesByKey.get(desc.key);
    if (existing) {
      if (!Array.isArray(existing.seedUrls)) existing.seedUrls = [existing.seedUrl];
      for (const su of desc.seedUrls || [desc.seedUrl]) {
        if (su && !existing.seedUrls.includes(su)) existing.seedUrls.push(su);
      }
      if (!Array.isArray(existing.modulePaths)) existing.modulePaths = existing.modulePath ? [existing.modulePath] : [];
      for (const mp of desc.modulePaths || (desc.modulePath ? [desc.modulePath] : [])) {
        if (mp && !existing.modulePaths.includes(mp)) existing.modulePaths.push(mp);
      }
      if (!Array.isArray(existing.repoSlugs)) existing.repoSlugs = existing.repoSlug ? [existing.repoSlug] : [];
      for (const rs of desc.repoSlugs || (desc.repoSlug ? [desc.repoSlug] : [])) {
        if (rs && !existing.repoSlugs.includes(rs)) existing.repoSlugs.push(rs);
      }
      if (isGithubPagesHost(existing.host)) {
        existing.modulePath = existing.modulePaths.length === 1 ? existing.modulePaths[0] : null;
        existing.repoSlug = existing.repoSlugs.length === 1 ? existing.repoSlugs[0] : null;
      } else {
        if (!existing.repoSlug && desc.repoSlug) existing.repoSlug = desc.repoSlug;
        if (!existing.modulePath && desc.modulePath) existing.modulePath = desc.modulePath;
      }
      for (const src of desc.discoveredFrom) {
        if (!existing.discoveredFrom.includes(src)) existing.discoveredFrom.push(src);
      }
    } else {
      sitesByKey.set(desc.key, desc);
    }
  };

  for (const rawUrl of opts.urls) {
    const normalized = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    upsert(makeSiteDescriptor(normalized, { category: 'seed', discoveredFrom: ['cli'] }, opts.allowDomains));
  }

  for (const filePath of opts.seedsFiles) {
    if (!fs.existsSync(filePath)) {
      throw new Error(`Seeds file not found: ${filePath}`);
    }
    const text = fs.readFileSync(filePath, 'utf8').trim();
    if (filePath.endsWith('.json')) {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (typeof item === 'string') {
            upsert(makeSiteDescriptor(item, { category: 'seed', discoveredFrom: [path.basename(filePath)] }, opts.allowDomains));
          } else if (item && item.url) {
            upsert(
              makeSiteDescriptor(
                item.url,
                {
                  category: item.category || 'seed',
                  label: item.label || item.name || null,
                  modulePath: item.modulePath || null,
                  repoSlug: item.repoSlug || null,
                  discoveredFrom: item.discoveredFrom || [path.basename(filePath)],
                },
                opts.allowDomains
              )
            );
          }
        }
      } else if (parsed && Array.isArray(parsed.modules)) {
        // Cognotik module-health.json format
        for (const mod of parsed.modules) {
          const pagesUrl = mod.github?.pages?.enabled ? mod.github.pages.url : null;
          if (pagesUrl) {
            try {
              const u = new URL(pagesUrl);
              const isAllowed = matchesAllowedDomain(u.hostname, opts.allowDomains);
              upsert(
                makeSiteDescriptor(
                  pagesUrl,
                  {
                    category: isAllowed ? 'linked' : 'github-pages',
                    label: mod.path || u.hostname,
                    modulePath: mod.path || null,
                    repoSlug: mod.repoSlug || null,
                    discoveredFrom: ['module-health'],
                  },
                  opts.allowDomains
                )
              );
            } catch {
              // ignore
            }
          }
          const homepage = mod.github?.repo?.homepage;
          if (homepage && /^https?:\/\//i.test(homepage)) {
            try {
              const u = new URL(homepage);
              if (matchesAllowedDomain(u.hostname, opts.allowDomains)) {
                upsert(
                  makeSiteDescriptor(
                    homepage,
                    {
                      category: 'linked',
                      label: mod.path || u.hostname,
                      modulePath: mod.path || null,
                      repoSlug: mod.repoSlug || null,
                      discoveredFrom: [`module-health:${mod.path}`],
                    },
                    opts.allowDomains
                  )
                );
              }
            } catch {
              // ignore
            }
          }
        }
      }
    } else {
      for (const line of text.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        upsert(makeSiteDescriptor(trimmed, { category: 'seed', discoveredFrom: [path.basename(filePath)] }, opts.allowDomains));
      }
    }
  }

  return [...sitesByKey.values()];
}

async function mapPool(items, concurrency, worker) {
  const results = new Array(items.length);
  let nextIdx = 0;

  async function runWorker() {
    while (nextIdx < items.length) {
      const idx = nextIdx++;
      results[idx] = await worker(items[idx], idx);
    }
  }

  const count = Math.min(concurrency, Math.max(1, items.length));
  await Promise.all(Array.from({ length: count }, () => runWorker()));
  return results;
}

function isHtmlContentType(ct) {
  if (!ct) return true;
  const lower = String(ct).toLowerCase();
  return lower.includes('text/html') || lower.includes('application/xhtml');
}

function createQueryVariantTracker(maxVariants) {
  const byBase = new Map();
  return function allowUrl(rawUrl) {
    try {
      const u = new URL(rawUrl);
      if (!u.search || u.search === '?') return true;
      const base = `${u.origin}${u.pathname.replace(/\/+$/, '')}`;
      let seen = byBase.get(base);
      if (!seen) {
        seen = new Set();
        byBase.set(base, seen);
      }
      if (seen.has(u.search)) return true;
      if (seen.size >= maxVariants) return false;
      seen.add(u.search);
      return true;
    } catch {
      return false;
    }
  };
}

async function runSitedrAudit(sitedrBin, seedUrl, { maxPages, maxDepth, maxQueryVariants }) {
  const tmpFile = path.join(os.tmpdir(), `sitedr-audit-${hashShort(seedUrl)}-${Date.now()}.json`);
  try {
    const { stderr } = await execFileAsync(
      sitedrBin,
      [
        'audit',
        seedUrl,
        '--max-pages',
        String(maxPages),
        '--max-depth',
        String(maxDepth),
        '--max-query-variants',
        String(maxQueryVariants),
        '--concurrency',
        '6',
        '--browser',
        'off',
        '--format',
        'json',
        '--out',
        tmpFile,
      ],
      { timeout: 180_000, maxBuffer: 32 * 1024 * 1024 }
    );
    const raw = fs.readFileSync(tmpFile, 'utf8');
    return { ok: true, report: JSON.parse(raw), stderr: stderr.trim() };
  } catch (err) {
    return {
      ok: false,
      report: null,
      error: (err.stderr || err.message || String(err)).trim().split('\n')[0],
    };
  } finally {
    try {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    } catch {
      // ignore
    }
  }
}

async function runSitedrPreview(sitedrBin, url) {
  try {
    const { stdout } = await execFileAsync(sitedrBin, ['preview', url, '--json'], {
      timeout: 35_000,
      maxBuffer: 16 * 1024 * 1024,
    });
    return { ok: true, page: JSON.parse(stdout) };
  } catch (err) {
    return {
      ok: false,
      page: null,
      error: (err.stderr || err.message || String(err)).trim().split('\n')[0],
    };
  }
}

function loadPlaywright() {
  const candidates = [
    path.join(__dirname, 'node_modules', 'playwright'),
    path.join(__dirname, 'node_modules', 'playwright-core'),
    path.join(SITEDR_ROOT, 'node_modules', 'playwright'),
    'playwright',
    'playwright-core',
  ];
  for (const cand of candidates) {
    try {
      return require(cand);
    } catch {
      // try next
    }
  }
  throw new Error('Playwright not found. Install dependencies in site-doctor/worker (`npm install`).');
}

function findCachedChromium() {
  const cacheDir = path.join(os.homedir(), '.cache', 'ms-playwright');
  if (!fs.existsSync(cacheDir)) return null;
  const entries = fs
    .readdirSync(cacheDir)
    .filter((d) => /^chromium(?:_headless_shell)?-\d+$/.test(d))
    .sort()
    .reverse();

  const relCandidates = [
    'chrome-linux/chrome',
    'chrome-linux64/chrome',
    'chrome-headless-shell-linux64/chrome-headless-shell',
    'chrome-linux/headless_shell',
  ];

  for (const dir of entries) {
    for (const rel of relCandidates) {
      const full = path.join(cacheDir, dir, rel);
      if (fs.existsSync(full)) return full;
    }
  }
  return null;
}

async function launchBrowser() {
  const pw = loadPlaywright();
  const launchOpts = {
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  };
  try {
    return await pw.chromium.launch(launchOpts);
  } catch (err) {
    const cached = findCachedChromium();
    if (cached) {
      console.log(`${c.dim}  Using cached Chromium executable: ${cached}${c.reset}`);
      return await pw.chromium.launch({ ...launchOpts, executablePath: cached });
    }
    throw err;
  }
}

async function inspectWithPlaywright(
  browser,
  url,
  { siteSlug, snapshotsDir, reportDir, timeoutMs, viewports, domThresholds }
) {
  const activeViewports = viewports && viewports.length > 0 ? viewports : parseViewportsSpec(null);
  const initialVp =
    activeViewports.find((v) => v.id === 'laptop') ||
    activeViewports.find((v) => v.id === 'desktop') ||
    activeViewports[0];

  const context = await browser.newContext({
    viewport: { width: initialVp.width, height: initialVp.height },
    ignoreHTTPSErrors: true,
    userAgent:
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 SiteDoctorMap/1.0',
  });

  const page = await context.newPage();
  const consoleLogs = [];
  const consoleCounts = { error: 0, warning: 0, log: 0, info: 0, debug: 0, other: 0, total: 0 };
  const pageErrors = [];
  const failedRequests = [];
  const httpErrors = [];
  const navStart = Date.now();
  const reqMap = new Map();
  const networkAssets = [];

  page.on('console', (msg) => {
    const rawType = msg.type();
    const type = rawType === 'warn' ? 'warning' : rawType;
    consoleCounts.total++;
    if (type in consoleCounts) consoleCounts[type]++;
    else consoleCounts.other++;

    if (type === 'error' || type === 'warning' || consoleLogs.length < 200) {
      const loc = msg.location();
      consoleLogs.push({
        type,
        text: msg.text().slice(0, 1500),
        location: loc?.url ? `${loc.url}${loc.lineNumber ? `:${loc.lineNumber}` : ''}` : null,
      });
    }
  });

  page.on('pageerror', (err) => {
    pageErrors.push({
      message: (err?.message || String(err)).slice(0, 1500),
      stack: err?.stack ? String(err.stack).slice(0, 1500) : null,
    });
  });

  page.on('request', (req) => {
    const u = req.url();
    if (!u.startsWith('http://') && !u.startsWith('https://')) return;
    if (networkAssets.length >= 250) return;
    const entry = {
      url: u.slice(0, 320),
      fullUrl: u,
      method: req.method(),
      type: req.resourceType(),
      status: null,
      startMs: Math.max(0, Date.now() - navStart),
      durationMs: null,
      size: null,
      contentType: null,
      failure: null,
    };
    reqMap.set(req, entry);
    networkAssets.push(entry);
  });

  page.on('requestfailed', (req) => {
    const failureText = req.failure()?.errorText || 'failed';
    const entry = reqMap.get(req);
    if (entry) {
      entry.status = 0;
      entry.failure = failureText;
      entry.durationMs = Math.max(0, Date.now() - navStart - entry.startMs);
    }
    if (failureText === 'net::ERR_ABORTED') return;
    failedRequests.push({
      url: req.url().slice(0, 500),
      method: req.method(),
      resourceType: req.resourceType(),
      failure: failureText,
    });
  });

  page.on('response', (res) => {
    const status = res.status();
    const req = res.request();
    const entry = reqMap.get(req);
    if (entry) {
      entry.status = status;
      const headers = res.headers();
      const ct = headers['content-type'];
      if (ct) entry.contentType = ct.split(';')[0].trim().slice(0, 60);
      const cl = Number.parseInt(headers['content-length'] || '', 10);
      if (!Number.isNaN(cl) && cl >= 0) entry.size = cl;
      entry.durationMs = Math.max(0, Date.now() - navStart - entry.startMs);
    }
    if (status >= 400) {
      httpErrors.push({
        url: res.url().slice(0, 500),
        status,
        statusText: res.statusText() || '',
        resourceType: req.resourceType(),
      });
    }
  });

  page.on('requestfinished', (req) => {
    const entry = reqMap.get(req);
    if (!entry) return;
    const timing = req.timing();
    if (timing && typeof timing.responseEnd === 'number' && timing.responseEnd >= 0) {
      entry.durationMs = Math.round(timing.responseEnd);
    } else {
      entry.durationMs = Math.max(0, Date.now() - navStart - entry.startMs);
    }
  });

  const start = Date.now();
  let loaded = false;
  let loadError = null;
  let httpStatus = null;
  let mainContentType = null;
  let finalUrl = url;
  let renderedTitle = null;
  let renderedLinks = [];
  let snapshotRelPath = null;
  let viewportSnapshots = [];
  let icons = [];
  let iconSummary = { primaryUrl: null, primaryFormat: null, totalCount: 0, okCount: 0, brokenCount: 0, uniqueHashes: 0 };

  try {
    let response = null;
    try {
      response = await page.goto(url, { waitUntil: 'networkidle', timeout: timeoutMs });
    } catch {
      response = await page.goto(url, { waitUntil: 'load', timeout: timeoutMs });
    }
    await page.waitForTimeout(400);

    loaded = true;
    httpStatus = response ? response.status() : null;
    mainContentType = response ? (response.headers()['content-type'] || null) : null;
    finalUrl = page.url() || url;

    const domInfo = await page.evaluate(async () => {
      const links = [];
      for (const a of document.querySelectorAll('a[href]')) {
        const href = a.href;
        if (href && (href.startsWith('http://') || href.startsWith('https://'))) {
          links.push(href);
        }
      }
      const rawIcons = [];
      const absUrl = (href, base = location.href) => {
        try { return new URL(href, base).toString(); } catch { return null; }
      };
      for (const el of document.querySelectorAll('link[rel]')) {
        const rel = (el.getAttribute('rel') || '').toLowerCase().trim();
        if (/\bicon\b|apple-touch-icon|mask-icon|fluid-icon/.test(rel)) {
          const u = absUrl(el.getAttribute('href'));
          if (u) rawIcons.push({ url: u, rel, sizes: el.getAttribute('sizes') || null, type: el.getAttribute('type') || null, purpose: null, source: 'html' });
        }
      }
      const msTile = document.querySelector('meta[name="msapplication-TileImage"]')?.getAttribute('content');
      if (msTile) {
        const u = absUrl(msTile);
        if (u) rawIcons.push({ url: u, rel: 'msapplication-TileImage', sizes: null, type: null, purpose: null, source: 'meta' });
      }
      const manifestHref = document.querySelector('link[rel="manifest"]')?.getAttribute('href');
      if (manifestHref) {
        const manifestUrl = absUrl(manifestHref);
        if (manifestUrl) {
          try {
            const resp = await fetch(manifestUrl);
            if (resp.ok) {
              const mj = await resp.json();
              for (const ic of mj?.icons || []) {
                const u = absUrl(ic.src, manifestUrl);
                if (u) rawIcons.push({ url: u, rel: 'manifest-icon', sizes: ic.sizes || null, type: ic.type || null, purpose: ic.purpose || null, source: 'manifest' });
              }
            }
          } catch {}
        }
      }
      const fallbackIco = absUrl('/favicon.ico', location.origin);
      if (fallbackIco) rawIcons.push({ url: fallbackIco, rel: 'favicon.ico', sizes: null, type: null, purpose: null, source: 'default-fallback' });

      const perfEntries = (performance.getEntriesByType('resource') || []).map((e) => ({
        name: e.name,
        startTime: Math.round(e.startTime),
        duration: Math.round(e.duration),
        transferSize: typeof e.transferSize === 'number' && e.transferSize > 0 ? e.transferSize : null,
        encodedBodySize: typeof e.encodedBodySize === 'number' && e.encodedBodySize > 0 ? e.encodedBodySize : null,
      }));
      return {
        title: document.title || null,
        links: Array.from(new Set(links)).slice(0, 500),
        rawIcons,
        perfEntries,
      };
    });

    renderedTitle = domInfo.title;
    renderedLinks = domInfo.links;
    const iconProbeRes = await iconProber.probePageIcons(domInfo.rawIcons || []);
    icons = iconProbeRes.icons;
    iconSummary = iconProbeRes.summary;

    const perfByUrl = new Map();
    for (const pe of domInfo.perfEntries || []) {
      if (!perfByUrl.has(pe.name)) perfByUrl.set(pe.name, pe);
    }
    for (const asset of networkAssets) {
      const pe = perfByUrl.get(asset.fullUrl);
      if (pe) {
        if (asset.size == null) asset.size = pe.transferSize ?? pe.encodedBodySize ?? null;
        if (pe.startTime >= 0) asset.startMs = pe.startTime;
        if (pe.duration >= 0) asset.durationMs = pe.duration;
      }
    }

    const siteSnapDir = path.join(snapshotsDir, siteSlug);
    fs.mkdirSync(siteSnapDir, { recursive: true });
    const baseHash = hashShort(url);

    for (const vp of activeViewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
      await page.waitForTimeout(180);

      const snapFile = path.join(siteSnapDir, `${baseHash}.${vp.id}.jpg`);
      await page.screenshot({ path: snapFile, type: 'jpeg', quality: 75, fullPage: false });
      const imagePath = path.relative(reportDir, snapFile).split(path.sep).join('/');

      let domPath = null;
      let domMeta = {
        scrollWidth: vp.width,
        scrollHeight: vp.height,
        clientWidth: vp.width,
        clientHeight: vp.height,
        overflowPx: 0,
        annotatedElementCount: 0,
        totalElementCount: 0,
      };
      try {
        const domRes = await captureAnnotatedDom(page, vp, domThresholds);
        const domFile = path.join(siteSnapDir, `${baseHash}.${vp.id}.dom.html`);
        fs.writeFileSync(domFile, domRes.html, 'utf8');
        domPath = path.relative(reportDir, domFile).split(path.sep).join('/');
        domMeta = {
          scrollWidth: domRes.scrollWidth,
          scrollHeight: domRes.scrollHeight,
          clientWidth: domRes.clientWidth,
          clientHeight: domRes.clientHeight,
          overflowPx: domRes.overflowPx,
          annotatedElementCount: domRes.annotatedElementCount,
          totalElementCount: domRes.totalElementCount,
        };
      } catch {
        // ignore DOM annotation failures on non-HTML/broken documents
      }

      viewportSnapshots.push({
        id: vp.id,
        label: vp.label,
        width: vp.width,
        height: vp.height,
        imagePath,
        domPath,
        ...domMeta,
      });
    }

    const primarySnap =
      viewportSnapshots.find((s) => s.id === 'laptop') ||
      viewportSnapshots.find((s) => s.id === 'desktop') ||
      viewportSnapshots[0] ||
      null;
    snapshotRelPath = primarySnap ? primarySnap.imagePath : null;
  } catch (err) {
    loadError = (err?.message || String(err)).split('\n')[0].slice(0, 400);
    try {
      const siteSnapDir = path.join(snapshotsDir, siteSlug);
      fs.mkdirSync(siteSnapDir, { recursive: true });
      const snapFile = path.join(siteSnapDir, `${hashShort(url)}.jpg`);
      await page.screenshot({ path: snapFile, type: 'jpeg', quality: 70, fullPage: false });
      snapshotRelPath = path.relative(reportDir, snapFile).split(path.sep).join('/');
    } catch {
      // ignore
    }
  } finally {
    await context.close().catch(() => {});
  }

  const cleanAssets = networkAssets
    .filter((a) => a.failure !== 'net::ERR_ABORTED')
    .slice(0, 200)
    .map(({ fullUrl, ...rest }) => rest);

  let totalBytes = 0;
  let failedCount = 0;
  let errorStatusCount = 0;
  let slowCount = 0;
  let maxEndMs = 0;
  for (const a of cleanAssets) {
    if (typeof a.size === 'number') totalBytes += a.size;
    if (a.failure) failedCount++;
    if (typeof a.status === 'number' && a.status >= 400) errorStatusCount++;
    if (typeof a.durationMs === 'number' && a.durationMs >= 1000) slowCount++;
    const endMs = (a.startMs || 0) + (a.durationMs || 0);
    if (endMs > maxEndMs) maxEndMs = endMs;
  }

  return {
    loaded,
    loadError,
    httpStatus,
    mainContentType,
    finalUrl,
    loadTimeMs: Date.now() - start,
    renderedTitle,
    snapshotPath: snapshotRelPath,
    snapshots: viewportSnapshots,
    consoleLogs,
    consoleCounts,
    pageErrors,
    failedRequests: failedRequests.slice(0, 50),
    httpErrors: httpErrors.slice(0, 50),
    networkAssets: cleanAssets,
    networkSummary: {
      totalRequests: cleanAssets.length,
      failedCount,
      errorStatusCount,
      slowCount,
      totalBytes,
      timelineMs: maxEndMs || Date.now() - start,
    },
    icons,
    iconSummary,
    renderedLinks,
  };
}

function summarizeSitedrPage(p, allowDomains) {
  const diagnostics = (p.diagnostics || []).map((d) => ({
    id: d.rule_id || d.id,
    domain: d.domain,
    severity: d.severity,
    title: d.title,
    message: d.message,
    fix: d.remediation || d.fix || null,
  }));
  const diagCounts = { error: 0, warning: 0, info: 0, pass: 0 };
  for (const d of diagnostics) {
    if (d.severity in diagCounts) diagCounts[d.severity]++;
  }

  const outboundLinks = [];
  const allResolvedLinks = new Set();
  const linkedHosts = new Set();
  for (const link of p.extracted?.links || []) {
    const target = link.resolved_url || link.href;
    if (!target) continue;
    try {
      const u = new URL(target);
      if (u.protocol === 'http:' || u.protocol === 'https:') {
        const norm = normalizePageUrl(u.toString(), allowDomains);
        if (norm && isHtmlLikeUrl(norm)) allResolvedLinks.add(norm);
      }
      if (matchesAllowedDomain(u.hostname, allowDomains)) {
        linkedHosts.add(u.hostname.toLowerCase());
      }
      if (!link.is_internal && (u.protocol === 'http:' || u.protocol === 'https:')) {
        outboundLinks.push(target);
      }
    } catch {
      // ignore
    }
  }

  const socialCards = (p.social?.cards || []).map((card) => ({
    platform: card.platform,
    cardType: card.card_type,
    title: card.title || '',
    description: card.description || '',
    imageUrl: card.image_url || null,
    displayUrl: card.display_url || '',
    accentColor: card.accent_color || null,
    titleSource: card.title_source || null,
    descriptionSource: card.description_source || null,
    imageSource: card.image_source || null,
    titleTruncated: Boolean(card.title_truncated),
    descriptionTruncated: Boolean(card.description_truncated),
    imageProbe: card.image_probe
      ? {
          status: card.image_probe.status,
          contentType: card.image_probe.content_type || null,
          byteSize: card.image_probe.byte_size ?? null,
          width: card.image_probe.width ?? null,
          height: card.image_probe.height ?? null,
          error: card.image_probe.error || null,
        }
      : null,
    warnings: card.warnings || [],
  }));

  return {
    url: p.url,
    finalUrl: p.final_url || p.url,
    status: p.status ?? 0,
    title: p.extracted?.title || null,
    metaDescription: p.extracted?.meta_description || null,
    canonical: p.extracted?.canonical || null,
    wordCount: p.extracted?.word_count ?? null,
    linkCount: (p.extracted?.links || []).length,
    redirectCount: Math.max(0, (p.redirect_chain || []).length - 1),
    social: {
      cards: socialCards,
      missingTags: p.social?.missing_tags || [],
    },
    diagnostics,
    diagCounts,
    observers: (p.observers || []).map((o) => ({
      persona: o.persona,
      label: o.label,
      verdict: o.verdict,
    })),
    linkedHosts: [...linkedHosts].sort(),
    outboundLinkCount: outboundLinks.length,
    _rawLinks: [...allResolvedLinks],
  };
}

function buildInterPageLinks(allPages, allowDomains) {
  const byKey = new Map();
  for (const p of allPages) {
    byKey.set(pageKey(p.finalUrl, allowDomains), p);
    p.links = {
      outgoing: [],
      incoming: [],
      outgoingCount: 0,
      incomingCount: 0,
      inCrawlOutCount: 0,
      externalOutCount: 0,
    };
  }

  for (const p of allPages) {
    const srcKey = pageKey(p.finalUrl, allowDomains);
    const rawSet = new Set();
    for (const u of p.sitedr?._rawLinks || []) rawSet.add(u);
    for (const u of p._pwLinks || []) rawSet.add(u);

    const seenTargetKeys = new Set();
    const inCrawlOut = [];
    const extOut = [];

    for (const rawUrl of rawSet) {
      const norm = normalizePageUrl(rawUrl, allowDomains);
      if (!norm || !isHtmlLikeUrl(norm)) continue;
      const tKey = pageKey(norm, allowDomains);
      if (tKey === srcKey || seenTargetKeys.has(tKey)) continue;
      seenTargetKeys.add(tKey);

      const targetPage = byKey.get(tKey);
      if (targetPage) {
        const sameSite = targetPage.siteKey === p.siteKey;
        inCrawlOut.push({
          url: targetPage.finalUrl,
          title: targetPage.playwright?.renderedTitle || targetPage.sitedr?.title || null,
          siteKey: targetPage.siteKey,
          sameSite,
          inCrawl: true,
        });
        targetPage.links.incoming.push({
          url: p.finalUrl,
          title: p.playwright?.renderedTitle || p.sitedr?.title || null,
          siteKey: p.siteKey,
          sameSite,
        });
      } else {
        let sameSite = false;
        try {
          sameSite = new URL(norm).hostname.toLowerCase() === p.siteHost.toLowerCase();
        } catch {
          // ignore
        }
        extOut.push({
          url: norm,
          title: null,
          siteKey: null,
          sameSite,
          inCrawl: false,
        });
      }
    }

    p.links.inCrawlOutCount = inCrawlOut.length;
    p.links.externalOutCount = extOut.length;
    p.links.outgoingCount = inCrawlOut.length + extOut.length;
    p.links.outgoing = [...inCrawlOut, ...extOut.slice(0, 60)];

    if (p.sitedr) delete p.sitedr._rawLinks;
    delete p._pwLinks;
  }

  for (const p of allPages) {
    p.links.incomingCount = p.links.incoming.length;
  }
}

function evaluatePageHealth(page, allowDomains) {
  const issues = [];
  const status = page.httpStatus ?? page.sitedr?.status ?? 0;

  if (status === 0 || status >= 400) {
    issues.push({
      severity: 'error',
      source: 'http',
      message: status === 0 ? 'HTTP fetch failed / unreachable' : `HTTP ${status} response`,
    });
  }

  if (page.playwright) {
    const pw = page.playwright;
    if (!pw.loaded && pw.loadError) {
      issues.push({ severity: 'error', source: 'playwright', message: `Playwright load error: ${pw.loadError}` });
    }
    if (pw.pageErrors.length > 0) {
      issues.push({
        severity: 'error',
        source: 'pageerror',
        message: `${pw.pageErrors.length} uncaught page error(s): ${pw.pageErrors[0].message.slice(0, 140)}`,
      });
    }
    if (pw.consoleCounts.error > 0) {
      const firstErr = pw.consoleLogs.find((l) => l.type === 'error');
      issues.push({
        severity: 'error',
        source: 'console.error',
        message: `${pw.consoleCounts.error} console error(s)${firstErr ? `: ${firstErr.text.slice(0, 140)}` : ''}`,
      });
    }
    if (pw.consoleCounts.warning > 0) {
      const firstWarn = pw.consoleLogs.find((l) => l.type === 'warning');
      issues.push({
        severity: 'warning',
        source: 'console.warn',
        message: `${pw.consoleCounts.warning} console warning(s)${firstWarn ? `: ${firstWarn.text.slice(0, 140)}` : ''}`,
      });
    }
    if (pw.failedRequests.length > 0) {
      issues.push({
        severity: 'warning',
        source: 'network',
        message: `${pw.failedRequests.length} failed network request(s) (e.g. ${pw.failedRequests[0].url.slice(0, 90)})`,
      });
    }
    if (pw.httpErrors.length > 0) {
      const nonMain = pw.httpErrors.filter(
        (e) => pageKey(e.url, allowDomains) !== pageKey(page.finalUrl, allowDomains)
      );
      if (nonMain.length > 0) {
        issues.push({
          severity: 'warning',
          source: 'subresource',
          message: `${nonMain.length} subresource HTTP error(s) (e.g. HTTP ${nonMain[0].status} ${nonMain[0].url.slice(0, 90)})`,
        });
      }
    }
  }

  if (page.sitedr) {
    if (page.sitedr.diagCounts.error > 0) {
      const first = page.sitedr.diagnostics.find((d) => d.severity === 'error');
      issues.push({
        severity: 'error',
        source: 'sitedr',
        message: `${page.sitedr.diagCounts.error} Site Doctor error(s)${first ? `: ${first.title}` : ''}`,
      });
    }
    if (page.sitedr.diagCounts.warning > 0) {
      const first = page.sitedr.diagnostics.find((d) => d.severity === 'warning');
      issues.push({
        severity: 'warning',
        source: 'sitedr',
        message: `${page.sitedr.diagCounts.warning} Site Doctor warning(s)${first ? `: ${first.title}` : ''}`,
      });
    }
  }

  let healthStatus = 'healthy';
  if (issues.some((i) => i.severity === 'error')) healthStatus = 'error';
  else if (issues.some((i) => i.severity === 'warning')) healthStatus = 'warning';

  return { status: healthStatus, issues };
}

function computeSummary(sites, pages) {
  let healthyPages = 0;
  let warningPages = 0;
  let errorPages = 0;
  let httpErrorPages = 0;
  let pagesWithConsoleErrors = 0;
  let pagesWithConsoleWarnings = 0;
  let pagesWithPageErrors = 0;
  let totalConsoleErrors = 0;
  let totalConsoleWarnings = 0;
  let totalPageErrors = 0;
  let totalFailedRequests = 0;
  let totalSitedrErrors = 0;
  let totalSitedrWarnings = 0;
  let snapshotsCaptured = 0;

  for (const p of pages) {
    if (p.health.status === 'healthy') healthyPages++;
    else if (p.health.status === 'warning') warningPages++;
    else if (p.health.status === 'error') errorPages++;

    const st = p.httpStatus ?? p.sitedr?.status ?? 0;
    if (st === 0 || st >= 400) httpErrorPages++;

    if (p.playwright) {
      if (p.playwright.snapshotPath) snapshotsCaptured++;
      if (p.playwright.consoleCounts.error > 0) pagesWithConsoleErrors++;
      if (p.playwright.consoleCounts.warning > 0) pagesWithConsoleWarnings++;
      if (p.playwright.pageErrors.length > 0) pagesWithPageErrors++;
      totalConsoleErrors += p.playwright.consoleCounts.error;
      totalConsoleWarnings += p.playwright.consoleCounts.warning;
      totalPageErrors += p.playwright.pageErrors.length;
      totalFailedRequests += p.playwright.failedRequests.length;
    }

    if (p.sitedr) {
      totalSitedrErrors += p.sitedr.diagCounts.error;
      totalSitedrWarnings += p.sitedr.diagCounts.warning;
    }
  }

  const byCategory = {
    webring: sites.filter((s) => s.category === 'webring' || s.category === 'seed').length,
    cognotikLinked: sites.filter((s) => s.category === 'cognotik-linked' || s.category === 'linked').length,
    githubPages: sites.filter((s) => s.category === 'github-pages').length,
  };

  return {
    totalSites: sites.length,
    byCategory,
    totalPages: pages.length,
    healthyPages,
    warningPages,
    errorPages,
    httpErrorPages,
    snapshotsCaptured,
    pagesWithConsoleErrors,
    pagesWithConsoleWarnings,
    pagesWithPageErrors,
    totalConsoleErrors,
    totalConsoleWarnings,
    totalPageErrors,
    totalFailedRequests,
    totalSitedrErrors,
    totalSitedrWarnings,
  };
}

function printConsoleSummary(report) {
  const s = report.summary;
  console.log(`\n${c.bold}Site Doctor Map Summary${c.reset}`);
  console.log(`  Sites: ${c.bold}${s.totalSites}${c.reset}  Pages: ${c.bold}${s.totalPages}${c.reset}  Snapshots: ${s.snapshotsCaptured}`);
  console.log(
    `  Health: ${c.green}Healthy: ${s.healthyPages}${c.reset}  ${c.yellow}Warning: ${s.warningPages}${c.reset}  ${c.red}Error: ${s.errorPages}${c.reset}`
  );
  console.log(
    `  Playwright: ${c.red}Console Errors: ${s.totalConsoleErrors} (${s.pagesWithConsoleErrors} pages)${c.reset}  ` +
      `${c.red}Page Errors: ${s.totalPageErrors}${c.reset}  ` +
      `${c.yellow}Console Warnings: ${s.totalConsoleWarnings} (${s.pagesWithConsoleWarnings} pages)${c.reset}  ` +
      `Failed Reqs: ${s.totalFailedRequests}`
  );
  console.log(
    `  Site Doctor: ${c.red}Errors: ${s.totalSitedrErrors}${c.reset}  ${c.yellow}Warnings: ${s.totalSitedrWarnings}${c.reset}  HTTP >=400/Err Pages: ${s.httpErrorPages}`
  );
}

function copyVendorAssets(outputHtmlPath) {
  const vendorSrc = path.join(__dirname, 'vendor');
  if (!fs.existsSync(vendorSrc)) return;
  const vendorDst = path.join(path.dirname(outputHtmlPath), 'vendor');
  fs.cpSync(vendorSrc, vendorDst, { recursive: true, force: true });
}

async function main() {
  const opts = parseArgs(process.argv);
  if (opts.help) {
    printHelp();
    return;
  }

  if (opts.fromJson) {
    const rawReport = JSON.parse(fs.readFileSync(opts.fromJson, 'utf8'));
    const report = collapseGithubPagesSites(rawReport);
    const html = renderCrawlHtmlReport(report, { title: opts.title, homeUrl: opts.homeUrl });
    fs.mkdirSync(path.dirname(opts.output), { recursive: true });
    fs.writeFileSync(opts.output, html, 'utf8');
    copyVendorAssets(opts.output);
    console.log(`${c.green}✓${c.reset} Rendered HTML report from ${opts.fromJson} -> ${opts.output}`);
    printConsoleSummary(report);
    return;
  }

  let seedSites = loadSeedSites(opts);
  if (seedSites.length === 0) {
    printHelp();
    throw new Error('Provide at least one seed URL, --seeds-file, or --from-json.');
  }

  if (!fs.existsSync(opts.sitedrBin)) {
    throw new Error(`Site Doctor binary not found at ${opts.sitedrBin}.`);
  }

  const startedAt = Date.now();
  const reportDir = path.dirname(opts.output);
  fs.mkdirSync(reportDir, { recursive: true });
  if (opts.usePlaywright) {
    fs.mkdirSync(opts.snapshotsDir, { recursive: true });
  }

  if (opts.filter) {
    const needle = opts.filter.toLowerCase();
    seedSites = seedSites.filter(
      (s) =>
        s.seedUrl.toLowerCase().includes(needle) ||
        s.host.toLowerCase().includes(needle) ||
        (s.label || '').toLowerCase().includes(needle) ||
        (s.seedUrls || []).some((u) => u.toLowerCase().includes(needle)) ||
        (s.modulePaths || []).some((m) => m.toLowerCase().includes(needle)) ||
        (s.repoSlugs || []).some((r) => r.toLowerCase().includes(needle))
    );
  }

  console.log(
    `${c.cyan}▸${c.reset} Starting Site Doctor map with ${c.bold}${seedSites.length}${c.reset} seed site(s) ` +
      `(Playwright: ${opts.usePlaywright ? 'enabled' : 'disabled'}, max-pages/site: ${opts.maxPages})`
  );

  let browser = null;
  if (opts.usePlaywright) {
    browser = await launchBrowser();
  }

  const queue = [...seedSites];
  const knownSites = new Map(seedSites.map((s) => [s.key, s]));
  const siteResults = [];
  const allPages = [];
  const siteEdges = new Map();

  function recordSiteEdge(fromKey, toKey) {
    if (fromKey === toKey) return;
    const edgeId = `${fromKey} -> ${toKey}`;
    const existing = siteEdges.get(edgeId);
    if (existing) existing.count++;
    else siteEdges.set(edgeId, { from: fromKey, to: toKey, count: 1 });
  }

  function enqueueAllowedHost(hostname, fromSiteKey) {
    if (!matchesAllowedDomain(hostname, opts.allowDomains)) return;
    const key = hostSiteKey(hostname);
    recordSiteEdge(fromSiteKey, key);
    if (opts.filter) return;
    const existing = knownSites.get(key);
    if (existing) {
      if (!existing.discoveredFrom.includes(fromSiteKey)) existing.discoveredFrom.push(fromSiteKey);
      return;
    }
    const newSite = {
      key,
      seedUrl: key,
      host: hostname.toLowerCase(),
      scopePrefix: '/',
      category: 'linked',
      label: hostname.toLowerCase(),
      modulePath: null,
      repoSlug: null,
      discoveredFrom: [fromSiteKey],
    };
    knownSites.set(key, newSite);
    queue.push(newSite);
    console.log(`  ${c.cyan}+ discovered linked site:${c.reset} ${key} ${c.dim}(from ${fromSiteKey})${c.reset}`);
  }

  try {
    let siteIndex = 0;
    while (siteIndex < queue.length) {
      const wave = queue.slice(siteIndex, siteIndex + opts.siteConcurrency);
      siteIndex += wave.length;

      const waveAudits = await mapPool(wave, opts.siteConcurrency, async (site) => {
        const crawlSeeds = Array.isArray(site.seedUrls) && site.seedUrls.length > 0 ? site.seedUrls : [site.seedUrl];
        if (crawlSeeds.length === 1) {
          console.log(`${c.cyan}▸${c.reset} [${site.category}] Crawling ${c.bold}${crawlSeeds[0]}${c.reset} with sitedr...`);
          const audit = await runSitedrAudit(opts.sitedrBin, crawlSeeds[0], {
            maxPages: opts.maxPages,
            maxDepth: opts.maxDepth,
            maxQueryVariants: opts.maxQueryVariants,
          });
          return { site, audits: [{ subSeed: crawlSeeds[0], audit }] };
        }
        console.log(
          `${c.cyan}▸${c.reset} [${site.category}] Crawling ${c.bold}${site.seedUrl}${c.reset} (${crawlSeeds.length} project path(s)) with sitedr...`
        );
        const audits = await mapPool(crawlSeeds, opts.siteConcurrency, async (subSeed) => {
          console.log(`  ${c.dim}▸ ${subSeed}${c.reset}`);
          const audit = await runSitedrAudit(opts.sitedrBin, subSeed, {
            maxPages: opts.maxPages,
            maxDepth: opts.maxDepth,
            maxQueryVariants: opts.maxQueryVariants,
          });
          return { subSeed, audit };
        });
        return { site, audits };
      });

      for (const { site, audits } of waveAudits) {
        const siteSlug = slugifySite(site.key);
        const sitePagesByKey = new Map();
        const allowQuery = createQueryVariantTracker(opts.maxQueryVariants);

        const sitedrSummaries = [];
        const findingGroupsList = [];
        const robotsStatuses = [];
        let hasLlmsTxt = false;
        let sitemapUrlCount = 0;
        const crawlErrors = [];
        let succeededAudits = 0;

        for (const { subSeed, audit } of audits) {
          if (audit.ok && audit.report) {
            succeededAudits++;
            const r = audit.report;
            if (r.summary) sitedrSummaries.push(r.summary);
            if (r.robots?.status != null) robotsStatuses.push(r.robots.status);
            if (r.ai_agents?.llms_txt?.present) hasLlmsTxt = true;
            sitemapUrlCount += r.sitemap_diff?.sitemap_url_count ?? 0;
            findingGroupsList.push(
              (r.finding_groups || []).slice(0, 40).map((g) => ({
                id: g.rule_id || g.id,
                domain: g.domain,
                severity: g.severity,
                scope: g.scope,
                title: g.title,
                affectedCount: g.affected_count ?? (g.affected_urls || []).length,
                fix: g.remediation || g.fix || null,
              }))
            );

            for (const rawPage of r.pages || []) {
              const pUrl = normalizePageUrl(rawPage.final_url || rawPage.url, opts.allowDomains);
              if (!pUrl || !isHtmlLikeUrl(pUrl)) continue;
              if (!isInSiteScope(pUrl, site)) continue;
              if (!allowQuery(pUrl)) continue;
              const k = pageKey(pUrl, opts.allowDomains);
              if (!sitePagesByKey.has(k)) {
                const sd = summarizeSitedrPage(rawPage, opts.allowDomains);
                for (const h of sd.linkedHosts) enqueueAllowedHost(h, site.key);
                sitePagesByKey.set(k, {
                  siteKey: site.key,
                  siteHost: site.host,
                  siteCategory: site.category,
                  siteLabel: site.label,
                  url: rawPage.url,
                  finalUrl: pUrl,
                  httpStatus: rawPage.status ?? 0,
                  discoveredVia: 'sitedr-bfs',
                  sitedr: sd,
                  playwright: null,
                });
              }
            }

            if (opts.includeSitemapOrphans && opts.maxOrphans > 0) {
              const orphanCandidates = (r.sitemap_diff?.orphans_in_sitemap_only || [])
                .map((u) => normalizePageUrl(u, opts.allowDomains))
                .filter(
                  (u) => u && isHtmlLikeUrl(u) && isInSiteScope(u, site) && !sitePagesByKey.has(pageKey(u, opts.allowDomains)) && allowQuery(u)
                )
                .slice(0, Math.min(opts.maxOrphans, Math.max(0, opts.maxPages - sitePagesByKey.size)));

              if (orphanCandidates.length > 0) {
                const orphanResults = await mapPool(orphanCandidates, 4, async (u) => ({
                  url: u,
                  res: await runSitedrPreview(opts.sitedrBin, u),
                }));
                for (const { url, res } of orphanResults) {
                  if (res.ok && res.page) {
                    const pUrl = normalizePageUrl(res.page.final_url || url, opts.allowDomains) || url;
                    const k = pageKey(pUrl, opts.allowDomains);
                    if (!sitePagesByKey.has(k)) {
                      const sd = summarizeSitedrPage(res.page, opts.allowDomains);
                      for (const h of sd.linkedHosts) enqueueAllowedHost(h, site.key);
                      sitePagesByKey.set(k, {
                        siteKey: site.key,
                        siteHost: site.host,
                        siteCategory: site.category,
                        siteLabel: site.label,
                        url,
                        finalUrl: pUrl,
                        httpStatus: res.page.status ?? 0,
                        discoveredVia: 'sitemap-orphan',
                        sitedr: sd,
                        playwright: null,
                      });
                    }
                  }
                }
              }
            }
          } else {
            const errMsg = audit.error || 'sitedr audit failed';
            crawlErrors.push(errMsg);
            console.log(`  ${c.red}✗ sitedr failed for ${subSeed}: ${errMsg}${c.reset}`);
            const fk = pageKey(subSeed, opts.allowDomains);
            if (!sitePagesByKey.has(fk)) {
              sitePagesByKey.set(fk, {
                siteKey: site.key,
                siteHost: site.host,
                siteCategory: site.category,
                siteLabel: site.label,
                url: subSeed,
                finalUrl: subSeed,
                httpStatus: 0,
                discoveredVia: 'seed-fallback',
                sitedr: null,
                playwright: null,
              });
            }
          }
        }

        const sitedrSiteSummary = mergeSitedrSummaries(sitedrSummaries);
        const robotsStatus = robotsStatuses.includes(200)
          ? 200
          : robotsStatuses.length > 0
            ? robotsStatuses[0]
            : null;
        const findingGroups = mergeFindingGroups(findingGroupsList, 40);
        const crawlError = succeededAudits === 0 && crawlErrors.length > 0 ? crawlErrors.join('; ') : null;

        if (sitePagesByKey.size === 0) {
          sitePagesByKey.set(pageKey(site.seedUrl, opts.allowDomains), {
            siteKey: site.key,
            siteHost: site.host,
            siteCategory: site.category,
            siteLabel: site.label,
            url: site.seedUrl,
            finalUrl: site.seedUrl,
            httpStatus: 0,
            discoveredVia: 'seed-fallback',
            sitedr: null,
            playwright: null,
          });
        }

        let sitePages = [...sitePagesByKey.values()];
        if (opts.usePlaywright && browser && sitePages.length > 0) {
          console.log(`  ${c.dim}Playwright pass on ${sitePages.length} page(s) of ${site.label}...${c.reset}`);
          const jsExtraUrls = new Set();

          await mapPool(sitePages, opts.pwConcurrency, async (p) => {
            const pwRes = await inspectWithPlaywright(browser, p.finalUrl, {
              siteSlug,
              snapshotsDir: opts.snapshotsDir,
              reportDir,
              timeoutMs: opts.pwTimeout,
              viewports: opts.viewports,
              domThresholds: opts.domThresholds,
            });
            const pwHosts = new Set();
            for (const link of pwRes.renderedLinks || []) {
              try {
                const u = new URL(link);
                if (matchesAllowedDomain(u.hostname, opts.allowDomains)) {
                  pwHosts.add(u.hostname.toLowerCase());
                  enqueueAllowedHost(u.hostname, site.key);
                }
                const norm = normalizePageUrl(link, opts.allowDomains);
                if (norm && isHtmlLikeUrl(norm) && isInSiteScope(norm, site) && !sitePagesByKey.has(pageKey(norm, opts.allowDomains)) && allowQuery(norm)) {
                  jsExtraUrls.add(norm);
                }
              } catch {
                // ignore
              }
            }
            p.playwright = {
              loaded: pwRes.loaded,
              loadError: pwRes.loadError,
              httpStatus: pwRes.httpStatus,
              finalUrl: pwRes.finalUrl,
              loadTimeMs: pwRes.loadTimeMs,
              renderedTitle: pwRes.renderedTitle,
              snapshotPath: pwRes.snapshotPath,
              snapshots: pwRes.snapshots || [],
              consoleLogs: pwRes.consoleLogs,
              consoleCounts: pwRes.consoleCounts,
              pageErrors: pwRes.pageErrors,
              failedRequests: pwRes.failedRequests,
              httpErrors: pwRes.httpErrors,
              networkAssets: pwRes.networkAssets,
              networkSummary: pwRes.networkSummary,
              icons: pwRes.icons,
              iconSummary: pwRes.iconSummary,
              discoveredHosts: [...pwHosts].sort(),
            };
            if (!p.httpStatus && pwRes.httpStatus) p.httpStatus = pwRes.httpStatus;
            if (pwRes.httpStatus && pwRes.httpStatus < 400 && pwRes.mainContentType && !isHtmlContentType(pwRes.mainContentType)) {
              p._nonHtmlAsset = true;
            }
            p._pwLinks = (pwRes.renderedLinks || []).filter((u) => isHtmlLikeUrl(u));
          });
          for (const [k, v] of sitePagesByKey.entries()) {
            if (v._nonHtmlAsset && k !== pageKey(site.seedUrl, opts.allowDomains)) {
              sitePagesByKey.delete(k);
            }
          }
          sitePages = [...sitePagesByKey.values()];

          const remainingBudget = Math.min(opts.maxOrphans, Math.max(0, opts.maxPages - sitePagesByKey.size));
          const extraList = [...jsExtraUrls].slice(0, remainingBudget);
          if (extraList.length > 0) {
            await mapPool(extraList, opts.pwConcurrency, async (u) => {
              const k = pageKey(u, opts.allowDomains);
              if (sitePagesByKey.has(k)) return;
              const [sdRes, pwRes] = await Promise.all([
                runSitedrPreview(opts.sitedrBin, u),
                inspectWithPlaywright(browser, u, {
                  siteSlug,
                  snapshotsDir: opts.snapshotsDir,
                  reportDir,
                  timeoutMs: opts.pwTimeout,
                  viewports: opts.viewports,
                  domThresholds: opts.domThresholds,
                }),
              ]);
              if (pwRes.httpStatus && pwRes.httpStatus < 400 && pwRes.mainContentType && !isHtmlContentType(pwRes.mainContentType)) {
                return;
              }
              const sd = sdRes.ok && sdRes.page ? summarizeSitedrPage(sdRes.page, opts.allowDomains) : null;
              if (sd) {
                for (const h of sd.linkedHosts) enqueueAllowedHost(h, site.key);
              }
              for (const link of pwRes.renderedLinks || []) {
                try {
                  const lu = new URL(link);
                  if (matchesAllowedDomain(lu.hostname, opts.allowDomains)) enqueueAllowedHost(lu.hostname, site.key);
                } catch {
                  // ignore
                }
              }
              const finalUrl = normalizePageUrl(sd?.finalUrl || pwRes.finalUrl || u, opts.allowDomains) || u;
              sitePagesByKey.set(k, {
                siteKey: site.key,
                siteHost: site.host,
                siteCategory: site.category,
                siteLabel: site.label,
                url: u,
                finalUrl,
                httpStatus: sd?.status ?? pwRes.httpStatus ?? 0,
                discoveredVia: 'playwright-js',
                sitedr: sd,
                playwright: {
                  loaded: pwRes.loaded,
                  loadError: pwRes.loadError,
                  httpStatus: pwRes.httpStatus,
                  finalUrl: pwRes.finalUrl,
                  loadTimeMs: pwRes.loadTimeMs,
                  renderedTitle: pwRes.renderedTitle,
                  snapshotPath: pwRes.snapshotPath,
                  snapshots: pwRes.snapshots || [],
                  consoleLogs: pwRes.consoleLogs,
                  consoleCounts: pwRes.consoleCounts,
                  pageErrors: pwRes.pageErrors,
                  failedRequests: pwRes.failedRequests,
                  httpErrors: pwRes.httpErrors,
                  networkAssets: pwRes.networkAssets,
                  networkSummary: pwRes.networkSummary,
                  icons: pwRes.icons,
                  iconSummary: pwRes.iconSummary,
                },
                _pwLinks: (pwRes.renderedLinks || []).filter((u) => isHtmlLikeUrl(u)),
              });
            });
            sitePages = [...sitePagesByKey.values()];
          }
        }

        let siteHealthy = 0;
        let siteWarn = 0;
        let siteErr = 0;
        let siteConsoleErr = 0;
        let siteConsoleWarn = 0;
        let sitePageErr = 0;

        for (const p of sitePages) {
          p.health = evaluatePageHealth(p, opts.allowDomains);
          if (p.health.status === 'healthy') siteHealthy++;
          else if (p.health.status === 'warning') siteWarn++;
          else siteErr++;
          if (p.playwright) {
            siteConsoleErr += p.playwright.consoleCounts.error;
            siteConsoleWarn += p.playwright.consoleCounts.warning;
            sitePageErr += p.playwright.pageErrors.length;
          }
          allPages.push(p);
        }

        const siteStatus = crawlError || siteErr > 0 ? 'error' : siteWarn > 0 ? 'warning' : 'healthy';
        siteResults.push({
          key: site.key,
          seedUrl: site.seedUrl,
          ...(Array.isArray(site.seedUrls) && site.seedUrls.length > 0 ? { seedUrls: [...site.seedUrls].sort() } : {}),
          host: site.host,
          scopePrefix: site.scopePrefix,
          category: site.category,
          label: site.label,
          modulePath: site.modulePath,
          ...(Array.isArray(site.modulePaths) && site.modulePaths.length > 0 ? { modulePaths: [...site.modulePaths].sort() } : {}),
          repoSlug: site.repoSlug,
          ...(Array.isArray(site.repoSlugs) && site.repoSlugs.length > 0 ? { repoSlugs: [...site.repoSlugs].sort() } : {}),
          discoveredFrom: site.discoveredFrom,
          crawlError,
          robotsStatus,
          hasLlmsTxt,
          sitemapUrlCount,
          sitedrSummary: sitedrSiteSummary,
          findingGroups,
          stats: {
            pageCount: sitePages.length,
            healthy: siteHealthy,
            warning: siteWarn,
            error: siteErr,
            consoleErrors: siteConsoleErr,
            consoleWarnings: siteConsoleWarn,
            pageErrors: sitePageErr,
          },
          status: siteStatus,
        });
      }
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
  }

  const catOrder = { webring: 0, seed: 0, 'cognotik-linked': 1, linked: 1, 'github-pages': 2 };
  siteResults.sort((a, b) => {
    const ca = catOrder[a.category] ?? 9;
    const cb = catOrder[b.category] ?? 9;
    return ca !== cb ? ca - cb : a.seedUrl.localeCompare(b.seedUrl);
  });

  const siteOrder = new Map(siteResults.map((s, idx) => [s.key, idx]));
  allPages.sort((a, b) => {
    const sa = siteOrder.get(a.siteKey) ?? 9999;
    const sb = siteOrder.get(b.siteKey) ?? 9999;
    return sa !== sb ? sa - sb : a.finalUrl.localeCompare(b.finalUrl);
  });

  buildInterPageLinks(allPages, opts.allowDomains);

  const idxByKey = new Map(allPages.map((p, i) => [pageKey(p.finalUrl, opts.allowDomains), i]));
  const pageEdgeSet = new Set();
  const pageEdges = [];
  allPages.forEach((p, i) => {
    for (const l of p.links?.outgoing || []) {
      if (l.inCrawl && l.sameSite) {
        const j = idxByKey.get(pageKey(l.url, opts.allowDomains));
        if (j !== undefined && j !== i) {
          const u = Math.min(i, j);
          const v = Math.max(i, j);
          const id = `${u}-${v}`;
          if (!pageEdgeSet.has(id)) {
            pageEdgeSet.add(id);
            pageEdges.push([u, v]);
          }
        }
      }
    }
  });

  const summary = computeSummary(siteResults, allPages);
  summary.totalAssets = allPages.reduce((acc, p) => acc + (p.playwright?.networkAssets?.length || 0), 0);

  const compactPages = allPages.map((p) => {
    const siteSlug = slugifySite(p.siteKey);
    const siteSnapDir = path.join(opts.snapshotsDir, siteSlug);
    fs.mkdirSync(siteSnapDir, { recursive: true });
    const detailFile = path.join(siteSnapDir, `${hashShort(p.finalUrl)}.detail.json`);
    const detailRelPath = path.relative(reportDir, detailFile).split(path.sep).join('/');

    const detailPayload = {
      url: p.url,
      finalUrl: p.finalUrl,
      httpStatus: p.httpStatus,
      canonical: p.sitedr?.canonical || null,
      discoveredVia: p.discoveredVia,
      loadTimeMs: p.playwright?.loadTimeMs ?? null,
      snapshots: p.playwright?.snapshots || [],
      icons: p.playwright?.icons || [],
      iconSummary: p.playwright?.iconSummary || null,
      links: p.links || null,
      social: p.sitedr?.social || null,
      consoleLogs: p.playwright?.consoleLogs || [],
      consoleCounts: p.playwright?.consoleCounts || null,
      pageErrors: p.playwright?.pageErrors || [],
      failedRequests: p.playwright?.failedRequests || [],
      httpErrors: p.playwright?.httpErrors || [],
      networkAssets: p.playwright?.networkAssets || [],
      networkSummary: p.playwright?.networkSummary || null,
      diagnostics: p.sitedr?.diagnostics || [],
      observers: p.sitedr?.observers || [],
    };
    fs.writeFileSync(detailFile, JSON.stringify(detailPayload), 'utf8');

    return {
      siteKey: p.siteKey,
      siteHost: p.siteHost,
      siteCategory: p.siteCategory,
      siteLabel: p.siteLabel,
      url: p.url,
      finalUrl: p.finalUrl,
      httpStatus: p.httpStatus,
      discoveredVia: p.discoveredVia,
      title: p.playwright?.renderedTitle || p.sitedr?.title || null,
      snapshotPath: p.playwright?.snapshotPath || null,
      detailPath: detailRelPath,
      icon: p.playwright?.iconSummary || null,
      health: p.health,
      playwright: p.playwright
        ? {
            loaded: p.playwright.loaded,
            loadError: p.playwright.loadError,
            loadTimeMs: p.playwright.loadTimeMs,
            renderedTitle: p.playwright.renderedTitle,
            snapshotPath: p.playwright.snapshotPath,
            snapshots: p.playwright.snapshots || [],
            consoleCounts: p.playwright.consoleCounts,
            pageErrorCount: p.playwright.pageErrors.length,
            failedRequestCount: p.playwright.failedRequests.length,
            httpErrorCount: p.playwright.httpErrors.length,
            networkSummary: p.playwright.networkSummary,
          }
        : null,
      sitedr: p.sitedr
        ? {
            status: p.sitedr.status,
            title: p.sitedr.title,
            canonical: p.sitedr.canonical,
            diagCounts: p.sitedr.diagCounts,
          }
        : null,
      links: {
        incomingCount: p.links?.incomingCount || 0,
        outgoingCount: p.links?.outgoingCount || 0,
        inCrawlOutCount: p.links?.inCrawlOutCount || 0,
        externalOutCount: p.links?.externalOutCount || 0,
      },
    };
  });

  const rawReport = {
    meta: {
      title: opts.title || 'Site Doctor — Page-Level Site Map Report',
      homeUrl: opts.homeUrl || null,
      generatedAt: new Date().toISOString(),
      durationMs: Date.now() - startedAt,
      sitedrBin: opts.sitedrBin,
      playwrightEnabled: opts.usePlaywright,
      viewports: opts.viewports.map((v) => ({ id: v.id, label: v.label, width: v.width, height: v.height })),
      domThresholds: opts.domThresholds,
      sidecarDetails: true,
      allowDomains: opts.allowDomains,
      maxPagesPerSite: opts.maxPages,
      maxDepth: opts.maxDepth,
      filter: opts.filter,
    },
    summary,
    sites: siteResults,
    siteEdges: [...siteEdges.values()],
    pageEdges,
    pages: compactPages,
  };

  const report = collapseGithubPagesSites(rawReport);

  fs.mkdirSync(path.dirname(opts.json), { recursive: true });
  fs.writeFileSync(opts.json, JSON.stringify(report, null, 2), 'utf8');

  const html = renderCrawlHtmlReport(report, { title: opts.title, homeUrl: opts.homeUrl });
  fs.mkdirSync(path.dirname(opts.output), { recursive: true });
  fs.writeFileSync(opts.output, html, 'utf8');
  copyVendorAssets(opts.output);

  console.log(`\n${c.green}✓${c.reset} Wrote JSON report -> ${opts.json}`);
  console.log(`${c.green}✓${c.reset} Wrote HTML report -> ${opts.output}`);
  printConsoleSummary(report);
}

main().catch((err) => {
  console.error(`${c.red}Fatal error:${c.reset}`, err);
  process.exit(1);
});
