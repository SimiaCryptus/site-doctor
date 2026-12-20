use crate::model::{
    ExtractedHtml, LlmsTxtReport, ObserverPersona, ObserverView, PageEvidence, RobotsReport,
    SocialPreviewSet,
};
use crate::robots::evaluate_robots;
use std::collections::BTreeSet;

/// Builds the 5 External Observer Simulator projections over shared evidence.
pub fn build_observer_views(
    page: &PageEvidence,
    extracted: &ExtractedHtml,
    social: &SocialPreviewSet,
    robots: Option<&RobotsReport>,
    llms: Option<&LlmsTxtReport>,
) -> Vec<ObserverView> {
    vec![
        search_engine_view(page, extracted, robots),
        social_platform_view(page, social, robots),
        ai_crawler_view(page, extracted, robots, llms),
        privacy_inspector_view(page, extracted),
        ordinary_visitor_view(page, extracted),
    ]
}

fn search_engine_view(
    page: &PageEvidence,
    extracted: &ExtractedHtml,
    robots: Option<&RobotsReport>,
) -> ObserverView {
    let rob_allowed = robots
        .map(|r| evaluate_robots(r, "Googlebot", &page.final_url).allowed)
        .unwrap_or(true);
    let has_noindex = extracted
        .meta_robots
        .iter()
        .any(|r| r.to_ascii_lowercase().contains("noindex"));
    let verdict = if !rob_allowed {
        "Blocked by robots.txt for Googlebot".to_string()
    } else if has_noindex {
        "Crawlable, but marked noindex".to_string()
    } else if page.status >= 400 {
        format!("Not indexable (HTTP {})", page.status)
    } else {
        "Indexable".to_string()
    };

    let schema_types: Vec<String> = extracted
        .structured_data
        .iter()
        .flat_map(|b| b.schema_types.iter().cloned())
        .collect();

    ObserverView {
        persona: ObserverPersona::SearchEngine,
        label: "Search Engine".into(),
        agent_name: "Googlebot / Bingbot".into(),
        verdict,
        highlights: vec![
            (
                "SERP Title".into(),
                extracted
                    .title
                    .clone()
                    .unwrap_or_else(|| "(missing <title>)".into()),
            ),
            (
                "SERP Snippet".into(),
                extracted
                    .description
                    .clone()
                    .unwrap_or_else(|| "(auto-synthesized from body text)".into()),
            ),
            (
                "Canonical".into(),
                extracted
                    .canonicals
                    .first()
                    .cloned()
                    .unwrap_or_else(|| "(implicit self)".into()),
            ),
            (
                "Structured Data".into(),
                if schema_types.is_empty() {
                    "None detected".into()
                } else {
                    schema_types.join(", ")
                },
            ),
        ],
        notes: vec![
            format!(
                "Internal links discovered: {}",
                extracted.links.iter().filter(|l| l.is_internal).count()
            ),
            format!(
                "External links discovered: {}",
                extracted.links.iter().filter(|l| !l.is_internal).count()
            ),
        ],
        content_preview: None,
    }
}

fn social_platform_view(
    page: &PageEvidence,
    social: &SocialPreviewSet,
    robots: Option<&RobotsReport>,
) -> ObserverView {
    let tw_allowed = robots
        .map(|r| evaluate_robots(r, "Twitterbot", &page.final_url).allowed)
        .unwrap_or(true);
    let has_image = social
        .cards
        .first()
        .and_then(|c| c.image_url.as_ref())
        .is_some();
    let verdict = if !tw_allowed {
        "Social preview bots blocked by robots.txt".into()
    } else if has_image && social.missing_tags.is_empty() {
        "Rich social cards ready across all 5 platforms".into()
    } else if has_image {
        format!(
            "Rich card with {} optional tag(s) missing",
            social.missing_tags.len()
        )
    } else {
        "Degrades to text-only link card (no og:image)".into()
    };

    let primary = social.cards.first();
    ObserverView {
        persona: ObserverPersona::SocialPlatform,
        label: "Social Platform".into(),
        agent_name: "Twitterbot / facebookexternalhit / Discordbot / Slackbot".into(),
        verdict,
        highlights: vec![
            (
                "Resolved Title".into(),
                primary.map(|c| c.title.clone()).unwrap_or_default(),
            ),
            (
                "Resolved Image".into(),
                primary
                    .and_then(|c| c.image_url.clone())
                    .unwrap_or_else(|| "(none)".into()),
            ),
            (
                "Missing Tags".into(),
                if social.missing_tags.is_empty() {
                    "None".into()
                } else {
                    social.missing_tags.join(", ")
                },
            ),
        ],
        notes: vec![
            "Previews are simulated from page metadata; platforms cache unfurls independently."
                .into(),
        ],
        content_preview: None,
    }
}

