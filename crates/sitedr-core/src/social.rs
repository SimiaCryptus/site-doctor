use crate::html::resolve_url;
use crate::model::{
    Diagnostic, DiagnosticDomain, ExtractedHtml, FindingScope, ImageProbe, ObservationLevel,
    PageEvidence, Severity, SocialCardPreview, SocialPreviewSet, StandardMaturity,
};
use url::Url;

const SIMULATED_DISCLAIMER: &str =
    "Simulated preview from parsed metadata; live platforms may cache, crop, or proxy images differently.";

pub fn build_social_previews(
    page: &PageEvidence,
    extracted: &ExtractedHtml,
) -> (SocialPreviewSet, Vec<Diagnostic>) {
    let mut diagnostics = Vec::new();
    let base_url = Url::parse(&page.final_url)
        .or_else(|_| Url::parse(&page.url))
        .ok();
    let display_host = base_url
        .as_ref()
        .and_then(|u| u.host_str())
        .unwrap_or("example.com")
        .to_string();

    let og_title = first_tag(&extracted.og_tags, "og:title");
    let og_desc = first_tag(&extracted.og_tags, "og:description");
    let og_image_raw = first_tag(&extracted.og_tags, "og:image:secure_url")
        .or_else(|| first_tag(&extracted.og_tags, "og:image"));
    let og_image_alt = first_tag(&extracted.og_tags, "og:image:alt");
    let og_url = first_tag(&extracted.og_tags, "og:url");

    let tw_card = first_tag(&extracted.twitter_tags, "twitter:card");
    let tw_title = first_tag(&extracted.twitter_tags, "twitter:title");
    let tw_desc = first_tag(&extracted.twitter_tags, "twitter:description");
    let tw_image_raw = first_tag(&extracted.twitter_tags, "twitter:image")
        .or_else(|| first_tag(&extracted.twitter_tags, "twitter:image:src"));

    let html_title = extracted.title.clone();
    let meta_desc = extracted.description.clone();
    let first_h1 = extracted.h1s.first().cloned();

    // Flag relative og:image URLs
    if let Some(raw_img) = &og_image_raw {
        if !raw_img.starts_with("http://") && !raw_img.starts_with("https://") {
            diagnostics.push(Diagnostic {
                rule_id: "social.og_image_relative".into(),
                domain: DiagnosticDomain::Social,
                severity: Severity::Warning,
                scope: FindingScope::PageSpecific,
                level: ObservationLevel::Static,
                maturity: StandardMaturity::Established,
                url: page.final_url.clone(),
                template_id: Some(extracted.template_id.clone()),
                title: "Open Graph image uses a relative URL".into(),
                message: format!(
                    "og:image is '{}' — several social crawlers (LinkedIn, Facebook, Slack) require absolute https:// URLs.",
                    raw_img
                ),
                remediation: Some("Use a full absolute https:// URL in <meta property=\"og:image\">.".into()),
                evidence: serde_json::json!({ "og_image": raw_img }),
            });
        }
    }

    // Check duplicate OG tags
    for (k, vals) in &extracted.og_tags {
        if vals.len() > 1 && matches!(k.as_str(), "og:title" | "og:description" | "og:url") {
            diagnostics.push(Diagnostic {
                rule_id: "social.duplicate_og_tag".into(),
                domain: DiagnosticDomain::Social,
                severity: Severity::Warning,
                scope: FindingScope::PageSpecific,
                level: ObservationLevel::Static,
                maturity: StandardMaturity::Established,
                url: page.final_url.clone(),
                template_id: Some(extracted.template_id.clone()),
                title: format!("Duplicate {k} meta tag"),
                message: format!(
                    "Found {} declarations of {k}; platforms may pick different values.",
                    vals.len()
                ),
                remediation: Some(format!(
                    "Keep a single canonical <meta property=\"{k}\"> tag in <head>."
                )),
                evidence: serde_json::json!({ "tag": k, "values": vals }),
            });
        }
    }

    // Check og:url vs canonical conflict
    if let (Some(ou), Some(can)) = (&og_url, extracted.canonicals.first()) {
        let resolved_can = resolve_url(base_url.as_ref(), can);
        if ou.trim_end_matches('/') != resolved_can.trim_end_matches('/') {
            diagnostics.push(Diagnostic {
                rule_id: "social.og_url_canonical_mismatch".into(),
                domain: DiagnosticDomain::Social,
                severity: Severity::Warning,
                scope: FindingScope::PageSpecific,
                level: ObservationLevel::Static,
                maturity: StandardMaturity::Established,
                url: page.final_url.clone(),
                template_id: Some(extracted.template_id.clone()),
                title: "og:url disagrees with canonical URL".into(),
                message: format!(
                    "og:url ('{ou}') differs from <link rel=\"canonical\"> ('{resolved_can}')."
                ),
                remediation: Some(
                    "Align og:url with the page's canonical URL so social shares consolidate."
                        .into(),
                ),
                evidence: serde_json::json!({ "og_url": ou, "canonical": resolved_can }),
            });
        }
    }

    let og_image = og_image_raw
        .as_deref()
        .map(|s| resolve_url(base_url.as_ref(), s));
    let tw_image = tw_image_raw
        .as_deref()
        .map(|s| resolve_url(base_url.as_ref(), s))
        .or_else(|| og_image.clone());

    let probe_for = |u: &Option<String>| -> Option<ImageProbe> {
        u.as_ref()
            .and_then(|url| page.image_probes.get(url).cloned())
    };

    // Missing essential social tags diagnostics
    let mut missing_tags = Vec::new();
    if og_title.is_none() {
        missing_tags.push("og:title".to_string());
    }
    if og_desc.is_none() {
        missing_tags.push("og:description".to_string());
    }
    if og_image.is_none() {
        missing_tags.push("og:image".to_string());
        diagnostics.push(Diagnostic {
            rule_id: "social.missing_og_image".into(),
            domain: DiagnosticDomain::Social,
            severity: Severity::Warning,
            scope: FindingScope::PageSpecific,
            level: ObservationLevel::Static,
            maturity: StandardMaturity::Established,
            url: page.final_url.clone(),
            template_id: Some(extracted.template_id.clone()),
            title: "Missing social preview image (og:image)".into(),
            message: "No og:image or twitter:image found; links shared on social platforms will render as plain text or low-engagement fallbacks.".into(),
            remediation: Some("Add a 1200×630 (1.91:1) PNG/JPG image via <meta property=\"og:image\" content=\"https://...\">.".into()),
            evidence: serde_json::json!({ "missing": "og:image" }),
        });
    } else if og_image_alt.is_none() {
        missing_tags.push("og:image:alt".to_string());
    }
    if tw_card.is_none() {
        missing_tags.push("twitter:card".to_string());
    }

    // Validate probed image dimensions / size / status
    if let Some(probe) = probe_for(&og_image) {
        if probe.status >= 400 || probe.status == 0 {
            diagnostics.push(Diagnostic {
                rule_id: "social.og_image_unreachable".into(),
                domain: DiagnosticDomain::Social,
                severity: Severity::Error,
                scope: FindingScope::PageSpecific,
                level: ObservationLevel::Network,
                maturity: StandardMaturity::Established,
                url: page.final_url.clone(),
                template_id: Some(extracted.template_id.clone()),
                title: "Open Graph image is unreachable".into(),
                message: format!("Fetching '{}' returned HTTP {} ({:?}).", probe.url, probe.status, probe.error),
                remediation: Some("Ensure the og:image URL returns HTTP 200 and is publicly accessible without auth.".into()),
                evidence: serde_json::json!(probe),
            });
        } else {
            if let Some(bytes) = probe.byte_size {
                if bytes > 1_000_000 {
                    diagnostics.push(Diagnostic {
                        rule_id: "social.og_image_oversized".into(),
                        domain: DiagnosticDomain::Social,
                        severity: Severity::Warning,
                        scope: FindingScope::PageSpecific,
                        level: ObservationLevel::Network,
                        maturity: StandardMaturity::Heuristic,
                        url: page.final_url.clone(),
                        template_id: Some(extracted.template_id.clone()),
                        title: "Social preview image exceeds 1 MB Slack/Discord threshold".into(),
                        message: format!(
                            "og:image is {:.2} MB; Slack and Discord proxy fetchers may time out or drop unfurls above 1 MB.",
                            (bytes as f64) / 1_000_000.0
                        ),
                        remediation: Some("Compress the social card image under 1 MB (recommended 1200×630 JPG or optimized PNG).".into()),
                        evidence: serde_json::json!(probe),
                    });
                }
            }
            if let (Some(w), Some(h)) = (probe.width, probe.height) {
                if w < 600 || h < 315 {
                    diagnostics.push(Diagnostic {
                        rule_id: "social.og_image_small".into(),
                        domain: DiagnosticDomain::Social,
                        severity: Severity::Warning,
                        scope: FindingScope::PageSpecific,
                        level: ObservationLevel::Network,
                        maturity: StandardMaturity::Established,
                        url: page.final_url.clone(),
                        template_id: Some(extracted.template_id.clone()),
                        title: "Social preview image is smaller than recommended 1200×630".into(),
                        message: format!("og:image dimensions are {w}×{h} px (minimum 600×315 px for large cards)."),
                        remediation: Some("Export a 1200×630 px (1.91:1) image for crisp previews across all platforms.".into()),
                        evidence: serde_json::json!(probe),
                    });
                }
            }
        }
    }

    // Build platform cards
    let (base_title, base_title_src) = resolve_chain(&[
        ("og:title", og_title.as_deref()),
        ("<title>", html_title.as_deref()),
        ("<h1>", first_h1.as_deref()),
    ]);
    let (base_desc, base_desc_src) = resolve_chain(&[
        ("og:description", og_desc.as_deref()),
        ("meta[name=description]", meta_desc.as_deref()),
    ]);

    let (x_title, x_title_src) = resolve_chain(&[
        ("twitter:title", tw_title.as_deref()),
        ("og:title", og_title.as_deref()),
        ("<title>", html_title.as_deref()),
        ("<h1>", first_h1.as_deref()),
    ]);
    let (x_desc, x_desc_src) = resolve_chain(&[
        ("twitter:description", tw_desc.as_deref()),
        ("og:description", og_desc.as_deref()),
        ("meta[name=description]", meta_desc.as_deref()),
    ]);

    let x_card_type = tw_card.clone().unwrap_or_else(|| {
        if tw_image.is_some() {
            "summary_large_image (inferred)".to_string()
        } else {
            "summary (inferred)".to_string()
        }
    });

    let og_probe = probe_for(&og_image);
    let tw_probe = probe_for(&tw_image);

    // Google Search (SERP) resolution: prefers <title> and meta[name=description]
    let (google_title, google_title_src) = resolve_chain(&[
        ("<title>", html_title.as_deref()),
        ("og:title", og_title.as_deref()),
        ("<h1>", first_h1.as_deref()),
    ]);
    let (google_desc, google_desc_src) = resolve_chain(&[
        ("meta[name=description]", meta_desc.as_deref()),
        ("og:description", og_desc.as_deref()),
    ]);
    let google_breadcrumb = format_google_breadcrumb(base_url.as_ref(), &display_host);
    let mut google_card = build_card(
        "Google Search",
        "serp_snippet",
        &google_title,
        &google_title_src,
        &google_desc,
        &google_desc_src,
        og_image.clone(),
        og_image.as_ref().map(|_| "og:image"),
        &google_breadcrumb,
        None,
        60,
        160,
        og_probe.clone(),
    );
    if extracted
        .meta_robots
        .iter()
        .any(|r| r.to_ascii_lowercase().contains("noindex"))
    {
        google_card
            .warnings
            .push("Page has noindex directive — excluded from Google Search results.".into());
    }

    let cards = vec![
        build_card(
            "X / Twitter",
            &x_card_type,
            &x_title,
            &x_title_src,
            &x_desc,
            &x_desc_src,
            tw_image.clone(),
            if tw_image_raw.is_some() {
                Some("twitter:image")
            } else if og_image.is_some() {
                Some("og:image (fallback)")
            } else {
                None
            },
            &display_host,
            None,
            70,
            200,
            tw_probe,
        ),
        build_card(
            "Open Graph / Facebook",
            "large_link_card",
            &base_title,
            &base_title_src,
            &base_desc,
            &base_desc_src,
            og_image.clone(),
            og_image.as_ref().map(|_| "og:image"),
            &display_host.to_uppercase(),
            None,
            88,
            200,
            og_probe.clone(),
        ),
        build_card(
            "LinkedIn",
            "feed_preview",
            &base_title,
            &base_title_src,
            &base_desc,
            &base_desc_src,
            og_image.clone(),
            og_image.as_ref().map(|_| "og:image"),
            &display_host,
            None,
            100,
            160,
            og_probe.clone(),
        ),
        build_card(
            "Discord",
            "rich_embed",
            &base_title,
            &base_title_src,
            &base_desc,
            &base_desc_src,
            og_image.clone(),
            og_image.as_ref().map(|_| "og:image"),
            &display_host,
            extracted
                .theme_color
                .clone()
                .or_else(|| Some("#5865F2".into())),
            256,
            300,
            og_probe.clone(),
        ),
        build_card(
            "Slack",
            "unfurl",
            &base_title,
            &base_title_src,
            &base_desc,
            &base_desc_src,
            og_image.clone(),
            og_image.as_ref().map(|_| "og:image"),
            &display_host,
            extracted.theme_color.clone(),
            120,
            240,
            og_probe,
        ),
        google_card,
    ];

    let suggested_html_snippet = build_suggested_snippet(
        &page.final_url,
        &base_title,
        &base_desc,
        og_image.as_deref(),
    );

    (
        SocialPreviewSet {
            cards,
            missing_tags,
            suggested_html_snippet,
        },
        diagnostics,
    )
}

