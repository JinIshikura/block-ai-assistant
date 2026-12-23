// 削除の確認の吹き出しが画面の外に出ないようにする（public/bridge/popfix.js）のテスト（node と jsdom）
const fs = require('fs');
const { JSDOM } = require('jsdom');
const ok = (c, l) => { console.log((c ? 'OK  ' : 'NG  ') + l); if (!c) process.exitCode = 1; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const dom = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
w.innerWidth = 1366; w.innerHeight = 650;
// jsdom は位置を計算しないので、top・left・transform から作る
w.Element.prototype.getBoundingClientRect = function () {
  const s = this.style || {}; const m = /translate\((-?\d+)px,\s*(-?\d+)px\)/.exec(s.transform || '') || [0, 0, 0];
  const left = parseFloat(s.left || 0) + Number(m[1]); const top = parseFloat(s.top || 0) + Number(m[2]);
  const width = Number(this.dataset.w || 0); const height = Number(this.dataset.h || 0);
  return { left, top, width, height, right: left + width, bottom: top + height };
};
w.eval(fs.readFileSync(__dirname + '/../public/bridge/popfix.js', 'utf8'));
const F = w.__baiPopfix.shiftFor;
ok(F(533, 703, 650) === -61, '下にはみ出したら、上にずらす');
ok(F(100, 270, 650) === 0, 'はみ出していなければ、動かさない');
ok(F(-40, 130, 650) === 48, '上にはみ出したら、下にずらす');
ok(F(20, 220, 150) === -78, '画面より大きいときは、下（はい・いいえ）を見せる');
function pop(top, arrowTop, old) {
  const p = w.document.createElement('div'); p.className = 'ReactModalPortal';
  p.innerHTML = old
    ? '<div class="overlay"><div class="ReactModal__Content" data-w="290" data-h="170" style="left:500px;top:' + top + 'px"><div class="delete-confirmation-prompt_modal-container_x"></div></div></div>'
    : '<div class="overlay"><div class="ReactModal__Content modal-with-arrow_modal-content_hX" data-w="290" data-h="170" style="left:500px;top:' + top + 'px"></div></div>';
  if (!old) { const a = w.document.createElement('img'); a.className = 'modal-with-arrow_arrow_DX'; a.dataset.w = 14; a.dataset.h = 25; a.style.left = '792px'; a.style.top = arrowTop + 'px'; p.appendChild(a); }
  w.document.body.appendChild(p);
  return { p, c: p.querySelector('.ReactModal__Content'), a: p.querySelector('img') };
}
(async () => {
  let x = pop(533, 606); await wait(60);
  ok(x.c.getBoundingClientRect().bottom === 642, '下のほうのスプライト：吹き出しが画面の中に入る');
  ok(x.a.style.visibility === '', '矢印が吹き出しの横にあるときは、そのまま');
  x.c.style.top = '200px'; x.a.style.top = '270px'; await wait(60);
  ok(!x.c.style.transform && x.c.getBoundingClientRect().top === 200, 'Scratch が置きなおして、はみ出さなくなったら、元にもどす');
  x.p.remove();
  x = pop(600, 673); await wait(60);
  ok(x.c.getBoundingClientRect().bottom === 642 && x.a.style.visibility === 'hidden', '矢印だけ離れてしまうときは、かくす');
  x.p.remove();
  x = pop(533, 0, true); await wait(60);
  ok(x.c.getBoundingClientRect().bottom === 642, '前の版の Scratch でも効く');
  const o = w.document.createElement('div'); o.className = 'other'; o.dataset.h = 900; w.document.body.appendChild(o); await wait(30);
  ok(!o.style.transform, 'ほかの画面はさわらない');
  process.exit(process.exitCode || 0);
})();
