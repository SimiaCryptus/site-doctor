use anyhow::Result;
use flate2::read::{DeflateDecoder, GzDecoder, ZlibDecoder};
use reqwest::Client;
use sitedr_core::RedirectHop;
use std::collections::BTreeMap;
use std::io::Read;
use std::time::Instant;
use url::Url;

const MAX_BODY_BYTES: usize = 5 * 1024 * 1024;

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
        // Disable reqwest's transparent decompression so resp.headers() retains the
        // server's actual Content-Encoding / Content-Length headers; we explicitly
        // send Accept-Encoding and decompress response bodies in `fetch_with_redirects`.
        .no_gzip()
        .no_brotli()
        .no_deflate()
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
        let resp = client
            .get(&current)
            .header(reqwest::header::ACCEPT_ENCODING, "br, gzip, deflate")
            .send()
            .await?;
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
            let loc = headers.get("location").and_then(|v| v.first()).cloned();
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
            let decoded = decompress_body(&bytes, headers.get("content-encoding"), MAX_BODY_BYTES);
            String::from_utf8_lossy(&decoded).into_owned()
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

/// Decompresses an HTTP response body according to its `Content-Encoding` header(s),
/// capping output at `max_bytes` to guard against decompression bombs.
/// Falls back to raw bytes (capped at `max_bytes`) if decoding fails.
pub(crate) fn decompress_body(
    raw: &[u8],
    encoding_headers: Option<&Vec<String>>,
    max_bytes: usize,
) -> Vec<u8> {
    let encodings: Vec<String> = encoding_headers
        .into_iter()
        .flat_map(|vals| vals.iter())
        .flat_map(|v| v.split(','))
        .map(|tok| tok.trim().to_ascii_lowercase())
        .filter(|tok| !tok.is_empty() && tok != "identity")
        .collect();

    if encodings.is_empty() {
        return raw[..raw.len().min(max_bytes)].to_vec();
    }

    let mut current: Vec<u8> = raw.to_vec();
    // Per RFC 9110, multiple encodings are applied in listed order, so decode in reverse.
    for enc in encodings.iter().rev() {
        let decoded = match enc.as_str() {
            "br" => {
                let mut reader = brotli_decompressor::Decompressor::new(&current[..], 4096)
                    .take(max_bytes as u64);
                let mut out = Vec::new();
                reader.read_to_end(&mut out).map(|_| out)
            }
            "gzip" | "x-gzip" => {
                let mut reader = GzDecoder::new(&current[..]).take(max_bytes as u64);
                let mut out = Vec::new();
                reader.read_to_end(&mut out).map(|_| out)
            }
            "deflate" => {
                let mut zlib_reader = ZlibDecoder::new(&current[..]).take(max_bytes as u64);
                let mut out = Vec::new();
                match zlib_reader.read_to_end(&mut out) {
                    Ok(_) => Ok(out),
                    Err(_) => {
                        let mut raw_reader =
                            DeflateDecoder::new(&current[..]).take(max_bytes as u64);
                        let mut fallback = Vec::new();
                        raw_reader.read_to_end(&mut fallback).map(|_| fallback)
                    }
                }
            }
            _ => {
                return current[..current.len().min(max_bytes)].to_vec();
            }
        };

        match decoded {
            Ok(bytes) => current = bytes,
            Err(_) => return raw[..raw.len().min(max_bytes)].to_vec(),
        }
    }

    current
}

#[cfg(test)]
mod tests {
    use super::*;
    use flate2::write::{GzEncoder, ZlibEncoder};
    use flate2::Compression;
    use std::io::Write;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    #[test]
    fn decompress_body_handles_gzip_deflate_and_identity() {
        let html = b"<!doctype html><html><body>Hello Site Doctor!</body></html>".repeat(60);

        let mut gz = GzEncoder::new(Vec::new(), Compression::default());
        gz.write_all(&html).unwrap();
        let gz_bytes = gz.finish().unwrap();
        assert_eq!(
            decompress_body(&gz_bytes, Some(&vec!["gzip".into()]), MAX_BODY_BYTES),
            html
        );

        let mut zl = ZlibEncoder::new(Vec::new(), Compression::default());
        zl.write_all(&html).unwrap();
        let zl_bytes = zl.finish().unwrap();
        assert_eq!(
            decompress_body(&zl_bytes, Some(&vec!["deflate".into()]), MAX_BODY_BYTES),
            html
        );

        assert_eq!(
            decompress_body(&html, Some(&vec!["identity".into()]), MAX_BODY_BYTES),
            html
        );
        assert_eq!(decompress_body(&html, None, MAX_BODY_BYTES), html);
    }

    #[tokio::test]
    async fn fetch_preserves_content_encoding_and_decompresses_gzip() {
        let html = format!(
            "<!doctype html><html><head><title>Compressed</title></head><body>{}</body></html>",
            "x".repeat(3000)
        );
        let mut gz = GzEncoder::new(Vec::new(), Compression::default());
        gz.write_all(html.as_bytes()).unwrap();
        let gz_bytes = gz.finish().unwrap();

        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();

        let gz_clone = gz_bytes.clone();
        let server = tokio::spawn(async move {
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut req_buf = [0u8; 2048];
            let n = socket.read(&mut req_buf).await.unwrap();
            let req_text = String::from_utf8_lossy(&req_buf[..n]).to_ascii_lowercase();
            assert!(
                req_text.contains("accept-encoding:")
                    && req_text.contains("gzip")
                    && req_text.contains("br"),
                "expected Accept-Encoding header with br and gzip, got:\n{req_text}"
            );

            let header = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Encoding: gzip\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                gz_clone.len()
            );
            socket.write_all(header.as_bytes()).await.unwrap();
            socket.write_all(&gz_clone).await.unwrap();
        });

        let client = build_http_client("SiteDoctorTest/0.1", 5).unwrap();
        let outcome = fetch_with_redirects(&client, &format!("http://{addr}/"), 3)
            .await
            .unwrap();
        server.await.unwrap();

        assert_eq!(outcome.status, 200);
        assert_eq!(
            outcome.headers.get("content-encoding"),
            Some(&vec!["gzip".to_string()])
        );
        assert_eq!(outcome.body, html);
    }
}
