use crate::model::{
    AiAgentsReport, CrawlerCategory, CrawlerPolicyEntry, Diagnostic, DiagnosticDomain,
    FindingScope, LlmsTxtLink, LlmsTxtReport, ObservationLevel, RobotsReport, Severity,
    StandardMaturity,
};
use crate::robots::evaluate_robots;
use regex::Regex;
use std::sync::OnceLock;

struct KnownCrawler {
    agent: &'static str,
    operator: &'static str,
    category: CrawlerCategory,
    description: &'static str,
}

const KNOWN_CRAWLERS: &[KnownCrawler] = &[
    KnownCrawler {
        agent: "GPTBot",
        operator: "OpenAI",
        category: CrawlerCategory::AiTraining,
        description: "Crawls public pages for OpenAI foundation model training.",
    },
    KnownCrawler {
        agent: "OAI-SearchBot",
        operator: "OpenAI",
        category: CrawlerCategory::AiSearch,
        description: "Indexes pages for ChatGPT Search answers and citations.",
    },
    KnownCrawler {
        agent: "ChatGPT-User",
        operator: "OpenAI",
        category: CrawlerCategory::AiUserFetcher,
        description: "User-triggered fetcher retrieving a URL requested directly in chat.",
    },
    KnownCrawler {
        agent: "ClaudeBot",
        operator: "Anthropic",
        category: CrawlerCategory::AiTraining,
        description: "Crawls public pages for Anthropic AI model training.",
    },
    KnownCrawler {
        agent: "Claude-SearchBot",
        operator: "Anthropic",
        category: CrawlerCategory::AiSearch,
        description: "Indexes content for Claude web search and grounding.",
    },
    KnownCrawler {
        agent: "Claude-User",
        operator: "Anthropic",
        category: CrawlerCategory::AiUserFetcher,
        description: "User-triggered live fetcher when a user asks Claude to inspect a URL.",
    },
    KnownCrawler {
        agent: "PerplexityBot",
        operator: "Perplexity",
        category: CrawlerCategory::AiSearch,
        description: "Crawls pages to build Perplexity AI search indexes and citations.",
    },
    KnownCrawler {
        agent: "Google-Extended",
        operator: "Google",
        category: CrawlerCategory::AiTraining,
        description: "Opt-out token for Gemini model training (does not affect Google Search).",
    },
    KnownCrawler {
        agent: "Applebot-Extended",
        operator: "Apple",
        category: CrawlerCategory::AiTraining,
        description: "Opt-out token for Apple Intelligence training.",
    },
    KnownCrawler {
        agent: "CCBot",
        operator: "Common Crawl",
        category: CrawlerCategory::AiTraining,
        description: "Open web archive widely used in open-source LLM pretraining datasets.",
    },
    KnownCrawler {
        agent: "meta-externalagent",
        operator: "Meta",
        category: CrawlerCategory::AiTraining,
        description: "Crawls public web pages for Meta AI model training and improvement.",
    },
    KnownCrawler {
        agent: "Bytespider",
        operator: "ByteDance",
        category: CrawlerCategory::AiTraining,
        description: "ByteDance web crawler used for search and AI training.",
    },
    KnownCrawler {
        agent: "Googlebot",
        operator: "Google",
        category: CrawlerCategory::SearchEngine,
        description: "Primary Google Search web crawler.",
    },
    KnownCrawler {
        agent: "Bingbot",
        operator: "Microsoft",
        category: CrawlerCategory::SearchEngine,
        description: "Primary Microsoft Bing web crawler.",
    },
    KnownCrawler {
        agent: "Twitterbot",
        operator: "X / Twitter",
        category: CrawlerCategory::SocialPlatform,
        description: "Fetches Open Graph / Twitter Card metadata and images for link previews.",
    },
    KnownCrawler {
        agent: "facebookexternalhit",
        operator: "Meta",
        category: CrawlerCategory::SocialPlatform,
        description: "Fetches Open Graph metadata for Facebook, Messenger, and WhatsApp previews.",
    },
    KnownCrawler {
        agent: "LinkedInBot",
        operator: "LinkedIn",
        category: CrawlerCategory::SocialPlatform,
        description: "Fetches Open Graph metadata for LinkedIn feed link previews.",
    },
    KnownCrawler {
        agent: "Discordbot",
        operator: "Discord",
        category: CrawlerCategory::SocialPlatform,
        description: "Fetches Open Graph embeds for links pasted in Discord channels.",
    },
    KnownCrawler {
        agent: "Slackbot-LinkExpanding",
        operator: "Slack",
        category: CrawlerCategory::SocialPlatform,
        description: "Expands URLs into Slack link unfurls.",
    },
];

