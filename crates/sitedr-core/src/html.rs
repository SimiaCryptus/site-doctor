use crate::model::{ExtractedHtml, LinkRecord, ResourceRef, StructuredDataBlock};
use crate::privacy::classify_third_party_host;
use regex::Regex;
use scraper::{Html, Selector};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;
use url::Url;

pub fn extract_html(page_url: &str, html_str: &str) -> ExtractedHtml {
    let document = Html::parse_document(html_str);
    let base_url = Url::parse(page_url).ok();
    let page_etld = base_url
        .as_ref()
        .and_then(|u| u.host_str())
        .map(etld_plus_one);
    let is_https = base_url
        .as_ref()
        .map(|u| u.scheme() == "https")
        .unwrap_or(false);

    let mut out = ExtractedHtml {
        html_bytes: html_str.len(),
        ..Default::default()
    };

    // <html lang="...">
    if let Ok(sel) = Selector::parse("html") {
        if let Some(el) = document.select(&sel).next() {
            out.lang = el.value().attr("lang").map(|s| s.trim().to_string());
        }
    }

    // <base href="...">
    let effective_base = Selector::parse("base[href]")
        .ok()
        .and_then(|sel| document.select(&sel).next())
        .and_then(|el| el.value().attr("href"))
        .and_then(|href| {
            base_url
                .as_ref()
                .and_then(|b| b.join(href).ok())
                .or_else(|| Url::parse(href).ok())
        })
        .or_else(|| base_url.clone());

    // <title>
    if let Ok(sel) = Selector::parse("head title, title") {
        if let Some(el) = document.select(&sel).next() {
            let t = normalize_ws(&el.text().collect::<String>());
            if !t.is_empty() {
                out.title = Some(t);
            }
        }
    }

    // <meta> tags
    if let Ok(sel) = Selector::parse("meta") {
        for el in document.select(&sel) {
            let v = el.value();
            if let Some(cs) = v.attr("charset") {
                out.charset = Some(cs.trim().to_string());
            }
            let key = v
                .attr("property")
                .or_else(|| v.attr("name"))
                .or_else(|| v.attr("http-equiv"))
                .map(|s| s.trim().to_ascii_lowercase());
            let content = v.attr("content").map(|s| s.trim().to_string());

            if let (Some(k), Some(c)) = (key, content) {
                out.meta_tags.push((k.clone(), c.clone()));
                if k == "description" && out.description.is_none() {
                    out.description = Some(c.clone());
                } else if k == "viewport" && out.viewport.is_none() {
                    out.viewport = Some(c.clone());
                } else if k == "theme-color" && out.theme_color.is_none() {
                    out.theme_color = Some(c.clone());
                } else if k == "robots" || k == "googlebot" || k == "bingbot" {
                    out.meta_robots.push(format!("{k}:{c}"));
                } else if k.starts_with("og:") {
                    out.og_tags.entry(k).or_default().push(c);
                } else if k.starts_with("twitter:") {
                    out.twitter_tags.entry(k).or_default().push(c);
                }
            }
        }
    }

    // <link> tags
    if let Ok(sel) = Selector::parse("link[rel]") {
        for el in document.select(&sel) {
            let v = el.value();
            let rel_raw = v.attr("rel").unwrap_or("").to_ascii_lowercase();
            let rels: Vec<&str> = rel_raw.split_whitespace().collect();
            let href = v.attr("href").unwrap_or("").trim();
            if href.is_empty() {
                continue;
            }
            let resolved = resolve_url(effective_base.as_ref(), href);

            if rels.contains(&"canonical") {
                out.canonicals.push(href.to_string());
            }
            if rels.contains(&"icon")
                || rels.contains(&"apple-touch-icon")
                || rels.contains(&"mask-icon")
            {
                out.icons.push((rel_raw.clone(), resolved.clone()));
            }
            if rels.contains(&"manifest") && out.manifest_url.is_none() {
                out.manifest_url = Some(resolved.clone());
            }
            if rels.contains(&"alternate") {
                if let Some(hl) = v.attr("hreflang") {
                    out.hreflangs
                        .push((hl.trim().to_string(), resolved.clone()));
                }
                if let Some(ty) = v.attr("type") {
                    if ty.to_ascii_lowercase().contains("text/markdown") {
                        out.markdown_alternates.push(resolved.clone());
                    }
                }
            }
            if rels.contains(&"stylesheet")
                || rels.contains(&"preconnect")
                || rels.contains(&"preload")
            {
                push_resource(
                    &mut out.resources,
                    "link",
                    &resolved,
                    page_etld.as_deref(),
                    is_https,
                );
            }
        }
    }

    // Headings
    for (level, tag) in [
        (1, "h1"),
        (2, "h2"),
        (3, "h3"),
        (4, "h4"),
        (5, "h5"),
        (6, "h6"),
    ] {
        if let Ok(sel) = Selector::parse(tag) {
            let mut count = 0usize;
            for el in document.select(&sel) {
                count += 1;
                if level == 1 {
                    let txt = normalize_ws(&el.text().collect::<String>());
                    if !txt.is_empty() {
                        out.h1s.push(txt);
                    }
                }
            }
            if count > 0 {
                out.heading_counts.insert(tag.to_string(), count);
            }
        }
    }

    // Links (<a href>)
    if let Ok(sel) = Selector::parse("a[href]") {
        for el in document.select(&sel) {
            let href = el.value().attr("href").unwrap_or("").trim();
            if href.is_empty()
                || href.starts_with('#')
                || href.starts_with("mailto:")
                || href.starts_with("tel:")
                || href.starts_with("javascript:")
            {
                continue;
            }
            let resolved_url = effective_base
                .as_ref()
                .and_then(|b| b.join(href).ok())
                .or_else(|| Url::parse(href).ok())
                .map(|mut u| {
                    u.set_fragment(None);
                    u.to_string()
                });
            let is_internal = match (&resolved_url, &base_url) {
                (Some(ru), Some(bu)) => Url::parse(ru)
                    .ok()
                    .map(|u| u.host_str() == bu.host_str())
                    .unwrap_or(false),
                _ => false,
            };
            let rel = el
                .value()
                .attr("rel")
                .map(|r| {
                    r.split_whitespace()
                        .map(|s| s.to_ascii_lowercase())
                        .collect()
                })
                .unwrap_or_default();
            let text = normalize_ws(&el.text().collect::<String>());
            out.links.push(LinkRecord {
                href: href.to_string(),
                resolved_url,
                text,
                rel,
                is_internal,
            });
        }
    }

    // Scripts & JSON-LD
    if let Ok(sel) = Selector::parse("script") {
        for el in document.select(&sel) {
            let v = el.value();
            let ty = v.attr("type").unwrap_or("").trim().to_ascii_lowercase();
            if ty == "application/ld+json" {
                let raw = el.text().collect::<String>().trim().to_string();
                out.structured_data.push(parse_json_ld(&raw));
            } else if let Some(src) = v.attr("src") {
                let resolved = resolve_url(effective_base.as_ref(), src.trim());
                push_resource(
                    &mut out.resources,
                    "script",
                    &resolved,
                    page_etld.as_deref(),
                    is_https,
                );
            } else {
                let body = el.text().collect::<String>();
                if let Some(sm) = extract_source_map(&body) {
                    out.source_map_refs.push(sm);
                }
            }
        }
    }

    // Iframes
    if let Ok(sel) = Selector::parse("iframe[src]") {
        for el in document.select(&sel) {
            if let Some(src) = el.value().attr("src") {
                let resolved = resolve_url(effective_base.as_ref(), src.trim());
                push_resource(
                    &mut out.resources,
                    "iframe",
                    &resolved,
                    page_etld.as_deref(),
                    is_https,
                );
            }
        }
    }

    // Images
    if let Ok(sel) = Selector::parse("img") {
        for el in document.select(&sel) {
            out.image_count += 1;
            if el.value().attr("alt").is_none() {
                out.images_missing_alt += 1;
            }
            if let Some(src) = el.value().attr("src") {
                if !src.trim().starts_with("data:") {
                    let resolved = resolve_url(effective_base.as_ref(), src.trim());
                    push_resource(
                        &mut out.resources,
                        "img",
                        &resolved,
                        page_etld.as_deref(),
                        is_https,
                    );
                }
            }
        }
    }

    // Duplicate IDs
    if let Ok(sel) = Selector::parse("[id]") {
        let mut counts: HashMap<String, usize> = HashMap::new();
        for el in document.select(&sel) {
            if let Some(id) = el.value().attr("id") {
                let trimmed = id.trim();
                if !trimmed.is_empty() {
                    *counts.entry(trimmed.to_string()).or_default() += 1;
                }
            }
        }
        let mut dups: Vec<String> = counts
            .into_iter()
            .filter(|(_, c)| *c > 1)
            .map(|(id, _)| id)
            .collect();
        dups.sort();
        out.duplicate_ids = dups;
    }

    // Semantic landmarks
    for lm in ["header", "nav", "main", "article", "aside", "footer"] {
        if let Ok(sel) = Selector::parse(lm) {
            if document.select(&sel).next().is_some() {
                out.landmarks.push(lm.to_string());
            }
        }
    }

    // Clean text extraction (excluding script/style/noscript)
    let clean_text = extract_visible_text(&document);
    out.text_bytes = clean_text.len();
    out.text_to_html_ratio = if out.html_bytes > 0 {
        (out.text_bytes as f64) / (out.html_bytes as f64)
    } else {
        0.0
    };
    out.clean_text_preview = clean_text.chars().take(1200).collect();

    // Sensitive HTML comment leaks
    out.html_comment_leaks = scan_html_comments(html_str);

    // Template fingerprint
    let (tid, tlabel) = compute_template_fingerprint(page_url, &out.landmarks, &out.resources);
    out.template_id = tid;
    out.template_label = tlabel;

    out
}

