use anyhow::{anyhow, Result};
use chrono::Utc;
use rustls::pki_types::ServerName;
use sitedr_core::TlsCertInfo;
use std::sync::Arc;
use tokio::net::TcpStream;
use tokio_rustls::TlsConnector;
use url::Url;
use x509_parser::extensions::GeneralName;
use x509_parser::prelude::*;

/// Connects directly over TLS using `rustls` + `webpki-roots` to inspect the server's
/// negotiated protocol version and X.509 certificate chain.
pub async fn inspect_tls_cert(url_str: &str) -> Result<TlsCertInfo> {
    let url = Url::parse(url_str)?;
    if url.scheme() != "https" {
        return Err(anyhow!("not an https URL"));
    }
    let host = url
        .host_str()
        .ok_or_else(|| anyhow!("missing host in URL"))?
        .to_string();
    let port = url.port().unwrap_or(443);

    let mut root_store = rustls::RootCertStore::empty();
    root_store.extend(webpki_roots::TLS_SERVER_ROOTS.iter().cloned());

    let provider = Arc::new(rustls::crypto::ring::default_provider());
    let config = rustls::ClientConfig::builder_with_provider(provider)
        .with_safe_default_protocol_versions()?
        .with_root_certificates(root_store)
        .with_no_client_auth();

    let connector = TlsConnector::from(Arc::new(config));
    let tcp = tokio::time::timeout(
        std::time::Duration::from_secs(8),
        TcpStream::connect((host.as_str(), port)),
    )
    .await??;

    let server_name = ServerName::try_from(host.clone())
        .map_err(|_| anyhow!("invalid TLS server name: {host}"))?;
    let tls_stream = tokio::time::timeout(
        std::time::Duration::from_secs(8),
        connector.connect(server_name, tcp),
    )
    .await??;

    let (_, conn) = tls_stream.get_ref();
    let protocol = conn
        .protocol_version()
        .map(|v| format!("{v:?}"))
        .unwrap_or_else(|| "Unknown".into());

    let certs = conn
        .peer_certificates()
        .ok_or_else(|| anyhow!("server returned no peer certificates"))?;
    let leaf = certs
        .first()
        .ok_or_else(|| anyhow!("empty certificate chain"))?;

    let (_, parsed) =
        parse_x509_certificate(leaf.as_ref()).map_err(|e| anyhow!("X.509 parse error: {e}"))?;

    let subject = parsed.subject().to_string();
    let issuer = parsed.issuer().to_string();
    let validity = parsed.validity();
    let not_before = validity
        .not_before
        .to_rfc2822()
        .unwrap_or_else(|_| "unknown".into());
    let not_after = validity
        .not_after
        .to_rfc2822()
        .unwrap_or_else(|_| "unknown".into());
    let now_ts = Utc::now().timestamp();
    let exp_ts = validity.not_after.timestamp();
    let days_remaining = (exp_ts - now_ts) / 86_400;

    let mut sans = Vec::new();
    if let Ok(Some(san_ext)) = parsed.subject_alternative_name() {
        for name in &san_ext.value.general_names {
            if let GeneralName::DNSName(dns) = name {
                sans.push((*dns).to_string());
            }
        }
    }

    let hostname_matches = sans.iter().any(|s| dns_matches(s, &host))
        || subject
            .to_ascii_lowercase()
            .contains(&host.to_ascii_lowercase());

    Ok(TlsCertInfo {
        protocol,
        subject,
        issuer,
        sans,
        not_before,
        not_after,
        days_remaining,
        chain_length: certs.len(),
        hostname_matches,
    })
}

fn dns_matches(pattern: &str, host: &str) -> bool {
    let p = pattern.to_ascii_lowercase();
    let h = host.to_ascii_lowercase();
    if p == h {
        return true;
    }
    if let Some(rest) = p.strip_prefix("*.") {
        if let Some((_, suffix)) = h.split_once('.') {
            return suffix == rest;
        }
    }
    false
}
