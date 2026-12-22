// 学習モード：黙って動かない書き方と、本物の Python では動かない書き方を見つける（learn.js が使う）
//  Scratch のブロックに直すと、つぎのまちがいはエラーにならず、「なぜか動かない」だけになる：
//   ・" " のつけわすれ（key_pressed(スペース)）や、まだ作っていない変数（Scratch では空の変数になる）
//   ・y_position のように ( ) をわすれた命令、while true: の小文字
//   ・キーやスプライトの名前ちがい（"右矢印" など）
//   ・文字と数をそのまま + でつなぐ・くらべる（Scratch では動くが、Python ではエラーになる）
//  BlockPyCheck.check(code, { sprites, known, types, needInt }) → null か { line, msg, kind }
(function (root) {
  'use strict';
  const KW = new Set(['and', 'or', 'not', 'if', 'elif', 'else', 'while', 'for', 'in', 'def', 'True', 'False', 'None', 'pass', 'return', 'break', 'range', 'is', 'import', 'from', 'global']);
  const KEYS = ['スペース', '上向き矢印', '下向き矢印', '左向き矢印', '右向き矢印', 'どれか'];
  const REPORT = ['x_position', 'y_position', 'direction', 'timer', 'mouse_x', 'mouse_y', 'mouse_down', 'answer', 'size', 'loudness'];

  // 1行を { t: 'str'|'num'|'id'|'op', v } に分ける。# から後ろは捨てる
  function toks(line) {
    const out = [];
    let i = 0;
    while (i < line.length) {
      const c = line[i];
      if (/\s/.test(c)) { i++; continue; }
      if (c === '#') break;
      if (c === '"' || c === "'") {
        let j = i + 1;
        while (j < line.length && line[j] !== c) j += line[j] === '\\' ? 2 : 1;
        out.push({ t: 'str', v: line.slice(i + 1, j) });
        i = j + 1;
        continue;
      }
      let m = /^\d+(\.\d+)?/.exec(line.slice(i));
      if (m) { out.push({ t: 'num', v: m[0] }); i += m[0].length; continue; }
      m = /^[\p{L}_ー][\p{L}\p{N}_ー]*/u.exec(line.slice(i));
      if (m) { out.push({ t: 'id', v: m[0] }); i += m[0].length; continue; }
      m = /^(==|!=|<=|>=|\+=|-=|\*=|\/=|\*\*|\/\/)/.exec(line.slice(i));
      const v = m ? m[0] : c;
      out.push({ t: 'op', v });
      i += v.length;
    }
    return out;
  }
  const isOp = (x, v) => !!x && x.t === 'op' && x.v === v;
  // かっこの外側にある印で分ける → [{ op, part }]
  function split(ts, ops) {
    const out = [{ op: null, part: [] }];
    let d = 0;
    ts.forEach((x, k) => {
      if (x.t === 'op' && (x.v === '(' || x.v === '[')) d++;
      if (x.t === 'op' && (x.v === ')' || x.v === ']')) d--;
      const hit = d === 0 && ((x.t === 'op' && ops.includes(x.v)) || (x.t === 'id' && ops.includes(x.v)));
      const prev = ts[k - 1];
      const unary = x.v === '-' && (!prev || (prev.t === 'op' && prev.v !== ')' && prev.v !== ']') || (prev.t === 'id' && KW.has(prev.v)));
      if (hit && !unary) out.push({ op: x.v, part: [] }); else out[out.length - 1].part.push(x);
    });
    return out;
  }
  // 式の種類：'s' 文字、'i' input() の答え（文字）、'n' 数、'?' わからない
  function typeOf(ts, types) {
    if (!ts.length) return '?';
    if (isOp(ts[0], '(') && isOp(ts[ts.length - 1], ')') && split(ts.slice(1, -1), [',']).length === 1) return typeOf(ts.slice(1, -1), types);
    const add = split(ts, ['+', '-']);
    if (add.length > 1) {
      const k = add.map((x) => typeOf(x.part, types));
      if (k.every((x) => x === 'n')) return 'n';
      return k.some((x) => x === 's' || x === 'i') ? 's' : '?';
    }
    const mul = split(ts, ['*', '/', '%', '//', '**']);
    if (mul.length > 1) return mul.every((x) => typeOf(x.part, types) === 'n') ? 'n' : '?';
    if (isOp(ts[0], '-')) return typeOf(ts.slice(1), types);
    if (ts.length === 1) return ts[0].t === 'str' ? 's' : ts[0].t === 'num' ? 'n' : (types[ts[0].v] || '?');
    if (ts[0].t === 'id' && isOp(ts[1], '(')) {
      const f = ts[0].v;
      if (f === 'input') return 'i';
      if (f === 'str' || f === 'join') return 's';
      if (['int', 'float', 'len', 'random', 'round', 'abs'].includes(f) || REPORT.includes(f)) return 'n';
      return '?';
    }
    if (ts[0].t === 'id' && isOp(ts[1], '[')) return (types[ts[0].v + '[]']) || '?';
    return '?';
  }
  const show = (ts) => ts.map((x) => (x.t === 'str' ? '"' + x.v + '"' : x.v)).join('').slice(0, 24);

  function check(code, opt) {
    opt = opt || {};
    const lines = String(code || '').split('\n').map((l, k) => ({ n: k + 1, ts: toks(l) })).filter((x) => x.ts.length && !isOp(x.ts[0], '@'));
    // 作ってある名前（変数・引数・自分の命令）
    const known = new Set(opt.known || []);
    const funcs = new Set();
    const types = Object.assign({}, opt.types || {});
    const setType = (name, t) => { types[name] = types[name] === undefined || types[name] === t ? t : '?'; };
    const body = (ts) => { const p = ts.findIndex((x) => isOp(x, '=')); return p > 0 ? ts.slice(p + 1) : null; };
    lines.forEach(({ ts }) => {
      if (ts[0].t !== 'id') return;
      if (ts[0].v === 'def' && ts[1]) { funcs.add(ts[1].v); ts.slice(2).forEach((x) => { if (x.t === 'id') { known.add(x.v); types[x.v] = '?'; } }); return; }
      if (ts[0].v === 'for' && ts[1]) { known.add(ts[1].v); setType(ts[1].v, 'n'); return; }
      if (ts[1] && ts[1].t === 'op' && /^(=|\+=|-=|\*=|\/=)$/.test(ts[1].v)) known.add(ts[0].v);
    });
    // 種類は、使われる順にかかわらず決まるように2回まわす
    for (let pass = 0; pass < 2; pass++) {
      if (pass) Object.keys(types).forEach((k) => { if (!(opt.types || {})[k] && types[k] === '?') delete types[k]; });
      lines.forEach(({ ts }) => {
        if (ts[0].t !== 'id' || !isOp(ts[1], '=')) return;
        const v = body(ts);
        if (isOp(v[0], '[')) {
          const items = split(v.slice(1, -1), [',']).map((x) => typeOf(x.part, types));
          types[ts[0].v] = '?';
          if (items.length && items.every((x) => x === items[0])) types[ts[0].v + '[]'] = items[0];
          return;
        }
        setType(ts[0].v, typeOf(v, types));
      });
    }

    for (const { n, ts } of lines) {
      const at = (kind, msg) => ({ line: n, kind, msg });
      const isDef = ts[0].t === 'id' && ts[0].v === 'def';
      for (let k = 0; k < ts.length && !isDef; k++) {
        const x = ts[k];
        const next = ts[k + 1];
        const prev = ts[k - 1];
        if (x.t !== 'id' || KW.has(x.v)) {
          continue;
        }
        if (isOp(prev, '.')) continue;
        if (isOp(next, '(')) {
          // 名前を文字で書く命令
          const arg = ts[k + 2];
          if (x.v === 'key_pressed' || x.v === 'when_key_pressed') {
            if (arg && arg.t === 'id' && !known.has(arg.v)) return at('name', 'キーの名前は " " でかこもう。例：' + x.v + '("スペース")');
            if (arg && arg.t === 'str' && !KEYS.includes(arg.v) && !/^[a-z0-9]$/i.test(arg.v)) {
              const near = KEYS.find((q) => arg.v[0] === q[0]);
              return at('name', '「' + arg.v + '」というキーの名前はないよ。' + (near ? '"' + near + '" と書こう' : '"スペース" "右向き矢印" "左向き矢印" "上向き矢印" "下向き矢印" "a" などが使えるよ'));
            }
          }
          if (x.v === 'touching' && arg) {
            if (arg.t === 'id' && !known.has(arg.v)) return at('name', 'スプライトの名前は " " でかこもう。例：touching("ネコ")');
            if (arg.t === 'str' && opt.sprites && opt.sprites.length && !opt.sprites.includes(arg.v) && !/^(マウス|端|_)/.test(arg.v)) return at('name', '「' + arg.v + '」というスプライトはないよ。名前は ' + opt.sprites.map((q) => '"' + q + '"').join(' か ') + ' だよ');
          }
          continue;
        }
        if (/^(true|false)$/i.test(x.v)) return at('name', '「' + x.v + '」は、最初の1文字だけ大文字で ' + (x.v[0].toUpperCase() + x.v.slice(1).toLowerCase()) + ' と書こう');
        if (known.has(x.v)) continue;
        if (REPORT.includes(x.v)) return at('paren', x.v + ' のうしろに ( ) がいるよ。' + x.v + '() と書こう');
        if (funcs.has(x.v)) return at('paren', '作った命令を使うときは、' + x.v + '() のように ( ) をつけよう');
        return at('name', '「' + x.v + '」という変数は、まだないよ。文字なら "' + x.v + '" と " " でかこもう。変数なら、先に ' + x.v + ' = 0 のように作ろう');
      }
      if (!opt.types && !opt.checkTypes) continue;
      // 文字と数のまざり
      const parts = [];
      const collect = (list) => {
        parts.push(list);
        let d = 0; let from = -1;
        list.forEach((x, k) => {
          if (x.t === 'op' && (x.v === '(' || x.v === '[')) { if (d === 0) from = k; d++; }
          if (x.t === 'op' && (x.v === ')' || x.v === ']')) { d--; if (d === 0 && from >= 0) collect(list.slice(from + 1, k)); }
        });
      };
      let main = ts.filter((x, k) => !(k === ts.length - 1 && isOp(x, ':')));
      if (main[0].t === 'id' && ['if', 'elif', 'while', 'return'].includes(main[0].v)) main = main.slice(1);
      const asg = main.findIndex((x) => x.t === 'op' && /^(=|\+=|-=)$/.test(x.v));
      if (asg === 1 && main[1].v !== '=' && typeOf([main[0]], types) === 'n' && /[si]/.test(typeOf(main.slice(2), types))) return at('type', '数の変数に文字は足せないよ。int( ) で数にしよう');
      if (asg > 0) main = main.slice(asg + 1);
      collect(main);
      for (const p of parts) {
        for (const a of split(p, [','])) {
          for (const b of split(a.part, ['and', 'or', 'not'])) {
            const cmp = split(b.part, ['==', '!=', '<', '>', '<=', '>=']);
            if (cmp.length === 2) {
              const [l, r] = cmp.map((q) => typeOf(q.part, types));
              const s = 'si'.includes(l) ? 0 : 'si'.includes(r) ? 1 : -1;
              if (s >= 0 && (s ? l : r) === 'n') {
                const word = show(cmp[s].part);
                const num = show(cmp[1 - s].part);
                const isInput = (s ? r : l) === 'i';
                return at('type', '「' + word + '」は文字、「' + num + '」は数。文字と数は、くらべられないよ。' + (isInput && /^-?[\d.]+$/.test(num) && /^[=!]=$/.test(cmp[1].op) ? '"' + num + '" と " " でかこむか、input を int( ) でかこんで数にしよう' : 'int( ) でかこんで数にしよう'));
              }
            }
            for (const c of cmp) {
              const add = split(c.part, ['+', '-']);
              if (add.length < 2) {
                const mul = split(c.part, ['*', '/', '%']);
                const bad = mul.length > 1 && mul.find((q) => 'si'.includes(typeOf(q.part, types)));
                if (bad) return at('type', '「' + show(bad.part) + '」は文字だから、計算できないよ。int( ) で数にしよう。例：int(input("数は？"))');
                continue;
              }
              const k = add.map((q) => typeOf(q.part, types));
              const str = k.findIndex((q) => q === 's' || q === 'i');
              const num = k.indexOf('n');
              if (str >= 0 && add.some((q) => q.op === '-')) return at('type', '「' + show(add[str].part) + '」は文字だから、引き算できないよ。int( ) で数にしよう');
              if (str >= 0 && num >= 0) {
                if (k[str] === 'i' && !k.includes('s')) return at('type', 'input() の答え「' + show(add[str].part) + '」は文字だから、数と足せないよ。int( ) で数にしよう');
                return at('type', '「' + show(add[num].part) + '」は数だから、文字と + でつなげないよ。str(' + show(add[num].part) + ') で文字にしてからつなごう');
              }
              if (opt.needInt && k.filter((q) => q === 'i').length > 1 && !k.includes('s')) return at('type', 'input() の答えは文字だから、+ は「つなぐ」になるよ（3 と 4 なら 34）。int(input("…")) で数にしよう');
            }
          }
        }
      }
    }
    return null;
  }
  const api = { check, toks, typeOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.BlockPyCheck = api;
})(typeof window !== 'undefined' ? window : globalThis);
