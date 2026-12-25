# テスト（開発用）

node と jsdom、scratch-vm を使う。`learn-vm-test.js` は、課題（course.json）ごとに「正しいコードは合格・最初のコードは不合格」になるかを、本物のScratchのしくみ（scratch-vm）で確かめる。触れる判定（touching）は node では確かめられないので、実機で確認する。

`physics-ui-test.js` は、右下の「物理（重力）」チェックボックス（`public/bridge/physics.js`）で、ブロックの入れ方・設定の保存・押し合いの切りかえ・名前の変更・消し方・AIへの見せ方・Pythonの画面を確かめる（node と jsdom）。
`physics-sim-test.mjs` は、物理のブロック（`public/bridge/physics-engine.js`）の動き（落下・はねかえり・まさつ・坂・かべ・押し合い・つみかさね・回転・クローン・保存して読みこみ直し）を、ヘッドレスの Chrome で本物の scratch-vm と scratch-render を使って確かめる（`node tests/physics-sim-test.mjs [名前のはじめ]`）。
物理スプライトどうしの衝突（ななめの衝突・3段づみ・箱にボールを落とす・ねむり）と、止まったあとの重さも測る。`tests/physics/engine-v1.js` は前の版（第1版）のエンジンで、前の版の作品が新しい版に入れかわるかのテスト（`physics-ui-test.js`）に使う。

`turbo-fixture-test.js` は、高速モード（`public/bridge/turbo.js`）を、TurboWarp の実行テストの作品（`FIXTURES`、150こ）で、いつもの Scratch と結果がくらべる（`MODE=warp` で「画面を再描画せずに実行する」だけのコンパイル）。
`turbo-mixed-test.js` は、`warp` のとき（いつもの Scratch が動かすスクリプトから、コンパイルしたブロック定義を呼ぶ）の、待つ・止める・送って待つ・再帰・0.5秒をこえるループ・クローン・動かしながらの変更を確かめる。
`perf-touch-test.mjs` は、「〜に触れた」を速く調べるしくみ（`perf.js`）が、もともとの調べ方と同じ答えになるかを、たくさんの組み合わせで確かめる。
`physics-sim-test.mjs` は `TURBO=warp TOUCH=1` で、高速モードと速い触れた判定を入れて動かせる（`SAVE=ファイル` で記録を保存して、くらべられる）。

`zenkaku-test.js` は、数字の欄の全角→半角（`public/bridge/zenkaku.js`）を確かめる（node と jsdom。`NODE_PATH` に jsdom が要る）。

`addons-text-test.js` は、「＋ 機能」の文字の表示（`public/bridge/addons.js`）を、拡張機能なしのふつうの scratch-vm（インタプリタ）で動かして確かめる（文字のならび・知らない文字・大きさ・書きかえ・名前の変更とコピー）。

`addons-game-test.js` は、「＋ 機能」の敵の動きとライフ・HPバーを、拡張機能なしのふつうの scratch-vm で動かして確かめる（タイマーはコマの数で進める）。

`learn-stumble-test.js` は、学習モードのつまづき対策（まちがえた行を指す・直し方を伝える・意味が同じ書き方を認める・Tabキー）を確かめる（jsdom）。

`learn-alt.json`（合格するべき別の書き方）は `ALT=tests/learn-alt.json node tests/learn-vm-test.js` でためす。`learn-notpython.json`（合格にしてはいけない書き方）は `learn-stumble-test.js` が使う。

`learn-puzzle-test.js` は、ならべかえ問題の中身（ならべる行を合わせると模範解答になる）と、画面の操作（▶◀・助け舟・自分のコードにもどる・下書きを上書きしない）を確かめる（jsdom）。

今日やること：`plan-test.mjs`（サーバー。`node --experimental-sqlite --no-warnings`）、`plan-flow-test.mjs`・`plan-edge-test.mjs`・`plan-stop-test.mjs`（授業が止まらないか：OFF→ON・まとめて許可・AIが返事をしない・サーバーが落ちる・開き直す）（ブラウザで通して動かす。`PLAYWRIGHT` に playwright の index.mjs の場所。土台は `plan-browser.mjs`）。
