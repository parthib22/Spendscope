//! Gemini REST client: structured insights + free-form Q&A.
//! The API key is supplied by the user at runtime and sent only to Google.

use crate::analytics::{compact_for_llm, Analytics, ALL_CATEGORIES};
use crate::models;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::VecDeque;
use std::time::Duration;

const ENDPOINT: &str = "https://generativelanguage.googleapis.com/v1beta/models";

// ───────────────────────── structured output ─────────────────────────

#[derive(Debug, Default, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Archetype {
    pub title: String,
    pub emoji: String,
    pub description: String,
}

#[derive(Debug, Default, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Insight {
    pub title: String,
    pub emoji: String,
    pub body: String,
    /// good | info | warn
    pub severity: String,
    pub metric: String,
}

#[derive(Debug, Default, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Saving {
    pub title: String,
    pub body: String,
    pub monthly_saving: f64,
}

#[derive(Debug, Default, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct BudgetLine {
    pub category: String,
    pub current: f64,
    pub suggested: f64,
    pub reason: String,
}

#[derive(Debug, Default, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Recat {
    pub merchant: String,
    pub category: String,
}

#[derive(Debug, Default, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Challenge {
    pub title: String,
    pub body: String,
}

#[derive(Debug, Default, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Insights {
    pub headline: String,
    pub summary: String,
    pub archetype: Archetype,
    pub health_score: f64,
    pub health_reason: String,
    pub insights: Vec<Insight>,
    pub savings: Vec<Saving>,
    pub budget: Vec<BudgetLine>,
    pub next_month_estimate: f64,
    pub forecast_note: String,
    pub fun_facts: Vec<String>,
    pub challenge: Challenge,
    pub recategorizations: Vec<Recat>,
}

fn schema() -> Value {
    let s = |d: &str| json!({"type": "STRING", "description": d});
    let n = |d: &str| json!({"type": "NUMBER", "description": d});
    json!({
        "type": "OBJECT",
        "properties": {
            "headline": s("One punchy sentence (max 14 words) capturing the month"),
            "summary": s("2-3 sentence plain-English overview with specific numbers"),
            "archetype": {"type": "OBJECT", "properties": {
                "title": s("Fun 2-4 word spender persona"),
                "emoji": s("a single emoji"),
                "description": s("1-2 sentences justifying the persona from the data")
            }, "required": ["title", "emoji", "description"]},
            "health_score": n("0-100 financial-habits score for this month"),
            "health_reason": s("one sentence explaining the score"),
            "insights": {"type": "ARRAY", "items": {"type": "OBJECT", "properties": {
                "title": s("max 6 words"),
                "emoji": s("single emoji"),
                "body": s("1-2 sentences, cite concrete numbers"),
                "severity": {"type": "STRING", "enum": ["good", "info", "warn"]},
                "metric": s("short headline figure such as '₹2,170' or '38%'")
            }, "required": ["title", "emoji", "body", "severity", "metric"]}},
            "savings": {"type": "ARRAY", "items": {"type": "OBJECT", "properties": {
                "title": s("max 6 words"),
                "body": s("concrete, realistic suggestion"),
                "monthly_saving": n("estimated monthly saving in the data's currency")
            }, "required": ["title", "body", "monthly_saving"]}},
            "budget": {"type": "ARRAY", "items": {"type": "OBJECT", "properties": {
                "category": s("category name"),
                "current": n("this month's spend"),
                "suggested": n("suggested monthly budget"),
                "reason": s("under 12 words")
            }, "required": ["category", "current", "suggested", "reason"]}},
            "next_month_estimate": n("expected total spend next month including fixed costs"),
            "forecast_note": s("one sentence on the assumptions behind the estimate"),
            "fun_facts": {"type": "ARRAY", "items": {"type": "STRING"}},
            "challenge": {"type": "OBJECT", "properties": {
                "title": s("max 6 words"),
                "body": s("a specific, measurable 30-day challenge")
            }, "required": ["title", "body"]},
            "recategorizations": {"type": "ARRAY", "items": {"type": "OBJECT", "properties": {
                "merchant": s("merchant name exactly as given in the unresolved list"),
                "category": {"type": "STRING", "enum": ALL_CATEGORIES}
            }, "required": ["merchant", "category"]}}
        },
        "required": ["headline", "summary", "archetype", "health_score", "health_reason",
                     "insights", "savings", "budget", "next_month_estimate", "forecast_note",
                     "fun_facts", "challenge", "recategorizations"]
    })
}

