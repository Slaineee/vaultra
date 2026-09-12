//! JavLibrary provider.
//!
//! The live site answers scripted requests with HTTP 403 (Cloudflare-style
//! protection), so this parser is written against the documented id-based
//! markup and verified with synthetic fixtures only. Everything a repair
//! needs lives in this file: change the selectors here, rerun the tests.
//!
//! Detail fields: `#video_title h3`, `#video_id .text`, `#video_date .text`,
//! `#video_length .text`, `#video_director .text`, `#video_maker .text`,
//! `#video_label .text`, `#video_series .text`, `#video_genres a`,
//! `#video_cast .star a`, `#video_jacket_img[src]`.

use scraper::{ElementRef, Html, Selector};

use super::http::{fetch_text, BROWSER_USER_AGENT};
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

pub fn detail_url(base: &str, id: &str) -> String {
    format!("{}/cn/?v={id}", base.trim_end_matches('/'))
}

/// JavLibrary wants the age-gate cookie; without it the site shows the
/// confirmation page instead of the movie.
pub fn request_headers() -> Vec<(&'static str, &'static str)> {
    vec![
        ("User-Agent", BROWSER_USER_AGENT),
        ("Cookie", "over18=1; adult=1"),
    ]
}

pub fn parse_detail(html: &str, base: &str, code: &str) -> Option<ScrapedMovie> {
    let document = Html::parse_document(html);

    let title =
        first_text(&document, "#video_title h3").or_else(|| first_text(&document, "#video_title"));

    let mut scraped = ScrapedMovie {
        source: "javlibrary".to_string(),
        source_url: search_url(base, code),
        code: normalize_code(code),
        title,
        ..ScrapedMovie::default()
    };

    if let Some(id_text) = first_text(&document, "#video_id .text") {
        scraped.code = normalize_code(&id_text);
    }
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

    // The jacket is the portrait cover this library mostly shows.
    let cover_selector = selector("#video_jacket_img");
    let jacket_selector = selector("#video_jacket a");
    scraped.cover_url_portrait = document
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
pub fn parse_search(html: &str, base: &str, code: &str) -> Vec<SearchHit> {
    let document = Html::parse_document(html);
    let mut hits = Vec::new();

    let card_selector = selector("div.video");
    for card in document.select(&card_selector) {
        let Some(link) = card.select(&selector("a")).next() else {
            continue;
        };
        let Some(href) = link.value().attr("href") else {
            continue;
        };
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
            .unwrap_or_else(|| code.to_string());

        hits.push(SearchHit {
            code: normalize_code(&hit_code),
            url: absolute_url(base, href),
            title: card
                .select(&selector("div.title"))
                .next()
                .map(|element| text_of(&element))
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
        // Fallback: any detail link on the page, matched by surrounding text.
        for link in document.select(&selector("a[href*=\"?v=\"]")) {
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

pub async fn fetch_movie(
    client: &reqwest::Client,
    base: &str,
    code: &str,
) -> std::result::Result<ScrapedMovie, ScrapeError> {
    let headers = request_headers();
    let search = search_url(base, code);

    let html = fetch_text(client, &search, &headers)
        .await
        .map_err(|error| ScrapeError::failed(format!("JavLibrary 搜索页：{error}")))?;

    // A single match redirects straight to the detail page.
    if let Some(scraped) = parse_detail(&html, base, code) {
        return Ok(scraped);
    }

    let hits: Vec<SearchHit> = parse_search(&html, base, code)
        .into_iter()
        .filter(|hit| codes_match(&hit.code, code))
        .collect();

    match hits.len() {
        0 => Err(ScrapeError::not_found(format!(
            "JavLibrary 没有找到 {code}"
        ))),
        1 => fetch_detail_url(client, base, code, &hits[0].url).await,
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
) -> std::result::Result<ScrapedMovie, ScrapeError> {
    let detail_html = fetch_text(client, url, &request_headers())
        .await
        .map_err(|error| ScrapeError::failed(format!("JavLibrary 详情页：{error}")))?;
    parse_detail(&detail_html, base, code)
        .ok_or_else(|| ScrapeError::not_found("JavLibrary 详情页无法解析"))
}

#[cfg(test)]
mod tests {
    use super::*;

    const DETAIL: &str = r#"
<!doctype html><html><body>
<div id="video_title"><h3><a>示例标题</a></h3></div>
<table>
  <tr><td id="video_id"><div class="text">TEST-001</div></td></tr>
  <tr><td id="video_date"><div class="text">2024/05/01</div></td></tr>
  <tr><td id="video_length"><div class="text"><span>120</span> 分鍾</div></td></tr>
  <tr><td id="video_director"><div class="text"><a>示例导演</a></div></td></tr>
  <tr><td id="video_maker"><div class="text"><a>示例片商</a></div></td></tr>
  <tr><td id="video_label"><div class="text"><a>示例发行商</a></div></td></tr>
  <tr><td id="video_series"><div class="text"><a>示例系列</a></div></td></tr>
</table>
<div id="video_genres">
  <span class="genre"><a href="/cn/vl_genre.php?g=a">类别甲</a></span>
  <span class="genre"><a href="/cn/vl_genre.php?g=b">类别乙</a></span>
</div>
<div id="video_jacket"><a href="/cn/jacket/test_pl.jpg"><img id="video_jacket_img" src="//cdn.example.com/jacket/test.jpg"></a></div>
<div id="video_cast">
  <div class="cast">
    <div class="star"><a href="/cn/vl_star.php?s=a">示例演员甲</a><div class="alias">甲</div></div>
    <div class="star"><a href="/cn/vl_star.php?s=b">示例演员乙</a></div>
  </div>
</div>
</body></html>
"#;

    #[test]
    fn parses_detail_fields() {
        let scraped = parse_detail(DETAIL, "https://www.javlibrary.com", "test-001").unwrap();
        assert_eq!(scraped.code, "TEST-001");
        assert_eq!(scraped.title.as_deref(), Some("示例标题"));
        assert_eq!(scraped.release_date.as_deref(), Some("2024-05-01"));
        assert_eq!(scraped.duration_secs, Some(7200));
        assert_eq!(scraped.director.as_deref(), Some("示例导演"));
        assert_eq!(scraped.studio.as_deref(), Some("示例片商"));
        assert_eq!(scraped.label.as_deref(), Some("示例发行商"));
        assert_eq!(scraped.series.as_deref(), Some("示例系列"));
        assert_eq!(scraped.genres, vec!["类别甲", "类别乙"]);
        assert_eq!(scraped.actors, vec!["示例演员甲", "示例演员乙"]);
        assert_eq!(
            scraped.cover_url_portrait.as_deref(),
            Some("https://cdn.example.com/jacket/test.jpg")
        );
        assert_eq!(scraped.cover_url_landscape, None);
    }

    #[test]
    fn parses_multi_hit_search_page() {
        let html = r#"
<html><body><div class="videothumblist"><div class="videos">
  <div class="video"><a href="/cn/?v=aaa"><div class="id">OTHER-111</div><div class="title">其他标题</div></a></div>
  <div class="video"><a href="/cn/?v=bbb"><div class="id">TEST-001</div><div class="title">示例标题</div></a></div>
</div></div></body></html>
"#;
        let hits = parse_search(html, "https://www.javlibrary.com", "TEST-001");
        assert_eq!(hits.len(), 2);
        assert_eq!(hits[0].code, "TEST-001");
        assert_eq!(hits[0].url, "https://www.javlibrary.com/cn/?v=bbb");
    }

    #[test]
    fn rejects_age_gate_pages() {
        let html = "<html><body><div id=\"agecheck\">请确认您已满 18 岁</div></body></html>";
        assert!(parse_detail(html, "https://www.javlibrary.com", "TEST-001").is_none());
    }

    #[test]
    fn builds_urls_and_headers() {
        assert_eq!(
            search_url("https://www.javlibrary.com/", "TEST 001"),
            "https://www.javlibrary.com/cn/vl_searchbyid.php?keyword=TEST%20001"
        );
        assert!(request_headers()
            .iter()
            .any(|(name, value)| *name == "Cookie" && value.contains("over18=1")));
    }
}
