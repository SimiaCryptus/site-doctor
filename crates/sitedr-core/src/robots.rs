use crate::model::{RobotsEvaluation, RobotsGroup, RobotsReport, RobotsRule};
use url::Url;

/// Parses a `robots.txt` document following RFC 9309, preserving exact 1-based line numbers
/// for interactive rule attribution and conflict diagnostics.
pub fn parse_robots_txt(raw: &str, status: Option<u16>) -> RobotsReport {
    let mut report = RobotsReport {
        present: status
            .map(|s| (200..300).contains(&s))
            .unwrap_or(!raw.trim().is_empty()),
        status,
        raw: raw.to_string(),
        byte_size: raw.len(),
        ..Default::default()
    };

    if raw.len() > 500 * 1024 {
        report.warnings.push(
            "robots.txt exceeds Google's 500 KiB parsing limit; trailing rules may be ignored."
                .to_string(),
        );
    }

    let mut current_agents: Vec<String> = Vec::new();
    let mut current_rules: Vec<RobotsRule> = Vec::new();
    let mut current_start_line: usize = 0;
    let mut current_delay: Option<f64> = None;
    let mut seen_non_agent_in_group = false;

    let flush_group = |agents: &mut Vec<String>,
                       rules: &mut Vec<RobotsRule>,
                       start_line: &mut usize,
                       delay: &mut Option<f64>,
                       groups: &mut Vec<RobotsGroup>| {
        if !agents.is_empty() {
            groups.push(RobotsGroup {
                agents: std::mem::take(agents),
                start_line: *start_line,
                rules: std::mem::take(rules),
                crawl_delay: delay.take(),
            });
        }
        *start_line = 0;
    };

    for (idx, raw_line) in raw.lines().enumerate() {
        let line_no = idx + 1;
        let stripped = raw_line.split('#').next().unwrap_or("").trim();
        if stripped.is_empty() {
            continue;
        }
        let Some((field_raw, value_raw)) = stripped.split_once(':') else {
            report.warnings.push(format!(
                "Line {line_no}: malformed line (missing ':'): {stripped}"
            ));
            continue;
        };
        let field = field_raw.trim().to_ascii_lowercase();
        let value = value_raw.trim().to_string();

        match field.as_str() {
            "user-agent" => {
                if seen_non_agent_in_group {
                    flush_group(
                        &mut current_agents,
                        &mut current_rules,
                        &mut current_start_line,
                        &mut current_delay,
                        &mut report.groups,
                    );
                    seen_non_agent_in_group = false;
                }
                if current_agents.is_empty() {
                    current_start_line = line_no;
                }
                if value.is_empty() {
                    report
                        .warnings
                        .push(format!("Line {line_no}: empty User-agent directive."));
                } else {
                    current_agents.push(value);
                }
            }
            "allow" | "disallow" => {
                if current_agents.is_empty() {
                    report.warnings.push(format!(
                        "Line {line_no}: '{field}' directive appears before any User-agent."
                    ));
                    continue;
                }
                seen_non_agent_in_group = true;
                current_rules.push(RobotsRule {
                    line: line_no,
                    directive: field,
                    value,
                });
            }
            "crawl-delay" => {
                seen_non_agent_in_group = true;
                if let Ok(d) = value.parse::<f64>() {
                    current_delay = Some(d);
                } else {
                    report.warnings.push(format!(
                        "Line {line_no}: invalid Crawl-delay value '{value}'."
                    ));
                }
            }
            "sitemap"
                if !value.is_empty() => {
                    report.sitemaps.push(value);
                }
            _ => {
                // Non-standard directives (e.g., Host, Clean-param, Content-Signal) are ignored per RFC 9309
            }
        }
    }

    flush_group(
        &mut current_agents,
        &mut current_rules,
        &mut current_start_line,
        &mut current_delay,
        &mut report.groups,
    );

    // Check for blanket wildcard Disallow: /
    for g in &report.groups {
        if g.agents.iter().any(|a| a == "*") {
            let has_blanket_disallow = g
                .rules
                .iter()
                .any(|r| r.directive == "disallow" && r.value == "/");
            let has_allow = g
                .rules
                .iter()
                .any(|r| r.directive == "allow" && !r.value.is_empty());
            if has_blanket_disallow && !has_allow {
                report.warnings.push(
                    "Wildcard group 'User-agent: *' contains 'Disallow: /' with no Allow overrides — blocks all compliant crawlers."
                        .to_string(),
                );
            }
        }
    }

    report
}

