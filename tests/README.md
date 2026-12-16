# テスト（開発用）

node と jsdom、scratch-vm を使う。`learn-vm-test.js` は、課題（course.json）ごとに「正しいコードは合格・最初のコードは不合格」になるかを、本物のScratchのしくみ（scratch-vm）で確かめる。触れる判定（touching）は node では確かめられないので、実機で確認する。

`physics-ui-test.js` は、右下の「物理（重力）」チェックボックス（`public/bridge/physics.js`）で、ブロックの入れ方・設定の保存・押し合いの切りかえ・名前の変更・消し方・AIへの見せ方・Pythonの画面を確かめる（node と jsdom）。
`physics-sim-test.mjs` は、物理のブロック（`public/bridge/physics-engine.js`）の動き（落下・はねかえり・まさつ・坂・かべ・押し合い・つみかさね・回転・クローン・保存して読みこみ直し）を、ヘッドレスの Chrome で本物の scratch-vm と scratch-render を使って確かめる（`node tests/physics-sim-test.mjs [名前のはじめ]`）。
物理スプライトどうしの衝突（ななめの衝突・3段づみ・箱にボールを落とす・ねむり）と、止まったあとの重さも測る。`tests/physics/engine-v1.js` は前の版（第1版）のエンジンで、前の版の作品が新しい版に入れかわるかのテスト（`physics-ui-test.js`）に使う。
