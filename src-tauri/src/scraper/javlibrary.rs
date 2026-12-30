//! JavLibrary provider.
//!
//! The site sits behind a Cloudflare *managed challenge*: a scripted request is
//! answered with `HTTP 403` + `cf-mitigated: challenge` no matter which headers
//! it sends (verified 2026-09-13 against six header variants on both HTTP/1.1
//! and HTTP/2). The way through is a real browser session: the user passes the
//! check once in the app's verification window, the `cf_clearance` cookie is
//! stored, and every later request replays it (see `lib.rs`,
//! `open_scrape_verification`). Header spoofing is not attempted here.
//!
//! Everything a markup repair needs lives in this file: change the selectors
//! here, rerun the tests.
//!
//! Detail fields: `#video_title h3`, `#video_id .text`, `#video_date .text`,
//! `#video_length .text`, `#video_director .text`, `#video_maker .text`,
//! `#video_label .text`, `#video_series .text`, `#video_genres a`,
//! `#video_cast .star a`, `#video_jacket_img[src]`.
//!
//! Search results are `div.video` cards holding `div.id` (the code), an
//! `a[href="./javxxxx.html"]` link and a DMM portrait thumb; the detail page URL
//! shape is `/cn/jav<id>.html` (the older `?v=` form is gone).

use scraper::{ElementRef, Html, Selector};

use super::http::{self, fetch_text, BROWSER_USER_AGENT};
use super::{
    absolute_url, clean_list, clean_text, codes_match, normalize_code, normalize_date,
    parse_duration_secs, ScrapeError, ScrapedMovie, SearchHit,
};

const MAX_PREVIEWS: usize = 8;

fn selector(value: &str) -> Selector {
    Selector::parse(value).expect("static selector must be valid")
}

fn text_of(element: &ElementRef<'_>) -> String {
    element.text().collect::<Vec<_>>().join(" ")
}

fn first_text(document: &Html, query: &str) -> Option<String> {
    document
        .select(&selector(query))
        .next()
        .and_then(|element| clean_text(&text_of(&element)))
}

pub fn search_url(base: &str, code: &str) -> String {
    format!(
        "{}/cn/vl_searchbyid.php?keyword={}",
        base.trim_end_matches('/'),
        urlencoding::encode(code)
    )
}

/// JavLibrary wants the age-gate cookie on every request; without it the site
/// shows the confirmation page instead of the movie. The Cloudflare clearance
/// cookie is appended once the user passed the challenge in the app window.
pub fn cookie_header(clearance: Option<&str>) -> String {
    let mut parts = vec!["over18=1".to_string(), "adult=1".to_string()];
    if let Some(value) = clearance.map(str::trim).filter(|value| !value.is_empty()) {
        parts.push(value.to_string());
    }
    parts.join("; ")
}

/// Request headers for one page, carrying the stored clearance cookie.
fn page_headers(base: &str, cookie: &str) -> Vec<(String, String)> {
    vec![
        ("User-Agent".to_string(), BROWSER_USER_AGENT.to_string()),
        ("Cookie".to_string(), cookie.to_string()),
        (
            "Referer".to_string(),
            format!("{}/cn/", base.trim_end_matches('/')),
        ),
    ]
}

async fn fetch_page(
    client: &reqwest::Client,
    url: &str,
    base: &str,
    cookie: &str,
) -> std::result::Result<String, http::FetchError> {
    let headers = page_headers(base, cookie);
    let borrowed = headers
        .iter()
        .map(|(name, value)| (name.as_str(), value.as_str()))
        .collect::<Vec<_>>();
    fetch_text(client, url, &borrowed).await
}

/// A bot challenge is not a missing movie: it needs the verification window,
/// so the two get different error classes for the UI to react to.
fn page_error(stage: &str, error: http::FetchError) -> ScrapeError {
    if error.is_challenge() {
        ScrapeError::challenge(format!(
            "JavLibrary {stage}需要人机验证（{error}），请在设置里点击「验证」"
        ))
    } else {
        super::public_page_error(error)
    }
}

