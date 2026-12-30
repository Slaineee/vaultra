//! Configured public metadata providers.
//!
//! Network access lives in Rust only. Providers are split into pure parsing
//! functions (unit tested against synthetic fixtures) and a thin fetch layer,
//! so a source that changes its markup or blocks scripts can be repaired in
//! one file without touching the pipeline.

use regex::Regex;
use serde::{Deserialize, Serialize};
use std::sync::LazyLock;

pub mod http;
pub mod jav321;
pub mod javbus;
pub mod javdb;
pub mod javlibrary;
pub mod pipeline;

/// Scraper sources this build understands.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Source {
    Javbus,
    Javdb,
    Jav321,
    Javlibrary,
}

impl Source {
    pub fn id(&self) -> &'static str {
        match self {
            Self::Javbus => "javbus",
            Self::Javdb => "javdb",
            Self::Jav321 => "jav321",
            Self::Javlibrary => "javlibrary",
        }
    }

    pub fn label(&self) -> &'static str {
        match self {
            Self::Javbus => "JavBus",
            Self::Javdb => "JavDB",
            Self::Jav321 => "Jav321",
            Self::Javlibrary => "JavLibrary",
        }
    }

    pub fn default_base(&self) -> &'static str {
        match self {
            Self::Javbus => "https://www.javbus.com",
            Self::Javdb => "https://javdb.com",
            Self::Jav321 => "https://www.jav321.com",
            Self::Javlibrary => "https://www.javlibrary.com",
        }
    }
}

/// Everything a source can contribute to a movie.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct ScrapedMovie {
    pub source: String,
    pub source_url: String,
    pub code: String,
    pub title: Option<String>,
    pub release_date: Option<String>,
    pub duration_secs: Option<i64>,
    pub director: Option<String>,
    pub studio: Option<String>,
    pub label: Option<String>,
    pub series: Option<String>,
    pub genres: Vec<String>,
    pub actors: Vec<String>,
    /// Some sources publish both jacket ratios, some only one.
    pub cover_url_portrait: Option<String>,
    pub cover_url_landscape: Option<String>,
    pub preview_urls: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SearchHit {
    pub code: String,
    pub url: String,
    pub title: Option<String>,
    pub release_date: Option<String>,
    pub thumb_url: Option<String>,
}

/// A failed or ambiguous lookup on the selected source.
#[derive(Debug, Clone, PartialEq)]
pub struct ScrapeError {
    pub message: String,
    /// True when the selected source returned no matching work.
    pub not_found: bool,
    pub blocked: bool,
    pub transient: bool,
    /// Several works share the requested code: the user has to pick one.
    pub candidates: Vec<SearchHit>,
    /// The source demanded a browser check (Cloudflare) instead of the page,
    /// so the user has to pass it once in the app's verification window.
    pub needs_verification: bool,
}

impl ScrapeError {
    pub fn blocked(message: impl Into<String>) -> Self {
        Self {
            blocked: true,
            ..Self::failed(message)
        }
    }
    pub fn transient(message: impl Into<String>) -> Self {
        Self {
            transient: true,
            ..Self::failed(message)
        }
    }
    pub fn not_found(message: impl Into<String>) -> Self {
        Self {
            message: message.into(),
            blocked: false,
            transient: false,
            not_found: true,
            candidates: Vec::new(),
            needs_verification: false,
        }
    }

    pub fn failed(message: impl Into<String>) -> Self {
        Self {
            message: message.into(),
            blocked: false,
            transient: false,
            not_found: false,
            candidates: Vec::new(),
            needs_verification: false,
        }
    }

    /// More than one work matches the code; the frontend asks the user.
    pub fn ambiguous(message: impl Into<String>, candidates: Vec<SearchHit>) -> Self {
        Self {
            message: message.into(),
            blocked: false,
            transient: false,
            not_found: false,
            candidates,
            needs_verification: false,
        }
    }

    /// The site answered with a bot challenge: only a real browser session can
    /// clear it, so the UI offers the verification window instead of retrying.
    pub fn challenge(message: impl Into<String>) -> Self {
        Self {
            message: message.into(),
            blocked: false,
            transient: false,
            not_found: false,
            candidates: Vec::new(),
            needs_verification: true,
        }
    }
}

/// The provider the user picked. Scraping never silently switches source:
/// a failure is reported so the user can retry or change the setting.
pub fn configured_source(setting: &str) -> Source {
    match setting {
        "javdb" => Source::Javdb,
        "jav321" => Source::Jav321,
        "javlibrary" => Source::Javlibrary,
        _ => Source::Javbus,
    }
}

fn public_page_error(err: http::FetchError) -> ScrapeError {
    match err.status {
        Some(403 | 429 | 401) => ScrapeError::blocked(err.message),
        Some(404 | 410) => ScrapeError::not_found(err.message),
        None | Some(500..=599) => ScrapeError::transient(err.message),
        _ => ScrapeError::failed(err.message),
    }
}

