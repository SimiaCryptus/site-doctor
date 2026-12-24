import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Eye,
  Globe,
  Image as ImageIcon,
  Monitor,
  Search,
  Smartphone,
} from "lucide-react";
import type { PageInspectionResult, SocialCardPreview } from "../types";

interface Props {
  page: PageInspectionResult;
}

export const SocialPreviewStudio: React.FC<Props> = ({ page }) => {
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [showSafeZone, setShowSafeZone] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  const copySnippet = async () => {
    await navigator.clipboard.writeText(page.social.suggested_html_snippet);
    setCopiedSnippet(true);
    setTimeout(() => setCopiedSnippet(false), 1800);
  };

  const googleCard = page.social.cards.find(
    (c) => c.platform === "Google Search" || c.card_type === "serp_snippet",
  );
  const socialCards = page.social.cards.filter((c) => c !== googleCard);

  return (
    <section className="min-w-0 space-y-4">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold">Search &amp; Social Preview Studio</h2>
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            Simulated Google SERP snippet and social link cards rendered from parsed metadata for <code>{page.final_url}</code>.
            Live platforms may cache, crop, or rewrite snippets differently.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="sd-pill inline-flex p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setDevice("desktop")}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 ${
                device === "desktop" ? "bg-sky-500/20 font-semibold text-sky-400" : ""
              }`}
            >
              <Monitor className="h-3.5 w-3.5" /> Desktop
            </button>
            <button
              type="button"
              onClick={() => setDevice("mobile")}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 ${
                device === "mobile" ? "bg-sky-500/20 font-semibold text-sky-400" : ""
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" /> Mobile
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowSafeZone((s) => !s)}
            className={`sd-pill inline-flex cursor-pointer items-center gap-1.5 px-3 py-1.5 text-xs font-medium ${
              showSafeZone ? "text-sky-400" : ""
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            <span>{showSafeZone ? "Hide 1080×600 Safe Zone" : "Show Safe Zone"}</span>
          </button>
        </div>
      </div>

      {googleCard && (
        <GoogleSearchPreviewCard card={googleCard} page={page} device={device} />
      )}

      <div
        className={`grid min-w-0 gap-4 ${
          device === "mobile" ? "mx-auto max-w-md grid-cols-1" : "grid-cols-1 md:grid-cols-2 lg:grid-cols-3"
        }`}
      >
        {socialCards.map((card) => (
          <SocialCard key={card.platform} card={card} showSafeZone={showSafeZone} />
        ))}
      </div>

      <div className="sd-card min-w-0 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">Recommended Social Meta Tag Snippet</h3>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              {page.social.missing_tags.length === 0
                ? "All core Open Graph & Twitter Card tags are present."
                : `Missing tags detected: ${page.social.missing_tags.join(", ")}`}
            </p>
          </div>
          <button
            type="button"
            onClick={copySnippet}
            className="sd-pill inline-flex cursor-pointer items-center gap-1.5 px-3 py-1 text-xs font-medium hover:opacity-80"
          >
            {copiedSnippet ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copiedSnippet ? "Copied HTML" : "Copy <meta> Snippet"}</span>
          </button>
        </div>
        <pre
          className="mt-3 overflow-x-auto rounded-lg p-3 text-xs"
          style={{ background: "var(--surface-2)", color: "var(--text)" }}
        >
          <code>{page.social.suggested_html_snippet}</code>
        </pre>
      </div>
    </section>
  );
};