// ───────────────────────────── transport ─────────────────────────────

#[derive(Debug, Clone, Serialize)]
pub struct ModelEntry {
    pub id: String,
    pub name: String,
    pub description: String,
}

struct ApiError {
    /// HTTP status, or 0 for network / parsing problems
    status: u16,
    message: String,
}

impl ApiError {
    fn text(&self) -> String {
        if self.status == 0 {
            self.message.clone()
        } else {
            format!("Gemini error {}: {}", self.status, self.message)
        }
    }
    /// True when the failure means "this model id can't be used" (retired, renamed, no access).
    fn is_model_problem(&self) -> bool {
        if self.status == 404 {
            return true;
        }
        let m = self.message.to_lowercase();
        self.status == 400
            && m.contains("model")
            && (m.contains("not found") || m.contains("not supported") || m.contains("no longer"))
    }
}

fn api_message(raw: &str) -> String {
    serde_json::from_str::<Value>(raw)
        .ok()
        .and_then(|v| v["error"]["message"].as_str().map(str::to_string))
        .unwrap_or_else(|| raw.chars().take(300).collect())
}

fn http_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(90))
        .build()
        .map_err(|e| e.to_string())
}

/// One generateContent request (with a couple of retries for rate limits / overload).
async fn send_generate(
    client: &reqwest::Client,
    api_key: &str,
    model: &str,
    body: &Value,
) -> Result<String, ApiError> {
    let url = format!("{ENDPOINT}/{model}:generateContent");
    let mut last = ApiError { status: 0, message: "Request failed".into() };
    for attempt in 0..3u64 {
        if attempt > 0 {
            tokio::time::sleep(Duration::from_millis(900 * attempt)).await;
        }
        let resp = match client.post(&url).header("x-goog-api-key", api_key).json(body).send().await {
            Ok(r) => r,
            Err(e) => {
                last = ApiError { status: 0, message: format!("Network error: {e}") };
                continue;
            }
        };
        let status = resp.status().as_u16();
        let text = match resp.text().await {
            Ok(t) => t,
            Err(e) => {
                last = ApiError { status: 0, message: format!("Network error: {e}") };
                continue;
            }
        };
        if (200..300).contains(&status) {
            return extract_text(&text).map_err(|m| ApiError { status: 0, message: m });
        }
        last = ApiError { status, message: api_message(&text) };
        if !matches!(status, 429 | 500 | 503) {
            break;
        }
    }
    Err(last)
}

/// Models this key can call for text generation, best first.
async fn fetch_models(client: &reqwest::Client, api_key: &str) -> Result<Vec<ModelEntry>, ApiError> {
    let mut out: Vec<ModelEntry> = Vec::new();
    let mut token: Option<String> = None;
    for _ in 0..6 {
        let mut params: Vec<(&str, String)> = vec![("pageSize", "200".to_string())];
        if let Some(t) = &token {
            params.push(("pageToken", t.clone()));
        }
        let resp = client
            .get(ENDPOINT)
            .header("x-goog-api-key", api_key)
            .query(&params)
            .send()
            .await
            .map_err(|e| ApiError { status: 0, message: format!("Network error: {e}") })?;
        let status = resp.status().as_u16();
        let text = resp
            .text()
            .await
            .map_err(|e| ApiError { status: 0, message: format!("Network error: {e}") })?;
        if !(200..300).contains(&status) {
            return Err(ApiError { status, message: api_message(&text) });
        }
        let v: Value = serde_json::from_str(&text)
            .map_err(|e| ApiError { status: 0, message: format!("Bad model list: {e}") })?;
        if let Some(arr) = v["models"].as_array() {
            for m in arr {
                let can_generate = m["supportedGenerationMethods"]
                    .as_array()
                    .map(|a| a.iter().any(|x| x.as_str() == Some("generateContent")))
                    .unwrap_or(false);
                let id = models::bare(m["name"].as_str().unwrap_or("")).to_string();
                if !can_generate || models::score(&id).is_none() || out.iter().any(|e| e.id == id) {
                    continue;
                }
                out.push(ModelEntry {
                    name: m["displayName"].as_str().unwrap_or(&id).to_string(),
                    description: m["description"].as_str().unwrap_or("").chars().take(140).collect(),
                    id,
                });
            }
        }
        match v["nextPageToken"].as_str() {
            Some(t) if !t.is_empty() => token = Some(t.to_string()),
            _ => break,
        }
    }
    out.sort_by_key(|m| std::cmp::Reverse(models::score(&m.id).unwrap_or(0)));
    Ok(out)
}

