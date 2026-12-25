#!/bin/bash
# macOS 26 Tahoeでの--check-cfg問題を回避し、検証済みRust 1.97を使用する。

RUSTC="$1"
shift

REAL_RUSTC="${REAL_RUSTC:-/Users/taka_mbp/.rustup/toolchains/1.97-aarch64-apple-darwin/bin/rustc}"

NEWARGS=()
SKIP_NEXT=0
for arg in "$@"; do
    if [ "$SKIP_NEXT" = "1" ]; then
        SKIP_NEXT=0
        continue
    fi
    if [ "$arg" = "--check-cfg" ]; then
        SKIP_NEXT=1
        continue
    fi
    if [[ "$arg" == --check-cfg=* ]]; then
        continue
    fi
    NEWARGS+=("$arg")
done

exec "$REAL_RUSTC" "${NEWARGS[@]}"
