use crate::media::probe_image;
use crate::tls::inspect_tls_cert;
use crate::transport::{build_http_client, fetch_with_redirects};
use crate::worker_client::{find_worker_script, run_browser_audit};
use anyhow::{anyhow, Result};
use chrono::Utc;
use flate2::read::GzDecoder;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use sitedr_core::{
    analyze_page, analyze_site, cluster::build_template_clusters, evaluate_robots,
    html::extract_html, parse_llms_txt, parse_robots_txt, parse_sitemap, PageEvidence,
    PageInspectionResult, SiteAuditReport, SiteEvidence, SitemapUrlEntry,
};
use std::collections::{BTreeMap, HashSet, VecDeque};
use std::io::Read;
use tokio::sync::mpsc;
use tokio_util::sync::CancellationToken;
use url::Url;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CrawlConfig {
    pub seed_url: String,
    #[serde(default = "default_max_pages")]
    pub max_pages: usize,
    #[serde(default = "default_max_depth")]
    pub max_depth: usize,
    #[serde(default = "default_concurrency")]
    pub concurrency: usize,
    #[serde(default = "default_user_agent")]
    pub user_agent: String,
    #[serde(default = "default_respect_robots")]
    pub respect_robots: bool,
    #[serde(default)]
    pub enable_browser_worker: bool,
    #[serde(default)]
    pub run_lighthouse: bool,
    #[serde(default = "default_max_query_variants")]
    pub max_query_variants: usize,
}

fn default_max_pages() -> usize {
    50
}
fn default_max_depth() -> usize {
    4
}
fn default_concurrency() -> usize {
    6
}
fn default_user_agent() -> String {
    "SiteDoctorBot/0.1 (+https://sitedr.cognotik.com)".to_string()
}
fn default_respect_robots() -> bool {
    true
}
fn default_max_query_variants() -> usize {
    5
}

