#!/bin/bash
# 高速モード（TurboWarp のコンパイラー）をまとめて public/bridge/turbo.js を作る
#  使い方：bash tools/build-turbo.sh   （esbuild が必要：npx でも可。ESBUILD=/path/to/esbuild）
set -e
cd "$(dirname "$0")/.."
ESBUILD="${ESBUILD:-npx --yes esbuild@0.24.2}"
BANNER='/* ブロックAIアシスタント 高速モード（turbo.js）
 * src/turbo/*.js : ブロックAIアシスタント
 * vendor/turbowarp-compiler : TurboWarp scratch-vm のコンパイラー（https://github.com/TurboWarp/scratch-vm）
 *   This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
 *   If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *   ソース：https://github.com/JinIshikura/block-ai-assistant/tree/main/vendor/turbowarp-compiler
 *   （元の scratch-vm の部分は BSD 3-Clause：Copyright (c) 2016, Massachusetts Institute of Technology）
 */'
$ESBUILD src/turbo/entry-browser.js --bundle --format=iife --target=es2019 --legal-comments=none --banner:js="$BANNER" --outfile=public/bridge/turbo.js --log-level=warning
$ESBUILD src/turbo/adapter.js --bundle --format=cjs --platform=node --target=node18 --legal-comments=none --banner:js="$BANNER" --outfile=tests/turbo/turbo-node.js --log-level=warning
ls -la public/bridge/turbo.js tests/turbo/turbo-node.js
