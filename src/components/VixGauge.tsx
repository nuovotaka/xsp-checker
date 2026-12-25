import type { VixData } from '../types'
import { RULES } from '../types'

interface Props {
  data: VixData | null
  loading: boolean
  onRefresh: () => void
  prevWeek?: number | null
}

export default function VixGauge({ data, loading, onRefresh, prevWeek }: Props) {
  const value = data?.value ?? null

  const isBest = value != null && value >= RULES.VIX_BEST_MIN && value <= RULES.VIX_BEST_MAX
  const tooLow = value != null && value < RULES.VIX_MIN
  const tooHigh = value != null && value > RULES.VIX_MAX

  const statusLabel = tooLow
    ? '15未満（範囲外）'
    : tooHigh
      ? '20超（範囲外）'
      : isBest
        ? 'ベスト（理想）'
        : '標準範囲'

  const statusColor = tooLow || tooHigh
    ? 'bg-orange-100 text-orange-700 border-orange-200'
    : isBest
      ? 'bg-green-100 text-green-700 border-green-200'
      : 'bg-teal-100 text-teal-700 border-teal-200'

  // バー: 0〜40 のスケール
  const maxBar = 40
  const pct = value != null ? Math.min(100, (value / maxBar) * 100) : 0
  const minPct = (RULES.VIX_MIN / maxBar) * 100
  const maxPct = (RULES.VIX_MAX / maxBar) * 100
  const bestMinPct = (RULES.VIX_BEST_MIN / maxBar) * 100
  const bestMaxPct = (RULES.VIX_BEST_MAX / maxBar) * 100

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5">
      <div className="flex items-center justify-between mb-3">
        <div>
          <span className="text-sm font-medium text-gray-700">VIX指数</span>
          <span className="text-xs text-gray-400 ml-2">CBOE Volatility Index（S&amp;P500オプション由来）</span>
        </div>
        <button
          onClick={onRefresh}
          disabled={loading}
          className="text-xs text-teal-600 hover:text-teal-800 border border-teal-200 hover:border-teal-400 rounded px-2 py-1 transition-colors disabled:opacity-50"
        >
          {loading ? '取得中…' : '更新'}
        </button>
      </div>

      {data?.error && (
        <div className="text-xs text-red-500 mb-2">{data.error}</div>
      )}

      <div className="flex items-baseline gap-3 mb-4">
        <span className="text-5xl font-bold text-gray-900">
          {value != null ? value.toFixed(2) : '—'}
        </span>
        {value != null && (
          <span className={`text-xs font-medium border rounded-full px-2 py-0.5 ${statusColor}`}>
            {statusLabel}
          </span>
        )}
        {data?.asOf && (
          <span className="text-xs text-gray-400">{data.asOf} の終値</span>
        )}
      </div>

      {/* バー */}
      <div className="relative h-4 rounded-full overflow-hidden bg-gray-100 mb-1">
        {/* 標準範囲ハイライト */}
        <div
          className="absolute top-0 bottom-0 bg-teal-200"
          style={{ left: `${minPct}%`, width: `${maxPct - minPct}%` }}
        />
        {/* ベスト範囲ハイライト */}
        <div
          className="absolute top-0 bottom-0 bg-green-300 opacity-70"
          style={{ left: `${bestMinPct}%`, width: `${bestMaxPct - bestMinPct}%` }}
        />
        {/* 針 */}
        {value != null && (
          <div
            className="absolute top-0 bottom-0 w-1 bg-gray-800 rounded-full"
            style={{ left: `calc(${pct}% - 2px)` }}
          />
        )}
      </div>
      <div className="flex justify-between text-xs text-gray-400 mb-4">
        <span>0</span>
        <span>{RULES.VIX_MIN}〜{RULES.VIX_MAX} 標準（トレードする範囲）</span>
        <span>{RULES.VIX_BEST_MIN}〜{RULES.VIX_BEST_MAX}: ベスト（理想）</span>
        <span>40</span>
      </div>

      {/* 過去データ */}
      <div className="grid grid-cols-2 gap-2 text-sm">
        <div className="bg-gray-50 rounded p-2">
          <div className="text-xs text-gray-500 mb-1">前日終値</div>
          <div className="font-semibold">{value != null ? value.toFixed(2) : '—'}</div>
        </div>
        <div className="bg-gray-50 rounded p-2">
          <div className="text-xs text-gray-500 mb-1">1週間前</div>
          <div className="font-semibold">{prevWeek != null ? prevWeek.toFixed(2) : '—'}</div>
        </div>
      </div>

      {data?.asOf && (
        <div className="text-xs text-gray-400 mt-3">
          出典: CBOE VIX 日次データ（直近営業日の終値）／取得: {new Date().toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}
        </div>
      )}
    </div>
  )
}
