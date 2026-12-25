import { useState } from 'react'
import type { CheckItem } from '../types'

interface Props {
  items: CheckItem[]
}

export default function CheckList({ items }: Props) {
  const [expanded, setExpanded] = useState(true)

  const okCount = items.filter(i => i.status === 'ok').length
  const warnCount = items.filter(i => i.status === 'warn').length
  const ngCount = items.filter(i => i.status === 'ng').length
  const pendingCount = items.filter(i => i.status === 'pending').length

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4">
      <button
        onClick={() => setExpanded(e => !e)}
        className="w-full flex items-center justify-between text-sm font-medium text-gray-700 mb-2"
      >
        <span>項目別のチェック</span>
        <div className="flex items-center gap-1 text-xs">
          {okCount > 0 && <span className="bg-green-100 text-green-700 rounded-full px-2 py-0.5">✅ {okCount}</span>}
          {warnCount > 0 && <span className="bg-yellow-100 text-yellow-700 rounded-full px-2 py-0.5">⚠ {warnCount}</span>}
          {ngCount > 0 && <span className="bg-red-100 text-red-700 rounded-full px-2 py-0.5">✗ {ngCount}</span>}
          {pendingCount > 0 && <span className="bg-gray-100 text-gray-500 rounded-full px-2 py-0.5">— {pendingCount}</span>}
          <span className="text-gray-400">（全{items.length}項目）</span>
          <span className="text-gray-400 ml-1">{expanded ? '▲' : '▼'}</span>
        </div>
      </button>
      {expanded && (
        <div className="space-y-1">
          {items.map(item => (
            <div key={item.key} className={`flex items-start gap-2 rounded-lg px-3 py-2 text-xs ${statusBg(item.status)}`}>
              <span className="flex-shrink-0 mt-0.5">{statusIcon(item.status)}</span>
              <div>
                <div className="font-medium">{item.label}</div>
                <div className="text-gray-500">{item.detail}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function statusIcon(status: string): string {
  switch (status) {
    case 'ok': return '✅'
    case 'warn': return '⚠️'
    case 'ng': return '❌'
    default: return '—'
  }
}

function statusBg(status: string): string {
  switch (status) {
    case 'ok': return 'bg-green-50'
    case 'warn': return 'bg-yellow-50'
    case 'ng': return 'bg-red-50'
    default: return 'bg-gray-50'
  }
}
