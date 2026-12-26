/**
 * API層。
 * Tauriアプリ内では invoke() でRustバックエンドを呼び出す。
 * ブラウザ（npm run dev:web）では直接フェッチするフォールバックを使う。
 */
import type { Order, VixData, FearGreedData, CheckItem } from './types'
import { commissionOf } from './logic'

// Tauriコンテキスト判定（window.__TAURI_INTERNALS__ の有無で判断）
function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core')
  return invoke<T>(cmd, args)
}

// ---- ブラウザ用ローカルストレージフォールバック ----
let _localOrders: Order[] = (() => {
  try { return JSON.parse(localStorage.getItem('xsp_orders') ?? '[]') }
  catch { return [] }
})()
let _nextId = _localOrders.length > 0 ? Math.max(..._localOrders.map(o => o.id)) + 1 : 1

function _persist() {
  localStorage.setItem('xsp_orders', JSON.stringify(_localOrders))
}

// ---- 注文履歴 ----

export async function getOrders(): Promise<Order[]> {
  if (isTauri()) return tauriInvoke<Order[]>('get_orders')
  return [..._localOrders].sort((a, b) => b.id - a.id)
}

export async function saveOrder(order: Omit<Order, 'id' | 'created_at'>): Promise<Order> {
  if (isTauri()) return tauriInvoke<Order>('save_order', { order })
  const newOrder: Order = { ...order, id: _nextId++, created_at: new Date().toISOString() }
  _localOrders.push(newOrder)
  _persist()
  return newOrder
}

export async function deleteOrder(id: number): Promise<void> {
  if (isTauri()) return tauriInvoke<void>('delete_order', { id })
  _localOrders = _localOrders.filter(o => o.id !== id)
  _persist()
}

export async function updateOrderExit(
  id: number,
  exitData: {
    exit_date_jst: string
    exit_date_est: string
    exit_price: number
    exit_memo?: string
    pnl: number
  },
): Promise<Order> {
  if (isTauri()) return tauriInvoke<Order>('update_order_exit', { id, exitData })
  const idx = _localOrders.findIndex(o => o.id === id)
  if (idx < 0) throw new Error('Order not found')
  _localOrders[idx] = { ..._localOrders[idx], ...exitData }
  _persist()
  return _localOrders[idx]
}

// ---- Obsidian 保存 ----

/** Macアプリでデモ取引をvaultのノートに反映する。保存した場合はパスを返す */
export async function syncVault(order: Order, checks: CheckItem[] = []): Promise<string | null> {
  if (!isTauri() || order.mode !== 'demo') return null
  return tauriInvoke<string | null>('sync_vault', {
    id: order.id, checks, commission: commissionOf(order),
  })
}

// ---- CSV出力 ----

/** Macアプリは保存先のパスを返す。ブラウザーは通常のダウンロードになる */
export async function saveCsv(fileName: string, content: string): Promise<string | null> {
  // MacアプリのWebViewはリンクからのダウンロードができないので、Rust側で保存する
  if (isTauri()) return tauriInvoke<string>('save_csv', { fileName, content })
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url; a.download = fileName; a.click()
  URL.revokeObjectURL(url)
  return null
}

// ---- 外部データ取得 ----

export async function fetchVix(): Promise<VixData> {
  if (isTauri()) return tauriInvoke<VixData>('fetch_vix_cmd')
  return _fetchVixBrowser()
}

export async function fetchFearGreed(): Promise<FearGreedData> {
  if (isTauri()) return tauriInvoke<FearGreedData>('fetch_fear_greed_cmd')
  return _fetchFearGreedBrowser()
}

// ---- ブラウザ直接フェッチ（CORSはYahoo Financeは通る、CNNは通らない場合あり） ----

async function _fetchVixBrowser(): Promise<VixData> {
  try {
    // 開発時はViteプロキシ経由、本番ビルド（Tauri外）はCORSに注意
    const url = import.meta.env.DEV
      ? '/api/vix'
      : 'https://query1.finance.yahoo.com/v8/finance/chart/%5EVIX?interval=1d&range=5d'
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const json = await res.json()
    const meta = json.chart?.result?.[0]?.meta
    if (!meta) throw new Error('No data')
    const value: number | null = meta.regularMarketPrice ?? null
    const ts: number | null = meta.regularMarketTime ?? null
    const asOf = ts ? new Date(ts * 1000).toLocaleDateString('ja-JP', {
      timeZone: 'America/New_York',
      year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short',
    }) : null
    return { value, asOf }
  } catch (e) {
    return { value: null, asOf: null, error: String(e) }
  }
}

async function _fetchFearGreedBrowser(): Promise<FearGreedData> {
  try {
    // 開発時はViteプロキシ経由でCORSを回避
    const url = import.meta.env.DEV
      ? '/api/feargreed'
      : 'https://production.dataviz.cnn.io/index/fearandgreed/graphdata'
    const res = await fetch(url, {
      headers: import.meta.env.DEV ? {} : {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Referer': 'https://edition.cnn.com/markets/fear-and-greed',
        'Accept': 'application/json, text/plain, */*',
        'Accept-Language': 'en-US,en;q=0.9',
        'Origin': 'https://edition.cnn.com',
      },
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const json = await res.json()
    const fg = json.fear_and_greed
    if (!fg) throw new Error('No data')
    const asOf = fg.timestamp ? new Date(fg.timestamp).toLocaleString('ja-JP', {
      timeZone: 'America/New_York',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit',
    }) : null
    return {
      value: fg.score != null ? Math.round(fg.score) : null,
      rating: fg.rating ?? null,
      previousClose: fg.previous_close != null ? Math.round(fg.previous_close) : null,
      oneWeekAgo: fg.previous_1_week != null ? Math.round(fg.previous_1_week) : null,
      oneMonthAgo: fg.previous_1_month != null ? Math.round(fg.previous_1_month) : null,
      oneYearAgo: fg.previous_1_year != null ? Math.round(fg.previous_1_year) : null,
      asOf,
    }
  } catch (e) {
    return {
      value: null, rating: null,
      previousClose: null, oneWeekAgo: null, oneMonthAgo: null, oneYearAgo: null,
      asOf: null, error: String(e),
    }
  }
}
