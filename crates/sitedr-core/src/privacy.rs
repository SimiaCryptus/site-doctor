use crate::model::{
    Diagnostic, DiagnosticDomain, ExtractedHtml, FindingScope, ObservationLevel, PageEvidence,
    Severity, StandardMaturity,
};
use crate::search::header_values;
use std::collections::BTreeSet;

/// Built-in static third-party vendor & tracker classifier (host suffix -> (Vendor, Category)).
const KNOWN_VENDORS: &[(&str, &str, &str)] = &[
    ("googletagmanager.com", "Google Tag Manager", "tag_manager"),
    ("google-analytics.com", "Google Analytics", "analytics"),
    ("analytics.google.com", "Google Analytics", "analytics"),
    ("doubleclick.net", "Google Ads / DoubleClick", "advertising"),
    ("googlesyndication.com", "Google AdSense", "advertising"),
    ("connect.facebook.net", "Meta Pixel", "advertising"),
    ("analytics.tiktok.com", "TikTok Pixel", "advertising"),
    ("snap.licdn.com", "LinkedIn Insight Tag", "advertising"),
    ("static.hotjar.com", "Hotjar", "session_replay"),
    ("fullstory.com", "FullStory", "session_replay"),
    ("cdn.segment.com", "Segment", "analytics"),
    ("cdn.mxpnl.com", "Mixpanel", "analytics"),
    ("cdn.amplitude.com", "Amplitude", "analytics"),
    (
        "static.cloudflareinsights.com",
        "Cloudflare Web Analytics",
        "analytics",
    ),
    ("plausible.io", "Plausible Analytics", "analytics"),
    ("fonts.googleapis.com", "Google Fonts", "fonts"),
    ("fonts.gstatic.com", "Google Fonts", "fonts"),
    ("use.typekit.net", "Adobe Fonts", "fonts"),
    ("js.stripe.com", "Stripe", "payments"),
    ("widget.intercom.io", "Intercom", "chat"),
    ("cdn.jsdelivr.net", "jsDelivr CDN", "cdn"),
    ("unpkg.com", "unpkg CDN", "cdn"),
    ("cdnjs.cloudflare.com", "cdnjs", "cdn"),
];

pub fn classify_third_party_host(host: &str) -> Option<(&'static str, &'static str)> {
    let h = host.to_ascii_lowercase();
    for (suffix, vendor, category) in KNOWN_VENDORS {
        if h == *suffix || h.ends_with(&format!(".{suffix}")) {
            return Some((*vendor, *category));
        }
    }
    None
}

