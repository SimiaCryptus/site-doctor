pub mod export;

use anyhow::Result;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use sitedr_core::{DomainSummaryCounts, SiteAuditReport};
use std::collections::BTreeSet;
use std::path::Path;

pub struct AuditStore {
    conn: Connection,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuditRunSummaryRow {
    pub run_id: String,
    pub seed_url: String,
    pub generated_at: String,
    pub summary: DomainSummaryCounts,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuditDiff {
    pub baseline_run_id: String,
    pub current_run_id: String,
    pub new_findings: Vec<String>,
    pub resolved_findings: Vec<String>,
    pub page_count_delta: i64,
    pub error_delta: i64,
    pub warning_delta: i64,
}

impl AuditStore {
    pub fn open(path: &Path) -> Result<Self> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let conn = Connection::open(path)?;
        conn.execute_batch(
            r#"
            PRAGMA journal_mode = WAL;
            CREATE TABLE IF NOT EXISTS audit_runs (
                run_id TEXT PRIMARY KEY,
                seed_url TEXT NOT NULL,
                generated_at TEXT NOT NULL,
                summary_json TEXT NOT NULL,
                report_json TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_audit_runs_generated_at ON audit_runs(generated_at DESC);
            "#,
        )?;
        Ok(Self { conn })
    }

    pub fn open_in_memory() -> Result<Self> {
        let conn = Connection::open_in_memory()?;
        conn.execute_batch(
            r#"
            CREATE TABLE IF NOT EXISTS audit_runs (
                run_id TEXT PRIMARY KEY,
                seed_url TEXT NOT NULL,
                generated_at TEXT NOT NULL,
                summary_json TEXT NOT NULL,
                report_json TEXT NOT NULL
            );
            "#,
        )?;
        Ok(Self { conn })
    }

    pub fn save_report(&self, report: &SiteAuditReport) -> Result<()> {
        let summary_json = serde_json::to_string(&report.summary)?;
        let report_json = serde_json::to_string(report)?;
        self.conn.execute(
            "INSERT OR REPLACE INTO audit_runs (run_id, seed_url, generated_at, summary_json, report_json)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![
                report.run_id,
                report.seed_url,
                report.generated_at,
                summary_json,
                report_json
            ],
        )?;
        Ok(())
    }

    pub fn list_runs(&self, limit: usize) -> Result<Vec<AuditRunSummaryRow>> {
        let mut stmt = self.conn.prepare(
            "SELECT run_id, seed_url, generated_at, summary_json
             FROM audit_runs
             ORDER BY generated_at DESC
             LIMIT ?1",
        )?;
        let rows = stmt
            .query_map(params![limit as i64], |row| {
                let summary_str: String = row.get(3)?;
                let summary: DomainSummaryCounts =
                    serde_json::from_str(&summary_str).unwrap_or_default();
                Ok(AuditRunSummaryRow {
                    run_id: row.get(0)?,
                    seed_url: row.get(1)?,
                    generated_at: row.get(2)?,
                    summary,
                })
            })?
            .collect::<std::result::Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn get_report(&self, run_id: &str) -> Result<Option<SiteAuditReport>> {
        let json_opt: Option<String> = self
            .conn
            .query_row(
                "SELECT report_json FROM audit_runs WHERE run_id = ?1",
                params![run_id],
                |row| row.get(0),
            )
            .optional()?;
        match json_opt {
            Some(j) => Ok(Some(serde_json::from_str(&j)?)),
            None => Ok(None),
        }
    }
}

pub fn diff_reports(baseline: &SiteAuditReport, current: &SiteAuditReport) -> AuditDiff {
    let base_keys: BTreeSet<String> = baseline
        .finding_groups
        .iter()
        .map(|g| format!("{} ({:?})", g.rule_id, g.scope))
        .collect();
    let curr_keys: BTreeSet<String> = current
        .finding_groups
        .iter()
        .map(|g| format!("{} ({:?})", g.rule_id, g.scope))
        .collect();

    let new_findings = curr_keys.difference(&base_keys).cloned().collect();
    let resolved_findings = base_keys.difference(&curr_keys).cloned().collect();

    AuditDiff {
        baseline_run_id: baseline.run_id.clone(),
        current_run_id: current.run_id.clone(),
        new_findings,
        resolved_findings,
        page_count_delta: (current.summary.pages_analyzed as i64)
            - (baseline.summary.pages_analyzed as i64),
        error_delta: (current.summary.total_errors as i64)
            - (baseline.summary.total_errors as i64),
        warning_delta: (current.summary.total_warnings as i64)
            - (baseline.summary.total_warnings as i64),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use sitedr_core::{analyze_site, PageEvidence, SiteEvidence};

    #[test]
    fn sqlite_roundtrip_diff_and_exporters() {
        let store = AuditStore::open_in_memory().unwrap();
        let ev1 = SiteEvidence {
            seed_url: "https://example.com/".into(),
            pages: vec![PageEvidence {
                url: "https://example.com/".into(),
                final_url: "https://example.com/".into(),
                status: 200,
                html: "<html><head><title>Test</title></head><body><h1>Hi</h1></body></html>"
                    .into(),
                ..Default::default()
            }],
            ..Default::default()
        };
        let r1 = analyze_site(&ev1, "run-1".into(), "2026-12-19T00:00:00Z".into());
        store.save_report(&r1).unwrap();

        let loaded = store.get_report("run-1").unwrap().unwrap();
        assert_eq!(loaded.run_id, "run-1");
        assert_eq!(store.list_runs(10).unwrap().len(), 1);

        let md = export::export_markdown(&loaded);
        assert!(md.contains("Site Doctor Audit Report"));
        let sarif = export::export_sarif(&loaded);
        assert_eq!(sarif["version"], "2.1.0");
        let html = export::export_html(&loaded);
        assert!(html.contains("<!doctype html>"));

        let diff = diff_reports(&r1, &loaded);
        assert!(diff.new_findings.is_empty());
        assert_eq!(diff.error_delta, 0);
    }
}
