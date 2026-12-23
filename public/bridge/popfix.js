// 「このスプライトを削除しますか？」などの吹き出しが、画面の外にはみ出さないようにする（/bridge/perf.js が読みこむ）
//  ・Scratch 本体は、吹き出しを「消すものの真横・上下のまんなか」に置くだけで、はみ出すかどうかを見ていない。
//    そのため、小さい画面で下のほうのスプライト・コスチューム・音を消そうとすると、「はい」「いいえ」が画面の下にかくれて押せない
//  ・はみ出した分だけ transform でずらす（top・left は Scratch 本体が書きかえるので、さわらない）
(function () {
  'use strict';
  if (window.__baiPopfix) return;
  // 1つ目がいまの版、2つ目がその前の版（2026年春ごろまで）
  const POP = '[class*="modal-with-arrow_modal-content"], [class*="delete-confirmation-prompt_modal-container"]';
  const ARROW = '[class*="modal-with-arrow_arrow"]';
  const GAP = 8;   // 画面のはしから、これだけあける
  const CORNER = 14; // 矢印は、吹き出しの角の丸いところにはつけない

  // どれだけずらせば画面の中に入るか。下（右）を先に合わせる：「はい」「いいえ」は下にあるので、そちらを必ず見せる
  function shiftFor(start, end, size) {
    let d = 0;
    if (start < GAP) d = GAP - start;
    if (end + d > size - GAP) d = size - GAP - end;
    return Math.round(d);
  }
  function fix(el) {
    if (!el.isConnected) return;
    const old = el.__baiShift || { x: 0, y: 0 };
    const r = el.getBoundingClientRect();
    if (!r.height) return;
    // ずらす前の位置から計算する
    const x = shiftFor(r.left - old.x, r.right - old.x, window.innerWidth);
    const y = shiftFor(r.top - old.y, r.bottom - old.y, window.innerHeight);
    if (x !== old.x || y !== old.y) {
      el.__baiShift = { x, y };
      el.style.transform = x || y ? 'translate(' + x + 'px,' + y + 'px)' : '';
    }
    // 矢印が吹き出しからはなれてしまうときは、かくす
    document.querySelectorAll(ARROW).forEach((a) => {
      const q = a.getBoundingClientRect();
      const now = el.getBoundingClientRect();
      const cx = (q.left + q.right) / 2;
      const cy = (q.top + q.bottom) / 2;
      const side = cx < now.left || cx > now.right; // 横につく矢印
      const ok = side ? cy > now.top + CORNER && cy < now.bottom - CORNER : cx > now.left + CORNER && cx < now.right - CORNER;
      a.style.visibility = ok ? '' : 'hidden';
    });
  }
  function watch(n) {
    const el = n.closest('.ReactModal__Content') || n; // 位置がついているのは、いちばん外の箱
    if (el.__baiPopfix) return;
    el.__baiPopfix = true;
    fix(el);
    requestAnimationFrame(() => fix(el));
    // 位置は、出たあとや画面の大きさが変わったときに、Scratch 本体が書きかえる
    new MutationObserver(() => fix(el)).observe(el, { attributes: true, attributeFilter: ['style'] });
    if (window.ResizeObserver) new ResizeObserver(() => fix(el)).observe(el);
  }
  const look = (n) => {
    if (n.nodeType !== 1) return;
    if (n.matches(POP)) watch(n);
    n.querySelectorAll(POP).forEach(watch);
  };
  function start() {
    // 吹き出しは body のすぐ下に出る。ブロックを動かすたびに調べなくてすむように、body の直下と、そこに出た入れものの中だけを見る
    const inner = new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach(look)));
    new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => {
      look(n);
      if (n.nodeType === 1 && n.classList.contains('ReactModalPortal')) inner.observe(n, { childList: true, subtree: true });
    }))).observe(document.body, { childList: true });
    window.addEventListener('resize', () => document.querySelectorAll(POP).forEach((n) => requestAnimationFrame(() => fix(n.closest('.ReactModal__Content') || n))));
    look(document.body);
  }
  window.__baiPopfix = { shiftFor, fix };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