pub fn analyze_privacy_and_security(
    page: &PageEvidence,
    extracted: &ExtractedHtml,
) -> Vec<Diagnostic> {
    let mut diags = Vec::new();
    let tid = Some(extracted.template_id.clone());

    // 1. Third-party trackers / scripts declared in static HTML
    let mut tracker_vendors: BTreeSet<String> = BTreeSet::new();
    let mut third_party_domains: BTreeSet<String> = BTreeSet::new();
    let mut mixed_urls: Vec<String> = Vec::new();

    for res in &extracted.resources {
        if res.is_mixed_content {
            mixed_urls.push(res.url.clone());
        }
        if res.is_third_party {
            if let Some(d) = &res.etld_plus_one {
                third_party_domains.insert(d.clone());
            }
            if let (Some(v), Some(cat)) = (&res.vendor, &res.category) {
                if matches!(
                    cat.as_str(),
                    "analytics" | "advertising" | "tag_manager" | "session_replay"
                ) {
                    tracker_vendors.insert(format!("{v} ({cat})"));
                }
            }
        }
    }

    if !tracker_vendors.is_empty() {
        diags.push(Diagnostic {
            rule_id: "privacy.third_party_trackers_static".into(),
            domain: DiagnosticDomain::PrivacySecurity,
            severity: Severity::Info,
            scope: FindingScope::PageSpecific,
            level: ObservationLevel::Static,
            maturity: StandardMaturity::Heuristic,
            url: page.final_url.clone(),
            template_id: tid.clone(),
            title: format!("{} third-party tracking/analytics integration(s) referenced in HTML", tracker_vendors.len()),
            message: format!(
                "Static HTML references: {}. Note: static inspection detects script declarations; runtime execution requires Level 2 browser verification.",
                tracker_vendors.iter().cloned().collect::<Vec<_>>().join(", ")
            ),
            remediation: Some("Verify consent gating, data minimization, and privacy policy disclosures for each third-party vendor.".into()),
            evidence: serde_json::json!({
                "vendors": tracker_vendors,
                "third_party_domains": third_party_domains
            }),
        });
    }

    if !mixed_urls.is_empty() {
        diags.push(Diagnostic {
            rule_id: "security.mixed_content".into(),
            domain: DiagnosticDomain::PrivacySecurity,
            severity: Severity::Error,
            scope: FindingScope::PageSpecific,
            level: ObservationLevel::Static,
            maturity: StandardMaturity::Established,
            url: page.final_url.clone(),
            template_id: tid.clone(),
            title: "Mixed content (HTTP subresources on HTTPS page)".into(),
            message: format!(
                "Found {} insecure http:// subresource reference(s).",
                mixed_urls.len()
            ),
            remediation: Some("Upgrade all subresource URLs to https:// or relative paths.".into()),
            evidence: serde_json::json!({ "urls": mixed_urls }),
        });
    }

    // Only audit HTTP response headers if we actually have response headers
    if !page.headers.is_empty() {
        // Content-Security-Policy
        let csp = header_values(page, "content-security-policy");
        if csp.is_empty() {
            diags.push(Diagnostic {
                rule_id: "security.missing_csp".into(),
                domain: DiagnosticDomain::PrivacySecurity,
                severity: Severity::Warning,
                scope: FindingScope::SiteWideConfig,
                level: ObservationLevel::Network,
                maturity: StandardMaturity::Established,
                url: page.final_url.clone(),
                template_id: tid.clone(),
                title: "Missing Content-Security-Policy (CSP) header".into(),
                message: "No Content-Security-Policy response header was sent; CSP mitigates XSS and unauthorized third-party script injection.".into(),
                remediation: Some("Configure a strict Content-Security-Policy header (start with Content-Security-Policy-Report-Only if migrating).".into()),
                evidence: serde_json::json!({}),
            });
        } else {
            let combined = csp.join("; ");
            if combined.contains("'unsafe-eval'") || combined.contains("'unsafe-inline'") {
                diags.push(Diagnostic {
                    rule_id: "security.weak_csp".into(),
                    domain: DiagnosticDomain::PrivacySecurity,
                    severity: Severity::Info,
                    scope: FindingScope::SiteWideConfig,
                    level: ObservationLevel::Network,
                    maturity: StandardMaturity::Established,
                    url: page.final_url.clone(),
                    template_id: tid.clone(),
                    title: "CSP permits unsafe-inline or unsafe-eval".into(),
                    message: "The Content-Security-Policy weakens XSS protection by allowing 'unsafe-inline' or 'unsafe-eval'.".into(),
                    remediation: Some("Migrate inline scripts to nonces/hashes and remove 'unsafe-eval' where feasible.".into()),
                    evidence: serde_json::json!({ "csp": combined }),
                });
            }
        }

        // Referrer-Policy
        if header_values(page, "referrer-policy").is_empty() {
            diags.push(Diagnostic {
                rule_id: "privacy.missing_referrer_policy".into(),
                domain: DiagnosticDomain::PrivacySecurity,
                severity: Severity::Info,
                scope: FindingScope::SiteWideConfig,
                level: ObservationLevel::Network,
                maturity: StandardMaturity::Established,
                url: page.final_url.clone(),
                template_id: tid.clone(),
                title: "Missing Referrer-Policy header".into(),
                message: "No explicit Referrer-Policy header; browsers will fall back to default strict-origin-when-cross-origin.".into(),
                remediation: Some("Set Referrer-Policy: strict-origin-when-cross-origin (or no-referrer for sensitive apps).".into()),
                evidence: serde_json::json!({}),
            });
        }

        // Permissions-Policy
        if header_values(page, "permissions-policy").is_empty() {
            diags.push(Diagnostic {
                rule_id: "privacy.missing_permissions_policy".into(),
                domain: DiagnosticDomain::PrivacySecurity,
                severity: Severity::Info,
                scope: FindingScope::SiteWideConfig,
                level: ObservationLevel::Network,
                maturity: StandardMaturity::Established,
                url: page.final_url.clone(),
                template_id: tid.clone(),
                title: "Missing Permissions-Policy header".into(),
                message: "No Permissions-Policy header restricts camera, microphone, geolocation, or browsing-topics APIs.".into(),
                remediation: Some("Add Permissions-Policy: camera=(), microphone=(), geolocation=() to disable unused browser features.".into()),
                evidence: serde_json::json!({}),
            });
        }

        // HSTS (for HTTPS)
        if page.final_url.starts_with("https://")
            && header_values(page, "strict-transport-security").is_empty()
        {
            diags.push(Diagnostic {
                rule_id: "security.missing_hsts".into(),
                domain: DiagnosticDomain::PrivacySecurity,
                severity: Severity::Warning,
                scope: FindingScope::SiteWideConfig,
                level: ObservationLevel::Network,
                maturity: StandardMaturity::Established,
                url: page.final_url.clone(),
                template_id: tid.clone(),
                title: "Missing Strict-Transport-Security (HSTS) header".into(),
                message: "HTTPS responses do not advertise HSTS, leaving first-visit HTTP connections vulnerable to downgrade attacks.".into(),
                remediation: Some("Add Strict-Transport-Security: max-age=31536000; includeSubDomains.".into()),
                evidence: serde_json::json!({}),
            });
        }

        // X-Content-Type-Options
        if header_values(page, "x-content-type-options").is_empty() {
            diags.push(Diagnostic {
                rule_id: "security.missing_nosniff".into(),
                domain: DiagnosticDomain::PrivacySecurity,
                severity: Severity::Info,
                scope: FindingScope::SiteWideConfig,
                level: ObservationLevel::Network,
                maturity: StandardMaturity::Established,
                url: page.final_url.clone(),
                template_id: tid.clone(),
                title: "Missing X-Content-Type-Options: nosniff".into(),
                message: "Response does not prevent MIME-type sniffing.".into(),
                remediation: Some("Add header X-Content-Type-Options: nosniff.".into()),
                evidence: serde_json::json!({}),
            });
        }

        // Exposed X-Powered-By
        let powered_by = header_values(page, "x-powered-by");
        if !powered_by.is_empty() {
            diags.push(Diagnostic {
                rule_id: "privacy.exposed_powered_by".into(),
                domain: DiagnosticDomain::PrivacySecurity,
                severity: Severity::Info,
                scope: FindingScope::SiteWideConfig,
                level: ObservationLevel::Network,
                maturity: StandardMaturity::Heuristic,
                url: page.final_url.clone(),
                template_id: tid.clone(),
                title: "Server exposes X-Powered-By version banner".into(),
                message: format!("Header discloses backend stack: {}.", powered_by.join(", ")),
                remediation: Some(
                    "Disable X-Powered-By at the web server or framework layer.".into(),
                ),
                evidence: serde_json::json!({ "x_powered_by": powered_by }),
            });
        }

        // Set-Cookie audit
        for cookie in header_values(page, "set-cookie") {
            let lower = cookie.to_ascii_lowercase();
            let name = cookie.split('=').next().unwrap_or("cookie").trim();
            let mut missing_flags = Vec::new();
            if page.final_url.starts_with("https://") && !lower.contains("secure") {
                missing_flags.push("Secure");
            }
            if !lower.contains("httponly") {
                missing_flags.push("HttpOnly");
            }
            if !lower.contains("samesite=") {
                missing_flags.push("SameSite");
            }
            if !missing_flags.is_empty() {
                diags.push(Diagnostic {
                    rule_id: "privacy.insecure_cookie_flags".into(),
                    domain: DiagnosticDomain::PrivacySecurity,
                    severity: Severity::Warning,
                    scope: FindingScope::PageSpecific,
                    level: ObservationLevel::Network,
                    maturity: StandardMaturity::Established,
                    url: page.final_url.clone(),
                    template_id: tid.clone(),
                    title: format!("Cookie '{name}' missing security attribute(s)"),
                    message: format!(
                        "Set-Cookie for '{name}' is missing: {}.",
                        missing_flags.join(", ")
                    ),
                    remediation: Some(
                        "Set Secure; HttpOnly; SameSite=Lax (or Strict) on session/auth cookies."
                            .into(),
                    ),
                    evidence: serde_json::json!({ "cookie": name, "missing_flags": missing_flags }),
                });
            }
        }
    }

    // HTML comments containing sensitive keywords
    if !extracted.html_comment_leaks.is_empty() {
        diags.push(Diagnostic {
            rule_id: "privacy.html_comment_exposure".into(),
            domain: DiagnosticDomain::PrivacySecurity,
            severity: Severity::Info,
            scope: FindingScope::PageSpecific,
            level: ObservationLevel::Static,
            maturity: StandardMaturity::Heuristic,
            url: page.final_url.clone(),
            template_id: tid,
            title: "HTML comments contain internal/sensitive keywords".into(),
            message: format!(
                "Found {} HTML comment(s) matching internal keywords (TODO/staging/secret/etc.).",
                extracted.html_comment_leaks.len()
            ),
            remediation: Some("Strip developer comments during production builds.".into()),
            evidence: serde_json::json!({ "samples": extracted.html_comment_leaks }),
        });
    }

    diags
}
