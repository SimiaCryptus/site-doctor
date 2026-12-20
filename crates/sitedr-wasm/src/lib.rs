use serde::Deserialize;
use sitedr_core::{
    analyze_page, analyze_site, evaluate_robots, parse_llms_txt, parse_robots_txt, parse_sitemap,
    PageEvidence, SiteEvidence,
};
use std::alloc::{alloc, dealloc, Layout};
use std::cell::Cell;

thread_local! {
    static LAST_OUT_LEN: Cell<usize> = const { Cell::new(0) };
}

#[no_mangle]
pub extern "C" fn sitedr_alloc(len: usize) -> *mut u8 {
    if len == 0 {
        return std::ptr::null_mut();
    }
    let layout = Layout::from_size_align(len, 1).expect("valid layout");
    unsafe { alloc(layout) }
}

#[no_mangle]
pub extern "C" fn sitedr_dealloc(ptr: *mut u8, len: usize) {
    if ptr.is_null() || len == 0 {
        return;
    }
    let layout = Layout::from_size_align(len, 1).expect("valid layout");
    unsafe { dealloc(ptr, layout) };
}

#[no_mangle]
pub extern "C" fn sitedr_last_len() -> usize {
    LAST_OUT_LEN.with(|c| c.get())
}

fn read_input(ptr: *const u8, len: usize) -> String {
    if ptr.is_null() || len == 0 {
        return String::new();
    }
    let slice = unsafe { std::slice::from_raw_parts(ptr, len) };
    String::from_utf8_lossy(slice).into_owned()
}

fn write_output(bytes: &[u8]) -> *mut u8 {
    LAST_OUT_LEN.with(|c| c.set(bytes.len()));
    let ptr = sitedr_alloc(bytes.len());
    if !ptr.is_null() {
        unsafe {
            std::ptr::copy_nonoverlapping(bytes.as_ptr(), ptr, bytes.len());
        }
    }
    ptr
}

fn write_json<T: serde::Serialize>(val: &T) -> *mut u8 {
    let bytes = serde_json::to_vec(val)
        .unwrap_or_else(|e| format!(r#"{{"error":"serialization failed: {e}"}}"#).into_bytes());
    write_output(&bytes)
}

fn write_error(msg: &str) -> *mut u8 {
    write_json(&serde_json::json!({ "error": msg }))
}

#[derive(Deserialize)]
struct AnalyzePageInput {
    page: PageEvidence,
    robots_txt: Option<String>,
    llms_txt: Option<String>,
}

#[no_mangle]
pub extern "C" fn sitedr_analyze_page(ptr: *const u8, len: usize) -> *mut u8 {
    let raw = read_input(ptr, len);
    match serde_json::from_str::<AnalyzePageInput>(&raw) {
        Ok(inp) => {
            let rob = inp
                .robots_txt
                .as_deref()
                .map(|r| parse_robots_txt(r, Some(200)));
            let llms = inp
                .llms_txt
                .as_deref()
                .map(|l| parse_llms_txt(Some(l), None, None));
            let res = analyze_page(&inp.page, rob.as_ref(), llms.as_ref());
            write_json(&res)
        }
        Err(e) => write_error(&format!("invalid AnalyzePageInput JSON: {e}")),
    }
}

#[derive(Deserialize)]
struct AnalyzeSiteInput {
    site: SiteEvidence,
    run_id: Option<String>,
    generated_at: Option<String>,
}

#[no_mangle]
pub extern "C" fn sitedr_analyze_site(ptr: *const u8, len: usize) -> *mut u8 {
    let raw = read_input(ptr, len);
    match serde_json::from_str::<AnalyzeSiteInput>(&raw) {
        Ok(inp) => {
            let run_id = inp.run_id.unwrap_or_else(|| "wasm-run".to_string());
            let ts = inp
                .generated_at
                .unwrap_or_else(|| "1970-01-01T00:00:00Z".to_string());
            let res = analyze_site(&inp.site, run_id, ts);
            write_json(&res)
        }
        Err(e) => write_error(&format!("invalid AnalyzeSiteInput JSON: {e}")),
    }
}

#[derive(Deserialize)]
struct EvaluateRobotsInput {
    robots_txt: String,
    user_agent: String,
    url: String,
}

#[no_mangle]
pub extern "C" fn sitedr_evaluate_robots(ptr: *const u8, len: usize) -> *mut u8 {
    let raw = read_input(ptr, len);
    match serde_json::from_str::<EvaluateRobotsInput>(&raw) {
        Ok(inp) => {
            let report = parse_robots_txt(&inp.robots_txt, Some(200));
            let eval = evaluate_robots(&report, &inp.user_agent, &inp.url);
            write_json(&serde_json::json!({ "report": report, "evaluation": eval }))
        }
        Err(e) => write_error(&format!("invalid EvaluateRobotsInput JSON: {e}")),
    }
}

#[no_mangle]
pub extern "C" fn sitedr_parse_sitemap(ptr: *const u8, len: usize) -> *mut u8 {
    let raw = read_input(ptr, len);
    let parsed = parse_sitemap(&raw);
    write_json(&parsed)
}

#[derive(Deserialize)]
struct ParseLlmsInput {
    raw: Option<String>,
    full_raw: Option<String>,
    url: Option<String>,
}

#[no_mangle]
pub extern "C" fn sitedr_parse_llms_txt(ptr: *const u8, len: usize) -> *mut u8 {
    let raw = read_input(ptr, len);
    match serde_json::from_str::<ParseLlmsInput>(&raw) {
        Ok(inp) => {
            let parsed = parse_llms_txt(
                inp.raw.as_deref(),
                inp.full_raw.as_deref(),
                inp.url.as_deref(),
            );
            write_json(&parsed)
        }
        Err(e) => write_error(&format!("invalid ParseLlmsInput JSON: {e}")),
    }
}
