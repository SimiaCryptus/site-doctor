use reqwest::Client;
use sitedr_core::ImageProbe;

/// Probes an image URL using a partial Range GET (first 64 KiB) to determine HTTP status,
/// MIME type, Content-Length, and pixel dimensions without downloading huge assets.
pub async fn probe_image(client: &Client, url: &str) -> ImageProbe {
    let resp = match client
        .get(url)
        .header(reqwest::header::RANGE, "bytes=0-65535")
        .send()
        .await
    {
        Ok(r) => r,
        Err(e) => {
            return ImageProbe {
                url: url.to_string(),
                status: 0,
                content_type: None,
                byte_size: None,
                width: None,
                height: None,
                error: Some(e.to_string()),
            };
        }
    };

    let status = resp.status().as_u16();
    let content_type = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string());

    // Parse total size from Content-Range ("bytes 0-65535/123456") or Content-Length
    let byte_size = resp
        .headers()
        .get(reqwest::header::CONTENT_RANGE)
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.rsplit('/').next())
        .and_then(|n| n.parse::<u64>().ok())
        .or_else(|| {
            resp.headers()
                .get(reqwest::header::CONTENT_LENGTH)
                .and_then(|v| v.to_str().ok())
                .and_then(|n| n.parse::<u64>().ok())
        });

    let bytes = resp.bytes().await.unwrap_or_default();
    let (width, height) = match imagesize::blob_size(&bytes) {
        Ok(sz) => (Some(sz.width as u32), Some(sz.height as u32)),
        Err(_) => (None, None),
    };

    ImageProbe {
        url: url.to_string(),
        status,
        content_type,
        byte_size: byte_size.or_else(|| {
            if !bytes.is_empty() {
                Some(bytes.len() as u64)
            } else {
                None
            }
        }),
        width,
        height,
        error: None,
    }
}