const GoogleSearchPreviewCard: React.FC<{
  card: SocialCardPreview;
  page: PageInspectionResult;
  device: "desktop" | "mobile";
}> = ({ card, page, device }) => {
  const [faviconFailed, setFaviconFailed] = useState(false);
  const [thumbFailed, setThumbFailed] = useState(false);

  const faviconUrl = (() => {
    const rawIcon = page.extracted.icons?.[0]?.[1];
    try {
      const base = new URL(page.final_url);
      if (rawIcon) return new URL(rawIcon, base).toString();
      return `${base.origin}/favicon.ico`;
    } catch {
      return null;
    }
  })();

  const siteName = (() => {
    const ogSite = page.extracted.og_tags?.["og:site_name"]?.[0];
    if (ogSite) return ogSite;
    try {
      return new URL(page.final_url).hostname.replace(/^www\./i, "");
    } catch {
      return card.display_url;
    }
  })();

  useEffect(() => {
    setFaviconFailed(false);
    setThumbFailed(false);
  }, [page.final_url, card.image_url]);

  const isExample = (u: string | null) =>
    Boolean(u && /^https?:\/\/([^/]+\.)?example\.(com|org|net)(\/|$)/i.test(u));

  const titleLen = card.title.length;
  const descLen = card.description.length;

  return (
    <article
      className={`sd-card overflow-hidden ${device === "mobile" ? "mx-auto max-w-md" : ""}`}
    >
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-b px-3.5 py-2 text-xs"
        style={{ borderColor: "var(--border)", background: "var(--surface-2)" }}
      >
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <Search className="h-3.5 w-3.5 text-sky-400" />
          Google Search Result Preview ({device === "mobile" ? "Mobile SERP" : "Desktop SERP"})
        </span>
        <div className="flex items-center gap-2 text-[11px]" style={{ color: "var(--text-muted)" }}>
          <span className={titleLen > 60 ? "text-amber-400" : ""}>Title: {titleLen}/60</span>
          <span>·</span>
          <span className={descLen > 160 ? "text-amber-400" : ""}>Desc: {descLen}/160</span>
        </div>
      </div>

      <div className="p-4">
        <div className={device === "mobile" ? "max-w-[380px]" : "max-w-[620px]"}>
          {/* Favicon + Site Name + Breadcrumb */}
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full border"
              style={{ borderColor: "var(--border)", background: "var(--surface-2)" }}
            >
              {faviconUrl && !faviconFailed && !isExample(faviconUrl) ? (
                <img
                  src={faviconUrl}
                  alt=""
                  className="h-4 w-4 object-contain"
                  onError={() => setFaviconFailed(true)}
                />
              ) : (
                <Globe className="h-3.5 w-3.5 opacity-60" />
              )}
            </div>
            <div className="min-w-0 leading-tight">
              <div className="truncate text-xs font-medium">{siteName}</div>
              <div
                className="truncate text-[11px]"
                style={{ color: "var(--text-muted)" }}
              >
                {card.display_url}
              </div>
            </div>
          </div>

          {/* SERP Title + Description (+ optional mobile thumbnail) */}
          <div className="mt-2 flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h3
                className={`cursor-pointer font-normal leading-snug hover:underline ${
                  device === "mobile" ? "line-clamp-2 text-[17px]" : "line-clamp-1 text-[20px]"
                }`}
                style={{ color: "#8ab4f8" }}
              >
                {card.title || "(Untitled page)"}
              </h3>
              <p
                className={`mt-1 text-[13px] leading-relaxed ${
                  device === "mobile" ? "line-clamp-3" : "line-clamp-2"
                }`}
                style={{ color: "var(--text-muted)" }}
              >
                {card.description || "(No meta description — Google will generate a snippet from page body text.)"}
              </p>
            </div>

            {device === "mobile" && card.image_url && !thumbFailed && !isExample(card.image_url) && (
              <img
                src={card.image_url}
                alt=""
                className="h-20 w-20 shrink-0 rounded-lg border object-cover"
                style={{ borderColor: "var(--border)" }}
                onError={() => setThumbFailed(true)}
              />
            )}
          </div>
        </div>

        <div
          className="mt-3 flex flex-wrap gap-1.5 border-t pt-2 text-[10px]"
          style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
        >
          <span>Title: {card.title_source}</span>
          <span>·</span>
          <span>Desc: {card.description_source}</span>
        </div>

        {card.warnings.length > 0 && (
          <ul className="mt-2 space-y-1">
            {card.warnings.map((w, i) => (
              <li
                key={i}
                className="flex items-start gap-1.5 rounded bg-amber-500/10 px-2 py-1 text-[11px] text-amber-300"
              >
                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                <span>{w}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </article>
  );
};

const SocialCard: React.FC<{ card: SocialCardPreview; showSafeZone: boolean }> = ({
  card,
  showSafeZone,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => {
    setImgFailed(false);
  }, [card.image_url]);

  const isDiscord = card.platform === "Discord";
  const isSlack = card.platform === "Slack";
  const probe = card.image_probe;

  return (
    <article
      className="sd-card flex min-w-0 flex-col overflow-hidden"
      style={
        isDiscord || isSlack
          ? { borderLeft: `4px solid ${card.accent_color || "#38bdf8"}` }
          : undefined
      }
    >
      <div
        className="flex items-center justify-between border-b px-3 py-2 text-xs"
        style={{ borderColor: "var(--border)", background: "var(--surface-2)" }}
      >
        <span className="font-semibold">{card.platform}</span>
        <span style={{ color: "var(--text-muted)" }}>{card.card_type}</span>
      </div>

      {/* Simulated Preview Image Area */}
      <div className="relative aspect-[1.91/1] w-full overflow-hidden bg-slate-900/80">
        {card.image_url ? (
          <>
            {!imgFailed &&
              !/^https?:\/\/([^/]+\.)?example\.(com|org|net)(\/|$)/i.test(card.image_url) && (
              <img
                key={card.image_url}
                src={card.image_url}
                alt={card.title || "Social card preview"}
                className="h-full w-full object-cover"
                onError={() => setImgFailed(true)}
              />
            )}
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-gradient-to-br from-sky-900/30 to-slate-950/40 p-3 text-center">
              <span className="rounded bg-black/55 px-2 py-0.5 text-[11px] text-slate-200 backdrop-blur-sm">
                {imgFailed
                  ? `Image preview blocked or failed (${card.image_url})`
                  : probe?.width && probe?.height
                    ? `${probe.width}×${probe.height} px · ${
                        probe.byte_size ? `${(probe.byte_size / 1024).toFixed(0)} KB` : "probed"
                      }`
                    : card.image_source || "og:image"}
              </span>
            </div>
            {showSafeZone && (
              <div
                className="pointer-events-none absolute inset-[5%] border-2 border-dashed border-amber-400/90"
                title="1080×600 central safe zone"
              >
                <span className="absolute top-1 left-1 rounded bg-amber-500/90 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
                  Safe Zone (1080×600)
                </span>
              </div>
            )}
          </>
        ) : (
          <div
            className="flex h-full w-full flex-col items-center justify-center gap-1.5 p-4 text-center text-xs"
            style={{ color: "var(--text-muted)" }}
          >
            <ImageIcon className="h-6 w-6 opacity-50" />
            <span>No preview image — text-only fallback</span>
          </div>
        )}
      </div>

      {/* Card Text Body */}
      <div className="flex flex-1 flex-col gap-1.5 p-3">
        <div className="text-[11px] font-medium tracking-wide" style={{ color: "var(--text-muted)" }}>
          {card.display_url}
        </div>
        <h3 className="line-clamp-2 text-sm font-semibold leading-snug">
          {card.title || "(Untitled page)"}
        </h3>
        <p className="line-clamp-3 text-xs leading-relaxed" style={{ color: "var(--text-muted)" }}>
          {card.description || "(No description metadata found)"}
        </p>

        <div
          className="mt-2 flex flex-wrap gap-1.5 border-t pt-2 text-[10px]"
          style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
        >
          <span>Title: {card.title_source}</span>
          <span>·</span>
          <span>Desc: {card.description_source}</span>
        </div>

        {card.warnings.length > 0 && (
          <ul className="mt-2 space-y-1">
            {card.warnings.map((w, i) => (
              <li
                key={i}
                className="flex items-start gap-1.5 rounded bg-amber-500/10 px-2 py-1 text-[11px] text-amber-300"
              >
                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                <span>{w}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </article>
  );
};
