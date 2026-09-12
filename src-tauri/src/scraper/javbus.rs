//! JavBus provider.
//!
//! Verified against the live site structure (2026-09):
//! movie detail lives at `{base}/{code}`, the info rows are `p > span.header`,
//! the title is `h3`, the cover is `a.bigImage img`, previews are
//! `a.sample-box[href]` and cast tiles are `#avatar-waterfall a.avatar-box`.

use scraper::{Html, Selector};

use super::http::{fetch_text, BROWSER_USER_AGENT};
use super::{
    absolute_url, clean_list, clean_text, codes_match, normalize_code, normalize_date,
    parse_duration_secs, split_label, ScrapeError, ScrapedMovie, SearchHit,
};

const MAX_PREVIEWS: usize = 8;

fn selector(value: &str) -> Selector {
    Selector::parse(value).expect("static selector must be valid")
}

fn text_of(element: &scraper::ElementRef<'_>) -> String {
    element.text().collect::<Vec<_>>().join(" ")
}

pub fn detail_url(base: &str, code: &str) -> String {
    format!("{}/{code}", base.trim_end_matches('/'))
}

pub fn search_url(base: &str, code: &str) -> String {
    format!(
        "{}/search/{}",
        base.trim_end_matches('/'),
        urlencoding::encode(code)
    )
}

/// Parse a javbus movie page. Returns `None` when the page is not a movie page
/// (for example the "not found" page).
pub fn parse_detail(html: &str, base: &str, code: &str) -> Option<ScrapedMovie> {
    let document = Html::parse_document(html);
    let row_selector = selector("p");
    let header_selector = selector("span.header");

    let mut scraped = ScrapedMovie {
        source: "javbus".to_string(),
        source_url: detail_url(base, code),
        code: normalize_code(code),
        ..ScrapedMovie::default()
    };

    for row in document.select(&row_selector) {
        if row.select(&header_selector).next().is_none() {
            continue;
        }
        let Some((label, value)) = split_label(&text_of(&row)) else {
            continue;
        };
        match label.trim_end_matches(':').trim() {
            "識別碼" | "识别码" | "ID" => {
                if let Some(found) = clean_text(&value) {
                    scraped.code = normalize_code(&found);
                }
            }
            "發行日期" | "发行日期" | "Release Date" => {
                scraped.release_date = normalize_date(&value);
            }
            "長度" | "长度" | "Length" => {
                scraped.duration_secs = parse_duration_secs(&value);
            }
            "導演" | "导演" | "Director" => {
                scraped.director = clean_text(&value);
            }
            "製作商" | "制作商" | "Studio" => {
                scraped.studio = clean_text(&value);
            }
            "發行商" | "发行商" | "Label" => {
                scraped.label = clean_text(&value);
            }
            "系列" | "Series" => {
                scraped.series = clean_text(&value);
            }
            _ => {}
        }
    }

    let title_selector = selector("h3");
    scraped.title = document
        .select(&title_selector)
        .next()
        .and_then(|element| clean_text(&text_of(&element)));

    let cover_img_selector = selector("a.bigImage img");
    let cover_link_selector = selector("a.bigImage");
    scraped.cover_url = document
        .select(&cover_img_selector)
        .next()
        .and_then(|image| image.value().attr("src"))
        .map(|src| absolute_url(base, src))
        .or_else(|| {
            document
                .select(&cover_link_selector)
                .next()
                .and_then(|link| link.value().attr("href"))
                .map(|href| absolute_url(base, href))
        });

    let sample_selector = selector("a.sample-box");
    scraped.preview_urls = clean_list(
        document
            .select(&sample_selector)
            .filter_map(|link| link.value().attr("href"))
            .map(|href| absolute_url(base, href)),
    )
    .into_iter()
    .take(MAX_PREVIEWS)
    .collect();

    let genre_selector = selector("a[href*=\"/genre/\"]");
    scraped.genres = clean_list(document.select(&genre_selector).map(|link| text_of(&link)));

    let cast_selector = selector("#avatar-waterfall a.avatar-box");
    scraped.actors = clean_list(document.select(&cast_selector).map(|box_element| {
        box_element
            .select(&selector("span"))
            .next()
            .map(|span| text_of(&span))
            .or_else(|| {
                box_element
                    .select(&selector("img"))
                    .next()
                    .and_then(|image| image.value().attr("title"))
                    .map(str::to_string)
            })
            .unwrap_or_default()
    }));

    if scraped.title.is_none() && scraped.cover_url.is_none() && scraped.release_date.is_none() {
        return None;
    }
    Some(scraped)
}