/// DMM publishes the same jacket twice and both sizes match this app's slots
/// exactly: `<name>ps.jpg` is 147x200 (portrait), `<name>pl.jpg` is 800x535
/// (landscape). JavLibrary links one of them, so the other is derived.
pub(super) fn dmm_cover_pair(src: &str) -> (Option<String>, Option<String>) {
    let lower = src.to_ascii_lowercase();
    if lower.ends_with("ps.jpg") {
        let stem = &src[..src.len() - "ps.jpg".len()];
        return (Some(src.to_string()), Some(format!("{stem}pl.jpg")));
    }
    if lower.ends_with("pl.jpg") {
        let stem = &src[..src.len() - "pl.jpg".len()];
        return (Some(format!("{stem}ps.jpg")), Some(src.to_string()));
    }
    (Some(src.to_string()), None)
}

/// Parse one movie page. `page_url` is the URL the HTML came from, used to
/// resolve relative links; `base` is the configured site root.
pub fn parse_detail(html: &str, page_url: &str, code: &str) -> Option<ScrapedMovie> {
    let document = Html::parse_document(html);
    let base = page_url;

    let title =
        first_text(&document, "#video_title h3").or_else(|| first_text(&document, "#video_title"));

    let id_text = first_text(&document, "#video_id .text")?;
    if !codes_match(&id_text, code) {
        return None;
    }
    let mut scraped = ScrapedMovie {
        source: "javlibrary".to_string(),
        source_url: page_url.to_string(),
        code: normalize_code(code),
        title,
        ..ScrapedMovie::default()
    };

    if let Some(date) = first_text(&document, "#video_date .text") {
        scraped.release_date = normalize_date(&date);
    }
    if let Some(length) = first_text(&document, "#video_length .text") {
        scraped.duration_secs = parse_duration_secs(&length);
    }
    scraped.director = first_text(&document, "#video_director .text");
    scraped.studio = first_text(&document, "#video_maker .text");
    scraped.label = first_text(&document, "#video_label .text");
    scraped.series = first_text(&document, "#video_series .text");

    // The jacket image is the landscape 800x535 file on one page and the
    // portrait 147x200 file on another, so both slots come from whichever one
    // the page links.
    let cover_selector = selector("#video_jacket_img");
    let jacket_selector = selector("#video_jacket a");
    let jacket = document
        .select(&cover_selector)
        .next()
        .and_then(|image| image.value().attr("src"))
        .map(|src| absolute_url(base, src))
        .or_else(|| {
            document
                .select(&jacket_selector)
                .next()
                .and_then(|link| link.value().attr("href"))
                .map(|href| absolute_url(base, href))
        });
    if let Some(jacket) = jacket {
        let (portrait, landscape) = dmm_cover_pair(&jacket);
        scraped.cover_url_portrait = portrait;
        scraped.cover_url_landscape = landscape;
    }

    let genre_selector = selector("#video_genres a");
    scraped.genres = clean_list(document.select(&genre_selector).map(|link| text_of(&link)));

    let cast_selector = selector("#video_cast .star a");
    scraped.actors = clean_list(document.select(&cast_selector).map(|link| text_of(&link)));

    let preview_selector = selector("#video_gallery a, .previewthumbs a");
    scraped.preview_urls = clean_list(
        document
            .select(&preview_selector)
            .filter_map(|link| link.value().attr("href"))
            .map(|href| absolute_url(base, href)),
    )
    .into_iter()
    .take(MAX_PREVIEWS)
    .collect();

    if scraped.title.is_none()
        && scraped.release_date.is_none()
        && scraped.cover_url_portrait.is_none()
        && scraped.actors.is_empty()
    {
        return None;
    }
    Some(scraped)
}

