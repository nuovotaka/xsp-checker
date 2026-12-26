use anyhow::{bail, Context, Result};
use std::fs::OpenOptions;
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};

/// dir に CSV を保存する。同名のファイルは上書きせず、連番を付ける
pub fn write_csv(dir: &Path, file_name: &str, content: &str) -> Result<PathBuf> {
    let Some(stem) = file_name
        .strip_suffix(".csv")
        .filter(|s| !s.is_empty() && !s.contains(['/', '\\']))
    else {
        bail!("ファイル名が不正です: {file_name}");
    };
    std::fs::create_dir_all(dir).context("保存先の作成に失敗")?;

    for n in 1..1000 {
        let name = if n == 1 {
            file_name.to_string()
        } else {
            format!("{stem} ({n}).csv")
        };
        let path = dir.join(name);
        match OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(mut file) => {
                file.write_all(content.as_bytes()).context("書き込みに失敗")?;
                return Ok(path);
            }
            Err(e) if e.kind() == ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e).context("ファイルの作成に失敗"),
        }
    }
    bail!("同名のファイルが多すぎます: {file_name}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_without_overwriting_and_rejects_paths() {
        let dir = std::env::temp_dir().join(format!("xsp-csv-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let first = write_csv(&dir, "a.csv", "1").unwrap();
        let second = write_csv(&dir, "a.csv", "2").unwrap();
        assert_eq!(second, dir.join("a (2).csv"));
        assert_eq!(std::fs::read_to_string(first).unwrap(), "1");
        for bad in ["../a.csv", "a.txt", ".csv"] {
            assert!(write_csv(&dir, bad, "x").is_err(), "{bad}");
        }
    }
}
