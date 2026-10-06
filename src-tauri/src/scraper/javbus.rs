//! JavBus provider.
//!
//! Verified against the live site structure (2026-09):
//! movie detail lives at `{base}/{code}`, the info rows are `p > span.header`,
//! the title is `h3`, the cover is `a.bigImage img`, previews are
//! `a.sample-box[href]` and cast tiles are `#avatar-waterfall a.avatar-box`.
//!
//! Two details matter for covers and search:
//! * the wide cover `pics/cover/<hash>_b.jpg` has a portrait sibling at
//!   `pics/thumb/<hash>.jpg` (147x200) - the portrait slot uses that instead of
//!   cropping the wide image;
//! * search hides works without a magnet link unless the `existmag=all` cookie
//!   is sent, which is what the site's own "顯示全部影片" button sets.

use scraper::{Html, Selector};

use super::http::fetch_text;
use super::{
    absolute_url, clean_list, clean_text, codes_match, normalize_code, normalize_date,
    parse_duration_secs, split_label, ScrapeError, ScrapedMovie, SearchHit,
};

const MAX_PREVIEWS: usize = 8;
/// JavBus defaults to "magnet links only"; this cookie shows every work.
const SEARCH_COOKIE: &str = "existmag=all";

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

fn page_headers(base: &str) -> Vec<(&str, &str)> {
    vec![("Referer", base)]
}

fn search_headers(base: &str) -> Vec<(&str, &str)> {
    vec![("Referer", base), ("Cookie", SEARCH_COOKIE)]
}

/// `pics/cover/<hash>_b.jpg` → `pics/thumb/<hash>.jpg`.
///
/// The thumbnail is the real portrait jacket (147x200), not a crop.
pub fn portrait_url_from_cover(cover_url: &str) -> Option<String> {
    let (prefix, rest) = cover_url.split_once("/pics/cover/")?;
    let file = rest.rsplit('/').next().unwrap_or(rest);
    let stem = file.rsplit_once('.').map(|(stem, _)| stem).unwrap_or(file);
    let stem = stem.strip_suffix("_b").unwrap_or(stem);
    if stem.is_empty() {
        return None;
    }
    Some(format!("{prefix}/pics/thumb/{stem}.jpg"))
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
    // JavBus publishes the wide cover; the portrait slot is derived from that
    // URL's `pics/thumb` sibling (see `portrait_url_from_cover`).
    scraped.cover_url_landscape = document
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
    scraped.cover_url_portrait = scraped
        .cover_url_landscape
        .as_deref()
        .and_then(portrait_url_from_cover);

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

    if scraped.title.is_none()
        && scraped.cover_url_landscape.is_none()
        && scraped.release_date.is_none()
    {
        return None;
    }
    Some(scraped)
}

