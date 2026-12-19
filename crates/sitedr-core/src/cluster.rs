use crate::model::{
    Diagnostic, FindingGroup, FindingScope, PageInspectionResult, TemplateCluster,
};
use std::collections::{BTreeMap, HashSet};

/// Groups crawled pages into structural template clusters and chooses representative URLs
/// for selective Level 2 browser rendering (no redundant full-site Lighthouse runs).
pub fn build_template_clusters(
    pages: &[PageInspectionResult],
    representatives_per_cluster: usize,
) -> Vec<TemplateCluster> {
    let mut by_tpl: BTreeMap<String, (String, Vec<&PageInspectionResult>)> = BTreeMap::new();
    for p in pages {
        let entry = by_tpl
            .entry(p.extracted.template_id.clone())
            .or_insert_with(|| (p.extracted.template_label.clone(), Vec::new()));
        entry.1.push(p);
    }

    let k = representatives_per_cluster.max(1);
    let mut clusters = Vec::with_capacity(by_tpl.len());
    for (tid, (label, mut members)) in by_tpl {
        // Sort by HTML byte length to pick both simplest and richest representative
        members.sort_by_key(|p| p.extracted.html_bytes);
        let mut reps = Vec::new();
        if let Some(first) = members.first() {
            reps.push(first.final_url.clone());
        }
        if k > 1 && members.len() > 1 {
            if let Some(last) = members.last() {
                if !reps.contains(&last.final_url) {
                    reps.push(last.final_url.clone());
                }
            }
        }
        let sample_urls: Vec<String> = members
            .iter()
            .take(8)
            .map(|p| p.final_url.clone())
            .collect();
        clusters.push(TemplateCluster {
            template_id: tid,
            label,
            page_count: members.len(),
            representative_urls: reps,
            sample_urls,
        });
    }

    clusters.sort_by(|a, b| b.page_count.cmp(&a.page_count));
    clusters
}

