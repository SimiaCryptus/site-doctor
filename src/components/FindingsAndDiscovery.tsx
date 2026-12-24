import React, { useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Code2,
  Copy,
  Info,
  Layers,
  Lock,
  Network,
  Smartphone,
} from "lucide-react";
import type { DiagnosticDomain, FindingScope, RenderedEvidence, SiteAuditReport, ViewportSnapshot } from "../types";

interface Props {
  report: SiteAuditReport;
  onSelectPage: (url: string) => void;
}

const SCOPE_LABELS: Record<FindingScope, string> = {
  site_wide_config: "Site-Wide Config",
  shared_template: "Shared Template",
  discovery_navigation: "Discovery & Navigation",
  page_specific: "Page-Specific",
};

export const FindingsAndDiscovery: React.FC<Props> = ({ report, onSelectPage }) => {
  const [domainFilter, setDomainFilter] = useState<DiagnosticDomain | "all">("all");
  const [scopeFilter, setScopeFilter] = useState<FindingScope | "all">("all");

  const filtered = report.finding_groups.filter(
    (g) =>
      (domainFilter === "all" || g.domain === domainFilter) &&
      (scopeFilter === "all" || g.scope === scopeFilter),
  );

  const summaryButtons: Array<{ key: DiagnosticDomain; label: string; count: number }> = [
    { key: "discovery", label: "Discovery", count: report.summary.discovery_issues },
    { key: "compatibility", label: "Compatibility", count: report.summary.compatibility_issues },
    { key: "social", label: "Social", count: report.summary.social_issues },
    { key: "search", label: "Search", count: report.summary.search_issues },
    { key: "robots_ai", label: "Robots & AI", count: report.summary.robots_ai_issues },
    { key: "privacy_security", label: "Privacy & Security", count: report.summary.privacy_security_issues },
    { key: "http_tls", label: "HTTP & TLS", count: report.summary.http_tls_issues },
  ];

  const primaryTls = report.pages.find((p) => p.tls)?.tls ?? null;
  const renderedPages = report.pages.filter((p) => p.rendered);

  return (
    <div className="min-w-0 space-y-6">
      {/* Clickable Domain Summary Bar (No arbitrary 73/100 score!) */}
      <section className="sd-card min-w-0 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">Site-Wide Diagnostic Summary</h2>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              {report.summary.pages_analyzed} page(s) analyzed · {report.summary.rendered_pages} browser-rendered · Click any domain to filter root-cause findings.
            </p>
          </div>
          {domainFilter !== "all" && (
            <button
              type="button"
              onClick={() => setDomainFilter("all")}
              className="sd-pill cursor-pointer px-2.5 py-1 text-xs"
            >
              Clear Filter
            </button>
          )}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
          {summaryButtons.map((b) => (
            <button
              key={b.key}
              type="button"
              onClick={() => setDomainFilter(domainFilter === b.key ? "all" : b.key)}
              className={`sd-card cursor-pointer p-3 text-left transition ${
                domainFilter === b.key ? "border-sky-400 bg-sky-500/15" : "hover:border-sky-500/50"
              }`}
            >
              <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                {b.label}
              </div>
              <div
                className={`mt-1 text-xl font-bold ${
                  b.count === 0 ? "text-emerald-400" : "text-amber-300"
                }`}
              >
                {b.count}
              </div>
            </button>
          ))}
        </div>

        {/* Scope filter pills */}
        <div className="mt-4 flex flex-wrap gap-2">
          {(["all", "site_wide_config", "shared_template", "discovery_navigation", "page_specific"] as const).map(
            (sc) => (
              <button
                key={sc}
                type="button"
                onClick={() => setScopeFilter(sc)}
                className={`sd-pill cursor-pointer px-3 py-1 text-xs ${
                  scopeFilter === sc ? "border-sky-400 bg-sky-500/20 font-semibold text-sky-300" : ""
                }`}
              >
                {sc === "all" ? "All Scopes" : SCOPE_LABELS[sc]}
              </button>
            ),
          )}
        </div>

        {/* Grouped Root-Cause Findings */}
        <div className="mt-4 space-y-3">
          {filtered.length === 0 ? (
            <div className="rounded-lg border p-4 text-xs text-emerald-400" style={{ borderColor: "var(--border)" }}>
              No findings match the current filter.
            </div>
          ) : (
            filtered.map((g) => (
              <div
                key={g.group_id}
                className="rounded-xl border p-4"
                style={{ borderColor: "var(--border)", background: "var(--surface-2)" }}
              >
                <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2.5">
                    {g.severity === "error" ? (
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                    ) : g.severity === "warning" ? (
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                    ) : (
                      <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold">{g.title}</h3>
                        <span className="sd-pill px-2 py-0.5 text-[10px] font-medium">
                          {SCOPE_LABELS[g.scope]}
                        </span>
                        <span className="font-mono text-[10px]" style={{ color: "var(--text-muted)" }}>
                          {g.rule_id}
                        </span>
                      </div>
                      <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
                        {g.summary}
                      </p>
                      {g.remediation && (
                        <p className="mt-1.5 text-xs text-sky-300">
                          <strong>Suggested fix:</strong> {g.remediation}
                        </p>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectPage(g.representative_url)}
                    className="sd-pill shrink-0 cursor-pointer px-2.5 py-1 text-[11px] hover:border-sky-400"
                  >
                    Inspect {g.affected_count}/{g.total_in_scope}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Sitemap vs. Link Graph Reconciliation & Template Clusters */}
      <div className="grid min-w-0 gap-6 lg:grid-cols-2">
        <section className="sd-card min-w-0 p-5">
          <div className="flex items-center gap-2">
            <Network className="h-5 w-5" style={{ color: "var(--accent)" }} />
            <h2 className="text-base font-semibold">Sitemap vs. Internal Link Graph</h2>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-lg border p-2.5" style={{ borderColor: "var(--border)" }}>
              <div style={{ color: "var(--text-muted)" }}>In Sitemap</div>
              <div className="mt-1 text-lg font-bold">{report.sitemap_diff.sitemap_url_count}</div>
            </div>
            <div className="rounded-lg border p-2.5" style={{ borderColor: "var(--border)" }}>
              <div style={{ color: "var(--text-muted)" }}>Crawled</div>
              <div className="mt-1 text-lg font-bold">{report.sitemap_diff.crawled_url_count}</div>
            </div>
            <div className="rounded-lg border p-2.5" style={{ borderColor: "var(--border)" }}>
              <div style={{ color: "var(--text-muted)" }}>Overlap</div>
              <div className="mt-1 text-lg font-bold text-emerald-400">
                {report.sitemap_diff.in_both_count}
              </div>
            </div>
          </div>

          <div className="mt-4 space-y-2.5 text-xs">
            {report.sitemap_diff.orphans_in_sitemap_only.length > 0 && (
              <div className="rounded border border-amber-500/30 bg-amber-500/10 p-2.5">
                <strong className="text-amber-300">
                  Orphans (in sitemap, not internally linked):
                </strong>
                <ul className="mt-1 list-disc pl-5 font-mono text-[11px]">
                  {report.sitemap_diff.orphans_in_sitemap_only.map((u) => (
                    <li key={u}>{u}</li>
                  ))}
                </ul>
              </div>
            )}
            {report.sitemap_diff.linked_missing_from_sitemap.length > 0 && (
              <div className="rounded border border-sky-500/30 bg-sky-500/10 p-2.5">
                <strong className="text-sky-300">
                  Linked pages missing from sitemap.xml:
                </strong>
                <ul className="mt-1 list-disc pl-5 font-mono text-[11px]">
                  {report.sitemap_diff.linked_missing_from_sitemap.map((u) => (
                    <li key={u}>{u}</li>
                  ))}
                </ul>
              </div>
            )}
            {report.sitemap_diff.dirty_sitemap_urls.length > 0 && (
              <div className="rounded border border-rose-500/30 bg-rose-500/10 p-2.5">
                <strong className="text-rose-300">Dirty sitemap entries:</strong>
                <ul className="mt-1 list-disc pl-5 font-mono text-[11px]">
                  {report.sitemap_diff.dirty_sitemap_urls.map(([u, reason]) => (
                    <li key={u}>
                      {u} — {reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>

        <section className="sd-card min-w-0 p-5">
          <div className="flex items-center gap-2">
            <Layers className="h-5 w-5" style={{ color: "var(--accent)" }} />
            <h2 className="text-base font-semibold">Structural Template Clusters</h2>
          </div>
          <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
            Pages grouped by DOM skeleton &amp; URL pattern for shared-template root-cause detection and selective browser sampling.
          </p>
          <div className="mt-3 space-y-2.5">
            {report.template_clusters.map((c) => (
              <div
                key={c.template_id}
                className="rounded-lg border p-3 text-xs"
                style={{ borderColor: "var(--border)", background: "var(--surface-2)" }}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold">{c.label}</span>
                  <span className="sd-pill px-2 py-0.5 text-[10px]">{c.page_count} page(s)</span>
                </div>
                <div className="mt-1.5 text-[11px]" style={{ color: "var(--text-muted)" }}>
                  Representative(s):{" "}
                  {c.representative_urls.map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => onSelectPage(u)}
                      className="mr-2 cursor-pointer font-mono text-sky-400 underline"
                    >
                      {u}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* TLS Certificate & Mobile Rendered Compatibility */}
      <div className="grid min-w-0 gap-6 lg:grid-cols-2">
        <section className="sd-card min-w-0 p-5">
          <div className="flex items-center gap-2">
            <Lock className="h-5 w-5" style={{ color: "var(--accent)" }} />
            <h2 className="text-base font-semibold">TLS &amp; Certificate Diagnostics</h2>
          </div>
          {primaryTls ? (
            <dl className="mt-3 grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded border p-2.5" style={{ borderColor: "var(--border)" }}>
                <dt style={{ color: "var(--text-muted)" }}>Protocol</dt>
                <dd className="mt-0.5 font-mono font-semibold">{primaryTls.protocol}</dd>
              </div>
              <div className="rounded border p-2.5" style={{ borderColor: "var(--border)" }}>
                <dt style={{ color: "var(--text-muted)" }}>Days Remaining</dt>
                <dd
                  className={`mt-0.5 font-mono font-bold ${
                    primaryTls.days_remaining <= 14 ? "text-amber-400" : "text-emerald-400"
                  }`}
                >
                  {primaryTls.days_remaining}d ({primaryTls.not_after})
                </dd>
              </div>
              <div className="col-span-2 rounded border p-2.5" style={{ borderColor: "var(--border)" }}>
                <dt style={{ color: "var(--text-muted)" }}>Issuer</dt>
                <dd className="mt-0.5 font-mono text-[11px]">{primaryTls.issuer}</dd>
              </div>
              <div className="col-span-2 rounded border p-2.5" style={{ borderColor: "var(--border)" }}>
                <dt style={{ color: "var(--text-muted)" }}>SANs</dt>
                <dd className="mt-0.5 font-mono text-[11px]">{primaryTls.sans.join(", ")}</dd>
              </div>
            </dl>
          ) : (
            <p className="mt-3 text-xs" style={{ color: "var(--text-muted)" }}>
              TLS certificate inspection runs automatically in local Rust mode (<code>sitedr serve</code> / <code>sitedr audit</code>).
            </p>
          )}
        </section>

        <section className="sd-card min-w-0 p-5">
          <div className="flex items-center gap-2">
            <Smartphone className="h-5 w-5" style={{ color: "var(--accent)" }} />
            <h2 className="text-base font-semibold">Mobile Compatibility &amp; Rendered Evidence</h2>
          </div>
          {renderedPages.length > 0 ? (
            <div className="mt-3 space-y-3 text-xs">
              {renderedPages.map((p) => {
                const r = p.rendered!;
                const overflowPx = Math.max(0, r.scroll_width - r.client_width);
                return (
                  <div
                    key={p.final_url}
                    className="rounded-lg border p-3"
                    style={{ borderColor: "var(--border)", background: "var(--surface-2)" }}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] text-sky-400">{p.final_url}</span>
                      <span className="sd-pill px-2 py-0.5 text-[10px]">{r.viewport_label}</span>
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-2">
                      <div>
                        <span style={{ color: "var(--text-muted)" }}>Overflow: </span>
                        <strong className={overflowPx > 1 ? "text-rose-400" : "text-emerald-400"}>
                          {overflowPx > 1 ? `+${overflowPx}px` : "None"}
                        </strong>
                      </div>
                      <div>
                        <span style={{ color: "var(--text-muted)" }}>Touch targets: </span>
                        <strong>{r.touch_target_issues.length}</strong>
                      </div>
                      <div>
                        <span style={{ color: "var(--text-muted)" }}>axe-core: </span>
                        <strong>{r.axe_violations.length}</strong>
                      </div>
                    </div>
                    {r.overflow_elements.length > 0 && (
                      <div className="mt-2 font-mono text-[11px] text-rose-300">
                        Overflowing selectors:{" "}
                        {r.overflow_elements.map((e) => `${e.selector} (+${e.overflow_px}px)`).join(", ")}
                      </div>
                    )}
                    {r.lighthouse && (
                      <div className="mt-2 flex flex-wrap gap-3 text-[11px]" style={{ color: "var(--text-muted)" }}>
                        <span>LCP: {r.lighthouse.lcp_ms}ms</span>
                        <span>CLS: {r.lighthouse.cls}</span>
                        <span>TBT: {r.lighthouse.tbt_ms}ms</span>
                      </div>
                    )}
                    <ViewportSnapshotsViewer rendered={r} />
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="mt-3 text-xs" style={{ color: "var(--text-muted)" }}>
              Enable the optional browser worker (<code>--browser auto</code>) in local mode to capture mobile overflow selectors, WCAG 2.5.8 touch targets, screenshots, and <code>axe-core</code> violations.
            </p>
          )}
        </section>
      </div>
    </div>
  );
};

const ViewportSnapshotsViewer: React.FC<{ rendered: RenderedEvidence }> = ({ rendered }) => {
  const snaps: ViewportSnapshot[] =
    rendered.snapshots && rendered.snapshots.length > 0
      ? rendered.snapshots
      : [
          ...(rendered.desktop_screenshot_b64
            ? [
                {
                  id: "desktop",
                  label: "Desktop 1440×900",
                  width: 1440,
                  height: 900,
                  scroll_width: 1440,
                  scroll_height: 900,
                  client_width: 1440,
                  client_height: 900,
                  overflow_px: 0,
                  screenshot_b64: rendered.desktop_screenshot_b64,
                  annotated_dom: null,
                  annotated_element_count: 0,
                  total_element_count: 0,
                },
              ]
            : []),
          ...(rendered.mobile_screenshot_b64
            ? [
                {
                  id: "mobile",
                  label: rendered.viewport_label || "Mobile",
                  width: rendered.viewport_width,
                  height: rendered.viewport_height,
                  scroll_width: rendered.scroll_width,
                  scroll_height: rendered.viewport_height,
                  client_width: rendered.client_width,
                  client_height: rendered.viewport_height,
                  overflow_px: Math.max(0, rendered.scroll_width - rendered.client_width),
                  screenshot_b64: rendered.mobile_screenshot_b64,
                  annotated_dom: null,
                  annotated_element_count: 0,
                  total_element_count: 0,
                },
              ]
            : []),
        ];

  const [activeIdx, setActiveIdx] = useState(0);
  const [showDom, setShowDom] = useState(false);
  const [copied, setCopied] = useState(false);

  if (snaps.length === 0) return null;
  const active = snaps[Math.min(activeIdx, snaps.length - 1)];

  return (
    <div className="mt-3 border-t pt-3" style={{ borderColor: "var(--border)" }}>
      <div className="flex flex-wrap items-center gap-1.5">
        {snaps.map((s, idx) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setActiveIdx(idx)}
            className={`sd-pill cursor-pointer px-2 py-0.5 text-[11px] font-medium ${
              idx === activeIdx ? "border-sky-400 bg-sky-500/20 text-sky-300" : ""
            }`}
          >
            {s.label}
            {s.overflow_px > 1 ? ` (+${s.overflow_px}px)` : ""}
          </button>
        ))}
        {active.annotated_dom && (
          <button
            type="button"
            onClick={() => setShowDom((v) => !v)}
            className={`sd-pill ml-auto inline-flex cursor-pointer items-center gap-1 px-2 py-0.5 text-[11px] ${
              showDom ? "border-sky-400 bg-sky-500/20 text-sky-300" : ""
            }`}
          >
            <Code2 className="h-3 w-3" />
            <span>
              {showDom ? "Hide" : "View"} Annotated DOM ({active.annotated_element_count}/
              {active.total_element_count})
            </span>
          </button>
        )}
      </div>

      <div className="mt-2 flex flex-wrap gap-3 text-[11px]" style={{ color: "var(--text-muted)" }}>
        <span>
          Viewport: {active.width}×{active.height}
        </span>
        <span>
          Scroll: {active.scroll_width}×{active.scroll_height}
        </span>
        <span className={active.overflow_px > 1 ? "text-rose-400" : "text-emerald-400"}>
          {active.overflow_px > 1 ? `Overflow: +${active.overflow_px}px` : "No X-overflow"}
        </span>
      </div>

      {active.screenshot_b64 && (
        <img
          src={`data:image/png;base64,${active.screenshot_b64}`}
          alt={`${active.label} snapshot`}
          className="mt-2 max-h-64 w-auto rounded border object-contain"
          style={{ borderColor: "var(--border)" }}
        />
      )}

      {showDom && active.annotated_dom && (
        <div className="mt-2">
          <div className="mb-1 flex items-center justify-between text-[11px]" style={{ color: "var(--text-muted)" }}>
            <span>Layout-annotated DOM (data-sd-rect, data-sd-view, data-sd-parent-pct)</span>
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(active.annotated_dom || "");
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="sd-pill inline-flex cursor-pointer items-center gap-1 px-2 py-0.5 text-[10px]"
            >
              <Copy className="h-3 w-3" /> {copied ? "Copied" : "Copy DOM"}
            </button>
          </div>
          <pre
            className="max-h-64 overflow-auto rounded border p-2 font-mono text-[10.5px]"
            style={{ borderColor: "var(--border)", background: "var(--surface)" }}
          >
            <code>{active.annotated_dom}</code>
          </pre>
        </div>
      )}
    </div>
  );
};
