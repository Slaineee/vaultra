use super::*;

/// Payload of the `scrape-verification` event.
#[derive(Clone, serde::Serialize)]
struct ScrapeVerificationEvent {
    status: String,
    message: String,
}

/// What a scrape-state reset actually removed, so the UI can report it.
#[derive(serde::Serialize)]
pub(crate) struct ScrapeResetSummary {
    credential_cleared: bool,
    cache_rows: usize,
    browsing_data_cleared: bool,
}

/// Label of the window that runs a site's browser check (Cloudflare).
pub(crate) const VERIFY_WINDOW_LABEL: &str = "scrape-verify";

/// True when a cookie jar carries the actual clearance token.
///
/// `__cf_bm` and `cf_chl_*` are set while the challenge is still running, so
/// their presence says nothing about whether the page is cleared.
fn has_clearance_token<'a>(cookies: impl IntoIterator<Item = (&'a str, &'a str)>) -> bool {
    cookies
        .into_iter()
        .any(|(name, value)| name == "cf_clearance" && !value.trim().is_empty())
}

/// The URL the check window opens.
///
/// A fresh URL prevents WebView2 from displaying cached HTML after a reset.
/// A cached page could look successful without obtaining a new credential.
fn verification_url(base: &str, stamp: i64) -> String {
    format!("{}/cn/?vaultra_verify={stamp}", base.trim_end_matches('/'))
}

/// Cloudflare cookies the verification window holds once the check passes.
///
/// Only `cf_*` / `__cf*` entries are taken: the window shares its cookie jar
/// with the rest of the profile, and a login cookie is not ours to copy.
///
/// The challenge writes `__cf_bm` (and short-lived `cf_chl_*` entries) *before*
/// the page is cleared, so a jar without `cf_clearance` is not a clearance at
/// all - probing with it only produces a failure the user cannot act on. The
/// first real-machine run reported exactly that: the first attempt said
/// "未通过" while the second (same window, token by then present) succeeded.
fn cloudflare_cookie_header(window: &tauri::WebviewWindow, url: &tauri::Url) -> Option<String> {
    let cookies = window.cookies_for_url(url.clone()).ok()?;
    if !has_clearance_token(cookies.iter().map(|cookie| (cookie.name(), cookie.value()))) {
        return None;
    }
    let parts = cookies
        .iter()
        .filter(|cookie| {
            let name = cookie.name();
            name == "cf_clearance" || name.starts_with("cf_") || name.starts_with("__cf")
        })
        .map(|cookie| format!("{}={}", cookie.name(), cookie.value()))
        .collect::<Vec<_>>();
    Some(parts.join("; "))
}

/// One real request with the captured cookie: a cookie Cloudflare still rejects
/// must never leave the app looking verified.
async fn probe_clearance(
    settings: &scraper::pipeline::ScrapeSettings,
    cookie: &str,
) -> Result<(), String> {
    let client = settings.client()?;
    scraper::javlibrary::probe(
        &client,
        settings.base_for(scraper::Source::Javlibrary),
        Some(cookie),
    )
    .await
    .map(|_| ())
    .map_err(|error| error.message)
}

/// Keep the captured cookie so scraping can use it immediately.
fn store_clearance(cookie: &str) -> Result<(), String> {
    let conn = store::open_app()?;
    store::save_scrape_cookie(&conn, cookie)
}

/// Drop a cookie the site refused, so the UI stops claiming "已验证".
fn forget_clearance() {
    if let Ok(conn) = store::open_app() {
        let _ = store::clear_scrape_cookie(&conn);
    }
}

/// Serialize setup/reset and every watcher side effect. A reset invalidates
/// and aborts the old watcher before clearing any data.
struct VerificationState {
    generation: u64,
    watcher: Option<tauri::async_runtime::JoinHandle<()>>,
}

impl VerificationState {
    fn cancel(&mut self) -> u64 {
        self.generation += 1;
        if let Some(watcher) = self.watcher.take() {
            watcher.abort();
        }
        self.generation
    }
}

