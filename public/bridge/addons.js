// 「＋ 機能」：スプライトに、1クリックで機能を足す（/bridge/physics.js が読みこむ）
//  ・文字・数字の表示：文字のスプライトを作る。「文字を出す」ブロックで、ステージに好きな大きさの文字を出す
//    （文字は、1文字ずつコスチュームにして、クローンで並べる。ふつうの Scratch でも動く）
//  ・中身の定義と変数は「機能_」で始まり、コードエリアとパレットには出さない（physics.js がかくす）
(function () {
  'use strict';
  if (window.__baiAddons) return;
  const api = () => window.__blockAiApi;

  // ---------------------------------------------------------------
  // 小さな道具
  // ---------------------------------------------------------------
  function el(tag, attrs, kids) {
    const e = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => {
      if (k === 'text') e.textContent = v;
      else if (k === 'class') e.className = v;
      else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
      else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach((c) => c && e.appendChild(c));
    return e;
  }
  let idn = 0;
  const salt = Math.random().toString(36).slice(2, 7);
  const uid = (p) => (p || 'bai') + '_' + salt + '_' + (++idn).toString(36);

  // ---------------------------------------------------------------
  // ブロックを sb3 の形で作る
  //  式：数字・文字はそのまま。{v:'変数'} {l:'リスト'} {a:'引数'} {op, in, f} {menu}
  //  文：{op, in, f, sub:{SUBSTACK:[...]}, mut}
  // ---------------------------------------------------------------
  function Builder(vars, lists) {
    const blocks = {};
    const SH = { num: ['math_number', 'NUM'], int: ['math_integer', 'NUM'], whole: ['math_whole_number', 'NUM'], text: ['text', 'TEXT'] };
    function shadowFor(val, kind) {
      const id = uid('s');
      if (kind && typeof kind === 'object') { // メニューのかげ（例：コスチュームのえらぶところ）
        blocks[id] = { opcode: kind.op, next: null, parent: null, inputs: {}, fields: Object.fromEntries(Object.entries(kind.f).map(([k, v]) => [k, [v, null]])), shadow: true, topLevel: false };
        return id;
      }
      const [op, f] = SH[kind] || SH.text;
      blocks[id] = { opcode: op, next: null, parent: null, inputs: {}, fields: { [f]: [String(val), null] }, shadow: true, topLevel: false };
      return id;
    }
    function expr(e, parent, kind) {
      // 返り値：sb3 の input の形
      if (typeof e === 'number' || typeof e === 'string') {
        const sid = (kind && typeof kind === 'object')
          ? shadowFor(null, { op: kind.op, f: { [Object.keys(kind.f)[0]]: String(e) } })
          : shadowFor(e, kind || (typeof e === 'number' ? 'num' : 'text'));
        blocks[sid].parent = parent;
        return [1, sid];
      }
      const id = node(e, parent);
      if (e.shadow) return [1, id];
      if (kind === 'bool') return [2, id];
      const sid = shadowFor('', kind || 'text');
      blocks[sid].parent = parent;
      return [3, id, sid];
    }
    function node(e, parent) {
      const id = uid('b');
      if (e.v !== undefined) { blocks[id] = { opcode: 'data_variable', next: null, parent, inputs: {}, fields: { VARIABLE: [e.v, vars[e.v]] }, shadow: false, topLevel: false }; return id; }
      if (e.l !== undefined) { blocks[id] = { opcode: 'data_listcontents', next: null, parent, inputs: {}, fields: { LIST: [e.l, lists[e.l]] }, shadow: false, topLevel: false }; return id; }
      if (e.a !== undefined) { blocks[id] = { opcode: e.bool ? 'argument_reporter_boolean' : 'argument_reporter_string_number', next: null, parent, inputs: {}, fields: { VALUE: [e.a, null] }, shadow: false, topLevel: false }; return id; }
      const b = { opcode: e.op, next: null, parent, inputs: {}, fields: {}, shadow: !!e.shadow, topLevel: false };
      blocks[id] = b;
      Object.entries(e.f || {}).forEach(([k, v]) => {
        if (k === 'VARIABLE') b.fields[k] = [v, vars[v]];
        else if (k === 'LIST') b.fields[k] = [v, lists[v]];
        else b.fields[k] = [v, null];
      });
      Object.entries(e.in || {}).forEach(([k, v]) => {
        const kind = (e.kinds && e.kinds[k]) || (BOOL_IN.has(k) ? 'bool' : NUM_IN.has(k) ? 'num' : 'text');
        b.inputs[k] = expr(v, id, kind);
      });
      Object.entries(e.sub || {}).forEach(([k, list]) => {
        const first = stack(list, id);
        if (first) b.inputs[k] = [2, first];
      });
      if (e.mut) b.mutation = Object.assign({ tagName: 'mutation', children: [] }, e.mut);
      return id;
    }
    function stack(list, parent) {
      let first = null;
      let prev = null;
      (list || []).filter(Boolean).forEach((s) => {
        const id = node(s, prev || parent);
        if (prev) blocks[prev].next = id; else first = id;
        prev = id;
      });
      return first;
    }
    function script(hat, list, x, y) {
      const id = node(hat, null);
      blocks[id].topLevel = true;
      blocks[id].x = x; blocks[id].y = y;
      const first = stack(list, id);
      blocks[id].next = first;
      if (first) blocks[first].parent = id;
      return id;
    }
    // 定義ブロック：proc = {code, args:[{name, id, kind}], warp}
    function define(proc, list, x, y) {
      const protoId = uid('p');
      const defId = uid('d');
      const inputs = {};
      proc.args.forEach((a) => {
        const rid = uid('r');
        blocks[rid] = { opcode: a.kind === 'bool' ? 'argument_reporter_boolean' : 'argument_reporter_string_number', next: null, parent: protoId, inputs: {}, fields: { VALUE: [a.name, null] }, shadow: true, topLevel: false };
        inputs[a.id] = [1, rid];
      });
      blocks[protoId] = { opcode: 'procedures_prototype', next: null, parent: defId, inputs, fields: {}, shadow: true, topLevel: false, mutation: protoMut(proc) };
      blocks[defId] = { opcode: 'procedures_definition', next: null, parent: null, inputs: { custom_block: [1, protoId] }, fields: {}, shadow: false, topLevel: true, x, y };
      const first = stack(list, defId);
      blocks[defId].next = first;
      return defId;
    }
    return { blocks, script, define };
  }
  const BOOL_IN = new Set(['CONDITION', 'OPERAND', 'OPERAND1', 'OPERAND2']);
  const NUM_IN = new Set(['NUM', 'NUM1', 'NUM2', 'X', 'Y', 'TIMES', 'DURATION', 'CHANGE', 'SIZE', 'DEGREES', 'STEPS', 'FROM', 'TO', 'LETTER', 'INDEX', 'SECS']);
  function protoMut(proc) {
    return {
      tagName: 'mutation', children: [], proccode: proc.code,
      argumentids: JSON.stringify(proc.args.map((a) => a.id)),
      argumentnames: JSON.stringify(proc.args.map((a) => a.name)),
      argumentdefaults: JSON.stringify(proc.args.map((a) => (a.kind === 'bool' ? 'false' : ''))),
      warp: proc.warp ? 'true' : 'false'
    };
  }
  // 呼び出し
  function callP(proc, vals) {
    const inn = {};
    const kinds = {};
    proc.args.forEach((a, i) => { inn[a.id] = vals[i]; kinds[a.id] = a.kind === 'bool' ? 'bool' : 'text'; });
    return { op: 'procedures_call', in: inn, kinds, mut: { proccode: proc.code, argumentids: JSON.stringify(proc.args.map((a) => a.id)), warp: proc.warp ? 'true' : 'false' } };
  }

  // よく使うブロック
  const B = {
    set: (v, val) => ({ op: 'data_setvariableto', in: { VALUE: val }, f: { VARIABLE: v } }),
    change: (v, val) => ({ op: 'data_changevariableby', in: { VALUE: val }, kinds: { VALUE: 'num' }, f: { VARIABLE: v } }),
    add: (a, b) => ({ op: 'operator_add', in: { NUM1: a, NUM2: b } }),
    sub: (a, b) => ({ op: 'operator_subtract', in: { NUM1: a, NUM2: b } }),
    mul: (a, b) => ({ op: 'operator_multiply', in: { NUM1: a, NUM2: b } }),
    div: (a, b) => ({ op: 'operator_divide', in: { NUM1: a, NUM2: b } }),
    eq: (a, b) => ({ op: 'operator_equals', in: { OPERAND1: a, OPERAND2: b }, kinds: { OPERAND1: 'text', OPERAND2: 'text' } }),
    gt: (a, b) => ({ op: 'operator_gt', in: { OPERAND1: a, OPERAND2: b }, kinds: { OPERAND1: 'text', OPERAND2: 'text' } }),
    lt: (a, b) => ({ op: 'operator_lt', in: { OPERAND1: a, OPERAND2: b }, kinds: { OPERAND1: 'text', OPERAND2: 'text' } }),
    and: (a, b) => ({ op: 'operator_and', in: { OPERAND1: a, OPERAND2: b } }),
    or: (a, b) => ({ op: 'operator_or', in: { OPERAND1: a, OPERAND2: b } }),
    not: (a) => ({ op: 'operator_not', in: { OPERAND: a } }),
    join: (a, b) => ({ op: 'operator_join', in: { STRING1: a, STRING2: b } }),
    letter: (i, s) => ({ op: 'operator_letter_of', in: { LETTER: i, STRING: s }, kinds: { LETTER: 'num', STRING: 'text' } }),
    length: (s) => ({ op: 'operator_length', in: { STRING: s } }),
    IF: (c, body) => ({ op: 'control_if', in: { CONDITION: c }, sub: { SUBSTACK: body } }),
    IFELSE: (c, body, els) => ({ op: 'control_if_else', in: { CONDITION: c }, sub: { SUBSTACK: body, SUBSTACK2: els } }),
    repeat: (n, body) => ({ op: 'control_repeat', in: { TIMES: n }, sub: { SUBSTACK: body } }),
    forever: (body) => ({ op: 'control_forever', sub: { SUBSTACK: body } }),
    waitUntil: (c) => ({ op: 'control_wait_until', in: { CONDITION: c } }),
    stopThis: () => ({ op: 'control_stop', f: { STOP_OPTION: 'this script' }, mut: { hasnext: 'false' } }),
    deleteClone: () => ({ op: 'control_delete_this_clone' }),
    cloneMe: () => ({ op: 'control_create_clone_of', in: { CLONE_OPTION: { op: 'control_create_clone_of_menu', shadow: true, f: { CLONE_OPTION: '_myself_' } } } }),
    show: () => ({ op: 'looks_show' }),
    hide: () => ({ op: 'looks_hide' }),
    costumeTo: (e) => ({ op: 'looks_switchcostumeto', in: { COSTUME: typeof e === 'object' ? e : { op: 'looks_costume', shadow: true, f: { COSTUME: String(e) } } }, kinds: { COSTUME: { op: 'looks_costume', f: { COSTUME: '見本' } } } }),
    costumeName: () => ({ op: 'looks_costumenumbername', f: { NUMBER_NAME: 'name' } }),
    costumeNum: () => ({ op: 'looks_costumenumbername', f: { NUMBER_NAME: 'number' } }),
    size: () => ({ op: 'looks_size' }),
    xpos: () => ({ op: 'motion_xposition' }),
    ypos: () => ({ op: 'motion_yposition' }),
    gotoXY: (x, y) => ({ op: 'motion_gotoxy', in: { X: x, Y: y } }),
    item: (i, l) => ({ op: 'data_itemoflist', in: { INDEX: i }, kinds: { INDEX: 'int' }, f: { LIST: l } }),
    of: (prop, spriteName) => ({ op: 'sensing_of', f: { PROPERTY: prop }, in: { OBJECT: { op: 'sensing_of_object_menu', shadow: true, f: { OBJECT: spriteName } } } }),
    flag: () => ({ op: 'event_whenflagclicked' }),
    cloneHat: () => ({ op: 'control_start_as_clone' })
  };

  // ---------------------------------------------------------------
  // zip（sprite3 を作る。圧縮はしない）
  // ---------------------------------------------------------------
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function zip(files) {
    const enc = new TextEncoder();
    const parts = [];
    const central = [];
    let off = 0;
    files.forEach(({ name, data }) => {
      const nm = enc.encode(name);
      const u8 = typeof data === 'string' ? enc.encode(data) : data;
      const crc = crc32(u8);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint32(14, crc, true); h.setUint32(18, u8.length, true); h.setUint32(22, u8.length, true); h.setUint16(26, nm.length, true);
      parts.push(new Uint8Array(h.buffer), nm, u8);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
      c.setUint32(16, crc, true); c.setUint32(20, u8.length, true); c.setUint32(24, u8.length, true); c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
      central.push(new Uint8Array(c.buffer), nm);
      off += 30 + nm.length + u8.length;
    });
    const csize = central.reduce((s, p) => s + p.length, 0);
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
    const all = parts.concat(central, [new Uint8Array(e.buffer)]);
    const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
    let p = 0;
    all.forEach((x) => { out.set(x, p); p += x.length; });
    return out;
  }
  // md5（アセットの名前に使う）
  function md5(u8) {
    const K = new Uint32Array(64); for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296);
    const S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
    const len = u8.length;
    const n = (((len + 8) >>> 6) + 1) * 64;
    const m = new Uint8Array(n); m.set(u8); m[len] = 0x80;
    const dv = new DataView(m.buffer);
    dv.setUint32(n - 8, (len * 8) >>> 0, true); dv.setUint32(n - 4, Math.floor(len / 0x20000000), true);
    let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    for (let o = 0; o < n; o += 64) {
      let A = a0, Bq = b0, C = c0, D = d0;
      for (let i = 0; i < 64; i++) {
        let F, g;
        if (i < 16) { F = (Bq & C) | (~Bq & D); g = i; } else if (i < 32) { F = (D & Bq) | (~D & C); g = (5 * i + 1) % 16; } else if (i < 48) { F = Bq ^ C ^ D; g = (3 * i + 5) % 16; } else { F = C ^ (Bq | ~D); g = (7 * i) % 16; }
        F = (F + A + K[i] + dv.getUint32(o + g * 4, true)) >>> 0;
        A = D; D = C; C = Bq; Bq = (Bq + ((F << S[i]) | (F >>> (32 - S[i])))) >>> 0;
      }
      a0 = (a0 + A) >>> 0; b0 = (b0 + Bq) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
    }
    return [a0, b0, c0, d0].map((x) => [0, 1, 2, 3].map((k) => ((x >>> (8 * k)) & 255).toString(16).padStart(2, '0')).join('')).join('');
  }

  // ---------------------------------------------------------------
  // 文字・数字の表示
  // ---------------------------------------------------------------
  const TXT = {
    // 定義ブロック（引数の id は固定。作り直しても子どものブロックがつながったまま）
    show: { code: '文字を出す %s', args: [{ name: '文字', id: 'baiTxtArg1' }], warp: true },
    clear: { code: '文字を消す', args: [], warp: true },
    erase: { code: '機能_文字を けす', args: [], warp: true },
    draw: { code: '機能_文字を かく %s', args: [{ name: '文字', id: 'baiTxtArg2' }], warp: true },
    pick: { code: '機能_文字を えらぶ %s', args: [{ name: '文字', id: 'baiTxtArg3' }], warp: true },
    VARS: ['機能_世代', '機能_前の文字', '機能_前の大きさ', '機能_つくる', '機能_もとx', '機能_もとy', '機能_もとコス', '機能_i', '機能_はば', '機能_x', '機能_w', '機能_空白', '機能_文字のせってい', '機能_出している', '機能_しるし'],
    LIST: '機能_文字のはば',
    SAMPLE: '見本',
    UNKNOWN: '？'
  };
  const TXT_DEFAULTS = { font: 'maru', bold: true, color: '#222222', outline: 'white', align: 'center', extra: '' };
  const FONTS = {
    gothic: { label: 'ゴシック', stack: '"Hiragino Kaku Gothic ProN","Hiragino Sans","Yu Gothic","YuGothic","Meiryo","Noto Sans JP",sans-serif' },
    maru: { label: 'まるい', stack: '"Hiragino Maru Gothic ProN","Kosugi Maru","M PLUS Rounded 1c","Arial Rounded MT Bold","Yu Gothic","Meiryo","Noto Sans JP",sans-serif' },
    mincho: { label: '明朝', stack: '"Hiragino Mincho ProN","Yu Mincho","YuMincho","MS PMincho","Noto Serif JP",serif' }
  };
  const COLORS = [['黒', '#222222'], ['白', '#ffffff'], ['赤', '#e53935'], ['オレンジ', '#fb8c00'], ['黄', '#fdd835'], ['緑', '#43a047'], ['水色', '#29b6f6'], ['青', '#1e5fd8'], ['むらさき', '#8e24aa'], ['ピンク', '#ec407a']];
  const ALIGN = { left: '左', center: '中央', right: '右' };
  const GLYPH_H = 64; // コスチュームの高さ（bitmapResolution 2 なので、ステージでは 32）
  const SPACE_W = 9; // 半角の空白のはば（ステージの大きさ）

  function baseChars() {
    let s = '';
    for (let c = 0x21; c <= 0x7e; c++) s += String.fromCharCode(c);
    for (let c = 0x3041; c <= 0x3096; c++) s += String.fromCharCode(c);
    for (let c = 0x30a1; c <= 0x30fa; c++) s += String.fromCharCode(c);
    s += '０１２３４５６７８９ー、。・「」『』！？：；（）～…♪★☆♥●○■□▲△▼▽→←↑↓＋－×÷＝％＆＃＠／々〜';
    return s;
  }
  function charList(extra) {
    const seen = new Set();
    const out = [];
    Array.from(baseChars() + (extra || '')).forEach((c) => {
      if (/\s/.test(c) || seen.has(c)) return;
      seen.add(c);
      out.push(c);
    });
    if (!seen.has(TXT.UNKNOWN)) out.push(TXT.UNKNOWN);
    return out;
  }

  // 1文字を絵にする → { png(Uint8Array), w, h, adv }
  function renderGlyph(ch, st) {
    const f = (FONTS[st.font] || FONTS.maru).stack;
    const size = GLYPH_H * 0.78;
    const ow = st.outline === 'none' ? 0 : Math.round(GLYPH_H * 0.09);
    const cv = document.createElement('canvas');
    const ctx = cv.getContext('2d');
    ctx.font = (st.bold ? 'bold ' : '') + size + 'px ' + f;
    const adv = Math.max(4, ctx.measureText(ch).width);
    const w = Math.ceil(adv + ow * 2 + 2);
    const h = GLYPH_H + ow * 2;
    cv.width = w; cv.height = h;
    ctx.font = (st.bold ? 'bold ' : '') + size + 'px ' + f;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const cx = w / 2;
    const cy = h / 2 + GLYPH_H * 0.04;
    if (ow) {
      ctx.lineJoin = 'round';
      ctx.lineWidth = ow * 2;
      ctx.strokeStyle = st.outline === 'black' ? '#111111' : '#ffffff';
      ctx.strokeText(ch, cx, cy);
    }
    ctx.fillStyle = st.color || '#222222';
    ctx.fillText(ch, cx, cy);
    return { canvas: cv, w, h, adv: adv / 2 }; // adv はステージの大きさ（2で割る）
  }
  function canvasPng(cv) {
    return new Promise((res) => cv.toBlob((b) => b.arrayBuffer().then((ab) => res(new Uint8Array(ab))), 'image/png'));
  }
  // 見本のコスチューム（止まっているとき、ステージで見える）
  function sampleCanvas(st) {
    const g = renderGlyph('Aあ', Object.assign({}, st));
    return g;
  }

  async function makeCostumes(st, chars) {
    const out = [];
    const sm = sampleCanvas(st);
    const sPng = await canvasPng(sm.canvas);
    out.push({ name: TXT.SAMPLE, png: sPng, w: sm.w, h: sm.h, adv: 0 });
    for (const ch of chars) {
      const g = renderGlyph(ch, st);
      out.push({ name: ch, png: await canvasPng(g.canvas), w: g.w, h: g.h, adv: Math.round(g.adv * 100) / 100 });
    }
    return out;
  }

  // 文字のブロック（定義・クローン・れい）
  function textBlocks(spriteName, varIds, listIds, st, opts) {
    const bl = Builder(varIds, listIds);
    const V = (n) => ({ v: n });
    const A = (n) => ({ a: n });
    const alignK = st.align === 'left' ? 0 : st.align === 'right' ? 1 : 0.5;
    const scale = B.div(B.size(), 100);
    // 文字を出す（子どもが使う）
    bl.define(TXT.show, [callP(TXT.draw, [A('文字')])], 0, 0);
    bl.define(TXT.clear, [callP(TXT.erase, [])], 0, 160);
    bl.define(TXT.erase, [B.change('機能_世代', 1), B.set('機能_前の文字', ''), B.set('機能_出している', 0), B.show()], 900, 1500);
    // 1文字えらぶ：コスチュームを変えて、はばを 機能_w に
    bl.define(TXT.pick, [
      B.set('機能_空白', 0),
      B.IF(B.eq(B.length(A('文字')), 0), [B.set('機能_空白', 1), B.set('機能_w', 0), B.stopThis()]),
      B.IF(B.eq(B.join('[', B.join(A('文字'), ']')), '[ ]'), [B.set('機能_空白', 1), B.set('機能_w', SPACE_W), B.stopThis()]),
      B.costumeTo(A('文字')),
      B.IF(B.not(B.eq(B.costumeName(), A('文字'))), [B.costumeTo(TXT.UNKNOWN)]),
      B.set('機能_w', B.item(B.costumeNum(), TXT.LIST))
    ], 900, 0);
    // かく
    bl.define(TXT.draw, [
      B.set('機能_もとコス', B.costumeName()),
      // はばを足しながら、どのコスチュームを使うかの「しるし」を作る（Scratch の「=」は大文字と小文字を同じとみなすので、文字ではくらべない）
      B.set('機能_はば', 0),
      B.set('機能_i', 0),
      B.set('機能_しるし', '#'),
      B.repeat(B.length(A('文字')), [
        B.change('機能_i', 1), callP(TXT.pick, [B.letter(V('機能_i'), A('文字'))]), B.change('機能_はば', V('機能_w')),
        B.set('機能_しるし', B.join(V('機能_しるし'), B.join(V('機能_空白'), B.join(B.costumeNum(), ','))))
      ]),
      // 前と同じなら、作り直さない（ずっと「文字を出す」をくり返しても軽い）
      B.IF(B.and(B.eq(V('機能_しるし'), V('機能_前の文字')), B.and(B.eq(B.size(), V('機能_前の大きさ')), B.eq(V('機能_出している'), 1))), [B.costumeTo(V('機能_もとコス')), B.stopThis()]),
      B.set('機能_前の文字', V('機能_しるし')),
      B.set('機能_前の大きさ', B.size()),
      B.change('機能_世代', 1),
      B.set('機能_出している', 1),
      B.set('機能_もとx', B.xpos()),
      B.set('機能_もとy', B.ypos()),
      B.hide(),
      B.set('機能_x', B.sub(V('機能_もとx'), B.mul(B.mul(V('機能_はば'), scale), alignK))),
      B.set('機能_i', 0),
      B.set('機能_つくる', 1),
      B.repeat(B.length(A('文字')), [
        B.change('機能_i', 1),
        callP(TXT.pick, [B.letter(V('機能_i'), A('文字'))]),
        B.IF(B.eq(V('機能_空白'), 0), [B.gotoXY(B.add(V('機能_x'), B.mul(V('機能_w'), B.div(B.size(), 200))), V('機能_もとy')), B.cloneMe()]),
        B.change('機能_x', B.mul(V('機能_w'), scale))
      ]),
      B.set('機能_つくる', 0),
      B.gotoXY(V('機能_もとx'), V('機能_もとy')),
      B.costumeTo(V('機能_もとコス'))
    ], 900, 600);
    // 文字のクローン：見せて、次に書きかえるまで待って、消える
    bl.script(B.cloneHat(), [
      B.IF(B.eq(V('機能_つくる'), 1), [
        B.show(),
        B.waitUntil(B.not(B.eq(B.of('機能_世代', spriteName), V('機能_世代')))),
        B.deleteClone()
      ])
    ], 0, 560);
    // れい（子どもが見て、まねできるように）
    if (opts && opts.example) {
      bl.script(B.flag(), [{ op: 'looks_gotofrontback', f: { FRONT_BACK: 'front' } }, callP(TXT.show, ['こんにちは！'])], 0, 300);
    }
    return bl.blocks;
  }

  function newVarId() { return uid('v'); }

  // 新しい文字スプライトを作る
  async function createTextSprite(vm, st) {
    st = Object.assign({}, TXT_DEFAULTS, st || {});
    const names = new Set(vm.runtime.targets.filter((t) => !t.isStage).map((t) => t.getName()));
    let name = '文字';
    for (let i = 2; names.has(name); i++) name = '文字' + i;
    const chars = charList(st.extra);
    const cos = await makeCostumes(st, chars);
    const varIds = {};
    TXT.VARS.forEach((n) => { varIds[n] = newVarId(); });
    const listIds = { [TXT.LIST]: newVarId() };
    const blocks = textBlocks(name, varIds, listIds, st, { example: true });
    const variables = {};
    TXT.VARS.forEach((n) => { variables[varIds[n]] = [n, n === '機能_文字のせってい' ? JSON.stringify(st) : n === '機能_世代' ? 0 : '']; });
    const files = [];
    const costumes = cos.map((c) => {
      const id = md5(c.png);
      if (!files.some((f) => f.name === id + '.png')) files.push({ name: id + '.png', data: c.png });
      return { name: c.name, bitmapResolution: 2, dataFormat: 'png', assetId: id, md5ext: id + '.png', rotationCenterX: c.w / 2, rotationCenterY: c.h / 2 };
    });
    const sprite = {
      isStage: false, name, variables, lists: { [listIds[TXT.LIST]]: [TXT.LIST, cos.map((c) => c.adv)] }, broadcasts: {}, blocks, comments: {},
      currentCostume: 0, costumes, sounds: [], volume: 100, visible: true, x: 0, y: 120, size: 100, direction: 90, draggable: false, rotationStyle: "don't rotate"
    };
    files.unshift({ name: 'sprite.json', data: JSON.stringify(sprite) });
    await vm.addSprite(zip(files).buffer);
    const t = vm.runtime.targets.find((x) => x.isOriginal && x.getName() === name);
    return t;
  }

  // ---- 文字スプライトかどうか・設定 ----
  function procCodes(t) {
    const out = {};
    Object.values(t.blocks._blocks).forEach((b) => {
      if (b.opcode === 'procedures_prototype' && b.mutation) out[b.mutation.proccode] = b;
    });
    return out;
  }
  function isTextSprite(t) { return !!(t && !t.isStage && procCodes(t)[TXT.draw.code]); }
  function localVar(t, name, type) { return Object.values(t.variables).find((v) => v.name === name && (v.type || '') === (type || '')); }
  function textSettings(t) {
    const v = localVar(t, '機能_文字のせってい');
    let st = {};
    try { st = JSON.parse(v && v.value) || {}; } catch (e) { st = {}; }
    return Object.assign({}, TXT_DEFAULTS, st);
  }
  // このスプライトのブロックに書いた文字（漢字など）を集める
  function usedChars(t) {
    let s = '';
    Object.values(t.blocks._blocks).forEach((b) => {
      if (b.opcode === 'text' && b.fields && b.fields.TEXT) s += String(b.fields.TEXT.value);
    });
    return s;
  }
  // 足りない文字だけ、コスチュームを足す（ふつうの Scratch でも出るように、作品に入れておく）
  async function addMissingGlyphs(vm, t) {
    if (!isTextSprite(t)) return 0;
    const st = textSettings(t);
    const have = new Set(t.getCostumes().map((c) => c.name));
    const want = charList(st.extra + usedChars(t)).filter((c) => !have.has(c));
    if (!want.length) return 0;
    const list = localVar(t, TXT.LIST, 'list');
    const advOf = {};
    t.getCostumes().forEach((c, i) => { advOf[c.name] = list && Array.isArray(list.value) ? Number(list.value[i]) || 0 : 0; });
    const Storage = vm.runtime.storage;
    const cur = t.currentCostume;
    const added = [];
    const names = [];
    for (const ch of want) {
      const g = renderGlyph(ch, st);
      const png = await canvasPng(g.canvas);
      advOf[ch] = Math.round(g.adv * 100) / 100;
      const asset = Storage.createAsset(Storage.AssetType.ImageBitmap, Storage.DataFormat.PNG, png, null, true);
      added.push({ name: ch, bitmapResolution: 2, rotationCenterX: g.w / 2, rotationCenterY: g.h / 2, asset, assetId: asset.assetId, md5: asset.assetId + '.png', dataFormat: 'png' });
      names.push(ch);
    }
    await addCostumesQuiet(vm, t, added);
    added.forEach((c, k) => { const i = t.getCostumes().indexOf(c); if (i >= 0 && c.name !== names[k]) { try { t.renameCostume(i, names[k]); } catch (e) { /* noop */ } } });
    if (list) list.value = t.getCostumes().map((c) => advOf[c.name] || 0);
    t.setCostume(cur);
    vm.emitTargetsUpdate();
    return want.length;
  }

  // ---- 文字スプライトを作り直す（設定を変えたとき・漢字を足したとき） ----
  async function rebuildText(vm, t, st) {
    st = Object.assign({}, textSettings(t), st || {});
    const chars = charList(st.extra + usedChars(t));
    const cos = await makeCostumes(st, chars);
    const Storage = vm.runtime.storage;
    // コスチュームを入れかえる（「見本」以外の自分のコスチュームはのこす）
    const keep = t.getCostumes().filter((c) => c.name !== TXT.SAMPLE && !isGlyphName(c.name));
    // まずぜんぶ足して、そのあと古いものを消す（コスチューム0こにはできないので）
    const before = t.getCostumes().length;
    const added = [];
    for (const c of cos) {
      const asset = Storage.createAsset(Storage.AssetType.ImageBitmap, Storage.DataFormat.PNG, c.png, null, true);
      const costume = { name: c.name, bitmapResolution: 2, rotationCenterX: c.w / 2, rotationCenterY: c.h / 2, asset, assetId: asset.assetId, md5: asset.assetId + '.png', dataFormat: 'png' };
      added.push(costume);
    }
    await addCostumesQuiet(vm, t, added);
    // 古いもの（前のぶん）を、後ろから消す
    for (let i = before - 1; i >= 0; i--) {
      const c = t.getCostumes()[i];
      if (keep.indexOf(c) >= 0) continue;
      t.deleteCostume(i);
    }
    // 足したときに名前が「あ2」などになっていたら直す（足したものは、同じものがコスチュームの中に入っている）
    added.forEach((c, k) => {
      const i = t.getCostumes().indexOf(c);
      if (i >= 0 && c.name !== cos[k].name) { try { t.renameCostume(i, cos[k].name); } catch (e) { /* noop */ } }
    });
    // はばのリストと、定義ブロック
    const list = localVar(t, TXT.LIST, 'list');
    if (list) list.value = t.getCostumes().map((c) => { const k = cos.find((x) => x.name === c.name); return k ? k.adv : 0; });
    const sv = localVar(t, '機能_文字のせってい');
    if (sv) sv.value = JSON.stringify(st);
    reinstallTextDefs(vm, t, st);
    t.setCostume(Math.max(0, t.getCostumes().findIndex((c) => c.name === TXT.SAMPLE)));
    vm.runtime.emitProjectChanged();
    vm.emitTargetsUpdate();
  }
  function isGlyphName(n) { return Array.from(n).length === 1; }
  // コスチュームをたくさん足す（1こずつ「作品が変わった」を出さない）
  async function addCostumesQuiet(vm, t, list) {
    const emit = vm.emitTargetsUpdate;
    vm.emitTargetsUpdate = function () {};
    try {
      for (const c of list) await vm.addCostume(c.md5, c, t.id); // じゅんばんどおりに
    } finally { vm.emitTargetsUpdate = emit; }
  }
  // 定義ブロックを入れなおす（そろえを変えたとき・名前が変わったとき）
  function reinstallTextDefs(vm, t, st) {
    const Bk = t.blocks._blocks;
    const codes = [TXT.show.code, TXT.clear.code, TXT.erase.code, TXT.draw.code, TXT.pick.code];
    const pos = {};
    const kill = [];
    t.blocks._scripts.slice().forEach((id) => {
      const b = Bk[id];
      if (!b) return;
      if (b.opcode === 'procedures_definition') {
        const p = Bk[b.inputs.custom_block && b.inputs.custom_block.block];
        const code = p && p.mutation && p.mutation.proccode;
        if (codes.indexOf(code) >= 0) { pos[code] = { x: b.x, y: b.y }; kill.push(id); }
      } else if (b.opcode === 'control_start_as_clone' && isTextCloneScript(Bk, b)) { pos.clone = { x: b.x, y: b.y }; kill.push(id); }
    });
    bulkDelete(t, kill);
    const varIds = {};
    TXT.VARS.forEach((n) => {
      let v = localVar(t, n);
      if (!v) { const id = newVarId(); t.createVariable(id, n, ''); v = t.variables[id]; }
      varIds[n] = v.id;
    });
    let l = localVar(t, TXT.LIST, 'list');
    if (!l) { const id = newVarId(); t.createVariable(id, TXT.LIST, 'list'); l = t.variables[id]; }
    const sb3 = textBlocks(t.getName(), varIds, { [TXT.LIST]: l.id }, st, { example: false });
    const vmBlocks = sb3ToVm(sb3);
    vmBlocks.forEach((b) => {
      if (!b.topLevel) return;
      let code = null;
      if (b.opcode === 'procedures_definition') { const p = vmBlocks.find((x) => x.id === b.inputs.custom_block.block); code = p.mutation.proccode; } else code = 'clone';
      const p = pos[code];
      if (p) { b.x = p.x; b.y = p.y; }
    });
    bulkCreate(t, vmBlocks);
    if (vm.editingTarget === t) vm.emitWorkspaceUpdate();
  }
  function isTextCloneScript(Bk, hat) {
    const f = Bk[hat.next];
    if (!f || f.opcode !== 'control_if') return false;
    const c = Bk[f.inputs.CONDITION && f.inputs.CONDITION.block];
    const v = c && Bk[c.inputs.OPERAND1 && c.inputs.OPERAND1.block];
    return !!(v && v.opcode === 'data_variable' && v.fields.VARIABLE.value === '機能_つくる');
  }
  // sb3 のブロック → VM のブロック
  function sb3ToVm(map) {
    return Object.entries(map).map(([id, b]) => {
      const inputs = {};
      Object.entries(b.inputs || {}).forEach(([k, v]) => {
        if (v[0] === 1) inputs[k] = { name: k, block: v[1], shadow: v[1] };
        else if (v[0] === 2) inputs[k] = { name: k, block: v[1], shadow: null };
        else inputs[k] = { name: k, block: v[1], shadow: v[2] };
      });
      const fields = {};
      Object.entries(b.fields || {}).forEach(([k, v]) => {
        fields[k] = { name: k, value: v[0] };
        if (v[1]) fields[k].id = v[1];
        if (k === 'VARIABLE') fields[k].variableType = '';
        if (k === 'LIST') fields[k].variableType = 'list';
        if (k === 'BROADCAST_OPTION') fields[k].variableType = 'broadcast_msg';
      });
      const out = { id, opcode: b.opcode, next: b.next, parent: b.parent, inputs, fields, shadow: b.shadow, topLevel: b.topLevel };
      if (b.topLevel) { out.x = b.x; out.y = b.y; }
      if (b.mutation) out.mutation = b.mutation;
      return out;
    });
  }
  function bulkDelete(t, topIds) {
    const Bk = t.blocks._blocks;
    topIds.forEach((top) => {
      if (!Bk[top]) return;
      t.blocks._deleteScript(top);
      const st = [top];
      while (st.length) {
        const id = st.pop();
        const b = Bk[id];
        if (!b) continue;
        if (b.next) st.push(b.next);
        Object.values(b.inputs || {}).forEach((inp) => { if (inp.block) st.push(inp.block); if (inp.shadow && inp.shadow !== inp.block) st.push(inp.shadow); });
        delete Bk[id];
      }
    });
    t.blocks.resetCache();
  }
  function bulkCreate(t, blocks) {
    const Bk = t.blocks._blocks;
    blocks.forEach((b) => { if (Bk[b.id]) return; Bk[b.id] = b; if (b.topLevel) t.blocks._addScript(b.id); });
    t.blocks.resetCache();
  }

  // 名前が変わった・コピーしたとき：クローンが見る「(機能_世代) の [スプライト]」の名前を直す
  function fixTextNames(vm) {
    vm.runtime.targets.forEach((t) => {
      if (!t.isOriginal || !isTextSprite(t)) return;
      const Bk = t.blocks._blocks;
      let bad = false;
      Object.values(Bk).forEach((b) => {
        if (b.opcode === 'sensing_of_object_menu' && b.fields.OBJECT && b.fields.OBJECT.value !== t.getName()) {
          const parent = Bk[b.parent];
          if (parent && parent.fields && parent.fields.PROPERTY && parent.fields.PROPERTY.value === '機能_世代') { b.fields.OBJECT.value = t.getName(); bad = true; }
        }
      });
      if (bad) { t.blocks.resetCache(); if (vm.editingTarget === t) vm.emitWorkspaceUpdate(); }
    });
  }
  // 止めたとき：文字を出していた文字スプライトを、また見えるようにする（ステージで動かせるように）
  function onStop(vm) {
    vm.runtime.targets.forEach((t) => {
      if (!t.isOriginal || !isTextSprite(t)) return;
      const v = localVar(t, '機能_出している');
      if (v && String(v.value) === '1') {
        v.value = 0;
        const pv = localVar(t, '機能_前の文字');
        if (pv) pv.value = '';
        t.setVisible(true);
      }
    });
  }

  // ---------------------------------------------------------------
  // 機能を入れる・はずす（共通）
  //  ・定義ブロックと、旗のスクリプト（最初のブロックが「〜の じゅんび」）をまとめて入れかえる
  //  ・設定は「機能_〜のせってい」変数（このスプライトのみ）に JSON で入れる（作品に保存される）
  // ---------------------------------------------------------------
  function ensureVar(target, name, type) {
    let v = localVar(target, name, type || '');
    if (!v) { const id = newVarId(); target.createVariable(id, name, type || ''); v = target.variables[id]; }
    return v.id;
  }
  function protoOf(t, code) { return procCodes(t)[code] || null; }
  function featureTops(t, codes) {
    const Bk = t.blocks._blocks;
    const set = new Set(codes);
    const out = {};
    t.blocks._scripts.forEach((id) => {
      const b = Bk[id];
      if (!b) return;
      if (b.opcode === 'procedures_definition') {
        const p = Bk[b.inputs.custom_block && b.inputs.custom_block.block];
        if (p && p.mutation && set.has(p.mutation.proccode)) out[p.mutation.proccode] = id;
      } else if (b.opcode === 'event_whenflagclicked' && b.next && Bk[b.next] && Bk[b.next].opcode === 'procedures_call' && set.has(Bk[b.next].mutation.proccode)) {
        out['flag:' + Bk[b.next].mutation.proccode] = id;
      }
    });
    return out;
  }
  function replaceFeature(vm, t, codes, sb3) {
    const Bk = t.blocks._blocks;
    const old = featureTops(t, codes);
    const pos = {};
    Object.entries(old).forEach(([k, id]) => { pos[k] = { x: Bk[id].x, y: Bk[id].y }; });
    bulkDelete(t, Object.values(old));
    if (sb3) {
      const vmBlocks = sb3ToVm(sb3);
      const tops = t.blocks.getScripts().map((id) => Bk[id]).filter(Boolean);
      const right = tops.length ? Math.max(...tops.map((b) => b.x || 0)) + 600 : 400;
      let y = 0;
      vmBlocks.forEach((b) => {
        if (!b.topLevel) return;
        let key;
        if (b.opcode === 'procedures_definition') key = vmBlocks.find((x) => x.id === b.inputs.custom_block.block).mutation.proccode;
        else { const n = vmBlocks.find((x) => x.id === b.next); key = 'flag:' + (n && n.mutation ? n.mutation.proccode : ''); }
        if (pos[key]) { b.x = pos[key].x; b.y = pos[key].y; } else { b.x = right + (b.x || 0); b.y = y + (b.y || 0); }
      });
      bulkCreate(t, vmBlocks);
    }
    if (vm.editingTarget === t) vm.emitWorkspaceUpdate();
    vm.runtime.emitProjectChanged();
  }
  function readJSONVar(t, name, defs) {
    const v = localVar(t, name);
    let o = null;
    try { o = v ? JSON.parse(v.value) : null; } catch (e) { o = null; }
    return o ? Object.assign({}, defs, o) : null;
  }
  function physicsOn(t) {
    try { const P = window.__baiPhysicsUIApi; return !!(P && P.readInfo(t).enabled); } catch (e) { return false; }
  }
  function spriteNames(vm, except) { return vm.runtime.targets.filter((x) => x.isOriginal && !x.isStage && x !== except).map((x) => x.getName()); }

  // ---------------------------------------------------------------
  // 敵の動き
  // ---------------------------------------------------------------
  const ENEMY = {
    setup: { code: '機能_敵の じゅんび', args: [], warp: true },
    step: { code: '機能_敵の 1コマ', args: [], warp: true },
    stop: { code: '敵の動きを 止める', args: [], warp: true },
    go: { code: '敵の動きを はじめる', args: [], warp: true },
    VARS: ['機能_敵_動く', '機能_敵_もとx', '機能_敵_もとy', '機能_敵_むき', '機能_敵_vx', '機能_敵_vy', '機能_敵_前x', '機能_敵_止', '機能_敵_次', '機能_敵_dx', '機能_敵_dy', '機能_敵_きょり'],
    SET: '機能_敵のせってい'
  };
  const ENEMY_DEFAULTS = { type: 'chase', target: '', speed: 3, range: 120, every: 2, power: 12 };
  const ENEMY_TYPES = { chase: '追いかける', patrol: '行ったり来たり', random: 'ランダムに歩く', jump: 'とびはねる' };
  const ecodes = () => [ENEMY.setup.code, ENEMY.step.code, ENEMY.stop.code, ENEMY.go.code];
  const sqrt = (e) => ({ op: 'operator_mathop', f: { OPERATOR: 'sqrt' }, in: { NUM: e } });
  const absE = (e) => ({ op: 'operator_mathop', f: { OPERATOR: 'abs' }, in: { NUM: e } });
  const timerE = () => ({ op: 'sensing_timer' });
  const randE = (a, b) => ({ op: 'operator_random', in: { FROM: a, TO: b } });
  const pointDir = (d) => ({ op: 'motion_pointindirection', in: { DIRECTION: d }, kinds: { DIRECTION: { op: 'math_angle', f: { NUM: '90' } } } });
  const rotStyle = (v) => ({ op: 'motion_setrotationstyle', f: { STYLE: v } });
  const changeX = (e) => ({ op: 'motion_changexby', in: { DX: e }, kinds: { DX: 'num' } });
  const changeY = (e) => ({ op: 'motion_changeyby', in: { DY: e }, kinds: { DY: 'num' } });
  const setY = (e) => ({ op: 'motion_sety', in: { Y: e } });
  const ofXY = (prop, name) => B.of(prop, name);
  const touchingEdge = () => ({ op: 'sensing_touchingobject', in: { TOUCHINGOBJECTMENU: { op: 'sensing_touchingobjectmenu', shadow: true, f: { TOUCHINGOBJECTMENU: '_edge_' } } } });
  const touchingSprite = (n) => ({ op: 'sensing_touchingobject', in: { TOUCHINGOBJECTMENU: { op: 'sensing_touchingobjectmenu', shadow: true, f: { TOUCHINGOBJECTMENU: n } } } });

  function enemyBlocks(t, st, ids) {
    const bl = Builder(ids.vars, {});
    const V = (n) => ({ v: n });
    const phys = !!st.physics;
    const sp = Number(st.speed) || 3;
    const PVX = '🤖物理_速さx';
    // 横に動く（物理なら速さを決める。物理がなければ、そのまま動く）
    const moveX = (e) => (phys ? B.set(PVX, e) : changeX(e));
    const face = [B.IF(B.gt(V('機能_敵_むき'), 0), [pointDir(90)]), B.IF(B.lt(V('機能_敵_むき'), 0), [pointDir(-90)])];
    let body = [];
    if (st.type === 'chase' && st.target) {
      body = [
        B.set('機能_敵_dx', B.sub(ofXY('x position', st.target), B.xpos())),
        B.set('機能_敵_dy', B.sub(ofXY('y position', st.target), B.ypos())),
        B.set('機能_敵_きょり', sqrt(B.add(B.mul(V('機能_敵_dx'), V('機能_敵_dx')), B.mul(V('機能_敵_dy'), V('機能_敵_dy'))))),
        B.IF(B.gt(absE(V('機能_敵_dx')), 3), [B.set('機能_敵_むき', B.div(V('機能_敵_dx'), absE(V('機能_敵_dx'))))])
      ].concat(face, phys
        ? [B.IFELSE(B.gt(absE(V('機能_敵_dx')), 3), [moveX(B.mul(V('機能_敵_むき'), sp))], [moveX(0)])]
        : [B.IF(B.gt(V('機能_敵_きょり'), sp), [changeX(B.mul(sp, B.div(V('機能_敵_dx'), V('機能_敵_きょり')))), changeY(B.mul(sp, B.div(V('機能_敵_dy'), V('機能_敵_きょり'))))])]);
    } else if (st.type === 'patrol') {
      const R = Number(st.range) || 120;
      body = [
        B.IF(B.or(B.and(B.gt(B.xpos(), B.add(V('機能_敵_もとx'), R)), B.gt(V('機能_敵_むき'), 0)), B.and(B.lt(B.xpos(), B.sub(V('機能_敵_もとx'), R)), B.lt(V('機能_敵_むき'), 0))), [B.set('機能_敵_むき', B.sub(0, V('機能_敵_むき')))]),
        // かべで止まったら、向きを変える
        B.IFELSE(B.lt(absE(B.sub(B.xpos(), V('機能_敵_前x'))), 0.2), [B.change('機能_敵_止', 1)], [B.set('機能_敵_止', 0)]),
        B.IF(B.gt(V('機能_敵_止'), 5), [B.set('機能_敵_むき', B.sub(0, V('機能_敵_むき'))), B.set('機能_敵_止', 0)]),
        B.set('機能_敵_前x', B.xpos())
      ].concat(face, [moveX(B.mul(V('機能_敵_むき'), sp))]);
    } else if (st.type === 'random') {
      const turn = phys
        ? [B.set('機能_敵_むき', B.sub(B.mul(randE(0, 1), 2), 1))]
        : [B.set('機能_敵_vx', randE(-10, 10)), B.set('機能_敵_vy', randE(-10, 10)),
          B.set('機能_敵_きょり', sqrt(B.add(B.mul(V('機能_敵_vx'), V('機能_敵_vx')), B.mul(V('機能_敵_vy'), V('機能_敵_vy'))))),
          B.IF(B.gt(V('機能_敵_きょり'), 0), [B.set('機能_敵_vx', B.mul(sp, B.div(V('機能_敵_vx'), V('機能_敵_きょり')))), B.set('機能_敵_vy', B.mul(sp, B.div(V('機能_敵_vy'), V('機能_敵_きょり'))))]),
          B.set('機能_敵_むき', V('機能_敵_vx'))];
      body = [
        B.IF(B.gt(timerE(), V('機能_敵_次')), turn.concat([B.set('機能_敵_次', B.add(timerE(), randE(1, 2.5)))])),
        B.IF(touchingEdge(), phys ? [B.set('機能_敵_むき', B.sub(0, V('機能_敵_むき')))] : [B.set('機能_敵_vx', B.sub(0, V('機能_敵_vx'))), B.set('機能_敵_vy', B.sub(0, V('機能_敵_vy'))), B.set('機能_敵_むき', V('機能_敵_vx')), changeX(B.mul(V('機能_敵_vx'), 2)), changeY(B.mul(V('機能_敵_vy'), 2))])
      ].concat(face, phys ? [moveX(B.mul(V('機能_敵_むき'), sp))] : [changeX(V('機能_敵_vx')), changeY(V('機能_敵_vy'))]);
    } else if (st.type === 'jump') {
      const every = Number(st.every) || 2;
      const pw = Number(st.power) || 12;
      const jp = phys && protoOf(t, '物理でジャンプ %s');
      if (jp) {
        const argIds = JSON.parse(jp.mutation.argumentids);
        body = [B.IF(B.gt(timerE(), V('機能_敵_次')), [
          { op: 'procedures_call', in: { [argIds[0]]: pw }, kinds: { [argIds[0]]: 'text' }, mut: { proccode: '物理でジャンプ %s', argumentids: jp.mutation.argumentids, warp: jp.mutation.warp || 'false' } },
          B.set('機能_敵_次', B.add(timerE(), every))
        ])];
      } else {
        body = [
          B.IF(B.and(B.gt(timerE(), V('機能_敵_次')), B.not(B.gt(B.ypos(), B.add(V('機能_敵_もとy'), 0.5)))), [B.set('機能_敵_vy', pw), B.set('機能_敵_次', B.add(timerE(), every))]),
          changeY(V('機能_敵_vy')),
          B.change('機能_敵_vy', -1),
          B.IF(B.lt(B.ypos(), V('機能_敵_もとy')), [setY(V('機能_敵_もとy')), B.set('機能_敵_vy', 0)])
        ];
      }
    }
    bl.define(ENEMY.setup, [
      B.set('機能_敵_動く', 1), B.set('機能_敵_もとx', B.xpos()), B.set('機能_敵_もとy', B.ypos()), B.set('機能_敵_むき', 1),
      B.set('機能_敵_vx', 0), B.set('機能_敵_vy', 0), B.set('機能_敵_前x', B.xpos()), B.set('機能_敵_止', 0), B.set('機能_敵_次', B.add(timerE(), 1))
    ].concat(phys ? [] : [rotStyle('left-right')]), 0, 300);
    bl.define(ENEMY.step, [B.IF(B.eq(V('機能_敵_動く'), 1), body)], 0, 600);
    bl.define(ENEMY.stop, [B.set('機能_敵_動く', 0)].concat(phys ? [B.set(PVX, 0)] : []), 0, 900);
    bl.define(ENEMY.go, [B.set('機能_敵_動く', 1)], 0, 1000);
    bl.script(B.flag(), [callP(ENEMY.setup, []), B.forever([callP(ENEMY.step, [])])], 0, 0);
    return bl.blocks;
  }
  function installEnemy(vm, t, st) {
    st = Object.assign({}, ENEMY_DEFAULTS, st || {});
    st.physics = physicsOn(t);
    if (st.type === 'chase' && !st.target) st.target = spriteNames(vm, t)[0] || '';
    const vars = {};
    ENEMY.VARS.concat([ENEMY.SET]).forEach((n) => { vars[n] = ensureVar(t, n); });
    if (st.physics) { const pv = localVar(t, '🤖物理_速さx'); if (pv) vars['🤖物理_速さx'] = pv.id; else st.physics = false; }
    localVar(t, ENEMY.SET).value = JSON.stringify(st);
    replaceFeature(vm, t, ecodes(), enemyBlocks(t, st, { vars }));
    return st;
  }
  function removeEnemy(vm, t) {
    replaceFeature(vm, t, ecodes(), null);
    ENEMY.VARS.concat([ENEMY.SET]).forEach((n) => { const v = localVar(t, n); if (v) t.deleteVariable(v.id); });
  }
  const enemySettings = (t) => readJSONVar(t, ENEMY.SET, ENEMY_DEFAULTS);
  const hasEnemy = (t) => !!protoOf(t, ENEMY.step.code);

  // ---------------------------------------------------------------
  // ライフ・HPバー
  // ---------------------------------------------------------------
  const HP = {
    setup: { code: '機能_HPの じゅんび', args: [], warp: true },
    step: { code: '機能_HPの 1コマ', args: [], warp: true },
    down: { code: 'HPを %s へらす', args: [{ name: 'いくつ', id: 'baiHpDown' }], warp: true },
    up: { code: 'HPを %s ふやす', args: [{ name: 'いくつ', id: 'baiHpUp' }], warp: true },
    hit: { code: '機能_HPが へる %s', args: [{ name: 'いくつ', id: 'baiHpHit' }], warp: true },
    VAR: '🤖HP', MAX: '🤖HPのさいだい', MUTEKI: '機能_HP_むてき', SET: '機能_HPのせってい', MSG: 'ゲームオーバー', LOCAL: ['機能_HP_x', '機能_HP_y', '機能_HP_あたり'],
    BAR: { code: '機能_HPバーの 1コマ', args: [], warp: true }
  };
  const HP_DEFAULTS = { max: 5, enemies: [], muteki: 1, onZero: 'stop', bar: 'above' };
  const hcodes = () => [HP.setup.code, HP.step.code, HP.down.code, HP.up.code, HP.hit.code];
  const BAR_STEPS = 20;

  function hpBlocks(t, st, ids) {
    const bl = Builder(ids.vars, {});
    const V = (n) => ({ v: n });
    const frames = Math.round((Number(st.muteki) || 0) * 30);
    const enemies = (st.enemies || []).filter(Boolean);
    const touchAny = enemies.map(touchingSprite).reduce((a, b) => (a ? B.or(a, b) : b), null);
    const bcast = { op: 'event_broadcast', in: { BROADCAST_INPUT: { op: 'event_broadcast_menu', shadow: true, f: { BROADCAST_OPTION: HP.MSG } } } };
    bl.define(HP.setup, [B.set(HP.MAX, Number(st.max) || 5), B.set(HP.VAR, V(HP.MAX)), B.set(HP.MUTEKI, 0), { op: 'looks_seteffectto', f: { EFFECT: 'GHOST' }, in: { VALUE: 0 }, kinds: { VALUE: 'num' } }], 0, 300);
    bl.define(HP.step, [
      B.IFELSE(B.gt(V(HP.MUTEKI), 0), [
        B.change(HP.MUTEKI, -1),
        B.IFELSE(B.and(B.gt(V(HP.MUTEKI), 0), B.lt({ op: 'operator_mod', in: { NUM1: V(HP.MUTEKI), NUM2: 6 } }, 3)), [{ op: 'looks_seteffectto', f: { EFFECT: 'GHOST' }, in: { VALUE: 70 }, kinds: { VALUE: 'num' } }], [{ op: 'looks_seteffectto', f: { EFFECT: 'GHOST' }, in: { VALUE: 0 }, kinds: { VALUE: 'num' } }])
      ], touchAny ? [
        // 物理で押し合うと重ならないので、まわり 2 ピクセルも しらべる（同じコマの中でもどすので、見た目は変わらない）
        B.set('機能_HP_x', B.xpos()), B.set('機能_HP_y', B.ypos()), B.set('機能_HP_あたり', 0),
        B.IF(touchAny, [B.set('機能_HP_あたり', 1)]),
        ...[[2, 0], [-2, 0], [0, -2], [0, 2]].map(([dx, dy]) => B.IF(B.eq(V('機能_HP_あたり'), 0), [B.gotoXY(B.add(V('機能_HP_x'), dx), B.add(V('機能_HP_y'), dy)), B.IF(touchAny, [B.set('機能_HP_あたり', 1)])])),
        B.gotoXY(V('機能_HP_x'), V('機能_HP_y')),
        B.IF(B.eq(V('機能_HP_あたり'), 1), [callP(HP.hit, [1])])
      ] : [])
    ], 0, 600);
    // へる（ぶつかったとき）：むてきのあいだは へらない
    bl.define(HP.hit, [
      B.IF(B.gt(V(HP.MUTEKI), 0), [B.stopThis()]),
      B.IF(B.lt(V(HP.VAR), 1), [B.stopThis()]),
      B.change(HP.VAR, B.sub(0, { a: 'いくつ' })),
      B.IF(B.lt(V(HP.VAR), 0), [B.set(HP.VAR, 0)]),
      B.set(HP.MUTEKI, frames),
      B.IF(B.lt(V(HP.VAR), 0.5), [bcast].concat(st.onZero === 'stop' ? [{ op: 'control_wait', in: { DURATION: 0.1 } }, { op: 'control_stop', f: { STOP_OPTION: 'all' }, mut: { hasnext: 'false' } }] : []))
    ], 0, 900);
    bl.define(HP.down, [B.set(HP.MUTEKI, 0), callP(HP.hit, [{ a: 'いくつ' }])], 0, 1300);
    bl.define(HP.up, [B.change(HP.VAR, { a: 'いくつ' }), B.IF(B.gt(V(HP.VAR), V(HP.MAX)), [B.set(HP.VAR, V(HP.MAX))])], 0, 1450);
    bl.script(B.flag(), [callP(HP.setup, []), B.forever([callP(HP.step, [])])], 0, 0);
    return bl.blocks;
  }
  // HPバーのスプライトのブロック
  function barBlocks(st, ids, player) {
    const bl = Builder(ids.vars, {});
    const V = (n) => ({ v: n });
    const follow = st.bar === 'above';
    bl.define(HP.BAR, [
      B.costumeTo(B.join('HP', { op: 'operator_round', in: { NUM: B.mul(B.div(V(HP.VAR), V(HP.MAX)), BAR_STEPS) } })),
    ].concat(follow ? [B.gotoXY(B.of('x position', player), B.add(B.of('y position', player), 40))] : []), 0, 300);
    bl.script(B.flag(), [callP(HP.BAR, []), { op: 'looks_gotofrontback', f: { FRONT_BACK: 'front' } }, B.show(), B.forever([callP(HP.BAR, [])])], 0, 0);
    return bl.blocks;
  }
  function barCanvas(k) {
    const W = 120, H = 20;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const c = cv.getContext('2d');
    const rr = (x, y, w, h, r) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
    rr(1, 1, W - 2, H - 2, 8); c.fillStyle = '#ffffff'; c.fill(); c.lineWidth = 2; c.strokeStyle = '#333333'; c.stroke();
    const f = k / BAR_STEPS;
    if (f > 0) {
      rr(4, 4, Math.max(8, (W - 8) * f), H - 8, 5);
      c.fillStyle = f > 0.5 ? '#43a047' : f > 0.25 ? '#fdd835' : '#e53935';
      c.fill();
    }
    return cv;
  }
  async function makeBarSprite(vm, st, player) {
    const names = new Set(spriteNames(vm));
    let name = 'HPバー';
    for (let i = 2; names.has(name); i++) name = 'HPバー' + i;
    const files = [];
    const costumes = [];
    for (let k = 0; k <= BAR_STEPS; k++) {
      const png = await canvasPng(barCanvas(k));
      const id = md5(png);
      if (!files.some((f) => f.name === id + '.png')) files.push({ name: id + '.png', data: png });
      costumes.push({ name: 'HP' + k, bitmapResolution: 2, dataFormat: 'png', assetId: id, md5ext: id + '.png', rotationCenterX: 60, rotationCenterY: 10 });
    }
    const stage = vm.runtime.getTargetForStage();
    const vars = { [HP.VAR]: ensureVar(stage, HP.VAR), [HP.MAX]: ensureVar(stage, HP.MAX) };
    const blocks = barBlocks(st, { vars }, player);
    const sprite = { isStage: false, name, variables: {}, lists: {}, broadcasts: {}, blocks, comments: {}, currentCostume: BAR_STEPS, costumes, sounds: [], volume: 100, visible: true, x: -170, y: 160, size: 100, direction: 90, draggable: false, rotationStyle: "don't rotate" };
    files.unshift({ name: 'sprite.json', data: JSON.stringify(sprite) });
    await vm.addSprite(zip(files).buffer);
    return vm.runtime.targets.find((x) => x.isOriginal && x.getName() === name);
  }
  function findBar(vm) {
    return vm.runtime.targets.find((x) => x.isOriginal && !x.isStage && protoOf(x, HP.BAR.code));
  }
  async function installHP(vm, t, st) {
    st = Object.assign({}, HP_DEFAULTS, st || {});
    const stage = vm.runtime.getTargetForStage();
    const vars = { [HP.VAR]: ensureVar(stage, HP.VAR), [HP.MAX]: ensureVar(stage, HP.MAX), [HP.MUTEKI]: ensureVar(t, HP.MUTEKI), [HP.SET]: ensureVar(t, HP.SET) };
    HP.LOCAL.forEach((n) => { vars[n] = ensureVar(t, n); });
    // ゲームオーバーの合図
    if (!Object.values(stage.variables).some((v) => v.type === 'broadcast_msg' && v.name === HP.MSG)) stage.createVariable(newVarId(), HP.MSG, 'broadcast_msg');
    localVar(t, HP.SET).value = JSON.stringify(st);
    const sb3 = hpBlocks(t, st, { vars });
    // 合図のメニューに id を入れる
    const msg = Object.values(stage.variables).find((v) => v.type === 'broadcast_msg' && v.name === HP.MSG);
    Object.values(sb3).forEach((b) => { if (b.opcode === 'event_broadcast_menu') b.fields.BROADCAST_OPTION = [HP.MSG, msg.id]; });
    replaceFeature(vm, t, hcodes(), sb3);
    // HPバーのスプライト（なければ作る。あれば、場所の設定を入れなおす）
    let bar = findBar(vm);
    if (!bar) bar = await makeBarSprite(vm, st, t.getName());
    else replaceFeature(vm, bar, [HP.BAR.code], barBlocks(st, { vars: { [HP.VAR]: vars[HP.VAR], [HP.MAX]: vars[HP.MAX] } }, t.getName()));
    if (VM && VM.editingTarget !== t && vm === VM) vm.setEditingTarget(t.id);
    return st;
  }
  function removeHP(vm, t) {
    replaceFeature(vm, t, hcodes(), null);
    [HP.MUTEKI, HP.SET].concat(HP.LOCAL).forEach((n) => { const v = localVar(t, n); if (v) t.deleteVariable(v.id); });
    const bar = findBar(vm);
    if (bar) vm.deleteSprite(bar.id);
  }
  const hpSettings = (t) => readJSONVar(t, HP.SET, HP_DEFAULTS);
  const hasHP = (t) => !!protoOf(t, HP.step.code);

  // ---------------------------------------------------------------
  // 画面：物理の行に「＋ 機能」ボタン
  // ---------------------------------------------------------------
  const CSS = `
.bai-add-btn{margin-left:6px;padding:2px 8px;border:1px solid #c7d2fe;border-radius:6px;background:#fff;color:#4c51bf;font-size:12px;cursor:pointer;white-space:nowrap}
.bai-add-btn:hover{background:#eef2ff}
.bai-add-pop{position:fixed;z-index:9999;background:#fff;border:1px solid #d0d7e2;border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.18);padding:10px;width:300px;font-size:13px;color:#333;max-height:80vh;overflow:auto}
.bai-add-pop h4{margin:0 0 8px;font-size:14px;display:flex;justify-content:space-between;align-items:center}
.bai-add-pop .bai-x{border:none;background:none;font-size:18px;cursor:pointer;color:#666}
.bai-add-item{display:flex;gap:8px;align-items:center;width:100%;padding:8px;border:1px solid #e2e8f0;border-radius:8px;background:#fff;margin-bottom:6px;cursor:pointer;text-align:left;font-size:13px}
.bai-add-item:hover{background:#f5f7ff}
.bai-add-item small{display:block;color:#666;font-size:11px}
.bai-add-item[disabled]{opacity:.5;cursor:default}
.bai-add-sec{border-top:1px solid #eef0f4;padding:8px 0}
.bai-add-sec b{display:block;margin-bottom:6px}
.bai-add-chips{display:flex;flex-wrap:wrap;gap:4px}
.bai-add-chip{padding:3px 8px;border:1px solid #d0d7e2;border-radius:6px;background:#fff;cursor:pointer;font-size:12px}
.bai-add-chip.on{background:#4c97ff;color:#fff;border-color:#4c97ff}
.bai-add-sw{width:22px;height:22px;border-radius:50%;border:2px solid #d0d7e2;cursor:pointer;padding:0}
.bai-add-sw.on{border-color:#4c51bf;box-shadow:0 0 0 2px #c7d2fe}
.bai-add-pop input[type=text]{width:100%;box-sizing:border-box;padding:5px 7px;border:1px solid #d0d7e2;border-radius:6px;font-size:13px}
.bai-add-note{color:#666;font-size:11px;margin-top:4px;line-height:1.5}
.bai-add-busy{color:#4c51bf;font-size:12px;margin-top:6px}
.bai-add-go{margin-top:8px;padding:6px 12px;border:none;border-radius:6px;background:#4c97ff;color:#fff;cursor:pointer;font-size:13px}`;

  let VM = null;
  let pop = null;
  const editing = () => { const t = VM && VM.editingTarget; return t && !t.isStage ? t : null; };

  function closePop() { if (pop) { pop.remove(); pop = null; } }
  function place(anchor) {
    const r = anchor.getBoundingClientRect();
    const h = pop.getBoundingClientRect().height;
    pop.style.left = Math.max(8, Math.min(window.innerWidth - 310, r.left)) + 'px';
    pop.style.top = Math.max(8, Math.min(window.innerHeight - h - 8, r.top - h - 6)) + 'px';
  }
  function openMenu(anchor) {
    closePop();
    const t = editing();
    pop = el('div', { class: 'bai-add-pop', role: 'dialog' });
    pop.appendChild(el('h4', {}, [el('span', { text: '＋ 機能を足す' }), el('button', { class: 'bai-x', type: 'button', 'aria-label': 'とじる', text: '×', onclick: closePop })]));
    if (t && isTextSprite(t)) {
      pop.appendChild(el('button', { class: 'bai-add-item', type: 'button', onclick: () => openTextSettings(anchor, t) }, [el('span', { text: 'Aあ' }), el('span', {}, [document.createTextNode('文字の設定'), el('small', { text: '字の形・色・ふち・そろえ・使う漢字' })])]));
    }
    pop.appendChild(el('button', { class: 'bai-add-item', type: 'button', onclick: () => doCreateText(anchor) }, [el('span', { text: 'Aあ' }), el('span', {}, [document.createTextNode('文字・数字の表示'), el('small', { text: '新しい「文字」スプライトを作る。「文字を出す」ブロックで表示' })])]));
    const nm = t ? t.getName() : '';
    pop.appendChild(el('button', { class: 'bai-add-item', type: 'button', disabled: !t, onclick: () => openHP(anchor, t) }, [el('span', { text: '♥' }), el('span', {}, [document.createTextNode('ライフ・HPバー' + (t && hasHP(t) ? '（入っています）' : '')), el('small', { text: '「' + nm + '」にライフをつける。敵にふれるとへる' })])]));
    pop.appendChild(el('button', { class: 'bai-add-item', type: 'button', disabled: !t, onclick: () => openEnemy(anchor, t) }, [el('span', { text: '👾' }), el('span', {}, [document.createTextNode('敵の動き' + (t && hasEnemy(t) ? '（入っています）' : '')), el('small', { text: '「' + nm + '」を敵として動かす' })])]));
    document.body.appendChild(pop);
    place(anchor);
  }
  async function doCreateText(anchor) {
    if (!pop) return;
    pop.appendChild(el('div', { class: 'bai-add-busy', text: '文字のスプライトを作っています…' }));
    try {
      const t = await createTextSprite(VM, {});
      if (t) VM.setEditingTarget(t.id);
      closePop();
      toast('「文字」スプライトができました。「文字を出す」ブロックを使ってね');
    } catch (e) {
      if (window.console) console.warn('[機能] 文字のスプライトが作れませんでした', e);
      toast('作れませんでした');
    }
  }
  function toast(msg) {
    const d = el('div', { text: msg, style: 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#333;color:#fff;padding:8px 14px;border-radius:8px;font-size:13px;z-index:10000' });
    document.body.appendChild(d);
    setTimeout(() => d.remove(), 3500);
  }

  function openTextSettings(anchor, t) {
    closePop();
    let st = textSettings(t);
    pop = el('div', { class: 'bai-add-pop', role: 'dialog' });
    const head = el('h4', {}, [el('span', { text: '文字の設定　' + t.getName() }), el('button', { class: 'bai-x', type: 'button', 'aria-label': 'とじる', text: '×', onclick: closePop })]);
    const chips = (key, entries) => el('div', { class: 'bai-add-chips' }, entries.map(([v, label]) => el('button', { class: 'bai-add-chip' + (st[key] === v ? ' on' : ''), type: 'button', 'data-k': key, 'data-v': String(v), text: label, onclick: () => { st[key] = v; refresh(); } })));
    const sw = el('div', { class: 'bai-add-chips' }, COLORS.map(([label, c]) => el('button', { class: 'bai-add-sw' + (st.color === c ? ' on' : ''), type: 'button', title: label, 'aria-label': label, 'data-k': 'color', 'data-v': c, style: 'background:' + c, onclick: () => { st.color = c; refresh(); } })));
    const extra = el('input', { type: 'text', value: st.extra, placeholder: '例：点数時間残' });
    const busy = el('div', { class: 'bai-add-busy' });
    const go = el('button', { class: 'bai-add-go', type: 'button', text: 'この設定で作り直す', onclick: async () => {
      st.extra = extra.value;
      busy.textContent = '作っています…';
      go.disabled = true;
      try { await rebuildText(VM, t, st); busy.textContent = 'できました'; } catch (e) { busy.textContent = '作れませんでした'; if (window.console) console.warn(e); }
      go.disabled = false;
    } });
    pop.append(head,
      el('div', { class: 'bai-add-sec' }, [el('b', { text: '字の形' }), chips('font', Object.entries(FONTS).map(([k, f]) => [k, f.label])), el('div', { style: 'height:4px' }), chips('bold', [[true, 'ふとい'], [false, 'ふつう']])]),
      el('div', { class: 'bai-add-sec' }, [el('b', { text: '色' }), sw]),
      el('div', { class: 'bai-add-sec' }, [el('b', { text: 'ふち' }), chips('outline', [['white', '白'], ['black', '黒'], ['none', 'なし']])]),
      el('div', { class: 'bai-add-sec' }, [el('b', { text: 'そろえ（スプライトの場所から）' }), chips('align', Object.entries(ALIGN))]),
      el('div', { class: 'bai-add-sec' }, [el('b', { text: 'ほかに使う文字（漢字など）' }), extra,
        el('div', { class: 'bai-add-note', text: 'ひらがな・カタカナ・英数字は入っています。このスプライトのブロックに書いた漢字は、自動で入ります。変数などで出す漢字は、ここに書いてください（入っていない文字は「？」になります）。文字の大きさは、スプライトの「大きさ」で変わります。' })]),
      go, busy);
    function refresh() {
      pop.querySelectorAll('[data-k]').forEach((b) => b.classList.toggle('on', String(st[b.getAttribute('data-k')]) === b.getAttribute('data-v')));
    }
    document.body.appendChild(pop);
    place(anchor);
  }

  // ---- 敵の動きの設定 ----
  function openEnemy(anchor, t) {
    closePop();
    const had = hasEnemy(t);
    const st = Object.assign({}, ENEMY_DEFAULTS, enemySettings(t) || {});
    const others = spriteNames(VM, t);
    if (!st.target || others.indexOf(st.target) < 0) st.target = others[0] || '';
    pop = el('div', { class: 'bai-add-pop', role: 'dialog' });
    const chips = (key, entries) => el('div', { class: 'bai-add-chips' }, entries.map(([v, label]) => el('button', { class: 'bai-add-chip' + (String(st[key]) === String(v) ? ' on' : ''), type: 'button', 'data-k': key, 'data-v': String(v), text: label, onclick: () => { st[key] = v; refresh(); } })));
    const num = (key, min, max, stepv) => { const i = el('input', { type: 'number', min, max, step: stepv || 1, value: st[key], style: 'width:70px;padding:3px 6px;border:1px solid #d0d7e2;border-radius:6px' }); i.addEventListener('input', () => { st[key] = Number(i.value); }); return i; };
    const secTarget = el('div', { class: 'bai-add-sec', 'data-for': 'chase' }, [el('b', { text: 'だれを追いかける？' }), others.length ? chips('target', others.map((n) => [n, n])) : el('div', { class: 'bai-add-note', text: 'ほかのスプライトがありません' })]);
    const secRange = el('div', { class: 'bai-add-sec', 'data-for': 'patrol' }, [el('b', { text: '動くはば（左右に）' }), num('range', 10, 400, 10)]);
    const secJump = el('div', { class: 'bai-add-sec', 'data-for': 'jump' }, [el('b', { text: 'とぶ間かく（秒）・強さ' }), num('every', 0.3, 10, 0.1), document.createTextNode('　'), num('power', 1, 30)]);
    const busy = el('div', { class: 'bai-add-busy' });
    const go = el('button', { class: 'bai-add-go', type: 'button', text: had ? 'この設定で作り直す' : '敵の動きを入れる', onclick: () => {
      try { const r = installEnemy(VM, t, st); busy.textContent = 'できました（緑の旗で動きます）' + (r.physics ? '。物理で動きます' : ''); go.textContent = 'この設定で作り直す'; } catch (e) { busy.textContent = '入れられませんでした'; if (window.console) console.warn(e); }
    } });
    const rm = had ? el('button', { class: 'bai-add-chip', type: 'button', text: 'はずす', style: 'margin-left:8px', onclick: () => { removeEnemy(VM, t); closePop(); toast('敵の動きをはずしました'); } }) : null;
    pop.append(
      el('h4', {}, [el('span', { text: '敵の動き　' + t.getName() }), el('button', { class: 'bai-x', type: 'button', 'aria-label': 'とじる', text: '×', onclick: closePop })]),
      el('div', { class: 'bai-add-sec' }, [el('b', { text: '動き方' }), chips('type', Object.entries(ENEMY_TYPES))]),
      secTarget, secRange, secJump,
      el('div', { class: 'bai-add-sec' }, [el('b', { text: 'はやさ' }), num('speed', 0.5, 20, 0.5)]),
      el('div', { class: 'bai-add-note', text: physicsOn(t) ? 'このスプライトは物理（重力）が入っているので、横の速さで動きます（とびはねるは「物理でジャンプ」）。' : '物理（重力）を入れると、地面の上を歩く敵になります。' }),
      el('div', {}, [go, rm].filter(Boolean)), busy);
    function refresh() {
      pop.querySelectorAll('[data-k]').forEach((b) => b.classList.toggle('on', String(st[b.getAttribute('data-k')]) === b.getAttribute('data-v')));
      pop.querySelectorAll('[data-for]').forEach((sec) => { sec.style.display = sec.getAttribute('data-for') === st.type ? '' : 'none'; });
    }
    document.body.appendChild(pop);
    refresh();
    place(anchor);
  }

  // ---- ライフ・HPバーの設定 ----
  function openHP(anchor, t) {
    closePop();
    const had = hasHP(t);
    const st = Object.assign({}, HP_DEFAULTS, hpSettings(t) || {});
    const others = spriteNames(VM, t).filter((n) => !(findBar(VM) && findBar(VM).getName() === n));
    if (!had) st.enemies = others.filter((n) => { const x = VM.runtime.targets.find((y) => y.isOriginal && y.getName() === n); return x && hasEnemy(x); });
    pop = el('div', { class: 'bai-add-pop', role: 'dialog' });
    const chips = (key, entries) => el('div', { class: 'bai-add-chips' }, entries.map(([v, label]) => el('button', { class: 'bai-add-chip' + (String(st[key]) === String(v) ? ' on' : ''), type: 'button', 'data-k': key, 'data-v': String(v), text: label, onclick: () => { st[key] = v; refresh(); } })));
    const num = (key, min, max, stepv) => { const i = el('input', { type: 'number', min, max, step: stepv || 1, value: st[key], style: 'width:70px;padding:3px 6px;border:1px solid #d0d7e2;border-radius:6px' }); i.addEventListener('input', () => { st[key] = Number(i.value); }); return i; };
    const enemyChips = el('div', { class: 'bai-add-chips' }, others.map((n) => el('button', { class: 'bai-add-chip' + (st.enemies.indexOf(n) >= 0 ? ' on' : ''), type: 'button', 'data-e': n, text: n, onclick: (ev) => {
      const i = st.enemies.indexOf(n);
      if (i >= 0) st.enemies.splice(i, 1); else st.enemies.push(n);
      ev.currentTarget.classList.toggle('on', i < 0);
    } })));
    const busy = el('div', { class: 'bai-add-busy' });
    const go = el('button', { class: 'bai-add-go', type: 'button', text: had ? 'この設定で作り直す' : 'ライフを入れる', onclick: async () => {
      busy.textContent = '作っています…';
      try { await installHP(VM, t, st); busy.textContent = 'できました。変数「🤖HP」と、「HPバー」スプライトができました'; go.textContent = 'この設定で作り直す'; } catch (e) { busy.textContent = '入れられませんでした'; if (window.console) console.warn(e); }
    } });
    const rm = had ? el('button', { class: 'bai-add-chip', type: 'button', text: 'はずす', style: 'margin-left:8px', onclick: () => { removeHP(VM, t); closePop(); toast('ライフをはずしました'); } }) : null;
    pop.append(
      el('h4', {}, [el('span', { text: 'ライフ・HPバー　' + t.getName() }), el('button', { class: 'bai-x', type: 'button', 'aria-label': 'とじる', text: '×', onclick: closePop })]),
      el('div', { class: 'bai-add-sec' }, [el('b', { text: 'さいだいのHP' }), num('max', 1, 100)]),
      el('div', { class: 'bai-add-sec' }, [el('b', { text: 'ふれると 1 へる相手' }), others.length ? enemyChips : el('div', { class: 'bai-add-note', text: 'ほかのスプライトがありません' })]),
      el('div', { class: 'bai-add-sec' }, [el('b', { text: 'へったあと、むてきの時間（秒）' }), num('muteki', 0, 10, 0.5)]),
      el('div', { class: 'bai-add-sec' }, [el('b', { text: 'HPが0になったら' }), chips('onZero', [['stop', '「ゲームオーバー」を送って止める'], ['msg', '「ゲームオーバー」を送るだけ']])]),
      el('div', { class: 'bai-add-sec' }, [el('b', { text: 'HPバーの場所' }), chips('bar', [['above', 'キャラの上'], ['fixed', '置いた場所（左上など）']])]),
      el('div', { class: 'bai-add-note', text: '「HPを ( ) へらす」「HPを ( ) ふやす」ブロックも使えます。' }),
      el('div', {}, [go, rm].filter(Boolean)), busy);
    function refresh() { pop.querySelectorAll('[data-k]').forEach((b) => b.classList.toggle('on', String(st[b.getAttribute('data-k')]) === b.getAttribute('data-v'))); }
    document.body.appendChild(pop);
    place(anchor);
  }

  // 物理を入れた・はずしたら、敵の動きを作り直す（動き方が変わるので）
  function syncEnemies(vm) {
    vm.runtime.targets.forEach((t) => {
      if (!t.isOriginal || t.isStage || !hasEnemy(t)) return;
      const st = enemySettings(t);
      if (st && !!st.physics !== physicsOn(t)) { try { installEnemy(vm, t, st); } catch (e) { /* noop */ } }
    });
  }

  function ensureButton() {
    const row = document.querySelector('.bai-phys-row');
    if (!row || row.querySelector('.bai-add-btn')) return;
    const b = el('button', { class: 'bai-add-btn', type: 'button', text: '＋ 機能', title: '文字の表示などの機能を足す', onclick: (ev) => { ev.stopPropagation(); if (pop) closePop(); else openMenu(b); } });
    const gear = row.querySelector('.bai-phys-gear');
    if (gear && gear.nextSibling) row.insertBefore(b, gear.nextSibling); else row.appendChild(b);
  }

  function init(vm) {
    if (VM) return;
    VM = vm;
    if (!document.getElementById('bai-add-css')) {
      const s = el('style', { id: 'bai-add-css' });
      s.textContent = CSS;
      (document.head || document.documentElement).appendChild(s);
    }
    setInterval(ensureButton, 700);
    ensureButton();
    document.addEventListener('mousedown', (ev) => { if (pop && !pop.contains(ev.target) && !(ev.target.closest && ev.target.closest('.bai-add-btn'))) closePop(); }, true);
    let q = false;
    vm.on('targetsUpdate', () => { if (q) return; q = true; setTimeout(() => { q = false; try { fixTextNames(vm); } catch (e) { /* noop */ } try { if (!vm.runtime.threads.length) syncEnemies(vm); } catch (e) { /* noop */ } }, 50); });
    vm.on('PROJECT_RUN_STOP', () => { try { onStop(vm); } catch (e) { /* noop */ } });
    // 文字スプライトに新しい漢字などを書いたら、その文字のコスチュームを足す
    let tm = null;
    let adding = false;
    vm.on('PROJECT_CHANGED', () => {
      clearTimeout(tm);
      tm = setTimeout(async () => {
        if (adding) return;
        adding = true;
        try { for (const t of vm.runtime.targets.filter((x) => x.isOriginal && isTextSprite(x))) await addMissingGlyphs(vm, t); } catch (e) { /* noop */ }
        adding = false;
      }, 1200);
    });
  }

  window.__baiAddons = { __barBlocks: barBlocks, openHP, openEnemy, syncEnemies, installEnemy, removeEnemy, enemySettings, hasEnemy, installHP, removeHP, hpSettings, hasHP, findBar, ENEMY, HP, init, createTextSprite, addMissingGlyphs, usedChars, rebuildText, isTextSprite, textSettings, charList, renderGlyph, zip, md5, crc32, textBlocks, sb3ToVm, fixTextNames, onStop, openMenu, openTextSettings, TXT };
  if (!window.__baiAddonsNoBoot) {
    let tries = 0;
    const iv = setInterval(() => {
      const vm = api() && api().findVM();
      if (vm || ++tries > 240) { clearInterval(iv); if (vm) init(vm); }
    }, 300);
  }
})();
