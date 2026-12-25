import { RULES, FOMC_DATES, CheckItem, Order } from './types'

/** 日付文字列（YYYY-MM-DD）が FOMC回避日かどうか */
export function isFomcDate(dateEst: string): boolean {
  const d = dateEst.slice(0, 10)
  return FOMC_DATES.includes(d)
}

/** DTE計算: エントリー日（EST）から満期日まで（満期は米国時間の第3金曜日の市場終了） */
export function calcDte(entryDateEst: string, expiry: string): number {
  const entry = new Date(entryDateEst + 'T00:00:00')
  const exp = new Date(expiry + 'T00:00:00')
  const diff = Math.round((exp.getTime() - entry.getTime()) / (1000 * 60 * 60 * 24))
  return diff
}

/** 最大損失 = (スプレッド幅 - クレジット) × 100 */
export function calcMaxLoss(spreadWidth: number, credit: number): number {
  return (spreadWidth - credit) * 100
}

/** 受け取りクレジット目標 = スプレッド幅 × 1/3 */
export function calcCreditTarget(spreadWidth: number): number {
  return spreadWidth * RULES.CREDIT_RATIO
}

/** 利益目標（50%） */
export function calcProfitTarget(credit: number, actualCredit?: number): number {
  const c = actualCredit ?? credit
  return c * 100 * RULES.TAKE_PROFIT_PCT
}

/** 200%ストップロス価格（クレジットの3倍） */
export function calcStopLossPrice(credit: number): number {
  return credit * 3
}

/** 21DTE決済日（満期から21日前） */
export function calc21DteDate(expiry: string): string {
  const exp = new Date(expiry + 'T00:00:00')
  exp.setDate(exp.getDate() - 21)
  return exp.toISOString().slice(0, 10)
}

/** 満期選択: 月末（第3金曜日）優先、なければ週満期（直近の最終金曜日） */
export function getMonthlyExpiry(year: number, month: number): string {
  // 第3金曜日
  const d = new Date(year, month - 1, 1)
  let fridays = 0
  while (true) {
    if (d.getDay() === 5) {
      fridays++
      if (fridays === 3) break
    }
    d.setDate(d.getDate() + 1)
  }
  return d.toISOString().slice(0, 10)
}

/** 指定日からDTE_MIN〜DTE_MAX範囲の満期候補（月末優先）を返す */
export function suggestExpiry(entryDateEst: string): string {
  const entry = new Date(entryDateEst + 'T00:00:00')
  const minDate = new Date(entry); minDate.setDate(minDate.getDate() + RULES.DTE_MIN)
  const maxDate = new Date(entry); maxDate.setDate(maxDate.getDate() + RULES.DTE_MAX)

  // 月末第3金曜を優先
  for (let m = 0; m <= 3; m++) {
    const y = minDate.getFullYear()
    const mo = minDate.getMonth() + 1 + m
    const year = y + Math.floor((mo - 1) / 12)
    const month = ((mo - 1) % 12) + 1
    const exp = getMonthlyExpiry(year, month)
    const expDate = new Date(exp + 'T00:00:00')
    if (expDate >= minDate && expDate <= maxDate) return exp
  }

  // 月末なければ週満期（金曜）を探す
  const d = new Date(minDate)
  while (d <= maxDate) {
    if (d.getDay() === 5) return d.toISOString().slice(0, 10)
    d.setDate(d.getDate() + 1)
  }
  return minDate.toISOString().slice(0, 10)
}

export interface CheckInput {
  entryDateEst: string
  expiry: string
  shortStrike: number
  longStrike: number
  delta: number
  credit: number
  vix: number
  sp500Ema: string
  shortBid?: number
  shortAsk?: number
  longBid?: number
  longAsk?: number
  useLiquidity: boolean
}

