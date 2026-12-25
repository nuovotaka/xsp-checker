use anyhow::Result;
use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize)]
pub struct FearGreedResult {
    pub value: Option<i64>,
    pub rating: Option<String>,
    #[serde(rename = "previousClose")]
    pub previous_close: Option<i64>,
    #[serde(rename = "oneWeekAgo")]
    pub one_week_ago: Option<i64>,
    #[serde(rename = "oneMonthAgo")]
    pub one_month_ago: Option<i64>,
    #[serde(rename = "oneYearAgo")]
    pub one_year_ago: Option<i64>,
    #[serde(rename = "asOf")]
    pub as_of: Option<String>,
    pub error: Option<String>,
}

#[derive(Deserialize)]
struct CnnResponse {
    fear_and_greed: Option<FearAndGreed>,
}

#[derive(Deserialize)]
struct FearAndGreed {
    score: Option<f64>,
    rating: Option<String>,
    timestamp: Option<String>,
    previous_close: Option<f64>,
    previous_1_week: Option<f64>,
    previous_1_month: Option<f64>,
    previous_1_year: Option<f64>,
}

pub async fn fetch_fear_greed(client: &reqwest::Client) -> FearGreedResult {
    match fetch_fear_greed_inner(client).await {
        Ok(r) => r,
        Err(e) => FearGreedResult {
            value: None,
            rating: None,
            previous_close: None,
            one_week_ago: None,
            one_month_ago: None,
            one_year_ago: None,
            as_of: None,
            error: Some(e.to_string()),
        },
    }
}

async fn fetch_fear_greed_inner(client: &reqwest::Client) -> Result<FearGreedResult> {
    let url = "https://production.dataviz.cnn.io/index/fearandgreed/graphdata";

    let res = client
        .get(url)
        .header(
            "User-Agent",
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) \
             AppleWebKit/537.36 (KHTML, like Gecko) \
             Chrome/120.0.0.0 Safari/537.36",
        )
        .header("Referer", "https://edition.cnn.com/markets/fear-and-greed")
        .header("Accept", "application/json, text/plain, */*")
        .header("Accept-Language", "en-US,en;q=0.9")
        .header("Origin", "https://edition.cnn.com")
        .send()
        .await?;

    let status = res.status();
    if !status.is_success() {
        return Ok(FearGreedResult {
            value: None,
            rating: None,
            previous_close: None,
            one_week_ago: None,
            one_month_ago: None,
            one_year_ago: None,
            as_of: None,
            error: Some(format!("HTTP {status}")),
        });
    }

    let body: CnnResponse = res.json().await?;
    let Some(fg) = body.fear_and_greed else {
        return Ok(FearGreedResult {
            value: None,
            rating: None,
            previous_close: None,
            one_week_ago: None,
            one_month_ago: None,
            one_year_ago: None,
            as_of: None,
            error: Some("No data".into()),
        });
    };

    // タイムスタンプ: ISO8601文字列 → "YYYY/MM/DD HH:MM" (EST近似)
    let as_of = fg.timestamp.as_deref().and_then(|ts| {
        // "2026-12-24T23:59:00Z" 形式を想定
        // EST = UTC-5、表示用なのでUTC-5で近似
        let dt = chrono::DateTime::parse_from_rfc3339(ts).ok()?;
        let est = dt.with_timezone(&chrono::FixedOffset::west_opt(5 * 3600)?);
        Some(est.format("%Y/%m/%d %H:%M").to_string())
    });

    Ok(FearGreedResult {
        value: fg.score.map(|v| v.round() as i64),
        rating: fg.rating,
        previous_close: fg.previous_close.map(|v| v.round() as i64),
        one_week_ago: fg.previous_1_week.map(|v| v.round() as i64),
        one_month_ago: fg.previous_1_month.map(|v| v.round() as i64),
        one_year_ago: fg.previous_1_year.map(|v| v.round() as i64),
        as_of,
        error: None,
    })
}