impl Default for CrawlConfig {
    fn default() -> Self {
        Self {
            seed_url: String::new(),
            max_pages: default_max_pages(),
            max_depth: default_max_depth(),
            concurrency: default_concurrency(),
            user_agent: default_user_agent(),
            respect_robots: default_respect_robots(),
            enable_browser_worker: false,
            run_lighthouse: false,
            max_query_variants: default_max_query_variants(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum CrawlEvent {
    Started {
        run_id: String,
        seed_url: String,
    },
    ArtifactLoaded {
        kind: String,
        url: String,
        status: u16,
    },
    PageFetched {
        url: String,
        status: u16,
        fetched: usize,
        max_pages: usize,
    },
    BrowserAudited {
        url: String,
        overflow_px: u32,
    },
    Completed {
        run_id: String,
        pages: usize,
        errors: usize,
        warnings: usize,
    },
    Cancelled {
        run_id: String,
    },
    Error {
        message: String,
    },
}

/// Fast single-URL observation including redirects, TLS cert, robots.txt, llms.txt,
/// OG image probe, and optional Level 2 browser audit.
pub async fn inspect_single_url(
    url_str: &str,
    enable_browser_worker: bool,
    run_lighthouse: bool,
) -> Result<PageInspectionResult> {
    let parsed = Url::parse(url_str)?;
    let client = build_http_client(&default_user_agent(), 20)?;
    let outcome = fetch_with_redirects(&client, url_str, 10).await?;
    let final_parsed = Url::parse(&outcome.final_url).unwrap_or(parsed);
    let origin = format!(
        "{}://{}{}",
        final_parsed.scheme(),
        final_parsed
            .host_str()
            .ok_or_else(|| anyhow!("missing host"))?,
        final_parsed
            .port()
            .map(|p| format!(":{p}"))
            .unwrap_or_default()
    );
    let tls = if outcome.final_url.starts_with("https://") {
        inspect_tls_cert(&outcome.final_url).await.ok()
    } else {
        None
    };

    // Fetch robots.txt & llms.txt best-effort from the final origin
    let robots_opt = fetch_text_best_effort(&client, &format!("{origin}/robots.txt")).await;
    let llms_opt = fetch_text_best_effort(&client, &format!("{origin}/llms.txt")).await;

    let robots_report = match &robots_opt {
        Some((st, body)) if (200..300).contains(st) => parse_robots_txt(body, Some(*st)),
        Some((st, _)) => parse_robots_txt("", Some(*st)),
        None => parse_robots_txt("", None),
    };
    let llms_report = llms_opt
        .as_ref()
        .filter(|(st, _)| (200..300).contains(st))
        .map(|(_, body)| parse_llms_txt(Some(body), None, Some(&format!("{origin}/llms.txt"))));

    // Probe OG / Twitter images found in HTML
    let extracted_preview = extract_html(&outcome.final_url, &outcome.body);
    let mut image_probes = BTreeMap::new();
    let final_base = Url::parse(&outcome.final_url).ok();
    for key in ["og:image:secure_url", "og:image"] {
        if let Some(raw) = extracted_preview.og_tags.get(key).and_then(|v| v.first()) {
            let resolved = sitedr_core::html::resolve_url(final_base.as_ref(), raw);
            if resolved.starts_with("http://") || resolved.starts_with("https://") {
                if !image_probes.contains_key(&resolved) {
                    let probe = probe_image(&client, &resolved).await;
                    image_probes.insert(resolved, probe);
                }
            }
        }
    }

    let rendered = if enable_browser_worker {
        if let Some(worker) = find_worker_script() {
            run_browser_audit(&worker, &outcome.final_url, run_lighthouse, 25_000)
                .await
                .ok()
        } else {
            None
        }
    } else {
        None
    };

    let page_ev = PageEvidence {
        url: outcome.requested_url,
        final_url: outcome.final_url,
        status: outcome.status,
        headers: outcome.headers,
        redirect_chain: outcome.redirect_chain,
        html: outcome.body,
        fetch_duration_ms: outcome.duration_ms,
        depth: 0,
        image_probes,
        tls,
        rendered,
    };

    Ok(analyze_page(
        &page_ev,
        Some(&robots_report),
        llms_report.as_ref(),
    ))
}

/// Runs full site-wide discovery, sitemap reconciliation, polite concurrent BFS crawling,
/// selective template-representative Level 2 browser auditing, and root-cause grouping.
pub async fn crawl_and_audit_site(
    config: CrawlConfig,
    run_id: String,
    cancel: CancellationToken,
    events: Option<mpsc::UnboundedSender<CrawlEvent>>,
) -> Result<SiteAuditReport> {
    let emit = |ev: CrawlEvent| {
        if let Some(tx) = &events {
            let _ = tx.send(ev);
        }
    };

    let seed = Url::parse(&config.seed_url)?;
    let seed_host = seed
        .host_str()
        .ok_or_else(|| anyhow!("missing host in seed URL"))?
        .to_string();
    let origin = format!(
        "{}://{}{}",
        seed.scheme(),
        seed_host,
        seed.port().map(|p| format!(":{p}")).unwrap_or_default()
    );

    emit(CrawlEvent::Started {
        run_id: run_id.clone(),
        seed_url: config.seed_url.clone(),
    });

    let client = build_http_client(&config.user_agent, 20)?;

    // 1. Inspect TLS once for origin
    let origin_tls = if origin.starts_with("https://") {
        inspect_tls_cert(&origin).await.ok()
    } else {
        None
    };

    // 2. Fetch robots.txt, llms.txt, llms-full.txt
    let (robots_status, robots_txt) =
        match fetch_text_best_effort(&client, &format!("{origin}/robots.txt")).await {
            Some((st, body)) => {
                emit(CrawlEvent::ArtifactLoaded {
                    kind: "robots_txt".into(),
                    url: format!("{origin}/robots.txt"),
                    status: st,
                });
                (
                    Some(st),
                    if (200..300).contains(&st) {
                        Some(body)
                    } else {
                        None
                    },
                )
            }
            None => (None, None),
        };
    let robots_parsed = parse_robots_txt(robots_txt.as_deref().unwrap_or(""), robots_status);

    let llms_txt = fetch_text_best_effort(&client, &format!("{origin}/llms.txt"))
        .await
        .filter(|(st, _)| (200..300).contains(st))
        .map(|(st, body)| {
            emit(CrawlEvent::ArtifactLoaded {
                kind: "llms_txt".into(),
                url: format!("{origin}/llms.txt"),
                status: st,
            });
            body
        });

    let llms_full_txt = fetch_text_best_effort(&client, &format!("{origin}/llms-full.txt"))
        .await
        .filter(|(st, _)| (200..300).contains(st))
        .map(|(_, body)| body);

    // 3. Discover and load sitemaps (robots.txt Sitemap: directives + /sitemap.xml fallback)
    let mut sitemap_queue: VecDeque<String> = VecDeque::new();
    for sm in &robots_parsed.sitemaps {
        sitemap_queue.push_back(sm.clone());
    }
    if sitemap_queue.is_empty() {
        sitemap_queue.push_back(format!("{origin}/sitemap.xml"));
    }

    let mut seen_sitemaps: HashSet<String> = HashSet::new();
    let mut sitemap_urls: Vec<SitemapUrlEntry> = Vec::new();
    let mut sitemap_warnings: Vec<String> = Vec::new();

    while let Some(sm_url) = sitemap_queue.pop_front() {
        if cancel.is_cancelled()
            || !seen_sitemaps.insert(sm_url.clone())
            || seen_sitemaps.len() > 25
        {
            continue;
        }
        if let Some((st, body)) = fetch_sitemap_text(&client, &sm_url).await {
            emit(CrawlEvent::ArtifactLoaded {
                kind: "sitemap".into(),
                url: sm_url.clone(),
                status: st,
            });
            if (200..300).contains(&st) {
                let parsed = parse_sitemap(&body);
                sitemap_warnings.extend(parsed.warnings);
                for child in parsed.child_sitemaps {
                    sitemap_queue.push_back(child);
                }
                sitemap_urls.extend(parsed.urls);
            }
        }
    }

    // 4. Polite BFS crawl (seed + internal links)
    let mut queue: VecDeque<(String, usize)> = VecDeque::new();
    let mut visited: HashSet<String> = HashSet::new();
    let mut query_variants_by_base: BTreeMap<String, HashSet<String>> = BTreeMap::new();
    queue.push_back((config.seed_url.clone(), 0));
    visited.insert(normalize_visit_key(&config.seed_url));

    let mut page_evidences: Vec<PageEvidence> = Vec::new();
    let mut link_statuses: BTreeMap<String, u16> = BTreeMap::new();

    while let Some((url, depth)) = queue.pop_front() {
        if cancel.is_cancelled() {
            emit(CrawlEvent::Cancelled {
                run_id: run_id.clone(),
            });
            break;
        }
        if page_evidences.len() >= config.max_pages {
            break;
        }
        if config.respect_robots
            && !evaluate_robots(&robots_parsed, &config.user_agent, &url).allowed
        {
            continue;
        }

        let outcome = match fetch_with_redirects(&client, &url, 8).await {
            Ok(o) => o,
            Err(e) => {
                emit(CrawlEvent::Error {
                    message: format!("Fetch failed for {url}: {e}"),
                });
                link_statuses.insert(url.clone(), 0);
                continue;
            }
        };

        link_statuses.insert(url.clone(), outcome.status);
        link_statuses.insert(outcome.final_url.clone(), outcome.status);

        // Treat non-HTML responses (e.g. text/markdown, text/plain, application/json, images) as assets, not pages
        if !is_html_response(&outcome.headers, outcome.status) && depth > 0 {
            continue;
        }

        let extracted = extract_html(&outcome.final_url, &outcome.body);

        // Enqueue discovered internal HTML links (skipping asset extensions & capping query variants per base path)
        if depth < config.max_depth && outcome.status < 400 {
            for link in &extracted.links {
                if link.is_internal {
                    if let Some(target) = &link.resolved_url {
                        if let Ok(tu) = Url::parse(target) {
                            if tu.host_str() == Some(seed_host.as_str())
                                && !is_non_html_asset_path(tu.path())
                            {
                                if let Some(q) = tu.query() {
                                    if !q.is_empty() {
                                        let base = base_path_key(&tu);
                                        let seen_q =
                                            query_variants_by_base.entry(base).or_default();
                                        if !seen_q.contains(q)
                                            && seen_q.len() >= config.max_query_variants
                                        {
                                            continue;
                                        }
                                        seen_q.insert(q.to_string());
                                    }
                                }
                                let key = normalize_visit_key(target);
                                if visited.insert(key) {
                                    queue.push_back((target.clone(), depth + 1));
                                }
                            }
                        }
                    }
                }
            }
        }

        // Probe OG image on first 10 pages (or unique OG images)
        let mut image_probes = BTreeMap::new();
        if page_evidences.len() < 10 {
            let final_base = Url::parse(&outcome.final_url).ok();
            if let Some(raw) = extracted
                .og_tags
                .get("og:image:secure_url")
                .or_else(|| extracted.og_tags.get("og:image"))
                .and_then(|v| v.first())
            {
                let resolved = sitedr_core::html::resolve_url(final_base.as_ref(), raw);
                if resolved.starts_with("http://") || resolved.starts_with("https://") {
                    let probe = probe_image(&client, &resolved).await;
                    image_probes.insert(resolved, probe);
                }
            }
        }

        let ev = PageEvidence {
            url: outcome.requested_url,
            final_url: outcome.final_url.clone(),
            status: outcome.status,
            headers: outcome.headers,
            redirect_chain: outcome.redirect_chain,
            html: outcome.body,
            fetch_duration_ms: outcome.duration_ms,
            depth,
            image_probes,
            tls: origin_tls.clone(),
            rendered: None,
        };
        page_evidences.push(ev);

        emit(CrawlEvent::PageFetched {
            url: outcome.final_url,
            status: outcome.status,
            fetched: page_evidences.len(),
            max_pages: config.max_pages,
        });
    }

    // 5. Selective Level 2 Browser Worker pass on template-cluster representatives
    if config.enable_browser_worker && !cancel.is_cancelled() {
        if let Some(worker_script) = find_worker_script() {
            let preliminary_pages: Vec<PageInspectionResult> = page_evidences
                .iter()
                .map(|p| analyze_page(p, Some(&robots_parsed), None))
                .collect();
            let clusters = build_template_clusters(&preliminary_pages, 2);
            let mut targets: Vec<String> = Vec::new();
            for c in &clusters {
                for rep in &c.representative_urls {
                    if !targets.contains(rep) {
                        targets.push(rep.clone());
                    }
                }
            }

            let mut failed_clusters: HashSet<String> = HashSet::new();
            for target_url in &targets {
                if cancel.is_cancelled() {
                    break;
                }
                if let Some(page_ev) = page_evidences
                    .iter_mut()
                    .find(|p| &p.final_url == target_url)
                {
                    if let Ok(rendered) =
                        run_browser_audit(&worker_script, target_url, config.run_lighthouse, 25_000)
                            .await
                    {
                        let overflow = rendered.scroll_width.saturating_sub(rendered.client_width);
                        let has_failure = overflow > 1
                            || !rendered.page_errors.is_empty()
                            || !rendered.axe_violations.is_empty();
                        if has_failure {
                            let tid = extract_html(&page_ev.final_url, &page_ev.html).template_id;
                            failed_clusters.insert(tid);
                        }
                        page_ev.rendered = Some(rendered);
                        emit(CrawlEvent::BrowserAudited {
                            url: target_url.clone(),
                            overflow_px: overflow,
                        });
                    }
                }
            }

            // Expand-on-failure: audit up to 2 additional pages per failing cluster
            for c in &clusters {
                if !failed_clusters.contains(&c.template_id) || cancel.is_cancelled() {
                    continue;
                }
                let mut extra = 0usize;
                for url in &c.sample_urls {
                    if extra >= 2 || targets.contains(url) {
                        continue;
                    }
                    if let Some(page_ev) = page_evidences.iter_mut().find(|p| &p.final_url == url) {
                        if let Ok(rendered) =
                            run_browser_audit(&worker_script, url, false, 20_000).await
                        {
                            let overflow =
                                rendered.scroll_width.saturating_sub(rendered.client_width);
                            page_ev.rendered = Some(rendered);
                            extra += 1;
                            emit(CrawlEvent::BrowserAudited {
                                url: url.clone(),
                                overflow_px: overflow,
                            });
                        }
                    }
                }
            }
        }
    }

    let site_ev = SiteEvidence {
        seed_url: config.seed_url,
        robots_txt,
        robots_status,
        llms_txt,
        llms_full_txt,
        sitemap_urls,
        sitemap_warnings,
        pages: page_evidences,
        link_statuses,
    };

    let report = analyze_site(&site_ev, run_id.clone(), Utc::now().to_rfc3339());
    emit(CrawlEvent::Completed {
        run_id,
        pages: report.summary.pages_analyzed,
        errors: report.summary.total_errors,
        warnings: report.summary.total_warnings,
    });

    Ok(report)
}

async fn fetch_text_best_effort(client: &Client, url: &str) -> Option<(u16, String)> {
    let outcome = fetch_with_redirects(client, url, 5).await.ok()?;
    Some((outcome.status, outcome.body))
}

async fn fetch_sitemap_text(client: &Client, url: &str) -> Option<(u16, String)> {
    let resp = client.get(url).send().await.ok()?;
    let status = resp.status().as_u16();
    let bytes = resp.bytes().await.ok()?;
    // Handle .gz compressed sitemaps transparently
    if url.ends_with(".gz") || (bytes.len() >= 2 && bytes[0] == 0x1f && bytes[1] == 0x8b) {
        let mut decoder = GzDecoder::new(&bytes[..]);
        let mut s = String::new();
        if decoder.read_to_string(&mut s).is_ok() {
            return Some((status, s));
        }
    }
    Some((status, String::from_utf8_lossy(&bytes).into_owned()))
}

fn normalize_visit_key(url: &str) -> String {
    url.trim().trim_end_matches('/').to_string()
}

fn base_path_key(u: &Url) -> String {
    format!(
        "{}://{}{}",
        u.scheme(),
        u.host_str().unwrap_or(""),
        u.path().trim_end_matches('/')
    )
}

fn is_non_html_asset_path(path: &str) -> bool {
    let lower = path.to_ascii_lowercase();
    let Some(ext) = lower.rsplit('.').next() else {
        return false;
    };
    if !lower.contains('.') || ext.contains('/') {
        return false;
    }
    matches!(
        ext,
        "md" | "markdown"
            | "mdx"
            | "txt"
            | "rst"
            | "tex"
            | "bib"
            | "log"
            | "json"
            | "xml"
            | "rss"
            | "atom"
            | "yaml"
            | "yml"
            | "toml"
            | "csv"
            | "tsv"
            | "png"
            | "jpg"
            | "jpeg"
            | "gif"
            | "webp"
            | "avif"
            | "svg"
            | "ico"
            | "bmp"
            | "tiff"
            | "pdf"
            | "zip"
            | "gz"
            | "tar"
            | "tgz"
            | "7z"
            | "rar"
            | "mp3"
            | "wav"
            | "ogg"
            | "flac"
            | "mp4"
            | "webm"
            | "mov"
            | "avi"
            | "mkv"
            | "woff"
            | "woff2"
            | "ttf"
            | "otf"
            | "eot"
            | "css"
            | "js"
            | "mjs"
            | "cjs"
            | "map"
            | "wasm"
            | "webmanifest"
            | "tartlet"
            | "ecdc"
            | "bpe"
            | "stl"
            | "obj"
            | "glb"
            | "gltf"
    )
}

fn is_html_response(headers: &BTreeMap<String, Vec<String>>, status: u16) -> bool {
    if status >= 400 {
        return true;
    }
    for (k, vals) in headers {
        if k.eq_ignore_ascii_case("content-type") {
            return vals.iter().any(|v| {
                let ct = v.to_ascii_lowercase();
                ct.contains("text/html") || ct.contains("application/xhtml")
            });
        }
    }
    true
}