/// Pick result rows from a multi-hit `vl_searchbyid` page.
///
/// Cards come as `<div class="video" id="vid_javme4i65e"><a href="./javme4i65e.html"
/// title="SSIS-455 ..."><div class="id">SSIS-455</div><img ...>`, so the code
/// comes from `div.id`, the title from the link tooltip and the thumb from the
/// first image - all resolved against the search page URL.
pub fn parse_search(html: &str, page_url: &str, code: &str) -> Vec<SearchHit> {
    let document = Html::parse_document(html);
    let mut hits = Vec::new();
    let base = page_url;

    let card_selector = selector("div.video");
    for card in document.select(&card_selector) {
        let Some(link) = card.select(&selector("a")).next() else {
            continue;
        };
        let Some(href) = link.value().attr("href") else {
            continue;
        };
        let link_title = link
            .value()
            .attr("title")
            .and_then(clean_text)
            .map(|value| {
                value
                    .trim_start_matches(&normalize_code(code))
                    .trim()
                    .to_string()
            })
            .filter(|value| !value.is_empty());
        let card_text = text_of(&card);
        let hit_code = card
            .select(&selector("div.id"))
            .next()
            .map(|element| text_of(&element))
            .or_else(|| {
                card_text
                    .split_whitespace()
                    .find(|part| codes_match(part, code))
                    .map(str::to_string)
            })
            .unwrap_or_default();

        hits.push(SearchHit {
            code: normalize_code(&hit_code),
            url: absolute_url(base, href),
            title: card
                .select(&selector("div.title"))
                .next()
                .map(|element| text_of(&element))
                .and_then(|text| clean_text(&text))
                .or(link_title)
                .or_else(|| clean_text(&card_text)),
            release_date: card
                .select(&selector("div.date, date"))
                .next()
                .and_then(|element| normalize_date(&text_of(&element))),
            thumb_url: card
                .select(&selector("img"))
                .next()
                .and_then(|image| image.value().attr("src"))
                .map(|src| absolute_url(base, src)),
        });
    }

    if hits.is_empty() {
        // Fallback: any movie-page link on the page, matched by its text. The
        // site has used both `/cn/jav<id>.html` and `/cn/?v=jav<id>` shapes.
        for link in document.select(&selector("a[href*=\"/jav\"], a[href*=\"?v=\"]")) {
            let Some(href) = link.value().attr("href") else {
                continue;
            };
            let text = text_of(&link);
            hits.push(SearchHit {
                code: text
                    .split_whitespace()
                    .find(|part| codes_match(part, code))
                    .map(normalize_code)
                    .unwrap_or_default(),
                url: absolute_url(base, href),
                title: clean_text(&text),
                release_date: None,
                thumb_url: None,
            });
        }
    }

    hits.sort_by_key(|hit| !codes_match(&hit.code, code));
    hits
}

/// Lightweight probe used by the verification flow: load the site with the
/// candidate cookie and report only whether Cloudflare let the request pass.
pub async fn probe(
    client: &reqwest::Client,
    base: &str,
    clearance: Option<&str>,
) -> std::result::Result<String, ScrapeError> {
    let url = format!("{}/cn/", base.trim_end_matches('/'));
    let cookie = cookie_header(clearance);
    let html = fetch_page(client, &url, base, &cookie)
        .await
        .map_err(|error| page_error("首页", error))?;
    if html.contains("__cf_chl") || html.contains("challenge-platform") {
        return Err(ScrapeError::challenge(
            "JavLibrary 仍然返回人机验证页面".to_string(),
        ));
    }
    Ok(url)
}

/// Fetch a movie by code. `clearance` is the stored Cloudflare cookie value
/// (`cf_clearance=...`), or `None` when the user has not verified yet.
pub async fn fetch_movie(
    client: &reqwest::Client,
    base: &str,
    code: &str,
    clearance: Option<&str>,
) -> std::result::Result<ScrapedMovie, ScrapeError> {
    let cookie = cookie_header(clearance);
    let search = search_url(base, code);

    let html = fetch_page(client, &search, base, &cookie)
        .await
        .map_err(|error| page_error("搜索页", error))?;

    // A single match redirects straight to the detail page.
    if let Some(scraped) = parse_detail(&html, &search, code) {
        return Ok(scraped);
    }

    let hits: Vec<SearchHit> = parse_search(&html, &search, code)
        .into_iter()
        .filter(|hit| codes_match(&hit.code, code))
        .collect();

    match hits.len() {
        0 => Err(ScrapeError::not_found(format!(
            "JavLibrary 没有找到 {code}"
        ))),
        1 => fetch_detail_url(client, base, code, &hits[0].url, clearance).await,
        count => Err(ScrapeError::ambiguous(
            format!("JavLibrary 有 {count} 部同番号作品，请选择正确的一部"),
            hits,
        )),
    }
}

