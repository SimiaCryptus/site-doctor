mod server;

use anyhow::Result;
use clap::{Parser, Subcommand};
use sitedr_core::{evaluate_robots, parse_robots_txt, SiteAuditReport};
use sitedr_crawl::{crawl_and_audit_site, inspect_single_url, CrawlConfig};
use sitedr_store::{diff_reports, export, AuditStore};
use std::net::SocketAddr;
use std::path::PathBuf;
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

#[derive(Parser)]
#[command(
    name = "sitedr",
    version,
    about = "Site Doctor — Website visibility, identity, exposure, and compatibility inspector"
)]
struct Cli {
    #[command(subcommand)]
    command: Commands,
}

#[derive(Subcommand)]
enum Commands {
    /// Start the local Site Doctor web UI and API server
    Serve {
        #[arg(long, default_value = "127.0.0.1")]
        host: String,
        #[arg(long, default_value_t = 7880)]
        port: u16,
        #[arg(long)]
        db: Option<PathBuf>,
    },
    /// Run a full site-wide crawl and diagnostic audit
    Audit {
        url: String,
        #[arg(long, default_value_t = 50)]
        max_pages: usize,
        #[arg(long, default_value_t = 4)]
        max_depth: usize,
        #[arg(long, default_value_t = 5)]
        max_query_variants: usize,
        #[arg(long, default_value_t = 6)]
        concurrency: usize,
        #[arg(long, default_value = "off")]
        browser: String,
        #[arg(long)]
        lighthouse: bool,
        #[arg(long, default_value = "json")]
        format: String,
        #[arg(short, long)]
        out: Option<PathBuf>,
        #[arg(long, default_value = "none")]
        fail_on: String,
    },
    /// Inspect a single URL's social previews and observer views
    Preview {
        url: String,
        #[arg(long)]
        json: bool,
        #[arg(long)]
        browser: bool,
    },
    /// Test a crawler user-agent against a site's robots.txt
    Robots {
        url: String,
        #[arg(long, default_value = "GPTBot")]
        agent: String,
        #[arg(long, default_value = "/")]
        path: String,
    },
    /// Compare two saved .sitedr.json audit reports for regressions
    Diff {
        baseline: PathBuf,
        current: PathBuf,
        #[arg(long)]
        fail_on_regressions: bool,
    },
    /// Crawl one or more sites with Site Doctor + Playwright to generate an interactive page-level map report
    Map {
        /// Seed URL(s) to crawl
        urls: Vec<String>,
        /// Recursively discover and crawl linked subdomains of this domain (repeatable)
        #[arg(long = "allow-domain")]
        allow_domains: Vec<String>,
        /// Load additional seed URLs from a text file, JSON array, or module-health.json
        #[arg(long = "seeds-file")]
        seeds_files: Vec<PathBuf>,
        /// HTML report output path
        #[arg(short, long, default_value = "site-map.html")]
        out: PathBuf,
        /// JSON report output path (defaults to <out-stem>.json)
        #[arg(long)]
        json: Option<PathBuf>,
        /// Directory for Playwright snapshots (defaults to <out-dir>/snapshots)
        #[arg(long)]
        snapshots_dir: Option<PathBuf>,
        /// Re-render HTML report from an existing JSON file without re-crawling
        #[arg(long)]
        from_json: Option<PathBuf>,
        /// Custom report title
        #[arg(long)]
        title: Option<String>,
        /// Optional back-link URL displayed in the report header
        #[arg(long)]
        home_url: Option<String>,
        /// Max pages per site
        #[arg(long, default_value_t = 120)]
        max_pages: usize,
        /// Max BFS crawl depth per site
        #[arg(long, default_value_t = 4)]
        max_depth: usize,
        /// Max distinct query-string variants per base path (default: 5)
        #[arg(long, default_value_t = 5)]
        max_query_variants: usize,
        /// Max sitemap-only or JS-rendered extra pages per site
        #[arg(long, default_value_t = 40)]
        max_orphans: usize,
        /// Concurrent sitedr site audits
        #[arg(long, default_value_t = 3)]
        site_concurrency: usize,
        /// Concurrent Playwright page loads
        #[arg(long, default_value_t = 4)]
        pw_concurrency: usize,
        /// Playwright navigation timeout in milliseconds
        #[arg(long, default_value_t = 20000)]
        pw_timeout: u64,
        /// Only crawl sites whose URL, host, or label matches this substring
        #[arg(long)]
        filter: Option<String>,
        /// Skip Playwright snapshots, console logs, and network waterfall capture
        #[arg(long)]
        no_playwright: bool,
        /// Skip inspecting sitemap-only orphan pages
        #[arg(long)]
        no_sitemap_orphans: bool,
        /// Comma-separated viewports for Playwright snapshots (presets: desktop,laptop,tablet,mobile or name:WxH)
        #[arg(long)]
        viewports: Option<String>,
        /// Minimum element width & height in px for annotated DOM placement attributes (default: 16)
        #[arg(long)]
        dom_min_px: Option<u32>,
        /// Max element area % of nearest annotated parent to include in annotated DOM (default: 90)
        #[arg(long)]
        dom_max_parent_pct: Option<u32>,
    },
}

