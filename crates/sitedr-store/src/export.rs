use sitedr_core::{Severity, SiteAuditReport};

pub fn export_markdown(report: &SiteAuditReport) -> String {
    let mut out = String::new();
    out.push_str(&format!(
        "# Site Doctor Audit Report: {}\n\n",
        report.seed_url
    ));
    out.push_str(&format!(
        "- **Run ID**: `{}`\n- **Generated**: {}\n- **Pages Analyzed**: {} ({} browser-rendered)\n- **Errors / Warnings**: {} / {}\n\n",
        report.run_id,
        report.generated_at,
        report.summary.pages_analyzed,
        report.summary.rendered_pages,
        report.summary.total_errors,
        report.summary.total_warnings
    ));

    out.push_str("## Domain Summary\n\n");
    out.push_str("| Domain | Actionable Findings |\n| :--- | :---: |\n");
    out.push_str(&format!(
        "| Discovery | {} |\n",
        report.summary.discovery_issues
    ));
    out.push_str(&format!(
        "| Compatibility | {} |\n",
        report.summary.compatibility_issues
    ));
    out.push_str(&format!("| Social | {} |\n", report.summary.social_issues));
    out.push_str(&format!("| Search | {} |\n", report.summary.search_issues));
    out.push_str(&format!(
        "| Robots & AI | {} |\n",
        report.summary.robots_ai_issues
    ));
    out.push_str(&format!(
        "| Privacy & Security | {} |\n",
        report.summary.privacy_security_issues
    ));
    out.push_str(&format!(
        "| HTTP & TLS | {} |\n\n",
        report.summary.http_tls_issues
    ));

    out.push_str("## Grouped Findings (Root-Cause Scope)\n\n");
    for g in &report.finding_groups {
        out.push_str(&format!(
            "### [{:?}] {} (`{}` · {:?})\n\n",
            g.severity, g.title, g.rule_id, g.scope
        ));
        out.push_str(&format!("{}\n\n", g.summary));
        out.push_str(&format!(
            "- **Affected**: {} / {} · **Representative**: `{}`\n",
            g.affected_count, g.total_in_scope, g.representative_url
        ));
        if let Some(rem) = &g.remediation {
            out.push_str(&format!("- **Suggested Fix**: {rem}\n"));
        }
        out.push('\n');
    }

    out
}

pub fn export_sarif(report: &SiteAuditReport) -> serde_json::Value {
    let results: Vec<serde_json::Value> = report
        .finding_groups
        .iter()
        .map(|g| {
            let level = match g.severity {
                Severity::Error => "error",
                Severity::Warning => "warning",
                Severity::Info | Severity::Pass => "note",
            };
            serde_json::json!({
                "ruleId": g.rule_id,
                "level": level,
                "message": { "text": g.summary },
                "locations": [{
                    "physicalLocation": {
                        "artifactLocation": { "uri": g.representative_url }
                    }
                }],
                "properties": {
                    "scope": g.scope,
                    "domain": g.domain,
                    "affectedCount": g.affected_count,
                    "remediation": g.remediation
                }
            })
        })
        .collect();

    serde_json::json!({
        "$schema": "https://json.schemastore.org/sarif-2.1.0.json",
        "version": "2.1.0",
        "runs": [{
            "tool": {
                "driver": {
                    "name": "Site Doctor",
                    "version": env!("CARGO_PKG_VERSION"),
                    "informationUri": "https://sitedr.cognotik.com"
                }
            },
            "results": results
        }]
    })
}

pub fn export_html(report: &SiteAuditReport) -> String {
    let md = export_markdown(report);
    let escaped = md
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;");
    format!(
        r#"<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Site Doctor Report — {seed}</title>
  <style>
    body {{ font-family: system-ui, -apple-system, sans-serif; max-width: 960px; margin: 2rem auto; padding: 0 1.25rem; background: #0f172a; color: #e2e8f0; line-height: 1.6; }}
    pre {{ white-space: pre-wrap; background: #1e293b; padding: 1.25rem; border-radius: 10px; border: 1px solid #334155; }}
  </style>
</head>
<body>
  <pre>{escaped}</pre>
</body>
</html>"#,
        seed = report.seed_url
    )
}