export function runChecks(input: CheckInput): CheckItem[] {
  const {
    entryDateEst, expiry, shortStrike, longStrike,
    delta, credit, vix, sp500Ema,
    shortBid, shortAsk, longBid, longAsk, useLiquidity,
  } = input

  const spreadWidth = shortStrike - longStrike
  const dte = calcDte(entryDateEst, expiry)
  const maxLoss = calcMaxLoss(spreadWidth, credit)
  const creditTarget = calcCreditTarget(spreadWidth)
  const maxAllowed = RULES.CAPITAL * RULES.MAX_LOSS_PCT  // $450

  const items: CheckItem[] = []

  // 1. スプレッド幅
  items.push({
    key: 'spread_width',
    label: 'スプレッド幅',
    status: Math.abs(spreadWidth - RULES.SPREAD_WIDTH) < 0.01 ? 'ok' : 'ng',
    detail: `幅 $${spreadWidth.toFixed(0)}（ルール: $${RULES.SPREAD_WIDTH}）`,
  })

  // 2. DTE
  const dteOk = dte >= RULES.DTE_MIN && dte <= RULES.DTE_MAX
  items.push({
    key: 'dte',
    label: 'エントリーDTE',
    status: dteOk ? 'ok' : 'ng',
    detail: `${dte}日（ルール: ${RULES.DTE_MIN}〜${RULES.DTE_MAX}）`,
  })

  // 3. デルタ
  const deltaOk = delta >= RULES.DELTA_MIN && delta <= RULES.DELTA_MAX
  items.push({
    key: 'delta',
    label: 'ショートデルタ',
    status: deltaOk ? 'ok' : 'ng',
    detail: `|δ| ${delta.toFixed(2)}（ルール: ${RULES.DELTA_MIN}〜${RULES.DELTA_MAX}）`,
  })

  // 4. VIX
  const vixInRange = vix >= RULES.VIX_MIN && vix <= RULES.VIX_MAX
  const vixBest = vix >= RULES.VIX_BEST_MIN && vix <= RULES.VIX_BEST_MAX
  items.push({
    key: 'vix',
    label: 'VIX',
    status: vixInRange ? 'ok' : vixBest ? 'ok' : 'ng',
    detail: vixInRange
      ? `${vix.toFixed(2)}（標準範囲 ${RULES.VIX_MIN}〜${RULES.VIX_MAX}）`
      : vixBest
        ? `${vix.toFixed(2)}（ベスト範囲 ${RULES.VIX_BEST_MIN}〜${RULES.VIX_BEST_MAX}）`
        : `${vix.toFixed(2)}（範囲外 ${RULES.VIX_MIN}〜${RULES.VIX_MAX}）`,
  })

  // 5. 受け取りクレジット
  const creditOk = credit >= creditTarget
  items.push({
    key: 'credit',
    label: '受け取りクレジット',
    status: creditOk ? 'ok' : 'warn',
    detail: `$${credit.toFixed(2)}（目標: $${creditTarget.toFixed(2)} = 幅/${3}）`,
  })

  // 6. 最大損失
  const maxLossOk = maxLoss <= maxAllowed
  items.push({
    key: 'max_loss',
    label: '最大損失',
    status: maxLossOk ? 'ok' : 'ng',
    detail: `$${maxLoss.toFixed(0)}（上限: $${maxAllowed.toFixed(0)}）`,
  })

  // 7. FOMC
  const fomc = isFomcDate(entryDateEst)
  items.push({
    key: 'fomc',
    label: 'FOMC回避',
    status: fomc ? 'ng' : 'ok',
    detail: fomc ? 'この日はFOMC発表日（エントリー見送り）' : 'FOMC発表日ではありません',
  })

  // 8. S&P500 vs 20EMA
  items.push({
    key: 'sp500_ema',
    label: 'S&P500 vs 20EMA',
    status: sp500Ema === 'above' ? 'ok' : sp500Ema === 'below' ? 'warn' : 'pending',
    detail: sp500Ema === 'above'
      ? '終値が20EMAの上（強気）'
      : sp500Ema === 'below'
        ? '終値が20EMAの下（注意）'
        : '未確認',
  })

  // 9. 流動性チェック（任意）
  if (useLiquidity) {
    const shortSpread = shortAsk != null && shortBid != null ? shortAsk - shortBid : null
    const longSpread = longAsk != null && longBid != null ? longAsk - longBid : null
    const shortMid = shortBid != null && shortAsk != null ? (shortBid + shortAsk) / 2 : null
    const longMid = longBid != null && longAsk != null ? (longBid + longAsk) / 2 : null

    const shortPct = shortMid != null && shortSpread != null && shortMid > 0 ? shortSpread / shortMid : null
    const longPct = longMid != null && longSpread != null && longMid > 0 ? longSpread / longMid : null

    const shortOk = shortPct != null ? shortPct <= 0.04 : null
    const longOk = longPct != null ? longPct <= 0.04 : null
    const allOk = shortOk === true && longOk === true

    items.push({
      key: 'liquidity',
      label: '流動性（板幅）',
      status: allOk ? 'ok' : shortOk === null && longOk === null ? 'pending' : 'warn',
      detail: shortPct != null
        ? `ショート板幅: ${(shortPct * 100).toFixed(1)}%、ロング板幅: ${longPct != null ? (longPct * 100).toFixed(1) + '%' : '—'}（目安4%以内）`
        : '板幅データ未入力',
    })
  }

  return items
}

