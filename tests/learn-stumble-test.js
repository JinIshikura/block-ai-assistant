// 学習モードのつまづき対策のテスト：よくあるまちがいに、直す行と直し方を伝えられるか
//  NODE_PATH に jsdom が要る： node tests/learn-stumble-test.js
const fs = require('fs');
const { JSDOM } = require('jsdom');
const R = __dirname + '/../';
const ok = (c, l) => { console.log((c ? 'OK  ' : 'NG  ') + l); if (!c) process.exitCode = 1; };
const dom = new JSDOM('<!doctype html><body><div class="wrap"><textarea></textarea></div><div class="editor"></div></body>', { url: 'https://block-ai-assistant.pages.dev/app/', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
w.BlockAIHost = { origin: 'https://scratch.mit.edu', post() {}, on() {} };
['codeconv', 'editorassist', 'learn'].forEach((f) => w.eval(fs.readFileSync(R + 'public/app/' + f + '.js', 'utf8')));
const L = w.BlockLearn;
const C = w.BlockCode || require(R + 'public/app/codeconv.js');
const course = JSON.parse(fs.readFileSync(R + 'public/learn/course.json', 'utf8'));
const ex = {};
course.steps.forEach((st) => st.lessons.forEach((l) => l.exercises.concat(l.extra || []).forEach((e) => { ex[e.id] = e; })));
const H = '@when_flag_clicked\ndef script1():\n';
const code = (...a) => H + a.map((x) => '    ' + x).join('\n');
const check = (id, src, k = 0) => {
  const c = ex[id].checks.filter((x) => x.type === 'code')[k];
  const p = C.parseWithDefs(src, 'py', {});
  if (p.error) return { parse: p.error };
  const r = L.checkCode(c, { [ex[id].sprite]: L.canonicalLines(p.scripts, p.fnMap) });
  return Object.assign({ ok: r.ok }, r.ok ? {} : { at: L.locate(c, src) });
};
let r;
// 字下げ
r = check('l4e2', code('go_to(-150, -140)', 'for i in range(3):', 'move(50)', 'wait(0.5)'));
ok(r.parse && r.parse.line === 5 && /Tabキーを1回/.test(r.parse.msg) && /字下げ/.test(r.parse.msg), 'for の下をさげわすれ → 次の行を指す：' + r.parse.line + '行目 ' + r.parse.msg);
r = check('l4e4', code('point_in_direction(90)', 'while True:'));
ok(r.parse && r.parse.line === 4 && /からっぽ/.test(r.parse.msg), 'while の中がない：' + r.parse.msg);
r = check('l4e3', code('go_to(0, 0)', 'point_in_direction(90)', 'for i in range(4):', '    move(50)', 'turn_right(90)', 'wait(0.5)'));
ok(!r.ok && r.at.line === 7 && /いま1段。2段にしよう.*Tabキーを1回/.test(r.at.msg), '深さがちがう：' + r.at.msg);
r = check('l8e6', ex.l8e6.starter['ネコ']);
ok(!r.ok && r.at.line === 7 && /Shift＋Tab を1回（中の行も/.test(r.at.msg), '深すぎる if：' + r.at.msg);
// 近い行
r = check('l6e2', code('point_in_direction(90)', '歩数 = 50', 'for i in range(3):', '    move("歩数")', '    wait(0.3)'));
ok(!r.ok && r.at && r.at.line === 6 && /" " でかこまない/.test(r.at.msg), '変数を " " でかこんだ：' + (r.at && r.at.msg));
r = check('l1e1', code('move(10)'));
ok(!r.ok && r.at.line === 3 && /数を見直そう/.test(r.at.msg), '数がちがう：' + r.at.msg);
// 正しいのに不合格にしない
ok(check('l7e4', code('go_to(0, -140)', 'while True:', '    wait(0.05)', '    if key_pressed("上向き矢印") and key_pressed("右向き矢印"):', '        print("ななめ！")')).ok, 'and の左右が反対でも合格');
ok(check('l7e1', code('go_to(0, -140)', 'say_for(24 * 365, 2)')).ok, 'かけ算の順番が反対でも合格');
ok(check('l2x2', code('say_for("やあ", 1)', 'say_for("げんき?", 1)')).ok, '「?」が半角でも合格');
ok(L.evalExpect({ kind: 'said', sprite: 'ネコ', text: 'こんにちは、たろう！' }, [{ t: 100, sprites: { ネコ: { say: 'こんにちは、たろう!' } } }]), '「!」が半角でも、言ったと判定する');
// じっさいの動き
const S = (say, x) => [{ t: 0, sprites: { ネコ: { say: '', x: 0 } }, vars: {} }, { t: 500, sprites: { ネコ: { say, x } }, vars: { 得点: 3 } }];
ok(/「こんにちは」と言った/.test(L.whatHappened([{ kind: 'said', sprite: 'ネコ', text: 'やあ' }], S('こんにちは', 0))), '言ったことを伝える');
ok(/x座標は、最後 50/.test(L.whatHappened([{ kind: 'final', sprite: 'ネコ', prop: 'x', op: '>=', value: 95 }], S('', 50))), '最後の場所を伝える');
ok(/「得点」は 3/.test(L.whatHappened([{ kind: 'var', name: '得点', op: '==', value: 1 }], S('', 0))), '変数の値を伝える');
// Tab：行末にカーソルがあっても、行ごと1段さがる
const ta = w.document.querySelector('.wrap textarea');
w.EditorAssist.attach({ ta, wrap: ta.parentNode, barAfter: w.document.querySelector('.editor'), lang: () => 'py' });
const tab = (v, a, b, shift) => { ta.value = v; ta.focus(); ta.setSelectionRange(a, b === undefined ? a : b); ta.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Tab', shiftKey: !!shift, bubbles: true, cancelable: true })); return ta.value; };
ok(tab('move(50)', 8) === '    move(50)', '行末で Tab → 行ごと1段さがる');
ok(tab('move(50)', 4) === '    move(50)', '行の途中で Tab → 行ごと1段さがる');
ok(tab('for\n', 4) === 'for\n    ', '空の行で Tab → 空白4つ');
ok(tab('move(50)\nwait(1)', 0, 16) === '    move(50)\n    wait(1)', '2行選んで Tab → 2行ともさがる');
ok(tab('    move(50)', 12, 12, true) === 'move(50)', 'Shift＋Tab → 1段もどる');
// どの問題も、模範解答は「コード」の判定に合格する
const answers = JSON.parse(fs.readFileSync(R + 'tests/answers.json', 'utf8'));
let n = 0;
Object.keys(answers).forEach((id) => { const cs = ex[id].checks.filter((x) => x.type === 'code' && (!x.sprite || x.sprite === ex[id].sprite)); cs.forEach((c, k) => { n++; const q = check(id, answers[id], k); if (!q.ok) ok(false, id + ' の模範解答'); }); });
ok(n > 60, '模範解答のコードの判定 ' + n + 'こ');
process.exit();
