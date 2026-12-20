use crate::html::resolve_url;
use crate::model::{
    Diagnostic, DiagnosticDomain, ExtractedHtml, FindingScope, ObservationLevel, PageEvidence,
    RobotsReport, Severity, StandardMaturity,
};
use crate::robots::evaluate_robots;
use url::Url;

pub fn analyze_search_visibility(
    page: &PageEvidence,
    extracted: &ExtractedHtml,
    robots: Option<&RobotsReport>,
) -> Vec<Diagnostic> {
    let mut diags = Vec::new();
    let tid = Some(extracted.template_id.clone());
    let base_url = Url::parse(&page.final_url)
        .or_else(|_| Url::parse(&page.url))
        .ok();

    // Title checks
    match &extracted.title {
        None => diags.push(Diagnostic {
            rule_id: "search.missing_title".into(),
            domain: DiagnosticDomain::Search,
            severity: Severity::Error,
            scope: FindingScope::PageSpecific,
            level: ObservationLevel::Static,
            maturity: StandardMaturity::Established,
            url: page.final_url.clone(),
            template_id: tid.clone(),
            title: "Missing <title> element".into(),
            message: "The document has no <title> element; search engines and browser tabs cannot display an authoritative title.".into(),
            remediation: Some("Add a unique, descriptive <title> (30–60 characters) inside <head>.".into()),
            evidence: serde_json::json!({}),
        }),
        Some(t) => {
            let len = t.chars().count();
            if len < 10 {
                diags.push(Diagnostic {
                    rule_id: "search.title_too_short".into(),
                    domain: DiagnosticDomain::Search,
                    severity: Severity::Warning,
                    scope: FindingScope::PageSpecific,
                    level: ObservationLevel::Static,
                    maturity: StandardMaturity::Heuristic,
                    url: page.final_url.clone(),
                    template_id: tid.clone(),
                    title: "Page <title> is very short".into(),
                    message: format!("Title '{t}' is only {len} characters; consider adding more context."),
                    remediation: Some("Aim for a clear 30–60 character title describing the page.".into()),
                    evidence: serde_json::json!({ "title": t, "length": len }),
                });
            } else if len > 65 {
                diags.push(Diagnostic {
                    rule_id: "search.title_too_long".into(),
                    domain: DiagnosticDomain::Search,
                    severity: Severity::Info,
                    scope: FindingScope::PageSpecific,
                    level: ObservationLevel::Static,
                    maturity: StandardMaturity::Heuristic,
                    url: page.final_url.clone(),
                    template_id: tid.clone(),
                    title: "Page <title> may truncate in search results".into(),
                    message: format!("Title is {len} characters (typically truncates past ~60 chars in SERPs)."),
                    remediation: Some("Front-load the primary topic within the first 55–60 characters.".into()),
                    evidence: serde_json::json!({ "title": t, "length": len }),
                });
            }
        }
    }

    // Meta description
    match &extracted.description {
        None => diags.push(Diagnostic {
            rule_id: "search.missing_description".into(),
            domain: DiagnosticDomain::Search,
            severity: Severity::Warning,
            scope: FindingScope::PageSpecific,
            level: ObservationLevel::Static,
            maturity: StandardMaturity::Established,
            url: page.final_url.clone(),
            template_id: tid.clone(),
            title: "Missing meta description".into(),
            message: "No <meta name=\"description\"> found; search engines will synthesize snippets from arbitrary page text.".into(),
            remediation: Some("Add a concise 110–160 character <meta name=\"description\">.".into()),
            evidence: serde_json::json!({}),
        }),
        Some(d) => {
            let len = d.chars().count();
            if len > 165 {
                diags.push(Diagnostic {
                    rule_id: "search.description_long".into(),
                    domain: DiagnosticDomain::Search,
                    severity: Severity::Info,
                    scope: FindingScope::PageSpecific,
                    level: ObservationLevel::Static,
                    maturity: StandardMaturity::Heuristic,
                    url: page.final_url.clone(),
                    template_id: tid.clone(),
                    title: "Meta description exceeds ~160 characters".into(),
                    message: format!("Description is {len} characters and may truncate in search snippets."),
                    remediation: Some("Keep the key takeaway within the first 155 characters.".into()),
                    evidence: serde_json::json!({ "length": len }),
                });
            }
        }
    }

    // Canonical URLs
    if extracted.canonicals.is_empty() {
        diags.push(Diagnostic {
            rule_id: "search.missing_canonical".into(),
            domain: DiagnosticDomain::Search,
            severity: Severity::Info,
            scope: FindingScope::PageSpecific,
            level: ObservationLevel::Static,
            maturity: StandardMaturity::Established,
            url: page.final_url.clone(),
            template_id: tid.clone(),
            title: "Missing <link rel=\"canonical\">".into(),
            message: "No explicit canonical URL declared; query parameters or trailing-slash variants may split indexing signals.".into(),
            remediation: Some(format!("Add <link rel=\"canonical\" href=\"{}\" /> to <head>.", page.final_url)),
            evidence: serde_json::json!({}),
        });
    } else if extracted.canonicals.len() > 1 {
        diags.push(Diagnostic {
            rule_id: "search.multiple_canonicals".into(),
            domain: DiagnosticDomain::Search,
            severity: Severity::Error,
            scope: FindingScope::PageSpecific,
            level: ObservationLevel::Static,
            maturity: StandardMaturity::Established,
            url: page.final_url.clone(),
            template_id: tid.clone(),
            title: "Multiple canonical URLs declared".into(),
            message: format!(
                "Found {} canonical link tags; search engines may ignore all of them.",
                extracted.canonicals.len()
            ),
            remediation: Some("Emit exactly one <link rel=\"canonical\"> per page.".into()),
            evidence: serde_json::json!({ "canonicals": extracted.canonicals }),
        });
    } else {
        let raw_can = &extracted.canonicals[0];
        if !raw_can.starts_with("http://") && !raw_can.starts_with("https://") {
            diags.push(Diagnostic {
                rule_id: "search.relative_canonical".into(),
                domain: DiagnosticDomain::Search,
                severity: Severity::Warning,
                scope: FindingScope::PageSpecific,
                level: ObservationLevel::Static,
                maturity: StandardMaturity::Established,
                url: page.final_url.clone(),
                template_id: tid.clone(),
                title: "Canonical link uses a relative URL".into(),
                message: format!(
                    "Canonical href is '{raw_can}'; Google strongly recommends absolute URLs."
                ),
                remediation: Some(format!(
                    "Use the absolute URL '{}'.",
                    resolve_url(base_url.as_ref(), raw_can)
                )),
                evidence: serde_json::json!({ "canonical": raw_can }),
            });
        }
    }

    // Indexing directives: meta robots + X-Robots-Tag + robots.txt conflict
    let x_robots = header_values(page, "x-robots-tag");
    let has_noindex = extracted
        .meta_robots
        .iter()
        .chain(x_robots.iter())
        .any(|v| v.to_ascii_lowercase().contains("noindex"));
    if has_noindex {
        if let Some(rob) = robots {
            let eval = evaluate_robots(rob, "Googlebot", &page.final_url);
            if !eval.allowed {
                diags.push(Diagnostic {
                    rule_id: "search.noindex_blocked_by_robots".into(),
                    domain: DiagnosticDomain::RobotsAi,
                    severity: Severity::Warning,
                    scope: FindingScope::PageSpecific,
                    level: ObservationLevel::Static,
                    maturity: StandardMaturity::Established,
                    url: page.final_url.clone(),
                    template_id: tid.clone(),
                    title: "Page has noindex but is also blocked by robots.txt".into(),
                    message: "Crawlers disallowed by robots.txt cannot fetch the page to observe the noindex directive; the URL may still appear in search results without a snippet.".into(),
                    remediation: Some("Remove the robots.txt Disallow rule if you want search engines to read noindex and drop the URL.".into()),
                    evidence: serde_json::json!({ "robots_rule": eval.matched_rule, "robots_line": eval.matched_line }),
                });
            }
        }
    }

    // Structured Data (JSON-LD)
    for block in &extracted.structured_data {
        if !block.valid_json || !block.errors.is_empty() {
            diags.push(Diagnostic {
                rule_id: "search.invalid_json_ld".into(),
                domain: DiagnosticDomain::Search,
                severity: Severity::Error,
                scope: FindingScope::PageSpecific,
                level: ObservationLevel::Static,
                maturity: StandardMaturity::Established,
                url: page.final_url.clone(),
                template_id: tid.clone(),
                title: "Invalid JSON-LD structured data".into(),
                message: block.errors.join("; "),
                remediation: Some(
                    "Fix the JSON syntax and ensure @context and @type are declared.".into(),
                ),
                evidence: serde_json::json!({ "errors": block.errors }),
            });
        }
    }

    // Accessibility & HTML quality static checks
    if extracted.lang.is_none() {
        diags.push(Diagnostic {
            rule_id: "compat.missing_html_lang".into(),
            domain: DiagnosticDomain::Compatibility,
            severity: Severity::Warning,
            scope: FindingScope::PageSpecific,
            level: ObservationLevel::Static,
            maturity: StandardMaturity::Established,
            url: page.final_url.clone(),
            template_id: tid.clone(),
            title: "Missing lang attribute on <html>".into(),
            message: "Screen readers and search engines rely on <html lang=\"...\"> to select pronunciation and language models.".into(),
            remediation: Some("Add a valid BCP-47 lang attribute (e.g., <html lang=\"en\">).".into()),
            evidence: serde_json::json!({}),
        });
    }

    match &extracted.viewport {
        None => diags.push(Diagnostic {
            rule_id: "compat.missing_viewport".into(),
            domain: DiagnosticDomain::Compatibility,
            severity: Severity::Error,
            scope: FindingScope::PageSpecific,
            level: ObservationLevel::Static,
            maturity: StandardMaturity::Established,
            url: page.final_url.clone(),
            template_id: tid.clone(),
            title: "Missing mobile viewport meta tag".into(),
            message: "Without <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">, mobile browsers render at desktop width (~980px) and zoom out.".into(),
            remediation: Some("Add <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" /> to your shared <head> template.".into()),
            evidence: serde_json::json!({}),
        }),
        Some(vp) => {
            let lower = vp.to_ascii_lowercase();
            if lower.contains("user-scalable=no") || lower.contains("maximum-scale=1") {
                diags.push(Diagnostic {
                    rule_id: "compat.viewport_disables_zoom".into(),
                    domain: DiagnosticDomain::Compatibility,
                    severity: Severity::Warning,
                    scope: FindingScope::PageSpecific,
                    level: ObservationLevel::Static,
                    maturity: StandardMaturity::Established,
                    url: page.final_url.clone(),
                    template_id: tid.clone(),
                    title: "Viewport meta disables pinch-to-zoom".into(),
                    message: format!("Viewport '{vp}' restricts user scaling, violating WCAG 1.4.4 Resize Text."),
                    remediation: Some("Remove user-scalable=no and maximum-scale=1 from the viewport meta tag.".into()),
                    evidence: serde_json::json!({ "viewport": vp }),
                });
            }
        }
    }

    if extracted.images_missing_alt > 0 {
        diags.push(Diagnostic {
            rule_id: "compat.images_missing_alt".into(),
            domain: DiagnosticDomain::Compatibility,
            severity: Severity::Warning,
            scope: FindingScope::PageSpecific,
            level: ObservationLevel::Static,
            maturity: StandardMaturity::Established,
            url: page.final_url.clone(),
            template_id: tid.clone(),
            title: "Images missing alt attribute".into(),
            message: format!(
                "{} of {} <img> elements lack an alt attribute.",
                extracted.images_missing_alt, extracted.image_count
            ),
            remediation: Some("Provide descriptive alt text for informative images, or alt=\"\" for purely decorative images.".into()),
            evidence: serde_json::json!({
                "missing_alt": extracted.images_missing_alt,
                "total_images": extracted.image_count
            }),
        });
    }

    if !extracted.duplicate_ids.is_empty() {
        diags.push(Diagnostic {
            rule_id: "compat.duplicate_ids".into(),
            domain: DiagnosticDomain::Compatibility,
            severity: Severity::Warning,
            scope: FindingScope::PageSpecific,
            level: ObservationLevel::Static,
            maturity: StandardMaturity::Established,
            url: page.final_url.clone(),
            template_id: tid.clone(),
            title: "Duplicate DOM element IDs detected".into(),
            message: format!(
                "Duplicate id attributes break ARIA references and fragment navigation: {}",
                extracted.duplicate_ids.join(", ")
            ),
            remediation: Some("Ensure every id attribute is unique within the document.".into()),
            evidence: serde_json::json!({ "duplicate_ids": extracted.duplicate_ids }),
        });
    }

    // Level 2 Rendered compatibility diagnostics (when browser worker ran)
    if let Some(ren) = &page.rendered {
        if ren.scroll_width > ren.client_width + 1 {
            diags.push(Diagnostic {
                rule_id: "compat.mobile_horizontal_overflow".into(),
                domain: DiagnosticDomain::Compatibility,
                severity: Severity::Error,
                scope: FindingScope::PageSpecific,
                level: ObservationLevel::Rendered,
                maturity: StandardMaturity::Established,
                url: page.final_url.clone(),
                template_id: tid.clone(),
                title: "Mobile horizontal overflow detected".into(),
                message: format!(
                    "At {} ({}px), scrollWidth is {}px (+{}px overflow) across {} element(s).",
                    ren.viewport_label,
                    ren.client_width,
                    ren.scroll_width,
                    ren.scroll_width.saturating_sub(ren.client_width),
                    ren.overflow_elements.len()
                ),
                remediation: Some("Inspect overflowing selectors and apply max-width: 100%, overflow-x: auto on wide tables/code blocks, or responsive flex/grid wrapping.".into()),
                evidence: serde_json::json!({ "overflow_elements": ren.overflow_elements }),
            });
        }
        if !ren.touch_target_issues.is_empty() {
            diags.push(Diagnostic {
                rule_id: "compat.small_touch_targets".into(),
                domain: DiagnosticDomain::Compatibility,
                severity: Severity::Warning,
                scope: FindingScope::PageSpecific,
                level: ObservationLevel::Rendered,
                maturity: StandardMaturity::Established,
                url: page.final_url.clone(),
                template_id: tid.clone(),
                title: "Interactive touch targets smaller than 24×24 CSS px (WCAG 2.5.8)".into(),
                message: format!("Found {} interactive control(s) below minimum mobile tap size.", ren.touch_target_issues.len()),
                remediation: Some("Increase padding or min-width/min-height to at least 24×24 px (44×44 px recommended).".into()),
                evidence: serde_json::json!({ "targets": ren.touch_target_issues }),
            });
        }
        if !ren.page_errors.is_empty() || !ren.console_errors.is_empty() {
            diags.push(Diagnostic {
                rule_id: "compat.js_runtime_errors".into(),
                domain: DiagnosticDomain::Compatibility,
                severity: Severity::Error,
                scope: FindingScope::PageSpecific,
                level: ObservationLevel::Rendered,
                maturity: StandardMaturity::Established,
                url: page.final_url.clone(),
                template_id: tid.clone(),
                title: "JavaScript runtime errors during page render".into(),
                message: format!(
                    "{} uncaught exception(s) and {} console.error() message(s).",
                    ren.page_errors.len(),
                    ren.console_errors.len()
                ),
                remediation: Some("Resolve runtime JS exceptions to avoid broken interactivity or partial rendering.".into()),
                evidence: serde_json::json!({ "page_errors": ren.page_errors, "console_errors": ren.console_errors }),
            });
        }
        if !ren.axe_violations.is_empty() {
            let serious = ren
                .axe_violations
                .iter()
                .filter(|v| matches!(v.impact.as_str(), "critical" | "serious"))
                .count();
            diags.push(Diagnostic {
                rule_id: "compat.axe_violations".into(),
                domain: DiagnosticDomain::Compatibility,
                severity: if serious > 0 { Severity::Error } else { Severity::Warning },
                scope: FindingScope::PageSpecific,
                level: ObservationLevel::Rendered,
                maturity: StandardMaturity::Established,
                url: page.final_url.clone(),
                template_id: tid,
                title: format!("axe-core reported {} accessibility violation(s)", ren.axe_violations.len()),
                message: format!("{serious} critical/serious WCAG 2.1/2.2 violation(s) on rendered DOM."),
                remediation: Some("Review each axe-core violation selector and fix contrast, labels, or ARIA roles.".into()),
                evidence: serde_json::json!({ "violations": ren.axe_violations }),
            });
        }
    }

    diags
}

pub fn header_values(page: &PageEvidence, name_lower: &str) -> Vec<String> {
    page.headers
        .iter()
        .filter(|(k, _)| k.to_ascii_lowercase() == name_lower)
        .flat_map(|(_, v)| v.iter().cloned())
        .collect()
}