pub fn site_url(base: &str, target: &str) -> Option<reqwest::Url> {
    let base = reqwest::Url::parse(base).ok()?;
    let url = base.join(target.trim()).ok()?;
    (matches!(url.scheme(), "https" | "http")
        && url.origin() == base.origin()
        && url.username().is_empty()
        && url.password().is_none())
    .then_some(url)
}

fn image_link(base: &str, path: &str) -> Option<String> {
    if path.trim().is_empty() {
        return None;
    }
    let url = reqwest::Url::parse(base).ok()?.join(path.trim()).ok()?;
    (matches!(url.scheme(), "https" | "http")
        && url.username().is_empty()
        && url.password().is_none())
    .then(|| url.to_string())
}

/// Trim, drop empties and de-duplicate while keeping the source order.
pub fn clean_list(values: impl IntoIterator<Item = String>) -> Vec<String> {
    let mut seen = std::collections::HashSet::new();
    let mut out = Vec::new();
    for value in values {
        let trimmed = value.trim();
        if trimmed.is_empty() {
            continue;
        }
        let key = trimmed.to_lowercase();
        if seen.insert(key) {
            out.push(trimmed.to_string());
        }
    }
    out
}

pub fn clean_text(value: &str) -> Option<String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}

/// Normalise `2024-5-1`, `2024/05/01` and `2024.05.01` to `YYYY-MM-DD`.
pub fn normalize_date(value: &str) -> Option<String> {
    let digits: Vec<String> = value
        .split(|c: char| !c.is_ascii_digit())
        .filter(|part| !part.is_empty())
        .map(str::to_string)
        .collect();
    if digits.len() < 3 {
        return None;
    }
    let year = digits[0].clone();
    if year.len() != 4 {
        return None;
    }
    let month: u32 = digits[1].parse().ok()?;
    let day: u32 = digits[2].parse().ok()?;
    if !(1..=12).contains(&month) || !(1..=31).contains(&day) {
        return None;
    }
    Some(format!("{year}-{month:02}-{day:02}"))
}

/// Parse Japanese/Chinese duration labels into seconds.
///
/// Supported units:
/// - hours: `時間`, `小時`, `小时`
/// - minutes: `分鐘`, `分钟`, `分`
///
/// A number without a recognised unit is interpreted as minutes for backwards
/// compatibility. Decimal values, seconds and `h`/`m` suffixes are not
/// supported.
pub fn parse_duration_secs(value: &str) -> Option<i64> {
    static DURATION_HOURS: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"(\d+)\s*(?:時間|小時|小时)").expect("valid duration-hours regex")
    });
    static DURATION_MINUTES: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"(\d+)\s*(?:分鐘|分钟|分)").expect("valid duration-minutes regex")
    });

    let hours = if let Some(captures) = DURATION_HOURS.captures(value) {
        Some(captures[1].parse::<i64>().ok()?)
    } else {
        None
    };
    let minutes = if let Some(captures) = DURATION_MINUTES.captures(value) {
        Some(captures[1].parse::<i64>().ok()?)
    } else {
        None
    };

    if hours.is_none() && minutes.is_none() {
        let number: String = value
            .chars()
            .skip_while(|c| !c.is_ascii_digit())
            .take_while(|c| c.is_ascii_digit())
            .collect();
        let minutes = number.parse::<i64>().ok()?;
        if minutes <= 0 {
            return None;
        }
        return minutes.checked_mul(60);
    }

    let mut total = 0i64;
    if let Some(hours) = hours {
        total = total.checked_add(hours.checked_mul(3600)?)?;
    }
    if let Some(minutes) = minutes {
        total = total.checked_add(minutes.checked_mul(60)?)?;
    }
    if total <= 0 {
        return None;
    }
    Some(total)
}

/// `LABEL: value` -> (`LABEL`, `value`), tolerant of full-width colons.
pub fn split_label(text: &str) -> Option<(String, String)> {
    let (index, separator) = text
        .char_indices()
        .find(|(_, character)| *character == ':' || *character == '：')?;
    let label = text[..index].trim().to_string();
    let value = text[index + separator.len_utf8()..].trim().to_string();
    if label.is_empty() {
        return None;
    }
    Some((label, value))
}

/// Resolve a possibly relative URL against the page it came from.
///
/// Sites link their results in every shape - absolute, protocol-relative,
/// root-relative and `./`-relative - so the page URL (not the bare origin) is
/// the base: JavLibrary serves `./javxxxx.html` from `/cn/`, and resolving that
/// against the origin would silently point at a path that does not exist.
pub fn absolute_url(page_url: &str, href: &str) -> String {
    let href = href.trim();
    if href.is_empty() {
        return page_url.to_string();
    }
    if href.starts_with("http://") || href.starts_with("https://") {
        return href.to_string();
    }
    if href.starts_with("//") {
        return format!("https:{href}");
    }

    let page = page_url.split(['?', '#']).next().unwrap_or(page_url);
    let scheme_end = page.find("://").map(|index| index + 3).unwrap_or(0);
    let host_end = page[scheme_end..].find('/').map(|index| scheme_end + index);

    if let Some(rest) = href.strip_prefix('/') {
        let origin = match host_end {
            Some(index) => &page[..index],
            None => page,
        };
        return format!("{origin}/{rest}");
    }

    let Some(host_end) = host_end else {
        // No path on the page URL: it is already the directory.
        return format!("{}/{}", page.trim_end_matches('/'), href);
    };
    let mut directory = match page.rfind('/') {
        Some(index) if index >= host_end => page[..=index].to_string(),
        _ => format!("{}/", &page[..host_end]),
    };

    let mut target = href;
    while let Some(rest) = target.strip_prefix("./") {
        target = rest;
    }
    while let Some(rest) = target.strip_prefix("../") {
        target = rest;
        let trimmed = directory.trim_end_matches('/');
        if let Some(index) = trimmed.rfind('/') {
            if index + 1 > scheme_end {
                directory = format!("{}/", &trimmed[..index]);
            }
        }
    }
    format!("{directory}{target}")
}