/// Public: list the models available to this key.
pub async fn list_models(api_key: &str) -> Result<Vec<ModelEntry>, String> {
    if api_key.trim().is_empty() {
        return Err("Add your Gemini API key first.".into());
    }
    let client = http_client()?;
    fetch_models(&client, api_key.trim()).await.map_err(|e| e.text())
}

/// Calls Gemini and returns (answer, model actually used).
/// `model` may be a concrete id, a `-latest` alias, or "auto". If the model is retired or
/// unavailable, the key's model list is fetched and the best current alternatives are tried.
async fn call(api_key: &str, model: &str, body: Value) -> Result<(String, String), String> {
    let key = api_key.trim();
    if key.is_empty() {
        return Err("Add your Gemini API key in Settings first.".into());
    }
    let client = http_client()?;
    let wanted = models::bare(model).to_string();
    let mut queue: VecDeque<String> = VecDeque::new();
    let mut listed = false;

    if wanted.is_empty() || wanted.eq_ignore_ascii_case("auto") {
        let list = fetch_models(&client, key).await.map_err(|e| e.text())?;
        listed = true;
        let ids: Vec<String> = list.into_iter().map(|m| m.id).collect();
        queue.extend(models::rank(&ids).into_iter().take(3));
        if queue.is_empty() {
            return Err("No usable Gemini models are available for this API key.".into());
        }
    } else {
        queue.push_back(wanted);
    }

    let mut last_err = String::new();
    let mut model_problem = false;
    while let Some(m) = queue.pop_front() {
        match send_generate(&client, key, &m, &body).await {
            Ok(text) => return Ok((text, m)),
            Err(e) => {
                last_err = e.text();
                model_problem = e.is_model_problem();
                if !model_problem {
                    break;
                }
                if !listed {
                    listed = true;
                    if let Ok(list) = fetch_models(&client, key).await {
                        let ids: Vec<String> = list.into_iter().map(|x| x.id).collect();
                        queue.extend(models::alternatives(&m, &ids, 3));
                    }
                }
            }
        }
    }
    if model_problem {
        last_err.push_str(" Pick a different model in Settings (or choose Auto).");
    }
    Err(last_err)
}

fn extract_text(raw: &str) -> Result<String, String> {
    let v: Value = serde_json::from_str(raw).map_err(|e| format!("Bad response from Gemini: {e}"))?;
    if let Some(reason) = v["promptFeedback"]["blockReason"].as_str() {
        return Err(format!("Gemini blocked the request ({reason})."));
    }
    let parts = v["candidates"][0]["content"]["parts"]
        .as_array()
        .ok_or_else(|| "Gemini returned no content.".to_string())?;
    let text: String = parts
        .iter()
        .filter(|p| p["thought"].as_bool() != Some(true))
        .filter_map(|p| p["text"].as_str())
        .collect();
    if text.trim().is_empty() {
        return Err("Gemini returned an empty answer.".into());
    }
    Ok(text)
}

fn strip_fences(s: &str) -> &str {
    let t = s.trim();
    let t = t.strip_prefix("```json").or_else(|| t.strip_prefix("```")).unwrap_or(t);
    t.strip_suffix("```").unwrap_or(t).trim()
}

// ───────────────────────────── public API ─────────────────────────────

