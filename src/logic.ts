import { RULES, FOMC_DATES } from './types'
import type { CheckItem, Order, OptionType } from './types'

/** ローカル日付を YYYY-MM-DD にする（toISOString はUTCになり日本では前日にずれる） */
function toYmd(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** エントリー日から days 日以内にある直近のFOMC日 */
export function fomcWithin(dateEst: string, days: number): string | undefined {
  return FOMC_DATES.find(f => {
    const diff = calcDte(dateEst.slice(0, 10), f)
    return diff >= 0 && diff <= days
  })
}

type Position = Pick<Order, 'spread_type' | 'long_strike'>

/** 以前の画面は、スプレッドも 'single'（ロング行使価格あり）として保存していた */
export function isSpread(o: Position): boolean {
  return o.spread_type === 'spread' || o.long_strike > 0
}

export function commissionOf(o: Position & { commission?: number | null }): number {
  return o.commission ?? (isSpread(o) ? RULES.SPREAD_COMMISSION : RULES.SINGLE_COMMISSION)
}

/** 返済時の損益（手数料前・ドル）。スプレッドは売り、シングルは買い */
export function calcPnl(
  o: Position & { credit: number; actual_credit?: number | null },
  exitPrice: number,
): number {
  const entry = o.actual_credit ?? o.credit
  const diff = isSpread(o) ? entry - exitPrice : exitPrice - entry
  return Math.round(diff * 10000) / 100
}

/**
 * ライン価格の手入力を解釈する。未入力は value なし。
 * 正の数で小数点以下2桁までのみ受け付ける。
 */
export function parseLinePrice(input: string): { value?: number; error?: string } {
  const s = input.trim()
  if (!s) return {}
  const value = Number(s)
  if (!/^\d+(\.\d{1,2})?$/.test(s) || !(value > 0) || !Number.isFinite(value)) {
    return { error: '0より大きい数値を、小数点以下2桁までで入力してください（例: 512.37）' }
  }
  return { value }
}

/** ExcelでもUTF-8で開けるようBOMを付け、値の中の " は二重にする */
export function toCsv(rows: unknown[][]): string {
  return '\uFEFF' + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n')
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
  return toYmd(exp)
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
  return toYmd(d)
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
    if (d.getDay() === 5) return toYmd(d)
    d.setDate(d.getDate() + 1)
  }
  return toYmd(minDate)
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
  shortOi?: number
  longOi?: number
}

