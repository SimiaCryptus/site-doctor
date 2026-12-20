use axum::{
    extract::{Path, Query, State},
    http::{header, Method, StatusCode},
    response::{
        sse::{Event, KeepAlive, Sse},
        IntoResponse, Response,
    },
    routing::{get, post},
    Json, Router,
};
use futures::stream::Stream;
use serde::{Deserialize, Serialize};
use sitedr_core::{evaluate_robots, parse_robots_txt, SiteAuditReport};
use sitedr_crawl::{
    crawl_and_audit_site, inspect_single_url, worker_available, CrawlConfig, CrawlEvent,
};
use sitedr_store::{export, AuditStore};
use std::collections::HashMap;
use std::convert::Infallible;
use std::net::SocketAddr;
use std::sync::{Arc, Mutex};
use tokio::sync::broadcast;
use tokio_stream::wrappers::BroadcastStream;
use tokio_stream::StreamExt;
use tokio_util::sync::CancellationToken;
use tower_http::cors::{Any, CorsLayer};
use uuid::Uuid;

include!(concat!(env!("OUT_DIR"), "/sitedr_assets.rs"));

pub(crate) struct ActiveJob {
    cancel: CancellationToken,
    tx: broadcast::Sender<CrawlEvent>,
}

pub struct AppState {
    pub store: Mutex<AuditStore>,
    pub(crate) jobs: Mutex<HashMap<String, ActiveJob>>,
}

#[derive(Serialize)]
struct HealthResponse {
    status: &'static str,
    version: &'static str,
    embedded_ui: bool,
    browser_worker_available: bool,
}

#[derive(Deserialize)]
struct InspectRequest {
    url: String,
    #[serde(default)]
    enable_browser_worker: bool,
    #[serde(default)]
    run_lighthouse: bool,
}

#[derive(Deserialize)]
struct RobotsTestRequest {
    robots_txt: String,
    user_agent: String,
    url: String,
}

#[derive(Deserialize)]
struct ExportQuery {
    #[serde(default = "default_export_format")]
    format: String,
}

fn default_export_format() -> String {
    "json".to_string()
}

pub fn build_router(state: Arc<AppState>) -> Router {
    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods([Method::GET, Method::POST, Method::OPTIONS])
        .allow_headers(Any);

    Router::new()
        .route("/api/v1/health", get(health))
        .route("/api/v1/inspect", post(inspect_handler))
        .route("/api/v1/audits", get(list_audits).post(start_audit))
        .route("/api/v1/audits/{id}", get(get_audit))
        .route("/api/v1/audits/{id}/stream", get(stream_audit))
        .route("/api/v1/audits/{id}/cancel", post(cancel_audit))
        .route("/api/v1/audits/{id}/export", get(export_audit))
        .route("/api/v1/robots/test", post(robots_test_handler))
        .fallback(serve_embedded_ui)
        .layer(cors)
        .with_state(state)
}

pub async fn run_server(addr: SocketAddr, store: AuditStore) -> anyhow::Result<()> {
    let state = Arc::new(AppState {
        store: Mutex::new(store),
        jobs: Mutex::new(HashMap::new()),
    });
    let app = build_router(state);
    let listener = tokio::net::TcpListener::bind(addr).await?;
    println!("Site Doctor local server listening at http://{addr}");
    if !EMBEDDED_UI_AVAILABLE {
        println!("Note: embedded UI bundle not present (run `npm run build:server` then rebuild `sitedr`).");
    }
    axum::serve(listener, app).await?;
    Ok(())
}

async fn health() -> Json<HealthResponse> {
    Json(HealthResponse {
        status: "ok",
        version: env!("CARGO_PKG_VERSION"),
        embedded_ui: EMBEDDED_UI_AVAILABLE,
        browser_worker_available: worker_available(),
    })
}

async fn inspect_handler(
    Json(req): Json<InspectRequest>,
) -> Result<Json<serde_json::Value>, (StatusCode, String)> {
    let res = inspect_single_url(&req.url, req.enable_browser_worker, req.run_lighthouse)
        .await
        .map_err(|e| (StatusCode::BAD_REQUEST, e.to_string()))?;
    let val = serde_json::to_value(res)
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;
    Ok(Json(val))
}

async fn robots_test_handler(Json(req): Json<RobotsTestRequest>) -> Json<serde_json::Value> {
    let report = parse_robots_txt(&req.robots_txt, Some(200));
    let evaluation = evaluate_robots(&report, &req.user_agent, &req.url);
    Json(serde_json::json!({ "report": report, "evaluation": evaluation }))
}

async fn list_audits(
    State(state): State<Arc<AppState>>,
) -> Result<Json<serde_json::Value>, (StatusCode, String)> {
    let rows = state
        .store
        .lock()
        .unwrap()
        .list_runs(50)
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;
    Ok(Json(serde_json::json!({ "runs": rows })))
}

