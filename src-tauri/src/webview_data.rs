//! Await the native completion, rather than just queuing a browser-data clear.

#[cfg(windows)]
pub async fn clear(window: &tauri::WebviewWindow) -> Result<(), String> {
    use std::sync::{Arc, Mutex};
    use webview2_com::{
        ClearBrowsingDataCompletedHandler,
        Microsoft::Web::WebView2::Win32::{ICoreWebView2Profile2, ICoreWebView2_13},
    };
    use windows::core::Interface;

    let (sender, receiver) = tokio::sync::oneshot::channel();
    window
        .with_webview(move |webview| {
            let sender = Arc::new(Mutex::new(Some(sender)));
            let completion = sender.clone();
            let result = unsafe {
                (|| -> windows::core::Result<()> {
                    let profile = webview
                        .controller()
                        .CoreWebView2()?
                        .cast::<ICoreWebView2_13>()?
                        .Profile()?
                        .cast::<ICoreWebView2Profile2>()?;
                    profile.ClearBrowsingDataAll(&ClearBrowsingDataCompletedHandler::create(
                        Box::new(move |result| {
                            if let Some(sender) = completion.lock().unwrap().take() {
                                let _ = sender.send(result.map_err(|error| error.to_string()));
                            }
                            Ok(())
                        }),
                    ))
                })()
            };
            if let Err(error) = result {
                if let Some(sender) = sender.lock().unwrap().take() {
                    let _ = sender.send(Err(error.to_string()));
                }
            }
        })
        .map_err(|error| error.to_string())?;
    receiver
        .await
        .map_err(|_| "浏览器数据清理任务已中断".to_string())?
}

#[cfg(not(windows))]
pub async fn clear(_window: &tauri::WebviewWindow) -> Result<(), String> {
    Err("浏览器验证的数据清理目前仅支持 Windows".to_string())
}
