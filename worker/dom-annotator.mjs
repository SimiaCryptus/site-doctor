/**
 * worker/dom-annotator.mjs
 *
 * Shared multi-viewport configuration and layout-annotated DOM capture helpers
 * used by both `worker/crawl-map.mjs` (`sitedr map`) and `worker/src/index.ts`
 * (`sitedr audit --browser` / `sitedr preview --browser`).
 */

export const DEFAULT_VIEWPORTS = [
  { id: 'desktop', label: 'Desktop 1440×900', width: 1440, height: 900, isMobile: false },
  { id: 'laptop', label: 'Laptop 1280×800', width: 1280, height: 800, isMobile: false },
  { id: 'tablet', label: 'Tablet 768×1024', width: 768, height: 1024, isMobile: false },
  { id: 'mobile', label: 'Mobile 390×844', width: 390, height: 844, isMobile: true },
];

export const VIEWPORT_PRESETS = Object.fromEntries(
  DEFAULT_VIEWPORTS.map((vp) => [vp.id, vp])
);

export const DEFAULT_DOM_THRESHOLDS = {
  minPx: 16,
  maxParentPct: 90,
  maxInlineText: 400,
};

/**
 * Parses a comma-separated viewport spec string such as:
 *   "desktop,tablet,mobile"
 *   "desktop:1440x900,mobile:375x667"
 *   "1920x1080,390x844"
 */
export function parseViewportsSpec(spec) {
  if (!spec || !String(spec).trim()) {
    return DEFAULT_VIEWPORTS.map((v) => ({ ...v }));
  }
  const tokens = String(spec)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const out = [];
  const seen = new Set();

  for (const tok of tokens) {
    const lower = tok.toLowerCase();
    if (VIEWPORT_PRESETS[lower]) {
      const preset = VIEWPORT_PRESETS[lower];
      if (!seen.has(preset.id)) {
        seen.add(preset.id);
        out.push({ ...preset });
      }
      continue;
    }

    const match = tok.match(/^(?:([a-zA-Z0-9_-]+):)?(\d{3,4})[x×](\d{3,4})$/);
    if (!match) {
      throw new Error(
        `Invalid viewport spec "${tok}". Use presets (${Object.keys(VIEWPORT_PRESETS).join(', ')}) or [name:]WxH (e.g. mobile:390x844).`
      );
    }
    const width = Number.parseInt(match[2], 10);
    const height = Number.parseInt(match[3], 10);
    const id = (match[1] || `${width}x${height}`).toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
    if (seen.has(id)) continue;
    seen.add(id);
    const isMobile = width <= 480;
    const prettyName = match[1]
      ? `${match[1].charAt(0).toUpperCase()}${match[1].slice(1)} ${width}×${height}`
      : `${width}×${height}`;
    out.push({ id, label: prettyName, width, height, isMobile });
  }

  return out.length > 0 ? out : DEFAULT_VIEWPORTS.map((v) => ({ ...v }));
}

/**
 * Evaluates the current Playwright page at its active viewport and returns a
 * cloned, layout-annotated HTML DOM string plus viewport geometry metrics.
 *
 * Elements are annotated with:
 *   - data-sd-rect="x,y,w,h"       (document-relative rounded px)
 *   - data-sd-view="in-view|partial|below-fold|offscreen[,overflow-x]"
 *   - data-sd-parent-pct="NN"      (% of nearest already-annotated ancestor's area)
 *
 * Annotation is gated by:
 *   - minPx: element width >= minPx && height >= minPx (or overflows viewport)
 *   - maxParentPct: element area <= maxParentPct% of nearest annotated ancestor
 *                   (unless it breaks out of its ancestor or overflows the viewport)
 */