export function runChecks(input: CheckInput): CheckItem[] {
  const {
    entryDateEst, expiry, shortStrike, longStrike,
    delta, credit, vix, sp500Ema,
    shortBid, shortAsk, longBid, longAsk, shortOi, longOi,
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
  const vixOk = vix >= RULES.VIX_MIN && vix <= RULES.VIX_MAX
  items.push({
    key: 'vix',
    label: 'VIX',
    status: vixOk ? 'ok' : 'ng',
    detail: `${vix.toFixed(2)}（ルール: ${RULES.VIX_MIN}〜${RULES.VIX_MAX}）`,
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
  const fomc = fomcWithin(entryDateEst, RULES.FOMC_BLACKOUT_SPREAD)
  items.push({
    key: 'fomc',
    label: 'FOMC回避',
    status: fomc ? 'ng' : 'ok',
    detail: fomc
      ? `FOMC（${fomc}）の${RULES.FOMC_BLACKOUT_SPREAD}日前以降は新規休止`
      : `${RULES.FOMC_BLACKOUT_SPREAD}日以内にFOMCはありません`,
  })

  // 8. S&P500 vs 20EMA
  items.push({
    key: 'sp500_ema',
    label: 'S&P500 vs 20EMA',
    status: sp500Ema === 'above' ? 'ok' : sp500Ema === 'below' ? 'ng' : 'pending',
    detail: sp500Ema === 'above'
      ? '終値が20EMAの上'
      : sp500Ema === 'below'
        ? '終値が20EMAの下（スプレッドは見送り）'
        : '未確認',
  })

  // 9. 流動性（週満期のみ）
  if (isWeeklyExpiry(expiry)) {
    const width = (bid?: number, ask?: number) =>
      bid != null && ask != null && bid + ask > 0 ? (ask - bid) / ((bid + ask) / 2) : null
    const legs = [
      { name: 'ショート', oi: shortOi, pct: width(shortBid, shortAsk) },
      { name: 'ロング', oi: longOi, pct: width(longBid, longAsk) },
    ]
    const ng = legs.some(l =>
      (l.oi != null && l.oi < RULES.OI_MIN) || (l.pct != null && l.pct > RULES.BOOK_WIDTH_MAX))
    const oiMissing = legs.some(l => l.oi == null)
    const widthMissing = legs.some(l => l.pct == null)
    items.push({
      key: 'liquidity',
      label: '流動性（週満期）',
      status: ng ? 'ng' : oiMissing ? 'pending' : widthMissing ? 'warn' : 'ok',
      detail: legs.map(l =>
        `${l.name} 建玉${l.oi ?? '—'}・板幅${l.pct == null ? '—' : (l.pct * 100).toFixed(1) + '%'}`,
      ).join('、') + `（建玉${RULES.OI_MIN}以上・板幅${RULES.BOOK_WIDTH_MAX * 100}%以内）`,
    })
  }

  return items
}

/** 月満期（第3金曜日）でなければ週満期 */
export function isWeeklyExpiry(expiry: string): boolean {
  const [y, m] = expiry.split('-').map(Number)
  return expiry !== getMonthlyExpiry(y, m)
}

/** ラインのすぐ外側の最初のストライク（XSPは$1刻み） */
export function strikeForLine(optionType: OptionType, line: number): number {
  return optionType === 'call' ? Math.floor(line) + 1 : Math.ceil(line) - 1
}

export interface SingleCheckInput {
  optionType: OptionType
  entryDateEst: string
  expiry: string
  strike: number
  linePrice?: number
  premium: number
  vix: number
  sp500Ema: string
  triggerConfirmed: boolean
}

export function runSingleChecks(input: SingleCheckInput): CheckItem[] {
  const { optionType, entryDateEst, expiry, strike, linePrice, vix, sp500Ema, triggerConfirmed } = input
  const isCall = optionType === 'call'
  const items: CheckItem[] = []

  // スプレッド条件（20EMAの上＋VIX 15〜20）を満たしていない時だけ行う
  const vixKnown = vix > 0
  const vixInRange = vix >= RULES.VIX_MIN && vix <= RULES.VIX_MAX
  const exec: CheckItem['status'] =
    sp500Ema === 'below' || (vixKnown && !vixInRange) ? 'ok'
      : sp500Ema === 'above' && vixKnown ? 'ng' : 'pending'
  items.push({
    key: 'exec',
    label: '実行条件（スプレッドができない相場）',
    status: exec,
    detail: exec === 'ok' ? 'スプレッド条件を満たしていません'
      : exec === 'ng' ? 'スプレッド条件を満たしています（シングルは見送り）'
        : '20EMAとVIXを確認してください',
  })

  const wanted = isCall ? 'above' : 'below'
  items.push({
    key: 'ema',
    label: '環境（日足20EMA）',
    status: sp500Ema === 'unknown' ? 'pending' : sp500Ema === wanted ? 'ok' : 'ng',
    detail: `${isCall ? 'コール' : 'プット'}は終値が20EMAの${isCall ? '上' : '下'}`,
  })

  items.push({
    key: 'trigger',
    label: 'トリガー（3分足）',
    status: triggerConfirmed ? 'ok' : 'pending',
    detail: isCall ? '直近の戻り高値の実体を終値で上抜け' : '直近の押し安値の実体を終値で下抜け',
  })

  const dte = calcDte(entryDateEst, expiry)
  items.push({
    key: 'dte',
    label: 'エントリーDTE',
    status: dte >= RULES.DTE_MIN && dte <= RULES.DTE_MAX ? 'ok' : 'ng',
    detail: `${dte}日（ルール: ${RULES.DTE_MIN}〜${RULES.DTE_MAX}）`,
  })

  const expected = linePrice != null ? strikeForLine(optionType, linePrice) : null
  items.push({
    key: 'strike',
    label: 'ストライク',
    status: expected == null ? 'pending' : strike === expected ? 'ok' : 'ng',
    detail: expected == null
      ? `${isCall ? '抵抗' : 'サポート'}ライン価格を入力してください`
      : `ラインのすぐ外側は ${expected}（入力 ${strike}）`,
  })

  const fomc = fomcWithin(entryDateEst, RULES.FOMC_BLACKOUT_SINGLE)
  items.push({
    key: 'fomc',
    label: 'FOMC回避',
    status: fomc ? 'ng' : 'ok',
    detail: fomc
      ? `${RULES.FOMC_BLACKOUT_SINGLE}日以内にFOMC（${fomc}）があります`
      : `${RULES.FOMC_BLACKOUT_SINGLE}日以内にFOMCはありません`,
  })

  return items
}

/** 同時保有1本・月次損失上限・連敗（シングルとスプレッドの合算、デモ／実は別） */
export function runProtectionChecks(orders: Order[], mode: 'demo' | 'live', yearMonth: string): CheckItem[] {
  const open = orders.some(o => o.mode === mode && !o.exit_date_jst)
  const monthPnl = calcMonthlyPnl(orders, yearMonth, mode)
  const limit = RULES.CAPITAL * RULES.MONTHLY_LOSS_LIMIT_PCT
  const losses = calcConsecutiveLosses(orders, mode)
  return [
    {
      key: 'one_position',
      label: '同時保有1本',
      status: open ? 'ng' : 'ok',
      detail: open ? '保有中のポジションがあります' : '保有中のポジションはありません',
    },
    {
      key: 'monthly_loss',
      label: '月の損失上限',
      status: monthPnl <= -limit ? 'ng' : 'ok',
      detail: `今月の実現損益 $${monthPnl.toFixed(2)}（上限 -$${limit}）`,
    },
    {
      key: 'consecutive',
      label: '連敗ストップ',
      status: losses >= RULES.CONSECUTIVE_LOSS_STOP ? 'ng' : 'ok',
      detail: `${losses}連敗（${RULES.CONSECUTIVE_LOSS_STOP}連敗で停止）`,
    },
  ]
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
      return sum + (o.pnl ?? 0) - commissionOf(o)
    }, 0)
}

/** 連敗カウント（返済日の新しい順で計算） */
export function calcConsecutiveLosses(orders: Order[], mode: 'demo' | 'live' | 'all'): number {
  const closed = orders
    .filter(o => o.pnl != null && (mode === 'all' || o.mode === mode))
    .sort((a, b) => (b.exit_date_jst ?? '').localeCompare(a.exit_date_jst ?? ''))
  let count = 0
  for (const o of closed) {
    if ((o.pnl ?? 0) - commissionOf(o) < 0) count++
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
  // 夏時間(-4)と標準時(-5)のうち、東部時間に戻して一致する方を使う
  const at = (offset: string) => new Date(estDatetime.replace(' ', 'T') + ':00' + offset)
  const edt = at('-04:00')
  const d = edt.toLocaleString('sv-SE', { timeZone: 'America/New_York' }).slice(0, 16) === estDatetime
    ? edt : at('-05:00')
  return d.toLocaleString('sv-SE', { timeZone: 'Asia/Tokyo' }).slice(0, 16)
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