pub async fn generate_insights(
    a: &Analytics,
    api_key: &str,
    model: &str,
    currency: &str,
) -> Result<(Insights, String), String> {
    let data = compact_for_llm(a, currency);
    let unresolved = if a.unresolved.is_empty() {
        "(none)".to_string()
    } else {
        a.unresolved.join(", ")
    };
    let prompt = format!(
        "You are a sharp, warm personal-finance analyst inside a mobile expense app. \
Analyse ONE person's spending data below and respond with JSON matching the schema.\n\n\
Rules:\n\
- Use ONLY the data provided. Never invent transactions, merchants or numbers; every figure you quote must come from or be directly computed from the data.\n\
- Write money as {currency} with thousands separators.\n\
- Rent is a fixed cost; focus behavioural insights on flexible spend.\n\
- Be specific (merchants, days, hours, counts), friendly, a little witty, never preachy or shaming.\n\
- 6 to 8 insights mixing good news, patterns and warnings. 3 to 4 savings ideas with realistic monthly savings. \
A budget line for each flexible category with meaningful spend. 3 fun facts.\n\
- Merchants with unclear category (assign the best-fitting category from the enum, or 'Other' if truly unknowable): {unresolved}\n\
- health_score: judge habits (impulse/small-ticket frequency, delivery reliance, late-night spending, no-spend days), not income, which is unknown.\n\n\
DATA:\n{data}"
    );
    let body = json!({
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {
            "temperature": 0.7,
            "responseMimeType": "application/json",
            "responseSchema": schema()
        }
    });
    let (text, used) = call(api_key, model, body).await?;
    let insights = serde_json::from_str::<Insights>(strip_fences(&text))
        .map_err(|e| format!("Could not read Gemini's structured answer: {e}"))?;
    Ok((insights, used))
}

#[derive(Debug, Deserialize)]
pub struct ChatTurn {
    pub role: String, // "user" | "model"
    pub text: String,
}

pub async fn ask(
    a: &Analytics,
    api_key: &str,
    model: &str,
    currency: &str,
    history: &[ChatTurn],
    question: &str,
) -> Result<(String, String), String> {
    let data = compact_for_llm(a, currency);
    let system = format!(
        "You answer questions about one person's expense data. Use ONLY the data below; \
if the answer is not in the data, say so. Do the arithmetic carefully. \
Keep answers under 120 words, friendly, with specific figures in {currency}. \
Plain text, no markdown headings.\n\nDATA:\n{data}"
    );
    let mut contents: Vec<Value> = history
        .iter()
        .rev()
        .take(10)
        .rev()
        .map(|t| {
            json!({
                "role": if t.role == "user" { "user" } else { "model" },
                "parts": [{"text": t.text}]
            })
        })
        .collect();
    contents.push(json!({"role": "user", "parts": [{"text": question}]}));
    let body = json!({
        "systemInstruction": {"parts": [{"text": system}]},
        "contents": contents,
        "generationConfig": {"temperature": 0.4}
    });
    call(api_key, model, body).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_partial_json_gracefully() {
        let i: Insights = serde_json::from_str(r#"{"headline":"Hi","insights":[{"title":"t"}]}"#).unwrap();
        assert_eq!(i.headline, "Hi");
        assert_eq!(i.insights.len(), 1);
        assert_eq!(i.health_score, 0.0);
    }

    #[test]
    fn strips_markdown_fences() {
        assert_eq!(strip_fences("```json\n{\"a\":1}\n```"), "{\"a\":1}");
    }

    #[test]
    fn extracts_text_and_skips_thoughts() {
        let raw = r#"{"candidates":[{"content":{"parts":[{"text":"hidden","thought":true},{"text":"hello"}]}}]}"#;
        assert_eq!(extract_text(raw).unwrap(), "hello");
        assert!(extract_text(r#"{"promptFeedback":{"blockReason":"SAFETY"}}"#).is_err());
    }

    #[test]
    fn classifies_retired_model_errors() {
        let retired = ApiError { status: 404, message: "This model models/x is no longer available".into() };
        assert!(retired.is_model_problem());
        let bad_model = ApiError { status: 400, message: "Model not supported for generateContent".into() };
        assert!(bad_model.is_model_problem());
        let bad_key = ApiError { status: 400, message: "API key not valid".into() };
        assert!(!bad_key.is_model_problem());
        let limited = ApiError { status: 429, message: "quota".into() };
        assert!(!limited.is_model_problem());
    }

    #[test]
    fn extracts_api_error_message() {
        assert_eq!(api_message(r#"{"error":{"message":"nope"}}"#), "nope");
        assert_eq!(api_message("plain"), "plain");
    }

    #[test]
    fn schema_is_valid_json_with_required_root_fields() {
        let s = schema();
        assert_eq!(s["type"], "OBJECT");
        assert!(s["required"].as_array().unwrap().len() >= 10);
    }
}
