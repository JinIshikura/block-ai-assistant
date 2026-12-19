# TurboWarp のコンパイラー（高速モード用）

ブロックAIアシスタントの「高速モード」（`public/bridge/turbo.js`）は、TurboWarp の scratch-vm のコンパイラーを使っています。

- もと：https://github.com/TurboWarp/scratch-vm
- コミット：`d0cce5b7097b765e5eb66a45823c1213aaa6569e`（2026-12-05）
- このフォルダのファイルは、そのコミットの `src/` から必要なものだけを取り出したものです。

## ライセンス

This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
（全文は同じフォルダの `LICENSE`）

TurboWarp scratch-vm は scratchfoundation/scratch-vm をもとにしていて、もとの部分は次のライセンスです。

```
Copyright (c) 2016, Massachusetts Institute of Technology
All rights reserved.

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

## 変えたところ（MPL 2.0 のまま）

- `src/util/log.js`：もとのログのしくみ（minilog）のかわりに、`console` を使う小さなものにした。
- `src/engine/block-utility.js`：`Thread` の状態の番号だけを持つようにした（ふつうの Scratch の VM の上で動かすため）。
- `src/compiler/irgen.js`：`runtime.baiHatsRunByInterpreter` のときは、ハットブロックをいつもの Scratch がしらべたあとの続きからコンパイルする。
- `src/compiler/compat-block-utility.js`：いつもの Scratch が動かしているスクリプト（`thread.isCompiled` でない）のときは、`thread.stack` を書きかえない。

ふつうの Scratch の VM につなぐ部分（`src/turbo/`）は、ブロックAIアシスタントのものです。

## ソース

公開しているサイトでも、このフォルダと `src/turbo/` をまとめたものを配っています：
https://block-ai-assistant.pages.dev/bridge/turbo-src.zip
