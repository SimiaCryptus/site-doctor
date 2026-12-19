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
                concurrency,
                enable_browser_worker,
                run_lighthouse: lighthouse,
                ..Default::default()
            };
            let run_id = Uuid::new_v4().to_string();
            let report =
                crawl_and_audit_site(cfg, run_id, CancellationToken::new(), None).await?;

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
                println!("Site Doctor Preview: {} (HTTP {})", res.final_url, res.status);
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
            let outcome = sitedr_crawl::transport::fetch_with_redirects(&client, &robots_url, 5).await?;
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
    }

    Ok(())
}

fn default_db_path() -> PathBuf {
    let base = std::env::var_os("XDG_DATA_HOME")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local/share")))
        .unwrap_or_else(|| PathBuf::from("."));
    base.join("site-doctor").join("audits.db")
}
