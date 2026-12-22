/**
 * scripts/crawl-report-html.mjs
 *
 * Generates a self-contained, interactive HTML page-level map dashboard
 * from the JSON crawl payload produced by scripts/crawl-sites.mjs.
 */

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function safeJsonEmbed(data) {
  return JSON.stringify(data)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026')
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029');
}

export function renderCrawlHtmlReport(report, options = {}) {
  const title = options.title || report.meta?.title || 'Site Doctor — Page-Level Site Map Report';
  const homeUrl = options.homeUrl || report.meta?.homeUrl || null;
  const description =
    options.description ||
    report.meta?.description ||
    'Interactive Site Doctor full-site crawl map with page health, SEO diagnostics, social previews, link graph, and visual snapshots.';
  const canonical = options.canonical || report.meta?.canonical || null;
  const ogImage =
    options.ogImage ||
    report.meta?.ogImage ||
    'https://tools.cognotik.com/companion/site-doctor/og-image.png';
  const embeddedData = safeJsonEmbed(report);

  return `<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  ${canonical ? `<link rel="canonical" href="${escapeHtml(canonical)}" />` : ''}
  <meta property="og:type" content="website" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  ${canonical ? `<meta property="og:url" content="${escapeHtml(canonical)}" />` : ''}
  <meta property="og:image" content="${escapeHtml(ogImage)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(title)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <meta name="twitter:image" content="${escapeHtml(ogImage)}" />
  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%20512%20512%22%20fill%3D%22none%22%3E%20%3Cdefs%3E%20%3ClinearGradient%20id%3D%22bg%22%20x1%3D%220%22%20y1%3D%220%22%20x2%3D%22512%22%20y2%3D%22512%22%20gradientUnits%3D%22userSpaceOnUse%22%3E%20%3Cstop%20offset%3D%220%25%22%20stop-color%3D%22%230f172a%22%2F%3E%20%3Cstop%20offset%3D%22100%25%22%20stop-color%3D%22%230c4a6e%22%2F%3E%20%3C%2FlinearGradient%3E%20%3ClinearGradient%20id%3D%22accent%22%20x1%3D%2296%22%20y1%3D%2296%22%20x2%3D%22416%22%20y2%3D%22416%22%20gradientUnits%3D%22userSpaceOnUse%22%3E%20%3Cstop%20offset%3D%220%25%22%20stop-color%3D%22%2338bdf8%22%2F%3E%20%3Cstop%20offset%3D%22100%25%22%20stop-color%3D%22%2322d3ee%22%2F%3E%20%3C%2FlinearGradient%3E%20%3C%2Fdefs%3E%20%3Crect%20width%3D%22512%22%20height%3D%22512%22%20rx%3D%22112%22%20fill%3D%22url(%23bg)%22%2F%3E%20%3Ccircle%20cx%3D%22256%22%20cy%3D%22256%22%20r%3D%22154%22%20stroke%3D%22url(%23accent)%22%20stroke-width%3D%2220%22%20stroke-opacity%3D%220.35%22%2F%3E%20%3Ccircle%20cx%3D%22256%22%20cy%3D%22256%22%20r%3D%22102%22%20stroke%3D%22url(%23accent)%22%20stroke-width%3D%2218%22%2F%3E%20%3Cpath%20d%3D%22M256%20176v160M176%20256h160%22%20stroke%3D%22%2338bdf8%22%20stroke-width%3D%2226%22%20stroke-linecap%3D%22round%22%2F%3E%20%3Ccircle%20cx%3D%22364%22%20cy%3D%22148%22%20r%3D%2224%22%20fill%3D%22%2334d399%22%2F%3E%20%3C%2Fsvg%3E" />
  <style>
    :root {
      --bg: #0b0f17;
      --bg-elev: #111827;
      --bg-card: #141c2b;
      --bg-hover: #1a2438;
      --bg-detail: #0e1420;
      --border: #233047;
      --border-subtle: #1b2538;
      --text: #e6edf7;
      --text-muted: #93a4bd;
      --text-dim: #667892;
      --accent: #60a5fa;
      --accent-soft: rgba(96, 165, 250, 0.14);
      --ok: #34d399;
      --ok-bg: rgba(52, 211, 153, 0.14);
      --warn: #fbbf24;
      --warn-bg: rgba(251, 191, 36, 0.14);
      --crit: #f87171;
      --crit-bg: rgba(248, 113, 113, 0.16);
      --info: #94a3b8;
      --info-bg: rgba(148, 163, 184, 0.14);
      --purple: #a78bfa;
      --purple-bg: rgba(167, 139, 250, 0.15);
      --cyan: #22d3ee;
      --cyan-bg: rgba(34, 211, 238, 0.14);
      --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
      --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, Helvetica, Arial, sans-serif;
      --radius: 10px;
      --shadow: 0 8px 24px rgba(0, 0, 0, 0.32);
    }

    [data-theme="light"] {
      --bg: #f4f6fa;
      --bg-elev: #ffffff;
      --bg-card: #ffffff;
      --bg-hover: #f0f4fb;
      --bg-detail: #f8fafd;
      --border: #d8e0ec;
      --border-subtle: #e7edf5;
      --text: #0f172a;
      --text-muted: #475569;
      --text-dim: #64748b;
      --accent: #2563eb;
      --accent-soft: rgba(37, 99, 235, 0.1);
      --ok: #059669;
      --ok-bg: rgba(5, 150, 105, 0.12);
      --warn: #b45309;
      --warn-bg: rgba(217, 119, 6, 0.13);
      --crit: #dc2626;
      --crit-bg: rgba(220, 38, 38, 0.12);
      --info: #475569;
      --info-bg: rgba(100, 116, 139, 0.12);
      --purple: #6d28d9;
      --purple-bg: rgba(109, 40, 217, 0.12);
      --cyan: #0891b2;
      --cyan-bg: rgba(8, 145, 178, 0.12);
      --shadow: 0 6px 18px rgba(15, 23, 42, 0.08);
    }

    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: var(--bg);
      color: var(--text);
      font-family: var(--sans);
      font-size: 14px;
      line-height: 1.45;
      -webkit-font-smoothing: antialiased;
    }

    a { color: var(--accent); text-decoration: none; }
    a:hover { text-decoration: underline; }

    .container {
      max-width: 1640px;
      margin: 0 auto;
      padding: 22px 24px 64px;
    }

    .header {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
      margin-bottom: 20px;
    }
    .header h1 {
      margin: 0 0 4px;
      font-size: 22px;
      font-weight: 700;
      letter-spacing: -0.02em;
    }
    .header .subtitle {
      color: var(--text-muted);
      font-size: 13px;
    }
    .header-actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }

    .btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 7px 12px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--bg-card);
      color: var(--text);
      font-size: 12.5px;
      font-weight: 500;
      cursor: pointer;
      transition: background 0.15s, border-color 0.15s;
    }
    .btn:hover { background: var(--bg-hover); border-color: var(--accent); }
    .btn.active { background: var(--accent-soft); border-color: var(--accent); color: var(--accent); }

    /* KPI Grid */
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(185px, 1fr));
      gap: 12px;
      margin-bottom: 20px;
    }
    .kpi {
      background: var(--bg-card);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 14px 16px;
      cursor: pointer;
      transition: border-color 0.15s, transform 0.12s;
    }
    .kpi:hover { border-color: var(--accent); transform: translateY(-1px); }
    .kpi-label {
      font-size: 11.5px;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--text-muted);
      margin-bottom: 6px;
    }
    .kpi-value {
      font-size: 26px;
      font-weight: 700;
      letter-spacing: -0.02em;
      line-height: 1.1;
    }
    .kpi-sub {
      font-size: 12px;
      color: var(--text-muted);
      margin-top: 6px;
    }
    .kpi.ok .kpi-value { color: var(--ok); }
    .kpi.warn .kpi-value { color: var(--warn); }
    .kpi.crit .kpi-value { color: var(--crit); }
    .kpi.accent .kpi-value { color: var(--accent); }

    /* Alert Summary Panel */
    .summary-panel {
      background: var(--bg-card);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 14px 18px;
      margin-bottom: 20px;
    }
    .summary-panel h2 {
      margin: 0 0 10px;
      font-size: 14px;
      font-weight: 600;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .alert-list {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(360px, 1fr));
      gap: 8px;
      max-height: 220px;
      overflow-y: auto;
    }
    .alert-item {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
      padding: 8px 10px;
      border-radius: 7px;
      background: var(--bg-detail);
      border: 1px solid var(--border-subtle);
      font-size: 12.5px;
      cursor: pointer;
    }
    .alert-item:hover { border-color: var(--accent); }
    .alert-url {
      font-family: var(--mono);
      font-size: 11.5px;
      word-break: break-all;
      color: var(--text);
    }
    .alert-meta {
      color: var(--text-muted);
      font-size: 11.5px;
      margin-top: 2px;
    }

    /* Section Tabs */
    .tabs {
      display: flex;
      gap: 6px;
      margin-bottom: 14px;
      border-bottom: 1px solid var(--border);
      padding-bottom: 10px;
    }

    /* Toolbar */
    .toolbar {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      align-items: center;
      margin-bottom: 14px;
      background: var(--bg-card);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 12px 14px;
    }
    .search-input {
      flex: 1 1 260px;
      padding: 8px 12px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--bg-detail);
      color: var(--text);
      font-size: 13px;
      outline: none;
    }
    .search-input:focus { border-color: var(--accent); }
    .select {
      padding: 8px 10px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--bg-detail);
      color: var(--text);
      font-size: 12.5px;
    }
    .count-label {
      color: var(--text-muted);
      font-size: 12.5px;
      margin-left: auto;
    }

    /* Tables */
    .table-wrap {
      background: var(--bg-card);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      overflow-x: auto;
      box-shadow: var(--shadow);
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
    }
    th {
      text-align: left;
      padding: 11px 12px;
      font-size: 11.5px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--text-muted);
      background: var(--bg-elev);
      border-bottom: 1px solid var(--border);
      white-space: nowrap;
    }
    td {
      padding: 10px 12px;
      border-bottom: 1px solid var(--border-subtle);
      vertical-align: middle;
    }
    tr.data-row { cursor: pointer; transition: background 0.12s; }
    tr.data-row:hover { background: var(--bg-hover); }
    tr.detail-row td {
      background: var(--bg-detail);
      padding: 16px 18px;
      border-bottom: 1px solid var(--border);
    }

    /* Badges */
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 600;
      white-space: nowrap;
    }
    .badge.ok { background: var(--ok-bg); color: var(--ok); }
    .badge.warn { background: var(--warn-bg); color: var(--warn); }
    .badge.crit { background: var(--crit-bg); color: var(--crit); }
    .badge.info { background: var(--info-bg); color: var(--info); }
    .badge.purple { background: var(--purple-bg); color: var(--purple); }
    .badge.cyan { background: var(--cyan-bg); color: var(--cyan); }
    .badge.accent { background: var(--accent-soft); color: var(--accent); }

    .mono { font-family: var(--mono); }
    .muted { color: var(--text-muted); }
    .dim { color: var(--text-dim); }

    /* Snapshot Thumbnails */
    .thumb {
      width: 96px;
      height: 60px;
      object-fit: cover;
      object-position: top;
      border-radius: 6px;
      border: 1px solid var(--border);
      background: var(--bg-detail);
      display: block;
      cursor: zoom-in;
      transition: transform 0.15s, border-color 0.15s;
    }
    .thumb:hover { transform: scale(1.06); border-color: var(--accent); }
    .thumb-placeholder {
      width: 96px;
      height: 60px;
      border-radius: 6px;
      border: 1px dashed var(--border);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 11px;
      color: var(--text-dim);
    }

    /* Detail Grid */
    .detail-grid {
      display: grid;
      grid-template-columns: 320px 1fr;
      gap: 18px;
      align-items: start;
    }
    @media (max-width: 960px) {
      .detail-grid { grid-template-columns: 1fr; }
    }
    .detail-snap {
      width: 100%;
      border-radius: 8px;
      border: 1px solid var(--border);
      cursor: zoom-in;
      display: block;
    }
    .detail-section {
      margin-bottom: 14px;
    }
    .detail-section h3 {
      margin: 0 0 8px;
      font-size: 12.5px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--text-muted);
    }
    .console-box {
      background: #070b12;
      color: #dbe6f5;
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 10px 12px;
      font-family: var(--mono);
      font-size: 11.5px;
      max-height: 280px;
      overflow-y: auto;
      line-height: 1.5;
    }
    [data-theme="light"] .console-box {
      background: #0f172a;
      color: #e2e8f0;
    }
    .log-line {
      padding: 3px 0;
      border-bottom: 1px solid rgba(148, 163, 184, 0.12);
      word-break: break-word;
    }
    .log-line:last-child { border-bottom: none; }
    .log-error { color: #fca5a5; }
    .log-warning { color: #fcd34d; }
    .log-info { color: #93c5fd; }
    .log-log { color: #cbd5e1; }
    .log-debug { color: #94a3b8; }

    .finding-item {
      padding: 7px 10px;
      border-radius: 6px;
      background: var(--bg-card);
      border: 1px solid var(--border-subtle);
      margin-bottom: 6px;
      font-size: 12.5px;
    }

    .observers-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
      gap: 8px;
    }
    .observer-card {
      background: var(--bg-card);
      border: 1px solid var(--border-subtle);
      border-radius: 7px;
      padding: 8px 10px;
      font-size: 12px;
    }

    /* Social Preview Card */
    .social-card {
      max-width: 520px;
      background: var(--bg-card);
      border: 1px solid var(--border);
      border-radius: 10px;
      overflow: hidden;
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.2);
    }
    .social-card-img-wrap {
      position: relative;
      width: 100%;
      aspect-ratio: 1.91 / 1;
      background: var(--bg-elev);
      border-bottom: 1px solid var(--border-subtle);
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
    }
    .social-card-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      cursor: zoom-in;
      display: block;
    }
    .social-card-img-badge {
      position: absolute;
      bottom: 8px;
      right: 8px;
      background: rgba(11, 15, 23, 0.82);
      color: #e6edf7;
      padding: 2px 7px;
      border-radius: 5px;
      font-family: var(--mono);
      font-size: 11px;
    }
    .social-card-body {
      padding: 12px 14px;
    }
    .social-card-domain {
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--text-dim);
      margin-bottom: 4px;
    }
    .social-card-title {
      font-size: 15px;
      font-weight: 700;
      color: var(--text);
      margin-bottom: 4px;
      line-height: 1.3;
    }
    .social-card-desc {
      font-size: 12.5px;
      color: var(--text-muted);
      line-height: 1.4;
      display: -webkit-box;
      -webkit-line-clamp: 3;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .social-card-meta {
      margin-top: 8px;
      padding-top: 8px;
      border-top: 1px solid var(--border-subtle);
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
      font-size: 11px;
      color: var(--text-dim);
    }

    /* Google SERP Preview Card */
    .previews-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
      gap: 14px;
      align-items: start;
    }
    .preview-col-title {
      font-size: 11.5px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--text-muted);
      margin-bottom: 8px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .serp-card {
      max-width: 620px;
      background: var(--bg-card);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 14px 16px;
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.2);
    }
    .serp-card.mobile {
      max-width: 390px;
    }
    .serp-header {
      display: flex;
      align-items: center;
      gap: 10px;
      margin-bottom: 6px;
    }
    .serp-favicon {
      width: 26px;
      height: 26px;
      border-radius: 50%;
      border: 1px solid var(--border);
      background: var(--bg-elev);
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      flex-shrink: 0;
      font-size: 12px;
      color: var(--text-dim);
    }
    .serp-favicon img {
      width: 16px;
      height: 16px;
      object-fit: contain;
    }
    .serp-site {
      font-size: 12.5px;
      font-weight: 500;
      color: var(--text);
      line-height: 1.2;
    }
    .serp-crumb {
      font-size: 11.5px;
      color: var(--text-muted);
      line-height: 1.25;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .serp-body-row {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
    }
    .serp-thumb {
      width: 76px;
      height: 76px;
      border-radius: 8px;
      border: 1px solid var(--border);
      object-fit: cover;
      flex-shrink: 0;
      cursor: zoom-in;
    }
    .serp-title {
      font-size: 19px;
      font-weight: 400;
      color: #8ab4f8;
      line-height: 1.3;
      margin: 2px 0 4px;
    }
    .serp-card.mobile .serp-title {
      font-size: 16.5px;
    }
    [data-theme="light"] .serp-title {
      color: #1a0dab;
    }
    .serp-desc {
      font-size: 13px;
      color: var(--text-muted);
      line-height: 1.48;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .serp-card.mobile .serp-desc {
      -webkit-line-clamp: 3;
    }

    /* Table Thumbnail Multi-Viewport Overlay */
    .thumb-wrap {
      position: relative;
      display: inline-block;
    }
    .thumb-pill {
      position: absolute;
      right: 3px;
      bottom: 3px;
      padding: 1px 5px;
      border-radius: 4px;
      background: rgba(11, 15, 23, 0.82);
      color: #e6edf7;
      font-family: var(--mono);
      font-size: 9.5px;
      font-weight: 600;
      pointer-events: none;
      border: 1px solid rgba(148, 163, 184, 0.25);
    }
    .thumb-pill.overflow {
      background: rgba(220, 38, 38, 0.9);
      color: #fff;
      border-color: rgba(254, 202, 202, 0.5);
    }

    /* Multi-Viewport Gallery & Interactive Layout Overlay */
    .vp-gallery {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 8px;
      margin-bottom: 12px;
    }
    .vp-card {
      background: var(--bg-card);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 7px;
      cursor: pointer;
      transition: border-color 0.14s, background 0.14s, transform 0.12s;
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .vp-card:hover {
      border-color: var(--accent);
      background: var(--bg-hover);
      transform: translateY(-1px);
    }
    .vp-card.active {
      border-color: var(--accent);
      background: var(--accent-soft);
      box-shadow: 0 0 0 1px var(--accent);
    }
    .vp-card-thumb {
      width: 100%;
      height: 74px;
      object-fit: cover;
      object-position: top;
      border-radius: 5px;
      border: 1px solid var(--border-subtle);
      background: var(--bg-detail);
      display: block;
    }
    .vp-card-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
      font-size: 11.5px;
      font-weight: 600;
    }
    .vp-card-sub {
      font-family: var(--mono);
      font-size: 10.5px;
      color: var(--text-muted);
      display: flex;
      justify-content: space-between;
      gap: 4px;
    }

    .snap-tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
      margin-bottom: 8px;
    }
    .snap-tabs .btn {
      padding: 4px 8px;
      font-size: 11px;
    }
    .snap-stage {
      position: relative;
      display: inline-block;
      width: 100%;
      border-radius: 8px;
      overflow: hidden;
      border: 1px solid var(--border);
      background: var(--bg-card);
    }
    .snap-stage .detail-snap {
      border: none;
      border-radius: 0;
    }
    .snap-overlay-layer {
      position: absolute;
      inset: 0;
      pointer-events: none;
      overflow: hidden;
    }
    .snap-box {
      position: absolute;
      box-sizing: border-box;
      border: 1.5px solid rgba(56, 189, 248, 0.85);
      background: rgba(56, 189, 248, 0.06);
      pointer-events: auto;
      cursor: pointer;
      transition: background 0.1s, border-color 0.1s;
    }
    .snap-box.partial {
      border-color: rgba(251, 191, 36, 0.9);
      background: rgba(251, 191, 36, 0.08);
    }
    .snap-box.overflow-x {
      border-color: rgba(248, 113, 113, 0.95);
      background: rgba(248, 113, 113, 0.16);
    }
    .snap-box:hover,
    .snap-box.selected {
      border-width: 2px;
      border-color: #ffffff;
      background: rgba(96, 165, 250, 0.28);
      z-index: 10;
    }
    .snap-box-tag {
      position: absolute;
      top: 0;
      left: 0;
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      padding: 0 3px;
      font-family: var(--mono);
      font-size: 9px;
      line-height: 1.3;
      background: rgba(11, 15, 23, 0.85);
      color: #e6edf7;
      display: none;
    }
    .snap-box:hover .snap-box-tag,
    .snap-box.selected .snap-box-tag {
      display: block;
    }
    .snap-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
      margin-top: 8px;
      font-size: 11px;
      color: var(--text-muted);
    }
    .dom-table-wrap {
      max-height: 290px;
      overflow-y: auto;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--bg-card);
      margin-top: 8px;
    }
    .dom-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 11.5px;
      font-family: var(--mono);
    }
    .dom-table th {
      position: sticky;
      top: 0;
      padding: 6px 8px;
      font-size: 10.5px;
      background: var(--bg-elev);
      z-index: 1;
    }
    .dom-table td {
      padding: 5px 8px;
      border-bottom: 1px solid var(--border-subtle);
      vertical-align: top;
    }
    .dom-table tr.dom-el-row {
      cursor: pointer;
    }
    .dom-table tr.dom-el-row:hover,
    .dom-table tr.dom-el-row.selected {
      background: var(--accent-soft);
    }
    .dom-box {
      background: #070b12;
      color: #cfe0f5;
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 10px 12px;
      font-family: var(--mono);
      font-size: 11px;
      max-height: 300px;
      overflow: auto;
      white-space: pre-wrap;
      word-break: break-word;
      line-height: 1.45;
      margin-top: 8px;
    }
    [data-theme="light"] .dom-box {
      background: #0f172a;
      color: #e2e8f0;
    }

    /* Network Waterfall Table */
    .net-wrap {
      max-height: 300px;
      overflow-y: auto;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--bg-card);
    }
    .net-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 11.5px;
      font-family: var(--mono);
    }
    .net-table th {
      position: sticky;
      top: 0;
      padding: 6px 8px;
      font-size: 10.5px;
      background: var(--bg-elev);
      z-index: 1;
    }
    .net-table td {
      padding: 5px 8px;
      border-bottom: 1px solid var(--border-subtle);
      white-space: nowrap;
    }
    .net-url-cell {
      max-width: 340px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .wf-track {
      position: relative;
      width: 150px;
      height: 10px;
      background: var(--bg-detail);
      border-radius: 4px;
      overflow: hidden;
      display: inline-block;
      vertical-align: middle;
      margin-right: 6px;
    }
    .wf-bar {
      position: absolute;
      top: 1px;
      bottom: 1px;
      min-width: 2px;
      border-radius: 3px;
      background: var(--accent);
    }
    .wf-bar.slow { background: var(--warn); }
    .wf-bar.err { background: var(--crit); }

    /* Lightbox Modal */
    .modal {
      position: fixed;
      inset: 0;
      background: rgba(5, 8, 15, 0.85);
      display: none;
      align-items: center;
      justify-content: center;
      z-index: 1000;
      padding: 24px;
    }
    .modal.open { display: flex; }
    .modal-inner {
      max-width: 92vw;
      max-height: 92vh;
      display: flex;
      flex-direction: column;
      gap: 10px;
      align-items: center;
    }
    .modal-inner img {
      max-width: 100%;
      max-height: 82vh;
      border-radius: 10px;
      border: 1px solid var(--border);
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.6);
    }
    .modal-caption {
      color: #e2e8f0;
      font-family: var(--mono);
      font-size: 12.5px;
      text-align: center;
    }

    .edge-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 8px;
    }
    .edge-chip {
      font-family: var(--mono);
      font-size: 11.5px;
      padding: 4px 8px;
      border-radius: 6px;
      background: var(--bg-detail);
      border: 1px solid var(--border-subtle);
      color: var(--text-muted);
    }

    /* Prefix-Grouped Tree Rows */
    .tree-cell {
      display: flex;
      align-items: flex-start;
      gap: 6px;
    }
    .tree-toggle {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 22px;
      height: 22px;
      flex: 0 0 22px;
      border-radius: 6px;
      border: 1px solid var(--border);
      background: var(--bg-elev);
      color: var(--text);
      font-size: 11px;
      cursor: pointer;
      margin-top: 1px;
      transition: background 0.12s, border-color 0.12s;
    }
    .tree-toggle:hover {
      background: var(--accent-soft);
      border-color: var(--accent);
      color: var(--accent);
    }
    .tree-leaf-dot {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 22px;
      height: 22px;
      flex: 0 0 22px;
      color: var(--text-dim);
      font-size: 12px;
      margin-top: 1px;
    }
    tr.tree-child-row {
      background: color-mix(in srgb, var(--bg-detail) 45%, transparent);
    }
    .tree-branch-guide {
      border-left: 2px solid var(--border);
      padding-left: 10px;
    }

    /* Three.js 3D Site Map */
    .graph-card {
      background: var(--bg-card);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      margin-bottom: 18px;
      overflow: hidden;
      box-shadow: var(--shadow);
    }
    .graph-toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 12px 16px;
      border-bottom: 1px solid var(--border);
      background: var(--bg-elev);
    }
    .graph-stage {
      position: relative;
      width: 100%;
      height: 540px;
      background: radial-gradient(circle at 50% 45%, #111c33 0%, #070b14 100%);
      overflow: hidden;
    }
    [data-theme="light"] .graph-stage {
      background: radial-gradient(circle at 50% 45%, #eef4ff 0%, #dbe6f7 100%);
    }
    .graph-canvas {
      width: 100%;
      height: 100%;
      display: block;
    }
    .graph-labels {
      position: absolute;
      inset: 0;
      pointer-events: none;
      overflow: hidden;
    }
    .graph-label {
      position: absolute;
      transform: translate(-50%, -140%);
      font-family: var(--mono);
      font-size: 10.5px;
      font-weight: 600;
      padding: 2px 6px;
      border-radius: 5px;
      background: rgba(11, 15, 23, 0.78);
      color: #e6edf7;
      border: 1px solid rgba(148, 163, 184, 0.28);
      white-space: nowrap;
      transition: opacity 0.12s;
    }
    [data-theme="light"] .graph-label {
      background: rgba(255, 255, 255, 0.88);
      color: #0f172a;
      border-color: rgba(15, 23, 42, 0.2);
    }
    .graph-hud {
      position: absolute;
      left: 12px;
      bottom: 12px;
      max-width: calc(100% - 24px);
      padding: 7px 11px;
      border-radius: 8px;
      background: rgba(11, 15, 23, 0.86);
      border: 1px solid rgba(148, 163, 184, 0.28);
      color: #cbd5e1;
      font-family: var(--mono);
      font-size: 11px;
      pointer-events: auto;
      user-select: text;
      -webkit-user-select: text;
      word-break: break-word;
      z-index: 15;
    }
    .graph-hud.error {
      border-color: var(--crit);
      color: #fecaca;
    }
    [data-theme="light"] .graph-hud {
      background: rgba(255, 255, 255, 0.88);
      color: #334155;
      border-color: rgba(15, 23, 42, 0.16);
    }
    .graph-legend {
      position: absolute;
      right: 12px;
      bottom: 12px;
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
      padding: 7px 11px;
      border-radius: 8px;
      background: rgba(11, 15, 23, 0.78);
      border: 1px solid rgba(148, 163, 184, 0.25);
      color: #cbd5e1;
      font-size: 11px;
      pointer-events: none;
    }
    [data-theme="light"] .graph-legend {
      background: rgba(255, 255, 255, 0.88);
      color: #334155;
      border-color: rgba(15, 23, 42, 0.16);
    }
    .legend-dot {
      display: inline-block;
      width: 9px;
      height: 9px;
      border-radius: 50%;
      margin-right: 4px;
      vertical-align: middle;
    }
    .graph-tooltip {
      position: absolute;
      display: none;
      pointer-events: none;
      z-index: 20;
      max-width: 320px;
      padding: 9px 12px;
      border-radius: 8px;
      background: rgba(11, 15, 23, 0.94);
      border: 1px solid var(--accent);
      color: #e6edf7;
      font-size: 12px;
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
    }

    /* Inter-Page Links List */
    .links-box {
      max-height: 240px;
      overflow-y: auto;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--bg-card);
      padding: 6px 10px;
    }
    .link-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 5px 0;
      border-bottom: 1px solid var(--border-subtle);
      font-size: 12px;
    }
    .link-row:last-child { border-bottom: none; }
    .link-row-url {
      font-family: var(--mono);
      font-size: 11.5px;
      word-break: break-all;
    }
    .link-jump {
      cursor: pointer;
      color: var(--accent);
    }
    .link-jump:hover { text-decoration: underline; }

    /* Compact Row Icon & Icon Variants Grid */
    .page-title-row {
      display: flex;
      align-items: center;
      gap: 7px;
      margin-bottom: 2px;
    }
    .page-favicon {
      width: 18px;
      height: 18px;
      flex: 0 0 18px;
      border-radius: 4px;
      object-fit: contain;
      background: var(--bg-elev);
      border: 1px solid var(--border-subtle);
      padding: 1px;
    }
    .page-favicon-missing {
      width: 18px;
      height: 18px;
      flex: 0 0 18px;
      border-radius: 4px;
      border: 1px dashed var(--border);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 10px;
      color: var(--text-dim);
    }
    .icon-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(195px, 1fr));
      gap: 10px;
    }
    .icon-card {
      background: var(--bg-card);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 10px;
      display: flex;
      flex-direction: column;
      gap: 7px;
      font-size: 11.5px;
    }
    .icon-card.broken { border-color: var(--crit); }
    .icon-preview-box {
      height: 64px;
      border-radius: 6px;
      border: 1px solid var(--border-subtle);
      background-image:
        linear-gradient(45deg, rgba(148,163,184,0.14) 25%, transparent 25%),
        linear-gradient(-45deg, rgba(148,163,184,0.14) 25%, transparent 25%),
        linear-gradient(45deg, transparent 75%, rgba(148,163,184,0.14) 75%),
        linear-gradient(-45deg, transparent 75%, rgba(148,163,184,0.14) 75%);
      background-size: 14px 14px;
      background-position: 0 0, 0 7px, 7px -7px, -7px 0;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
    }
    .icon-preview-img {
      max-width: 48px;
      max-height: 48px;
      object-fit: contain;
      cursor: zoom-in;
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div>
        <h1>${escapeHtml(title)}</h1>
        <div class="subtitle" id="metaSubtitle"></div>
      </div>
      <div class="header-actions">
        ${homeUrl ? `<a class="btn" href="${escapeHtml(homeUrl)}">← Back to Site Doctor</a>` : ''}
        <button class="btn" id="themeBtn">Toggle Theme</button>
        <button class="btn" id="downloadJsonBtn">Download JSON</button>
      </div>
    </div>

    <div class="kpi-grid" id="kpiGrid"></div>
    <div class="summary-panel" id="warningsErrorsPanel"></div>

    <div class="tabs">
      <button class="btn active" data-tab="pages">Page-Level Map</button>
      <button class="btn" data-tab="sites">3D Site Map &amp; Sites</button>
    </div>

    <div id="pagesView">
      <div class="toolbar">
        <input class="search-input" id="searchInput" type="search" placeholder="Search URL, title, console log, or Site Doctor finding..." />
        <select class="select" id="categoryFilter">
          <option value="all">All Sources</option>
          <option value="webring">Webring</option>
          <option value="cognotik-linked">Discovered *.cognotik.com</option>
          <option value="github-pages">GitHub Pages</option>
        </select>
        <select class="select" id="siteFilter">
          <option value="all">All Sites</option>
        </select>
        <select class="select" id="statusFilter">
          <option value="all">All Pages</option>
          <option value="error">Errors Only</option>
          <option value="warning">Warnings Only</option>
          <option value="issues">Any Warnings or Errors</option>
          <option value="console-error">Console Errors</option>
          <option value="console-warn">Console Warnings</option>
          <option value="page-error">Uncaught Page Errors</option>
          <option value="http-error">HTTP &gt;= 400 / Failed</option>
          <option value="sitedr-issue">Site Doctor Issues</option>
          <option value="responsive-overflow">Responsive X-Overflow</option>
          <option value="healthy">Healthy Only</option>
        </select>
        <select class="select" id="viewportFilter" title="Viewport for table thumbnails" style="display:none"></select>
        <button class="btn" id="expandAllBtn" title="Expand all URL groups">Expand All</button>
        <button class="btn" id="collapseAllBtn" title="Collapse all URL groups">Collapse All</button>
        <span class="count-label" id="pageCountLabel"></span>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Snapshot</th>
              <th>Page / Site</th>
              <th>HTTP</th>
              <th>Console &amp; Runtime</th>
              <th>Site Doctor</th>
              <th>Health</th>
            </tr>
          </thead>
          <tbody id="pagesBody"></tbody>
        </table>
      </div>
    </div>

    <div id="sitesView" style="display:none">
      <div class="graph-card">
        <div class="graph-toolbar">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <button class="btn" id="graphBackBtn" style="display:none">← Back to Site Graph</button>
            <strong id="graphTitle">3D Site Map (Three.js)</strong>
            <span class="muted" id="graphSubtitle" style="font-size:12px">Solved to maximize node separation while holding related sites at exact distance = 1.0 • Click or zoom into any site for its Page Graph</span>
          </div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            <button class="btn" id="graphFilterTableBtn" style="display:none">Filter Page Table</button>
            <label id="graphModuleEdgesWrap" style="font-size:12px;display:inline-flex;align-items:center;gap:5px;cursor:pointer">
              <input type="checkbox" id="graphModuleEdges" checked />
              Include repo-parent links
            </label>
            <label style="font-size:12px;display:inline-flex;align-items:center;gap:5px;cursor:pointer">
              <input type="checkbox" id="graphAutoRotate" checked />
              Auto-rotate
            </label>
            <button class="btn" id="graphResolveBtn">Re-solve Layout</button>
            <button class="btn" id="graphResetCamBtn">Reset Camera</button>
          </div>
        </div>
        <div class="graph-stage" id="graphStage">
          <canvas class="graph-canvas" id="graphCanvas"></canvas>
          <div class="graph-labels" id="graphLabels"></div>
          <div class="graph-tooltip" id="graphTooltip"></div>
          <div class="graph-hud" id="graphHud">Initializing 3D solver...</div>
          <div class="graph-legend" id="graphLegend">
            <span><span class="legend-dot" style="background:#60a5fa"></span>Webring</span>
            <span><span class="legend-dot" style="background:#22d3ee"></span>*.cognotik.com</span>
            <span><span class="legend-dot" style="background:#a78bfa"></span>GitHub Pages</span>
            <span><span class="legend-dot" style="background:#f87171"></span>Has Errors</span>
          </div>
        </div>
      </div>

      <div class="table-wrap" style="margin-bottom:18px">
        <table>
          <thead>
            <tr>
              <th>Site</th>
              <th>Source</th>
              <th>Pages</th>
              <th>Page Health</th>
              <th>Console Err / Warn / PageErr</th>
              <th>Site Doctor</th>
              <th>Discovery</th>
            </tr>
          </thead>
          <tbody id="sitesBody"></tbody>
        </table>
      </div>
      <div class="summary-panel" id="linkGraphPanel"></div>
    </div>
  </div>

  <div class="modal" id="lightboxModal">
    <div class="modal-inner">
      <img id="lightboxImg" src="" alt="Page snapshot" />
      <div class="modal-caption" id="lightboxCaption"></div>
    </div>
  </div>

  <script id="reportData" type="application/json">${embeddedData}</script>
  <script src="./vendor/report-app.js" defer></script>
  <script type="module" src="./vendor/report-graph.mjs"></script>
</body>
</html>
`;
}
