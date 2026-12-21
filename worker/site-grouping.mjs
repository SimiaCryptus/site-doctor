/**
 * worker/site-grouping.mjs
 *
 * Helpers for collapsing GitHub Pages project sites (`https://<owner>.github.io/<repo>/`)
 * under their owner domain (`https://<owner>.github.io/`) so individual project paths
 * under the same owner are not listed as separate top-level sites, while distinct
 * GitHub Pages owners (`acharneski.github.io` vs `simiacryptus.github.io`) remain separate.
 */

const CAT_ORDER = {
  webring: 0,
  seed: 0,
  'cognotik-linked': 1,
  linked: 1,
  'github-pages': 2,
};

const SEVERITY_ORDER = {
  error: 0,
  warning: 1,
  info: 2,
};

export function isGithubPagesHost(hostname) {
  const h = String(hostname || '')
    .trim()
    .toLowerCase()
    .replace(/\.$/, '');
  return h.endsWith('.github.io') && h.length > '.github.io'.length;
}

export function githubPagesOwner(hostname) {
  if (!isGithubPagesHost(hostname)) return null;
  const h = String(hostname)
    .trim()
    .toLowerCase()
    .replace(/\.$/, '');
  return h.slice(0, -'.github.io'.length);
}

export function canonicalGithubPagesSiteKey(hostname) {
  const h = String(hostname || '')
    .trim()
    .toLowerCase()
    .replace(/\.$/, '');
  return `https://${h}/`;
}

export function mergeFindingGroups(groupsList, limit = 40) {
  const merged = new Map();
  for (const groups of groupsList) {
    for (const g of groups || []) {
      const key = `${g.id || ''}::${g.domain || ''}::${g.severity || ''}::${g.title || ''}`;
      const existing = merged.get(key);
      if (existing) {
        existing.affectedCount += g.affectedCount ?? 0;
        if (!existing.fix && g.fix) existing.fix = g.fix;
      } else {
        merged.set(key, {
          id: g.id,
          domain: g.domain,
          severity: g.severity,
          scope: g.scope,
          title: g.title,
          affectedCount: g.affectedCount ?? 0,
          fix: g.fix ?? null,
        });
      }
    }
  }
  return [...merged.values()]
    .sort((a, b) => {
      const sa = SEVERITY_ORDER[a.severity] ?? 9;
      const sb = SEVERITY_ORDER[b.severity] ?? 9;
      if (sa !== sb) return sa - sb;
      if (b.affectedCount !== a.affectedCount) return b.affectedCount - a.affectedCount;
      return String(a.title || '').localeCompare(String(b.title || ''));
    })
    .slice(0, limit);
}

export function mergeSitedrSummaries(summaries) {
  const valid = (summaries || []).filter((s) => s && typeof s === 'object');
  if (valid.length === 0) return null;
  const out = {};
  for (const s of valid) {
    for (const [k, v] of Object.entries(s)) {
      if (typeof v === 'number') {
        out[k] = (out[k] || 0) + v;
      } else if (!(k in out)) {
        out[k] = v;
      }
    }
  }
  return out;
}

function extractHost(site) {
  if (site?.host) return String(site.host).toLowerCase().replace(/\.$/, '');
  const raw = site?.seedUrl || site?.key || '';
  try {
    return new URL(raw).hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    return '';
  }
}

function pickCategory(categories) {
  let best = 'github-pages';
  let bestRank = 99;
  for (const cat of categories) {
    if (!cat) continue;
    const rank = CAT_ORDER[cat] ?? 9;
    if (rank < bestRank) {
      bestRank = rank;
      best = cat;
    }
  }
  return best;
}

