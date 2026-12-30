//! Public search and detail pages only. No account or borrowed session cookies.
use super::{
    clean_list, clean_text, codes_match, http, normalize_date, parse_duration_secs, site_url,
    ScrapeError, ScrapedMovie, SearchHit,
};
use scraper::{ElementRef, Html, Selector};

fn sel(s: &str) -> Selector {
    Selector::parse(s).expect("static selector")
}
fn text(el: ElementRef<'_>) -> String {
    el.text()
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
}
fn first(root: ElementRef<'_>, s: &str) -> Option<String> {
    root.select(&sel(s))
        .next()
        .and_then(|e| clean_text(&text(e)))
}
fn matches_code(expected: &str, found: &str) -> bool {
    let fc2 = |s: &str| s.to_ascii_uppercase().replace("FC2-PPV-", "FC2-");
    codes_match(&fc2(expected), &fc2(found))
}

pub fn parse_search(body: &str, url: &str, code: &str) -> Vec<SearchHit> {
    let page = Html::parse_document(body);
    let mut seen = std::collections::HashSet::new();
    page.select(&sel("a.box[href],.movie-list .item a[href]"))
        .filter_map(|card| {
            let found = first(card, ".video-title strong,.uid")?;
            if !matches_code(code, &found) {
                return None;
            }
            let detail = site_url(url, card.attr("href")?)?;
            if !detail.path().starts_with("/v/") || !seen.insert(detail.to_string()) {
                return None;
            }
            let title =
                first(card, ".video-title").and_then(|t| clean_text(t.trim_start_matches(&found)));
            Some(SearchHit {
                code: code.into(),
                url: detail.to_string(),
                title,
                release_date: first(card, ".meta").and_then(|v| normalize_date(&v)),
                thumb_url: None,
            })
        })
        .collect()
}

pub fn parse_detail(body: &str, url: &str, code: &str) -> Option<ScrapedMovie> {
    let page = Html::parse_document(body);
    let root = page.root_element();
    let info = root.select(&sel(".movie-panel-info")).next()?;
    let mut result = ScrapedMovie {
        code: code.into(),
        source: "javdb".into(),
        source_url: url.into(),
        title: first(root, "h2 .current-title").or_else(|| first(root, ".origin-title")),
        ..Default::default()
    };
    let mut confirmed = false;
    for row in info.select(&sel(".panel-block")) {
        let Some(label) = first(row, "strong") else {
            continue;
        };
        let Some(value) = row.select(&sel("span.value,span")).next() else {
            continue;
        };
        let links = || clean_list(value.select(&sel("a")).map(text));
        let v = text(value);
        match label
            .trim_end_matches([':', '：'])
            .trim()
            .to_ascii_lowercase()
            .as_str()
        {
            "番號" | "番号" | "識別碼" | "id" | "code" | "品番" => {
                confirmed = matches_code(code, &v)
            }
            "日期" | "發行日期" | "发行日期" | "released date" | "release date" | "date" => {
                result.release_date = normalize_date(&v)
            }
            "時長" | "时长" | "duration" | "length" => {
                result.duration_secs = parse_duration_secs(&v)
            }
            "導演" | "导演" | "director" => result.director = clean_text(&v),
            "片商" | "賣家" | "卖家" | "maker" | "studio" | "seller" => {
                result.studio = clean_text(&v)
            }
            "發行" | "发行" | "publisher" | "label" => result.label = clean_text(&v),
            "系列" | "series" => result.series = clean_text(&v),
            "類別" | "类别" | "genres" | "tags" => result.genres = links(),
            "演員" | "演员" | "actor(s)" | "actors" | "cast" => result.actors = links(),
            _ => {}
        }
    }
    if !confirmed || result.title.is_none() {
        return None;
    }
    result.cover_url_landscape = root
        .select(&sel("img.video-cover"))
        .next()
        .and_then(|el| el.attr("src").or_else(|| el.attr("data-src")))
        .and_then(|src| super::image_link(url, src));
    Some(result)
}

async fn page(client: &reqwest::Client, url: &str) -> Result<String, ScrapeError> {
    let body = http::fetch_text(client, url, &[])
        .await
        .map_err(super::public_page_error)?;
    if body.contains("cf-chl-") || body.contains("Just a moment") || body.contains("login-required")
    {
        return Err(ScrapeError::blocked("站点要求验证或登录，无法读取公开资料"));
    }
    Ok(body)
}

pub async fn fetch_movie(
    client: &reqwest::Client,
    base: &str,
    code: &str,
    choice: Option<&str>,
) -> Result<ScrapedMovie, ScrapeError> {
    let url = if let Some(choice) = choice {
        site_url(base, choice)
            .filter(|u| u.path().starts_with("/v/"))
            .ok_or_else(|| ScrapeError::failed("候选链接无效"))?
            .to_string()
    } else {
        let search = format!(
            "{}/search?q={}&f=all",
            base.trim_end_matches('/'),
            urlencoding::encode(code)
        );
        let html = page(client, &search).await?;
        let hits = parse_search(&html, &search, code);
        match hits.as_slice() {
            [] => return Err(ScrapeError::not_found("没有找到完全匹配的公开作品")),
            [hit] => hit.url.clone(),
            _ => return Err(ScrapeError::ambiguous("找到多部同番号作品", hits)),
        }
    };
    let html = page(client, &url).await?;
    parse_detail(&html, &url, code)
        .ok_or_else(|| ScrapeError::failed("无法核对详情页番号，请检查站点访问权限或页面格式"))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn filters_exact_candidates_and_keeps_distinct_works() {
        let body = ["/v/a", "/v/b", "/v/a", "https://other.invalid/v/a"]
            .iter()
            .map(|url| {
                format!(
                    "<a class='box' href='{url}'>
                    <div class='video-title'><strong>AA-001</strong> Synthetic</div>
                    <div class='meta'>2023-01-02</div>
                 </a>"
                )
            })
            .collect::<String>();
        let hits = parse_search(&body, "https://example.invalid/search", "AA-001");
        assert_eq!(hits.len(), 2);
        assert!(parse_search(&body, "https://example.invalid/search", "AA-01").is_empty());
        assert_eq!(hits[0].title.as_deref(), Some("Synthetic"));
        assert_eq!(hits[1].url, "https://example.invalid/v/b");
    }
    #[test]
    fn verifies_code_and_reads_published_fields_only() {
        let body = r#"<h2><strong class="current-title">Example</strong></h2><nav class="panel movie-panel-info">
        <div class="panel-block"><strong>番號:</strong><span class="value">AA-001</span></div>
        <div class="panel-block"><strong>演員:</strong><span><a>A</a> <a>B</a></span></div>
        <div class="panel-block"><strong>時長:</strong><span>70 分鍾</span></div>
        <div class="panel-block"><strong>日期:</strong><span>2024/6/1</span></div>
        </nav><img class="video-cover" src="/large.jpg">"#;
        let movie = parse_detail(body, "https://example.invalid/v/a", "AA-001").unwrap();
        assert_eq!(movie.actors, ["A", "B"]);
        assert_eq!(movie.duration_secs, Some(4200));
        assert_eq!(movie.release_date.as_deref(), Some("2024-06-01"));
        assert!(movie.cover_url_portrait.is_none());
        assert_eq!(
            movie.cover_url_landscape.as_deref(),
            Some("https://example.invalid/large.jpg")
        );
        assert!(parse_detail(body, "https://example.invalid/v/a", "AA-002").is_none());
    }
}