/// Fetch one known detail URL (used when the user picked a candidate).
pub async fn fetch_detail_url(
    client: &reqwest::Client,
    base: &str,
    code: &str,
    url: &str,
    clearance: Option<&str>,
) -> std::result::Result<ScrapedMovie, ScrapeError> {
    let cookie = cookie_header(clearance);
    if super::site_url(base, url).is_none() {
        return Err(ScrapeError::failed("详情页域名与设置不一致"));
    }
    let detail_html = fetch_page(client, url, base, &cookie)
        .await
        .map_err(|error| page_error("详情页", error))?;
    parse_detail(&detail_html, url, code)
        .ok_or_else(|| ScrapeError::not_found("JavLibrary 详情页无法解析"))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Mirrors the live page of a movie whose jacket the site links as the
    /// landscape file (pl.jpg, 800x535).
    const DETAIL_LANDSCAPE: &str = r#"
<!doctype html><html><body>
<div id="video_title"><h3><a>TEST-001 示例标题</a></h3></div>
<table>
  <tr><td id="video_id"><div class="text">TEST-001</div></td></tr>
  <tr><td id="video_date"><div class="text">2024/05/01</div></td></tr>
  <tr><td id="video_length"><div class="text"><span>120</span> 分</div></td></tr>
  <tr><td id="video_director"><div class="text"><a>示例导演</a></div></td></tr>
  <tr><td id="video_maker"><div class="text"><a>示例片商</a></div></td></tr>
  <tr><td id="video_label"><div class="text"><a>示例发行商</a></div></td></tr>
  <tr><td id="video_series"><div class="text"><a>示例系列</a></div></td></tr>
</table>
<div id="video_genres">
  <span class="genre"><a href="/cn/vl_genre.php?g=a">类别甲</a></span>
  <span class="genre"><a href="/cn/vl_genre.php?g=b">类别乙</a></span>
</div>
<div id="video_jacket"><a href="https://pics.dmm.co.jp/mono/movie/adult/1test001/1test001pl.jpg"><img id="video_jacket_img" src="https://pics.dmm.co.jp/mono/movie/adult/1test001/1test001pl.jpg"></a></div>
<div id="video_cast">
  <div class="cast">
    <div class="star"><a href="/cn/vl_star.php?s=a">示例演员甲</a><div class="alias">甲</div></div>
    <div class="star"><a href="/cn/vl_star.php?s=b">示例演员乙</a></div>
  </div>
</div>
</body></html>
"#;

    const PAGE: &str = "https://www.javlibrary.com/cn/javabc123.html";

    #[test]
    fn parses_detail_fields() {
        let scraped = parse_detail(DETAIL_LANDSCAPE, PAGE, "test-001").unwrap();
        assert_eq!(scraped.code, "TEST-001");
        assert_eq!(scraped.title.as_deref(), Some("TEST-001 示例标题"));
        assert_eq!(scraped.release_date.as_deref(), Some("2024-05-01"));
        assert_eq!(scraped.duration_secs, Some(7200));
        assert_eq!(scraped.director.as_deref(), Some("示例导演"));
        assert_eq!(scraped.studio.as_deref(), Some("示例片商"));
        assert_eq!(scraped.label.as_deref(), Some("示例发行商"));
        assert_eq!(scraped.series.as_deref(), Some("示例系列"));
        assert_eq!(scraped.genres, vec!["类别甲", "类别乙"]);
        assert_eq!(scraped.actors, vec!["示例演员甲", "示例演员乙"]);
        // The page URL rides along so cover downloads can send it as Referer.
        assert_eq!(scraped.source_url, PAGE);
        assert_eq!(
            scraped.cover_url_portrait.as_deref(),
            Some("https://pics.dmm.co.jp/mono/movie/adult/1test001/1test001ps.jpg")
        );
        assert_eq!(
            scraped.cover_url_landscape.as_deref(),
            Some("https://pics.dmm.co.jp/mono/movie/adult/1test001/1test001pl.jpg")
        );
    }

    #[test]
    fn ignores_non_detail_pages_and_unrelated_ids() {
        assert!(parse_detail(r#"<div id="video_title">No ID</div>"#, PAGE, "TEST-001").is_none());
        assert!(parse_detail(DETAIL_LANDSCAPE, PAGE, "TEST-002").is_none());
    }

    #[test]
    fn derives_both_covers_from_the_portrait_jacket() {
        let html = DETAIL_LANDSCAPE.replace("1test001pl.jpg", "1test001ps.jpg");
        let scraped = parse_detail(&html, PAGE, "TEST-001").unwrap();
        assert_eq!(
            scraped.cover_url_portrait.as_deref(),
            Some("https://pics.dmm.co.jp/mono/movie/adult/1test001/1test001ps.jpg")
        );
        assert_eq!(
            scraped.cover_url_landscape.as_deref(),
            Some("https://pics.dmm.co.jp/mono/movie/adult/1test001/1test001pl.jpg")
        );
    }

    #[test]
    fn parses_live_shaped_search_cards() {
        // Same shape as the live 2026-09 search page: relative ./javxxxx.html
        // links resolved against /cn/, code in div.id, title on the anchor.
        let html = r#"
<html><body><div class="videothumblist"><div class="videos">
  <div class="video" id="vid_javme4i65e"><a href="./javme4i65e.html" title="SSIS-455 示例长标题"><div class="id">SSIS-455</div><img src="https://pics.dmm.co.jp/mono/movie/adult/ssis455/ssis455ps.jpg" width="147"></a></div>
  <div class="video" id="vid_javme4i654"><a href="./javme4i654.html" title="SSIS-455 示例长标题 蓝光"><div class="id">SSIS-455</div><img src="https://pics.dmm.co.jp/mono/movie/adult/ssis455/ssis455ps.jpg" width="147"></a></div>
</div></div></body></html>
"#;
        let search_page = "https://www.javlibrary.com/cn/vl_searchbyid.php?keyword=SSIS-455";
        let hits = parse_search(html, search_page, "ssis-455");
        assert_eq!(hits.len(), 2);
        assert_eq!(hits[0].code, "SSIS-455");
        assert_eq!(hits[0].url, "https://www.javlibrary.com/cn/javme4i65e.html");
        assert_eq!(hits[0].title.as_deref(), Some("示例长标题"));
        assert_eq!(
            hits[0].thumb_url.as_deref(),
            Some("https://pics.dmm.co.jp/mono/movie/adult/ssis455/ssis455ps.jpg")
        );
        // Both hits carry the requested code, so the caller reports ambiguity.
        assert!(hits.iter().all(|hit| codes_match(&hit.code, "SSIS-455")));
    }

    #[test]
    fn falls_back_to_any_movie_link() {
        let html = r#"
<html><body><div class="list">
  <a href="/cn/javme4i65e.html">SSIS-455 示例长标题</a>
</div></body></html>
"#;
        let hits = parse_search(
            html,
            "https://www.javlibrary.com/cn/vl_searchbyid.php",
            "SSIS-455",
        );
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].code, "SSIS-455");
        assert_eq!(hits[0].url, "https://www.javlibrary.com/cn/javme4i65e.html");
        assert_eq!(hits[0].title.as_deref(), Some("SSIS-455 示例长标题"));
    }

    #[test]
    fn rejects_age_gate_pages() {
        let html = "<html><body><div id=\"agecheck\">请确认您已满 18 岁</div></body></html>";
        assert!(parse_detail(html, PAGE, "TEST-001").is_none());
    }

    #[test]
    fn builds_urls_and_cookie_headers() {
        assert_eq!(
            search_url("https://www.javlibrary.com/", "TEST 001"),
            "https://www.javlibrary.com/cn/vl_searchbyid.php?keyword=TEST%20001"
        );
        assert_eq!(cookie_header(None), "over18=1; adult=1");
        assert_eq!(
            cookie_header(Some("  cf_clearance=abc  ")),
            "over18=1; adult=1; cf_clearance=abc"
        );
        assert_eq!(cookie_header(Some("   ")), "over18=1; adult=1");
    }

    #[test]
    fn maps_dmm_cover_pairs() {
        // Measured 2026-09-13: ps.jpg is 147x200, pl.jpg is 800x535/800x538.
        assert_eq!(
            dmm_cover_pair("https://pics.dmm.co.jp/mono/movie/adult/1stars197/1stars197ps.jpg"),
            (
                Some(
                    "https://pics.dmm.co.jp/mono/movie/adult/1stars197/1stars197ps.jpg".to_string()
                ),
                Some(
                    "https://pics.dmm.co.jp/mono/movie/adult/1stars197/1stars197pl.jpg".to_string()
                )
            )
        );
        assert_eq!(
            dmm_cover_pair("https://pics.dmm.co.jp/mono/movie/adult/1stars197/1stars197pl.jpg"),
            (
                Some(
                    "https://pics.dmm.co.jp/mono/movie/adult/1stars197/1stars197ps.jpg".to_string()
                ),
                Some(
                    "https://pics.dmm.co.jp/mono/movie/adult/1stars197/1stars197pl.jpg".to_string()
                )
            )
        );
        // Any other host keeps its single cover in the portrait slot.
        assert_eq!(
            dmm_cover_pair("https://cdn.example.com/jacket/test.jpg"),
            (
                Some("https://cdn.example.com/jacket/test.jpg".to_string()),
                None
            )
        );
    }

    #[test]
    fn classifies_bot_challenges() {
        let blocked = page_error(
            "搜索页",
            http::FetchError {
                message: "HTTP 403：站点拒绝了本次请求（可能需要人机验证或代理）".to_string(),
                status: Some(403),
            },
        );
        assert!(blocked.needs_verification);
        assert!(!blocked.not_found);
        assert!(blocked.message.contains("人机验证"));

        let missing = page_error(
            "详情页",
            http::FetchError {
                message: "HTTP 404".to_string(),
                status: Some(404),
            },
        );
        assert!(!missing.needs_verification);
        assert!(missing.not_found);
        assert!(!missing.transient);
    }

    /// Live probe (ignored): prints the size of the DMM jacket pair, which is
    /// what the cover mapping is built on.
    #[test]
    #[ignore = "network: hits pics.dmm.co.jp"]
    fn live_dmm_cover_dimensions() {
        use crate::scraper::http::{build_client, fetch_bytes, HttpConfig};

        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap();
        let client = build_client(&HttpConfig::default()).unwrap();
        for url in [
            "https://pics.dmm.co.jp/mono/movie/adult/1stars197/1stars197ps.jpg",
            "https://pics.dmm.co.jp/mono/movie/adult/1stars197/1stars197pl.jpg",
            "https://pics.dmm.co.jp/mono/movie/adult/ssis455/ssis455ps.jpg",
            "https://pics.dmm.co.jp/mono/movie/adult/ssis455/ssis455pl.jpg",
        ] {
            let bytes = runtime
                .block_on(fetch_bytes(&client, url, 12 * 1024 * 1024, None))
                .unwrap_or_default();
            let size = image::load_from_memory(&bytes)
                .map(|image| (image.width(), image.height()))
                .unwrap_or((0, 0));
            println!(
                "cover probe: bytes={} width={} height={} portrait={}",
                bytes.len(),
                size.0,
                size.1,
                size.0 < size.1
            );
        }
    }

    /// Live diagnostic (ignored): proves a scripted request is stopped by
    /// Cloudflare and classified as a verification need, not as "not found".
    #[test]
    #[ignore = "network: hits javlibrary.com"]
    fn live_reports_cloudflare_challenge() {
        use crate::scraper::http::{build_client, HttpConfig};

        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap();
        let client = build_client(&HttpConfig::default()).unwrap();

        runtime.block_on(async {
            match fetch_movie(&client, "https://www.javlibrary.com", "SSIS-455", None).await {
                Ok(movie) => println!(
                    "javlibrary live ok: title={} portrait={} landscape={}",
                    movie.title.is_some(),
                    movie.cover_url_portrait.is_some(),
                    movie.cover_url_landscape.is_some()
                ),
                Err(error) => println!(
                    "javlibrary live blocked: needs_verification={} not_found={}",
                    error.needs_verification, error.not_found
                ),
            }
        });
    }
}
