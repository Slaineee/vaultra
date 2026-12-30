mod rules;
use regex::Regex;
pub use rules::{Matcher, ScanRules};
use serde::Serialize;
use std::ffi::OsStr;
use std::fmt;
use std::path::{Component, Path, PathBuf};
use std::sync::LazyLock;
use walkdir::{DirEntry, WalkDir};

const MAX_SKIP_REASONS: usize = 20;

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
    pub code: Option<VideoCode>,
}

#[derive(Debug)]
pub struct ScanReport {
    pub files: Vec<ScannedFile>,
    pub complete: bool,
    pub skipped_entries: usize,
    pub excluded: usize,
    pub skipped_reasons: Vec<String>,
}

impl ScanReport {
    fn new() -> Self {
        Self {
            files: Vec::new(),
            complete: true,
            skipped_entries: 0,
            excluded: 0,
            skipped_reasons: Vec::new(),
        }
    }

    fn record_skip(&mut self, path: &Path, error: impl fmt::Display) {
        self.complete = false;
        self.skipped_entries += 1;
        if self.skipped_reasons.len() < MAX_SKIP_REASONS {
            self.skipped_reasons
                .push(format!("{}: {error}", path.display()));
        }
    }
}

const VIDEO_EXTENSIONS: &[&str] = &[
    "mp4", "mkv", "avi", "wmv", "ts", "mov", "flv", "webm", "m2ts",
];

/// Folders that only exist on a volume root, where Windows protects them from
/// ordinary users. A drive-wide scan must not descend into them.
const SYSTEM_VOLUME_DIRECTORIES: &[&str] = &["System Volume Information", "$RECYCLE.BIN"];

/// True when the path is a volume root such as `E:\` or a UNC share root.
///
/// A root has a prefix plus the root separator and nothing else; `E:\Movies`
/// carries a normal component, so it is not a root.
fn is_volume_root(path: &Path) -> bool {
    let mut components = path.components();
    match components.next() {
        Some(Component::Prefix(_)) => {
            matches!(components.next(), Some(Component::RootDir)) && components.next().is_none()
        }
        Some(Component::RootDir) => components.next().is_none(),
        _ => false,
    }
}

/// True when the name matches one of the protected volume-root folders.
/// Matching is case-insensitive because the file system is.
fn is_system_volume_directory(name: &OsStr) -> bool {
    name.to_str().is_some_and(|name| {
        SYSTEM_VOLUME_DIRECTORIES
            .iter()
            .any(|candidate| candidate.eq_ignore_ascii_case(name))
    })
}

/// True when a walk hit a protected system folder directly under a volume root.
/// The check is limited to depth 1: a library folder deeper in the tree may
/// legitimately be named `$RECYCLE.BIN` and must still be scanned.
fn is_protected_volume_entry(entry: &DirEntry, root_is_volume: bool) -> bool {
    root_is_volume
        && entry.depth() == 1
        && entry.file_type().is_dir()
        && is_system_volume_directory(entry.file_name())
}

/// The special-prefix patterns, compiled once per process.
///
/// Regex::new is not cheap - a case-insensitive pattern costs roughly 0.1 ms -
/// and the scanner used to build every pattern again for every file name. On a
/// 3000-file rescan that was ~3.1 s of compilation alone, which the matching
/// itself (microseconds) never justified. Lazy compilation keeps the
/// static-pattern invariant while paying for it once.
static KNOWN_PREFIXES: LazyLock<[(Regex, &'static str); 6]> = LazyLock::new(|| {
    [
        (r"(?i)\bFC2[\s-]*PPV[\s-]*(\d+)", "FC2-PPV"),
        (r"(?i)\bHEYZO[\s-]*(\d+)", "HEYZO"),
        (r"(?i)\b1PONDO[\s-]*(\d+)", "1PONDO"),
        (r"(?i)\bCARIB(?:BEAN)?[\s-]*(\d+)", "CARIB"),
        (r"(?i)\bXXX[\s-]*AV[\s-]*(\d+)", "XXX-AV"),
        (r"(?i)\bMGS[\s-]*(\d+)", "MGS"),
    ]
    .map(|(pattern, prefix)| {
        (
            Regex::new(pattern).expect("static scanner regex should compile"),
            prefix,
        )
    })
});

static GENERIC_CODE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)\b([A-Z]{2,6})[\s-]*(\d{2,6})(?:[^A-Za-z0-9_]|$|(?:CD|DISC|PART)\d{1,2})")
        .expect("static scanner regex should compile")
});

