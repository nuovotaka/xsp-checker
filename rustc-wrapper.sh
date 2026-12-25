#!/bin/bash
# macOS 26 Tahoe で rustc が --check-cfg 処理時に SIGABRT するバグを回避する。
# --check-cfg 引数をすべて除去してから rustc を呼ぶ。

RUSTC="$1"
shift

NEWARGS=()
SKIP_NEXT=0
for arg in "$@"; do
    if [ "$SKIP_NEXT" = "1" ]; then
        SKIP_NEXT=0
        continue
    fi
    # --check-cfg VALUE の形式（2引数）を除去
    if [ "$arg" = "--check-cfg" ]; then
        SKIP_NEXT=1
        continue
    fi
    # --check-cfg=VALUE の形式（1引数）を除去
    if [[ "$arg" == --check-cfg=* ]]; then
        continue
    fi
    NEWARGS+=("$arg")
done

exec "$RUSTC" "${NEWARGS[@]}"