static VERIFICATION: tokio::sync::Mutex<VerificationState> =
    tokio::sync::Mutex::const_new(VerificationState {
        generation: 0,
        watcher: None,
    });

/// WebView2 supports HTTP and SOCKS5 proxies without embedded credentials.
/// Reject unsupported forms rather than silently verify through another route.
fn verification_proxy(value: Option<&str>) -> Result<Option<tauri::Url>, String> {
    let Some(value) = value.map(str::trim).filter(|value| !value.is_empty()) else {
        return Ok(None);
    };
    let mut url = tauri::Url::parse(value)
        .map_err(|_| "验证代理地址无效，请使用 http:// 或 socks5:// 地址".to_string())?;
    if !matches!(url.scheme(), "http" | "socks5")
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
        || !matches!(url.path(), "" | "/")
    {
        return Err("浏览器验证仅支持无用户名密码的 http:// 或 socks5:// 代理".to_string());
    }
    // Tauri's proxy parser needs an explicit port, including the HTTP default.
    if url.port().is_none() {
        // Url normalizes :80 away for HTTP; the builder uses port(), so use
        // additional browser arguments for HTTP's default below.
        if url.scheme() == "socks5" {
            url.set_port(Some(1080)).map_err(|_| "代理端口无效")?;
        }
    }
    Ok(Some(url))
}

fn verification_profile(proxy: Option<&tauri::Url>) -> Result<PathBuf, String> {
    use std::hash::{Hash, Hasher};
    let mut hash = std::collections::hash_map::DefaultHasher::new();
    proxy.map(tauri::Url::as_str).hash(&mut hash);
    // Different proxy options must not reuse the main WebView2 browser process.
    Ok(store::app_data_dir()?
        .join("webview-verification")
        .join(format!("{:016x}", hash.finish())))
}

/// Wait for destruction so a following open cannot focus a closing window.
async fn close_verification_window(window: &tauri::WebviewWindow) -> Result<(), String> {
    let (sender, receiver) = tokio::sync::oneshot::channel();
    let sender = std::sync::Mutex::new(Some(sender));
    window.on_window_event(move |event| {
        if matches!(event, tauri::WindowEvent::Destroyed) {
            if let Some(sender) = sender.lock().unwrap().take() {
                let _ = sender.send(());
            }
        }
    });
    window.destroy().map_err(|error| error.to_string())?;
    receiver.await.map_err(|_| "关闭验证窗口失败".to_string())
}