/// Pick the detail link whose card mentions the requested code.
pub fn parse_search(html: &str, base: &str, code: &str) -> Vec<SearchHit> {
    let document = Html::parse_document(html);
    let card_selector = selector("a.movie-box");
    let mut hits = Vec::new();

    for card in document.select(&card_selector) {
        let Some(href) = card.value().attr("href") else {
            continue;
        };
        let text = text_of(&card);
        let hit = SearchHit {
            code: text
                .split_whitespace()
                .find(|part| codes_match(part, code))
                .map(normalize_code)
                // No match in this card: leave the code empty instead of
                // pretending the requested code was found.
                .unwrap_or_default(),
            url: absolute_url(base, href),
            title: clean_text(&text),
        };
        hits.push(hit);
    }

    hits.sort_by_key(|hit| !codes_match(&hit.code, code));
    hits
}

pub async fn fetch_movie(
    client: &reqwest::Client,
    base: &str,
    code: &str,
) -> std::result::Result<ScrapedMovie, ScrapeError> {
    let headers = [("Referer", base)];

    match fetch_text(client, &detail_url(base, code), &headers).await {
        Ok(html) => {
            if let Some(scraped) = parse_detail(&html, base, code) {
                return Ok(scraped);
            }
        }
        Err(error) => {
            // A blocking status is worth reporting; a 404/empty page falls through to search.
            if !error.contains("404") && !error.contains("HTTP 5") {
                return Err(ScrapeError::failed(format!("JavBus 详情页：{error}")));
            }
        }
    }

    let search_html = fetch_text(client, &search_url(base, code), &headers)
        .await
        .map_err(|error| ScrapeError::failed(format!("JavBus 搜索页：{error}")))?;

    let hit = parse_search(&search_html, base, code)
        .into_iter()
        .find(|hit| codes_match(&hit.code, code));

    let Some(hit) = hit else {
        return Err(ScrapeError::not_found(format!("JavBus 没有找到 {code}")));
    };

    let html = fetch_text(client, &hit.url, &headers)
        .await
        .map_err(|error| ScrapeError::failed(format!("JavBus 详情页：{error}")))?;
    parse_detail(&html, base, code).ok_or_else(|| ScrapeError::not_found("JavBus 详情页无法解析"))
}

/// Kept for the provider chain: javbus needs a browser UA but no cookies.
pub fn request_headers() -> Vec<(&'static str, &'static str)> {
    vec![("User-Agent", BROWSER_USER_AGENT)]
}

#[cfg(test)]
mod tests {
    use super::*;

