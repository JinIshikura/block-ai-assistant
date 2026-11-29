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
[ -d /mnt/user-data/outputs ] && cp public/download/block-ai-extension.zip /mnt/user-data/outputs/block-ai-extension.zip
echo "packed $(grep '"version"' extension/manifest.json)"
