import type { FearGreedData } from '../types'
import { RATING_LABELS } from '../types'

interface Props {
  data: FearGreedData | null
  loading: boolean
  onRefresh: () => void
}

export default function FearGreedGauge({ data, loading, onRefresh }: Props) {
  const value = data?.value ?? null
  const ratingEn = data?.rating ?? null
  const ratingJa = ratingEn ? (RATING_LABELS[ratingEn] ?? ratingEn) : '—'

  // グラデーションバーの針位置 (0-100%)
  const pct = value != null ? Math.min(100, Math.max(0, value)) : 50

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5">
      <div className="flex items-center justify-between mb-3">
        <div>
          <span className="text-sm font-medium text-gray-700">恐怖貪欲指数</span>
          <span className="text-xs text-gray-400 ml-2">Fear &amp; Greed Index（参考表示）</span>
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
        <span className="text-5xl font-bold text-gray-900">{value ?? '—'}</span>
        <span className="text-sm text-gray-500">/ 100</span>
        {ratingEn && (
          <span className={`text-sm font-medium px-2 py-0.5 rounded-full ${ratingBadge(ratingEn)}`}>
            {ratingJa}
          </span>
        )}
      </div>

      {/* グラデーションバー */}
      <div className="relative h-4 rounded-full overflow-hidden mb-1"
        style={{ background: 'linear-gradient(to right, #c0392b, #e67e22, #f1c40f, #2ecc71, #27ae60)' }}>
        {value != null && (
          <div
            className="absolute top-0 bottom-0 w-1 bg-gray-800 rounded-full"
            style={{ left: `calc(${pct}% - 2px)` }}
          />
        )}
      </div>
      <div className="flex justify-between text-xs text-gray-400 mb-4">
        <span>0 極度の恐怖</span>
        <span>50 中立</span>
        <span>100 極度の貪欲</span>
      </div>

      {/* 過去データ */}
      {data && (
        <div className="grid grid-cols-4 gap-2 text-sm">
          {[
            { label: '前日終値', value: data.previousClose },
            { label: '1週間前', value: data.oneWeekAgo },
            { label: '1ヶ月前', value: data.oneMonthAgo },
            { label: '1年前', value: data.oneYearAgo },
          ].map(item => (
            <div key={item.label} className="bg-gray-50 rounded p-2">
              <div className="text-xs text-gray-500 mb-1">{item.label}</div>
              <div className="font-semibold">{item.value ?? '—'}</div>
              {item.value != null && (
                <div className="text-xs text-gray-400">{ratingFromValue(item.value)}</div>
              )}
            </div>
          ))}
        </div>
      )}

      {data?.asOf && (
        <div className="text-xs text-gray-400 mt-3">
          出典: CNN Fear &amp; Greed Index（{data.asOf} 時点の値）／取得: {new Date().toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}
        </div>
      )}
    </div>
  )
}

function ratingBadge(rating: string): string {
  switch (rating) {
    case 'Extreme Fear': return 'bg-red-100 text-red-700'
    case 'Fear': return 'bg-orange-100 text-orange-700'
    case 'Neutral': return 'bg-gray-100 text-gray-700'
    case 'Greed': return 'bg-green-100 text-green-700'
    case 'Extreme Greed': return 'bg-emerald-100 text-emerald-700'
    default: return 'bg-gray-100 text-gray-600'
  }
}

function ratingFromValue(v: number): string {
  if (v <= 25) return '極度の恐怖'
  if (v <= 45) return '恐怖'
  if (v <= 55) return '中立'
  if (v <= 75) return '貪欲'
  return '極度の貪欲'
}
