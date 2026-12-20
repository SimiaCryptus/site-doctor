pub mod ai;
pub mod analyze;
pub mod cluster;
pub mod html;
pub mod http;
pub mod model;
pub mod observers;
pub mod privacy;
pub mod robots;
pub mod search;
pub mod sitemap;
pub mod social;

pub use ai::parse_llms_txt;
pub use analyze::{analyze_page, analyze_site};
pub use model::*;
pub use robots::{evaluate_robots, parse_robots_txt};
pub use sitemap::parse_sitemap;

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeMap;

    #[test]
    fn rfc9309_longest_match_and_allow_tiebreak() {
        let raw = r#"
# Example robots.txt
User-agent: *
Disallow: /private/
Allow: /private/public-page
Disallow: /admin

User-agent: GPTBot
Disallow: /

User-agent: OAI-SearchBot
Allow: /

Sitemap: https://example.com/sitemap.xml
"#;
        let report = parse_robots_txt(raw, Some(200));
        assert!(report.present);
        assert_eq!(report.sitemaps, vec!["https://example.com/sitemap.xml"]);

        let e1 = evaluate_robots(&report, "Googlebot", "/private/secret");
        assert!(!e1.allowed);
        assert_eq!(e1.matched_line, Some(4));

        let e2 = evaluate_robots(&report, "Googlebot", "/private/public-page");
        assert!(e2.allowed);
        assert_eq!(e2.matched_line, Some(5));

        let e3 = evaluate_robots(&report, "GPTBot", "/");
        assert!(!e3.allowed);
        assert_eq!(e3.matched_group.as_deref(), Some("GPTBot"));

        let e4 = evaluate_robots(&report, "OAI-SearchBot", "/articles/1");
        assert!(e4.allowed);
    }

    #[test]
    fn social_preview_fallbacks_and_relative_og_warning() {
        let html = r#"<!doctype html>
<html lang="en">
<head>
  <title>Site Doctor Demo</title>
  <meta name="description" content="A concise description for testing fallbacks." />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta property="og:title" content="OG Title Override" />
  <meta property="og:image" content="/assets/og.png" />
</head>
<body><main><h1>Hello World</h1></main></body>
</html>"#;

        let ev = PageEvidence {
            url: "https://example.com/demo".into(),
            final_url: "https://example.com/demo".into(),
            status: 200,
            html: html.into(),
            ..Default::default()
        };

        let res = analyze_page(&ev, None, None);
        assert_eq!(res.social.cards.len(), 6);
        assert_eq!(res.social.cards[0].title, "OG Title Override");
        assert_eq!(
            res.social.cards[0].image_url.as_deref(),
            Some("https://example.com/assets/og.png")
        );
        let google = res
            .social
            .cards
            .iter()
            .find(|c| c.platform == "Google Search")
            .expect("Google Search preview card");
        assert_eq!(google.title, "Site Doctor Demo");
        assert_eq!(google.title_source, "<title>");
        assert_eq!(google.description_source, "meta[name=description]");
        assert_eq!(google.display_url, "https://example.com › demo");
        assert!(res
            .diagnostics
            .iter()
            .any(|d| d.rule_id == "social.og_image_relative"));
        assert_eq!(res.observers.len(), 5);
    }

    #[test]
    fn shared_template_grouping_and_sitemap_reconciliation() {
        let make_article = |slug: &str| PageEvidence {
            url: format!("https://example.com/articles/{slug}"),
            final_url: format!("https://example.com/articles/{slug}"),
            status: 200,
            // Missing viewport meta on all 3 articles!
            html: format!(
                r#"<!doctype html><html lang="en"><head><title>Article {slug}</title><link rel="stylesheet" href="/app.css"></head><body><main><h1>{slug}</h1></main></body></html>"#
            ),
            ..Default::default()
        };

        let home = PageEvidence {
            url: "https://example.com/".into(),
            final_url: "https://example.com/".into(),
            status: 200,
            html: r#"<!doctype html><html lang="en"><head><title>Home</title><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><main><a href="/articles/a">A</a><a href="/articles/b">B</a><a href="/articles/c">C</a></main></body></html>"#.into(),
            ..Default::default()
        };

        let site = SiteEvidence {
            seed_url: "https://example.com/".into(),
            robots_txt: Some("User-agent: *\nAllow: /\n".into()),
            robots_status: Some(200),
            llms_txt: Some("# Example\n\n> Demo site\n\n## Docs\n- [Guide](https://example.com/articles/a): Intro\n".into()),
            llms_full_txt: None,
            sitemap_urls: vec![
                SitemapUrlEntry { loc: "https://example.com/".into(), ..Default::default() },
                SitemapUrlEntry { loc: "https://example.com/orphan".into(), ..Default::default() },
            ],
            sitemap_warnings: vec![],
            pages: vec![home, make_article("a"), make_article("b"), make_article("c")],
            link_statuses: BTreeMap::new(),
        };

        let report = analyze_site(&site, "test-run".into(), "2026-12-19T00:00:00Z".into());
        assert_eq!(
            report.sitemap_diff.orphans_in_sitemap_only,
            vec!["https://example.com/orphan"]
        );
        assert_eq!(report.sitemap_diff.linked_missing_from_sitemap.len(), 3);
        assert!(report.ai_agents.llms_txt.present);
        assert_eq!(report.ai_agents.llms_txt.links.len(), 1);

        let vp_group = report
            .finding_groups
            .iter()
            .find(|g| g.rule_id == "compat.missing_viewport")
            .expect("expected missing_viewport finding group");
        assert_eq!(vp_group.scope, FindingScope::SharedTemplate);
        assert_eq!(vp_group.affected_count, 3);
    }

    #[test]
    fn sitemap_xml_parsing() {
        let xml = r#"<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://example.com/</loc><lastmod>2026-12-01</lastmod></url>
  <url><loc>https://example.com/about</loc></url>
  <url><loc>https://example.com/about</loc></url>
</urlset>"#;
        let parsed = parse_sitemap(xml);
        assert!(!parsed.is_index);
        assert_eq!(parsed.urls.len(), 2);
        assert_eq!(parsed.duplicate_urls.len(), 1);
    }
}
