use super::*;

const SOURCES: &[&str] = &["javbus", "javlibrary", "javdb", "jav321"];
const ENUM_SETTING_VALUES: [(&str, &[&str]); 9] = [
    ("cover_mode", &["portrait", "landscape"]),
    ("view_mode", &["grid", "list"]),
    ("sort_key", &["added", "code", "title"]),
    ("motion_mode", &["system", "full", "reduced"]),
    ("material_mode", &["liquid", "solid"]),
    ("ambient_color", &["0", "1"]),
    ("remember_sidebar", &["0", "1"]),
    ("sidebar_collapsed", &["0", "1"]),
    ("scrape_source", SOURCES),
];

const NUMBER_SETTING_RANGES: [(&str, i64, i64); 6] = [
    ("cover_columns_portrait", 2, 10),
    ("cover_columns_landscape", 2, 10),
    ("scrape_cache_days", 0, 365),
    ("scrape_delay_ms", 0, 10_000),
    ("scrape_timeout_secs", 5, 120),
    ("scrape_cookie_javlibrary_at", 0, 9_999_999_999),
];

const TEXT_SETTINGS: [&str; 6] = [
    "scrape_proxy",
    "scrape_base_javdb",
    "scrape_base_jav321",
    "scrape_base_javbus",
    "scrape_base_javlibrary",
    "scrape_cookie_javlibrary",
];

const MIN_WINDOW_WIDTH: u32 = 960;
const MIN_WINDOW_HEIGHT: u32 = 540;

/// Stored window size, if the user ever resized the window.
///
/// Only the size is persisted - the position intentionally stays out of the
/// database so Windows keeps deciding where the window opens.
pub fn get_window_size(conn: &Connection) -> Option<(u32, u32)> {
    let lookup = |key: &str| -> Option<i64> {
        conn.query_row("SELECT value FROM settings WHERE key = ?1", [key], |row| {
            row.get::<_, String>(0)
        })
        .optional()
        .ok()
        .flatten()
        .and_then(|value| value.parse().ok())
    };
    let width = lookup("window_width")?;
    let height = lookup("window_height")?;
    if width < MIN_WINDOW_WIDTH as i64 || height < MIN_WINDOW_HEIGHT as i64 {
        return None;
    }
    Some((width as u32, height as u32))
}

/// Remember the logical window size so the next start opens the same shape.
pub fn set_window_size(
    conn: &Connection,
    width: u32,
    height: u32,
) -> std::result::Result<(), String> {
    if width < MIN_WINDOW_WIDTH || height < MIN_WINDOW_HEIGHT {
        // Ignore impossible sizes instead of failing while the app closes.
        return Ok(());
    }
    for (key, value) in [("window_width", width), ("window_height", height)] {
        conn.execute(
            "INSERT INTO settings (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, value.to_string()],
        )
        .map_err(|error| error.to_string())?;
    }
    Ok(())
}

pub fn get_ui_settings(conn: &Connection) -> std::result::Result<UiSettings, String> {
    let mut statement = conn
        .prepare("SELECT key, value FROM settings")
        .map_err(|error| error.to_string())?;
    let stored = statement
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })
        .map_err(|error| error.to_string())?
        .collect::<Result<Vec<_>>>()
        .map_err(|error| error.to_string())?;

    let lookup = |key: &str| {
        stored
            .iter()
            .find(|(name, _)| name == key)
            .map(|(_, value)| value.clone())
    };

    let number = |key: &str, fallback: i64| {
        lookup(key)
            .and_then(|value| value.parse::<i64>().ok())
            .unwrap_or(fallback)
    };
    let cover_columns = |key: &str, legacy_key: &str, legacy: [i64; 4], fallback: i64| {
        lookup(key)
            .and_then(|value| value.parse::<i64>().ok())
            .filter(|value| (2..=10).contains(value))
            .or_else(|| {
                lookup(legacy_key)
                    .and_then(|value| value.parse::<i64>().ok())
                    .map(|value| legacy[value.clamp(0, 3) as usize])
            })
            .unwrap_or(fallback)
    };
    let text = |key: &str, fallback: &str| {
        lookup(key)
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty() || fallback.is_empty())
            .unwrap_or_else(|| fallback.to_string())
    };

    Ok(UiSettings {
        cover_mode: lookup("cover_mode").unwrap_or_else(|| "portrait".to_string()),
        cover_columns_portrait: cover_columns(
            "cover_columns_portrait",
            "cover_size_portrait",
            [8, 6, 5, 4],
            6,
        ),
        cover_columns_landscape: cover_columns(
            "cover_columns_landscape",
            "cover_size_landscape",
            [4, 3, 2, 2],
            3,
        ),
        view_mode: lookup("view_mode").unwrap_or_else(|| "grid".to_string()),
        sort_key: lookup("sort_key").unwrap_or_else(|| "added".to_string()),
        motion_mode: lookup("motion_mode")
            .filter(|value| matches!(value.as_str(), "system" | "full" | "reduced"))
            .unwrap_or_else(|| "system".to_string()),
        // Preserve the legacy choice to avoid refraction without rewriting the stored key.
        material_mode: match lookup("material_mode").as_deref() {
            Some("solid" | "frosted") => "solid",
            _ => "liquid",
        }
        .to_string(),
        ambient_color: lookup("ambient_color").as_deref() != Some("0"),
        remember_sidebar: lookup("remember_sidebar").as_deref() != Some("0"),
        sidebar_collapsed: lookup("sidebar_collapsed").as_deref() == Some("1"),
        scrape_source: lookup("scrape_source")
            .filter(|s| SOURCES.contains(&s.as_str()))
            .unwrap_or_else(|| "javbus".to_string()),
        scrape_base_javdb: text("scrape_base_javdb", "https://javdb.com"),
        scrape_base_jav321: text("scrape_base_jav321", "https://www.jav321.com"),
        scrape_base_javbus: text("scrape_base_javbus", "https://www.javbus.com"),
        scrape_base_javlibrary: text("scrape_base_javlibrary", "https://www.javlibrary.com"),
        scrape_cookie_javlibrary: lookup("scrape_cookie_javlibrary").unwrap_or_default(),
        scrape_cookie_javlibrary_at: number("scrape_cookie_javlibrary_at", 0),
        scrape_proxy: lookup("scrape_proxy").unwrap_or_default(),
        scrape_cache_days: number("scrape_cache_days", 7).clamp(0, 365),
        scrape_delay_ms: number("scrape_delay_ms", 1200).clamp(0, 10_000),
        scrape_timeout_secs: number("scrape_timeout_secs", 20).clamp(5, 120),
    })
}