async fn start_audit(
    State(state): State<Arc<AppState>>,
    Json(config): Json<CrawlConfig>,
) -> Result<Json<serde_json::Value>, (StatusCode, String)> {
    let run_id = Uuid::new_v4().to_string();
    let cancel = CancellationToken::new();
    let (btx, _) = broadcast::channel::<CrawlEvent>(256);

    {
        let mut jobs = state.jobs.lock().unwrap();
        jobs.insert(
            run_id.clone(),
            ActiveJob {
                cancel: cancel.clone(),
                tx: btx.clone(),
            },
        );
    }

    let state_clone = Arc::clone(&state);
    let run_id_clone = run_id.clone();
    tokio::spawn(async move {
        let (utx, mut urx) = tokio::sync::mpsc::unbounded_channel();
        let btx_fwd = btx.clone();
        let fwd = tokio::spawn(async move {
            while let Some(ev) = urx.recv().await {
                let _ = btx_fwd.send(ev);
            }
        });

        match crawl_and_audit_site(config, run_id_clone.clone(), cancel, Some(utx)).await {
            Ok(report) => {
                if let Ok(store) = state_clone.store.lock() {
                    let _ = store.save_report(&report);
                }
            }
            Err(e) => {
                let _ = btx.send(CrawlEvent::Error {
                    message: e.to_string(),
                });
            }
        }
        let _ = fwd.await;
        if let Ok(mut jobs) = state_clone.jobs.lock() {
            jobs.remove(&run_id_clone);
        }
    });

    Ok(Json(serde_json::json!({ "run_id": run_id })))
}

async fn get_audit(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
) -> Result<Json<SiteAuditReport>, (StatusCode, String)> {
    let rep = state
        .store
        .lock()
        .unwrap()
        .get_report(&id)
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;
    match rep {
        Some(r) => Ok(Json(r)),
        None => Err((StatusCode::NOT_FOUND, format!("audit run '{id}' not found"))),
    }
}

async fn stream_audit(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
) -> Result<Sse<impl Stream<Item = Result<Event, Infallible>>>, (StatusCode, String)> {
    let rx = {
        let jobs = state.jobs.lock().unwrap();
        jobs.get(&id).map(|j| j.tx.subscribe())
    };
    let Some(rx) = rx else {
        return Err((StatusCode::NOT_FOUND, "active audit job not found".into()));
    };
    let stream = BroadcastStream::new(rx).filter_map(|res| match res {
        Ok(ev) => {
            let data = serde_json::to_string(&ev).unwrap_or_else(|_| "{}".into());
            Some(Ok(Event::default().data(data)))
        }
        Err(_) => None,
    });
    Ok(Sse::new(stream).keep_alive(KeepAlive::default()))
}

async fn cancel_audit(State(state): State<Arc<AppState>>, Path(id): Path<String>) -> StatusCode {
    if let Some(job) = state.jobs.lock().unwrap().get(&id) {
        job.cancel.cancel();
        StatusCode::OK
    } else {
        StatusCode::NOT_FOUND
    }
}

async fn export_audit(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
    Query(q): Query<ExportQuery>,
) -> Result<Response, (StatusCode, String)> {
    let rep = state
        .store
        .lock()
        .unwrap()
        .get_report(&id)
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?
        .ok_or_else(|| (StatusCode::NOT_FOUND, format!("audit run '{id}' not found")))?;

    let (ct, body) = match q.format.as_str() {
        "markdown" | "md" => (
            "text/markdown; charset=utf-8",
            export::export_markdown(&rep),
        ),
        "sarif" => (
            "application/sarif+json; charset=utf-8",
            serde_json::to_string_pretty(&export::export_sarif(&rep)).unwrap_or_default(),
        ),
        "html" => ("text/html; charset=utf-8", export::export_html(&rep)),
        _ => (
            "application/json; charset=utf-8",
            serde_json::to_string_pretty(&rep).unwrap_or_default(),
        ),
    };

    Ok(([(header::CONTENT_TYPE, ct)], body).into_response())
}

async fn serve_embedded_ui(uri: axum::http::Uri) -> Response {
    if !EMBEDDED_UI_AVAILABLE {
        return (
            StatusCode::SERVICE_UNAVAILABLE,
            "Site Doctor UI bundle is not embedded. Run `npm run build:server` and rebuild `sitedr`.",
        )
            .into_response();
    }
    let path = uri.path();
    let lookup_path = if path == "/" { "/index.html" } else { path };
    if let Some((mime, bytes)) = lookup_embedded_asset(lookup_path) {
        return ([(header::CONTENT_TYPE, mime)], bytes).into_response();
    }
    // SPA fallback
    if let Some((mime, bytes)) = lookup_embedded_asset("/index.html") {
        return ([(header::CONTENT_TYPE, mime)], bytes).into_response();
    }
    StatusCode::NOT_FOUND.into_response()
}
