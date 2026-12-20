// お絵かき共通（サーバー）：線のチェック・見本の図づくり・にている度の採点
//  - 座標は横1000×縦700。線は [{ c: 色, w: 太さ, p: [[x, y], ...] }]（消しゴムは白 #ffffff）
export const W = 1000;
export const H = 700;
// 画面の色（public/app/sketch.js と同じ順番）。見本の図は前の6色だけ使う
export const PALETTE = ['#0D1B2A', '#B42318', '#1D4ED8', '#15803D', '#E8590C', '#7C3AED', '#E0A800', '#9C4A1A'];
export const ERASER = '#ffffff';
const COLOR_NAME = { '#0D1B2A': '黒', '#B42318': '赤', '#1D4ED8': '青', '#15803D': '緑', '#E8590C': 'オレンジ', '#7C3AED': 'むらさき' };

// 送られてきた線を、安全な形にそろえる（多すぎる点・へんな色・はみ出しを直す）
export function cleanStrokes(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  let total = 0;
  for (const s of list.slice(0, 800)) {
    if (!s || !Array.isArray(s.p) || !s.p.length) continue;
    const c = String(s.c || '').toUpperCase() === ERASER.toUpperCase() ? ERASER : PALETTE.find((x) => x.toUpperCase() === String(s.c || '').toUpperCase()) || PALETTE[0];
    const w = Math.max(1, Math.min(60, Math.round(Number(s.w) || 6)));
    const p = [];
    for (const q of s.p.slice(0, 2500)) {
      if (!Array.isArray(q)) continue;
      p.push([Math.max(0, Math.min(W, Math.round(Number(q[0]) || 0))), Math.max(0, Math.min(H, Math.round(Number(q[1]) || 0)))]);
    }
    if (!p.length) continue;
    total += p.length;
    if (total > 20000) break;
    // 塗りつぶしは1点だけ（f:1）
    if (s.f) { out.push({ c, w: 1, f: 1, p: [p[0]] }); continue; }
    out.push({ c, w, p });
  }
  return out;
}

// ---------------------------------------------------------------- 見本の図
const rnd = (a, b) => a + Math.random() * (b - a);
const ri = (a, b) => Math.round(rnd(a, b));
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
// n個の形を、画面を6つに分けた場所にばらばらに置く（重なりすぎないように）
export function makeTarget(n) {
  const cells = shuffle([[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]]).slice(0, Math.max(1, Math.min(6, n)));
  const colors = shuffle(PALETTE.slice(0, 6));
  const types = ['circle', 'rect', 'tri', 'line'];
  return cells.map(([cx, cy], i) => {
    const x0 = cx * 333 + 40;
    const y0 = cy * 350 + 40;
    const cw = 253;
    const ch = 270;
    const c = colors[i % colors.length];
    const t = i === 0 ? 'circle' : types[Math.floor(Math.random() * types.length)];
    if (t === 'circle') { const r = ri(50, 110); return { t, x: ri(x0 + r, x0 + cw - r), y: ri(y0 + r, y0 + ch - r), r, c }; }
    if (t === 'rect') { const w = ri(90, 230); const h = ri(80, 230); return { t, x: ri(x0, x0 + cw - w), y: ri(y0, y0 + ch - h), w, h, c }; }
    if (t === 'tri') {
      const w = ri(110, 240); const h = ri(100, 240);
      const x = ri(x0, x0 + cw - w); const y = ri(y0, y0 + ch - h);
      const up = Math.random() < 0.7;
      return { t, p: up ? [[x + w / 2, y], [x, y + h], [x + w, y + h]].map((q) => q.map(Math.round)) : [[x, y], [x + w, y], [x + w / 2, y + h]].map((q) => q.map(Math.round)), c };
    }
    const kind = ['h', 'v', 'd1', 'd2'][Math.floor(Math.random() * 4)];
    const p = kind === 'h' ? [[x0, y0 + ch / 2], [x0 + cw, y0 + ch / 2]] : kind === 'v' ? [[x0 + cw / 2, y0], [x0 + cw / 2, y0 + ch]] : kind === 'd1' ? [[x0, y0], [x0 + cw, y0 + ch]] : [[x0 + cw, y0], [x0, y0 + ch]];
    return { t: 'line', p: p.map((q) => q.map(Math.round)), c };
  });
}

// AIに渡すための、図の言葉での説明
export function describeTarget(shapes) {
  const where = (x, y) => (y < 350 ? '上' : '下') + (x < 333 ? '左' : x < 667 ? 'まん中' : '右');
  return shapes.map((s) => {
    const col = COLOR_NAME[s.c] || '黒';
    if (s.t === 'circle') return `${where(s.x, s.y)}に${col}の丸（半径${s.r}）`;
    if (s.t === 'rect') return `${where(s.x + s.w / 2, s.y + s.h / 2)}に${col}の四角（横${s.w}×縦${s.h}）`;
    if (s.t === 'tri') { const cx = (s.p[0][0] + s.p[1][0] + s.p[2][0]) / 3; const cy = (s.p[0][1] + s.p[1][1] + s.p[2][1]) / 3; return `${where(cx, cy)}に${col}の三角（${s.p[0][1] < s.p[1][1] ? '上向き' : '下向き'}）`; }
    const [a, b] = s.p;
    const dir = a[1] === b[1] ? '横' : a[0] === b[0] ? 'たて' : 'ななめ';
    return `${where((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)}に${col}の${dir}の線`;
  }).join('、');
}

