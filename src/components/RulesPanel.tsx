import { useState } from 'react'
import { formatDate } from '../logic'
import { RULES, FOMC_DATES } from '../types'

export default function RulesPanel() {
  const [openRules, setOpenRules] = useState(false)
  const [openNotes, setOpenNotes] = useState(false)

  const rules = [
    { label: '戦略', value: 'スプレッド（XSPブル・プット・スプレッド）とシングル（コール／プット買い）。各1枚、同時保有は合算で1本' },
    { label: 'シングル：実行条件', value: 'スプレッド条件（日足終値が20EMAの上＋VIX 15〜20）を満たしていない時だけ。保有は数日まで' },
    { label: 'シングル：環境とトリガー', value: 'コールは20EMAの上、プットは下（VIX条件なし）。3分足で直近の戻り高値／押し安値の実体を終値で抜けたら次の足' },
    { label: 'シングル：満期・ストライク', value: 'DTE 45〜65日。ラインのすぐ外側の最初のストライク（OTM）。プレミアム上限なし' },
    { label: 'シングル：手仕舞い・FOMC', value: '3分足20EMAを終値で逆向きに抜けたら次の足。7日以内にFOMCがあれば見送り' },
    { label: 'スプレッド幅', value: `$${RULES.SPREAD_WIDTH}` },
    { label: 'ショートのデルタ', value: `|デルタ| ${RULES.DELTA_MIN}〜${RULES.DELTA_MAX}` },
    { label: '受取クレジット目標', value: `幅の1/3を自動計算（1/3ルール。幅$5なら$1.67=$167の現金受取が目安。変えると目標も自計算される）` },
    { label: '相場環境（VIX）', value: `標準は${RULES.VIX_MIN}〜${RULES.VIX_MAX}（スプレッドはこの範囲内でのみトレードする）` },
    { label: 'エントリー時DTE', value: `${RULES.DTE_MIN}〜${RULES.DTE_MAX}日（絶対のルール）` },
    { label: '満期の選び方', value: '条件に合う満期のうち月満期（第3金曜日）を優先。なければ週末（直近の最終金曜日も週満期として扱う）' },
    { label: '流動性（遅満期）', value: '各レッグの建玉100以上、各レッグの板幅が中値の4%以内' },
    { label: '決済', value: `利益${RULES.TAKE_PROFIT_PCT * 100}%、損切りなし、${RULES.DTE_EXIT}DTEで決済` },
    { label: '200%ストップロス（目安）', value: '損失が受け取りプレミアムの2倍=買い戻し価格がクレジットの3倍が定石とされる。現行ルールでは採用しておらず、判定画面と保有中ポジションに目安価格として表示のみ' },
    { label: 'FOMC', value: 'スプレッドはFOMCの25日前から新規休止（決済はFOMC前日まで）' },
    { label: 'エントリー時刻', value: '東部時間の午前10時頃。中値付近の指値' },
    { label: '日時の入力・記録', value: 'エントリー／返済日時は日本時間・米国東部時間（夏時間EDT/ESTは自動判定）のどちらでも入力可。DTE・FOMC判定は米国東部時間の日付で行い、注文履歴は日本時間を基準に米国東部時間を併記する' },
    { label: '資金', value: `$${RULES.CAPITAL.toLocaleString()}` },
    { label: '資産を守る：最大損失', value: `1回の最大損失は資金の${RULES.MAX_LOSS_PCT * 100}%（$${RULES.CAPITAL * RULES.MAX_LOSS_PCT}）まで。超える候補は見送り` },
    { label: '資産を守る：月の損失上限', value: `その月の実現損失が資金の${RULES.MONTHLY_LOSS_LIMIT_PCT * 100}%（$${RULES.CAPITAL * RULES.MONTHLY_LOSS_LIMIT_PCT}）に達したら、その月は新規エントリー不可。注文履歴から判定し、デモ/実トレードを分けて扱う` },
    { label: '資産を守る：連敗ストップ', value: `${RULES.CONSECUTIVE_LOSS_STOP}連敗したら新規停止。連敗は記録した順ではなく返済日の時系列順で数える。デモ/実トレードを分けて扱う` },
    { label: '手数料', value: `各レッグ最低$2.18（税込）。往復の概算はスプレッド$${RULES.SPREAD_COMMISSION}、シングル$${RULES.SINGLE_COMMISSION}。確定額は取引報告書で確認` },
    { label: '現在の段階', value: 'デモで検証中。実際のエントリーはまだなし' },
  ]

  return (
    <div className="space-y-4">
      {/* 採用済みルール */}
      <div className="bg-white rounded-xl border border-gray-200">
        <button
          onClick={() => setOpenRules(e => !e)}
          className="w-full flex items-center justify-between p-5 text-sm font-semibold text-gray-700"
        >
          <span>採用済みルール（2026-12-11時点）</span>
          <span className="text-gray-400">{openRules ? '▲' : '▼'}</span>
        </button>
        {openRules && (
          <div className="border-t border-gray-100">
            <table className="w-full text-sm">
              <tbody>
                {rules.map((r, i) => (
                  <tr key={i} className={i % 2 === 0 ? 'bg-gray-50' : 'bg-white'}>
                    <td className="px-5 py-2.5 font-medium text-gray-700 w-48 align-top">{r.label}</td>
                    <td className="px-5 py-2.5 text-gray-600">{r.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* FOMC回避日 */}
      <div className="bg-white rounded-xl border border-gray-200 p-5">
        <h3 className="text-sm font-semibold text-gray-700 mb-3">FOMCで避ける日</h3>
        <div className="grid grid-cols-3 gap-2 mb-4">
          {FOMC_DATES.map(d => (
            <div key={d} className="bg-gray-50 rounded-lg px-3 py-2 text-sm text-center">
              {formatDate(d)}
            </div>
          ))}
        </div>
        <div className="text-xs text-gray-500 space-y-1">
          <p>FRBの改定カレンダーに基づく政策発表日です（日付は米国東部時間）。過ぎた日付は自動で表示と判定から外れます。</p>
          <p><strong>手数料の目安（Webull回答）</strong>：バーティカルは2注文（各レッグ）扱いで、各注文（1〜3枚）に最低手数料$2.18（税込）。1枚あたりの概算は片道: 1枚 $4.46 / 2枚 $4.56 / 3枚 $4.66。数量を増やすと1スプレッドあたりの手数料は下がります。画面は概算で、確確額は約定後の取引報告書で確認します。</p>
        </div>
      </div>

      {/* 実践上の注意点 */}
      <div className="bg-white rounded-xl border border-gray-200">
        <button
          onClick={() => setOpenNotes(e => !e)}
          className="w-full flex items-center justify-between p-5 text-sm font-semibold text-gray-700"
        >
          <span>実践上の注意点</span>
          <span className="text-gray-400">{openNotes ? '▲' : '▼'}</span>
        </button>
        {openNotes && (
          <div className="border-t border-gray-100 px-5 py-4 text-sm text-gray-600 space-y-3">
            <p>
              <strong>ブラックスワン／IVスパイク：</strong>急激な暴落やボラティリティの急上昇が起きると、21DTEを超える前でも大きな含み損を抱えることがあります。最大損失は（幅−クレジット）×100で限定されますが、短期間でそこに近づく動きをする現在の買い戻し価格と含み損を確認できます。
            </p>
            <p>
              <strong>200%ストップロス（定石）：</strong>受け取ったプレミアムの2倍の損失が出たら損切りするというルールが定石とされています。買い戻し価格で言うとクレジットの3倍の水準です。判定画面の主要数値と保有中ポジションに目安価格を表示しています。現行の採用ルールは「損切りなし・21DTE決済」で、この目安の採用は未決定です。
            </p>
            <p>
              <strong>VIXフィルター：</strong>VIXが高いときのエントリーを避けるフィルターも定石です。スプレッドは「15〜20の範囲内でのみトレードする」ルールです。シングルにはVIX条件がありません。なお、VIXはS&P500オプションのインプライド・ボラティリティから算出される指数で、ページ上部の恐怖貪欲指数（CNN Fear &amp; Greed Index：投資家心理を0〜100で表す別指標）とは別物です。このルールで使うのはVIXの方です。
            </p>
            <p>
              <strong>受取クレジット目標（1/3ルール）：</strong>スプレッド幅に対して十分なプレミアムが取れているかが、勝率と手数料負けの分かれ目です。目安は受取クレジットが幅の1/3以上（幅$5なら$1.67=$167の現金受取）で、アプリでは入力した幅から自動で計算します。これを下回る場合は、プレミアムが薄く最大損失に対するリターンが見合わないことがあります。判定画面の「受取クレジット目標」チェックと主要数値で、目標との差を確認してください。クレジットが大きい場合は、ショートが原資産に近すぎる可能性もあるため、デルタもあわせて確認してください。
            </p>
            <p>
              <strong>オプション価格のディレイ（遅延）：</strong>Webull等のオプション価格は、デフォルトでは15分ディレイ（遅延）表示になっている場合があります。遅延したクレジットや気配値のまま入力すると、実際の板とずれて不利な約定や約定しない原因になります。発注時はリアルタイムのS&P500指数の動きと板（bid/ask）を確認しながら、板の最新の気配値（bid/ask）を確認し、中値付近の指値で指値を調整してください。成行は使わず、必ずコンボ（バーティカル）指値で出すことも合わせて徹底してください。
            </p>
            <p>
              <strong>45/21/50%ルールの由来：</strong>45DTEで入り、最大利益の50%で利確し、21DTEで手仕舞う流れは、米国のオプション専門メディアtastyiveのバックテストに基づく王道ルールとして知られています。45日以降はセータ（時間的価値の減少）が加速し始める一方でプレミアムと流動性が確保でき、21DTEを切るとガンマが急増して価格が乱高下しやすくなるため、その前に管理を終える考え方です。
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