/// Store the Cloudflare clearance cookie the verification window captured.
pub fn save_scrape_cookie(conn: &Connection, cookie: &str) -> std::result::Result<(), String> {
    let trimmed = cookie.trim();
    if trimmed.is_empty() {
        return Err("验证窗口没有捕获到任何凭证".to_string());
    }
    set_ui_setting(conn, "scrape_cookie_javlibrary", trimmed)?;
    set_ui_setting(
        conn,
        "scrape_cookie_javlibrary_at",
        &crate::store::unix_seconds().to_string(),
    )
}

/// Drop the stored cookie once Cloudflare rejects it (or the user re-verifies).
pub fn clear_scrape_cookie(conn: &Connection) -> std::result::Result<(), String> {
    set_ui_setting(conn, "scrape_cookie_javlibrary", "")?;
    set_ui_setting(conn, "scrape_cookie_javlibrary_at", "0")
}

/// Drop every cached provider payload.
///
/// The cache is only a fetch cache: metadata that was already applied lives in
/// `movies`/`tags`/`cast` and is deliberately left alone.
pub fn clear_scrape_cache(conn: &Connection) -> std::result::Result<usize, String> {
    conn.execute("DELETE FROM scrape_cache", [])
        .map_err(|error| error.to_string())
}

/// Wall-clock seconds since the Unix epoch, used for cookie timestamps.
pub fn unix_seconds() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_secs() as i64)
        .unwrap_or_default()
}

pub fn set_ui_setting(
    conn: &Connection,
    key: &str,
    value: &str,
) -> std::result::Result<(), String> {
    if let Some((_, allowed)) = ENUM_SETTING_VALUES.iter().find(|(name, _)| *name == key) {
        if !allowed.contains(&value) {
            return Err(format!("设置项 {key} 不接受取值：{value}"));
        }
    } else if let Some((_, min, max)) = NUMBER_SETTING_RANGES
        .iter()
        .find(|(name, _, _)| *name == key)
    {
        let parsed: i64 = value
            .trim()
            .parse()
            .map_err(|_| format!("设置项 {key} 需要整数"))?;
        if parsed < *min || parsed > *max {
            return Err(format!("设置项 {key} 需在 {min}-{max} 之间"));
        }
    } else if TEXT_SETTINGS.contains(&key) {
        let trimmed = value.trim();
        // A clearance cookie is a long opaque blob, not a URL.
        let limit = if key == "scrape_cookie_javlibrary" {
            2000
        } else {
            300
        };
        if trimmed.chars().count() > limit {
            return Err(format!("设置项 {key} 过长"));
        }
        if key.starts_with("scrape_base_") && !trimmed.is_empty() {
            let valid = reqwest::Url::parse(trimmed).is_ok_and(|url| {
                matches!(url.scheme(), "http" | "https")
                    && url.host().is_some()
                    && url.username().is_empty()
                    && url.password().is_none()
                    && url.query().is_none()
                    && url.fragment().is_none()
            });
            if !valid {
                return Err(
                    "请填写完整的 http 或 https 来源地址，去掉登录信息、查询参数和片段".into(),
                );
            }
        }
    } else {
        return Err(format!("不支持的设置项：{key}"));
    }
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )
    .map_err(|error| error.to_string())?;
    Ok(())
}

/// Save a settings form atomically. A credential only applies to its original
/// JavLibrary origin and network route.
pub fn set_ui_settings(
    conn: &Connection,
    values: &HashMap<String, String>,
) -> std::result::Result<bool, String> {
    if values.keys().any(|key| key.starts_with("scrape_cookie_")) {
        return Err("验证信息只能由验证窗口更新".into());
    }
    let previous = get_ui_settings(conn)?;
    let changed = [
        (
            "scrape_base_javlibrary",
            previous.scrape_base_javlibrary.as_str(),
        ),
        ("scrape_proxy", previous.scrape_proxy.as_str()),
    ]
    .iter()
    .any(|(key, old)| {
        values
            .get(*key)
            .is_some_and(|value| value.trim() != old.trim())
    });
    let tx = conn
        .unchecked_transaction()
        .map_err(|error| error.to_string())?;
    for (key, value) in values {
        set_ui_setting(&tx, key, value)?;
    }
    if changed {
        clear_scrape_cookie(&tx)?;
    }
    tx.commit().map_err(|error| error.to_string())?;
    Ok(changed)
}