/// Aggregates raw page-level and site-level diagnostics into 4-scope root-cause FindingGroups:
/// 1. Site-Wide Configuration
/// 2. Shared Template (>= 60% of pages in a template cluster with >= 2 pages)
/// 3. Discovery & Navigation
/// 4. Page-Specific
pub fn group_findings(
    diagnostics: &[Diagnostic],
    clusters: &[TemplateCluster],
    total_pages: usize,
) -> Vec<FindingGroup> {
    let cluster_sizes: BTreeMap<&str, (usize, &str)> = clusters
        .iter()
        .map(|c| (c.template_id.as_str(), (c.page_count, c.label.as_str())))
        .collect();

    // First group by (rule_id, scope_hint)
    let mut by_rule: BTreeMap<String, Vec<&Diagnostic>> = BTreeMap::new();
    for d in diagnostics {
        by_rule.entry(d.rule_id.clone()).or_default().push(d);
    }

    let mut groups = Vec::new();
    let total_pages_safe = total_pages.max(1);

    for (rule_id, items) in by_rule {
        let first = items[0];
        let mut unique_urls = Vec::new();
        let mut seen = HashSet::new();
        for d in &items {
            if seen.insert(d.url.clone()) {
                unique_urls.push(d.url.clone());
            }
        }

        // Site-wide if already marked SiteWideConfig OR affects >= 90% of a multi-page site
        if first.scope == FindingScope::SiteWideConfig
            || (total_pages >= 3 && unique_urls.len() * 10 >= total_pages * 9)
        {
            let summary = if total_pages > 1 && unique_urls.len() > 1 {
                format!(
                    "{} ({} of {} pages affected — site-wide configuration).",
                    first.title,
                    unique_urls.len(),
                    total_pages
                )
            } else {
                first.message.clone()
            };
            groups.push(FindingGroup {
                group_id: format!("grp-site-{rule_id}"),
                rule_id: rule_id.clone(),
                domain: first.domain,
                severity: first.severity,
                scope: FindingScope::SiteWideConfig,
                maturity: first.maturity,
                title: first.title.clone(),
                summary,
                remediation: first.remediation.clone(),
                affected_count: unique_urls.len(),
                total_in_scope: total_pages_safe,
                template_label: None,
                representative_url: unique_urls[0].clone(),
                affected_urls: unique_urls,
                sample_evidence: first.evidence.clone(),
            });
            continue;
        }

        if first.scope == FindingScope::DiscoveryNavigation {
            groups.push(FindingGroup {
                group_id: format!("grp-disc-{rule_id}"),
                rule_id: rule_id.clone(),
                domain: first.domain,
                severity: first.severity,
                scope: FindingScope::DiscoveryNavigation,
                maturity: first.maturity,
                title: first.title.clone(),
                summary: first.message.clone(),
                remediation: first.remediation.clone(),
                affected_count: unique_urls.len(),
                total_in_scope: total_pages_safe,
                template_label: None,
                representative_url: unique_urls[0].clone(),
                affected_urls: unique_urls,
                sample_evidence: first.evidence.clone(),
            });
            continue;
        }

        // Partition by template_id to detect Shared Template issues (>= 60% of cluster, >= 2 pages)
        let mut by_tpl: BTreeMap<Option<String>, Vec<&Diagnostic>> = BTreeMap::new();
        for d in &items {
            by_tpl.entry(d.template_id.clone()).or_default().push(d);
        }

        let mut leftover_page_specific: Vec<&Diagnostic> = Vec::new();
        for (tid_opt, tpl_items) in by_tpl {
            if let Some(tid) = tid_opt {
                if let Some(&(cluster_size, cluster_label)) = cluster_sizes.get(tid.as_str()) {
                    let mut tpl_urls = Vec::new();
                    let mut tseen = HashSet::new();
                    for d in &tpl_items {
                        if tseen.insert(d.url.clone()) {
                            tpl_urls.push(d.url.clone());
                        }
                    }
                    if cluster_size >= 2 && tpl_urls.len() * 10 >= cluster_size * 6 {
                        let rep = tpl_items[0];
                        groups.push(FindingGroup {
                            group_id: format!("grp-tpl-{rule_id}-{tid}"),
                            rule_id: rule_id.clone(),
                            domain: rep.domain,
                            severity: rep.severity,
                            scope: FindingScope::SharedTemplate,
                            maturity: rep.maturity,
                            title: rep.title.clone(),
                            summary: format!(
                                "{} on {} of {} pages in {} — likely shared template issue.",
                                rep.title,
                                tpl_urls.len(),
                                cluster_size,
                                cluster_label
                            ),
                            remediation: rep.remediation.clone(),
                            affected_count: tpl_urls.len(),
                            total_in_scope: cluster_size,
                            template_label: Some(cluster_label.to_string()),
                            representative_url: tpl_urls[0].clone(),
                            affected_urls: tpl_urls,
                            sample_evidence: rep.evidence.clone(),
                        });
                        continue;
                    }
                }
            }
            leftover_page_specific.extend(tpl_items);
        }

        if !leftover_page_specific.is_empty() {
            let rep = leftover_page_specific[0];
            let mut p_urls = Vec::new();
            let mut pseen = HashSet::new();
            for d in &leftover_page_specific {
                if pseen.insert(d.url.clone()) {
                    p_urls.push(d.url.clone());
                }
            }
            let summary = if p_urls.len() > 1 {
                format!("{} ({} page(s) affected).", rep.title, p_urls.len())
            } else {
                rep.message.clone()
            };
            groups.push(FindingGroup {
                group_id: format!("grp-page-{rule_id}"),
                rule_id: rule_id.clone(),
                domain: rep.domain,
                severity: rep.severity,
                scope: FindingScope::PageSpecific,
                maturity: rep.maturity,
                title: rep.title.clone(),
                summary,
                remediation: rep.remediation.clone(),
                affected_count: p_urls.len(),
                total_in_scope: total_pages_safe,
                template_label: None,
                representative_url: p_urls[0].clone(),
                affected_urls: p_urls,
                sample_evidence: rep.evidence.clone(),
            });
        }
    }

    // Sort by severity (Error -> Warning -> Info), then affected count descending
    groups.sort_by(|a, b| {
        a.severity
            .cmp(&b.severity)
            .then_with(|| b.affected_count.cmp(&a.affected_count))
            .then_with(|| a.rule_id.cmp(&b.rule_id))
    });

    groups
}