static PART_MARKER: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)\b(?:CD|DISC|PART)[-_.\s]*(\d{1,2})")
        .expect("static scanner regex should compile")
});

/// True when the extension is one of the video containers the library accepts.
pub fn is_video_path(path: &Path) -> bool {
    path.extension()
        .and_then(|extension| extension.to_str())
        .map(|extension| {
            VIDEO_EXTENSIONS
                .iter()
                .any(|candidate| candidate.eq_ignore_ascii_case(extension))
        })
        .unwrap_or(false)
}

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
    // The first matching pattern wins.
    for (re, prefix) in KNOWN_PREFIXES.iter() {
        if let Some(captures) = re.captures(stem) {
            let digits = &captures[1];
            return Some((format!("{prefix}-{digits}"), 1.0));
        }
    }

    None
}

fn parse_generic_code(stem: &str) -> Option<VideoCode> {
    let captures = GENERIC_CODE.captures(stem)?;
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

/// ABC-123-CD1 -> Some(1).
///
/// The search runs on an ASCII-uppercased copy of the stem, because
/// parse_video_code returns a canonical upper-case code: looking for "ABC-123"
/// inside "abc-123-cd1" found nothing, so every part lost its marker and all of
/// them were stored as the primary file. to_ascii_uppercase preserves the byte
/// length, so the slice stays on a char boundary.
fn detect_part(stem: &str, code: &str) -> Option<u8> {
    let upper = stem.to_ascii_uppercase();
    let end = upper.find(code).map(|n| n + code.len()).or_else(|| {
        let compact = code.replace('-', "");
        upper.find(&compact).map(|n| n + compact.len())
    })?;
    let remainder = &upper[end..];

    PART_MARKER
        .captures(remainder)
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
/// The walk reads only paths and names: it opens no media and reads no file
/// metadata, so scanning never touches a video's bytes. Persisting the result
/// into `movies`/`files` rows is layered on top by the store.
#[cfg(test)]
pub fn scan_directory(root: &str) -> Result<ScanReport, String> {
    scan_with_rules(root, &ScanRules::default().compile()?)
}
pub fn scan_with_rules(root: &str, rules: &Matcher) -> Result<ScanReport, String> {
    let root_path = PathBuf::from(root);
    if !root_path.is_dir() {
        return Err(format!("目录不存在或不可访问：{root}"));
    }

    let mut report = ScanReport::new();
    // Scanning a whole drive would otherwise hit the two protected system
    // folders and report a permission error for each. Pruning them from the
    // walk keeps the result complete and never asks for access.
    let root_is_volume = is_volume_root(&root_path);
    let mut excluded_dirs = 0;
    let walker = WalkDir::new(&root_path)
        .follow_links(false)
        .into_iter()
        .filter_entry(|entry| {
            if is_protected_volume_entry(entry, root_is_volume) {
                return false;
            }
            if rules.skip_folder(entry) {
                excluded_dirs += 1;
                return false;
            }
            true
        });
    for entry in walker {
        let entry = match entry {
            Ok(entry) => entry,
            Err(error) => {
                // A root-level walk failure means no trustworthy result exists,
                // so the command fails instead of reporting an empty partial scan.
                if error.depth() == 0 {
                    return Err(format!("目录不存在或不可访问：{root}（{error}）"));
                }
                let path = error.path().unwrap_or(root_path.as_path());
                report.record_skip(path, &error);
                continue;
            }
        };

        if !entry.file_type().is_file() || !is_video_path(entry.path()) {
            continue;
        }

        if rules.skip_file(entry.path()) {
            report.excluded += 1;
            continue;
        }
        report.files.push(rules.entry(entry.path()));
    }

    report.excluded += excluded_dirs;
    report.files.sort_by(|left, right| {
        left.file_name
            .to_ascii_lowercase()
            .cmp(&right.file_name.to_ascii_lowercase())
    });
    Ok(report)
}

#[cfg(test)]
pub fn scan_file(path: &str) -> Result<ScannedFile, String> {
    scan_selected(path, &ScanRules::default().compile()?)
}

pub fn scan_selected(path: &str, matcher: &Matcher) -> Result<ScannedFile, String> {
    let file = std::fs::canonicalize(path)
        .map(crate::strip_verbatim_prefix)
        .map_err(|e| format!("视频文件不可用。{e}"))?;
    if !file.is_file() || !is_video_path(&file) {
        return Err(format!("请选择支持的视频文件。{path}"));
    }
    Ok(matcher.entry(&file))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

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
    fn parses_parts_from_lowercase_names() {
        // Regression: the code is canonical upper-case, so searching for it in
        // the original lower-case stem found nothing and both parts of
        // "abc-123-cd1.mp4" / "abc-123-cd2.mp4" lost their marker.
        let parsed = parse_video_code("abc-123-cd1.mp4").unwrap();
        assert_eq!(parsed.code, "ABC-123");
        assert_eq!(parsed.part, Some(1));

        let parsed = parse_video_code("abc-123-cd2.mp4").unwrap();
        assert_eq!(parsed.code, "ABC-123");
        assert_eq!(parsed.part, Some(2));

        // The special prefixes go through the same path.
        let parsed = parse_video_code("heyzo-1234-part2.mp4").unwrap();
        assert_eq!(parsed.code, "HEYZO-1234");
        assert_eq!(parsed.part, Some(2));

        // And a name with no marker still reports none.
        assert_eq!(parse_video_code("ABC-123.mp4").unwrap().part, None);
    }

    #[test]
    fn recognises_video_containers_case_insensitively() {
        assert!(is_video_path(Path::new("ABC-123.MKV")));
        assert!(is_video_path(Path::new("ABC-123.mp4")));
        assert!(!is_video_path(Path::new("ABC-123.jpg")));
        assert!(!is_video_path(Path::new("ABC-123")));
    }

    #[test]
    fn scans_video_files_and_keeps_unmatched_ones() {
        let root = std::env::temp_dir().join(format!("vaultra_scan_test_{}", std::process::id()));
        fs::create_dir_all(&root).unwrap();
        fs::write(root.join("ABC-123.mp4"), b"video").unwrap();
        fs::write(root.join("cover.jpg"), b"image").unwrap();
        fs::write(root.join("no_code.mp4"), b"video").unwrap();

        let result = scan_directory(root.to_str().unwrap()).unwrap();
        assert!(result.complete);
        assert_eq!(result.skipped_entries, 0);
        assert_eq!(result.files.len(), 2);
        assert_eq!(result.files[0].code.as_ref().unwrap().code, "ABC-123");
        assert_eq!(result.files[1].code, None);

        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn reports_empty_directories_as_complete() {
        let root = std::env::temp_dir().join(format!("vaultra_scan_empty_{}", std::process::id()));
        fs::create_dir_all(&root).unwrap();

        let result = scan_directory(root.to_str().unwrap()).unwrap();
        assert!(result.complete);
        assert!(result.files.is_empty());
        assert_eq!(result.skipped_entries, 0);

        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn rejects_a_missing_or_unreadable_root() {
        let root =
            std::env::temp_dir().join(format!("vaultra_scan_missing_{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        assert!(scan_directory(root.to_str().unwrap()).is_err());
    }

    #[test]
    fn recognises_volume_roots() {
        assert!(is_volume_root(Path::new(r"E:\")));
        assert!(!is_volume_root(Path::new(r"E:\Movies")));
        assert!(!is_volume_root(Path::new(r"E:\Movies\Nested")));
    }

    #[test]
    fn matches_system_volume_directories_case_insensitively() {
        assert!(is_system_volume_directory(OsStr::new(
            "System Volume Information"
        )));
        assert!(is_system_volume_directory(OsStr::new(
            "system volume information"
        )));
        assert!(is_system_volume_directory(OsStr::new("$RECYCLE.BIN")));
        assert!(is_system_volume_directory(OsStr::new("$recycle.bin")));
        assert!(!is_system_volume_directory(OsStr::new("Movies")));
    }

    #[test]
    fn keeps_system_directory_names_inside_a_library() {
        let root = std::env::temp_dir().join(format!("vaultra_scan_system_{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let recycle = root.join("$RECYCLE.BIN");
        fs::create_dir_all(&recycle).unwrap();
        fs::write(recycle.join("ABC-123.mp4"), b"video").unwrap();
        let system = root.join("System Volume Information");
        fs::create_dir_all(&system).unwrap();
        fs::write(system.join("ABC-124.mp4"), b"video").unwrap();

        // The same names are protected only directly under a volume root; a
        // library folder deeper in the tree must still be scanned.
        let result = scan_directory(root.to_str().unwrap()).unwrap();
        assert!(result.complete);
        assert_eq!(result.files.len(), 2);

        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn records_traversal_errors_as_an_incomplete_scan() {
        let missing = Path::new(r"E:\Movies\locked.mp4");
        let mut report = ScanReport::new();
        report.record_skip(missing, "拒绝访问");

        assert!(!report.complete);
        assert_eq!(report.skipped_entries, 1);
        assert_eq!(report.skipped_reasons.len(), 1);
        assert!(report.skipped_reasons[0].contains("拒绝访问"));
    }
}
