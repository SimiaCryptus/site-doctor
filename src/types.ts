export type DiagnosticDomain =
  | "discovery"
  | "compatibility"
  | "social"
  | "search"
  | "robots_ai"
  | "privacy_security"
  | "http_tls";

export type Severity = "error" | "warning" | "info" | "pass";

export type FindingScope =
  | "site_wide_config"
  | "shared_template"
  | "discovery_navigation"
  | "page_specific";

export type ObserverPersona =
  | "search_engine"
  | "social_platform"
  | "ai_crawler"
  | "privacy_inspector"
  | "ordinary_visitor";

export interface RedirectHop {
  url: string;
  status: number;
  location: string | null;
  duration_ms: number;
}

export interface TlsCertInfo {
  protocol: string;
  subject: string;
  issuer: string;
  sans: string[];
  not_before: string;
  not_after: string;
  days_remaining: number;
  chain_length: number;
  hostname_matches: boolean;
}

export interface ImageProbe {
  url: string;
  status: number;
  content_type: string | null;
  byte_size: number | null;
  width: number | null;
  height: number | null;
  error: string | null;
}

export interface OverflowElement {
  selector: string;
  overflow_px: number;
  rect_right: number;
  viewport_width: number;
}

export interface TouchTargetIssue {
  selector: string;
  text: string;
  width: number;
  height: number;
}

export interface AxeViolation {
  id: string;
  impact: string;
  description: string;
  help_url: string;
  nodes: string[];
}

export interface LighthouseSummary {
  performance: number | null;
  accessibility: number | null;
  best_practices: number | null;
  seo: number | null;
  lcp_ms: number | null;
  cls: number | null;
  tbt_ms: number | null;
}

export interface ViewportSnapshot {
  id: string;
  label: string;
  width: number;
  height: number;
  scroll_width: number;
  scroll_height: number;
  client_width: number;
  client_height: number;
  overflow_px: number;
  screenshot_b64?: string | null;
  annotated_dom?: string | null;
  annotated_element_count: number;
  total_element_count: number;
}

export interface RenderedEvidence {
  viewport_label: string;
  viewport_width: number;
  viewport_height: number;
  scroll_width: number;
  client_width: number;
  overflow_elements: OverflowElement[];
  touch_target_issues: TouchTargetIssue[];
  small_font_count: number;
  console_errors: string[];
  page_errors: string[];
  failed_requests: string[];
  third_party_hosts: string[];
  runtime_cookies: Array<{
    name: string;
    domain: string;
    secure: boolean;
    http_only: boolean;
    same_site: string | null;
  }>;
  rendered_title: string | null;
  rendered_canonical: string | null;
  rendered_link_count: number | null;
  axe_violations: AxeViolation[];
  lighthouse: LighthouseSummary | null;
  mobile_screenshot_b64: string | null;
  desktop_screenshot_b64: string | null;
  snapshots?: ViewportSnapshot[];
}

export interface PageEvidence {
  url: string;
  final_url: string;
  status: number;
  headers: Record<string, string[]>;
  redirect_chain: RedirectHop[];
  html: string;
  fetch_duration_ms: number;
  depth: number;
  image_probes: Record<string, ImageProbe>;
  tls: TlsCertInfo | null;
  rendered: RenderedEvidence | null;
}

export interface SocialCardPreview {
  platform: string;
  card_type: string;
  title: string;
  description: string;
  image_url: string | null;
  display_url: string;
  accent_color: string | null;
  title_source: string;
  description_source: string;
  image_source: string | null;
  title_truncated: boolean;
  description_truncated: boolean;
  image_probe: ImageProbe | null;
  warnings: string[];
  simulated_disclaimer: string;
}

export interface SocialPreviewSet {
  cards: SocialCardPreview[];
  missing_tags: string[];
  suggested_html_snippet: string;
}

export interface Diagnostic {
  rule_id: string;
  domain: DiagnosticDomain;
  severity: Severity;
  scope: FindingScope;
  level: "static" | "rendered" | "network";
  maturity: "established" | "emerging" | "heuristic";
  url: string;
  template_id: string | null;
  title: string;
  message: string;
  remediation: string | null;
  evidence: unknown;
}

export interface FindingGroup {
  group_id: string;
  rule_id: string;
  domain: DiagnosticDomain;
  severity: Severity;
  scope: FindingScope;
  maturity: "established" | "emerging" | "heuristic";
  title: string;
  summary: string;
  remediation: string | null;
  affected_count: number;
  total_in_scope: number;
  template_label: string | null;
  representative_url: string;
  affected_urls: string[];
  sample_evidence: unknown;
}

export interface TemplateCluster {
  template_id: string;
  label: string;
  page_count: number;
  representative_urls: string[];
  sample_urls: string[];
}

