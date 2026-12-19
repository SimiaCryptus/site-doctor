use crate::ai::analyze_ai_agents;
use crate::cluster::{build_template_clusters, group_findings};
use crate::html::extract_html;
use crate::http::analyze_http_and_tls;
use crate::model::{
    Diagnostic, DiagnosticDomain, DomainSummaryCounts, LlmsTxtReport, PageEvidence,
    PageInspectionResult, RobotsReport, Severity, SiteAuditReport, SiteEvidence, SCHEMA_VERSION,
};
use crate::observers::build_observer_views;
use crate::privacy::analyze_privacy_and_security;
use crate::robots::parse_robots_txt;
use crate::search::analyze_search_visibility;
use crate::sitemap::reconcile_sitemap_and_graph;
use crate::social::build_social_previews;

/// Runs all static + network + rendered analyzers on a single page's collected evidence.
pub fn analyze_page(
    page: &PageEvidence,
    robots: Option<&RobotsReport>,
    llms: Option<&LlmsTxtReport>,
) -> PageInspectionResult {
    let final_url = if page.final_url.is_empty() {
        page.url.clone()
    } else {
        page.final_url.clone()
    };
    let mut normalized = page.clone();
    normalized.final_url = final_url.clone();

    let extracted = extract_html(&final_url, &normalized.html);
    let (social, mut diagnostics) = build_social_previews(&normalized, &extracted);
    diagnostics.extend(analyze_search_visibility(&normalized, &extracted, robots));
    diagnostics.extend(analyze_privacy_and_security(&normalized, &extracted));
    diagnostics.extend(analyze_http_and_tls(&normalized, &extracted));

    let observers = build_observer_views(&normalized, &extracted, &social, robots, llms);
    let ai_agents = robots.map(|r| {
        let (mut ai, _) = analyze_ai_agents(&final_url, r, None, None, &extracted.meta_tags);
        if let Some(l) = llms {
            ai.llms_txt = l.clone();
        }
        ai
    });

    PageInspectionResult {
        schema_version: SCHEMA_VERSION.to_string(),
        url: normalized.url,
        final_url,
        status: normalized.status,
        extracted,
        social,
        diagnostics,
        observers,
        tls: normalized.tls,
        redirect_chain: normalized.redirect_chain,
        rendered: normalized.rendered,
        robots: robots.cloned(),
        ai_agents,
    }
}

/// Runs the complete site-wide observation, reconciliation, template clustering,
/// and 4-scope root-cause grouping pipeline.
pub fn analyze_site(
    site: &SiteEvidence,
    run_id: String,
    generated_at: String,
) -> SiteAuditReport {
    let robots = parse_robots_txt(site.robots_txt.as_deref().unwrap_or(""), site.robots_status);

    // Collect meta tags from the seed/first page for AI signal inspection
    let first_meta_tags = site
        .pages
        .first()
        .map(|p| extract_html(&p.final_url, &p.html).meta_tags)
        .unwrap_or_default();

    let (ai_agents, mut site_diagnostics) = analyze_ai_agents(
        &site.seed_url,
        &robots,
        site.llms_txt.as_deref(),
        site.llms_full_txt.as_deref(),
        &first_meta_tags,
    );

    let mut pages = Vec::with_capacity(site.pages.len());
    let mut all_diagnostics: Vec<Diagnostic> = Vec::new();
    all_diagnostics.append(&mut site_diagnostics);

    for page_ev in &site.pages {
        let inspected = analyze_page(page_ev, Some(&robots), Some(&ai_agents.llms_txt));
        all_diagnostics.extend(inspected.diagnostics.clone());
        pages.push(inspected);
    }

    let (sitemap_diff, discovery_diags) = reconcile_sitemap_and_graph(
        &site.sitemap_urls,
        &pages,
        &robots,
        &site.link_statuses,
    );
    all_diagnostics.extend(discovery_diags);

    let template_clusters = build_template_clusters(&pages, 2);
    let finding_groups = group_findings(&all_diagnostics, &template_clusters, pages.len());
    let summary = compute_summary(&finding_groups, &pages);

    SiteAuditReport {
        schema_version: SCHEMA_VERSION.to_string(),
        run_id,
        seed_url: site.seed_url.clone(),
        generated_at,
        summary,
        robots,
        ai_agents,
        sitemap_diff,
        template_clusters,
        finding_groups,
        pages,
    }
}

fn compute_summary(
    groups: &[crate::model::FindingGroup],
    pages: &[PageInspectionResult],
) -> DomainSummaryCounts {
    let mut s = DomainSummaryCounts {
        pages_analyzed: pages.len(),
        rendered_pages: pages.iter().filter(|p| p.rendered.is_some()).count(),
        ..Default::default()
    };
    for g in groups {
        match g.severity {
            Severity::Error => s.total_errors += 1,
            Severity::Warning => s.total_warnings += 1,
            _ => {}
        }
        if matches!(g.severity, Severity::Error | Severity::Warning) {
            match g.domain {
                DiagnosticDomain::Discovery => s.discovery_issues += 1,
                DiagnosticDomain::Compatibility => s.compatibility_issues += 1,
                DiagnosticDomain::Social => s.social_issues += 1,
                DiagnosticDomain::Search => s.search_issues += 1,
                DiagnosticDomain::RobotsAi => s.robots_ai_issues += 1,
                DiagnosticDomain::PrivacySecurity => s.privacy_security_issues += 1,
                DiagnosticDomain::HttpTls => s.http_tls_issues += 1,
            }
        }
    }
    s
}
