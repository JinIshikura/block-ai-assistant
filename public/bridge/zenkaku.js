// 数字の欄に全角で打っても、半角に直す（/bridge/perf.js が読みこむ）
//  ・ブロックの数字の欄（「10 歩動かす」の 10 など）と、スプライトの x・y・大きさ・向きの欄
//  ・日本語入力のまま「１０」「ー５」「３．５」と打つと、Scratch は数字と読めずに元の数字にもどしてしまう
//  ・数字だけの文字（全角の数字・マイナス・小数点）のときだけ直す。文章（「１０こ」など）は変えない
(function () {
  'use strict';
  if (window.__baiZenkaku) return;

  const DIGITS = '０１２３４５６７８９';
  const MINUS = /^[ー－−‐―-]/;
  // 全角の数字として読めるときだけ、半角にした文字を返す。読めなければ null
  function toHalfNumber(s) {
    if (typeof s !== 'string') return null;
    const t = s.trim();
    if (!t || !/[０-９．－ー−‐―＋，]/.test(t)) return null;
    let out = t.replace(/[０-９]/g, (c) => String(DIGITS.indexOf(c)))
      .replace(/[．。]/g, '.')
      .replace(/＋/g, '+')
      .replace(/，/g, '')
      .replace(MINUS, '-');
    out = out.replace(/^\+/, '');
    if (!/^-?(\d+\.?\d*|\.\d+)(e-?\d+)?$/i.test(out)) return null;
    return out;
  }

  // 数字の欄かどうか
  function isNumberInput(el) {
    if (!el || el.tagName !== 'INPUT') return false;
    // ブロックの欄（Blockly が出す入力欄）。数字の欄は、元の値が数字
    if (el.closest && el.closest('.blocklyWidgetDiv, .blocklyHtmlInput, .blocklyHtmlTextAreaInput')) return true;
    if (el.classList && el.classList.contains('blocklyHtmlInput')) return true;
    // スプライトの情報（x・y・大きさ・向き）は小さい入力欄。名前の欄は大きいので直さない
    return /input_input-small/.test(String(el.className || ''));
  }

  // React の入力欄でも値が変わるように、元の setter で入れて input を送る
  const nativeSet = (() => { try { return Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; } catch (e) { return null; } })();
  function setValue(el, v) {
    if (nativeSet) nativeSet.call(el, v); else el.value = v;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  let busy = false;
  function fix(el) {
    if (busy || !isNumberInput(el)) return false;
    const v = toHalfNumber(el.value);
    if (v === null || v === el.value) return false;
    busy = true;
    try { setValue(el, v); } finally { busy = false; }
    try { el.setSelectionRange(v.length, v.length); } catch (e) { /* noop */ }
    return true;
  }

  function onInput(ev) {
    if (ev.isComposing) return; // 変換中は待つ（確定したら直す）
    fix(ev.target);
  }
  function onCompositionEnd(ev) {
    const el = ev.target;
    // 確定のあとに input が来るブラウザもあるので、少し待ってから
    setTimeout(() => fix(el), 0);
  }
  // Enter や、ほかをクリックして確定するときにも
  function onKeyDown(ev) { if (ev.key === 'Enter' && !ev.isComposing) fix(ev.target); }
  function onBlur(ev) { fix(ev.target); }

  function install(doc) {
    doc = doc || document;
    doc.addEventListener('input', onInput, true);
    doc.addEventListener('compositionend', onCompositionEnd, true);
    doc.addEventListener('keydown', onKeyDown, true);
    doc.addEventListener('blur', onBlur, true);
  }

  window.__baiZenkaku = { toHalfNumber, isNumberInput, fix, install };
  if (!window.__baiZenkakuNoBoot) install(document);
})();