pub fn resolve_url(base: Option<&Url>, raw: &str) -> String {
    if raw.is_empty() {
        return String::new();
    }
    if let Some(b) = base {
        if let Ok(joined) = b.join(raw) {
            return joined.to_string();
        }
    }
    raw.to_string()
}

pub fn etld_plus_one(host: &str) -> String {
    let lower = host.trim_end_matches('.').to_ascii_lowercase();
    if let Some(domain) = psl::domain_str(&lower) {
        return domain.to_string();
    }
    lower
}

fn push_resource(
    out: &mut Vec<ResourceRef>,
    tag: &str,
    url_str: &str,
    page_etld: Option<&str>,
    page_is_https: bool,
) {
    let parsed = Url::parse(url_str).ok();
    let host = parsed
        .as_ref()
        .and_then(|u| u.host_str())
        .map(|s| s.to_ascii_lowercase());
    let res_etld = host.as_deref().map(etld_plus_one);
    let is_third_party = match (page_etld, res_etld.as_deref()) {
        (Some(p), Some(r)) => p != r,
        _ => false,
    };
    let is_mixed_content = page_is_https
        && parsed
            .as_ref()
            .map(|u| u.scheme() == "http")
            .unwrap_or(false);
    let (vendor, category) = host
        .as_deref()
        .and_then(classify_third_party_host)
        .map(|(v, c)| (Some(v.to_string()), Some(c.to_string())))
        .unwrap_or((None, None));

    out.push(ResourceRef {
        tag: tag.to_string(),
        url: url_str.to_string(),
        host,
        etld_plus_one: res_etld,
        is_third_party,
        is_mixed_content,
        vendor,
        category,
    });
}

