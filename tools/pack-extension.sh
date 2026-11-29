#!/bin/sh
# 拡張機能のZIPを作りなおす（サーバーから配る public/download/ と、outputs の両方）
#   sh tools/pack-extension.sh
cd "$(dirname "$0")/../extension" || exit 1
rm -f ../public/download/block-ai-extension.zip
zip -qr ../public/download/block-ai-extension.zip . -x '.*'
[ -d /mnt/user-data/outputs ] && cp ../public/download/block-ai-extension.zip /mnt/user-data/outputs/block-ai-extension.zip
echo "packed $(grep '"version"' manifest.json)"