// ---------------------------------------------------------------- にている度
//  横100×縦70 のマス目にして、見本の線と描いた線がどれだけ近いかを比べる
//  - 形（どれだけ重なるか）を中心に、色が合っているかも少し見る
//  - 全体が少しずれているだけなら、ずれを少しだけ減点してゆるす（最大6マス＝60ずれまで）
const GW = 100;
const GH = 70;
const STEP = 4;
function mark(grid, x, y, v, r) {
  const gx = Math.floor(x / 10);
  const gy = Math.floor(y / 10);
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const X = gx + dx; const Y = gy + dy;
    if (X >= 0 && X < GW && Y >= 0 && Y < GH) grid[Y * GW + X] = v;
  }
}
function seg(grid, a, b, v, r) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.max(1, Math.ceil(len / STEP));
  for (let i = 0; i <= n; i++) mark(grid, a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n, v, r);
}
const colorIdx = (c) => { const i = PALETTE.findIndex((x) => x.toUpperCase() === String(c).toUpperCase()); return i < 0 ? 1 : i + 1; };
export function rasterTarget(shapes) {
  const g = new Uint8Array(GW * GH);
  for (const s of shapes) {
    const v = colorIdx(s.c);
    if (s.t === 'circle') { const n = Math.ceil((2 * Math.PI * s.r) / STEP); for (let i = 0; i < n; i++) { const a = (i / n) * 2 * Math.PI; mark(g, s.x + s.r * Math.cos(a), s.y + s.r * Math.sin(a), v, 0); } }
    else if (s.t === 'rect') { const p = [[s.x, s.y], [s.x + s.w, s.y], [s.x + s.w, s.y + s.h], [s.x, s.y + s.h]]; for (let i = 0; i < 4; i++) seg(g, p[i], p[(i + 1) % 4], v, 0); }
    else if (s.t === 'tri') { for (let i = 0; i < 3; i++) seg(g, s.p[i], s.p[(i + 1) % 3], v, 0); }
    else if (s.t === 'line') seg(g, s.p[0], s.p[1], v, 0);
  }
  return g;
}
export function rasterStrokes(strokes) {
  const g = new Uint8Array(GW * GH);
  for (const s of strokes) {
    if (s.f) continue; // 塗りつぶしは、にている度に入れない（見本は線だけなので）
    const erase = s.c === ERASER;
    const v = erase ? 0 : colorIdx(s.c);
    const r = Math.max(0, Math.round(s.w / 20));
    if (s.p.length === 1) mark(g, s.p[0][0], s.p[0][1], v, r);
    for (let i = 1; i < s.p.length; i++) seg(g, s.p[i - 1], s.p[i], v, r);
  }
  return g;
}
function cells(g) { const out = []; for (let i = 0; i < g.length; i++) if (g[i]) out.push(i); return out; }
// まわり T マス以内に線があるか（色も覚えておく）
function near(g, T) {
  const n = new Uint8Array(g.length);
  const col = new Uint8Array(g.length);
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    const v = g[y * GW + x];
    if (!v) continue;
    for (let dy = -T; dy <= T; dy++) for (let dx = -T; dx <= T; dx++) {
      const X = x + dx; const Y = y + dy;
      if (X < 0 || X >= GW || Y < 0 || Y >= GH) continue;
      const k = Y * GW + X;
      n[k] = 1;
      if (dx === 0 && dy === 0) col[k] = v; else if (!col[k]) col[k] = v;
    }
  }
  return { n, col };
}
export function similarity(shapes, strokes) {
  const tg = rasterTarget(shapes);
  const dg = rasterStrokes(strokes || []);
  const tc = cells(tg);
  const dc = cells(dg);
  if (!tc.length || !dc.length) return 0;
  const T = 3;
  const nt = near(tg, T);
  const nd = near(dg, T);
  let best = { f: 0, shift: 0, color: 0 };
  for (let sy = -6; sy <= 6; sy++) for (let sx = -6; sx <= 6; sx++) {
    let p = 0;
    for (const i of dc) { const x = (i % GW) + sx; const y = Math.floor(i / GW) + sy; if (x >= 0 && x < GW && y >= 0 && y < GH && nt.n[y * GW + x]) p++; }
    let r = 0;
    let cm = 0;
    for (const i of tc) {
      const x = (i % GW) - sx; const y = Math.floor(i / GW) - sy;
      if (x >= 0 && x < GW && y >= 0 && y < GH && nd.n[y * GW + x]) { r++; if (nd.col[y * GW + x] === tg[i]) cm++; }
    }
    const prec = p / dc.length;
    const rec = r / tc.length;
    if (!prec || !rec) continue;
    const f = (2 * prec * rec) / (prec + rec);
    const shift = Math.max(Math.abs(sx), Math.abs(sy));
    const val = f * (1 - 0.03 * shift);
    if (val > best.f * (1 - 0.03 * best.shift)) best = { f, shift, color: r ? cm / r : 0 };
  }
  const shapeScore = best.f * (1 - 0.03 * best.shift);
  // 少しきびしめにする（でたらめに線を引いても高い点にならないように）
  return Math.round(100 * Math.pow(Math.min(1, shapeScore * (0.85 + 0.15 * best.color)), 1.3));
}