fn parse_json_ld(raw: &str) -> StructuredDataBlock {
    let mut block = StructuredDataBlock {
        format: "json-ld".to_string(),
        raw: raw.to_string(),
        valid_json: false,
        schema_types: Vec::new(),
        errors: Vec::new(),
    };
    match serde_json::from_str::<serde_json::Value>(raw) {
        Ok(val) => {
            block.valid_json = true;
            collect_schema_types(&val, &mut block.schema_types);
            if block.schema_types.is_empty() {
                block
                    .errors
                    .push("JSON-LD block has no @type declaration".to_string());
            }
        }
        Err(e) => {
            block.errors.push(format!("Invalid JSON-LD syntax: {e}"));
        }
    }
    block
}

fn collect_schema_types(val: &serde_json::Value, out: &mut Vec<String>) {
    match val {
        serde_json::Value::Object(map) => {
            if let Some(ty) = map.get("@type") {
                match ty {
                    serde_json::Value::String(s) => out.push(s.clone()),
                    serde_json::Value::Array(arr) => {
                        for item in arr {
                            if let Some(s) = item.as_str() {
                                out.push(s.to_string());
                            }
                        }
                    }
                    _ => {}
                }
            }
            if let Some(graph) = map.get("@graph") {
                collect_schema_types(graph, out);
            }
        }
        serde_json::Value::Array(arr) => {
            for item in arr {
                collect_schema_types(item, out);
            }
        }
        _ => {}
    }
}