/** 総合判定 */
export function overallVerdict(items: CheckItem[]): 'ok' | 'warn' | 'ng' | 'pending' {
  if (items.some(i => i.status === 'ng')) return 'ng'
  if (items.some(i => i.status === 'pending')) return 'pending'
  if (items.some(i => i.status === 'warn')) return 'warn'
  return 'ok'
}

/** 月の実現損益合計（手数料込み） */
export function calcMonthlyPnl(orders: Order[], yearMonth: string, mode: 'demo' | 'live' | 'all'): number {
  return orders
    .filter(o => {
      if (mode !== 'all' && o.mode !== mode) return false
      if (!o.exit_date_jst) return false
      return o.exit_date_jst.slice(0, 7) === yearMonth
    })
    .reduce((sum, o) => {
      const commission = o.commission ?? RULES.DEFAULT_COMMISSION
      return sum + (o.pnl ?? 0) - commission
    }, 0)
}

/** 連敗カウント（返済日の新しい順で計算） */
export function calcConsecutiveLosses(orders: Order[], mode: 'demo' | 'live' | 'all'): number {
  const closed = orders
    .filter(o => o.pnl != null && (mode === 'all' || o.mode === mode))
    .sort((a, b) => (b.exit_date_jst ?? '').localeCompare(a.exit_date_jst ?? ''))
  let count = 0
  for (const o of closed) {
    const commission = o.commission ?? RULES.DEFAULT_COMMISSION
    if ((o.pnl ?? 0) - commission < 0) count++
    else break
  }
  return count
}

/** JST ↔ EST 変換（JSTはEST+14h） */
export function jstToEst(jstDatetime: string): string {
  const d = new Date(jstDatetime.replace(' ', 'T') + ':00+09:00')
  return d.toLocaleString('sv-SE', { timeZone: 'America/New_York' }).slice(0, 16).replace('T', ' ')
}

export function estToJst(estDatetime: string): string {
  // EST/EDTを自動判定するため、America/New_YorkタイムゾーンとしてDateを作る
  const d = new Date(estDatetime.replace(' ', 'T') + ':00')
  // estDatetimeはローカルではなくAmerica/New_Yorkなので、Dateコンストラクタに渡す前にオフセット補正
  // 正確には Intl.DateTimeFormat を使う
  const offset = getESTOffset(d)
  const estMs = d.getTime() - offset * 60 * 1000
  const jst = new Date(estMs + 9 * 60 * 60 * 1000)
  return jst.toISOString().slice(0, 16).replace('T', ' ')
}

function getESTOffset(d: Date): number {
  // America/New_York のオフセット（分）を返す（ESTは-300、EDTは-240）
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    timeZoneName: 'short',
  })
  const parts = formatter.formatToParts(d)
  const tzName = parts.find(p => p.type === 'timeZoneName')?.value ?? 'EST'
  return tzName === 'EDT' ? -240 : -300
}

/** 今日の年月文字列（JST） */
export function todayYearMonth(): string {
  return new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Tokyo' }).slice(0, 7)
}

/** 表示用: YYYY-MM-DD → YYYY/MM/DD（曜日） */
export function formatDate(date: string, locale = 'ja-JP', tz?: string): string {
  const d = new Date(date + 'T12:00:00')
  return d.toLocaleDateString(locale, {
    timeZone: tz ?? 'Asia/Tokyo',
    year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short',
  })
}