/// Evaluates whether `user_agent` is permitted to fetch `url_or_path` under `report`,
/// returning exact RFC 9309 longest-match attribution.
pub fn evaluate_robots(
    report: &RobotsReport,
    user_agent: &str,
    url_or_path: &str,
) -> RobotsEvaluation {
    let path = extract_path_and_query(url_or_path);
    let ua_lower = user_agent.trim().to_ascii_lowercase();

    if !report.present || report.groups.is_empty() {
        return RobotsEvaluation {
            user_agent: user_agent.to_string(),
            url_path: path,
            allowed: true,
            matched_group: None,
            matched_rule: None,
            matched_line: None,
            crawl_delay: None,
            reason: "No robots.txt rules present; default is Allow.".to_string(),
        };
    }

    // RFC 9309 group selection: longest matching product token wins; fallback to '*'
    let mut best_token_len = 0usize;
    let mut selected_groups: Vec<&RobotsGroup> = Vec::new();
    let mut matched_token_label: Option<String> = None;

    for g in &report.groups {
        for agent in &g.agents {
            let a_lower = agent.to_ascii_lowercase();
            if a_lower == "*" {
                continue;
            }
            if ua_lower.starts_with(&a_lower) || a_lower == ua_lower {
                if a_lower.len() > best_token_len {
                    best_token_len = a_lower.len();
                    selected_groups.clear();
                    selected_groups.push(g);
                    matched_token_label = Some(agent.clone());
                } else if a_lower.len() == best_token_len {
                    selected_groups.push(g);
                }
            }
        }
    }

    if selected_groups.is_empty() {
        for g in &report.groups {
            if g.agents.iter().any(|a| a == "*") {
                selected_groups.push(g);
                matched_token_label = Some("*".to_string());
            }
        }
    }

    if selected_groups.is_empty() {
        return RobotsEvaluation {
            user_agent: user_agent.to_string(),
            url_path: path,
            allowed: true,
            matched_group: None,
            matched_rule: None,
            matched_line: None,
            crawl_delay: None,
            reason: format!(
                "No group matches '{user_agent}' (and no '*' fallback); default is Allow."
            ),
        };
    }

    let crawl_delay = selected_groups.iter().find_map(|g| g.crawl_delay);

    // Longest-match rule across all selected groups; Allow wins ties per RFC 9309 §2.2.2
    let mut best_rule: Option<&RobotsRule> = None;
    let mut best_len: usize = 0;

    for g in &selected_groups {
        for rule in &g.rules {
            if rule.value.is_empty() {
                // Empty Disallow means allow all (does not match as a disallow)
                continue;
            }
            if pattern_matches(&rule.value, &path) {
                let specificity = rule.value.len();
                let is_better = match best_rule {
                    None => true,
                    Some(prev) => {
                        specificity > best_len
                            || (specificity == best_len
                                && rule.directive == "allow"
                                && prev.directive == "disallow")
                    }
                };
                if is_better {
                    best_rule = Some(rule);
                    best_len = specificity;
                }
            }
        }
    }

    match best_rule {
        Some(rule) => {
            let allowed = rule.directive == "allow";
            let rule_str = format!(
                "{}: {}",
                if allowed { "Allow" } else { "Disallow" },
                rule.value
            );
            RobotsEvaluation {
                user_agent: user_agent.to_string(),
                url_path: path,
                allowed,
                matched_group: matched_token_label.clone(),
                matched_rule: Some(rule_str.clone()),
                matched_line: Some(rule.line),
                crawl_delay,
                reason: format!(
                    "Matched group '{}' via '{}' on line {}.",
                    matched_token_label.unwrap_or_else(|| "*".to_string()),
                    rule_str,
                    rule.line
                ),
            }
        }
        None => RobotsEvaluation {
            user_agent: user_agent.to_string(),
            url_path: path,
            allowed: true,
            matched_group: matched_token_label.clone(),
            matched_rule: None,
            matched_line: None,
            crawl_delay,
            reason: format!(
                "Matched group '{}' with no disallowing rule for this path; default is Allow.",
                matched_token_label.unwrap_or_else(|| "*".to_string())
            ),
        },
    }
}

fn extract_path_and_query(url_or_path: &str) -> String {
    let trimmed = url_or_path.trim();
    if let Ok(u) = Url::parse(trimmed) {
        let mut p = u.path().to_string();
        if let Some(q) = u.query() {
            p.push('?');
            p.push_str(q);
        }
        return if p.is_empty() { "/".to_string() } else { p };
    }
    if trimmed.starts_with('/') {
        trimmed.to_string()
    } else {
        format!("/{trimmed}")
    }
}

/// RFC 9309 pattern matching supporting `*` wildcards and trailing `$` anchor.
pub fn pattern_matches(pattern: &str, path: &str) -> bool {
    let anchored_end = pattern.ends_with('$');
    let pat = if anchored_end {
        &pattern[..pattern.len() - 1]
    } else {
        pattern
    };

    let parts: Vec<&str> = pat.split('*').collect();
    if parts.len() == 1 {
        return if anchored_end {
            path == parts[0]
        } else {
            path.starts_with(parts[0])
        };
    }

    let mut pos = 0usize;
    for (i, part) in parts.iter().enumerate() {
        if part.is_empty() {
            continue;
        }
        if i == 0 {
            if !path.starts_with(part) {
                return false;
            }
            pos = part.len();
        } else if let Some(found) = path[pos..].find(part) {
            pos += found + part.len();
        } else {
            return false;
        }
    }

    if anchored_end {
        let last = parts.last().copied().unwrap_or("");
        if last.is_empty() {
            true
        } else {
            path.ends_with(last) && pos <= path.len()
        }
    } else {
        true
    }
}
