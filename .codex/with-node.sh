#!/bin/sh
# 각 버튼의 터미널에서만 프로젝트 Node를 선택한다.
set -eu
cd "$(dirname "$0")/.."

node_major=$(cat .nvmrc)
if command -v brew >/dev/null 2>&1; then
  node_prefix=$(brew --prefix "node@$node_major" 2>/dev/null || true)
  if [ -n "$node_prefix" ] && [ -x "$node_prefix/bin/node" ]; then
    export PATH="$node_prefix/bin:$PATH"
  fi
fi

exec "$@"
