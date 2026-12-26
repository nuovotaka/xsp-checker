import { useState } from 'react'
import type { Order } from '../types'
import { RULES } from '../types'
import { calcMonthlyPnl, calcConsecutiveLosses, todayYearMonth, formatDate, calcPnl, commissionOf, isSpread } from '../logic'
import { notify, ask } from '../dialog'

interface Props {
  orders: Order[]
  mode: 'demo' | 'live'
  onDelete: (id: number) => void
  onExit: (order: Order) => void
}

export default function OrderHistory({ orders, mode, onDelete, onExit }: Props) {
  const [showExitForm, setShowExitForm] = useState<number | null>(null)
  const [exitPrice, setExitPrice] = useState('')
  const [exitDateJst, setExitDateJst] = useState('')
  const [exitTimeJst, setExitTimeJst] = useState('')
  const [exitMemo, setExitMemo] = useState('')

  const ym = todayYearMonth()
  const monthPnl = calcMonthlyPnl(orders, ym, mode)
  const monthLossLimit = RULES.CAPITAL * RULES.MONTHLY_LOSS_LIMIT_PCT
  const monthLossRemaining = monthLossLimit + monthPnl  // monthPnlが負なら減る
  const consecutive = calcConsecutiveLosses(orders, mode)

  const monthStopped = monthLossRemaining <= 0
  const consecutiveStopped = consecutive >= RULES.CONSECUTIVE_LOSS_STOP

  const filteredOrders = orders.filter(o => o.mode === mode)
  const closedOrders = filteredOrders.filter(o => o.exit_date_jst)
  const totalPnl = closedOrders.reduce((sum, o) => {
    return sum + (o.pnl ?? 0) - commissionOf(o)
  }, 0)

  function handleExitSubmit(order: Order) {
    if (!exitPrice || !exitDateJst) { notify('返済価格と日付を入力してください'); return }
    const price = parseFloat(exitPrice)
    if (!(price >= 0)) { notify('返済価格は0以上で入力してください'); return }
    const pnl = calcPnl(order, price)
    onExit({
      ...order,
      exit_date_jst: `${exitDateJst} ${exitTimeJst}`,
      exit_date_est: '',
      exit_price: price,
      exit_memo: exitMemo,
      pnl,
    })
    setShowExitForm(null)
    setExitPrice(''); setExitDateJst(''); setExitTimeJst(''); setExitMemo('')
  }

  function downloadCsv() {
    const headers = ['ID', 'モード', '種別', 'エントリー日(JST)', 'エントリー日(EST)', '満期',
      'ショート', 'ロング', 'デルタ', 'クレジット', 'VIX', 'DTE', '最大損失', '判定',
      '返済日', '返済価格', '損益（手数料前）', '手数料', '純損益', 'メモ',
      'サポートライン', '抵抗ライン', '戦略']
    const rows = filteredOrders.map(o => [
      o.id, o.mode, o.option_type,
      o.entry_date_jst, o.entry_date_est, o.expiry,
      o.short_strike, isSpread(o) ? o.long_strike : '', o.delta, o.credit, o.vix, o.dte, o.max_loss, o.verdict,
      o.exit_date_jst ?? '', o.exit_price ?? '',
      o.pnl ?? '', commissionOf(o),
      o.pnl != null ? (o.pnl - commissionOf(o)).toFixed(2) : '',
      o.memo ?? '',
      o.support_price?.toFixed(2) ?? '', o.resistance_price?.toFixed(2) ?? '',
      isSpread(o) ? 'スプレッド' : 'シングル',
    ])
    const csv = [headers, ...rows].map(r => r.map(v => `"${v}"`).join(',')).join('\n')
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = `xsp_orders_${ym}.csv`; a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-4">
      {/* 資産を守るルール */}
      <div className="bg-white rounded-xl border border-gray-200 p-5">
        <h3 className="text-sm font-semibold text-gray-700 mb-4">
          資産を守るルール <span className="text-xs font-normal text-gray-400">{mode === 'demo' ? 'デモの状態' : '実トレードの状態'}</span>
        </h3>
        <div className="grid grid-cols-3 gap-4 mb-4">
          <div>
            <div className="text-xs text-gray-500 mb-1">{ym.replace('-', '年')}月の実現損益</div>
            <div className={`text-2xl font-bold ${monthPnl >= 0 ? 'text-green-600' : 'text-red-600'}`}>
              {monthPnl >= 0 ? '+' : ''}{monthPnl.toFixed(2)}
            </div>
            <div className="text-xs text-gray-400">{ym.replace('-', '年')}月に返済済みの合計（手数料込み）</div>
          </div>
          <div>
            <div className="text-xs text-gray-500 mb-1">月の損失上限（-${monthLossLimit}）までの残り</div>
            <div className={`text-2xl font-bold ${monthLossRemaining > 0 ? 'text-gray-800' : 'text-red-600'}`}>
              ${Math.max(0, monthLossRemaining).toFixed(2)}
            </div>
            <div className="text-xs text-gray-400">あとこの金額まで負けるとその月は停止します</div>
          </div>
          <div>
            <div className="text-xs text-gray-500 mb-1">現在の連敗数</div>
            <div className={`text-2xl font-bold ${consecutive >= 2 ? 'text-orange-600' : 'text-gray-800'}`}>
              {consecutive}連敗
            </div>
            <div className="text-xs text-gray-400">3連敗で新規停止（再開は手動）</div>
          </div>
        </div>
        <div className="flex gap-3">
          <StatusBadge
            stopped={monthStopped}
            label={`月の損失上限ストップ（${ym.replace('-', '年')}月の損失は上限-$${monthLossLimit}に${monthStopped ? '達しました' : '達していません'}）`}
          />
          <StatusBadge
            stopped={consecutiveStopped}
            label={`連敗ストップ（現在${consecutive}連敗）`}
          />
        </div>
      </div>

      {/* 注文履歴 */}
      <div className="bg-white rounded-xl border border-gray-200 p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-gray-700">注文履歴</h3>
          <div className="flex items-center gap-3">
            <button onClick={downloadCsv}
              className="text-xs border border-gray-300 hover:border-gray-400 rounded-lg px-3 py-1.5 transition-colors">
              CSVダウンロード
            </button>
            <span className="text-xs text-gray-500">
              返済済み {closedOrders.length}件 ・ 合計損益{' '}
              <span className={totalPnl >= 0 ? 'text-green-600 font-semibold' : 'text-red-600 font-semibold'}>
                {totalPnl >= 0 ? '+' : ''}{totalPnl.toFixed(2)}
              </span>
              （手数料は未入力分を概算で計算）
            </span>
          </div>
        </div>

        <div className="space-y-3">
          {filteredOrders.length === 0 && (
            <div className="text-sm text-gray-400 text-center py-8">注文履歴はありません</div>
          )}
          {filteredOrders.map(order => (
            <OrderCard
              key={order.id}
              order={order}
              onDelete={onDelete}
              onExit={() => {
                setShowExitForm(order.id)
                const now = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Tokyo' })
                setExitDateJst(now.slice(0, 10))
                setExitTimeJst(now.slice(11, 16))
              }}
              showExitForm={showExitForm === order.id}
              exitPrice={exitPrice}
              exitDateJst={exitDateJst}
              exitTimeJst={exitTimeJst}
              exitMemo={exitMemo}
              onExitPriceChange={setExitPrice}
              onExitDateChange={setExitDateJst}
              onExitTimeChange={setExitTimeJst}
              onExitMemoChange={setExitMemo}
              onExitSubmit={() => handleExitSubmit(order)}
              onExitCancel={() => setShowExitForm(null)}
            />
          ))}
        </div>
      </div>
    </div>
  )
}