/// `ABC-123` / `abc 123` -> `ABC-123`, used to compare a code with page text.
pub fn normalize_code(value: &str) -> String {
    let upper = value.trim().to_uppercase();
    upper
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect::<String>()
        .split('-')
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join("-")
}

pub fn codes_match(left: &str, right: &str) -> bool {
    let code = normalize_code(left);
    !code.is_empty() && code == normalize_code(right)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_dates_and_durations() {
        assert_eq!(normalize_date("2024-05-01").as_deref(), Some("2024-05-01"));
        assert_eq!(normalize_date("2024/5/9").as_deref(), Some("2024-05-09"));
        assert_eq!(normalize_date("2024.12.31").as_deref(), Some("2024-12-31"));
        assert_eq!(normalize_date("day one"), None);
        assert_eq!(normalize_date("2024-13-01"), None);

        assert_eq!(parse_duration_secs("2時間"), Some(7200));
        assert_eq!(parse_duration_secs("2 時間"), Some(7200));
        assert_eq!(parse_duration_secs("2小時"), Some(7200));
        assert_eq!(parse_duration_secs("2小时"), Some(7200));
        assert_eq!(parse_duration_secs("1時間30分"), Some(5400));
        assert_eq!(parse_duration_secs("120分鐘"), Some(7200));
        assert_eq!(parse_duration_secs(" 90 分"), Some(5400));
        assert_eq!(parse_duration_secs("120"), Some(7200));
        assert_eq!(parse_duration_secs("0分"), None);
        assert_eq!(parse_duration_secs("未知"), None);
        assert_eq!(parse_duration_secs(""), None);
        assert_eq!(parse_duration_secs("9223372036854775807分鐘"), None);
        assert_eq!(parse_duration_secs("999999999999999999999時間30分"), None);
    }

    #[test]
    fn splits_labels_with_both_colons() {
        assert_eq!(
            split_label("識別碼: TEST-001"),
            Some(("識別碼".to_string(), "TEST-001".to_string()))
        );
        assert_eq!(
            split_label("發行日期：2024-05-01"),
            Some(("發行日期".to_string(), "2024-05-01".to_string()))
        );
        assert_eq!(split_label("no separator"), None);
    }

    #[test]
    fn resolves_urls_and_matches_codes() {
        assert_eq!(
            absolute_url("https://www.javbus.com", "/pics/cover/a.jpg"),
            "https://www.javbus.com/pics/cover/a.jpg"
        );
        assert_eq!(
            absolute_url("https://www.javbus.com", "https://cdn.test/a.jpg"),
            "https://cdn.test/a.jpg"
        );
        // Protocol-relative and page-relative links resolve against the page.
        assert_eq!(
            absolute_url("https://www.javbus.com/STARS-197", "//cdn.test/a.jpg"),
            "https://cdn.test/a.jpg"
        );
        assert_eq!(
            absolute_url(
                "https://www.javlibrary.com/cn/vl_searchbyid.php?keyword=SSIS-455&page=1",
                "./javme4i65e.html"
            ),
            "https://www.javlibrary.com/cn/javme4i65e.html"
        );
        assert_eq!(
            absolute_url("https://www.javlibrary.com/cn/javabc.html", "javdef.html"),
            "https://www.javlibrary.com/cn/javdef.html"
        );
        assert_eq!(
            absolute_url(
                "https://www.javlibrary.com/cn/javabc.html",
                "../en/javdef.html"
            ),
            "https://www.javlibrary.com/en/javdef.html"
        );
        assert_eq!(
            absolute_url("https://www.javbus.com/", "pics/cover/a.jpg"),
            "https://www.javbus.com/pics/cover/a.jpg"
        );
        assert!(codes_match("abc-123", "ABC-123"));
        assert!(codes_match("ssis 455", "SSIS-455"));
        assert!(!codes_match("SSIS-455", "SSIS-456"));
        assert!(!codes_match("-", "?"));
    }

    #[test]
    fn resolves_the_configured_source() {
        assert_eq!(configured_source("javbus"), Source::Javbus);
        assert_eq!(configured_source("javlibrary"), Source::Javlibrary);
        // Unknown or legacy values fall back to the default provider.
        assert_eq!(configured_source("auto"), Source::Javbus);
        assert_eq!(configured_source(""), Source::Javbus);
    }
}
