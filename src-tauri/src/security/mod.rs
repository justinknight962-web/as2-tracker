//! Input validation and safe file handling shared by all commands.

use crate::error::{invalid, AppResult};
use std::path::{Path, PathBuf};

/// Longest text a single field may hold (characters).
pub const MAX_TEXT: usize = 20_000;
/// Largest file the importer will read.
pub const MAX_IMPORT_BYTES: u64 = 50 * 1024 * 1024;
/// Largest image the map importer will copy.
pub const MAX_IMAGE_BYTES: u64 = 40 * 1024 * 1024;

pub fn require_name(field: &str, value: &str) -> AppResult<()> {
    let v = value.trim();
    if v.is_empty() {
        return invalid(format!("{field} cannot be empty."));
    }
    if v.chars().count() > 200 {
        return invalid(format!("{field} is too long (200 characters max)."));
    }
    Ok(())
}

/// Walks a JSON value and rejects oversized strings and non-finite numbers.
pub fn check_json_limits(v: &serde_json::Value) -> AppResult<()> {
    match v {
        serde_json::Value::String(s) if s.chars().count() > MAX_TEXT => {
            invalid(format!("Text is too long ({MAX_TEXT} characters max)."))
        }
        serde_json::Value::Array(a) => a.iter().try_for_each(check_json_limits),
        serde_json::Value::Object(o) => o.values().try_for_each(check_json_limits),
        _ => Ok(()),
    }
}

pub fn non_negative(field: &str, v: i64) -> AppResult<()> {
    if v < 0 {
        return invalid(format!("{field} cannot be negative."));
    }
    Ok(())
}

pub fn finite_non_negative(field: &str, v: f64) -> AppResult<()> {
    if !v.is_finite() || v < 0.0 {
        return invalid(format!("{field} must be a number of 0 or more."));
    }
    Ok(())
}

/// Only https links may be stored and opened.
pub fn check_https_url(url: &str) -> AppResult<()> {
    let u = url.trim();
    if u.is_empty() {
        return Ok(());
    }
    if !u.starts_with("https://") || u.len() > 2048 || u.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return invalid("Links must start with https:// and contain no spaces.");
    }
    Ok(())
}

pub fn check_hex_color(field: &str, c: &str) -> AppResult<()> {
    let ok = c.len() == 7 && c.starts_with('#') && c[1..].chars().all(|ch| ch.is_ascii_hexdigit());
    if !ok {
        return invalid(format!("{field} must be a colour like #D4AF37."));
    }
    Ok(())
}

/// A file the user picked to import: must exist, be a regular file, have one of
/// the allowed extensions and be under the size limit.
pub fn check_import_file(path: &str, exts: &[&str], max: u64) -> AppResult<PathBuf> {
    let p = PathBuf::from(path);
    let ext = p.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
    if !exts.contains(&ext.as_str()) {
        return invalid(format!("Unsupported file type. Expected: {}", exts.join(", ")));
    }
    let meta = std::fs::metadata(&p)?;
    if !meta.is_file() {
        return invalid("That path is not a file.");
    }
    if meta.len() > max {
        return invalid(format!("File is too large ({} MB max).", max / 1024 / 1024));
    }
    Ok(p)
}

/// A destination the user picked to export to: parent folder must exist.
pub fn check_export_path(path: &str, exts: &[&str]) -> AppResult<PathBuf> {
    let p = PathBuf::from(path);
    let ext = p.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
    if !exts.contains(&ext.as_str()) {
        return invalid(format!("Unsupported file type. Expected: {}", exts.join(", ")));
    }
    match p.parent() {
        Some(dir) if dir.as_os_str().is_empty() || dir.is_dir() => Ok(p),
        _ => invalid("The destination folder does not exist."),
    }
}

/// A file name we generate inside our own data folder: no separators, no `..`.
pub fn safe_file_name(name: &str) -> AppResult<String> {
    let ok = !name.is_empty()
        && name.len() <= 128
        && !name.contains("..")
        && name.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'));
    if !ok {
        return invalid("Unsafe file name.");
    }
    Ok(name.to_string())
}

pub fn is_inside(child: &Path, parent: &Path) -> bool {
    match (child.canonicalize(), parent.canonicalize()) {
        (Ok(c), Ok(p)) => c.starts_with(p),
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn urls_must_be_https() {
        assert!(check_https_url("https://example.com/x").is_ok());
        assert!(check_https_url("").is_ok());
        assert!(check_https_url("http://example.com").is_err());
        assert!(check_https_url("javascript:alert(1)").is_err());
        assert!(check_https_url("https://a b").is_err());
    }

    #[test]
    fn names_and_files() {
        assert!(require_name("Name", "  ").is_err());
        assert!(require_name("Name", "Aria").is_ok());
        assert!(safe_file_name("map-1.png").is_ok());
        assert!(safe_file_name("../x.png").is_err());
        assert!(safe_file_name("a/b.png").is_err());
        assert!(check_hex_color("c", "#D4AF37").is_ok());
        assert!(check_hex_color("c", "red").is_err());
    }

    #[test]
    fn json_limits() {
        let long = "x".repeat(MAX_TEXT + 1);
        assert!(check_json_limits(&serde_json::json!({"a": [long]})).is_err());
        assert!(check_json_limits(&serde_json::json!({"a": ["ok"]})).is_ok());
    }
}