/// Pick the detail link whose card mentions the requested code.
pub fn parse_search(html: &str, base: &str, code: &str) -> Vec<SearchHit> {
    let document = Html::parse_document(html);
    let card_selector = selector("a.movie-box");
    let date_selector = selector("date");
    let image_selector = selector("img");
    let mut hits = Vec::new();

    for card in document.select(&card_selector) {
        let Some(href) = card.value().attr("href") else {
            continue;
        };
        // Cards carry the code and release date in `<date>` elements; the title
        // and thumbnail come from the cover image.
        let dates: Vec<String> = card
            .select(&date_selector)
            .map(|element| text_of(&element).trim().to_string())
            .filter(|value| !value.is_empty())
            .collect();
        let mut thumb_url = None;
        let mut image_title = None;
        if let Some(image) = card.select(&image_selector).next() {
            thumb_url = image.value().attr("src").map(|src| absolute_url(base, src));
            image_title = image.value().attr("title").and_then(clean_text);
        }
        let text = text_of(&card);
        let hit_code = match dates.first() {
            Some(value) => normalize_code(value),
            None => text
                .split_whitespace()
                .find(|part| codes_match(part, code))
                .map(normalize_code)
                // No match in this card: leave the code empty instead of
                // pretending the requested code was found.
                .unwrap_or_default(),
        };
        let hit = SearchHit {
            code: hit_code,
            url: absolute_url(base, href),
            title: image_title.or_else(|| clean_text(&text)),
            release_date: dates.get(1).and_then(|value| normalize_date(value)),
            thumb_url,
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
    let headers = page_headers(base);

    match fetch_text(client, &detail_url(base, code), &headers).await {
        Ok(html) => {
            if let Some(scraped) = parse_detail(&html, base, code) {
                return Ok(scraped);
            }
        }
        Err(error) => {
            // A blocking status is worth reporting; a 404/empty page falls through to search.
            if !error.message.contains("404") && !error.message.contains("HTTP 5") {
                return Err(ScrapeError::failed(format!("JavBus 详情页：{error}")));
            }
        }
    }

    let hits = search(client, base, code).await?;
    match hits.len() {
        0 => Err(ScrapeError::not_found(format!("JavBus 没有找到 {code}"))),
        1 => fetch_detail_url(client, base, code, &hits[0].url).await,
        count => Err(ScrapeError::ambiguous(
            format!("JavBus 有 {count} 部同番号作品，请选择正确的一部"),
            hits,
        )),
    }
}

/// Search results for the requested code, with the "show everything" cookie.
pub async fn search(
    client: &reqwest::Client,
    base: &str,
    code: &str,
) -> std::result::Result<Vec<SearchHit>, ScrapeError> {
    let html = fetch_text(client, &search_url(base, code), &search_headers(base))
        .await
        .map_err(|error| ScrapeError::failed(format!("JavBus 搜索页：{error}")))?;
    Ok(parse_search(&html, base, code)
        .into_iter()
        .filter(|hit| codes_match(&hit.code, code))
        .collect())
}

/// Fetch one known detail URL (used when the user picked a candidate).
pub async fn fetch_detail_url(
    client: &reqwest::Client,
    base: &str,
    code: &str,
    url: &str,
) -> std::result::Result<ScrapedMovie, ScrapeError> {
    let html = fetch_text(client, url, &page_headers(base))
        .await
        .map_err(|error| ScrapeError::failed(format!("JavBus 详情页：{error}")))?;
    parse_detail(&html, base, code).ok_or_else(|| ScrapeError::not_found("JavBus 详情页无法解析"))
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
            scraped.cover_url_landscape.as_deref(),
            Some("https://www.javbus.com/pics/cover/test.jpg")
        );
        assert_eq!(
            scraped.cover_url_portrait.as_deref(),
            Some("https://www.javbus.com/pics/thumb/test.jpg")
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
    fn derives_the_portrait_thumb_from_the_wide_cover() {
        assert_eq!(
            portrait_url_from_cover("https://www.javbus.com/pics/cover/7j92_b.jpg").as_deref(),
            Some("https://www.javbus.com/pics/thumb/7j92.jpg")
        );
        assert_eq!(
            portrait_url_from_cover("/pics/cover/oy0.jpg").as_deref(),
            Some("/pics/thumb/oy0.jpg")
        );
        assert_eq!(portrait_url_from_cover("https://cdn.test/other.jpg"), None);
        assert_eq!(portrait_url_from_cover("/pics/cover/_b.jpg"), None);
    }

    #[test]
    fn parses_search_cards_with_code_date_and_thumbnail() {
        let html = r#"
<html><body><div id="waterfall">
  <div class="item">
    <a class="movie-box" href="https://www.javbus.com/ANX-001_2012-01-01">
      <div class="photo-frame"><img src="/pics/thumb/oy0.jpg" title="催眠隷女 CAノゾミ"></div>
      <div class="photo-info"><span>催眠隷女 CAノゾミ<br /><date>ANX-001</date> / <date>2012-01-01</date></span></div>
    </a>
  </div>
  <div class="item">
    <a class="movie-box" href="https://www.javbus.com/MANX-001">
      <div class="photo-frame"><img src="/pics/thumb/af70.jpg" title="別の作品"></div>
      <div class="photo-info"><span>別の作品<br /><date>MANX-001</date> / <date>2024-04-12</date></span></div>
    </a>
  </div>
</div></body></html>
"#;
        let hits = parse_search(html, "https://www.javbus.com", "ANX-001");
        assert_eq!(hits.len(), 2);
        assert_eq!(hits[0].code, "ANX-001");
        assert_eq!(hits[0].release_date.as_deref(), Some("2012-01-01"));
        assert_eq!(
            hits[0].thumb_url.as_deref(),
            Some("https://www.javbus.com/pics/thumb/oy0.jpg")
        );
        assert_eq!(hits[0].title.as_deref(), Some("催眠隷女 CAノゾミ"));
        assert!(!codes_match(&hits[1].code, "ANX-001"));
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
