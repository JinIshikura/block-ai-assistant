#!/bin/sh
# 拡張機能のZIPを作りなおす（サーバーから配る public/download/ と、outputs の両方）
#   sh tools/pack-extension.sh
# ZIPの中は「block-ai-extension」フォルダ1つにまとめる（Windowsで展開したときにファイルが散らばらないように）
cd "$(dirname "$0")/.." || exit 1
tmp=$(mktemp -d)
mkdir "$tmp/block-ai-extension"
cp -R extension/. "$tmp/block-ai-extension/"
rm -f public/download/block-ai-extension.zip
(cd "$tmp" && zip -qr - block-ai-extension -x '*/.*') > public/download/block-ai-extension.zip
rm -rf "$tmp"
# 更新ページ（/update/）用：ZIPにしないファイルと一覧
rm -rf public/download/ext
mkdir -p public/download/ext
cp -R extension/. public/download/ext/
python3 - <<'PY'
import json, os
root = 'public/download/ext'
files = sorted(os.path.relpath(os.path.join(d, f), root).replace(os.sep, '/') for d, _, fs in os.walk(root) for f in fs if not f.startswith('.'))
v = json.load(open('extension/manifest.json', encoding='utf-8'))['version']
json.dump({'version': v, 'files': files}, open('public/download/files.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
PY
[ -d /mnt/user-data/outputs ] && cp public/download/block-ai-extension.zip /mnt/user-data/outputs/block-ai-extension.zip
echo "packed $(grep '"version"' extension/manifest.json)"
