//! Each cover write creates a new generation. Only a committed database pointer
//! publishes it. A failed download, validation, or transaction drops only new bytes.
use crate::{media, store};
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
};

/// Portable form. A v1 absolute path is rebased by name, never followed outside
/// the active data directory. Reject alternate streams, traversal and non-images.
pub fn relative(value: &str) -> Option<String> {
    let normalized = value.replace('\\', "/");
    let (parent, name) = normalized.rsplit_once('/')?;
    if !parent.rsplit('/').next()?.eq_ignore_ascii_case("covers")
        || name.contains([':', '\0'])
        || name.is_empty()
        || normalized.split('/').any(|c| c == "..")
        || !matches!(
            name.rsplit_once('.')?.1.to_ascii_lowercase().as_str(),
            "jpg" | "jpeg" | "png" | "webp" | "bmp"
        )
    {
        return None;
    }
    Some(format!("covers/{name}"))
}

pub fn resolve(value: &str) -> Option<PathBuf> {
    let key = relative(value)?;
    Some(store::app_data_dir().ok()?.join(key))
}

pub fn exists(value: &str) -> bool {
    resolve(value).is_some_and(|path| path.is_file())
}

pub fn for_view(value: Option<String>) -> Option<String> {
    value
        .and_then(|v| resolve(&v))
        .map(|p| p.to_string_lossy().into_owned())
}

/// A restore may read only regular images from a snapshot's own covers folder.
pub fn checked_file(root: &Path, key: &str) -> Result<PathBuf, String> {
    let key = relative(key).ok_or("无效的封面路径")?;
    let dir = fs::canonicalize(root).map_err(|e| e.to_string())?;
    let path = dir.join(key);
    let actual = fs::canonicalize(&path).map_err(|e| e.to_string())?;
    if actual != path || !actual.is_file() {
        return Err("封面路径异常或指向外部文件".into());
    }
    Ok(path)
}

pub struct Staged {
    file: PathBuf,
    key: String,
    kept: bool,
}

impl Staged {
    pub fn from_bytes(
        root: &Path,
        id: i64,
        kind: store::CoverKind,
        bytes: &[u8],
    ) -> Result<Self, String> {
        let extension = media::validate_cover(bytes)?;
        let dir = root.join("covers");
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        if fs::canonicalize(&dir).map_err(|e| e.to_string())?
            != fs::canonicalize(root)
                .map_err(|e| e.to_string())?
                .join("covers")
        {
            return Err("封面目录不能重定向到外部位置".into());
        }
        let key = format!(
            "covers/{}_{}_{}.{}",
            id,
            kind.suffix(),
            store::unique_key(),
            extension
        );
        let file = root.join(&key);
        let mut output = fs::OpenOptions::new()
            .create_new(true)
            .write(true)
            .open(&file)
            .map_err(|e| format!("无法创建封面文件。{e}"))?;
        let staged = Self {
            file,
            key,
            kept: false,
        };
        let result = output.write_all(bytes).and_then(|_| output.sync_all());
        drop(output);
        result.map_err(|e| format!("写入封面失败。{e}"))?;
        Ok(staged)
    }

    pub fn key(&self) -> &str {
        &self.key
    }
    pub fn publish(mut self) {
        self.kept = true;
    }
}

impl Drop for Staged {
    fn drop(&mut self) {
        if !self.kept {
            let _ = fs::remove_file(&self.file);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn portable_keys_reject_unsafe_names() {
        assert_eq!(
            relative(r"E:\portable\data\covers\a.jpg").as_deref(),
            Some("covers/a.jpg")
        );
        for name in [
            "covers/../movie.jpg",
            "covers/stream:foo.jpg",
            "covers/1.exe",
            "../covers/image.png",
            "arbitrary.jpg",
        ] {
            assert_eq!(relative(name), None);
        }
    }
    #[test]
    fn failing_or_abandoned_generation_never_replaces_the_original() {
        let root = std::env::temp_dir().join(store::unique_key());
        let mut bytes = std::io::Cursor::new(Vec::new());
        image::RgbImage::new(2, 2)
            .write_to(&mut bytes, image::ImageFormat::Png)
            .unwrap();
        let bytes = bytes.into_inner();
        let stage = |b: &[u8]| Staged::from_bytes(&root, 1, store::CoverKind::Portrait, b);
        let old = stage(&bytes).unwrap();
        let old_path = old.file.clone();
        old.publish();
        assert!(stage(&bytes[..16]).is_err());
        let pending = stage(&bytes).unwrap();
        assert_ne!(pending.file, old_path);
        drop(pending);
        assert_eq!(fs::read(&old_path).unwrap(), bytes);
        assert_eq!(fs::read_dir(root.join("covers")).unwrap().count(), 1);
        fs::remove_dir_all(root).unwrap();
    }
}
