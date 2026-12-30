use std::{fs, io::Cursor, path::Path};

pub const MAX_COVER_BYTES: u64 = 64 * 1024 * 1024;

/// Pixel budget for a cover image.
///
/// Check dimensions before decoding any downloaded, uploaded or backed-up image.
const MAX_COVER_PIXELS: u64 = 40_000_000;

/// True when an image is bigger than the cover budget.
fn pixel_budget_exceeded(width: u32, height: u32) -> bool {
    u64::from(width) * u64::from(height) > MAX_COVER_PIXELS
}

/// Validate the real file signature, including a full decode so a truncated
/// file with a valid header can never replace a good image or enter a snapshot.
pub fn validate_cover(bytes: &[u8]) -> Result<&'static str, String> {
    if bytes.len() as u64 > MAX_COVER_BYTES {
        return Err("封面文件不能超过 64 MB".into());
    }
    let (format, extension) = match image::guess_format(bytes) {
        Ok(f @ image::ImageFormat::Jpeg) => (f, "jpg"),
        Ok(f @ image::ImageFormat::Png) => (f, "png"),
        Ok(f @ image::ImageFormat::WebP) => (f, "webp"),
        Ok(f @ image::ImageFormat::Bmp) => (f, "bmp"),
        _ => return Err("封面内容不是支持的图片格式".into()),
    };
    let (width, height) = image::ImageReader::with_format(Cursor::new(bytes), format)
        .into_dimensions()
        .map_err(|e| format!("无法读取图片尺寸。{e}"))?;
    if pixel_budget_exceeded(width, height) {
        return Err(format!("封面图片过大（{width}×{height}），请压缩后再使用"));
    }
    image::load_from_memory_with_format(bytes, format).map_err(|e| format!("封面无法解码。{e}"))?;
    Ok(extension)
}

pub fn read_cover(path: &Path) -> Result<Vec<u8>, String> {
    use std::io::Read;
    let file = fs::File::open(path).map_err(|e| format!("无法打开封面。{e}"))?;
    if file.metadata().map_err(|e| e.to_string())?.len() > MAX_COVER_BYTES {
        return Err("封面文件不能超过 64 MB".into());
    }
    let mut bytes = Vec::new();
    file.take(MAX_COVER_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| format!("无法读取封面。{e}"))?;
    if bytes.len() as u64 > MAX_COVER_BYTES {
        return Err("封面文件不能超过 64 MB".into());
    }
    Ok(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_absurd_cover_dimensions() {
        assert!(!pixel_budget_exceeded(1920, 1080));
        assert!(!pixel_budget_exceeded(6_000, 6_000));
        assert!(pixel_budget_exceeded(10_000, 10_000));
    }
}