/// Always start from a clean browser jar, including after a rejected clearance.
#[tauri::command]
pub(crate) async fn open_scrape_verification(
    app: tauri::AppHandle,
    source: String,
) -> Result<(), String> {
    if source != "javlibrary" {
        return Err("只有 JavLibrary 需要人机验证".to_string());
    }
    let mut state = VERIFICATION.lock().await;
    if let Some(window) = app.get_webview_window(VERIFY_WINDOW_LABEL) {
        window.set_focus().map_err(|error| error.to_string())?;
        return Ok(());
    }
    let generation = state.cancel();
    let settings = {
        let conn = store::open_app()?;
        scraper::pipeline::ScrapeSettings::from_conn(&conn)?
    };
    let proxy = verification_proxy(settings.proxy.as_deref())?;
    let home = verification_url(
        settings.base_for(scraper::Source::Javlibrary),
        store::unix_seconds(),
    );
    let url =
        tauri::Url::parse(&home).map_err(|error| format!("JavLibrary 域名无法解析：{error}"))?;
    let mut builder = tauri::WebviewWindowBuilder::new(
        &app,
        VERIFY_WINDOW_LABEL,
        tauri::WebviewUrl::External(tauri::Url::parse("about:blank").unwrap()),
    )
    .title("JavLibrary 人机验证")
    .inner_size(1080.0, 800.0)
    .min_inner_size(720.0, 520.0)
    .center()
    .visible(false)
    .data_directory(verification_profile(proxy.as_ref())?)
    .user_agent(scraper::http::BROWSER_USER_AGENT);
    if let Some(proxy) = proxy {
        #[cfg(windows)]
        if proxy.scheme() == "http" && proxy.port().is_none() {
            builder = builder.additional_browser_args(&format!(
                "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --proxy-server=http://{}:80",
                proxy.host().unwrap()
            ));
        } else {
            builder = builder.proxy_url(proxy);
        }
        #[cfg(not(windows))]
        {
            builder = builder.proxy_url(proxy);
        }
    }
    let window = builder
        .build()
        .map_err(|error| format!("打开验证窗口失败：{error}"))?;
    if let Err(error) = webview_data::clear(&window).await {
        let _ = close_verification_window(&window).await;
        return Err(format!("清除旧验证数据失败：{error}"));
    }
    forget_clearance();
    if let Err(error) = window
        .navigate(url.clone())
        .and_then(|_| window.show())
        .and_then(|_| window.set_focus())
    {
        let _ = close_verification_window(&window).await;
        return Err(format!("加载验证页面失败：{error}"));
    }
    logger::info(&format!(
        "scrape verification opened generation={generation} url={home}"
    ));
    let _ = app.emit(
        "scrape-verification",
        ScrapeVerificationEvent {
            status: "opened".to_string(),
            message: String::new(),
        },
    );
    state.watcher = Some(tauri::async_runtime::spawn(async move {
        for _ in 0..60 {
            tokio::time::sleep(std::time::Duration::from_secs(1)).await;
            let mut cookie = {
                let state = VERIFICATION.lock().await;
                if state.generation != generation
                    || app.get_webview_window(VERIFY_WINDOW_LABEL).is_none()
                {
                    return;
                }
                let Some(cookie) = cloudflare_cookie_header(&window, &url) else {
                    continue;
                };
                cookie
            };
            let mut failure = String::new();
            let mut confirmed = false;
            for attempt in 1..=3 {
                if attempt > 1 {
                    tokio::time::sleep(std::time::Duration::from_millis(1500)).await;
                    let state = VERIFICATION.lock().await;
                    if state.generation != generation {
                        return;
                    }
                    cookie = cloudflare_cookie_header(&window, &url).unwrap_or(cookie);
                }
                match probe_clearance(&settings, &cookie).await {
                    Ok(()) => {
                        confirmed = true;
                        break;
                    }
                    Err(message) => {
                        logger::warn(&format!(
                            "javlibrary clearance probe {attempt}/3 failed: {message}"
                        ));
                        failure = message;
                    }
                }
            }
            let state = VERIFICATION.lock().await;
            if state.generation != generation {
                return;
            }
            if confirmed {
                if let Err(error) = store_clearance(&cookie) {
                    confirmed = false;
                    failure = format!("保存验证凭证失败：{error}");
                }
            }
            if !confirmed {
                forget_clearance();
            }
            let _ = close_verification_window(&window).await;
            let _ = app.emit(
                "scrape-verification",
                ScrapeVerificationEvent {
                    status: if confirmed { "ok" } else { "failed" }.to_string(),
                    message: failure,
                },
            );
            return;
        }
        let state = VERIFICATION.lock().await;
        if state.generation != generation {
            return;
        }
        let _ = close_verification_window(&window).await;
        let _ = app.emit(
            "scrape-verification",
            ScrapeVerificationEvent {
                status: "timeout".to_string(),
                message: "仍未检测到已通过验证".to_string(),
            },
        );
    }));
    Ok(())
}

