use crate::model::{
    Diagnostic, DiagnosticDomain, FindingScope, ObservationLevel, PageInspectionResult,
    RobotsReport, Severity, SitemapDiff, SitemapParseResult, SitemapUrlEntry, StandardMaturity,
};
use crate::robots::evaluate_robots;
use quick_xml::events::Event;
use quick_xml::Reader;
use std::collections::{BTreeMap, HashSet};

/// Parses a `<urlset>` or `<sitemapindex>` XML document (or plain-text newline URL list).
pub fn parse_sitemap(raw: &str) -> SitemapParseResult {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return SitemapParseResult::default();
    }

    // Fallback for plain-text sitemaps
    if !trimmed.starts_with('<') {
        let mut res = SitemapParseResult::default();
        let mut seen = HashSet::new();
        for line in trimmed.lines() {
            let l = line.trim();
            if l.starts_with("http://") || l.starts_with("https://") {
                if !seen.insert(l.to_string()) {
                    res.duplicate_urls.push(l.to_string());
                } else {
                    res.urls.push(SitemapUrlEntry {
                        loc: l.to_string(),
                        ..Default::default()
                    });
                }
            }
        }
        return res;
    }

    let mut reader = Reader::from_str(trimmed);
    reader.config_mut().trim_text(true);
    let mut buf = Vec::new();
    let mut res = SitemapParseResult::default();
    let mut seen = HashSet::new();

    let mut in_sitemap = false;
    let mut in_url = false;
    let mut current_tag = String::new();
    let mut current_entry = SitemapUrlEntry::default();

    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(e)) => {
                let local = local_name(e.name().as_ref());
                match local.as_str() {
                    "sitemapindex" => res.is_index = true,
                    "sitemap" => in_sitemap = true,
                    "url" => {
                        in_url = true;
                        current_entry = SitemapUrlEntry::default();
                    }
                    _ => current_tag = local,
                }
            }
            Ok(Event::Text(e)) => {
                if let Ok(txt) = e.unescape() {
                    let text = txt.trim().to_string();
                    if text.is_empty() {
                        continue;
                    }
                    if in_sitemap && current_tag == "loc" {
                        res.child_sitemaps.push(text);
                    } else if in_url {
                        match current_tag.as_str() {
                            "loc" => current_entry.loc = text,
                            "lastmod" => current_entry.lastmod = Some(text),
                            "changefreq" => current_entry.changefreq = Some(text),
                            "priority" => current_entry.priority = Some(text),
                            _ => {}
                        }
                    }
                }
            }
            Ok(Event::End(e)) => {
                let local = local_name(e.name().as_ref());
                match local.as_str() {
                    "sitemap" => in_sitemap = false,
                    "url" => {
                        in_url = false;
                        if !current_entry.loc.is_empty() {
                            if !seen.insert(current_entry.loc.clone()) {
                                res.duplicate_urls.push(current_entry.loc.clone());
                            } else {
                                res.urls.push(std::mem::take(&mut current_entry));
                            }
                        }
                    }
                    _ => current_tag.clear(),
                }
            }
            Ok(Event::Eof) => break,
            Err(e) => {
                res.warnings
                    .push(format!("XML parse error in sitemap: {e}"));
                break;
            }
            _ => {}
        }
        buf.clear();
    }

    if res.urls.len() > 50_000 {
        res.warnings.push(format!(
            "Sitemap contains {} URLs, exceeding the 50,000 URL protocol limit.",
            res.urls.len()
        ));
    }
    if !res.duplicate_urls.is_empty() {
        res.warnings.push(format!(
            "Sitemap contains {} duplicate <loc> entries.",
            res.duplicate_urls.len()
        ));
    }

    res
}

fn local_name(raw: &[u8]) -> String {
    let s = String::from_utf8_lossy(raw);
    s.rsplit(':').next().unwrap_or(&s).to_ascii_lowercase()
}

pub fn canonical_key(url: &str) -> String {
    let trimmed = url.trim();
    if trimmed.len() > 8 && trimmed.ends_with('/') {
        trimmed.trim_end_matches('/').to_string()
    } else {
        trimmed.to_string()
    }
}