function uniqueSorted(values) {
  return [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

/**
 * Collapse any `*.github.io` sites sharing the same owner domain into a single site
 * entry keyed by `https://<owner>.github.io/`, updating `sites`, `pages`, `siteEdges`,
 * and `summary`. Idempotent.
 */
export function collapseGithubPagesSites(report) {
  if (!report || !Array.isArray(report.sites)) return report;

  const keyRemap = new Map();
  const keptSites = [];
  const ghGroups = new Map();

  for (const site of report.sites) {
    const host = extractHost(site);
    if (!isGithubPagesHost(host)) {
      keptSites.push(site);
      continue;
    }
    const domainKey = canonicalGithubPagesSiteKey(host);
    keyRemap.set(site.key, domainKey);
    let group = ghGroups.get(domainKey);
    if (!group) {
      group = { host, domainKey, members: [] };
      ghGroups.set(domainKey, group);
    }
    group.members.push(site);
  }

  const collapsedByKey = new Map();
  const collapsedSites = [];

  for (const { host, domainKey, members } of ghGroups.values()) {
    const seedUrls = uniqueSorted(
      members.flatMap((m) =>
        Array.isArray(m.seedUrls) && m.seedUrls.length > 0 ? m.seedUrls : [m.seedUrl || m.key]
      )
    );
    const modulePaths = uniqueSorted(
      members.flatMap((m) => [
        ...(Array.isArray(m.modulePaths) ? m.modulePaths : []),
        m.modulePath,
      ])
    );
    const repoSlugs = uniqueSorted(
      members.flatMap((m) => [
        ...(Array.isArray(m.repoSlugs) ? m.repoSlugs : []),
        m.repoSlug,
      ])
    );
    const discoveredFrom = uniqueSorted(members.flatMap((m) => m.discoveredFrom || []));
    const category = pickCategory(members.map((m) => m.category));

    const robotsCandidates = members.map((m) => m.robotsStatus).filter((v) => v != null);
    const robotsStatus = robotsCandidates.includes(200)
      ? 200
      : robotsCandidates.length > 0
        ? robotsCandidates[0]
        : null;
    const hasLlmsTxt = members.some((m) => Boolean(m.hasLlmsTxt));
    const sitemapUrlCount = members.reduce((acc, m) => acc + (m.sitemapUrlCount || 0), 0);
    const sitedrSummary = mergeSitedrSummaries(members.map((m) => m.sitedrSummary));
    const findingGroups = mergeFindingGroups(members.map((m) => m.findingGroups));

    const allFailed = members.every((m) => Boolean(m.crawlError));
    const crawlError = allFailed
      ? uniqueSorted(members.map((m) => m.crawlError)).join('; ')
      : null;

    const stats = {
      pageCount: members.reduce((acc, m) => acc + (m.stats?.pageCount || 0), 0),
      healthy: members.reduce((acc, m) => acc + (m.stats?.healthy || 0), 0),
      warning: members.reduce((acc, m) => acc + (m.stats?.warning || 0), 0),
      error: members.reduce((acc, m) => acc + (m.stats?.error || 0), 0),
      consoleErrors: members.reduce((acc, m) => acc + (m.stats?.consoleErrors || 0), 0),
      consoleWarnings: members.reduce((acc, m) => acc + (m.stats?.consoleWarnings || 0), 0),
      pageErrors: members.reduce((acc, m) => acc + (m.stats?.pageErrors || 0), 0),
    };

    const status = crawlError || stats.error > 0 ? 'error' : stats.warning > 0 ? 'warning' : 'healthy';

    const mergedSite = {
      key: domainKey,
      seedUrl: domainKey,
      seedUrls,
      host,
      scopePrefix: '/',
      category,
      label: host,
      modulePath: modulePaths.length === 1 ? modulePaths[0] : null,
      modulePaths,
      repoSlug: repoSlugs.length === 1 ? repoSlugs[0] : null,
      repoSlugs,
      discoveredFrom,
      crawlError,
      robotsStatus,
      hasLlmsTxt,
      sitemapUrlCount,
      sitedrSummary,
      findingGroups,
      stats,
      status,
    };

    collapsedByKey.set(domainKey, mergedSite);
    collapsedSites.push(mergedSite);
  }

  const nextSites = [...keptSites, ...collapsedSites].sort((a, b) => {
    const ca = CAT_ORDER[a.category] ?? 9;
    const cb = CAT_ORDER[b.category] ?? 9;
    return ca !== cb ? ca - cb : String(a.seedUrl || a.key).localeCompare(String(b.seedUrl || b.key));
  });

  const nextPages = Array.isArray(report.pages)
    ? report.pages.map((p) => {
        const remappedKey =
          keyRemap.get(p.siteKey) ||
          (isGithubPagesHost(p.siteHost) ? canonicalGithubPagesSiteKey(p.siteHost) : null);
        if (!remappedKey) return p;
        const targetSite = collapsedByKey.get(remappedKey);
        return {
          ...p,
          siteKey: remappedKey,
          siteHost: targetSite?.host || p.siteHost,
          siteCategory: targetSite?.category || p.siteCategory,
          siteLabel: targetSite?.label || p.siteHost || p.siteLabel,
        };
      })
    : report.pages;

  // Recompute collapsed site stats directly from remapped pages when pages are present
  if (Array.isArray(nextPages) && collapsedByKey.size > 0) {
    for (const s of collapsedByKey.values()) {
      const sitePages = nextPages.filter((p) => p.siteKey === s.key);
      if (sitePages.length > 0) {
        let healthy = 0;
        let warning = 0;
        let error = 0;
        let consoleErrors = 0;
        let consoleWarnings = 0;
        let pageErrors = 0;
        for (const p of sitePages) {
          if (p.health?.status === 'healthy') healthy++;
          else if (p.health?.status === 'warning') warning++;
          else error++;
          if (p.playwright) {
            consoleErrors += p.playwright.consoleCounts?.error || 0;
            consoleWarnings += p.playwright.consoleCounts?.warning || 0;
            pageErrors +=
              typeof p.playwright.pageErrorCount === 'number'
                ? p.playwright.pageErrorCount
                : p.playwright.pageErrors?.length || 0;
          }
        }
        s.stats = {
          pageCount: sitePages.length,
          healthy,
          warning,
          error,
          consoleErrors,
          consoleWarnings,
          pageErrors,
        };
        s.status = s.crawlError || error > 0 ? 'error' : warning > 0 ? 'warning' : 'healthy';
      }
    }
  }

  // Remap siteEdges, drop self-edges, merge duplicates
  let nextSiteEdges = report.siteEdges;
  if (Array.isArray(report.siteEdges)) {
    const edgeMap = new Map();
    for (const e of report.siteEdges) {
      const from = keyRemap.get(e.from) || e.from;
      const to = keyRemap.get(e.to) || e.to;
      if (!from || !to || from === to) continue;
      const id = `${from} -> ${to}`;
      const existing = edgeMap.get(id);
      if (existing) existing.count += e.count || 1;
      else edgeMap.set(id, { from, to, count: e.count || 1 });
    }
    nextSiteEdges = [...edgeMap.values()];
  }

  const nextSummary = report.summary
    ? {
        ...report.summary,
        totalSites: nextSites.length,
        byCategory: {
          webring: nextSites.filter((s) => s.category === 'webring' || s.category === 'seed').length,
          cognotikLinked: nextSites.filter(
            (s) => s.category === 'cognotik-linked' || s.category === 'linked'
          ).length,
          githubPages: nextSites.filter((s) => s.category === 'github-pages').length,
        },
      }
    : report.summary;

  return {
    ...report,
    summary: nextSummary,
    sites: nextSites,
    siteEdges: nextSiteEdges,
    pages: nextPages,
  };
}
