//! Thin HTTP layer shared by every provider.

use reqwest::Client;
use std::time::Duration;

pub const BROWSER_USER_AGENT: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) \
AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";

#[derive(Debug, Clone)]
pub struct HttpConfig {
    pub proxy: Option<String>,
    pub timeout_secs: u64,
}

impl Default for HttpConfig {
    fn default() -> Self {
        Self {
            proxy: None,
            timeout_secs: 20,
        }
    }
}

pub fn build_client(config: &HttpConfig) -> std::result::Result<Client, String> {
    let mut builder = Client::builder()
        .user_agent(BROWSER_USER_AGENT)
        .timeout(Duration::from_secs(config.timeout_secs.clamp(5, 120)))
        .redirect(reqwest::redirect::Policy::limited(6))
        .gzip(true)
        .brotli(true);

    if let Some(proxy) = config
        .proxy
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        builder = builder
            .proxy(reqwest::Proxy::all(proxy).map_err(|error| format!("代理地址无效：{error}"))?);
    }

    builder.build().map_err(|error| error.to_string())
}

/// A failed page fetch: the readable message plus the HTTP status, so a
/// provider can tell a bot challenge apart from a missing page.
#[derive(Debug, Clone)]
pub struct FetchError {
    pub message: String,
    /// `None` when the request never got an answer (DNS, proxy, timeout).
    pub status: Option<u16>,
}

impl FetchError {
    fn transport(message: impl Into<String>) -> Self {
        Self {
            message: message.into(),
            status: None,
        }
    }

    /// Cloudflare answers a blocked scripted request with 403 and rate-limits
    /// with 429; both need a real browser session, not a retry.
    pub fn is_challenge(&self) -> bool {
        matches!(self.status, Some(403 | 429))
    }
}

impl std::fmt::Display for FetchError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str(&self.message)
    }
}

/// Fetch a page as text, mapping non-success statuses to readable errors.
pub async fn fetch_text(
    client: &Client,
    url: &str,
    extra_headers: &[(&str, &str)],
) -> std::result::Result<String, FetchError> {
    let mut request = client
        .get(url)
        .header(
            "Accept",
            "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        )
        .header("Accept-Language", "zh-CN,zh;q=0.9,ja;q=0.8,en;q=0.7")
        .header("Cache-Control", "no-cache");

    for (name, value) in extra_headers {
        request = request.header(*name, *value);
    }

    let response = request
        .send()
        .await
        .map_err(|error| FetchError::transport(format!("请求失败：{error}")))?;

    let status = response.status();
    if status == reqwest::StatusCode::FORBIDDEN {
        return Err(FetchError {
            message: "HTTP 403：站点拒绝了本次请求（可能需要人机验证或代理）".to_string(),
            status: Some(403),
        });
    }
    if status == reqwest::StatusCode::TOO_MANY_REQUESTS {
        return Err(FetchError {
            message: "HTTP 429：请求过于频繁，站点要求稍后再试".to_string(),
            status: Some(429),
        });
    }
    if !status.is_success() {
        return Err(FetchError {
            message: format!("HTTP {status}"),
            status: Some(status.as_u16()),
        });
    }

    response
        .text()
        .await
        .map_err(|error| FetchError::transport(error.to_string()))
}

/// Download a binary asset (cover, preview) with a sane size ceiling.
pub async fn fetch_bytes(
    client: &Client,
    url: &str,
    max_bytes: usize,
    referer: Option<&str>,
) -> std::result::Result<Vec<u8>, String> {
    let mut request = client
        .get(url)
        .header(
            "Accept",
            "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8,*/*;q=0.5",
        )
        .header("Accept-Language", "zh-CN,zh;q=0.9,ja;q=0.8");
    if let Some(referer) = referer.filter(|value| !value.trim().is_empty()) {
        // Several sources hotlink-protect their covers.
        request = request.header("Referer", referer);
    }

    let response = request
        .send()
        .await
        .map_err(|error| format!("下载失败：{error}"))?;

    let status = response.status();
    if !status.is_success() {
        return Err(format!("下载失败：HTTP {status}"));
    }
    if let Some(length) = response.content_length() {
        if length as usize > max_bytes {
            return Err(format!("图片过大（{} 字节）", length));
        }
    }

    let bytes = response
        .bytes()
        .await
        .map_err(|error| format!("读取失败：{error}"))?;
    if bytes.len() > max_bytes {
        return Err(format!("图片过大（{} 字节）", bytes.len()));
    }
    Ok(bytes.to_vec())
}
