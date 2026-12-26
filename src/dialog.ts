/**
 * アプリ内ダイアログ。
 * MacアプリのWebViewは window.alert / confirm を表示せず、confirm は常に false を返すため使わない。
 */
function open(message: string, buttons: { label: string; value: boolean; primary?: boolean }[]): Promise<boolean> {
  const dialog = document.createElement('dialog')
  dialog.className = 'm-auto rounded-xl p-5 w-80 shadow-xl backdrop:bg-black/40'
  const text = document.createElement('p')
  text.className = 'text-sm text-gray-700 whitespace-pre-wrap break-all mb-4'
  text.textContent = message
  const row = document.createElement('div')
  row.className = 'flex justify-end gap-2'
  dialog.append(text, row)

  return new Promise(resolve => {
    // close イベントは描画されるまで遅れることがあるので、ここで直接閉じて削除する
    const finish = (result: boolean) => {
      dialog.close()
      dialog.remove()
      resolve(result)
    }
    for (const b of buttons) {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = b.label
      button.className = 'text-sm rounded-lg px-4 py-2 border '
        + (b.primary ? 'bg-teal-600 border-teal-600 text-white' : 'border-gray-300 text-gray-600')
      button.onclick = () => finish(b.value)
      row.append(button)
    }
    dialog.oncancel = () => finish(false) // Esc はキャンセル扱い
    document.body.append(dialog)
    dialog.showModal()
  })
}

export function notify(message: string): Promise<boolean> {
  return open(message, [{ label: 'OK', value: true, primary: true }])
}

export function ask(message: string, okLabel: string): Promise<boolean> {
  return open(message, [{ label: 'キャンセル', value: false }, { label: okLabel, value: true, primary: true }])
}
