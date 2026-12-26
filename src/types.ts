export type Mode = 'demo' | 'live'
export type OptionType = 'put' | 'call'
export type TimeZone = 'JST' | 'EST'
export type Sp500Ema = 'above' | 'below' | 'unknown'

export interface Order {
  id: number
  mode: Mode
  spread_type: 'single' | 'spread'
  option_type: OptionType
  entry_date_jst: string
  entry_date_est: string
  expiry: string
  short_strike: number
  long_strike: number
  delta: number
  credit: number
  vix: number
  dte: number
  max_loss: number
  verdict: string
  sp500_vs_20ema?: string
  short_bid?: number
  short_ask?: number
  long_bid?: number
  long_ask?: number
  actual_credit?: number
  commission?: number
  memo?: string
  exit_date_jst?: string
  exit_date_est?: string
  exit_price?: number
  exit_memo?: string
  pnl?: number
  created_at: string
  support_price?: number | null     // プット: ユーザーが判断したサポートライン（USD）
  resistance_price?: number | null  // コール: ユーザーが判断した抵抗ライン（USD）
}

export interface VixData {
  value: number | null
  asOf: string | null
  error?: string
}

export interface FearGreedData {
  value: number | null
  rating: string | null
  previousClose: number | null
  oneWeekAgo: number | null
  oneMonthAgo: number | null
  oneYearAgo: number | null
  asOf: string | null
  error?: string
}

export interface CheckItem {
  key: string
  label: string
  status: 'ok' | 'warn' | 'ng' | 'pending'
  detail: string
}

// ルール定数
export const RULES = {
  SPREAD_WIDTH: 5,
  DTE_MIN: 45,
  DTE_MAX: 65,
  DELTA_MIN: 0.25,
  DELTA_MAX: 0.35,
  VIX_MIN: 15,
  VIX_MAX: 20,
  VIX_BEST_MIN: 18,
  VIX_BEST_MAX: 25,
  CAPITAL: 3000,
  MAX_LOSS_PCT: 0.15,         // 15% = $450
  MONTHLY_LOSS_LIMIT_PCT: 0.10, // 10% = $300
  CREDIT_RATIO: 1 / 3,        // スプレッド幅の1/3
  TAKE_PROFIT_PCT: 0.50,      // 利益50%で決済
  DTE_EXIT: 21,
  CONSECUTIVE_LOSS_STOP: 3,
  SPREAD_COMMISSION: 8.92,    // 1スプレッド往復 (概算)
  SINGLE_COMMISSION: 4.36,    // シングル1枚往復 (概算)
  FOMC_BLACKOUT_SPREAD: 25,   // FOMCの25日前から新規休止
  FOMC_BLACKOUT_SINGLE: 7,
  OI_MIN: 100,                // 週満期の各レッグ建玉
  BOOK_WIDTH_MAX: 0.04,       // 週満期の各レッグ板幅（中値比）
} as const

// FOMC回避日（米国東部時間の日付）
export const FOMC_DATES: string[] = [
  '2027-01-27',
  '2027-03-17',
  '2027-04-28',
  '2027-06-09',
  '2027-07-28',
  '2027-09-15',
  '2027-10-26',
  '2027-10-27',
  '2027-11-17',
  '2028-01-26',
]

export const RATING_LABELS: Record<string, string> = {
  'Extreme Fear': '極度の恐怖',
  'Fear': '恐怖',
  'Neutral': '中立',
  'Greed': '貪欲',
  'Extreme Greed': '極度の貪欲',
}