#[allow(clippy::too_many_arguments)]
fn build_card(
    platform: &str,
    card_type: &str,
    title: &str,
    title_src: &str,
    desc: &str,
    desc_src: &str,
    image_url: Option<String>,
    image_src: Option<&str>,
    display_url: &str,
    accent_color: Option<String>,
    title_limit: usize,
    desc_limit: usize,
    image_probe: Option<ImageProbe>,
) -> SocialCardPreview {
    let mut warnings = Vec::new();
    let title_truncated = title.chars().count() > title_limit;
    let description_truncated = desc.chars().count() > desc_limit;
    if title.is_empty() {
        warnings.push("No title resolved for this platform.".into());
    } else if title_truncated {
        warnings.push(format!(
            "Title ({} chars) likely truncates past ~{title_limit} chars.",
            title.chars().count()
        ));
    }
    if desc.is_empty() {
        warnings.push("No description resolved for this platform.".into());
    } else if description_truncated {
        warnings.push(format!(
            "Description ({} chars) likely truncates past ~{desc_limit} chars.",
            desc.chars().count()
        ));
    }
    if image_url.is_none() {
        if platform != "Google Search" {
            warnings.push("No preview image; card will degrade to text-only.".into());
        }
    } else if let Some(ref p) = image_probe {
        if let Some(bytes) = p.byte_size {
            if matches!(platform, "Slack" | "Discord") && bytes > 1_000_000 {
                warnings.push("Image exceeds 1 MB proxy limit for reliable unfurling.".into());
            }
        }
    }

    SocialCardPreview {
        platform: platform.to_string(),
        card_type: card_type.to_string(),
        title: title.to_string(),
        description: desc.to_string(),
        image_url,
        display_url: display_url.to_string(),
        accent_color,
        title_source: title_src.to_string(),
        description_source: desc_src.to_string(),
        image_source: image_src.map(|s| s.to_string()),
        title_truncated,
        description_truncated,
        image_probe,
        warnings,
        simulated_disclaimer: SIMULATED_DISCLAIMER.to_string(),
    }
}