    const DETAIL: &str = r#"
<!doctype html><html><head><title>TEST-001</title></head><body>
<div class="container">
  <div class="row movie">
    <div class="col-md-3 info">
      <p><span class="header">識別碼:</span> TEST-001</p>
      <p><span class="header">發行日期:</span> 2024-05-01</p>
      <p><span class="header">長度:</span> 120分鐘</p>
      <p><span class="header">導演:</span> <a href="/director/sample">示例导演</a></p>
      <p><span class="header">製作商:</span> <a href="/studio/sample">示例片商</a></p>
      <p><span class="header">發行商:</span> <a href="/label/sample">示例发行商</a></p>
      <p><span class="header">系列:</span> <a href="/series/sample">示例系列</a></p>
      <p class="genre">
        <span class="genre"><label><a href="/genre/a">类别甲</a></label></span>
        <span class="genre"><label><a href="/genre/b">类别乙</a></label></span>
      </p>
    </div>
    <div class="col-md-9 screencap">
      <a class="bigImage" href="/pics/cover/test_b.jpg"><img src="/pics/cover/test.jpg"></a>
      <h3>示例标题</h3>
    </div>
  </div>
  <div id="sample-waterfall">
    <a class="sample-box" href="https://pics.example.com/a-1.jpg"><div class="photo-frame"><img src="/s/1.jpg"></div></a>
    <a class="sample-box" href="/pics/sample/a-2.jpg"><div class="photo-frame"><img src="/s/2.jpg"></div></a>
  </div>
  <div id="avatar-waterfall">
    <a class="avatar-box" href="/star/a"><div class="photo-frame"><img src="/a.jpg" title="示例演员甲"></div><span>示例演员甲</span></a>
    <a class="avatar-box" href="/star/b"><div class="photo-frame"><img src="/b.jpg" title="示例演员乙"></div><span>示例演员乙</span></a>
    <a class="avatar-box" href="/star/a"><div class="photo-frame"><img src="/a.jpg"></div><span>示例演员甲</span></a>
  </div>
</div>
</body></html>
"#;

    #[test]
    fn parses_detail_fields() {
        let scraped = parse_detail(DETAIL, "https://www.javbus.com", "test 001").unwrap();
        assert_eq!(scraped.code, "TEST-001");
        assert_eq!(scraped.title.as_deref(), Some("示例标题"));
        assert_eq!(scraped.release_date.as_deref(), Some("2024-05-01"));
        assert_eq!(scraped.duration_secs, Some(7200));
        assert_eq!(scraped.director.as_deref(), Some("示例导演"));
        assert_eq!(scraped.studio.as_deref(), Some("示例片商"));
        assert_eq!(scraped.label.as_deref(), Some("示例发行商"));
        assert_eq!(scraped.series.as_deref(), Some("示例系列"));
        assert_eq!(scraped.genres, vec!["类别甲", "类别乙"]);
        assert_eq!(
            scraped.cover_url.as_deref(),
            Some("https://www.javbus.com/pics/cover/test.jpg")
        );
        assert_eq!(
            scraped.preview_urls,
            vec![
                "https://pics.example.com/a-1.jpg".to_string(),
                "https://www.javbus.com/pics/sample/a-2.jpg".to_string()
            ]
        );
        // Duplicates collapse while order is kept.
        assert_eq!(scraped.actors, vec!["示例演员甲", "示例演员乙"]);
    }

    #[test]
    fn rejects_non_movie_pages() {
        let html = "<html><body><p>not found</p></body></html>";
        assert!(parse_detail(html, "https://www.javbus.com", "ZZZZ-0000").is_none());
    }

    #[test]
    fn picks_the_matching_search_hit() {
        let html = r#"
<html><body>
  <a class="movie-box" href="/OTHER-111"><div class="photo-info"><span>OTHER-111 其他标题</span></div></a>
  <a class="movie-box" href="/TEST-001"><div class="photo-info"><span>TEST-001 示例标题</span></div></a>
</body></html>
"#;
        let hits = parse_search(html, "https://www.javbus.com", "TEST-001");
        assert_eq!(hits.len(), 2);
        assert_eq!(hits[0].url, "https://www.javbus.com/TEST-001");
        assert!(codes_match(&hits[0].code, "test 001"));
    }

    #[test]
    fn builds_urls() {
        assert_eq!(
            detail_url("https://www.javbus.com/", "TEST-001"),
            "https://www.javbus.com/TEST-001"
        );
        assert_eq!(
            search_url("https://www.javbus.com", "TEST 001"),
            "https://www.javbus.com/search/TEST%20001"
        );
    }
}