/// Drop everything that can make a source look "already handled": the stored
/// Cloudflare credential, the metadata cache and the WebView2 browsing data.
///
/// The browsing data matters most: it holds both the cookies *and* the HTML
/// cache, and a cached page is what once made the verification window look
/// "already passed" while no cookie existed to capture.
#[tauri::command]
pub(crate) async fn reset_scrape_state(
    app: tauri::AppHandle,
) -> Result<ScrapeResetSummary, String> {
    let mut state = VERIFICATION.lock().await;
    state.cancel();
    let mut browsing_data_cleared = true;
    if let Some(window) = app.get_webview_window(VERIFY_WINDOW_LABEL) {
        let result = webview_data::clear(&window).await;
        let _ = close_verification_window(&window).await;
        result.map_err(|error| format!("清除验证窗口数据失败：{error}"))?;
    }
    let (credential_cleared, cache_rows) = {
        let conn = store::open_app()?;
        let had_credential = !store::get_ui_settings(&conn)?
            .scrape_cookie_javlibrary
            .trim()
            .is_empty();
        store::clear_scrape_cookie(&conn)?;
        let rows = store::clear_scrape_cache(&conn)?;
        (had_credential, rows)
    };

    if let Some(window) = app.get_webview_window("main") {
        webview_data::clear(&window)
            .await
            .map_err(|error| format!("清除浏览器数据失败：{error}"))?;
    } else {
        browsing_data_cleared = false;
    }

    logger::info(&format!(
        "scrape state reset credential={credential_cleared} cache_rows={cache_rows} browsing_data={browsing_data_cleared}"
    ));
    Ok(ScrapeResetSummary {
        credential_cleared,
        cache_rows,
        browsing_data_cleared,
    })
}

#[tauri::command]
pub(crate) async fn set_ui_settings(
    app: tauri::AppHandle,
    values: std::collections::HashMap<String, String>,
) -> Result<(), String> {
    let mut state = VERIFICATION.lock().await;
    let changed = {
        let conn = store::open_app()?;
        store::set_ui_settings(&conn, &values)?
    };
    if changed {
        state.cancel();
        if let Some(window) = app.get_webview_window(VERIFY_WINDOW_LABEL) {
            close_verification_window(&window).await?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn needs_the_clearance_token_before_a_cookie_jar_counts() {
        // What Cloudflare sets while the challenge is still running.
        assert!(!has_clearance_token([
            ("__cf_bm", "abc"),
            ("cf_chl_2", "0.123"),
        ]));
        // An empty token is not a clearance either.
        assert!(!has_clearance_token([("cf_clearance", "   ")]));
        assert!(has_clearance_token([
            ("__cf_bm", "abc"),
            ("cf_clearance", "token-value"),
        ]));
    }

    #[test]
    fn verifies_through_a_cache_busting_url() {
        // The stamp keeps the check window off the WebView2 HTML cache; the
        // site ignores the unknown parameter (checked against the live page).
        assert_eq!(
            verification_url("https://www.javlibrary.com/", 1789305000),
            "https://www.javlibrary.com/cn/?vaultra_verify=1789305000"
        );
    }

    #[test]
    fn validates_browser_proxy_routes_without_silent_fallback() {
        assert!(verification_proxy(None).unwrap().is_none());
        assert_eq!(
            verification_proxy(Some("http://127.0.0.1:8080"))
                .unwrap()
                .unwrap()
                .port(),
            Some(8080)
        );
        assert_eq!(
            verification_proxy(Some("socks5://127.0.0.1"))
                .unwrap()
                .unwrap()
                .port(),
            Some(1080)
        );
        for invalid in [
            "https://127.0.0.1:8080",
            "http://user:secret@127.0.0.1:8080",
            "not a proxy",
            "http://127.0.0.1/path",
        ] {
            assert!(verification_proxy(Some(invalid)).is_err());
        }
        assert_ne!(
            verification_profile(None).unwrap(),
            verification_profile(
                verification_proxy(Some("http://127.0.0.1:8080"))
                    .unwrap()
                    .as_ref()
            )
            .unwrap()
        );
    }

    #[test]
    fn cancelling_verification_drops_a_pending_probe_before_it_can_write() {
        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap();
        runtime.block_on(async {
            let (sender, receiver) = tokio::sync::oneshot::channel::<()>();
            let mut state = VerificationState {
                generation: 0,
                watcher: None,
            };
            let generation = state.cancel();
            state.watcher = Some(tauri::async_runtime::spawn(async move {
                // Simulate a probe waiting on the network. Its sender can only
                // fire if this obsolete task is allowed to continue.
                std::future::pending::<()>().await;
                let _ = sender.send(());
            }));
            state.cancel();
            assert_ne!(state.generation, generation);
            assert!(
                tokio::time::timeout(std::time::Duration::from_secs(2), receiver)
                    .await
                    .unwrap()
                    .is_err()
            );
        });
    }
}