fn extract_visible_text(document: &Html) -> String {
    let body_sel = Selector::parse("body").ok();
    let root = body_sel.as_ref().and_then(|s| document.select(s).next());
    let mut parts = Vec::new();
    if let Some(body) = root {
        for node in body.descendants() {
            if let Some(txt) = node.value().as_text() {
                let mut skip = false;
                let mut cur = node.parent();
                while let Some(p) = cur {
                    if let Some(el) = p.value().as_element() {
                        let name = el.name();
                        if matches!(name, "script" | "style" | "noscript" | "svg" | "template") {
                            skip = true;
                            break;
                        }
                    }
                    cur = p.parent();
                }
                if !skip {
                    let t = txt.trim();
                    if !t.is_empty() {
                        parts.push(t);
                    }
                }
            }
        }
    }
    normalize_ws(&parts.join(" "))
}

fn scan_html_comments(html: &str) -> Vec<String> {
    static RE_COMMENT: OnceLock<Regex> = OnceLock::new();
    static RE_SENSITIVE: OnceLock<Regex> = OnceLock::new();
    let re_comment = RE_COMMENT.get_or_init(|| Regex::new(r"(?s)<!--(.*?)-->").unwrap());
    let re_sensitive = RE_SENSITIVE.get_or_init(|| {
        Regex::new(r"(?i)\b(todo|fixme|password|secret|api[_-]?key|token|staging|internal)\b")
            .unwrap()
    });
    let mut hits = Vec::new();
    for cap in re_comment.captures_iter(html) {
        if let Some(m) = cap.get(1) {
            let body = normalize_ws(m.as_str());
            if re_sensitive.is_match(&body) {
                hits.push(body.chars().take(120).collect());
            }
        }
    }
    hits
}

fn extract_source_map(script_body: &str) -> Option<String> {
    for line in script_body.lines().rev().take(5) {
        let trimmed = line.trim();
        if let Some(rest) = trimmed.strip_prefix("//# sourceMappingURL=") {
            return Some(rest.trim().to_string());
        }
    }
    None
}

/// Computes a deterministic structural template fingerprint from URL path pattern,
/// semantic landmarks, and stylesheet/script asset prefixes.
pub fn compute_template_fingerprint(
    page_url: &str,
    landmarks: &[String],
    resources: &[ResourceRef],
) -> (String, String) {
    let pattern = normalize_url_pattern(page_url);
    let mut styles: Vec<&str> = resources
        .iter()
        .filter(|r| r.tag == "link")
        .map(|r| r.url.as_str())
        .collect();
    styles.sort();
    styles.dedup();

    let mut hasher = Sha256::new();
    hasher.update(pattern.as_bytes());
    hasher.update(b"|");
    hasher.update(landmarks.join(",").as_bytes());
    hasher.update(b"|");
    for s in styles.iter().take(4) {
        hasher.update(s.as_bytes());
        hasher.update(b",");
    }
    let digest = hex::encode(hasher.finalize());
    let tid = format!("tpl-{}", &digest[..10]);
    let label = if pattern == "/" {
        "Homepage (/)".to_string()
    } else {
        format!("Template ({pattern})")
    };
    (tid, label)
}

pub fn normalize_url_pattern(page_url: &str) -> String {
    let Ok(u) = Url::parse(page_url) else {
        return "/".to_string();
    };
    let segs: Vec<&str> = u
        .path_segments()
        .map(|s| s.filter(|p| !p.is_empty()).collect())
        .unwrap_or_default();
    if segs.is_empty() {
        return "/".to_string();
    }
    if segs.len() == 1 {
        let s = segs[0];
        if s.ends_with(".html") || s.chars().all(|c| c.is_ascii_digit()) {
            return "/:page".to_string();
        }
        return format!("/{s}");
    }
    let mut normalized = Vec::with_capacity(segs.len());
    normalized.push(segs[0].to_string());
    for seg in &segs[1..] {
        if seg.chars().all(|c| c.is_ascii_digit()) {
            normalized.push(":id".to_string());
        } else {
            normalized.push("*".to_string());
        }
    }
    format!("/{}", normalized.join("/"))
}

pub fn normalize_ws(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

#[allow(dead_code)]
pub fn unique_hosts(resources: &[ResourceRef]) -> Vec<String> {
    let set: HashSet<String> = resources
        .iter()
        .filter(|r| r.is_third_party)
        .filter_map(|r| r.etld_plus_one.clone())
        .collect();
    let mut v: Vec<String> = set.into_iter().collect();
    v.sort();
    v
}
