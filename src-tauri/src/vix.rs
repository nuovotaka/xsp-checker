use anyhow::Result;
use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize)]
pub struct VixResult {
    pub value: Option<f64>,
    #[serde(rename = "asOf")]
    pub as_of: Option<String>,
    pub error: Option<String>,
}

#[derive(Deserialize)]
struct YfResponse {
    chart: Option<YfChart>,
}

#[derive(Deserialize)]
struct YfChart {
    result: Option<Vec<YfResult>>,
}

#[derive(Deserialize)]
struct YfResult {
    meta: Option<YfMeta>,
}

#[derive(Deserialize)]
struct YfMeta {
    #[serde(rename = "regularMarketPrice")]
    regular_market_price: Option<f64>,
    #[serde(rename = "regularMarketTime")]
    regular_market_time: Option<i64>,
}

pub async fn fetch_vix(client: &reqwest::Client) -> VixResult {
    match fetch_vix_inner(client).await {
        Ok(r) => r,
        Err(e) => VixResult {
            value: None,
            as_of: None,
            error: Some(e.to_string()),
        },
    }
}

async fn fetch_vix_inner(client: &reqwest::Client) -> Result<VixResult> {
    let url = "https://query1.finance.yahoo.com/v8/finance/chart/%5EVIX?interval=1d&range=5d";

    let res = client
        .get(url)
        .header("User-Agent", "Mozilla/5.0")
        .send()
        .await?;

    let status = res.status();
    if !status.is_success() {
        return Ok(VixResult {
            value: None,
            as_of: None,
            error: Some(format!("HTTP {status}")),
        });
    }

    let body: YfResponse = res.json().await?;
    let meta = body
        .chart
        .and_then(|c| c.result)
        .and_then(|r| r.into_iter().next())
        .and_then(|r| r.meta);

    let Some(meta) = meta else {
        return Ok(VixResult {
            value: None,
            as_of: None,
            error: Some("No data".into()),
        });
    };

    let as_of = meta.regular_market_time.map(|ts| {
        // Unix timestamp → 米国東部時間の日付文字列
        // chrono-tzを避けてシンプルにUTCオフセット固定で近似
        // EST=-5h, EDT=-4h: 夏時間判定は省略し表示用途なのでUTC-5で統一
        let utc_secs = ts - (5 * 3600);
        let days = utc_secs / 86400;
        // 1970-01-01からの日数で曜日計算（0=木曜）
        let weekday_idx = ((days + 4) % 7) as usize;
        let weekdays = ["日", "月", "火", "水", "木", "金", "土"];
        let wd = weekdays[weekday_idx];

        // 年月日の計算
        let (y, m, d) = days_to_ymd(days);
        format!("{y}/{m:02}/{d:02}（{wd}）")
    });

    Ok(VixResult {
        value: meta.regular_market_price,
        as_of,
        error: None,
    })
}

/// Unix days (from 1970-01-01) → (year, month, day)
fn days_to_ymd(days: i64) -> (i64, i64, i64) {
    // アルゴリズム: https://howardhinnant.github.io/date_algorithms.html
    let z = days + 719468;
    let era = if z >= 0 { z } else { z - 146096 } / 146097;
    let doe = z - era * 146097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if m <= 2 { y + 1 } else { y };
    (y, m, d)
}
