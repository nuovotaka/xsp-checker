// src/logic.ts の単体テスト。実行: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'

process.env.TZ = 'Asia/Tokyo'
const out = await build({
  entryPoints: [new URL('../src/logic.ts', import.meta.url).pathname],
  bundle: true, format: 'esm', write: false,
})
const l = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'))

const status = (items, key) => items.find(i => i.key === key)?.status

test('満期と21DTEの日付がずれない', () => {
  assert.equal(l.getMonthlyExpiry(2027, 2), '2027-02-19')
  assert.equal(l.suggestExpiry('2026-12-25'), '2027-02-19')
  assert.equal(l.calc21DteDate('2027-02-19'), '2027-01-29')
})

test('東部時間と日本時間の変換（冬時間・夏時間）', () => {
  assert.equal(l.estToJst('2026-12-25 10:00'), '2026-12-26 00:00')
  assert.equal(l.estToJst('2027-07-01 10:00'), '2027-07-01 23:00')
  assert.equal(l.jstToEst('2026-12-26 00:00'), '2026-12-25 10:00')
})

test('損益: シングルは買い、スプレッドは売り', () => {
  const single = { spread_type: 'single', long_strike: 0, credit: 1.7 }
  const spread = { spread_type: 'spread', long_strike: 695, credit: 1.7 }
  assert.equal(l.calcPnl(single, 0.8), -90)
  assert.equal(l.calcPnl(spread, 0.8), 90)
  assert.equal(l.calcPnl({ ...single, actual_credit: 2 }, 3), 100)
  // 以前の画面で 'single' として保存されたスプレッド
  assert.equal(l.calcPnl({ ...spread, spread_type: 'single' }, 0.8), 90)
  assert.equal(l.commissionOf(single), 4.36)
  assert.equal(l.commissionOf(spread), 8.92)
  assert.equal(l.commissionOf({ ...spread, commission: 5 }), 5)
})

const single = {
  optionType: 'call', entryDateEst: '2026-12-21', expiry: '2027-02-19', strike: 721,
  linePrice: 720.5, premium: 8, vix: 24, sp500Ema: 'above', triggerConfirmed: true,
}

test('シングル: 条件を満たせば全てOK（VIX条件・プレミアム上限なし）', () => {
  const items = l.runSingleChecks({ ...single, premium: 20 })
  assert.deepEqual(items.filter(i => i.status !== 'ok'), [])
})

test('シングル: 各条件', () => {
  const s = o => l.runSingleChecks({ ...single, ...o })
  assert.equal(status(s({ vix: 17 }), 'exec'), 'ng') // スプレッド条件成立中
  assert.equal(status(s({ vix: 0 }), 'exec'), 'pending')
  assert.equal(status(s({ sp500Ema: 'below' }), 'ema'), 'ng')
  assert.equal(status(s({ optionType: 'put', sp500Ema: 'below' }), 'ema'), 'ok')
  assert.equal(status(s({ triggerConfirmed: false }), 'trigger'), 'pending')
  assert.equal(status(s({ strike: 722 }), 'strike'), 'ng')
  assert.equal(status(s({ linePrice: undefined }), 'strike'), 'pending')
  assert.equal(l.strikeForLine('call', 721), 722)
  assert.equal(l.strikeForLine('put', 720.5), 720)
  assert.equal(l.strikeForLine('put', 720), 719)
  assert.equal(status(s({ entryDateEst: '2027-01-20' }), 'fomc'), 'ng') // 7日前
  assert.equal(status(s({ entryDateEst: '2027-01-19' }), 'fomc'), 'ok') // 8日前
  assert.equal(status(s({ expiry: '2027-01-15' }), 'dte'), 'ng')
})

const spread = {
  entryDateEst: '2026-12-21', expiry: '2027-02-19', shortStrike: 700, longStrike: 695,
  delta: 0.3, credit: 1.7, vix: 17, sp500Ema: 'above',
}

test('スプレッド: VIX 15〜20、20EMAの上、FOMC 25日前から休止', () => {
  const s = o => l.runChecks({ ...spread, ...o })
  assert.deepEqual(s({}).filter(i => i.status !== 'ok'), [])
  assert.equal(status(s({ vix: 22 }), 'vix'), 'ng')
  assert.equal(status(s({ sp500Ema: 'below' }), 'sp500_ema'), 'ng')
  assert.equal(status(s({ entryDateEst: '2027-01-02' }), 'fomc'), 'ng') // 25日前
  assert.equal(status(s({ entryDateEst: '2027-01-01' }), 'fomc'), 'ok') // 26日前
})

test('スプレッド: 週満期は建玉と板幅が必要', () => {
  const s = o => l.runChecks({ ...spread, expiry: '2027-02-12', ...o })
  const book = { shortOi: 100, longOi: 100, shortBid: 4, shortAsk: 4.1, longBid: 3, longAsk: 3.1 }
  assert.equal(status(s({}), 'liquidity'), 'pending')
  assert.equal(status(s(book), 'liquidity'), 'ok')
  assert.equal(status(s({ ...book, longOi: 99 }), 'liquidity'), 'ng')
  assert.equal(status(s({ ...book, shortAsk: 4.5 }), 'liquidity'), 'ng')
  assert.equal(status(s({ shortOi: 100, longOi: 100 }), 'liquidity'), 'warn')
  assert.equal(status(l.runChecks(spread), 'liquidity'), undefined)
})

test('資産保護は両戦略の合算で判定する', () => {
  const lossOrder = (spread_type, day) => ({
    mode: 'demo', spread_type, long_strike: 0, pnl: -100, exit_date_jst: `2026-12-0${day} 10:00`,
  })
  const orders = [lossOrder('single', 1), lossOrder('spread', 2), lossOrder('single', 3)]
  const items = l.runProtectionChecks(orders, 'demo', '2026-12')
  assert.deepEqual(items.map(i => i.status), ['ok', 'ng', 'ng'])
  const open = l.runProtectionChecks([{ mode: 'demo' }], 'demo', '2026-12')
  assert.equal(status(open, 'one_position'), 'ng')
  assert.deepEqual(l.runProtectionChecks(orders, 'live', '2026-12').map(i => i.status), ['ok', 'ok', 'ok'])
})

test('CSVは引用符を二重にする', () => {
  assert.equal(l.toCsv([['a', 'b"c,d'], [1, '']]), '\uFEFF"a","b""c,d"\n"1",""')
})
