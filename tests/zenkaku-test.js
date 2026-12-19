// 数字の欄に全角で打っても半角に直す（public/bridge/zenkaku.js）のテスト（node と jsdom）
const fs = require('fs');
const { JSDOM } = require('jsdom');
const ok = (c, l) => { console.log((c ? 'OK  ' : 'NG  ') + l); if (!c) process.exitCode = 1; };
const dom = new JSDOM('<!doctype html><body><div class="blocklyWidgetDiv"><input class="blocklyHtmlInput" id="b"></div><input class="input_input-small_OVEcy" id="x"><input class="sprite-info_sprite-input_x input_input-form_l9eYg" id="name"><input id="other"></body>', { runScripts: 'outside-only' });
const w = dom.window;
w.eval(fs.readFileSync(__dirname + '/../public/bridge/zenkaku.js', 'utf8'));
const Z = w.__baiZenkaku;
const cases = [['１０', '10'], ['ー５', '-5'], ['－３．５', '-3.5'], ['−0.5', '-0.5'], ['＋７', '7'], ['１，０００', '1000'], ['．５', '.5'], ['３。５', '3.5'],
  ['10', null], ['１０こ', null], ['こんにちは', null], ['ー', null], ['', null], ['１２ ３', null]];
for (const [a, b] of cases) ok(Z.toHalfNumber(a) === b, JSON.stringify(a) + ' → ' + JSON.stringify(Z.toHalfNumber(a)));
const $ = (id) => w.document.getElementById(id);
let got = null;
$('x').addEventListener('input', () => { got = $('x').value; });
const type = (el, v, composing) => { el.value = v; el.dispatchEvent(new w.InputEvent('input', { bubbles: true, isComposing: !!composing })); };
type($('b'), '１５');
ok($('b').value === '15', 'ブロックの欄：「１５」→「15」');
type($('x'), '１２０');
ok($('x').value === '120' && got === '120', 'x の欄：「１２０」→「120」（React にも input が届く）');
type($('name'), '１２');
ok($('name').value === '１２', 'スプライトの名前の欄は変えない');
type($('other'), '１２');
ok($('other').value === '１２', 'ほかの入力欄は変えない');
type($('b'), '１', true);
ok($('b').value === '１', '日本語の変換中は待つ');
$('b').dispatchEvent(new w.CompositionEvent('compositionend', { bubbles: true }));
setTimeout(() => {
  ok($('b').value === '1', '確定したら直す');
  type($('b'), 'ありがとう１０');
  ok($('b').value === 'ありがとう１０', '文章はそのまま');
}, 10);
