//! The search form returns a detail page for a single, matching product code.
use super::{
    clean_list, clean_text, codes_match, image_link, normalize_date, parse_duration_secs,
    ScrapeError, ScrapedMovie,
};
use scraper::{Html, Selector};

fn sel(s: &str) -> Selector {
    Selector::parse(s).expect("static selector")
}

pub fn parse_detail(body: &str, url: &str, code: &str) -> Option<ScrapedMovie> {
    let page = Html::parse_document(body);
    let info = page.select(&sel(".col-md-9")).find(|node| {
        node.select(&sel("b,strong")).any(|b| {
            b.text()
                .any(|t| t.contains("品番") || t.contains("番号") || t.contains("番號"))
        })
    })?;
    let mut movie = ScrapedMovie {
        code: code.into(),
        source: "jav321".into(),
        source_url: url.into(),
        ..Default::default()
    };
    let mut confirmed = false;
    for b in info.select(&sel("b,strong")) {
        let label = b.text().collect::<String>();
        let value = b
            .next_siblings()
            .take_while(|n| !n.value().is_element())
            .filter_map(|n| n.value().as_text())
            .map(|s| s.to_string())
            .collect::<String>();
        let value = value
            .trim_start_matches([' ', ':', '：', '\n', '\t', '\r'])
            .trim();
        match label.trim().trim_end_matches([':', '：']) {
            "品番" | "番号" | "番號" => confirmed = codes_match(value, code),
            "配信開始日" | "発売日" | "發行日期" | "发行日期" => {
                movie.release_date = normalize_date(value)
            }
            "収録時間" | "時長" | "时长" => {
                movie.duration_secs = parse_duration_secs(value)
            }
            _ => {}
        }
    }
    if !confirmed {
        return None;
    }
    let links = |selector: &str| {
        clean_list(
            page.select(&sel(selector))
                .map(|a| a.text().collect::<String>()),
        )
    };
    movie.title = page
        .select(&sel(".panel-heading h3"))
        .next()
        .and_then(|e| e.text().find_map(clean_text));
    movie.title.as_ref()?;
    movie.series = links(".col-md-9 a[href*='/series/']").into_iter().next();
    movie.studio = links(".col-md-9 a[href*='/company/']").into_iter().next();
    movie.actors = links(".thumbnail a[href*='/star/'],.col-md-9 a[href*='/star/']");
    movie.genres = links(".col-md-9 a[href*='/genre/']");
    let cover = page
        .select(&sel(".col-md-3 img.img-responsive, img[itemprop='image']"))
        .find_map(|el| el.attr("data-original").or_else(|| el.attr("src")))
        .and_then(|s| image_link(url, s));
    if let Some(c) = cover {
        if c.ends_with("pl.jpg") || c.ends_with("ps.jpg") {
            (movie.cover_url_portrait, movie.cover_url_landscape) =
                super::javlibrary::dmm_cover_pair(&c);
        } else {
            movie.cover_url_landscape = Some(c);
        }
    }
    Some(movie)
}

pub async fn fetch_movie(
    client: &reqwest::Client,
    base: &str,
    code: &str,
) -> Result<ScrapedMovie, ScrapeError> {
    let search = format!("{}/search", base.trim_end_matches('/'));
    let response = client
        .post(&search)
        .header("Content-Type", "application/x-www-form-urlencoded")
        .body(format!("sn={}", urlencoding::encode(code)))
        .send()
        .await
        .map_err(|e| ScrapeError::transient(e.to_string()))?;
    let url = response.url().to_string();
    if super::site_url(base, &url).is_none() {
        return Err(ScrapeError::blocked("站点跳转到其他域名，请检查来源设置"));
    }
    let html = super::http::read_page(response)
        .await
        .map_err(super::public_page_error)?;
    parse_detail(&html, &url, code)
        .ok_or_else(|| ScrapeError::not_found("没有找到番号一致的详情页"))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn matches_exclusively_by_article_number() {
        let html = r#"<div class="panel-heading"><h3>Fixture <small>Example</small></h3></div>
        <div class="col-md-9"><b>品番</b>: test-001<br><b>配信開始日</b>: 2022/09/01<br><b>収録時間</b>: 91分<br><a href="/genre/1">Test</a><a href="/company/1">Studio</a></div>
        <div class="thumbnail"><a href="/star/1"><img>Actor</a></div><div class="col-md-3"><img class="img-responsive" src="//test.invalid/aapl.jpg"></div>"#;
        let m = parse_detail(html, "https://example.invalid/video/1", "TEST-001").unwrap();
        assert_eq!(m.actors, ["Actor"]);
        assert_eq!(m.genres, ["Test"]);
        assert_eq!(m.duration_secs, Some(5460));
        assert_eq!(m.title.as_deref(), Some("Fixture"));
        assert_eq!(
            m.cover_url_portrait.as_deref(),
            Some("https://test.invalid/aaps.jpg")
        );
        assert!(parse_detail(html, "https://example.invalid", "TEST-010").is_none());
    }
}