export interface ObserverView {
  persona: ObserverPersona;
  label: string;
  agent_name: string;
  verdict: string;
  highlights: Array<[string, string]>;
  notes: string[];
  content_preview: string | null;
}

export interface RobotsEvaluation {
  user_agent: string;
  url_path: string;
  allowed: boolean;
  matched_group: string | null;
  matched_rule: string | null;
  matched_line: number | null;
  crawl_delay: number | null;
  reason: string;
}

export interface RobotsReport {
  present: boolean;
  status: number | null;
  raw: string;
  groups: Array<{
    agents: string[];
    start_line: number;
    rules: Array<{ line: number; directive: string; value: string }>;
    crawl_delay: number | null;
  }>;
  sitemaps: string[];
  byte_size: number;
  warnings: string[];
}

export interface CrawlerPolicyEntry {
  agent: string;
  operator: string;
  category:
    | "ai_training"
    | "ai_search"
    | "ai_user_fetcher"
    | "search_engine"
    | "social_platform";
  description: string;
  allowed_root: boolean;
  matched_group: string | null;
  matched_rule: string | null;
  matched_line: number | null;
}

export interface LlmsTxtReport {
  present: boolean;
  url: string | null;
  title: string | null;
  summary: string | null;
  sections: string[];
  links: Array<{
    section: string;
    title: string;
    url: string;
    description: string | null;
  }>;
  estimated_tokens: number;
  llms_full_present: boolean;
  llms_full_tokens: number | null;
  warnings: string[];
}

export interface AiAgentsReport {
  crawler_matrix: CrawlerPolicyEntry[];
  llms_txt: LlmsTxtReport;
  ai_meta_signals: string[];
  sensitive_robots_paths: string[];
}

export interface SitemapDiff {
  sitemap_url_count: number;
  crawled_url_count: number;
  in_both_count: number;
  orphans_in_sitemap_only: string[];
  linked_missing_from_sitemap: string[];
  dirty_sitemap_urls: Array<[string, string]>;
  broken_internal_links: Array<[string, string, number]>;
}

export interface DomainSummaryCounts {
  discovery_issues: number;
  compatibility_issues: number;
  social_issues: number;
  search_issues: number;
  robots_ai_issues: number;
  privacy_security_issues: number;
  http_tls_issues: number;
  total_errors: number;
  total_warnings: number;
  pages_analyzed: number;
  rendered_pages: number;
}

export interface PageInspectionResult {
  schema_version: string;
  url: string;
  final_url: string;
  status: number;
  extracted: {
    title: string | null;
    description: string | null;
    lang: string | null;
    viewport: string | null;
    canonicals: string[];
    meta_robots: string[];
    og_tags: Record<string, string[]>;
    twitter_tags: Record<string, string[]>;
    theme_color: string | null;
    icons: Array<[string, string]>;
    manifest_url: string | null;
    h1s: string[];
    resources: Array<{
      tag: string;
      url: string;
      host: string | null;
      etld_plus_one: string | null;
      is_third_party: boolean;
      is_mixed_content: boolean;
      vendor: string | null;
      category: string | null;
    }>;
    structured_data: Array<{
      format: string;
      raw: string;
      valid_json: boolean;
      schema_types: string[];
      errors: string[];
    }>;
    image_count: number;
    images_missing_alt: number;
    duplicate_ids: string[];
    landmarks: string[];
    html_bytes: number;
    text_bytes: number;
    text_to_html_ratio: number;
    clean_text_preview: string;
    template_id: string;
    template_label: string;
  };
  social: SocialPreviewSet;
  diagnostics: Diagnostic[];
  observers: ObserverView[];
  tls: TlsCertInfo | null;
  redirect_chain: RedirectHop[];
  rendered: RenderedEvidence | null;
  robots?: RobotsReport | null;
  ai_agents?: AiAgentsReport | null;
}

export interface SiteEvidence {
  seed_url: string;
  robots_txt: string | null;
  robots_status: number | null;
  llms_txt: string | null;
  llms_full_txt: string | null;
  sitemap_urls: Array<{
    loc: string;
    lastmod?: string | null;
    changefreq?: string | null;
    priority?: string | null;
  }>;
  sitemap_warnings: string[];
  pages: PageEvidence[];
  link_statuses: Record<string, number>;
}

export interface SiteAuditReport {
  schema_version: string;
  run_id: string;
  seed_url: string;
  generated_at: string;
  summary: DomainSummaryCounts;
  robots: RobotsReport;
  ai_agents: AiAgentsReport;
  sitemap_diff: SitemapDiff;
  template_clusters: TemplateCluster[];
  finding_groups: FindingGroup[];
  pages: PageInspectionResult[];
}