pub fn analyze_ai_agents(
    seed_url: &str,
    robots: &RobotsReport,
    llms_txt_raw: Option<&str>,
    llms_full_raw: Option<&str>,
    meta_tags: &[(String, String)],
) -> (AiAgentsReport, Vec<Diagnostic>) {
    let mut diagnostics = Vec::new();
    let mut crawler_matrix = Vec::with_capacity(KNOWN_CRAWLERS.len());

    for c in KNOWN_CRAWLERS {
        let eval = evaluate_robots(robots, c.agent, "/");
        crawler_matrix.push(CrawlerPolicyEntry {
            agent: c.agent.to_string(),
            operator: c.operator.to_string(),
            category: c.category,
            description: c.description.to_string(),
            allowed_root: eval.allowed,
            matched_group: eval.matched_group,
            matched_rule: eval.matched_rule,
            matched_line: eval.matched_line,
        });
    }

    // Parse llms.txt & llms-full.txt
    let llms_txt = parse_llms_txt(
        llms_txt_raw,
        llms_full_raw,
        Some(&format!("{}/llms.txt", seed_url.trim_end_matches('/'))),
    );

    if !llms_txt.present {
        diagnostics.push(Diagnostic {
            rule_id: "ai.llms_txt_missing".into(),
            domain: DiagnosticDomain::RobotsAi,
            severity: Severity::Info,
            scope: FindingScope::SiteWideConfig,
            level: ObservationLevel::Static,
            maturity: StandardMaturity::Emerging,
            url: seed_url.to_string(),
            template_id: None,
            title: "No /llms.txt discovery file found (emerging convention)".into(),
            message: "Adding an /llms.txt Markdown index helps AI agents locate canonical documentation without scraping navigation chrome.".into(),
            remediation: Some("Optionally publish /llms.txt following the llmstxt.org Markdown format (H1 title, blockquote summary, H2 link sections).".into()),
            evidence: serde_json::json!({ "standard": "llmstxt.org (emerging)" }),
        });
    } else if !llms_txt.warnings.is_empty() {
        diagnostics.push(Diagnostic {
            rule_id: "ai.llms_txt_structure".into(),
            domain: DiagnosticDomain::RobotsAi,
            severity: Severity::Warning,
            scope: FindingScope::SiteWideConfig,
            level: ObservationLevel::Static,
            maturity: StandardMaturity::Emerging,
            url: format!("{}/llms.txt", seed_url.trim_end_matches('/')),
            template_id: None,
            title: "llms.txt has formatting warnings".into(),
            message: llms_txt.warnings.join(" "),
            remediation: Some("Ensure /llms.txt begins with an '# H1' title, '> blockquote' summary, and '## Section' link lists.".into()),
            evidence: serde_json::json!({ "warnings": llms_txt.warnings }),
        });
    }

    // Check if social preview bots are blocked by robots.txt
    let blocked_social: Vec<&str> = crawler_matrix
        .iter()
        .filter(|e| e.category == CrawlerCategory::SocialPlatform && !e.allowed_root)
        .map(|e| e.agent.as_str())
        .collect();
    if !blocked_social.is_empty() {
        diagnostics.push(Diagnostic {
            rule_id: "robots.social_bots_blocked".into(),
            domain: DiagnosticDomain::RobotsAi,
            severity: Severity::Warning,
            scope: FindingScope::SiteWideConfig,
            level: ObservationLevel::Static,
            maturity: StandardMaturity::Established,
            url: format!("{}/robots.txt", seed_url.trim_end_matches('/')),
            template_id: None,
            title: "Social link-preview crawlers are blocked by robots.txt".into(),
            message: format!(
                "The following social preview bots are disallowed at '/': {}. Link cards may fail to render when shared.",
                blocked_social.join(", ")
            ),
            remediation: Some("Allow social preview bots (Twitterbot, facebookexternalhit, LinkedInBot, Discordbot, Slackbot-LinkExpanding) if you want rich link unfurls.".into()),
            evidence: serde_json::json!({ "blocked_social_bots": blocked_social }),
        });
    }

    // Detect sensitive paths advertised in robots.txt
    let sensitive_keywords = [
        "/admin",
        "/wp-admin",
        "/private",
        "/secret",
        "/backup",
        "/internal",
        "/staging",
        "/api-key",
        "/debug",
        "/.env",
        "/.git",
    ];
    let mut sensitive_robots_paths = Vec::new();
    for g in &robots.groups {
        for r in &g.rules {
            if r.directive == "disallow" {
                let lower = r.value.to_ascii_lowercase();
                if sensitive_keywords.iter().any(|kw| lower.contains(kw)) {
                    sensitive_robots_paths.push(format!("Line {}: {}", r.line, r.value));
                }
            }
        }
    }
    sensitive_robots_paths.sort();
    sensitive_robots_paths.dedup();
    if !sensitive_robots_paths.is_empty() {
        diagnostics.push(Diagnostic {
            rule_id: "robots.sensitive_paths_exposed".into(),
            domain: DiagnosticDomain::PrivacySecurity,
            severity: Severity::Warning,
            scope: FindingScope::SiteWideConfig,
            level: ObservationLevel::Static,
            maturity: StandardMaturity::Established,
            url: format!("{}/robots.txt", seed_url.trim_end_matches('/')),
            template_id: None,
            title: "robots.txt lists potentially sensitive paths".into(),
            message: format!(
                "robots.txt is public and advisory (not authentication); disallowing {} advertises those paths to external observers.",
                sensitive_robots_paths.join(", ")
            ),
            remediation: Some("Protect sensitive endpoints with server-side authentication rather than relying on robots.txt Disallow rules.".into()),
            evidence: serde_json::json!({ "paths": sensitive_robots_paths }),
        });
    }

    // Scan meta tags for AI opt-out / TDM signals
    let mut ai_meta_signals = Vec::new();
    for (k, v) in meta_tags {
        let vl = v.to_ascii_lowercase();
        if (k == "robots" || k == "googlebot" || k == "tdm-reservation")
            && (vl.contains("noai") || vl.contains("noimageai") || k == "tdm-reservation")
        {
            ai_meta_signals.push(format!("{k}: {v}"));
        }
    }

    (
        AiAgentsReport {
            crawler_matrix,
            llms_txt,
            ai_meta_signals,
            sensitive_robots_paths,
        },
        diagnostics,
    )
}

