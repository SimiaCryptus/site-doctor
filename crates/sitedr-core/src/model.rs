use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// Schema version for exported `.sitedr.json` snapshots.
pub const SCHEMA_VERSION: &str = "1.0.0";

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DiagnosticDomain {
    Discovery,
    Compatibility,
    Social,
    Search,
    RobotsAi,
    PrivacySecurity,
    HttpTls,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Severity {
    Error,
    Warning,
    Info,
    Pass,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FindingScope {
    SiteWideConfig,
    SharedTemplate,
    DiscoveryNavigation,
    PageSpecific,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum StandardMaturity {
    Established,
    Emerging,
    Heuristic,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ObservationLevel {
    Static,
    Rendered,
    Network,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RedirectHop {
    pub url: String,
    pub status: u16,
    pub location: Option<String>,
    pub duration_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TlsCertInfo {
    pub protocol: String,
    pub subject: String,
    pub issuer: String,
    pub sans: Vec<String>,
    pub not_before: String,
    pub not_after: String,
    pub days_remaining: i64,
    pub chain_length: usize,
    pub hostname_matches: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImageProbe {
    pub url: String,
    pub status: u16,
    pub content_type: Option<String>,
    pub byte_size: Option<u64>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct OverflowElement {
    pub selector: String,
    pub overflow_px: f64,
    pub rect_right: f64,
    pub viewport_width: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct TouchTargetIssue {
    pub selector: String,
    pub text: String,
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct AxeViolation {
    pub id: String,
    pub impact: String,
    pub description: String,
    pub help_url: String,
    pub nodes: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct LighthouseSummary {
    pub performance: Option<f64>,
    pub accessibility: Option<f64>,
    pub best_practices: Option<f64>,
    pub seo: Option<f64>,
    pub lcp_ms: Option<f64>,
    pub cls: Option<f64>,
    pub tbt_ms: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct RuntimeCookie {
    pub name: String,
    pub domain: String,
    pub secure: bool,
    pub http_only: bool,
    pub same_site: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct ViewportSnapshot {
    pub id: String,
    pub label: String,
    pub width: u32,
    pub height: u32,
    pub scroll_width: u32,
    pub scroll_height: u32,
    pub client_width: u32,
    pub client_height: u32,
    pub overflow_px: u32,
    #[serde(default)]
    pub screenshot_b64: Option<String>,
    #[serde(default)]
    pub annotated_dom: Option<String>,
    #[serde(default)]
    pub annotated_element_count: usize,
    #[serde(default)]
    pub total_element_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct RenderedEvidence {
    pub viewport_label: String,
    pub viewport_width: u32,
    pub viewport_height: u32,
    pub scroll_width: u32,
    pub client_width: u32,
    pub overflow_elements: Vec<OverflowElement>,
    pub touch_target_issues: Vec<TouchTargetIssue>,
    pub small_font_count: usize,
    pub console_errors: Vec<String>,
    pub page_errors: Vec<String>,
    pub failed_requests: Vec<String>,
    pub third_party_hosts: Vec<String>,
    pub runtime_cookies: Vec<RuntimeCookie>,
    pub rendered_title: Option<String>,
    pub rendered_canonical: Option<String>,
    pub rendered_link_count: Option<usize>,
    pub axe_violations: Vec<AxeViolation>,
    pub lighthouse: Option<LighthouseSummary>,
    pub mobile_screenshot_b64: Option<String>,
    pub desktop_screenshot_b64: Option<String>,
    #[serde(default)]
    pub snapshots: Vec<ViewportSnapshot>,
}

/// Raw immutable evidence collected for a single URL (Level 1 + optional Level 2/3).
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct PageEvidence {
    pub url: String,
    pub final_url: String,
    pub status: u16,
    #[serde(default)]
    pub headers: BTreeMap<String, Vec<String>>,
    #[serde(default)]
    pub redirect_chain: Vec<RedirectHop>,
    #[serde(default)]
    pub html: String,
    #[serde(default)]
    pub fetch_duration_ms: u64,
    #[serde(default)]
    pub depth: usize,
    #[serde(default)]
    pub image_probes: BTreeMap<String, ImageProbe>,
    pub tls: Option<TlsCertInfo>,
    pub rendered: Option<RenderedEvidence>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct LinkRecord {
    pub href: String,
    pub resolved_url: Option<String>,
    pub text: String,
    pub rel: Vec<String>,
    pub is_internal: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct ResourceRef {
    pub tag: String,
    pub url: String,
    pub host: Option<String>,
    pub etld_plus_one: Option<String>,
    pub is_third_party: bool,
    pub is_mixed_content: bool,
    pub vendor: Option<String>,
    pub category: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct StructuredDataBlock {
    pub format: String,
    pub raw: String,
    pub valid_json: bool,
    pub schema_types: Vec<String>,
    pub errors: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct ExtractedHtml {
    pub title: Option<String>,
    pub description: Option<String>,
    pub lang: Option<String>,
    pub charset: Option<String>,
    pub viewport: Option<String>,
    pub canonicals: Vec<String>,
    pub meta_robots: Vec<String>,
    pub meta_tags: Vec<(String, String)>,
    pub og_tags: BTreeMap<String, Vec<String>>,
    pub twitter_tags: BTreeMap<String, Vec<String>>,
    pub theme_color: Option<String>,
    pub icons: Vec<(String, String)>,
    pub manifest_url: Option<String>,
    pub hreflangs: Vec<(String, String)>,
    pub markdown_alternates: Vec<String>,
    pub h1s: Vec<String>,
    pub heading_counts: BTreeMap<String, usize>,
    pub links: Vec<LinkRecord>,
    pub resources: Vec<ResourceRef>,
    pub structured_data: Vec<StructuredDataBlock>,
    pub image_count: usize,
    pub images_missing_alt: usize,
    pub duplicate_ids: Vec<String>,
    pub landmarks: Vec<String>,
    pub html_bytes: usize,
    pub text_bytes: usize,
    pub text_to_html_ratio: f64,
    pub clean_text_preview: String,
    pub html_comment_leaks: Vec<String>,
    pub source_map_refs: Vec<String>,
    pub template_id: String,
    pub template_label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SocialCardPreview {
    pub platform: String,
    pub card_type: String,
    pub title: String,
    pub description: String,
    pub image_url: Option<String>,
    pub display_url: String,
    pub accent_color: Option<String>,
    pub title_source: String,
    pub description_source: String,
    pub image_source: Option<String>,
    pub title_truncated: bool,
    pub description_truncated: bool,
    pub image_probe: Option<ImageProbe>,
    pub warnings: Vec<String>,
    pub simulated_disclaimer: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct SocialPreviewSet {
    pub cards: Vec<SocialCardPreview>,
    pub missing_tags: Vec<String>,
    pub suggested_html_snippet: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Diagnostic {
    pub rule_id: String,
    pub domain: DiagnosticDomain,
    pub severity: Severity,
    pub scope: FindingScope,
    pub level: ObservationLevel,
    pub maturity: StandardMaturity,
    pub url: String,
    pub template_id: Option<String>,
    pub title: String,
    pub message: String,
    pub remediation: Option<String>,
    pub evidence: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FindingGroup {
    pub group_id: String,
    pub rule_id: String,
    pub domain: DiagnosticDomain,
    pub severity: Severity,
    pub scope: FindingScope,
    pub maturity: StandardMaturity,
    pub title: String,
    pub summary: String,
    pub remediation: Option<String>,
    pub affected_count: usize,
    pub total_in_scope: usize,
    pub template_label: Option<String>,
    pub representative_url: String,
    pub affected_urls: Vec<String>,
    pub sample_evidence: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TemplateCluster {
    pub template_id: String,
    pub label: String,
    pub page_count: usize,
    pub representative_urls: Vec<String>,
    pub sample_urls: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RobotsRule {
    pub line: usize,
    pub directive: String,
    pub value: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RobotsGroup {
    pub agents: Vec<String>,
    pub start_line: usize,
    pub rules: Vec<RobotsRule>,
    pub crawl_delay: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RobotsEvaluation {
    pub user_agent: String,
    pub url_path: String,
    pub allowed: bool,
    pub matched_group: Option<String>,
    pub matched_rule: Option<String>,
    pub matched_line: Option<usize>,
    pub crawl_delay: Option<f64>,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct RobotsReport {
    pub present: bool,
    pub status: Option<u16>,
    pub raw: String,
    pub groups: Vec<RobotsGroup>,
    pub sitemaps: Vec<String>,
    pub byte_size: usize,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CrawlerCategory {
    AiTraining,
    AiSearch,
    AiUserFetcher,
    SearchEngine,
    SocialPlatform,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CrawlerPolicyEntry {
    pub agent: String,
    pub operator: String,
    pub category: CrawlerCategory,
    pub description: String,
    pub allowed_root: bool,
    pub matched_group: Option<String>,
    pub matched_rule: Option<String>,
    pub matched_line: Option<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct LlmsTxtLink {
    pub section: String,
    pub title: String,
    pub url: String,
    pub description: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct LlmsTxtReport {
    pub present: bool,
    pub url: Option<String>,
    pub title: Option<String>,
    pub summary: Option<String>,
    pub sections: Vec<String>,
    pub links: Vec<LlmsTxtLink>,
    pub estimated_tokens: usize,
    pub llms_full_present: bool,
    pub llms_full_tokens: Option<usize>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct AiAgentsReport {
    pub crawler_matrix: Vec<CrawlerPolicyEntry>,
    pub llms_txt: LlmsTxtReport,
    pub ai_meta_signals: Vec<String>,
    pub sensitive_robots_paths: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct SitemapUrlEntry {
    pub loc: String,
    pub lastmod: Option<String>,
    pub changefreq: Option<String>,
    pub priority: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct SitemapParseResult {
    pub is_index: bool,
    pub child_sitemaps: Vec<String>,
    pub urls: Vec<SitemapUrlEntry>,
    pub duplicate_urls: Vec<String>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct SitemapDiff {
    pub sitemap_url_count: usize,
    pub crawled_url_count: usize,
    pub in_both_count: usize,
    pub orphans_in_sitemap_only: Vec<String>,
    pub linked_missing_from_sitemap: Vec<String>,
    pub dirty_sitemap_urls: Vec<(String, String)>,
    pub broken_internal_links: Vec<(String, String, u16)>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ObserverPersona {
    SearchEngine,
    SocialPlatform,
    AiCrawler,
    PrivacyInspector,
    OrdinaryVisitor,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ObserverView {
    pub persona: ObserverPersona,
    pub label: String,
    pub agent_name: String,
    pub verdict: String,
    pub highlights: Vec<(String, String)>,
    pub notes: Vec<String>,
    pub content_preview: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct DomainSummaryCounts {
    pub discovery_issues: usize,
    pub compatibility_issues: usize,
    pub social_issues: usize,
    pub search_issues: usize,
    pub robots_ai_issues: usize,
    pub privacy_security_issues: usize,
    pub http_tls_issues: usize,
    pub total_errors: usize,
    pub total_warnings: usize,
    pub pages_analyzed: usize,
    pub rendered_pages: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PageInspectionResult {
    pub schema_version: String,
    pub url: String,
    pub final_url: String,
    pub status: u16,
    pub extracted: ExtractedHtml,
    pub social: SocialPreviewSet,
    pub diagnostics: Vec<Diagnostic>,
    pub observers: Vec<ObserverView>,
    pub tls: Option<TlsCertInfo>,
    pub redirect_chain: Vec<RedirectHop>,
    pub rendered: Option<RenderedEvidence>,
    #[serde(default)]
    pub robots: Option<RobotsReport>,
    #[serde(default)]
    pub ai_agents: Option<AiAgentsReport>,
}

/// Complete site-level input bundle for `analyze_site`.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct SiteEvidence {
    pub seed_url: String,
    pub robots_txt: Option<String>,
    pub robots_status: Option<u16>,
    pub llms_txt: Option<String>,
    pub llms_full_txt: Option<String>,
    #[serde(default)]
    pub sitemap_urls: Vec<SitemapUrlEntry>,
    #[serde(default)]
    pub sitemap_warnings: Vec<String>,
    #[serde(default)]
    pub pages: Vec<PageEvidence>,
    #[serde(default)]
    pub link_statuses: BTreeMap<String, u16>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SiteAuditReport {
    pub schema_version: String,
    pub run_id: String,
    pub seed_url: String,
    pub generated_at: String,
    pub summary: DomainSummaryCounts,
    pub robots: RobotsReport,
    pub ai_agents: AiAgentsReport,
    pub sitemap_diff: SitemapDiff,
    pub template_clusters: Vec<TemplateCluster>,
    pub finding_groups: Vec<FindingGroup>,
    pub pages: Vec<PageInspectionResult>,
}
