use crate::model::{
    Diagnostic, DiagnosticDomain, ExtractedHtml, FindingScope, ObservationLevel, PageEvidence,
    Severity, StandardMaturity,
};
use crate::search::header_values;

pub fn analyze_http_and_tls(page: &PageEvidence, extracted: &ExtractedHtml) -> Vec<Diagnostic> {
    let mut diags = Vec::new();
    let tid = Some(extracted.template_id.clone());

    // HTTP status error
    if page.status >= 400 {
        diags.push(Diagnostic {
            rule_id: "http.error_status".into(),
            domain: DiagnosticDomain::HttpTls,
            severity: Severity::Error,
            scope: FindingScope::PageSpecific,
            level: ObservationLevel::Network,
            maturity: StandardMaturity::Established,
            url: page.final_url.clone(),
            template_id: tid.clone(),
            title: format!("Page returned HTTP {}", page.status),
            message: format!(
                "URL '{}' responded with error status {}.",
                page.url, page.status
            ),
            remediation: Some(
                "Fix the broken route or configure a 301 redirect to a valid replacement page."
                    .into(),
            ),
            evidence: serde_json::json!({ "status": page.status, "url": page.url }),
        });
    }

    // Redirect chains (>1 hop)
    if page.redirect_chain.len() > 1 {
        diags.push(Diagnostic {
            rule_id: "http.redirect_chain".into(),
            domain: DiagnosticDomain::HttpTls,
            severity: Severity::Warning,
            scope: FindingScope::DiscoveryNavigation,
            level: ObservationLevel::Network,
            maturity: StandardMaturity::Established,
            url: page.url.clone(),
            template_id: tid.clone(),
            title: format!("Multi-hop redirect chain ({} hops)", page.redirect_chain.len()),
            message: format!(
                "Request followed {} redirects before reaching '{}', adding latency and diluting crawl budget.",
                page.redirect_chain.len(),
                page.final_url
            ),
            remediation: Some("Collapse intermediate redirects so the initial URL redirects directly to the canonical destination.".into()),
            evidence: serde_json::json!({ "hops": page.redirect_chain }),
        });
    }

    // Unencrypted HTTP final URL
    if page.final_url.starts_with("http://")
        && !page.final_url.starts_with("http://127.0.0.1")
        && !page.final_url.starts_with("http://localhost")
    {
        diags.push(Diagnostic {
            rule_id: "http.not_https".into(),
            domain: DiagnosticDomain::HttpTls,
            severity: Severity::Error,
            scope: FindingScope::SiteWideConfig,
            level: ObservationLevel::Network,
            maturity: StandardMaturity::Established,
            url: page.final_url.clone(),
            template_id: tid.clone(),
            title: "Page served over unencrypted HTTP".into(),
            message: "Final destination URL uses http:// instead of https://.".into(),
            remediation: Some(
                "Enable TLS and redirect all HTTP traffic to HTTPS with a 301/308 status.".into(),
            ),
            evidence: serde_json::json!({ "final_url": page.final_url }),
        });
    }

    // Response header checks (compression, caching, CORS)
    if !page.headers.is_empty() {
        let encoding = header_values(page, "content-encoding");
        let is_compressed = encoding.iter().any(|v| {
            v.split(',').any(|tok| {
                matches!(
                    tok.trim().to_ascii_lowercase().as_str(),
                    "br" | "gzip" | "x-gzip" | "deflate" | "zstd"
                )
            })
        });
        if !is_compressed && page.html.len() > 2048 {
            diags.push(Diagnostic {
                rule_id: "http.uncompressed_html".into(),
                domain: DiagnosticDomain::HttpTls,
                severity: Severity::Info,
                scope: FindingScope::SiteWideConfig,
                level: ObservationLevel::Network,
                maturity: StandardMaturity::Established,
                url: page.final_url.clone(),
                template_id: tid.clone(),
                title: "HTML response served without gzip/brotli compression".into(),
                message: format!(
                    "Response is {} bytes with no Content-Encoding header.",
                    page.html.len()
                ),
                remediation: Some(
                    "Enable Brotli (br) or gzip compression at your CDN or web server.".into(),
                ),
                evidence: serde_json::json!({ "html_bytes": page.html.len() }),
            });
        }

        let acao = header_values(page, "access-control-allow-origin");
        let acac = header_values(page, "access-control-allow-credentials");
        if acao.iter().any(|v| v.trim() == "*")
            && acac.iter().any(|v| v.eq_ignore_ascii_case("true"))
        {
            diags.push(Diagnostic {
                rule_id: "http.cors_wildcard_credentials".into(),
                domain: DiagnosticDomain::HttpTls,
                severity: Severity::Error,
                scope: FindingScope::SiteWideConfig,
                level: ObservationLevel::Network,
                maturity: StandardMaturity::Established,
                url: page.final_url.clone(),
                template_id: tid.clone(),
                title: "Invalid CORS: wildcard origin with Allow-Credentials: true".into(),
                message: "Browsers reject Access-Control-Allow-Origin: * combined with Access-Control-Allow-Credentials: true.".into(),
                remediation: Some("Echo a specific allowlisted origin when credentials are required.".into()),
                evidence: serde_json::json!({ "acao": acao, "acac": acac }),
            });
        }
    }

    // TLS certificate diagnostics
    if let Some(tls) = &page.tls {
        if tls.days_remaining < 0 {
            diags.push(Diagnostic {
                rule_id: "tls.cert_expired".into(),
                domain: DiagnosticDomain::HttpTls,
                severity: Severity::Error,
                scope: FindingScope::SiteWideConfig,
                level: ObservationLevel::Network,
                maturity: StandardMaturity::Established,
                url: page.final_url.clone(),
                template_id: None,
                title: "TLS certificate has expired".into(),
                message: format!(
                    "Certificate for '{}' expired on {} ({} days ago).",
                    tls.subject, tls.not_after, -tls.days_remaining
                ),
                remediation: Some("Renew and deploy a valid TLS certificate immediately.".into()),
                evidence: serde_json::json!(tls),
            });
        } else if tls.days_remaining <= 14 {
            diags.push(Diagnostic {
                rule_id: "tls.cert_expiring_soon".into(),
                domain: DiagnosticDomain::HttpTls,
                severity: Severity::Warning,
                scope: FindingScope::SiteWideConfig,
                level: ObservationLevel::Network,
                maturity: StandardMaturity::Established,
                url: page.final_url.clone(),
                template_id: None,
                title: format!("TLS certificate expires in {} day(s)", tls.days_remaining),
                message: format!(
                    "Certificate issued by '{}' expires on {}.",
                    tls.issuer, tls.not_after
                ),
                remediation: Some(
                    "Verify automated certificate renewal (ACM / ACME) before expiration.".into(),
                ),
                evidence: serde_json::json!(tls),
            });
        }
        if !tls.hostname_matches {
            diags.push(Diagnostic {
                rule_id: "tls.hostname_mismatch".into(),
                domain: DiagnosticDomain::HttpTls,
                severity: Severity::Error,
                scope: FindingScope::SiteWideConfig,
                level: ObservationLevel::Network,
                maturity: StandardMaturity::Established,
                url: page.final_url.clone(),
                template_id: None,
                title: "TLS certificate SANs do not match hostname".into(),
                message: format!("Certificate SANs ({}) do not cover '{}'.", tls.sans.join(", "), page.final_url),
                remediation: Some("Issue a certificate including the target hostname in Subject Alternative Names.".into()),
                evidence: serde_json::json!(tls),
            });
        }
    }

    diags
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::html::extract_html;
    use std::collections::BTreeMap;

    fn make_page(content_encoding: Option<&str>, body_len: usize) -> PageEvidence {
        let mut headers = BTreeMap::new();
        headers.insert(
            "content-type".into(),
            vec!["text/html; charset=utf-8".into()],
        );
        if let Some(enc) = content_encoding {
            headers.insert("content-encoding".into(), vec![enc.into()]);
        }
        let html = format!(
            "<!doctype html><html><body>{}</body></html>",
            "a".repeat(body_len)
        );
        PageEvidence {
            url: "https://example.com/".into(),
            final_url: "https://example.com/".into(),
            status: 200,
            headers,
            redirect_chain: vec![],
            html,
            fetch_duration_ms: 10,
            depth: 0,
            image_probes: BTreeMap::new(),
            tls: None,
            rendered: None,
        }
    }

    #[test]
    fn uncompressed_html_respects_content_encoding() {
        for enc in ["gzip", "br", "deflate", "zstd", "gzip, br"] {
            let page = make_page(Some(enc), 4000);
            let extracted = extract_html(&page.final_url, &page.html);
            let diags = analyze_http_and_tls(&page, &extracted);
            assert!(
                !diags.iter().any(|d| d.rule_id == "http.uncompressed_html"),
                "unexpected http.uncompressed_html for Content-Encoding: {enc}"
            );
        }

        for enc in [None, Some("identity")] {
            let page = make_page(enc, 4000);
            let extracted = extract_html(&page.final_url, &page.html);
            let diags = analyze_http_and_tls(&page, &extracted);
            assert!(
                diags.iter().any(|d| d.rule_id == "http.uncompressed_html"),
                "expected http.uncompressed_html for Content-Encoding: {enc:?}"
            );
        }
    }
}
