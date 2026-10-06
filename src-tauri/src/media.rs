use serde::Serialize;
use serde_json::Value;
use std::path::Path;
use std::process::Command;

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct MediaInfo {
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub duration_secs: Option<f64>,
    pub file_size: Option<u64>,
    pub format_name: Option<String>,
    pub video_codec: Option<String>,
    pub audio_codec: Option<String>,
    pub bit_rate: Option<u64>,
}

/// Run ffprobe against a media file.
///
/// `VAULTRA_FFPROBE` can override the executable path; otherwise the function
/// uses `ffprobe` from the system PATH.
pub fn probe_file(path: &str) -> Result<MediaInfo, String> {
    let ffprobe = std::env::var("VAULTRA_FFPROBE").unwrap_or_else(|_| "ffprobe".to_string());
    let output = Command::new(ffprobe)
        .args([
            "-v",
            "error",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
            path,
        ])
        .output()
        .map_err(|error| format!("无法启动 ffprobe：{error}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("ffprobe 探测失败：{}", stderr.trim()));
    }

    parse_probe_output(&String::from_utf8_lossy(&output.stdout))
        .ok_or_else(|| "ffprobe 输出无法解析".to_string())
}

/// Pixel budget for a cover image.
///
/// Covers arrive from the network or from a user file. Only the image header is
/// read here: the budget rejects absurd or malformed dimensions before the
/// cover reaches the WebView; it is not a decode or rendering memory guard.
const MAX_COVER_PIXELS: u64 = 40_000_000;

/// True when an image is bigger than the cover budget.
fn pixel_budget_exceeded(width: u32, height: u32) -> bool {
    u64::from(width) * u64::from(height) > MAX_COVER_PIXELS
}

/// Reject a cover with absurd image dimensions.
pub fn check_cover_size(path: &Path) -> Result<(), String> {
    let (width, height) =
        image::image_dimensions(path).map_err(|error| format!("无法读取图片尺寸：{error}"))?;
    if pixel_budget_exceeded(width, height) {
        return Err(format!("封面图片过大（{width}×{height}），请压缩后再使用"));
    }
    Ok(())
}

pub fn parse_probe_output(json: &str) -> Option<MediaInfo> {
    let root: Value = serde_json::from_str(json).ok()?;
    let format = root.get("format")?;
    let streams = root.get("streams")?.as_array()?;

    let video_stream = streams
        .iter()
        .find(|stream| stream.get("codec_type").and_then(Value::as_str) == Some("video"));
    let audio_stream = streams
        .iter()
        .find(|stream| stream.get("codec_type").and_then(Value::as_str) == Some("audio"));

    Some(MediaInfo {
        width: video_stream
            .and_then(|stream| stream.get("width"))
            .and_then(Value::as_u64)
            .map(|value| value as u32),
        height: video_stream
            .and_then(|stream| stream.get("height"))
            .and_then(Value::as_u64)
            .map(|value| value as u32),
        duration_secs: format
            .get("duration")
            .and_then(|value| value.as_f64().or_else(|| value.as_str()?.parse().ok())),
        file_size: as_u64(format, "size"),
        format_name: format
            .get("format_name")
            .and_then(Value::as_str)
            .map(str::to_string),
        video_codec: video_stream
            .and_then(|stream| stream.get("codec_name"))
            .and_then(Value::as_str)
            .map(str::to_string),
        audio_codec: audio_stream
            .and_then(|stream| stream.get("codec_name"))
            .and_then(Value::as_str)
            .map(str::to_string),
        bit_rate: as_u64(format, "bit_rate"),
    })
}

fn as_u64(value: &Value, key: &str) -> Option<u64> {
    value.get(key).and_then(|value| {
        value
            .as_u64()
            .or_else(|| value.as_str().and_then(|text| text.parse().ok()))
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_ffprobe_json() {
        let json = r#"
        {
          "format": {
            "format_name": "matroska,webm",
            "duration": "123.450000",
            "size": "1234567",
            "bit_rate": "800000"
          },
          "streams": [
            {
              "codec_type": "video",
              "codec_name": "h264",
              "width": 1920,
              "height": 1080
            },
            {
              "codec_type": "audio",
              "codec_name": "aac"
            }
          ]
        }
        "#;

        let info = parse_probe_output(json).unwrap();
        assert_eq!(info.width, Some(1920));
        assert_eq!(info.height, Some(1080));
        assert_eq!(info.duration_secs, Some(123.45));
        assert_eq!(info.file_size, Some(1_234_567));
        assert_eq!(info.video_codec.as_deref(), Some("h264"));
        assert_eq!(info.audio_codec.as_deref(), Some("aac"));
    }

    #[test]
    fn rejects_absurd_cover_dimensions() {
        assert!(!pixel_budget_exceeded(1920, 1080));
        assert!(!pixel_budget_exceeded(6_000, 6_000));
        assert!(pixel_budget_exceeded(10_000, 10_000));
    }
}