pub fn parse_llms_txt(
    raw: Option<&str>,
    full_raw: Option<&str>,
    url: Option<&str>,
) -> LlmsTxtReport {
    static RE_LINK: OnceLock<Regex> = OnceLock::new();
    let re_link = RE_LINK.get_or_init(|| {
        Regex::new(r"^\s*[-*]\s+\[([^\]]+)\]\(([^)]+)\)(?:\s*:\s*(.*))?$").unwrap()
    });

    let Some(content) = raw.filter(|s| !s.trim().is_empty()) else {
        return LlmsTxtReport {
            present: false,
            llms_full_present: full_raw.map(|s| !s.trim().is_empty()).unwrap_or(false),
            llms_full_tokens: full_raw.map(estimate_tokens),
            ..Default::default()
        };
    };

    let mut report = LlmsTxtReport {
        present: true,
        url: url.map(|s| s.to_string()),
        estimated_tokens: estimate_tokens(content),
        llms_full_present: full_raw.map(|s| !s.trim().is_empty()).unwrap_or(false),
        llms_full_tokens: full_raw.map(estimate_tokens),
        ..Default::default()
    };

    let mut current_section = "General".to_string();
    let mut summary_lines = Vec::new();

    for line in content.lines() {
        let trimmed = line.trim();
        if let Some(h1) = trimmed.strip_prefix("# ") {
            if report.title.is_none() {
                report.title = Some(h1.trim().to_string());
            }
        } else if let Some(bq) = trimmed.strip_prefix("> ") {
            summary_lines.push(bq.trim().to_string());
        } else if let Some(h2) = trimmed.strip_prefix("## ") {
            let sec = h2.trim().to_string();
            current_section = sec.clone();
            if !report.sections.contains(&sec) {
                report.sections.push(sec);
            }
        } else if let Some(cap) = re_link.captures(trimmed) {
            report.links.push(LlmsTxtLink {
                section: current_section.clone(),
                title: cap[1].trim().to_string(),
                url: cap[2].trim().to_string(),
                description: cap
                    .get(3)
                    .map(|m| m.as_str().trim().to_string())
                    .filter(|s| !s.is_empty()),
            });
        }
    }

    if !summary_lines.is_empty() {
        report.summary = Some(summary_lines.join(" "));
    }
    if report.title.is_none() {
        report
            .warnings
            .push("Missing top-level '# H1' project title.".into());
    }
    if report.summary.is_none() {
        report
            .warnings
            .push("Missing '> blockquote' project summary.".into());
    }
    if report.links.is_empty() {
        report
            .warnings
            .push("No Markdown resource links ('- [Title](url): desc') found.".into());
    }

    report
}

fn estimate_tokens(text: &str) -> usize {
    // Standard ~4 chars/token heuristic for English/Markdown
    text.len().div_ceil(4)
}