function StatusBadge({ stopped, label }: { stopped: boolean; label: string }) {
  return (
    <div className={`flex items-center gap-2 text-xs rounded-lg px-3 py-2 ${stopped ? 'bg-red-50 text-red-700' : 'bg-gray-50 text-gray-600'}`}>
      <span>{stopped ? '🔴 停止中' : '🟢 停止なし'}</span>
      <span>{label}</span>
    </div>
  )
}

interface CardProps {
  order: Order
  onDelete: (id: number) => void
  onExit: () => void
  showExitForm: boolean
  exitPrice: string
  exitDateJst: string
  exitTimeJst: string
  exitMemo: string
  onExitPriceChange: (v: string) => void
  onExitDateChange: (v: string) => void
  onExitTimeChange: (v: string) => void
  onExitMemoChange: (v: string) => void
  onExitSubmit: () => void
  onExitCancel: () => void
}

function OrderCard({
  order, onDelete, onExit, showExitForm,
  exitPrice, exitDateJst, exitTimeJst, exitMemo,
  onExitPriceChange, onExitDateChange, onExitTimeChange, onExitMemoChange,
  onExitSubmit, onExitCancel,
}: CardProps) {
  const isClosed = !!order.exit_date_jst
  const commission = commissionOf(order)
  const spread = isSpread(order)
  const pnlNet = isClosed ? (order.pnl ?? 0) - commission : null

  const strikeLabel = spread
    ? `プット売り ${order.short_strike}/${order.long_strike}`
    : `${order.option_type === 'put' ? 'プット' : 'コール'}買い ${order.short_strike}`

  return (
    <div className={`border rounded-xl p-4 ${isClosed ? 'border-gray-200 bg-gray-50' : 'border-teal-200 bg-teal-50'}`}>
      <div className="flex items-start justify-between mb-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className={`text-xs rounded-full px-2 py-0.5 font-medium ${isClosed ? 'bg-gray-200 text-gray-600' : 'bg-teal-100 text-teal-700'}`}>
            {isClosed ? '返済済み' : '保有中'}
          </span>
          <span className={`text-xs rounded-full px-2 py-0.5 ${order.mode === 'demo' ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700'}`}>
            {order.mode === 'demo' ? 'デモ' : '実トレード'}
          </span>
          <span className="text-xs bg-gray-100 text-gray-600 rounded-full px-2 py-0.5">{spread ? 'スプレッド' : 'シングル'}</span>
          <span className="text-sm font-semibold">{strikeLabel}</span>
        </div>
        {pnlNet != null && (
          <span className={`text-sm font-bold ${pnlNet >= 0 ? 'text-green-600' : 'text-red-600'}`}>
            {pnlNet >= 0 ? '+' : ''}{pnlNet.toFixed(2)}
          </span>
        )}
      </div>

      <div className="text-xs text-gray-500 space-y-1">
        <div>
          {order.entry_date_jst}（日本時間）／{order.entry_date_est}（米国東部時間） エントリー ・
          {spread ? '受取クレジット' : '支払いプレミアム'} {(order.actual_credit ?? order.credit).toFixed(2)} ・
          満期 {formatDate(order.expiry)} ・ 記録時の判定: {order.verdict}
        </div>
        {order.support_price != null && <div>サポートライン価格 ${order.support_price.toFixed(2)}</div>}
        {order.resistance_price != null && <div>抵抗ライン価格 ${order.resistance_price.toFixed(2)}</div>}
        {isClosed && (
          <div>
            {order.exit_date_jst}（日本時間） 返済 ・ {spread ? '買い戻し価格' : '売却価格'} {order.exit_price}
            {order.exit_memo && ` ・ ${order.exit_memo}`}
          </div>
        )}
      </div>

      {!isClosed && !showExitForm && (
        <button
          onClick={onExit}
          className="mt-3 text-xs bg-teal-600 hover:bg-teal-700 text-white rounded-lg px-3 py-1.5 transition-colors"
        >
          返済を記録する
        </button>
      )}

      {showExitForm && (
        <div className="mt-3 bg-white border border-gray-200 rounded-lg p-3 space-y-2">
          <div className="text-xs font-medium text-gray-700">返済記録</div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="text-xs text-gray-500 block mb-1">返済日（JST）</label>
              <input type="date" value={exitDateJst} onChange={e => onExitDateChange(e.target.value)}
                className="w-full border border-gray-300 rounded px-2 py-1 text-xs" />
            </div>
            <div>
              <label className="text-xs text-gray-500 block mb-1">時刻</label>
              <input type="time" value={exitTimeJst} onChange={e => onExitTimeChange(e.target.value)}
                className="w-full border border-gray-300 rounded px-2 py-1 text-xs" />
            </div>
            <div>
              <label className="text-xs text-gray-500 block mb-1">{spread ? '買い戻し価格（1株）' : '売却価格（1株）'}</label>
              <input type="number" step="0.01" value={exitPrice} onChange={e => onExitPriceChange(e.target.value)}
                placeholder="例: 0.62"
                className="w-full border border-gray-300 rounded px-2 py-1 text-xs" />
            </div>
          </div>
          <div>
            <label className="text-xs text-gray-500 block mb-1">返済メモ（任意）</label>
            <input type="text" value={exitMemo} onChange={e => onExitMemoChange(e.target.value)}
              className="w-full border border-gray-300 rounded px-2 py-1 text-xs" />
          </div>
          <div className="flex gap-2">
            <button onClick={onExitSubmit}
              className="flex-1 bg-teal-600 hover:bg-teal-700 text-white text-xs rounded-lg py-1.5 transition-colors">
              記録する
            </button>
            <button onClick={onExitCancel}
              className="text-xs text-gray-500 hover:text-gray-700 border border-gray-300 rounded-lg px-3 py-1.5">
              キャンセル
            </button>
          </div>
        </div>
      )}

      <div className="mt-2 flex justify-end">
        <button
          onClick={async () => { if (await ask('この記録を削除しますか？', '削除する')) onDelete(order.id) }}
          className="text-xs text-gray-400 hover:text-red-500 transition-colors"
        >
          この記録を削除
        </button>
      </div>
    </div>
  )
}
