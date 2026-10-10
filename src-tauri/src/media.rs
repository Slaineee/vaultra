use std::path::Path;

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
