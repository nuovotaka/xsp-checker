import { useState, useEffect, useCallback } from 'react'
import type { Mode, OptionType, VixData, Order, CheckItem } from '../types'
import { RULES } from '../types'
import {
  calcDte, calcMaxLoss, calcCreditTarget, calc21DteDate,
  suggestExpiry, runChecks, overallVerdict, jstToEst, estToJst,
  calcProfitTarget, calcStopLossPrice, formatDate, parseLinePrice,
  runSingleChecks, runProtectionChecks, strikeForLine, isWeeklyExpiry,
  calcMonthlyPnl, todayYearMonth,
} from '../logic'
import CheckList from './CheckList'
import { notify, ask } from '../dialog'

interface Props {
  vixData: VixData | null
  orders: Order[]
  onEntry: (data: EntryData, checks: CheckItem[]) => void
}

export interface EntryData {
  spread_type: 'single' | 'spread'
  mode: Mode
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
  sp500_vs_20ema: string
  short_bid?: number
  short_ask?: number
  long_bid?: number
  long_ask?: number
  actual_credit?: number
  commission?: number
  memo?: string
  support_price?: number
  resistance_price?: number
}

export default function EntryForm({ vixData, orders, onEntry }: Props) {
  const [strategy, setStrategy] = useState<'spread' | 'single'>('spread')
  const [triggerConfirmed, setTriggerConfirmed] = useState(false)
  const [shortOi, setShortOi] = useState('')
  const [longOi, setLongOi] = useState('')
  const [mode, setMode] = useState<Mode>('demo')
  const [optionType, setOptionType] = useState<OptionType>('put')
  const [supportPrice, setSupportPrice] = useState('')
  const [resistancePrice, setResistancePrice] = useState('')
  const [tzMode, setTzMode] = useState<'JST' | 'EST'>('JST')
  const [entryDateJst, setEntryDateJst] = useState('')
  const [entryTimeJst, setEntryTimeJst] = useState('00:00')
  const [entryDateEst, setEntryDateEst] = useState('')
  const [entryTimeEst, setEntryTimeEst] = useState('')
  const [expiry, setExpiry] = useState('')
  const [shortStrike, setShortStrike] = useState<string>('')
  const [longStrike, setLongStrike] = useState<string>('')
  const [autoLong, setAutoLong] = useState(true)
  const [delta, setDelta] = useState<string>('0.28')
  const [credit, setCredit] = useState<string>('')
  const [vixOverride, setVixOverride] = useState<string>('')
  const [sp500Ema, setSp500Ema] = useState<string>('unknown')
  const [shortBid, setShortBid] = useState<string>('')
  const [shortAsk, setShortAsk] = useState<string>('')
  const [longBid, setLongBid] = useState<string>('')
  const [longAsk, setLongAsk] = useState<string>('')
  const [actualCredit, setActualCredit] = useState<string>('')
  const [commission, setCommission] = useState<string>('')
  const [memo, setMemo] = useState<string>('')

  // 今日の日付をセット
  useEffect(() => {
    const nowJst = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Tokyo' })
    setEntryDateJst(nowJst.slice(0, 10))
    const nowEst = new Date().toLocaleString('sv-SE', { timeZone: 'America/New_York' })
    setEntryDateEst(nowEst.slice(0, 10))
    setEntryTimeEst(nowEst.slice(11, 16))
    setEntryTimeJst(nowJst.slice(11, 16))
  }, [])

  // VIXの自動セット
  useEffect(() => {
    if (vixData?.value != null && vixOverride === '') {
      setVixOverride(vixData.value.toFixed(2))
    }
  }, [vixData])

  // JST ↔ EST 同期
  const syncJstToEst = useCallback(() => {
    if (!entryDateJst || !entryTimeJst) return
    const est = jstToEst(`${entryDateJst} ${entryTimeJst}`)
    setEntryDateEst(est.slice(0, 10))
    setEntryTimeEst(est.slice(11, 16))
  }, [entryDateJst, entryTimeJst])

  const syncEstToJst = useCallback(() => {
    if (!entryDateEst || !entryTimeEst) return
    const jst = estToJst(`${entryDateEst} ${entryTimeEst}`)
    setEntryDateJst(jst.slice(0, 10))
    setEntryTimeJst(jst.slice(11, 16))
  }, [entryDateEst, entryTimeEst])

  useEffect(() => { if (tzMode === 'JST') syncJstToEst() }, [entryDateJst, entryTimeJst])
  useEffect(() => { if (tzMode === 'EST') syncEstToJst() }, [entryDateEst, entryTimeEst])

  // ロング自動計算
  useEffect(() => {
    if (autoLong && shortStrike) {
      const s = parseFloat(shortStrike)
      if (!isNaN(s)) setLongStrike((s - RULES.SPREAD_WIDTH).toString())
    }
  }, [shortStrike, autoLong])

  // 満期サジェスト
  useEffect(() => {
    if (entryDateEst) {
      const suggested = suggestExpiry(entryDateEst)
      setExpiry(prev => prev || suggested)
    }
  }, [entryDateEst])

  const isSingle = strategy === 'single'
  const isCall = isSingle && optionType === 'call'
  const lineLabel = isCall ? '抵抗ライン価格' : 'サポートライン価格'
  const linePriceInput = isCall ? resistancePrice : supportPrice
  const setLinePriceInput = isCall ? setResistancePrice : setSupportPrice
  const linePrice = parseLinePrice(linePriceInput)

  // 計算値（シングルの credit は支払うプレミアム、shortStrike は買うストライク）
  const shortS = parseFloat(shortStrike) || 0
  const longS = isSingle ? 0 : parseFloat(longStrike) || 0
  const creditN = parseFloat(credit) || 0
  const vixN = parseFloat(vixOverride) || 0
  const spreadWidth = shortS - longS

  const dte = entryDateEst && expiry ? calcDte(entryDateEst, expiry) : 0
  const maxLoss = isSingle ? creditN * 100 : calcMaxLoss(spreadWidth, creditN)
  const creditTarget = calcCreditTarget(spreadWidth)
  const date21dte = expiry ? calc21DteDate(expiry) : ''
  const profitTarget = calcProfitTarget(creditN, parseFloat(actualCredit) || undefined)
  const stopLossPrice = calcStopLossPrice(creditN)
  const weekly = !!expiry && isWeeklyExpiry(expiry)
  const optionalNumber = (v: string) => v === '' ? undefined : Number(v)

  const ready = entryDateEst && expiry && shortS && creditN && (isSingle || vixN)
  const ruleChecks = !ready ? []
    : isSingle
      ? runSingleChecks({
        optionType, entryDateEst, expiry, strike: shortS, linePrice: linePrice.value,
        premium: creditN, vix: vixN, sp500Ema, triggerConfirmed,
      })
      : runChecks({
        entryDateEst,
        expiry,
        shortStrike: shortS,
        longStrike: longS,
        delta: parseFloat(delta) || 0,
        credit: creditN,
        vix: vixN,
        sp500Ema,
        shortBid: optionalNumber(shortBid),
        shortAsk: optionalNumber(shortAsk),
        longBid: optionalNumber(longBid),
        longAsk: optionalNumber(longAsk),
        shortOi: optionalNumber(shortOi),
        longOi: optionalNumber(longOi),
      })
  const yearMonth = todayYearMonth()
  const checks = ready ? [...ruleChecks, ...runProtectionChecks(orders, mode, yearMonth)] : []

  const verdict = overallVerdict(checks)
  const openOrder = orders.find(o => o.mode === mode && !o.exit_date_jst)

  // 月の損失上限に届くシングルの売却価格（参考表示）
  const lossRoom = RULES.CAPITAL * RULES.MONTHLY_LOSS_LIMIT_PCT + calcMonthlyPnl(orders, yearMonth, mode)
  const limitPrice = creditN - (lossRoom - RULES.SINGLE_COMMISSION) / 100

  const switchStrategy = (next: 'spread' | 'single') => {
    if (next === strategy) return
    setStrategy(next)
    setShortStrike(''); setLongStrike(''); setCredit(''); setActualCredit(''); setAutoLong(true)
  }

  const verdictLabel: Record<string, string> = {
    ok: 'エントリー可',
    warn: '注意（要確認）',
    ng: '見送り',
    pending: '入力待ち',
  }
  const verdictColor: Record<string, string> = {
    ok: 'bg-teal-600 text-white',
    warn: 'bg-yellow-500 text-white',
    ng: 'bg-red-600 text-white',
    pending: 'bg-gray-400 text-white',
  }

  const handleEntry = async () => {
    if (!entryDateJst || !entryDateEst || !expiry || !shortS || (!isSingle && !longS) || !creditN) {
      notify('必須項目を入力してください')
      return
    }
    if (isSingle && linePrice.error) {
      notify(`${lineLabel}: ${linePrice.error}`)
      return
    }
    if (openOrder && !await ask('すでに保有中のポジションがあります。続けますか？', '続ける')) return

    onEntry({
      spread_type: strategy,
      mode,
      option_type: isSingle ? optionType : 'put',
      entry_date_jst: `${entryDateJst} ${entryTimeJst}`,
      entry_date_est: `${entryDateEst} ${entryTimeEst}`,
      expiry,
      short_strike: shortS,
      long_strike: longS,
      delta: isSingle ? 0 : parseFloat(delta) || 0,
      credit: creditN,
      vix: vixN,
      dte,
      max_loss: maxLoss,
      verdict: verdictLabel[verdict],
      sp500_vs_20ema: sp500Ema,
      short_bid: isSingle ? undefined : optionalNumber(shortBid),
      short_ask: isSingle ? undefined : optionalNumber(shortAsk),
      long_bid: isSingle ? undefined : optionalNumber(longBid),
      long_ask: isSingle ? undefined : optionalNumber(longAsk),
      actual_credit: parseFloat(actualCredit) || undefined,
      commission: optionalNumber(commission),
      memo: memo || undefined,
      support_price: isSingle && !isCall ? linePrice.value : undefined,
      resistance_price: isCall ? linePrice.value : undefined,
    }, checks)
  }

  return (
    <div className="flex gap-6">
      {/* 左: 入力フォーム */}
      <div className="flex-1 min-w-0 space-y-4">
        {/* 候補スプレッドの入力 */}
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <h3 className="text-sm font-semibold text-gray-700 mb-4">候補の入力</h3>

          {/* 戦略 */}
          <div className="mb-4">
            <div className="flex gap-2 mb-2">
              {(['spread', 'single'] as const).map(s => (
                <button key={s} onClick={() => switchStrategy(s)} aria-pressed={strategy === s}
                  className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${strategy === s ? 'bg-teal-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
                  {s === 'spread' ? 'スプレッド' : 'シングル'}
                </button>
              ))}
            </div>
            <div className="text-xs text-gray-500 text-center">
              {isSingle ? 'コール／プット買い・1枚' : 'ブル・プット・スプレッド（プット売り）・1枚'}
            </div>
          </div>

          {/* 取引方向（シングルのみ） */}
          {isSingle && (
            <div className="mb-4">
              <label className="text-xs font-medium text-gray-600 block mb-2">取引方向</label>
              <div className="flex gap-2">
                {(['put', 'call'] as const).map(t => (
                  <button key={t} onClick={() => setOptionType(t)} aria-pressed={optionType === t}
                    className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${optionType === t ? 'bg-teal-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
                    {t === 'put' ? 'プット買い' : 'コール買い'}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* オプション価格のディレイ警告 */}
          <div className="flex items-center gap-2 bg-yellow-50 border border-yellow-200 rounded-lg px-3 py-2 mb-4">
            <span className="text-yellow-600 text-sm">⚠</span>
            <span className="text-xs text-yellow-700">オプション価格のディレイ（遅延）に注意</span>
          </div>

          {/* エントリー日時 */}
          <div className="mb-4">
            <label className="text-xs font-medium text-gray-600 block mb-2">エントリー日時</label>
            <div className="flex gap-2 mb-2">
              <button
                onClick={() => setTzMode('JST')}
                className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${tzMode === 'JST' ? 'bg-teal-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
              >
                日本時間
              </button>
              <button
                onClick={() => setTzMode('EST')}
                className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${tzMode === 'EST' ? 'bg-teal-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
              >
                米国東部時間
              </button>
            </div>
            {tzMode === 'JST' ? (
              <div className="flex gap-2">
                <input type="date" value={entryDateJst} onChange={e => setEntryDateJst(e.target.value)}
                  className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm" />
                <input type="time" value={entryTimeJst} onChange={e => setEntryTimeJst(e.target.value)}
                  className="w-28 border border-gray-300 rounded-lg px-3 py-2 text-sm" />
              </div>
            ) : (
              <div className="flex gap-2">
                <input type="date" value={entryDateEst} onChange={e => setEntryDateEst(e.target.value)}
                  className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm" />
                <input type="time" value={entryTimeEst} onChange={e => setEntryTimeEst(e.target.value)}
                  className="w-28 border border-gray-300 rounded-lg px-3 py-2 text-sm" />
              </div>
            )}
            <div className="text-xs text-gray-400 mt-1">
              日本時間 {entryDateJst} {entryTimeJst} ／ 米国東部時間 {entryDateEst} {entryTimeEst}
            </div>
          </div>

          {/* 満期日・ショートの行使価格 */}
          <div className="grid grid-cols-2 gap-3 mb-3">
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">満期日</label>
              <input type="date" value={expiry} onChange={e => setExpiry(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
              <div className="text-xs text-gray-400 mt-1">月満期（第3金曜日）を優先</div>
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">{isSingle ? 'ストライク' : 'ショートの行使価格'}</label>
              <input type="number" value={shortStrike} onChange={e => setShortStrike(e.target.value)}
                placeholder="例: 700"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
              {isSingle && linePrice.value != null && (
                <button onClick={() => setShortStrike(String(strikeForLine(optionType, linePrice.value!)))}
                  className="text-xs text-teal-600 hover:underline mt-1">
                  ラインのすぐ外側（{strikeForLine(optionType, linePrice.value)}）を入力
                </button>
              )}
            </div>
          </div>

          {/* ロング・デルタ */}
          {!isSingle && <div className="grid grid-cols-2 gap-3 mb-3">
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">ロングの行使価格</label>
              <input type="number" value={longStrike} onChange={e => { setLongStrike(e.target.value); setAutoLong(false) }}
                placeholder="695"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
              <label className="flex items-center gap-1 text-xs text-gray-500 mt-1 cursor-pointer">
                <input type="checkbox" checked={autoLong} onChange={e => setAutoLong(e.target.checked)} />
                ロングは自動で入れる（ショートの$5下）
              </label>
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">ショート |デルタ|（0.25〜0.35）</label>
              <input type="number" step="0.01" min="0" max="1" value={delta} onChange={e => setDelta(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
            </div>
          </div>}

          {/* サポート／抵抗ライン（シングルのみ・手入力・任意） */}
          {isSingle && <div className="mb-3">
            <label htmlFor="line-price" className="text-xs font-medium text-gray-600 block mb-1">{lineLabel}（USD・任意）</label>
            <input id="line-price" type="text" inputMode="decimal" value={linePriceInput}
              onChange={e => setLinePriceInput(e.target.value)}
              placeholder="例: 512.37"
              aria-invalid={!!linePrice.error}
              className={`w-full border rounded-lg px-3 py-2 text-sm ${linePrice.error ? 'border-red-500' : 'border-gray-300'}`} />
            <div className={`text-xs mt-1 ${linePrice.error ? 'text-red-600' : 'text-gray-400'}`}>
              {linePrice.error ?? 'ご自身で判断した価格を記録します'}
            </div>
            <label className="flex items-center gap-2 text-xs text-gray-600 cursor-pointer mt-2">
              <input type="checkbox" checked={triggerConfirmed} onChange={e => setTriggerConfirmed(e.target.checked)} />
              3分足のトリガーを確認した
            </label>
          </div>}

          {/* クレジット・VIX */}
          <div className="grid grid-cols-2 gap-3 mb-3">
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">{isSingle ? '支払いプレミアム（1株あたり）' : 'クレジット（1株あたり）'}</label>
              <input type="number" step="0.01" value={credit} onChange={e => setCredit(e.target.value)}
                placeholder="例: 1.24"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
              <div className="text-xs text-gray-400 mt-1">{isSingle ? '支払う金額は×100' : '中値付近の指値の目安。受け取る金額は×100'}</div>
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">VIX（当日の値）</label>
              <input type="number" step="0.01" value={vixOverride} onChange={e => setVixOverride(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
              {vixData?.value != null && (
                <button onClick={() => setVixOverride(vixData.value!.toFixed(2))}
                  className="text-xs text-teal-600 hover:underline mt-1">
                  現在のVIX（{vixData.value.toFixed(2)}）を入力
                </button>
              )}
            </div>
          </div>

          {/* S&P500 vs 20EMA */}
          <div className="mb-3">
            <label className="text-xs font-medium text-gray-600 block mb-1">S&amp;P500と20EMA（日足）</label>
            <select value={sp500Ema} onChange={e => setSp500Ema(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm">
              <option value="unknown">未確認</option>
              <option value="above">終値が20EMAの上</option>
              <option value="below">終値が20EMAの下</option>
            </select>
          </div>

          {/* 流動性（スプレッドの週満期のみ） */}
          {!isSingle && weekly && (
            <div className="mb-4">
              <div className="text-xs text-gray-600 mb-2">週満期のため、各レッグの建玉と板幅を確認します</div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-gray-500 block mb-1">ショートの bid / ask・建玉</label>
                  <div className="flex gap-1">
                    <input type="number" step="0.01" value={shortBid} onChange={e => setShortBid(e.target.value)}
                      placeholder="bid" className="flex-1 min-w-0 border border-gray-300 rounded px-2 py-1 text-sm" />
                    <input type="number" step="0.01" value={shortAsk} onChange={e => setShortAsk(e.target.value)}
                      placeholder="ask" className="flex-1 min-w-0 border border-gray-300 rounded px-2 py-1 text-sm" />
                  </div>
                  <input type="number" min="0" step="1" value={shortOi} onChange={e => setShortOi(e.target.value)}
                    placeholder="建玉" className="w-full border border-gray-300 rounded px-2 py-1 text-sm mt-1" />
                </div>
                <div>
                  <label className="text-xs text-gray-500 block mb-1">ロングの bid / ask・建玉</label>
                  <div className="flex gap-1">
                    <input type="number" step="0.01" value={longBid} onChange={e => setLongBid(e.target.value)}
                      placeholder="bid" className="flex-1 min-w-0 border border-gray-300 rounded px-2 py-1 text-sm" />
                    <input type="number" step="0.01" value={longAsk} onChange={e => setLongAsk(e.target.value)}
                      placeholder="ask" className="flex-1 min-w-0 border border-gray-300 rounded px-2 py-1 text-sm" />
                  </div>
                  <input type="number" min="0" step="1" value={longOi} onChange={e => setLongOi(e.target.value)}
                    placeholder="建玉" className="w-full border border-gray-300 rounded px-2 py-1 text-sm mt-1" />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* エントリー／返済処理 */}
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <h3 className="text-sm font-semibold text-gray-700 mb-4">エントリー／返済処理</h3>
          <div className="flex gap-2 mb-4">
            <button onClick={() => setMode('demo')}
              className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${mode === 'demo' ? 'bg-teal-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
              デモ
            </button>
            <button onClick={() => setMode('live')}
              className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${mode === 'live' ? 'bg-teal-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
              実トレード
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3 mb-3">
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">{isSingle ? '実際の約定プレミアム（任意）' : '実際の約定クレジット（任意）'}</label>
              <input type="number" step="0.01" value={actualCredit} onChange={e => setActualCredit(e.target.value)}
                placeholder={creditN ? creditN.toFixed(2) : ''}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
              <div className="text-xs text-gray-400 mt-1">未入力なら上の価格で記録します</div>
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">往復の手数料（任意）</label>
              <input type="number" step="0.01" value={commission} onChange={e => setCommission(e.target.value)}
                placeholder={(isSingle ? RULES.SINGLE_COMMISSION : RULES.SPREAD_COMMISSION).toFixed(2)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
              <div className="text-xs text-gray-400 mt-1">未入力なら概算${isSingle ? RULES.SINGLE_COMMISSION : RULES.SPREAD_COMMISSION}で損益を計算します</div>
            </div>
          </div>
          <div className="mb-4">
            <label className="text-xs font-medium text-gray-600 block mb-1">メモ（任意）</label>
            <input type="text" value={memo} onChange={e => setMemo(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
          </div>
          <button
            onClick={handleEntry}
            className="w-full py-3 bg-teal-600 hover:bg-teal-700 text-white font-semibold rounded-xl text-sm transition-colors"
          >
            エントリー（記録する）
          </button>
        </div>
      </div>

      {/* 右: 判定パネル */}
      <div className="w-80 flex-shrink-0 space-y-4">
        {/* 総合判定バナー */}
        <div className={`rounded-xl px-5 py-4 ${verdictColor[verdict]} text-center`}>
          <div className="text-lg font-bold">{verdictLabel[verdict]}</div>
          {spreadWidth > 0 && (
            <div className="text-sm mt-1 opacity-90">
              DTE {dte}日 ・ 最大損失 ${maxLoss.toFixed(0)}
            </div>
          )}
        </div>

        {/* 主要数値 */}
        {isSingle && creditN > 0 && (
          <div className="bg-white rounded-xl border border-gray-200 p-4 text-sm space-y-2">
            <div>
              <div className="text-xs text-gray-500">支払うプレミアム（最大損失）</div>
              <div className="text-2xl font-bold">${maxLoss.toFixed(0)}</div>
            </div>
            <div>
              <div className="text-xs text-gray-500">月の損失上限に届く売却価格（参考）</div>
              <div className="text-lg font-bold">
                {lossRoom <= 0 ? '上限に到達済み'
                  : limitPrice > 0 ? `${limitPrice.toFixed(2)}（-${((creditN - limitPrice) / creditN * 100).toFixed(0)}%）`
                    : '全額を失っても届きません'}
              </div>
            </div>
            <div className="text-xs text-gray-500">手仕舞い: 3分足20EMAを終値で逆向きに抜けたら次の足</div>
          </div>
        )}
        {!isSingle && spreadWidth > 0 && creditN > 0 && (
          <div className="bg-white rounded-xl border border-gray-200 p-4 grid grid-cols-2 gap-3 text-sm">
            <div>
              <div className="text-xs text-gray-500">エントリー時DTE</div>
              <div className="text-2xl font-bold">{dte}日</div>
              <div className="text-xs text-gray-400">ルール: {RULES.DTE_MIN}〜{RULES.DTE_MAX}日</div>
            </div>
            <div>
              <div className="text-xs text-gray-500">21DTE決済日</div>
              <div className="text-lg font-bold">{date21dte ? formatDate(date21dte) : '—'}</div>
            </div>
            <div>
              <div className="text-xs text-gray-500">最大損失</div>
              <div className="text-2xl font-bold">${maxLoss.toFixed(0)}</div>
              <div className="text-xs text-gray-400">資金$3,000の{(maxLoss / RULES.CAPITAL * 100).toFixed(1)}%</div>
            </div>
            <div>
              <div className="text-xs text-gray-500">受け取るクレジット</div>
              <div className="text-2xl font-bold">${(creditN * 100).toFixed(0)}</div>
              <div className="text-xs text-gray-400">目標 ${(creditTarget * 100).toFixed(0)}（幅/3）、あと${((creditN - creditTarget) * 100).toFixed(0)}</div>
            </div>
            <div>
              <div className="text-xs text-gray-500">利益目標（50%）</div>
              <div className="text-xl font-bold">${profitTarget.toFixed(0)}</div>
            </div>
            <div>
              <div className="text-xs text-gray-500">200%ストップ（目安）</div>
              <div className="text-xl font-bold">{stopLossPrice.toFixed(2)}</div>
              <div className="text-xs text-gray-400">買い戻し価格 × クレジットの3倍</div>
            </div>
            <div>
              <div className="text-xs text-gray-500">手数料＋クレジット</div>
              <div className="text-xl font-bold">
                {creditN > 0 ? ((creditN * 100 - RULES.SPREAD_COMMISSION) / (creditN * 100) * 100).toFixed(1) : '—'}%
              </div>
              <div className="text-xs text-gray-400">往復 ${RULES.SPREAD_COMMISSION} で計算</div>
            </div>
          </div>
        )}

        {/* 残りDTE */}
        {!isSingle && date21dte && (
          <div className="bg-white rounded-xl border border-gray-200 p-4 text-sm">
            <div className="text-xs text-gray-500 mb-2">エントリー後の残りDTE</div>
            <div className="flex items-baseline gap-3">
              <div>
                <div className="text-xs text-gray-400">残りDTE</div>
                <div className="text-3xl font-bold">{dte}日</div>
              </div>
              <div className="text-xs text-gray-500">
                21DTE決済日まで あと{dte - 21}日
              </div>
            </div>
          </div>
        )}

        {/* チェックリスト */}
        {checks.length > 0 && <CheckList items={checks} />}
      </div>
    </div>
  )
}
