import { useState, useEffect, useCallback } from 'react'
import type { Mode, OptionType, VixData, Order } from '../types'
import { RULES } from '../types'
import {
  calcDte, calcMaxLoss, calcCreditTarget, calc21DteDate,
  suggestExpiry, runChecks, overallVerdict, jstToEst, estToJst,
  calcProfitTarget, calcStopLossPrice, formatDate,
} from '../logic'
import CheckList from './CheckList'

interface Props {
  vixData: VixData | null
  openOrder: Order | null  // 保有中の注文（同時1本制限）
  onEntry: (data: EntryData) => void
}

export interface EntryData {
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
}

export default function EntryForm({ vixData, openOrder, onEntry }: Props) {
  const [mode, setMode] = useState<Mode>('demo')
  const [optionType] = useState<OptionType>('put')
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
  const [sp500Ema, setSp500Ema] = useState<string>('above')
  const [shortBid, setShortBid] = useState<string>('')
  const [shortAsk, setShortAsk] = useState<string>('')
  const [longBid, setLongBid] = useState<string>('')
  const [longAsk, setLongAsk] = useState<string>('')
  const [useLiquidity, setUseLiquidity] = useState(false)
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

  // 計算値
  const shortS = parseFloat(shortStrike) || 0
  const longS = parseFloat(longStrike) || 0
  const creditN = parseFloat(credit) || 0
  const vixN = parseFloat(vixOverride) || 0
  const spreadWidth = shortS - longS

  const dte = entryDateEst && expiry ? calcDte(entryDateEst, expiry) : 0
  const maxLoss = calcMaxLoss(spreadWidth, creditN)
  const creditTarget = calcCreditTarget(spreadWidth)
  const date21dte = expiry ? calc21DteDate(expiry) : ''
  const profitTarget = calcProfitTarget(creditN, parseFloat(actualCredit) || undefined)
  const stopLossPrice = calcStopLossPrice(creditN)

  const checks = (entryDateEst && expiry && shortS && creditN && vixN)
    ? runChecks({
      entryDateEst,
      expiry,
      shortStrike: shortS,
      longStrike: longS,
      delta: parseFloat(delta) || 0,
      credit: creditN,
      vix: vixN,
      sp500Ema,
      shortBid: parseFloat(shortBid) || undefined,
      shortAsk: parseFloat(shortAsk) || undefined,
      longBid: parseFloat(longBid) || undefined,
      longAsk: parseFloat(longAsk) || undefined,
      useLiquidity,
    })
    : []

  const verdict = overallVerdict(checks)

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

  const handleEntry = () => {
    if (!entryDateJst || !entryDateEst || !expiry || !shortS || !longS || !creditN) {
      alert('必須項目を入力してください')
      return
    }
    if (openOrder && !confirm('すでに保有中のポジションがあります。続けますか？')) return

    onEntry({
      mode,
      option_type: optionType,
      entry_date_jst: `${entryDateJst} ${entryTimeJst}`,
      entry_date_est: `${entryDateEst} ${entryTimeEst}`,
      expiry,
      short_strike: shortS,
      long_strike: longS,
      delta: parseFloat(delta) || 0,
      credit: creditN,
      vix: vixN,
      dte,
      max_loss: maxLoss,
      verdict: verdictLabel[verdict],
      sp500_vs_20ema: sp500Ema,
      short_bid: parseFloat(shortBid) || undefined,
      short_ask: parseFloat(shortAsk) || undefined,
      long_bid: parseFloat(longBid) || undefined,
      long_ask: parseFloat(longAsk) || undefined,
      actual_credit: parseFloat(actualCredit) || undefined,
      commission: parseFloat(commission) || undefined,
      memo: memo || undefined,
    })
  }

  return (
    <div className="flex gap-6">
      {/* 左: 入力フォーム */}
      <div className="flex-1 min-w-0 space-y-4">
        {/* 候補スプレッドの入力 */}
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <h3 className="text-sm font-semibold text-gray-700 mb-4">候補スプレッドの入力</h3>

          {/* スプレッドタイプ（固定: シングル） */}
          <div className="mb-4">
            <div className="flex gap-2 mb-2">
              <button className="flex-1 py-2 rounded-lg bg-teal-600 text-white text-sm font-medium">
                スプレッド
              </button>
            </div>
            <div className="text-xs text-gray-500 text-center">シングル（コール／フット買い）</div>
          </div>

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
              <label className="text-xs font-medium text-gray-600 block mb-1">ショートの行使価格</label>
              <input type="number" value={shortStrike} onChange={e => setShortStrike(e.target.value)}
                placeholder="例: 700"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
            </div>
          </div>

          {/* ロング・デルタ */}
          <div className="grid grid-cols-2 gap-3 mb-3">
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
          </div>

          {/* クレジット・VIX */}
          <div className="grid grid-cols-2 gap-3 mb-3">
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">クレジット（1株あたり）</label>
              <input type="number" step="0.01" value={credit} onChange={e => setCredit(e.target.value)}
                placeholder="例: 1.24"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
              <div className="text-xs text-gray-400 mt-1">中値付近の指値の目安。受け取る金額は×100</div>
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
              <option value="above">終値が20EMAの上</option>
              <option value="below">終値が20EMAの下</option>
              <option value="unknown">未確認</option>
            </select>
          </div>

          {/* 流動性（任意） */}
          <div className="mb-4">
            <label className="flex items-center gap-2 text-xs text-gray-600 cursor-pointer mb-2">
              <input type="checkbox" checked={useLiquidity} onChange={e => setUseLiquidity(e.target.checked)} />
              流動性（遅満期を使うとき）bid/askも入力する（任意）
            </label>
            {useLiquidity && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-gray-500 block mb-1">ショートの建玉 bid / ask</label>
                  <div className="flex gap-1">
                    <input type="number" step="0.01" value={shortBid} onChange={e => setShortBid(e.target.value)}
                      placeholder="bid" className="flex-1 border border-gray-300 rounded px-2 py-1 text-sm" />
                    <input type="number" step="0.01" value={shortAsk} onChange={e => setShortAsk(e.target.value)}
                      placeholder="ask" className="flex-1 border border-gray-300 rounded px-2 py-1 text-sm" />
                  </div>
                </div>
                <div>
                  <label className="text-xs text-gray-500 block mb-1">ロングの建玉 bid / ask</label>
                  <div className="flex gap-1">
                    <input type="number" step="0.01" value={longBid} onChange={e => setLongBid(e.target.value)}
                      placeholder="bid" className="flex-1 border border-gray-300 rounded px-2 py-1 text-sm" />
                    <input type="number" step="0.01" value={longAsk} onChange={e => setLongAsk(e.target.value)}
                      placeholder="ask" className="flex-1 border border-gray-300 rounded px-2 py-1 text-sm" />
                  </div>
                </div>
              </div>
            )}
          </div>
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
              <label className="text-xs font-medium text-gray-600 block mb-1">実際の約定クレジット（任意）</label>
              <input type="number" step="0.01" value={actualCredit} onChange={e => setActualCredit(e.target.value)}
                placeholder={creditN ? creditN.toFixed(2) : ''}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
              <div className="text-xs text-gray-400 mt-1">未入力なら上のクレジットで記録します</div>
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">建ての手数料（任意）</label>
              <input type="number" step="0.01" value={commission} onChange={e => setCommission(e.target.value)}
                placeholder="4.46"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
              <div className="text-xs text-gray-400 mt-1">未入力なら概算$4.46で損益を計算します</div>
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
              DTE {dte}日 ・ 最大損失 ${maxLoss.toFixed(0)} ・ 利率 {creditN && maxLoss > 0 ? (creditN * 100 / maxLoss).toFixed(2) : '—'}
            </div>
          )}
        </div>

        {/* 主要数値 */}
        {spreadWidth > 0 && creditN > 0 && (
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
                {creditN > 0 ? ((creditN * 100 - RULES.DEFAULT_COMMISSION) / (creditN * 100) * 100).toFixed(1) : '—'}%
              </div>
              <div className="text-xs text-gray-400">往復 ${RULES.DEFAULT_COMMISSION} で計算</div>
            </div>
          </div>
        )}

        {/* 残りDTE */}
        {date21dte && (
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
