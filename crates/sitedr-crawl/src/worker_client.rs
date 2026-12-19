use anyhow::{anyhow, Result};
use serde::{Deserialize, Serialize};
use sitedr_core::RenderedEvidence;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::Command;

#[derive(Serialize)]
struct WorkerRequest<'a> {
    id: &'a str,
    method: &'a str,
    params: WorkerParams<'a>,
}

#[derive(Serialize)]
struct WorkerParams<'a> {
    url: &'a str,
    run_lighthouse: bool,
    timeout_ms: u64,
}

#[derive(Deserialize)]
struct WorkerResponse {
    #[allow(dead_code)]
    id: String,
    result: Option<RenderedEvidence>,
    error: Option<String>,
}

/// Discovers the optional Node.js browser worker script (`worker/dist/index.js`).
pub fn find_worker_script() -> Option<PathBuf> {
    if let Ok(env_path) = std::env::var("SITEDR_WORKER_PATH") {
        let p = PathBuf::from(env_path);
        if p.is_file() {
            return Some(p);
        }
    }
    let candidates = [
        PathBuf::from("worker/dist/index.js"),
        PathBuf::from("../worker/dist/index.js"),
        PathBuf::from("../../worker/dist/index.js"),
    ];
    candidates.into_iter().find(|p| p.is_file())
}

pub fn worker_available() -> bool {
    find_worker_script().is_some()
}

/// Invokes the isolated Node.js Playwright/axe-core/Lighthouse worker over NDJSON stdio
/// to collect Level 2 rendered & Level 3B runtime network evidence for a single URL.
pub async fn run_browser_audit(
    worker_script: &Path,
    url: &str,
    run_lighthouse: bool,
    timeout_ms: u64,
) -> Result<RenderedEvidence> {
    let mut child = Command::new("node")
        .arg(worker_script)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()?;

    let mut stdin = child
        .stdin
        .take()
        .ok_or_else(|| anyhow!("failed to open worker stdin"))?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| anyhow!("failed to open worker stdout"))?;

    let req = WorkerRequest {
        id: "req-1",
        method: "audit_page",
        params: WorkerParams {
            url,
            run_lighthouse,
            timeout_ms,
        },
    };
    let line = format!("{}\n", serde_json::to_string(&req)?);
    stdin.write_all(line.as_bytes()).await?;
    stdin.flush().await?;
    drop(stdin);

    let mut reader = BufReader::new(stdout).lines();
    let resp_line = tokio::time::timeout(
        std::time::Duration::from_millis(timeout_ms + 10_000),
        reader.next_line(),
    )
    .await??
    .ok_or_else(|| anyhow!("browser worker exited without response"))?;

    let _ = child.wait().await;
    let parsed: WorkerResponse = serde_json::from_str(&resp_line)?;
    if let Some(err) = parsed.error {
        return Err(anyhow!("browser worker error: {err}"));
    }
    parsed
        .result
        .ok_or_else(|| anyhow!("browser worker returned empty result"))
}