export async function captureAnnotatedDom(page, viewport, thresholds = {}) {
  const opts = {
    viewportId: viewport.id,
    viewportWidth: viewport.width,
    viewportHeight: viewport.height,
    minPx: Number.isFinite(thresholds.minPx) ? Math.max(1, thresholds.minPx) : DEFAULT_DOM_THRESHOLDS.minPx,
    maxParentPct: Number.isFinite(thresholds.maxParentPct)
      ? Math.min(100, Math.max(1, thresholds.maxParentPct))
      : DEFAULT_DOM_THRESHOLDS.maxParentPct,
    maxInlineText: Number.isFinite(thresholds.maxInlineText)
      ? Math.max(0, thresholds.maxInlineText)
      : DEFAULT_DOM_THRESHOLDS.maxInlineText,
  };

  return page.evaluate((cfg) => {
    const vw = window.innerWidth || cfg.viewportWidth;
    const vh = window.innerHeight || cfg.viewportHeight;
    const docEl = document.documentElement;
    const clientWidth = docEl?.clientWidth || vw;
    const clientHeight = docEl?.clientHeight || vh;
    const scrollWidth = docEl?.scrollWidth || clientWidth;
    const scrollHeight = docEl?.scrollHeight || clientHeight;
    const overflowPx = Math.max(0, scrollWidth - clientWidth);

    if (!docEl) {
      return {
        html: '',
        scrollWidth,
        scrollHeight,
        clientWidth,
        clientHeight,
        overflowPx,
        annotatedElementCount: 0,
        totalElementCount: 0,
      };
    }

    const scrollX = window.scrollX || 0;
    const scrollY = window.scrollY || 0;
    const cloneRoot = docEl.cloneNode(true);

    const SKIP_TAGS = new Set([
      'HEAD',
      'META',
      'LINK',
      'TITLE',
      'BASE',
      'SCRIPT',
      'STYLE',
      'NOSCRIPT',
      'TEMPLATE',
    ]);

    let totalElementCount = 0;
    let annotatedElementCount = 0;

    function trimCodeNode(node) {
      if (!node || !node.textContent) return;
      const len = node.textContent.length;
      if (len > cfg.maxInlineText) {
        node.textContent = `/* omitted ${len} chars */`;
      }
    }

    function walk(liveEl, cloneEl, refBox) {
      if (!liveEl || !cloneEl) return;
      const tag = liveEl.tagName ? liveEl.tagName.toUpperCase() : '';

      if (tag === 'SCRIPT' || tag === 'STYLE') {
        trimCodeNode(cloneEl);
        return;
      }
      if (SKIP_TAGS.has(tag)) {
        return;
      }

      let nextRefBox = refBox;

      if (tag !== 'HTML') {
        totalElementCount++;
        const style = window.getComputedStyle(liveEl);
        const hidden =
          style.display === 'none' ||
          style.visibility === 'hidden' ||
          Number.parseFloat(style.opacity || '1') === 0;
        if (hidden) {
          return;
        }

        const rect = liveEl.getBoundingClientRect();
        const x = Math.round(rect.left + scrollX);
        const y = Math.round(rect.top + scrollY);
        const w = Math.round(rect.width);
        const h = Math.round(rect.height);
        const area = w * h;
        const overflowX = w > 0 && (rect.right > clientWidth + 1 || rect.left < -1);

        let shouldAnnotate = false;
        let parentPct = null;

        if (tag === 'BODY') {
          shouldAnnotate = w > 0 && h > 0;
        } else {
          const meetsSize = (w >= cfg.minPx && h >= cfg.minPx) || (overflowX && w > 0 && h > 0);
          if (meetsSize) {
            if (!refBox || refBox.area <= 0) {
              shouldAnnotate = true;
            } else {
              const pct = (area / refBox.area) * 100;
              parentPct = Math.round(pct);
              const breaksOut =
                x < refBox.x - 2 ||
                y < refBox.y - 2 ||
                x + w > refBox.x + refBox.w + 2 ||
                y + h > refBox.y + refBox.h + 2;
              if (pct <= cfg.maxParentPct || breaksOut || overflowX) {
                shouldAnnotate = true;
              }
            }
          }
        }

        if (shouldAnnotate) {
          const inView = y < vh && y + h > 0 && x < vw && x + w > 0;
          const fullyInView = y >= 0 && y + h <= vh && x >= 0 && x + w <= vw;
          const baseView = fullyInView
            ? 'in-view'
            : inView
              ? 'partial'
              : y >= vh
                ? 'below-fold'
                : 'offscreen';
          const viewAttr = overflowX ? `${baseView},overflow-x` : baseView;

          cloneEl.setAttribute('data-sd-rect', `${x},${y},${w},${h}`);
          cloneEl.setAttribute('data-sd-view', viewAttr);
          if (parentPct !== null) {
            cloneEl.setAttribute('data-sd-parent-pct', String(parentPct));
          }
          annotatedElementCount++;
          nextRefBox = { x, y, w, h, area };
        }
      }

      const liveChildren = liveEl.children;
      const cloneChildren = cloneEl.children;
      const count = Math.min(liveChildren.length, cloneChildren.length);
      for (let i = 0; i < count; i++) {
        walk(liveChildren[i], cloneChildren[i], nextRefBox);
      }
    }

    // Also trim script/style nodes inside <head>
    const cloneHead = cloneRoot.querySelector('head');
    if (cloneHead) {
      for (const el of cloneHead.querySelectorAll('script, style')) {
        trimCodeNode(el);
      }
    }

    walk(docEl, cloneRoot, null);

    const header =
      `<!-- sitedr-annotated-dom viewport="${cfg.viewportId}" size="${cfg.viewportWidth}x${cfg.viewportHeight}" ` +
      `scroll="${scrollWidth}x${scrollHeight}" overflowX="${overflowPx}" ` +
      `minPx="${cfg.minPx}" maxParentPct="${cfg.maxParentPct}" ` +
      `annotated="${annotatedElementCount}/${totalElementCount}" -->\n`;

    return {
      html: `${header}<!DOCTYPE html>\n${cloneRoot.outerHTML}`,
      scrollWidth,
      scrollHeight,
      clientWidth,
      clientHeight,
      overflowPx,
      annotatedElementCount,
      totalElementCount,
    };
  }, opts);
}

