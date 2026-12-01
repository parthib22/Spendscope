#![recursion_limit = "256"]
mod analytics;
mod gemini;
mod models;

use analytics::Analytics;
use serde::Serialize;
use std::collections::HashMap;

#[derive(Serialize)]
struct InsightsPayload {
    insights: gemini::Insights,
    /// merchant (lower-case) -> category, to be fed back into `analyze_csv`
    overrides: HashMap<String, String>,
    /// the model that actually answered (may differ from the requested one after a fallback)
    model_used: String,
}

#[derive(Serialize)]
struct AskPayload {
    text: String,
    model_used: String,
}

/// Parse a CSV and return every aggregate the UI needs.
#[tauri::command]
fn analyze_csv(csv: String, overrides: Option<HashMap<String, String>>) -> Result<Analytics, String> {
    analytics::analyze(&csv, &overrides.unwrap_or_default())
}

/// Ask Gemini for structured insights about the CSV.
#[tauri::command]
async fn generate_insights(
    csv: String,
    api_key: String,
    model: String,
    currency: String,
) -> Result<InsightsPayload, String> {
    let a = analytics::analyze(&csv, &HashMap::new())?;
    let (insights, model_used) = gemini::generate_insights(&a, &api_key, &model, &currency).await?;
    let overrides = insights
        .recategorizations
        .iter()
        .filter(|r| analytics::ALL_CATEGORIES.contains(&r.category.as_str()) && r.category != "Other")
        .map(|r| (r.merchant.to_lowercase(), r.category.clone()))
        .collect();
    Ok(InsightsPayload { insights, overrides, model_used })
}

/// Free-form Q&A about the data.
#[tauri::command]
async fn ask_question(
    csv: String,
    overrides: Option<HashMap<String, String>>,
    api_key: String,
    model: String,
    currency: String,
    history: Vec<gemini::ChatTurn>,
    question: String,
) -> Result<AskPayload, String> {
    let a = analytics::analyze(&csv, &overrides.unwrap_or_default())?;
    let (text, model_used) = gemini::ask(&a, &api_key, &model, &currency, &history, &question).await?;
    Ok(AskPayload { text, model_used })
}

/// Models the user's API key can call (for the Settings picker).
#[tauri::command]
async fn list_models(api_key: String) -> Result<Vec<gemini::ModelEntry>, String> {
    gemini::list_models(&api_key).await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![analyze_csv, generate_insights, ask_question, list_models])
        .run(tauri::generate_context!())
        .expect("error while running SpendScope");
}
