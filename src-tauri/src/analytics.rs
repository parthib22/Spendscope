//! Pure-Rust analytics core: CSV parsing, merchant normalisation, categorisation
//! and every aggregate the UI draws. No Tauri dependency, so it is unit-testable.

use chrono::{Datelike, Duration, NaiveDate, NaiveDateTime, Timelike};
use serde::Serialize;
use std::collections::{BTreeMap, HashMap, HashSet};

// ───────────────────────────── types ─────────────────────────────

#[derive(Debug, Clone, Serialize)]
pub struct Expense {
    pub amount: f64,
    pub note: String,
    pub merchant: String,
    pub category: String,
    /// yyyy-mm-dd
    pub date: String,
    /// HH:MM (24h)
    pub time: String,
    pub hour: u32,
    /// 0 = Monday … 6 = Sunday
    pub weekday: u32,
}

#[derive(Debug, Clone, Serialize)]
pub struct CatStat {
    pub name: String,
    pub total: f64,
    pub count: usize,
    pub share: f64,
    pub avg: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct MerchantStat {
    pub name: String,
    pub category: String,
    pub total: f64,
    pub count: usize,
    pub avg: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct DayStat {
    pub date: String,
    pub weekday: u32,
    pub total: f64,
    /// total excluding fixed costs such as rent
    pub flex: f64,
    pub count: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct WeekStat {
    pub label: String,
    pub total: f64,
    pub flex: f64,
    pub count: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct Period {
    pub start: String,
    pub end: String,
    pub days: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct Highlights {
    pub late_night_total: f64,
    pub late_night_count: usize,
    pub small_ticket_count: usize,
    pub small_ticket_total: f64,
    pub small_ticket_threshold: f64,
    pub quick_commerce_total: f64,
    pub quick_commerce_count: usize,
    pub delivery_total: f64,
    pub delivery_count: usize,
    pub no_spend_days: usize,
    pub longest_no_spend_streak: usize,
    pub busiest_day: String,
    pub busiest_day_total: f64,
    pub priciest_weekday: u32,
    pub weekday_flex_per_day: f64,
    pub weekend_flex_per_day: f64,
    pub peak_hour: u32,
    pub run_rate_month: f64,
    pub top_flex_category: String,
    pub same_minute_batches: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct Analytics {
    pub period: Period,
    pub total: f64,
    pub fixed_total: f64,
    pub flex_total: f64,
    pub count: usize,
    pub avg_per_day: f64,
    pub flex_avg_per_day: f64,
    pub avg_txn: f64,
    pub median_txn: f64,
    pub max_txn: f64,
    pub categories: Vec<CatStat>,
    pub merchants: Vec<MerchantStat>,
    pub daily: Vec<DayStat>,
    pub weekday_totals: Vec<f64>,
    pub weekday_counts: Vec<usize>,
    pub hour_totals: Vec<f64>,
    pub hour_counts: Vec<usize>,
    /// 7 (Mon..Sun) × 24 (hour) spend grid, excluding fixed costs
    pub heatmap: Vec<Vec<f64>>,
    pub weeks: Vec<WeekStat>,
    pub top_expenses: Vec<Expense>,
    pub highlights: Highlights,
    pub expenses: Vec<Expense>,
    /// merchants whose category could not be decided by the rules
    pub unresolved: Vec<String>,
    pub skipped_rows: Vec<String>,
}

// ─────────────────────────── categorisation ───────────────────────────

pub const FIXED_CATEGORIES: &[&str] = &["Rent"];

pub const ALL_CATEGORIES: &[&str] = &[
    "Rent",
    "Quick Commerce",
    "Food Delivery",
    "Eating Out",
    "Nightlife",
    "Tea & Snacks",
    "Groceries",
    "Transport",
    "Shopping",
    "Subscriptions",
    "Entertainment",
    "Personal Care",
    "Health",
    "Bills & Utilities",
    "Travel",
    "Other",
];

/// (keywords, canonical merchant (None => title-case the note), category)
type Rule = (&'static [&'static str], Option<&'static str>, &'static str);

const RULES: &[Rule] = &[
    (&["rent"], Some("Rent"), "Rent"),
    (&["zepto"], Some("Zepto"), "Quick Commerce"),
    (&["blinkit"], Some("Blinkit"), "Quick Commerce"),
    (&["instamart"], Some("Instamart"), "Quick Commerce"),
    (&["bigbasket", "bb now"], Some("BigBasket"), "Quick Commerce"),
    (&["zomato"], Some("Zomato"), "Food Delivery"),
    (&["swiggy"], Some("Swiggy"), "Food Delivery"),
    (&["swish"], Some("Swish"), "Food Delivery"),
    (&["eatsure", "box8", "dominos", "domino's"], None, "Food Delivery"),
    (&["desi lane"], Some("Desi Lane"), "Eating Out"),
    (&["bistro"], Some("Bistro"), "Eating Out"),
    (&["meals", "meal", "lunch", "dinner", "breakfast", "restaurant", "cafe", "canteen"], Some("Meals"), "Eating Out"),
    (&["bar", "pub", "brewery", "club", "beer", "whisky", "liquor"], None, "Nightlife"),
    (&["tea", "chai", "snacks", "snack", "pepsi", "coke", "chocolate", "coffee", "juice", "biscuit", "chips", "samosa"], None, "Tea & Snacks"),
    (&["eggs", "egg", "fruits", "fruit", "vegetables", "veggies", "milk", "grocery", "groceries", "kirana"], None, "Groceries"),
    (&["uber", "ola", "rapido", "bus", "metro", "auto", "cab", "fuel", "petrol", "diesel", "parking", "toll"], None, "Transport"),
    (&["flight", "train", "irctc", "hotel", "airbnb", "makemytrip"], None, "Travel"),
    (&["amazon", "flipkart", "myntra", "ajio", "meesho", "nykaa"], None, "Shopping"),
    (&["apple music", "youtube premium", "netflix", "spotify", "prime", "hotstar", "icloud", "chatgpt", "subscription"], None, "Subscriptions"),
    (&["movie", "cinema", "pvr", "inox", "bookmyshow", "concert", "game"], None, "Entertainment"),
    (&["haircut", "salon", "spa", "grooming", "barber"], None, "Personal Care"),
    (&["pharmacy", "medicine", "doctor", "clinic", "hospital", "gym", "apollo"], None, "Health"),
    (&["electricity", "wifi", "broadband", "recharge", "gas", "water", "bill", "jio", "airtel"], None, "Bills & Utilities"),
];

fn title_case(s: &str) -> String {
    s.split_whitespace()
        .map(|w| {
            let mut c = w.chars();
            match c.next() {
                Some(f) => f.to_uppercase().collect::<String>() + &c.as_str().to_lowercase(),
                None => String::new(),
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

fn tokens(note: &str) -> HashSet<String> {
    note.to_lowercase()
        .split(|c: char| !c.is_alphanumeric() && c != '\'')
        .filter(|t| !t.is_empty())
        .map(|t| t.to_string())
        .collect()
}

/// Returns (merchant, category).
pub fn categorize(note: &str) -> (String, String) {
    let clean = note.trim();
    if clean.is_empty() {
        return ("Unlabeled".into(), "Other".into());
    }
    let lower = clean.to_lowercase();
    let toks = tokens(clean);
    for (keys, merchant, cat) in RULES {
        let hit = keys.iter().any(|k| {
            if k.contains(' ') {
                lower.contains(k)
            } else {
                toks.contains(*k)
            }
        });
        if hit {
            let m = match merchant {
                Some(m) => m.to_string(),
                None => title_case(clean),
            };
            return (m, (*cat).to_string());
        }
    }
    (title_case(clean), "Other".into())
}

// ───────────────────────────── parsing ─────────────────────────────

struct RawRow {
    amount: f64,
    note: String,
    at: NaiveDateTime,
}

const TIME_FORMATS: &[&str] = &[
    "%m/%d/%y, %I:%M %p",
    "%m/%d/%Y, %I:%M %p",
    "%m/%d/%y %I:%M %p",
    "%m/%d/%Y %I:%M %p",
    "%Y-%m-%d %H:%M:%S",
    "%Y-%m-%dT%H:%M:%S",
    "%Y-%m-%dT%H:%M:%S%.f",
    "%Y-%m-%d %H:%M",
    "%d-%m-%Y %H:%M",
    "%d/%m/%Y %H:%M",
];

fn parse_time(s: &str) -> Option<NaiveDateTime> {
    let s = s.trim();
    for f in TIME_FORMATS {
        if let Ok(t) = NaiveDateTime::parse_from_str(s, f) {
            return Some(t);
        }
    }
    // date only
    for f in ["%Y-%m-%d", "%m/%d/%y", "%m/%d/%Y"] {
        if let Ok(d) = NaiveDate::parse_from_str(s, f) {
            return d.and_hms_opt(12, 0, 0);
        }
    }
    None
}

fn parse_amount(s: &str) -> Option<f64> {
    let cleaned: String = s
        .chars()
        .filter(|c| c.is_ascii_digit() || *c == '.' || *c == '-')
        .collect();
    cleaned.parse::<f64>().ok()
}

fn find_col(headers: &[String], names: &[&str]) -> Option<usize> {
    headers
        .iter()
        .position(|h| names.contains(&h.as_str()))
}

fn parse_csv(text: &str) -> Result<(Vec<RawRow>, Vec<String>), String> {
    let text = text.trim_start_matches('\u{feff}');
    let mut rdr = csv::ReaderBuilder::new()
        .flexible(true)
        .trim(csv::Trim::All)
        .has_headers(true)
        .from_reader(text.as_bytes());

    let headers: Vec<String> = rdr
        .headers()
        .map_err(|e| format!("Could not read CSV header: {e}"))?
        .iter()
        .map(|h| h.trim().to_lowercase())
        .collect();

    let a = find_col(&headers, &["amount", "amt", "price", "value", "spent", "debit"]).unwrap_or(0);
    let c = find_col(
        &headers,
        &["comment", "note", "notes", "description", "merchant", "title", "name", "memo", "category"],
    )
    .unwrap_or(1);
    let t = find_col(
        &headers,
        &["commit_time", "time", "date", "datetime", "timestamp", "created_at", "when"],
    )
    .unwrap_or(2);

    let mut rows = Vec::new();
    let mut skipped = Vec::new();
    for (i, rec) in rdr.records().enumerate() {
        let line = i + 2;
        let rec = match rec {
            Ok(r) => r,
            Err(e) => {
                skipped.push(format!("line {line}: unreadable ({e})"));
                continue;
            }
        };
        if rec.iter().all(|f| f.is_empty()) {
            continue;
        }
        let amount = match rec.get(a).and_then(parse_amount) {
            Some(v) if v > 0.0 => v,
            Some(_) => {
                skipped.push(format!("line {line}: amount is not positive"));
                continue;
            }
            None => {
                skipped.push(format!("line {line}: amount missing or invalid"));
                continue;
            }
        };
        let at = match rec.get(t).and_then(parse_time) {
            Some(v) => v,
            None => {
                skipped.push(format!("line {line}: time not understood ({:?})", rec.get(t).unwrap_or("")));
                continue;
            }
        };
        rows.push(RawRow {
            amount,
            note: rec.get(c).unwrap_or("").to_string(),
            at,
        });
    }
    if rows.is_empty() {
        return Err("No valid rows found. Expected columns: amount, comment, commit_time.".into());
    }
    Ok((rows, skipped))
}

// ───────────────────────────── analytics ─────────────────────────────

fn r2(x: f64) -> f64 {
    (x * 100.0).round() / 100.0
}

pub fn analyze(csv_text: &str, overrides: &HashMap<String, String>) -> Result<Analytics, String> {
    let (rows, skipped_rows) = parse_csv(csv_text)?;

    let mut expenses: Vec<Expense> = rows
        .iter()
        .map(|r| {
            let (merchant, mut category) = categorize(&r.note);
            if category == "Other" {
                if let Some(c) = overrides.get(&merchant.to_lowercase()) {
                    if ALL_CATEGORIES.contains(&c.as_str()) {
                        category = c.clone();
                    }
                }
            }
            Expense {
                amount: r.amount,
                note: r.note.clone(),
                merchant,
                category,
                date: r.at.date().format("%Y-%m-%d").to_string(),
                time: r.at.format("%H:%M").to_string(),
                hour: r.at.hour(),
                weekday: r.at.weekday().num_days_from_monday(),
            }
        })
        .collect();
    expenses.sort_by(|a, b| (a.date.as_str(), a.time.as_str()).cmp(&(b.date.as_str(), b.time.as_str())));

    let is_fixed = |c: &str| FIXED_CATEGORIES.contains(&c);

    let start = NaiveDate::parse_from_str(&expenses[0].date, "%Y-%m-%d").unwrap();
    let end = NaiveDate::parse_from_str(&expenses[expenses.len() - 1].date, "%Y-%m-%d").unwrap();
    let days = ((end - start).num_days() + 1) as usize;

    let total: f64 = expenses.iter().map(|e| e.amount).sum();
    let fixed_total: f64 = expenses.iter().filter(|e| is_fixed(&e.category)).map(|e| e.amount).sum();
    let flex_total = total - fixed_total;
    let count = expenses.len();

    let mut amounts: Vec<f64> = expenses.iter().map(|e| e.amount).collect();
    amounts.sort_by(|a, b| a.partial_cmp(b).unwrap());
    let median_txn = if amounts.len() % 2 == 1 {
        amounts[amounts.len() / 2]
    } else {
        (amounts[amounts.len() / 2 - 1] + amounts[amounts.len() / 2]) / 2.0
    };
    let max_txn = *amounts.last().unwrap();

    // categories
    let mut cat_map: BTreeMap<String, (f64, usize)> = BTreeMap::new();
    for e in &expenses {
        let s = cat_map.entry(e.category.clone()).or_insert((0.0, 0));
        s.0 += e.amount;
        s.1 += 1;
    }
    let mut categories: Vec<CatStat> = cat_map
        .into_iter()
        .map(|(name, (t, n))| CatStat {
            name,
            total: r2(t),
            count: n,
            share: t / total,
            avg: r2(t / n as f64),
        })
        .collect();
    categories.sort_by(|a, b| b.total.partial_cmp(&a.total).unwrap());

    // merchants
    let mut m_map: BTreeMap<String, (String, f64, usize)> = BTreeMap::new();
    for e in &expenses {
        let s = m_map
            .entry(e.merchant.clone())
            .or_insert((e.category.clone(), 0.0, 0));
        s.1 += e.amount;
        s.2 += 1;
    }
    let mut merchants: Vec<MerchantStat> = m_map
        .into_iter()
        .map(|(name, (category, t, n))| MerchantStat {
            name,
            category,
            total: r2(t),
            count: n,
            avg: r2(t / n as f64),
        })
        .collect();
    merchants.sort_by(|a, b| b.total.partial_cmp(&a.total).unwrap());

    // daily (full range, zero days included)
    let mut daily: Vec<DayStat> = (0..days)
        .map(|i| {
            let d = start + Duration::days(i as i64);
            DayStat {
                date: d.format("%Y-%m-%d").to_string(),
                weekday: d.weekday().num_days_from_monday(),
                total: 0.0,
                flex: 0.0,
                count: 0,
            }
        })
        .collect();
    let idx_of = |date: &str| -> usize {
        let d = NaiveDate::parse_from_str(date, "%Y-%m-%d").unwrap();
        (d - start).num_days() as usize
    };
    for e in &expenses {
        let d = &mut daily[idx_of(&e.date)];
        d.total += e.amount;
        if !is_fixed(&e.category) {
            d.flex += e.amount;
        }
        d.count += 1;
    }
    for d in &mut daily {
        d.total = r2(d.total);
        d.flex = r2(d.flex);
    }

    // weekday / hour / heatmap (flex only so rent does not drown the pattern)
    let mut weekday_totals = vec![0.0; 7];
    let mut weekday_counts = vec![0usize; 7];
    let mut hour_totals = vec![0.0; 24];
    let mut hour_counts = vec![0usize; 24];
    let mut heatmap = vec![vec![0.0; 24]; 7];
    for e in expenses.iter().filter(|e| !is_fixed(&e.category)) {
        weekday_totals[e.weekday as usize] += e.amount;
        weekday_counts[e.weekday as usize] += 1;
        hour_totals[e.hour as usize] += e.amount;
        hour_counts[e.hour as usize] += 1;
        heatmap[e.weekday as usize][e.hour as usize] += e.amount;
    }

    // weeks (7-day buckets from the first day)
    let n_weeks = (days + 6) / 7;
    let mut weeks: Vec<WeekStat> = (0..n_weeks)
        .map(|w| {
            let s = start + Duration::days((w * 7) as i64);
            let e = (s + Duration::days(6)).min(end);
            WeekStat {
                label: format!("{} – {}", s.format("%b %-d"), e.format("%b %-d")),
                total: 0.0,
                flex: 0.0,
                count: 0,
            }
        })
        .collect();
    for e in &expenses {
        let w = &mut weeks[idx_of(&e.date) / 7];
        w.total += e.amount;
        if !is_fixed(&e.category) {
            w.flex += e.amount;
        }
        w.count += 1;
    }

    // top expenses
    let mut top_expenses = expenses.clone();
    top_expenses.sort_by(|a, b| b.amount.partial_cmp(&a.amount).unwrap());
    top_expenses.truncate(8);

    // highlights
    let late: Vec<&Expense> = expenses.iter().filter(|e| e.hour < 5).collect();
    let small_th = 100.0;
    let small: Vec<&Expense> = expenses.iter().filter(|e| e.amount < small_th).collect();
    let sum_cat = |names: &[&str]| -> (f64, usize) {
        expenses
            .iter()
            .filter(|e| names.contains(&e.category.as_str()))
            .fold((0.0, 0), |a, e| (a.0 + e.amount, a.1 + 1))
    };
    let (qc_t, qc_n) = sum_cat(&["Quick Commerce"]);
    let (fd_t, fd_n) = sum_cat(&["Food Delivery"]);

    let no_spend_days = daily.iter().filter(|d| d.count == 0).count();
    let mut longest = 0;
    let mut cur = 0;
    for d in &daily {
        if d.count == 0 {
            cur += 1;
            longest = longest.max(cur);
        } else {
            cur = 0;
        }
    }
    let busiest = daily
        .iter()
        .max_by(|a, b| a.flex.partial_cmp(&b.flex).unwrap())
        .unwrap();
    let priciest_weekday = weekday_totals
        .iter()
        .enumerate()
        .max_by(|a, b| a.1.partial_cmp(b.1).unwrap())
        .map(|(i, _)| i as u32)
        .unwrap_or(0);
    let (mut wd_sum, mut wd_days, mut we_sum, mut we_days) = (0.0, 0usize, 0.0, 0usize);
    for d in &daily {
        if d.weekday >= 5 {
            we_sum += d.flex;
            we_days += 1;
        } else {
            wd_sum += d.flex;
            wd_days += 1;
        }
    }
    let peak_hour = hour_totals
        .iter()
        .enumerate()
        .max_by(|a, b| a.1.partial_cmp(b.1).unwrap())
        .map(|(i, _)| i as u32)
        .unwrap_or(0);
    let top_flex_category = categories
        .iter()
        .find(|c| !is_fixed(&c.name))
        .map(|c| c.name.clone())
        .unwrap_or_default();

    // purchases logged in the same minute (batch-logging) – a hint for "tracking in bursts"
    let mut minute_groups: HashMap<(String, String), usize> = HashMap::new();
    for e in &expenses {
        *minute_groups.entry((e.date.clone(), e.time.clone())).or_default() += 1;
    }
    let same_minute_batches = minute_groups.values().filter(|n| **n > 1).count();

    let highlights = Highlights {
        late_night_total: r2(late.iter().map(|e| e.amount).sum()),
        late_night_count: late.len(),
        small_ticket_count: small.len(),
        small_ticket_total: r2(small.iter().map(|e| e.amount).sum()),
        small_ticket_threshold: small_th,
        quick_commerce_total: r2(qc_t),
        quick_commerce_count: qc_n,
        delivery_total: r2(fd_t),
        delivery_count: fd_n,
        no_spend_days,
        longest_no_spend_streak: longest,
        busiest_day: busiest.date.clone(),
        busiest_day_total: busiest.flex,
        priciest_weekday,
        weekday_flex_per_day: r2(wd_sum / wd_days.max(1) as f64),
        weekend_flex_per_day: r2(we_sum / we_days.max(1) as f64),
        peak_hour,
        run_rate_month: r2(fixed_total + flex_total / days as f64 * 30.0),
        top_flex_category,
        same_minute_batches,
    };

    let unresolved: Vec<String> = {
        let mut seen = HashSet::new();
        expenses
            .iter()
            .filter(|e| e.category == "Other")
            .filter(|e| seen.insert(e.merchant.to_lowercase()))
            .map(|e| e.merchant.clone())
            .collect()
    };

    Ok(Analytics {
        period: Period {
            start: start.format("%Y-%m-%d").to_string(),
            end: end.format("%Y-%m-%d").to_string(),
            days,
        },
        total: r2(total),
        fixed_total: r2(fixed_total),
        flex_total: r2(flex_total),
        count,
        avg_per_day: r2(total / days as f64),
        flex_avg_per_day: r2(flex_total / days as f64),
        avg_txn: r2(total / count as f64),
        median_txn: r2(median_txn),
        max_txn: r2(max_txn),
        categories,
        merchants,
        daily,
        weekday_totals: weekday_totals.into_iter().map(r2).collect(),
        weekday_counts,
        hour_totals: hour_totals.into_iter().map(r2).collect(),
        hour_counts,
        heatmap: heatmap
            .into_iter()
            .map(|r| r.into_iter().map(r2).collect())
            .collect(),
        weeks: weeks
            .into_iter()
            .map(|mut w| {
                w.total = r2(w.total);
                w.flex = r2(w.flex);
                w
            })
            .collect(),
        top_expenses,
        highlights,
        expenses,
        unresolved,
        skipped_rows,
    })
}

/// Compact plain-text rendering of the analytics for LLM prompts.
pub fn compact_for_llm(a: &Analytics, currency: &str) -> String {
    use std::fmt::Write;
    let mut s = String::new();
    let _ = writeln!(
        s,
        "Period {} to {} ({} days). Currency {}.",
        a.period.start, a.period.end, a.period.days, currency
    );
    let _ = writeln!(
        s,
        "Total {:.0} over {} transactions. Fixed costs (rent) {:.0}; flexible spend {:.0} ({:.0}/day). Median transaction {:.0}, largest {:.0}.",
        a.total, a.count, a.fixed_total, a.flex_total, a.flex_avg_per_day, a.median_txn, a.max_txn
    );
    let _ = writeln!(s, "Categories (total, count):");
    for c in &a.categories {
        let _ = writeln!(s, "- {}: {:.0} ({} txns, {:.1}%)", c.name, c.total, c.count, c.share * 100.0);
    }
    let h = &a.highlights;
    let days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    let _ = writeln!(
        s,
        "Late-night (00:00-04:59) spend: {:.0} in {} txns. Purchases under {:.0}: {} txns totalling {:.0}. No-spend days: {} (longest streak {}). Busiest day {} ({:.0} flexible). Weekday flexible/day {:.0} vs weekend {:.0}. Priciest weekday {}. Peak hour {}:00. Run-rate for 30 days incl. rent: {:.0}.",
        h.late_night_total, h.late_night_count, h.small_ticket_threshold, h.small_ticket_count,
        h.small_ticket_total, h.no_spend_days, h.longest_no_spend_streak, h.busiest_day,
        h.busiest_day_total, h.weekday_flex_per_day, h.weekend_flex_per_day,
        days[h.priciest_weekday as usize], h.peak_hour, h.run_rate_month
    );
    let _ = writeln!(s, "Weekly flexible spend:");
    for w in &a.weeks {
        let _ = writeln!(s, "- {}: {:.0} ({} txns)", w.label, w.flex, w.count);
    }
    let _ = writeln!(s, "Top merchants:");
    for m in a.merchants.iter().take(10) {
        let _ = writeln!(s, "- {} [{}]: {:.0} ({}x, avg {:.0})", m.name, m.category, m.total, m.count, m.avg);
    }
    let _ = writeln!(s, "All transactions (date time amount merchant/category):");
    for e in &a.expenses {
        let _ = writeln!(s, "{} {} {:.0} {} / {}", e.date, e.time, e.amount, e.merchant, e.category);
    }
    s
}

// ───────────────────────────── tests ─────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE: &str = include_str!("../../ui/sample.csv");

    #[test]
    fn parses_sample_file() {
        let a = analyze(SAMPLE, &HashMap::new()).unwrap();
        assert_eq!(a.count, 108, "every data row should parse");
        assert_eq!(a.total, 30575.0);
        assert_eq!(a.flex_total, 19075.0);
        assert!(a.skipped_rows.is_empty(), "{:?}", a.skipped_rows);
        assert_eq!(a.period.start, "2026-11-01");
        assert_eq!(a.period.end, "2026-11-30");
        assert_eq!(a.period.days, 30);
        // rent is the single 11,500 expense
        assert_eq!(a.fixed_total, 11500.0);
        // totals reconcile with the sum of categories, merchants, days and weeks
        let cat: f64 = a.categories.iter().map(|c| c.total).sum();
        let mer: f64 = a.merchants.iter().map(|c| c.total).sum();
        let day: f64 = a.daily.iter().map(|c| c.total).sum();
        let wk: f64 = a.weeks.iter().map(|c| c.total).sum();
        for v in [cat, mer, day, wk] {
            assert!((v - a.total).abs() < 0.5, "{v} vs {}", a.total);
        }
        let hm: f64 = a.heatmap.iter().flatten().sum();
        assert!((hm - a.flex_total).abs() < 0.5);
    }

    #[test]
    fn parses_us_style_dates_and_midnight() {
        let a = analyze("amount,comment,commit_time\n10,tea,\"11/30/26, 12:05 AM\"\n20,tea,\"11/30/26, 12:05 PM\"\n", &HashMap::new()).unwrap();
        assert_eq!(a.expenses[0].hour, 0);
        assert_eq!(a.expenses[1].hour, 12);
        assert_eq!(a.expenses[0].date, "2026-11-30");
    }

    #[test]
    fn categorisation_rules() {
        assert_eq!(categorize("desi lane LIIT").1, "Eating Out");
        assert_eq!(categorize("the calcutta bar").1, "Nightlife");
        assert_eq!(categorize("business").1, "Other", "'bus' must not match inside 'business'");
        assert_eq!(categorize("swish").1, "Food Delivery");
        assert_eq!(categorize("").0, "Unlabeled");
        assert_eq!(categorize("apple music").1, "Subscriptions");
    }

    #[test]
    fn overrides_apply_only_to_unresolved() {
        let mut o = HashMap::new();
        o.insert("omega".to_string(), "Nightlife".to_string());
        o.insert("zepto".to_string(), "Health".to_string());
        let a = analyze(SAMPLE, &o).unwrap();
        let omega = a.expenses.iter().find(|e| e.merchant == "Omega").unwrap();
        assert_eq!(omega.category, "Nightlife");
        let z = a.expenses.iter().find(|e| e.merchant == "Zepto").unwrap();
        assert_eq!(z.category, "Quick Commerce");
    }

    #[test]
    fn bad_rows_are_reported_not_fatal() {
        let a = analyze("amount,comment,commit_time\nabc,x,\"11/1/26, 1:00 PM\"\n5,y,nonsense\n7,z,\"11/1/26, 1:00 PM\"\n", &HashMap::new()).unwrap();
        assert_eq!(a.count, 1);
        assert_eq!(a.skipped_rows.len(), 2);
    }

    #[test]
    fn empty_input_is_an_error() {
        assert!(analyze("amount,comment,commit_time\n", &HashMap::new()).is_err());
    }
}