#[tokio::main]
async fn main() -> Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("warn")),
        )
        .init();

    let cli = Cli::parse();

    match cli.command {
        Commands::Serve { host, port, db } => {
            let db_path = db.unwrap_or_else(default_db_path);
            let store = AuditStore::open(&db_path)?;
            let addr: SocketAddr = format!("{host}:{port}").parse()?;
            server::run_server(addr, store).await?;
        }
        Commands::Audit {
            url,
            max_pages,
            max_depth,
            max_query_variants,
            concurrency,
            browser,
            lighthouse,
            format,
            out,
            fail_on,
        } => {
            let enable_browser_worker = match browser.as_str() {
                "on" | "true" => true,
                "auto" => sitedr_crawl::worker_available(),
                _ => false,
            };
            let cfg = CrawlConfig {
                seed_url: url,
                max_pages,
                max_depth,
                max_query_variants,
                concurrency,
                enable_browser_worker,
                run_lighthouse: lighthouse,
                ..Default::default()
            };
            let run_id = Uuid::new_v4().to_string();
            let report = crawl_and_audit_site(cfg, run_id, CancellationToken::new(), None).await?;

            let rendered = match format.as_str() {
                "markdown" | "md" => export::export_markdown(&report),
                "sarif" => serde_json::to_string_pretty(&export::export_sarif(&report))?,
                "html" => export::export_html(&report),
                _ => serde_json::to_string_pretty(&report)?,
            };

            if let Some(out_path) = out {
                std::fs::write(&out_path, &rendered)?;
                eprintln!(
                    "Wrote Site Doctor report ({} pages, {} errors, {} warnings) to {}",
                    report.summary.pages_analyzed,
                    report.summary.total_errors,
                    report.summary.total_warnings,
                    out_path.display()
                );
            } else {
                println!("{rendered}");
            }

            if (fail_on == "error" && report.summary.total_errors > 0)
                || (fail_on == "warning"
                    && (report.summary.total_errors > 0 || report.summary.total_warnings > 0))
            {
                std::process::exit(1);
            }
        }
        Commands::Preview { url, json, browser } => {
            let res = inspect_single_url(&url, browser, false).await?;
            if json {
                println!("{}", serde_json::to_string_pretty(&res)?);
            } else {
                println!(
                    "Site Doctor Preview: {} (HTTP {})",
                    res.final_url, res.status
                );
                println!("------------------------------------------------------------");
                for card in &res.social.cards {
                    println!(
                        "[{}] ({}) Title: {} | Image: {}",
                        card.platform,
                        card.card_type,
                        card.title,
                        card.image_url.as_deref().unwrap_or("(none)")
                    );
                }
                println!("\nObserver Verdicts:");
                for obs in &res.observers {
                    println!("  - {}: {}", obs.label, obs.verdict);
                }
            }
        }
        Commands::Robots { url, agent, path } => {
            let parsed = url::Url::parse(&url)?;
            let robots_url = format!(
                "{}://{}/robots.txt",
                parsed.scheme(),
                parsed.host_str().unwrap_or("")
            );
            let client = sitedr_crawl::transport::build_http_client("SiteDoctorBot/0.1", 15)?;
            let outcome =
                sitedr_crawl::transport::fetch_with_redirects(&client, &robots_url, 5).await?;
            let report = parse_robots_txt(&outcome.body, Some(outcome.status));
            let eval = evaluate_robots(&report, &agent, &path);
            println!("{}", serde_json::to_string_pretty(&eval)?);
        }
        Commands::Diff {
            baseline,
            current,
            fail_on_regressions,
        } => {
            let base: SiteAuditReport = serde_json::from_str(&std::fs::read_to_string(baseline)?)?;
            let curr: SiteAuditReport = serde_json::from_str(&std::fs::read_to_string(current)?)?;
            let diff = diff_reports(&base, &curr);
            println!("{}", serde_json::to_string_pretty(&diff)?);
            if fail_on_regressions && !diff.new_findings.is_empty() {
                std::process::exit(1);
            }
        }
        Commands::Map {
            urls,
            allow_domains,
            seeds_files,
            out,
            json,
            snapshots_dir,
            from_json,
            title,
            home_url,
            max_pages,
            max_depth,
            max_query_variants,
            max_orphans,
            site_concurrency,
            pw_concurrency,
            pw_timeout,
            filter,
            no_playwright,
            no_sitemap_orphans,
            viewports,
            dom_min_px,
            dom_max_parent_pct,
        } => {
            let script_path = find_map_script().ok_or_else(|| {
                anyhow::anyhow!(
                    "Site Doctor map worker script (worker/crawl-map.mjs) not found. Set SITEDR_MAP_SCRIPT or run from the site-doctor repo."
                )
            })?;
            let current_exe = std::env::current_exe()?;
            let mut cmd = std::process::Command::new("node");
            cmd.arg(&script_path)
                .arg("--sitedr")
                .arg(&current_exe)
                .arg("--output")
                .arg(&out)
                .arg("--max-pages")
                .arg(max_pages.to_string())
                .arg("--max-depth")
                .arg(max_depth.to_string())
                .arg("--max-query-variants")
                .arg(max_query_variants.to_string())
                .arg("--max-orphans")
                .arg(max_orphans.to_string())
                .arg("--site-concurrency")
                .arg(site_concurrency.to_string())
                .arg("--pw-concurrency")
                .arg(pw_concurrency.to_string())
                .arg("--pw-timeout")
                .arg(pw_timeout.to_string());

            for d in &allow_domains {
                cmd.arg("--allow-domain").arg(d);
            }
            for f in &seeds_files {
                cmd.arg("--seeds-file").arg(f);
            }
            if let Some(j) = &json {
                cmd.arg("--json").arg(j);
            }
            if let Some(s) = &snapshots_dir {
                cmd.arg("--snapshots-dir").arg(s);
            }
            if let Some(fj) = &from_json {
                cmd.arg("--from-json").arg(fj);
            }
            if let Some(t) = &title {
                cmd.arg("--title").arg(t);
            }
            if let Some(h) = &home_url {
                cmd.arg("--home-url").arg(h);
            }
            if let Some(fl) = &filter {
                cmd.arg("--filter").arg(fl);
            }
            if no_playwright {
                cmd.arg("--no-playwright");
            }
            if no_sitemap_orphans {
                cmd.arg("--no-sitemap-orphans");
            }
            if let Some(vp) = &viewports {
                cmd.arg("--viewports").arg(vp);
            }
            if let Some(min_px) = dom_min_px {
                cmd.arg("--dom-min-px").arg(min_px.to_string());
            }
            if let Some(max_pct) = dom_max_parent_pct {
                cmd.arg("--dom-max-parent-pct").arg(max_pct.to_string());
            }
            for u in &urls {
                cmd.arg(u);
            }

            let status = cmd.status()?;
            if !status.success() {
                std::process::exit(status.code().unwrap_or(1));
            }
        }
    }

    Ok(())
}

fn find_map_script() -> Option<PathBuf> {
    if let Ok(env_path) = std::env::var("SITEDR_MAP_SCRIPT") {
        let p = PathBuf::from(env_path);
        if p.is_file() {
            return Some(p);
        }
    }
    let mut candidates = vec![
        PathBuf::from("worker/crawl-map.mjs"),
        PathBuf::from("../worker/crawl-map.mjs"),
    ];
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push(dir.join("worker/crawl-map.mjs"));
            candidates.push(dir.join("../worker/crawl-map.mjs"));
            candidates.push(dir.join("../../worker/crawl-map.mjs"));
        }
    }
    candidates.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../worker/crawl-map.mjs"));
    candidates.into_iter().find(|p| p.is_file())
}

fn default_db_path() -> PathBuf {
    let base = std::env::var_os("XDG_DATA_HOME")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local/share")))
        .unwrap_or_else(|| PathBuf::from("."));
    base.join("site-doctor").join("audits.db")
}
