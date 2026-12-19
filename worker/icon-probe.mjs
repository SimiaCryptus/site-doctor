/**
 * worker/icon-probe.mjs
 *
 * Lightweight, zero-dependency icon fetcher, format detector, dimension parser,
 * and SHA-256 content hasher with per-run memoization.
 */
import crypto from 'node:crypto';

function detectFormat(contentType, url, buf) {
  const ct = (contentType || '').toLowerCase();
  if (ct.includes('svg') || /\.svg(?:$|\?)/i.test(url)) return 'SVG';
  if (ct.includes('png') || (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47)) {
    return 'PNG';
  }
  if (ct.includes('webp') || (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP')) {
    return 'WEBP';
  }
  if (ct.includes('icon') || /\.ico(?:$|\?)/i.test(url) || (buf.length >= 4 && buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x01 && buf[3] === 0x00)) {
    return 'ICO';
  }
  if (ct.includes('jpeg') || ct.includes('jpg') || (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)) {
    return 'JPEG';
  }
  if (ct.includes('gif') || (buf.length >= 6 && buf.toString('ascii', 0, 3) === 'GIF')) {
    return 'GIF';
  }
  // Sniff XML/SVG text
  const head = buf.slice(0, 256).toString('utf8').trim();
  if (head.includes('<svg')) return 'SVG';
  return 'OTHER';
}

function parseDimensions(format, buf) {
  try {
    if (format === 'PNG' && buf.length >= 24) {
      return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
    }
    if (format === 'GIF' && buf.length >= 10) {
      return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
    }
    if (format === 'ICO' && buf.length >= 22) {
      const count = buf.readUInt16LE(4);
      let maxW = 0;
      let maxH = 0;
      for (let i = 0; i < Math.min(count, 16); i++) {
        const off = 6 + i * 16;
        if (off + 16 > buf.length) break;
        const w = buf[off] === 0 ? 256 : buf[off];
        const h = buf[off + 1] === 0 ? 256 : buf[off + 1];
        if (w * h > maxW * maxH) {
          maxW = w;
          maxH = h;
        }
      }
      if (maxW > 0) return { width: maxW, height: maxH };
    }
    if (format === 'SVG') {
      const head = buf.slice(0, 2048).toString('utf8');
      const vb = head.match(/viewBox\s*=\s*["']\s*[\d.-]+\s+[\d.-]+\s+([\d.]+)\s+([\d.]+)\s*["']/i);
      if (vb) {
        return { width: Math.round(Number(vb[1])), height: Math.round(Number(vb[2])) };
      }
      const wm = head.match(/\bwidth\s*=\s*["'](\d+(?:\.\d+)?)/i);
      const hm = head.match(/\bheight\s*=\s*["'](\d+(?:\.\d+)?)/i);
      if (wm && hm) {
        return { width: Math.round(Number(wm[1])), height: Math.round(Number(hm[1])) };
      }
    }
  } catch {
    // ignore malformed headers
  }
  return { width: null, height: null };
}

export function createIconProber() {
  const cache = new Map();

  async function probeOne(url) {
    if (cache.has(url)) return cache.get(url);

    const promise = (async () => {
      if (url.startsWith('data:')) {
        const comma = url.indexOf(',');
        const meta = comma > 0 ? url.slice(5, comma) : '';
        const contentType = meta.split(';')[0] || 'application/octet-stream';
        const isBase64 = meta.includes(';base64');
        const bodyStr = comma > 0 ? url.slice(comma + 1) : '';
        const buf = isBase64 ? Buffer.from(bodyStr, 'base64') : Buffer.from(decodeURIComponent(bodyStr), 'utf8');
        const format = detectFormat(contentType, url, buf);
        const dims = parseDimensions(format, buf);
        return {
          status: 200,
          ok: buf.length > 0,
          contentType,
          format,
          byteSize: buf.length,
          width: dims.width,
          height: dims.height,
          hash: crypto.createHash('sha256').update(buf).digest('hex').slice(0, 12),
          error: null,
        };
      }

      try {
        const res = await fetch(url, {
          method: 'GET',
          redirect: 'follow',
          signal: AbortSignal.timeout(7000),
          headers: { 'User-Agent': 'SiteDoctorMap/1.0' },
        });
        const contentType = (res.headers.get('content-type') || '').split(';')[0].trim();
        const arrBuf = await res.arrayBuffer();
        const buf = Buffer.from(arrBuf.slice(0, 512 * 1024));
        const looksHtml = contentType.includes('text/html');
        const ok = res.ok && buf.length > 0 && !looksHtml;
        const format = looksHtml ? 'HTML (not icon)' : detectFormat(contentType, url, buf);
        const dims = ok ? parseDimensions(format, buf) : { width: null, height: null };
        return {
          status: res.status,
          ok,
          contentType: contentType || null,
          format,
          byteSize: buf.length,
          width: dims.width,
          height: dims.height,
          hash: ok ? crypto.createHash('sha256').update(buf).digest('hex').slice(0, 12) : null,
          error: ok ? null : looksHtml ? 'Returned HTML instead of image' : `HTTP ${res.status}`,
        };
      } catch (err) {
        return {
          status: 0,
          ok: false,
          contentType: null,
          format: 'ERR',
          byteSize: 0,
          width: null,
          height: null,
          hash: null,
          error: err?.cause?.code || err?.name || err?.message || 'Fetch failed',
        };
      }
    })();

    cache.set(url, promise);
    return promise;
  }

  async function probePageIcons(rawIcons) {
    const byUrl = new Map();
    for (const item of rawIcons || []) {
      if (!item || !item.url) continue;
      const existing = byUrl.get(item.url);
      if (existing) {
        if (item.rel && !existing.rels.includes(item.rel)) existing.rels.push(item.rel);
        if (item.source && !existing.sources.includes(item.source)) existing.sources.push(item.source);
        if (item.sizes && !existing.sizes) existing.sizes = item.sizes;
        if (item.type && !existing.declaredType) existing.declaredType = item.type;
        if (item.purpose && !existing.purpose) existing.purpose = item.purpose;
      } else {
        byUrl.set(item.url, {
          url: item.url,
          rels: item.rel ? [item.rel] : [],
          sources: item.source ? [item.source] : [],
          sizes: item.sizes || null,
          declaredType: item.type || null,
          purpose: item.purpose || null,
        });
      }
    }

    const entries = [...byUrl.values()].slice(0, 24);
    const probed = await Promise.all(
      entries.map(async (e) => {
        const p = await probeOne(e.url);
        return {
          url: e.url,
          rel: e.rels.join(', '),
          source: e.sources.join(', '),
          sizes: e.sizes,
          declaredType: e.declaredType,
          purpose: e.purpose,
          ...p,
        };
      })
    );

    // Filter out default-fallback /favicon.ico if it 404s AND there are already valid explicit icons
    const hasExplicitOk = probed.some((i) => i.ok && i.source !== 'default-fallback');
    const finalIcons = probed.filter((i) => !(i.source === 'default-fallback' && !i.ok && hasExplicitOk));

    const primary =
      finalIcons.find((i) => i.ok && i.source !== 'default-fallback' && i.format === 'SVG') ||
      finalIcons.find((i) => i.ok && i.source !== 'default-fallback') ||
      finalIcons.find((i) => i.ok) ||
      null;

    const okCount = finalIcons.filter((i) => i.ok).length;
    const brokenCount = finalIcons.filter((i) => !i.ok).length;
    const uniqueHashes = new Set(finalIcons.filter((i) => i.hash).map((i) => i.hash)).size;

    return {
      icons: finalIcons,
      summary: {
        primaryUrl: primary ? primary.url : null,
        primaryFormat: primary ? primary.format : null,
        totalCount: finalIcons.length,
        okCount,
        brokenCount,
        uniqueHashes,
      },
    };
  }

  return { probePageIcons };
}