/// Reconciles the declared sitemap inventory against the actual crawled internal link graph.
pub fn reconcile_sitemap_and_graph(
    sitemap_urls: &[SitemapUrlEntry],
    pages: &[PageInspectionResult],
    robots: &RobotsReport,
    link_statuses: &BTreeMap<String, u16>,
) -> (SitemapDiff, Vec<Diagnostic>) {
    let mut diff = SitemapDiff {
        sitemap_url_count: sitemap_urls.len(),
        crawled_url_count: pages.len(),
        ..Default::default()
    };
    let mut diags = Vec::new();

    let sitemap_set: HashSet<String> = sitemap_urls.iter().map(|u| canonical_key(&u.loc)).collect();

    // Build set of URLs linked by at least one internal page
    let mut inbound_linked: HashSet<String> = HashSet::new();
    let mut page_by_key: BTreeMap<String, &PageInspectionResult> = BTreeMap::new();

    for p in pages {
        page_by_key.insert(canonical_key(&p.url), p);
        page_by_key.insert(canonical_key(&p.final_url), p);
        for link in &p.extracted.links {
            if link.is_internal {
                if let Some(target) = &link.resolved_url {
                    inbound_linked.insert(canonical_key(target));
                    if let Some(&status) = link_statuses.get(target) {
                        if status >= 400 {
                            diff.broken_internal_links.push((
                                p.final_url.clone(),
                                target.clone(),
                                status,
                            ));
                        }
                    }
                }
            }
        }
    }

    // Check sitemap URLs
    for entry in sitemap_urls {
        let key = canonical_key(&entry.loc);
        if page_by_key.contains_key(&key) {
            diff.in_both_count += 1;
        }
        if !inbound_linked.contains(&key) && pages.len() > 1 {
            // Exclude root seed if it's the entry point
            if pages
                .first()
                .map(|p| canonical_key(&p.final_url) != key)
                .unwrap_or(true)
            {
                diff.orphans_in_sitemap_only.push(entry.loc.clone());
            }
        }

        // Dirty sitemap checks: robots blocked, error status, redirect, or noindex
        let rob_eval = evaluate_robots(robots, "Googlebot", &entry.loc);
        if !rob_eval.allowed {
            diff.dirty_sitemap_urls
                .push((entry.loc.clone(), "Blocked by robots.txt".to_string()));
        } else if let Some(p) = page_by_key.get(&key) {
            if p.status >= 400 {
                diff.dirty_sitemap_urls
                    .push((entry.loc.clone(), format!("HTTP {}", p.status)));
            } else if !p.redirect_chain.is_empty() {
                diff.dirty_sitemap_urls
                    .push((entry.loc.clone(), format!("Redirects to {}", p.final_url)));
            } else if p
                .extracted
                .meta_robots
                .iter()
                .any(|r| r.to_ascii_lowercase().contains("noindex"))
            {
                diff.dirty_sitemap_urls
                    .push((entry.loc.clone(), "Marked noindex".to_string()));
            }
        } else if let Some(&st) = link_statuses.get(&entry.loc) {
            if st >= 400 {
                diff.dirty_sitemap_urls
                    .push((entry.loc.clone(), format!("HTTP {st}")));
            }
        }
    }

    // Linked indexable pages missing from sitemap
    if !sitemap_urls.is_empty() {
        for p in pages {
            let key = canonical_key(&p.final_url);
            let is_noindex = p
                .extracted
                .meta_robots
                .iter()
                .any(|r| r.to_ascii_lowercase().contains("noindex"));
            if p.status == 200 && !is_noindex && !sitemap_set.contains(&key) {
                diff.linked_missing_from_sitemap.push(p.final_url.clone());
            }
        }
    }

    // Emit discovery diagnostics
    if !diff.orphans_in_sitemap_only.is_empty() {
        diags.push(Diagnostic {
            rule_id: "discovery.sitemap_orphan_pages".into(),
            domain: DiagnosticDomain::Discovery,
            severity: Severity::Warning,
            scope: FindingScope::DiscoveryNavigation,
            level: ObservationLevel::Static,
            maturity: StandardMaturity::Established,
            url: diff.orphans_in_sitemap_only[0].clone(),
            template_id: None,
            title: format!(
                "{} sitemap page(s) have no inbound internal links (orphans)",
                diff.orphans_in_sitemap_only.len()
            ),
            message: "Pages declared in sitemap.xml were not reachable from the site's internal navigation graph.".into(),
            remediation: Some("Link important pages from navigation/index pages, or remove obsolete URLs from sitemap.xml.".into()),
            evidence: serde_json::json!({ "orphans": diff.orphans_in_sitemap_only }),
        });
    }

    if !diff.linked_missing_from_sitemap.is_empty() {
        diags.push(Diagnostic {
            rule_id: "discovery.pages_missing_from_sitemap".into(),
            domain: DiagnosticDomain::Discovery,
            severity: Severity::Info,
            scope: FindingScope::DiscoveryNavigation,
            level: ObservationLevel::Static,
            maturity: StandardMaturity::Established,
            url: diff.linked_missing_from_sitemap[0].clone(),
            template_id: None,
            title: format!(
                "{} indexable linked page(s) are missing from sitemap.xml",
                diff.linked_missing_from_sitemap.len()
            ),
            message: "Crawled HTTP 200 indexable pages are absent from sitemap.xml.".into(),
            remediation: Some(
                "Regenerate sitemap.xml so all canonical, indexable pages are included.".into(),
            ),
            evidence: serde_json::json!({ "missing": diff.linked_missing_from_sitemap }),
        });
    }

    if !diff.dirty_sitemap_urls.is_empty() {
        diags.push(Diagnostic {
            rule_id: "discovery.dirty_sitemap_entries".into(),
            domain: DiagnosticDomain::Discovery,
            severity: Severity::Error,
            scope: FindingScope::DiscoveryNavigation,
            level: ObservationLevel::Network,
            maturity: StandardMaturity::Established,
            url: diff.dirty_sitemap_urls[0].0.clone(),
            template_id: None,
            title: format!(
                "{} sitemap URL(s) return errors, redirects, or noindex",
                diff.dirty_sitemap_urls.len()
            ),
            message: "Sitemaps should list only canonical HTTP 200 indexable URLs.".into(),
            remediation: Some(
                "Remove non-200, redirecting, blocked, or noindex URLs from sitemap.xml.".into(),
            ),
            evidence: serde_json::json!({ "entries": diff.dirty_sitemap_urls }),
        });
    }

    if !diff.broken_internal_links.is_empty() {
        diags.push(Diagnostic {
            rule_id: "discovery.broken_internal_links".into(),
            domain: DiagnosticDomain::Discovery,
            severity: Severity::Error,
            scope: FindingScope::DiscoveryNavigation,
            level: ObservationLevel::Network,
            maturity: StandardMaturity::Established,
            url: diff.broken_internal_links[0].0.clone(),
            template_id: None,
            title: format!(
                "{} broken internal link(s) detected",
                diff.broken_internal_links.len()
            ),
            message: "Internal links point to URLs returning HTTP 4xx/5xx.".into(),
            remediation: Some("Update or remove broken href targets.".into()),
            evidence: serde_json::json!({ "links": diff.broken_internal_links }),
        });
    }

    (diff, diags)
}
