//! Dependency-free helpers for choosing a Gemini model.
//!
//! Google retires model ids regularly, so the app never relies on one hard-coded name:
//! when a model is rejected it asks the API which models the key can use and ranks them here.

/// Substrings that mark models which are not general text/JSON generators.
const EXCLUDE: &[&str] = &[
    "image", "tts", "embedding", "aqa", "live", "audio", "native", "imagen", "veo", "robotics",
    "computer-use", "learnlm", "vision", "guard", "-exp",
];

/// "models/gemini-x" -> "gemini-x"
pub fn bare(id: &str) -> &str {
    id.trim().trim_start_matches("models/")
}

/// True for ordinary Gemini text models (not image/audio/embedding/live/experimental variants).
pub fn is_text_model(id: &str) -> bool {
    let id = bare(id).to_lowercase();
    id.starts_with("gemini") && !EXCLUDE.iter().any(|k| id.contains(k))
}

/// 'latest' aliases always point at the newest release, so they outrank any numbered version.
fn version_of(id: &str) -> u32 {
    if id.contains("latest") {
        return 900;
    }
    let rest = match id.find("gemini-") {
        Some(p) => &id[p + 7..],
        None => return 0,
    };
    let num: String = rest.chars().take_while(|c| c.is_ascii_digit() || *c == '.').collect();
    let mut parts = num.trim_end_matches('.').split('.');
    let major: u32 = parts.next().and_then(|s| s.parse().ok()).unwrap_or(0);
    let minor: u32 = parts.next().and_then(|s| s.parse().ok()).unwrap_or(0);
    major * 100 + minor
}

/// Flash is the sweet spot for this app (fast, cheap, good at structured JSON).
fn tier(id: &str) -> u32 {
    if id.contains("flash-lite") {
        10
    } else if id.contains("flash") {
        30
    } else if id.contains("pro") {
        20
    } else {
        5
    }
}

/// Higher is better. `None` means "not a usable text model".
pub fn score(id: &str) -> Option<u32> {
    if !is_text_model(id) {
        return None;
    }
    let id = bare(id).to_lowercase();
    let stable = !(id.contains("preview") || id.contains("exp"));
    Some(tier(&id) * 100_000 + version_of(&id) * 10 + stable as u32)
}

/// Usable models, best first, without the `models/` prefix and without duplicates.
pub fn rank(ids: &[String]) -> Vec<String> {
    let mut v: Vec<(u32, String)> = ids
        .iter()
        .filter_map(|i| score(i).map(|s| (s, bare(i).to_string())))
        .collect();
    v.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.cmp(&b.1)));
    let mut out: Vec<String> = Vec::new();
    for (_, id) in v {
        if !out.contains(&id) {
            out.push(id);
        }
    }
    out
}

/// Best replacements for a model that just failed.
pub fn alternatives(failed: &str, available: &[String], n: usize) -> Vec<String> {
    let failed = bare(failed).to_lowercase();
    rank(available)
        .into_iter()
        .filter(|m| m.to_lowercase() != failed)
        .take(n)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ids(v: &[&str]) -> Vec<String> {
        v.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn picks_newest_stable_flash() {
        let list = ids(&[
            "models/gemini-2.5-flash",
            "models/gemini-3.8-flash",
            "models/gemini-3.8-pro",
            "models/gemini-3.8-flash-image",
            "models/gemini-3.8-flash-preview-0901",
            "models/gemini-2.5-flash-lite",
            "models/text-embedding-004",
            "models/gemma-3-27b-it",
            "models/gemini-2.0-flash-live-001",
            "models/gemini-exp-1206",
        ]);
        let r = rank(&list);
        assert_eq!(r[0], "gemini-3.8-flash");
        assert_eq!(r[1], "gemini-3.8-flash-preview-0901", "preview ranks below stable of same version");
        assert!(!r.iter().any(|m| m.contains("image") || m.contains("embedding") || m.contains("live") || m.contains("gemma") || m.contains("exp")));
        // Pro outranks Flash-Lite, Flash outranks both
        let pos = |m: &str| r.iter().position(|x| x == m).unwrap();
        assert!(pos("gemini-3.8-flash") < pos("gemini-3.8-pro"));
        assert!(pos("gemini-3.8-pro") < pos("gemini-2.5-flash-lite"));
    }

    #[test]
    fn latest_alias_wins_within_its_tier() {
        let list = ids(&["gemini-3.8-flash", "gemini-flash-latest", "gemini-flash-lite-latest", "gemini-pro-latest"]);
        let r = rank(&list);
        assert_eq!(r[0], "gemini-flash-latest");
        assert_eq!(r[1], "gemini-3.8-flash");
        assert_eq!(*r.last().unwrap(), "gemini-flash-lite-latest");
    }

    #[test]
    fn alternatives_skip_the_failed_model() {
        let list = ids(&["models/gemini-3.8-flash", "models/gemini-2.5-flash", "models/gemini-3.8-pro"]);
        let a = alternatives("models/gemini-2.5-flash", &list, 2);
        assert_eq!(a, vec!["gemini-3.8-flash", "gemini-3.8-pro"]);
        assert!(alternatives("x", &[], 3).is_empty());
    }

    #[test]
    fn bare_and_version_parsing() {
        assert_eq!(bare(" models/gemini-x "), "gemini-x");
        assert_eq!(version_of("gemini-2.5-flash"), 205);
        assert_eq!(version_of("gemini-3-flash"), 300);
        assert_eq!(version_of("gemini-3.12-pro"), 312);
        assert!(score("text-embedding-004").is_none());
    }
}
