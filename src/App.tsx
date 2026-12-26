import { useState, useEffect, useCallback } from 'react'
import type { VixData, FearGreedData, Order, Mode, CheckItem } from './types'
import { getOrders, saveOrder, deleteOrder, updateOrderExit, fetchVix, fetchFearGreed, syncVault } from './api'
import FearGreedGauge from './components/FearGreedGauge'
import VixGauge from './components/VixGauge'
import EntryForm from './components/EntryForm'
import type { EntryData } from './components/EntryForm'
import OrderHistory from './components/OrderHistory'
import { isSpread } from './logic'
import { notify } from './dialog'
import RulesPanel from './components/RulesPanel'

type Tab = 'check' | 'history' | 'rules'

export default function App() {
  const [tab, setTab] = useState<Tab>('check')
  const [orders, setOrders] = useState<Order[]>([])
  const [viewMode, setViewMode] = useState<Mode>('demo')
  const [vixData, setVixData] = useState<VixData | null>(null)
  const [vixLoading, setVixLoading] = useState(false)
  const [fearGreedData, setFearGreedData] = useState<FearGreedData | null>(null)
  const [fearGreedLoading, setFearGreedLoading] = useState(false)

  // 現在時刻
  const [nowJst, setNowJst] = useState(new Date())
  useEffect(() => {
    const timer = setInterval(() => setNowJst(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])

  // 注文履歴ロード
  useEffect(() => {
    getOrders().then(setOrders).catch(console.error)
  }, [])

  // VIX取得
  const loadVix = useCallback(async () => {
    setVixLoading(true)
    try {
      const data = await fetchVix()
      setVixData(data)
    } finally {
      setVixLoading(false)
    }
  }, [])

  // 恐怖貪欲指数取得
  const loadFearGreed = useCallback(async () => {
    setFearGreedLoading(true)
    try {
      const data = await fetchFearGreed()
      setFearGreedData(data)
    } finally {
      setFearGreedLoading(false)
    }
  }, [])

  // 起動時に自動取得
  useEffect(() => {
    loadVix()
    loadFearGreed()
  }, [])

  // 保有中注文（同時1本制限）
  const openOrders = orders.filter(o => !o.exit_date_jst)
  const openOrder = openOrders.length > 0 ? openOrders[0] : null

  // vaultへの保存。失敗してもアプリの記録は残っている
  async function saveNote(order: Order, done: string, checks?: CheckItem[]) {
    try {
      const path = await syncVault(order, checks)
      notify(path ? `${done}\nObsidianに保存しました` : done)
    } catch (e) {
      notify(`${done}\nただしObsidianへの保存に失敗しました: ${e}`)
    }
  }

  // エントリー処理
  async function handleEntry(data: EntryData, checks: CheckItem[]) {
    try {
      const saved = await saveOrder(data)
      setOrders(prev => [saved, ...prev])
      setTab('history')
      await saveNote(saved, 'エントリーを記録しました', checks)
    } catch (e) {
      notify(`記録に失敗しました: ${e}`)
    }
  }

  // 削除
  async function handleDelete(id: number) {
    try {
      await deleteOrder(id)
      setOrders(prev => prev.filter(o => o.id !== id))
    } catch (e) {
      notify(`削除に失敗しました: ${e}`)
    }
  }

  // 返済
  async function handleExit(order: Order) {
    if (!order.exit_date_jst || order.exit_price == null) return
    try {
      const updated = await updateOrderExit(order.id, {
        exit_date_jst: order.exit_date_jst,
        exit_date_est: order.exit_date_est ?? '',
        exit_price: order.exit_price,
        exit_memo: order.exit_memo,
        pnl: order.pnl ?? 0,
      })
      setOrders(prev => prev.map(o => o.id === updated.id ? updated : o))
      await saveNote(updated, '返済を記録しました')
    } catch (e) {
      notify(`返済の記録に失敗しました: ${e}`)
      setOrders(await getOrders())
    }
  }

  const jstStr = nowJst.toLocaleString('ja-JP', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric', month: '2-digit', day: '2-digit',
    weekday: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit',
  })
  const estStr = nowJst.toLocaleString('en-US', {
    timeZone: 'America/New_York',
    month: '2-digit', day: '2-digit', weekday: 'short',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hour12: false,
  })

  return (
    <div className="min-h-screen bg-gray-50">
      {/* タイトルバー */}
      <div className="bg-white border-b border-gray-200 px-4 py-2 flex items-center gap-3">
        <span className="text-sm font-medium text-gray-700">XSPエントリールールチェック</span>
      </div>

      {/* 保有中バナー */}
      {openOrder && (
        <div className="flex items-center justify-between px-6 py-3 bg-teal-700 text-white">
          <div className="font-semibold text-sm">
            保有中（{openOrder.mode === 'demo' ? 'デモ' : '実トレード'}） {isSpread(openOrder) ? 'スプレッド' : 'シングル'}
          </div>
          <div className="text-sm">
            満期 {openOrder.expiry} ・ 最大損失 ${openOrder.max_loss.toFixed(0)}
          </div>
        </div>
      )}

      {/* 時刻表示 */}
      <div className="bg-white border-b border-gray-100 px-6 py-3 grid grid-cols-2 gap-4">
        <div>
          <div className="text-xs text-gray-500 mb-1">日本時間（JST）</div>
          <div className="text-xl font-semibold">{jstStr}</div>
        </div>
        <div>
          <div className="text-xs text-gray-500 mb-1">米国東部時間</div>
          <div className="text-xl font-semibold">{estStr} GMT-5</div>
        </div>
      </div>

      {/* タブ */}
      <div className="bg-white border-b border-gray-200 px-6">
        <div className="flex gap-0">
          {([
            { key: 'check', label: 'エントリーチェック' },
            { key: 'history', label: `注文履歴（${orders.length}件）` },
            { key: 'rules', label: 'ルール・参考' },
          ] as const).map(t => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`px-5 py-3 text-sm font-medium border-b-2 transition-colors ${
                tab === t.key
                  ? 'border-teal-600 text-teal-700'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* メインコンテンツ */}
      <div className="max-w-7xl mx-auto px-6 py-6 space-y-6">
        {tab === 'check' && (
          <>
            <FearGreedGauge
              data={fearGreedData}
              loading={fearGreedLoading}
              onRefresh={loadFearGreed}
            />
            <VixGauge
              data={vixData}
              loading={vixLoading}
              onRefresh={loadVix}
            />
            <EntryForm
              vixData={vixData}
              orders={orders}
              onEntry={handleEntry}
            />
          </>
        )}

        {tab === 'history' && (
          <>
            <div className="flex gap-2">
              {(['demo', 'live'] as const).map(m => (
                <button
                  key={m}
                  onClick={() => setViewMode(m)}
                  className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                    viewMode === m
                      ? 'bg-teal-600 text-white'
                      : 'bg-white border border-gray-300 text-gray-600 hover:border-gray-400'
                  }`}
                >
                  {m === 'demo' ? 'デモ' : '実トレード'}
                </button>
              ))}
            </div>
            <OrderHistory
              orders={orders}
              mode={viewMode}
              onDelete={handleDelete}
              onExit={handleExit}
            />
          </>
        )}

        {tab === 'rules' && <RulesPanel />}
      </div>
    </div>
  )
}
