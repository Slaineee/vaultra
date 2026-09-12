//! Metadata scraping for javbus / javlibrary.
//!
//! Network access lives in Rust only. Providers are split into pure parsing
//! functions (unit tested against synthetic fixtures) and a thin fetch layer,
//! so a source that changes its markup or blocks scripts can be repaired in
//! one file without touching the pipeline.

use serde::{Deserialize, Serialize};

pub mod http;
pub mod javbus;
pub mod javlibrary;
pub mod pipeline;

/// Scraper sources this build understands.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Source {
    Javbus,
    Javlibrary,
}

impl Source {
    pub fn id(&self) -> &'static str {
        match self {
            Self::Javbus => "javbus",
            Self::Javlibrary => "javlibrary",
        }
    }

    pub fn label(&self) -> &'static str {
        match self {
            Self::Javbus => "JavBus",
            Self::Javlibrary => "JavLibrary",
        }
    }

    pub fn parse(value: &str) -> std::result::Result<Self, String> {
        match value {
            "javbus" => Ok(Self::Javbus),
            "javlibrary" => Ok(Self::Javlibrary),
            other => Err(format!("未知刮削来源：{other}")),
        }
    }

    pub fn default_base(&self) -> &'static str {
        match self {
            Self::Javbus => "https://www.javbus.com",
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

/// A code with no usable result from any configured source.
#[derive(Debug, Clone, PartialEq)]
pub struct ScrapeError {
    pub message: String,
    /// True when every source answered but none knew the code.
    pub not_found: bool,
    /// Several works share the requested code: the user has to pick one.
    pub candidates: Vec<SearchHit>,
}

impl ScrapeError {
    pub fn not_found(message: impl Into<String>) -> Self {
        Self {
            message: message.into(),
            not_found: true,
            candidates: Vec::new(),
        }
    }

    pub fn failed(message: impl Into<String>) -> Self {
        Self {
            message: message.into(),
            not_found: false,
            candidates: Vec::new(),
        }
    }

    /// More than one work matches the code; the frontend asks the user.
    pub fn ambiguous(message: impl Into<String>, candidates: Vec<SearchHit>) -> Self {
        Self {
            message: message.into(),
            not_found: false,
            candidates,
        }
    }
}

/// The provider the user picked. Scraping never silently switches source:
/// a failure is reported so the user can retry or change the setting.
pub fn configured_source(setting: &str) -> Source {
    match setting {
        "javlibrary" => Source::Javlibrary,
        _ => Source::Javbus,
    }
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

/// `120分鐘` / `120 分` / `2時間` -> seconds.
pub fn parse_duration_secs(value: &str) -> Option<i64> {
    let number: String = value
        .chars()
        .skip_while(|c| !c.is_ascii_digit())
        .take_while(|c| c.is_ascii_digit())
        .collect();
    let minutes: i64 = number.parse().ok()?;
    if minutes <= 0 {
        return None;
    }
    Some(minutes * 60)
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
pub fn absolute_url(base: &str, href: &str) -> String {
    let href = href.trim();
    if href.starts_with("http://") || href.starts_with("https://") {
        return href.to_string();
    }
    if href.starts_with("//") {
        return format!("https:{href}");
    }
    let base = base.trim_end_matches('/');
    if let Some(rest) = href.strip_prefix('/') {
        return format!("{base}/{rest}");
    }
    format!("{base}/{href}")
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
    normalize_code(left) == normalize_code(right)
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

        assert_eq!(parse_duration_secs("120分鐘"), Some(7200));
        assert_eq!(parse_duration_secs(" 90 分"), Some(5400));
        assert_eq!(parse_duration_secs("未知"), None);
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
        assert!(codes_match("abc-123", "ABC-123"));
        assert!(codes_match("ssis 455", "SSIS-455"));
        assert!(!codes_match("SSIS-455", "SSIS-456"));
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