fn ai_crawler_view(
    page: &PageEvidence,
    extracted: &ExtractedHtml,
    robots: Option<&RobotsReport>,
    llms: Option<&LlmsTxtReport>,
) -> ObserverView {
    let train_allowed = robots
        .map(|r| evaluate_robots(r, "GPTBot", &page.final_url).allowed)
        .unwrap_or(true);
    let search_allowed = robots
        .map(|r| evaluate_robots(r, "OAI-SearchBot", &page.final_url).allowed)
        .unwrap_or(true);

    let verdict = match (train_allowed, search_allowed) {
        (true, true) => "Allowed for both AI training & AI search".into(),
        (false, true) => "Training blocked (GPTBot); AI search allowed (OAI-SearchBot)".into(),
        (false, false) => "Disallowed for AI training & AI search crawlers".into(),
        (true, false) => "Training allowed, AI search blocked (unusual policy)".into(),
    };

    let llms_status = match llms {
        Some(l) if l.present => format!(
            "Present (~{} tokens, {} links)",
            l.estimated_tokens,
            l.links.len()
        ),
        _ => "Not present (emerging convention)".into(),
    };

    ObserverView {
        persona: ObserverPersona::AiCrawler,
        label: "AI Crawler".into(),
        agent_name: "GPTBot / OAI-SearchBot / ClaudeBot / PerplexityBot".into(),
        verdict,
        highlights: vec![
            ("/llms.txt".into(), llms_status),
            (
                "Text / HTML Ratio".into(),
                format!(
                    "{:.1}% ({} text bytes / {} HTML bytes)",
                    extracted.text_to_html_ratio * 100.0,
                    extracted.text_bytes,
                    extracted.html_bytes
                ),
            ),
            (
                "Semantic Landmarks".into(),
                if extracted.landmarks.is_empty() {
                    "None".into()
                } else {
                    extracted.landmarks.join(", ")
                },
            ),
            (
                "Markdown Alternates".into(),
                if extracted.markdown_alternates.is_empty() {
                    "None".into()
                } else {
                    extracted.markdown_alternates.join(", ")
                },
            ),
        ],
        notes: vec![
            "robots.txt expresses crawl preferences, not cryptographic authorization.".into(),
        ],
        content_preview: Some(extracted.clean_text_preview.clone()),
    }
}

fn privacy_inspector_view(page: &PageEvidence, extracted: &ExtractedHtml) -> ObserverView {
    let third_party: BTreeSet<String> = extracted
        .resources
        .iter()
        .filter(|r| r.is_third_party)
        .filter_map(|r| r.etld_plus_one.clone())
        .collect();
    let trackers: BTreeSet<String> = extracted
        .resources
        .iter()
        .filter_map(|r| match (&r.vendor, &r.category) {
            (Some(v), Some(c))
                if matches!(
                    c.as_str(),
                    "analytics" | "advertising" | "tag_manager" | "session_replay"
                ) =>
            {
                Some(v.clone())
            }
            _ => None,
        })
        .collect();

    let runtime_cookies = page
        .rendered
        .as_ref()
        .map(|r| r.runtime_cookies.len())
        .unwrap_or(0);

    let verdict = if trackers.is_empty() && runtime_cookies == 0 {
        "Minimal third-party tracking surface detected".into()
    } else {
        format!(
            "{} third-party domain(s), {} known tracker(s) referenced",
            third_party.len(),
            trackers.len()
        )
    };

    ObserverView {
        persona: ObserverPersona::PrivacyInspector,
        label: "Privacy Inspector".into(),
        agent_name: "Static & Runtime Exposure Auditor".into(),
        verdict,
        highlights: vec![
            (
                "3P Domains (Static)".into(),
                if third_party.is_empty() {
                    "None".into()
                } else {
                    third_party.into_iter().collect::<Vec<_>>().join(", ")
                },
            ),
            (
                "Known Trackers".into(),
                if trackers.is_empty() {
                    "None detected".into()
                } else {
                    trackers.into_iter().collect::<Vec<_>>().join(", ")
                },
            ),
            (
                "Runtime Cookies".into(),
                if page.rendered.is_some() {
                    format!("{runtime_cookies} observed")
                } else {
                    "Requires Level 2 browser audit".into()
                },
            ),
        ],
        notes: vec![
            "Static HTML inspection identifies declared third-party references; it does not prove runtime execution or legal compliance.".into(),
        ],
        content_preview: None,
    }
}

fn ordinary_visitor_view(page: &PageEvidence, extracted: &ExtractedHtml) -> ObserverView {
    let mobile_status = match &page.rendered {
        Some(r) if r.scroll_width > r.client_width + 1 => format!(
            "Horizontal overflow (+{}px at {}px viewport)",
            r.scroll_width - r.client_width,
            r.client_width
        ),
        Some(r) => format!(
            "Fits cleanly in {} ({}px)",
            r.viewport_label, r.client_width
        ),
        None => {
            if extracted.viewport.is_some() {
                "Viewport meta present (run local browser audit for layout check)".into()
            } else {
                "Missing mobile viewport meta tag".into()
            }
        }
    };

    let tls_status = match &page.tls {
        Some(t) => format!(
            "{} · expires in {}d ({})",
            t.protocol, t.days_remaining, t.issuer
        ),
        None => {
            if page.final_url.starts_with("https://") {
                "HTTPS (certificate details available in native mode)".into()
            } else {
                "Unencrypted HTTP".into()
            }
        }
    };

    ObserverView {
        persona: ObserverPersona::OrdinaryVisitor,
        label: "Ordinary Visitor".into(),
        agent_name: "Mobile & Desktop Browser".into(),
        verdict: mobile_status.clone(),
        highlights: vec![
            ("Mobile Layout".into(), mobile_status),
            ("Transport / TLS".into(), tls_status),
            (
                "Redirects".into(),
                if page.redirect_chain.is_empty() {
                    "Direct (0 hops)".into()
                } else {
                    format!("{} hop(s)", page.redirect_chain.len())
                },
            ),
            (
                "Images Missing Alt".into(),
                format!(
                    "{} of {}",
                    extracted.images_missing_alt, extracted.image_count
                ),
            ),
        ],
        notes: vec![format!(
            "Document language: {}",
            extracted.lang.as_deref().unwrap_or("unspecified")
        )],
        content_preview: None,
    }
}