fn format_google_breadcrumb(base_url: Option<&Url>, fallback_host: &str) -> String {
    let Some(u) = base_url else {
        return format!("https://{fallback_host}");
    };
    let origin = format!("{}://{}", u.scheme(), u.host_str().unwrap_or(fallback_host));
    let segments: Vec<&str> = u
        .path()
        .split('/')
        .filter(|s| !s.is_empty() && *s != "index.html")
        .take(4)
        .collect();
    if segments.is_empty() {
        origin
    } else {
        format!("{origin} › {}", segments.join(" › "))
    }
}

fn first_tag(map: &std::collections::BTreeMap<String, Vec<String>>, key: &str) -> Option<String> {
    map.get(key)
        .and_then(|v| v.first())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

fn resolve_chain(candidates: &[(&str, Option<&str>)]) -> (String, String) {
    for (src, val) in candidates {
        if let Some(v) = val {
            if !v.trim().is_empty() {
                return (v.trim().to_string(), (*src).to_string());
            }
        }
    }
    (String::new(), "none".to_string())
}

fn build_suggested_snippet(url: &str, title: &str, desc: &str, og_image: Option<&str>) -> String {
    let safe_title = if title.is_empty() {
        "Page Title"
    } else {
        title
    };
    let safe_desc = if desc.is_empty() {
        "Concise summary of this page (110–160 characters)."
    } else {
        desc
    };
    let safe_img = og_image.unwrap_or("https://example.com/og-image.png");
    format!(
        r#"<meta property="og:type" content="website" />
<meta property="og:url" content="{url}" />
<meta property="og:title" content="{safe_title}" />
<meta property="og:description" content="{safe_desc}" />
<meta property="og:image" content="{safe_img}" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta property="og:image:alt" content="{safe_title}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="{safe_title}" />
<meta name="twitter:description" content="{safe_desc}" />
<meta name="twitter:image" content="{safe_img}" />"#
    )
}
