use super::*;

#[derive(Clone, Default, Debug, serde::Deserialize, Serialize, PartialEq)]
#[serde(default, rename_all = "camelCase")]
pub struct ScanRules {
    pub exclude_folders: Vec<String>,
    pub exclude_keywords: Vec<String>,
    pub extensions: Vec<String>,
    pub pattern: String,
    pub use_parent: bool,
}

pub struct Matcher {
    folders: Vec<String>,
    keywords: Vec<String>,
    extensions: Vec<String>,
    regex: Option<Regex>,
    parent: bool,
}

impl ScanRules {
    pub fn compile(&self) -> Result<Matcher, String> {
        let normalize = |items: &[String]| {
            items
                .iter()
                .map(|s| s.trim().to_lowercase())
                .filter(|s| !s.is_empty())
                .collect::<Vec<_>>()
        };
        let folders = normalize(&self.exclude_folders);
        let keywords = normalize(&self.exclude_keywords);
        let extensions = normalize(&self.extensions);
        if folders.len() + keywords.len() > 200
            || folders
                .iter()
                .chain(keywords.iter())
                .any(|s| s.chars().count() > 160)
        {
            return Err("扫描规则过长，请缩短排除列表".into());
        }
        if let Some(ext) = extensions
            .iter()
            .find(|e| !VIDEO_EXTENSIONS.contains(&e.as_str()))
        {
            return Err(format!(
                "不支持扩展名 {ext}，可用 {}",
                VIDEO_EXTENSIONS.join("、")
            ));
        }
        let pattern = self.pattern.trim();
        if pattern.len() > 1024 {
            return Err("自定义表达式不能超过 1024 字节".into());
        }
        let regex = if pattern.is_empty() {
            None
        } else {
            let re = regex::RegexBuilder::new(pattern)
                .size_limit(1_000_000)
                .case_insensitive(true)
                .build()
                .map_err(|e| format!("表达式无效。{e}"))?;
            if re.captures_len() < 2 {
                return Err("请用一对括号捕获完整番号".into());
            }
            Some(re)
        };
        Ok(Matcher {
            folders,
            keywords,
            extensions,
            regex,
            parent: self.use_parent,
        })
    }
}

impl Matcher {
    pub fn skip_folder(&self, entry: &DirEntry) -> bool {
        entry.depth() > 0
            && entry.file_type().is_dir()
            && self
                .folders
                .contains(&entry.file_name().to_string_lossy().to_lowercase())
    }

    pub fn skip_file(&self, path: &Path) -> bool {
        let name = path
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .to_lowercase();
        self.keywords.iter().any(|k| name.contains(k))
            || (!self.extensions.is_empty()
                && !self.extensions.contains(
                    &path
                        .extension()
                        .unwrap_or_default()
                        .to_string_lossy()
                        .to_lowercase(),
                ))
    }

    fn parse(&self, name: &str) -> Option<VideoCode> {
        let custom = self
            .regex
            .as_ref()
            .and_then(|re| re.captures(name))
            .and_then(|c| c.get(1))
            .map(|m| m.as_str().trim().to_ascii_uppercase())
            .filter(|s| !s.is_empty() && s.chars().count() <= 128);
        custom
            .map(|code| VideoCode {
                part: detect_part(name, &code),
                code,
                confidence: 1.0,
            })
            .or_else(|| parse_video_code(name))
    }

    pub fn entry(&self, path: &Path) -> ScannedFile {
        let file_name = path
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned();
        let code = self.parse(&file_name).or_else(|| {
            if !self.parent {
                return None;
            }
            let parent = path.parent()?.file_name()?.to_str()?;
            let mut parsed = self.parse(&format!("{parent}.dir"))?;
            parsed.part = PART_MARKER
                .captures(&file_name)
                .and_then(|m| m[1].parse().ok());
            Some(parsed)
        });
        ScannedFile {
            path: path.to_string_lossy().into_owned(),
            file_name,
            code,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn custom_rule_parent_and_exclusions() {
        let matcher = ScanRules {
            exclude_folders: vec!["extras".into()],
            exclude_keywords: vec!["sample".into()],
            extensions: vec!["mp4".into()],
            use_parent: true,
            pattern: r"(?i)clip_(s\d+_\d+)".into(),
        }
        .compile()
        .unwrap();
        assert_eq!(
            matcher
                .entry(Path::new("clip_s03_44.mp4"))
                .code
                .unwrap()
                .code,
            "S03_44"
        );
        let part = matcher.entry(Path::new("ABC-901/CD2.mp4")).code.unwrap();
        assert_eq!(part.code, "ABC-901");
        assert_eq!(part.part, Some(2));
        let root = std::env::temp_dir().join(crate::store::unique_key());
        std::fs::create_dir_all(root.join("Extras")).unwrap();
        for path in ["Extras/a.mp4", "b.mkv", "SAMPLE.mp4", "clip_s03_44.mp4"] {
            std::fs::write(root.join(path), []).unwrap();
        }
        let report = scan_with_rules(root.to_str().unwrap(), &matcher).unwrap();
        assert!(report.complete);
        assert_eq!(report.files.len(), 1);
        assert_eq!(report.excluded, 3);
        std::fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn rejects_invalid_rules_and_non_video_input() {
        for pattern in ["[", "abc"] {
            assert!(ScanRules {
                pattern: pattern.into(),
                ..Default::default()
            }
            .compile()
            .is_err());
        }
        assert!(ScanRules {
            extensions: vec!["exe".into()],
            ..Default::default()
        }
        .compile()
        .is_err());
        assert!(scan_file(std::env::current_exe().unwrap().to_str().unwrap()).is_err());
    }
}
