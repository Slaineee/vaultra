use regex::Regex;
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;
use walkdir::WalkDir;

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct VideoCode {
    pub code: String,
    pub confidence: f32,
    pub part: Option<u8>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ScannedFile {
    pub path: String,
    pub file_name: String,
    pub size: u64,
    pub modified: Option<u64>,
    pub code: Option<VideoCode>,
}

const VIDEO_EXTENSIONS: &[&str] = &[
    "mp4", "mkv", "avi", "wmv", "ts", "mov", "flv", "webm", "m2ts",
];

/// Extract a video code (番号) from a file name or path.
///
/// The parser intentionally returns `None` for files that do not contain a
/// recognisable code, so the UI can put them into the "unmatched" workflow.
pub fn parse_video_code(input: &str) -> Option<VideoCode> {
    let stem = Path::new(input).file_stem()?.to_string_lossy();

    if let Some((code, confidence)) = parse_known_prefix(&stem) {
        return Some(VideoCode {
            part: detect_part(&stem, &code),
            code,
            confidence,
        });
    }

    parse_generic_code(&stem)
}

fn parse_known_prefix(stem: &str) -> Option<(String, f32)> {
    // Each entry is (regex, canonical prefix). The first matching pattern wins.
    let patterns: &[(&str, &str)] = &[
        (r"(?i)\bFC2[\s-]*PPV[\s-]*(\d+)", "FC2-PPV"),
        (r"(?i)\bHEYZO[\s-]*(\d+)", "HEYZO"),
        (r"(?i)\b1PONDO[\s-]*(\d+)", "1PONDO"),
        (r"(?i)\bCARIB(?:BEAN)?[\s-]*(\d+)", "CARIB"),
        (r"(?i)\bXXX[\s-]*AV[\s-]*(\d+)", "XXX-AV"),
        (r"(?i)\bMGS[\s-]*(\d+)", "MGS"),
    ];

    for (pattern, prefix) in patterns {
        let re = Regex::new(pattern).expect("static scanner regex should compile");
        if let Some(captures) = re.captures(stem) {
            let digits = &captures[1];
            return Some((format!("{prefix}-{digits}"), 1.0));
        }
    }

    None
}

fn parse_generic_code(stem: &str) -> Option<VideoCode> {
    let re =
        Regex::new(r"(?i)\b([A-Z]{2,6})[\s-]*(\d{2,6})(?:[^A-Za-z0-9_]|$|(?:CD|DISC|PART)\d{1,2})")
            .expect("static scanner regex should compile");

    let captures = re.captures(stem)?;
    let prefix = captures[1].to_ascii_uppercase();
    let digits = captures[2].to_string();

    if is_ignored_prefix(&prefix) {
        return None;
    }

    let raw_code = format!("{prefix}-{digits}");
    let confidence = if stem.contains('-') { 0.85 } else { 0.75 };

    Some(VideoCode {
        code: raw_code.clone(),
        confidence,
        part: detect_part(stem, &raw_code),
    })
}

fn detect_part(stem: &str, code: &str) -> Option<u8> {
    let code_start = stem.find(code)?;
    let remainder = &stem[code_start + code.len()..];
    let re = Regex::new(r"(?i)\b(?:CD|DISC|PART)[-_.\s]*(\d{1,2})")
        .expect("static scanner regex should compile");

    re.captures(remainder)
        .and_then(|captures| captures[1].parse::<u8>().ok())
}

fn is_ignored_prefix(prefix: &str) -> bool {
    matches!(
        prefix,
        "AVC" | "HEVC" | "X264" | "X265" | "H264" | "H265" | "FHD" | "UHD" | "BLURAY" | "BLU-RAY"
    )
}

/// Walk a library directory and collect video files with recognised codes.
///
/// This is the first half of the M1 local workflow. The second half (ffprobe,
/// cover extraction, and persisted `movies`/`files` rows) is layered on top.
pub fn scan_directory(root: &str) -> Result<Vec<ScannedFile>, String> {
    let root_path = PathBuf::from(root);
    if !root_path.is_dir() {
        return Err(format!("目录不存在或不可访问：{root}"));
    }

    let mut files = Vec::new();
    for entry in WalkDir::new(&root_path)
        .follow_links(false)
        .into_iter()
        .filter_map(Result::ok)
    {
        let path = entry.path();
        if !path.is_file() || !is_video_file(path) {
            continue;
        }

        let metadata = fs::metadata(path).map_err(|error| error.to_string())?;
        let file_name = path
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned();
        let code = parse_video_code(&file_name);

        files.push(ScannedFile {
            path: path.to_string_lossy().into_owned(),
            file_name,
            size: metadata.len(),
            modified: metadata
                .modified()
                .ok()
                .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
                .map(|duration| duration.as_secs()),
            code,
        });
    }

    files.sort_by(|left, right| {
        left.file_name
            .to_ascii_lowercase()
            .cmp(&right.file_name.to_ascii_lowercase())
    });
    Ok(files)
}

pub fn scan_file(path: &str) -> Result<ScannedFile, String> {
    let file_path = PathBuf::from(path);
    if !file_path.is_file() {
        return Err(format!("视频文件不存在：{path}"));
    }

    let metadata = fs::metadata(&file_path).map_err(|error| error.to_string())?;
    let file_name = file_path
        .file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned();
    let code = parse_video_code(&file_name);

    Ok(ScannedFile {
        path: file_path.to_string_lossy().into_owned(),
        file_name,
        size: metadata.len(),
        modified: metadata
            .modified()
            .ok()
            .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
            .map(|duration| duration.as_secs()),
        code,
    })
}

fn is_video_file(path: &Path) -> bool {
    path.extension()
        .and_then(|extension| extension.to_str())
        .map(|extension| {
            VIDEO_EXTENSIONS
                .iter()
                .any(|candidate| candidate.eq_ignore_ascii_case(extension))
        })
        .unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn code(input: &str) -> Option<String> {
        parse_video_code(input).map(|parsed| parsed.code)
    }

    #[test]
    fn parses_standard_hyphenated_code() {
        assert_eq!(code("ABC-123.mp4"), Some("ABC-123".to_string()));
    }

    #[test]
    fn parses_standard_compact_code() {
        assert_eq!(code("ABC123.mp4"), Some("ABC-123".to_string()));
    }

    #[test]
    fn parses_lowercase_padded_code() {
        assert_eq!(code("abc-00123.mp4"), Some("ABC-00123".to_string()));
    }

    #[test]
    fn parses_bracketed_title() {
        assert_eq!(code("[ABC-123] Title.mp4"), Some("ABC-123".to_string()));
    }

    #[test]
    fn parses_title_then_code() {
        assert_eq!(code("Title ABC-123.mp4"), Some("ABC-123".to_string()));
    }

    #[test]
    fn parses_part_one() {
        let parsed = parse_video_code("ABC-123-CD1.mp4").unwrap();
        assert_eq!(parsed.code, "ABC-123");
        assert_eq!(parsed.part, Some(1));
    }

    #[test]
    fn parses_part_two_without_separator() {
        let parsed = parse_video_code("ABC-123CD2.mp4").unwrap();
        assert_eq!(parsed.code, "ABC-123");
        assert_eq!(parsed.part, Some(2));
    }

    #[test]
    fn parses_fc2_ppv() {
        assert_eq!(
            code("FC2-PPV-1234567.mp4"),
            Some("FC2-PPV-1234567".to_string())
        );
    }

    #[test]
    fn parses_heyzo() {
        assert_eq!(code("HEYZO-1234.mp4"), Some("HEYZO-1234".to_string()));
    }

    #[test]
    fn parses_1pondo() {
        assert_eq!(
            code("1PONDO-123456_789.mp4"),
            Some("1PONDO-123456".to_string())
        );
    }

    #[test]
    fn returns_none_without_code() {
        assert_eq!(code("no_code.mp4"), None);
        assert_eq!(code("480p.mp4"), None);
    }

    #[test]
    fn scans_video_files_and_keeps_unmatched_ones() {
        let root = std::env::temp_dir().join(format!("vaultra_scan_test_{}", std::process::id()));
        fs::create_dir_all(&root).unwrap();
        fs::write(root.join("ABC-123.mp4"), b"video").unwrap();
        fs::write(root.join("cover.jpg"), b"image").unwrap();
        fs::write(root.join("no_code.mp4"), b"video").unwrap();

        let result = scan_directory(root.to_str().unwrap()).unwrap();
        assert_eq!(result.len(), 2);
        assert_eq!(result[0].code.as_ref().unwrap().code, "ABC-123");
        assert_eq!(result[1].code, None);

        fs::remove_dir_all(root).unwrap();
    }
}
