// 学習モードのつまづき対策のテスト：よくあるまちがいに、直す行と直し方を伝えられるか
//  NODE_PATH に jsdom が要る： node tests/learn-stumble-test.js
const fs = require('fs');
const { JSDOM } = require('jsdom');
const R = __dirname + '/../';
const ok = (c, l) => { console.log((c ? 'OK  ' : 'NG  ') + l); if (!c) process.exitCode = 1; };
const dom = new JSDOM('<!doctype html><body><div class="wrap"><textarea></textarea></div><div class="editor"></div></body>', { url: 'https://block-ai-assistant.pages.dev/app/', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
w.BlockAIHost = { origin: 'https://scratch.mit.edu', post() {}, on() {} };
['codeconv', 'editorassist', 'pycheck', 'learn'].forEach((f) => w.eval(fs.readFileSync(R + 'public/app/' + f + '.js', 'utf8')));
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
// 本物の Python では動かない書き方・黙って動かない書き方（pycheck.js）
const PC = w.BlockPyCheck;
const optOf = (e) => { const known = []; Object.values(e.starter).forEach((c) => c.split('\n').forEach((l) => { const m = /^\s*([^\s=()"#]+)\s*[+-]?=(?!=)/.exec(l); if (m) known.push(m[1]); })); return { known, sprites: ['ネコ', 'リンゴ'], checkTypes: true, needInt: !!e.needInt }; };
const bad = JSON.parse(fs.readFileSync(R + 'tests/learn-notpython.json', 'utf8'));
Object.keys(bad).forEach((k) => { const q = PC.check(bad[k], optOf(ex[k.split('#')[0]])); ok(q && q.kind === 'type', k + '：' + (q && q.msg)); });
const good = Object.entries(answers).concat(Object.entries(JSON.parse(fs.readFileSync(R + 'tests/learn-alt.json', 'utf8'))));
ok(good.every(([k, c]) => { const q = PC.check(c, optOf(ex[k.split('#')[0]])); if (q) console.log(k, q); return !q; }), '正しいコード ' + good.length + 'こは、まちがいにしない');
let ns = 0;
course.steps.forEach((st) => st.lessons.forEach((l) => l.slides.forEach((sl) => { if (!sl.code) return; ns++; const q = PC.check(sl.code, { checkTypes: true }); if (q) ok(false, 'スライド ' + sl.title + ' ' + q.msg); })));
ok(ns > 40, 'スライドのコード ' + ns + 'こも、本物の Python の決まりに合っている');
[['while true:', /True/], ['if key_pressed(スペース):', /" " でかこ/], ['if key_pressed("右矢印"):', /右向き矢印/], ['if touching("猫"):', /"ネコ"/], ['print(こんにちは)', /" " でかこ/], ['if y_position < -170:', /y_position\(\)/]].forEach(([c, re]) => { const q = PC.check(H + '    ' + c, { sprites: ['ネコ', 'リンゴ'] }); ok(q && re.test(q.msg), c + ' → ' + (q && q.msg)); });
[['move 10', /move\(10\)/], ['Move(10)', /小文字/], ['得点++', /得点 \+= 1/], ['for i in range(3)\n        move(10)', /最後に「:」/], ['say_for("あ" 2)', /カンマ/], ['go_to(random(-200 200), 170)', /カンマ/], ['while 答え ! = 12:\n        move(10)', /!=/]].forEach(([c, re]) => { const p = C.parseWithDefs(H + '    ' + c, 'py', {}); ok(p.error && re.test(p.error.msg), c.split('\n')[0] + ' → ' + (p.error && p.error.msg)); });
ok(n > 60, '模範解答のコードの判定 ' + n + 'こ');
process.exit();
