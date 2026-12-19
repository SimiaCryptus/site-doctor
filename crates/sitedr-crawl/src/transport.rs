use anyhow::Result;
use reqwest::Client;
use sitedr_core::RedirectHop;
use std::collections::BTreeMap;
use std::time::Instant;
use url::Url;

pub struct FetchOutcome {
    pub requested_url: String,
    pub final_url: String,
    pub status: u16,
    pub headers: BTreeMap<String, Vec<String>>,
    pub redirect_chain: Vec<RedirectHop>,
    pub body: String,
    pub duration_ms: u64,
}

pub fn build_http_client(user_agent: &str, timeout_secs: u64) -> Result<Client> {
    let client = Client::builder()
        .user_agent(user_agent)
        .redirect(reqwest::redirect::Policy::none())
        .timeout(std::time::Duration::from_secs(timeout_secs))
        .build()?;
    Ok(client)
}

/// Performs a GET request while manually tracing every redirect hop (up to `max_hops`).
pub async fn fetch_with_redirects(
    client: &Client,
    url_str: &str,
    max_hops: usize,
) -> Result<FetchOutcome> {
    let total_start = Instant::now();
    let mut current = url_str.to_string();
    let mut chain = Vec::new();

    for _ in 0..=max_hops {
        let hop_start = Instant::now();
        let resp = client.get(&current).send().await?;
        let status = resp.status().as_u16();
        let hop_ms = hop_start.elapsed().as_millis() as u64;

        let mut headers: BTreeMap<String, Vec<String>> = BTreeMap::new();
        for (name, val) in resp.headers() {
            if let Ok(v) = val.to_str() {
                headers
                    .entry(name.as_str().to_ascii_lowercase())
                    .or_default()
                    .push(v.to_string());
            }
        }

        if matches!(status, 301 | 302 | 303 | 307 | 308) {
            let loc = headers
                .get("location")
                .and_then(|v| v.first())
                .cloned();
            chain.push(RedirectHop {
                url: current.clone(),
                status,
                location: loc.clone(),
                duration_ms: hop_ms,
            });
            if let Some(location) = loc {
                let next = Url::parse(&current)
                    .ok()
                    .and_then(|b| b.join(&location).ok())
                    .map(|u| u.to_string())
                    .unwrap_or(location);
                current = next;
                continue;
            }
        }

        let content_type = headers
            .get("content-type")
            .and_then(|v| v.first())
            .map(|s| s.to_ascii_lowercase())
            .unwrap_or_default();

        // Only read text/html/xml/json/plain bodies (cap at 5 MB to protect memory)
        let body = if content_type.is_empty()
            || content_type.contains("text/")
            || content_type.contains("html")
            || content_type.contains("xml")
            || content_type.contains("json")
        {
            let bytes = resp.bytes().await?;
            let capped = if bytes.len() > 5 * 1024 * 1024 {
                &bytes[..5 * 1024 * 1024]
            } else {
                &bytes[..]
            };
            String::from_utf8_lossy(capped).into_owned()
        } else {
            String::new()
        };

        return Ok(FetchOutcome {
            requested_url: url_str.to_string(),
            final_url: current,
            status,
            headers,
            redirect_chain: chain,
            body,
            duration_ms: total_start.elapsed().as_millis() as u64,
        });
    }

    Ok(FetchOutcome {
        requested_url: url_str.to_string(),
        final_url: current,
        status: 310,
        headers: BTreeMap::new(),
        redirect_chain: chain,
        body: String::new(),
        duration_ms: total_start.elapsed().as_millis() as u64,
    })
}
