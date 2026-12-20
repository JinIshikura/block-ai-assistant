/* お絵かきの部品（アクティビティ共通）
 *  - Sketch.pad(入れる場所, { onChange }) … 道具つきのキャンバス。strokes() で描いた線を取り出す
 *  - Sketch.render(canvas, { strokes, shapes, width, faded }) … 線や見本の図を描く（ふり返り・小さな絵用）
 *  - 座標は横1000×縦700。線は [{ c: 色, w: 太さ, p: [[x, y], ...] }]（消しゴムは白）
 */
(function () {
  'use strict';
  const W = 1000;
  const H = 700;
  const PALETTE = ['#0D1B2A', '#B42318', '#1D4ED8', '#15803D', '#E8590C', '#7C3AED', '#E0A800', '#9C4A1A'];
  const WIDTHS = [4, 10, 22];
  const ERASER = '#ffffff';
  const el = (tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };

  function line(ctx, s, scale) {
    // 塗りつぶし（/app/fill.js）
    if (s.f) { if (window.FloodFill) window.FloodFill(ctx, s.p[0][0] * scale, s.p[0][1] * scale, s.c); return; }
    ctx.strokeStyle = s.c; ctx.fillStyle = s.c;
    ctx.lineWidth = s.w * scale; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (s.p.length === 1) { ctx.beginPath(); ctx.arc(s.p[0][0] * scale, s.p[0][1] * scale, (s.w * scale) / 2, 0, Math.PI * 2); ctx.fill(); return; }
    ctx.beginPath();
    ctx.moveTo(s.p[0][0] * scale, s.p[0][1] * scale);
    for (let i = 1; i < s.p.length; i++) ctx.lineTo(s.p[i][0] * scale, s.p[i][1] * scale);
    ctx.stroke();
  }
  function shapes(ctx, list, scale, o) {
    o = o || {};
    ctx.save();
    ctx.globalAlpha = o.alpha == null ? 1 : o.alpha;
    ctx.lineWidth = (o.width || 8) * scale;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (o.dash) ctx.setLineDash([14 * scale, 10 * scale]);
    for (const s of list || []) {
      ctx.strokeStyle = s.c;
      ctx.beginPath();
      if (s.t === 'circle') ctx.arc(s.x * scale, s.y * scale, s.r * scale, 0, Math.PI * 2);
      else if (s.t === 'rect') ctx.rect(s.x * scale, s.y * scale, s.w * scale, s.h * scale);
      else if (s.t === 'tri') { ctx.moveTo(s.p[0][0] * scale, s.p[0][1] * scale); ctx.lineTo(s.p[1][0] * scale, s.p[1][1] * scale); ctx.lineTo(s.p[2][0] * scale, s.p[2][1] * scale); ctx.closePath(); }
      else if (s.t === 'line') { ctx.moveTo(s.p[0][0] * scale, s.p[0][1] * scale); ctx.lineTo(s.p[1][0] * scale, s.p[1][1] * scale); }
      ctx.stroke();
    }
    ctx.restore();
  }
  // 小さな絵・ふり返り用
  function render(canvas, o) {
    const w = Math.max(60, o.width || canvas.parentElement.clientWidth || 300);
    const dpr = window.devicePixelRatio || 1;
    canvas.style.width = w + 'px';
    canvas.style.height = (w * H) / W + 'px';
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(((w * H) / W) * dpr);
    const ctx = canvas.getContext('2d');
    const scale = canvas.width / W;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // 線は白い別のキャンバスに描いてから重ねる（塗りつぶしが、下にしいた見本の線で止まらないように）
    const off = document.createElement('canvas');
    off.width = canvas.width;
    off.height = canvas.height;
    const oc = off.getContext('2d');
    oc.fillStyle = '#fff';
    oc.fillRect(0, 0, off.width, off.height);
    (o.strokes || []).forEach((s) => line(oc, s, scale));
    if (o.shapes && o.under) shapes(ctx, o.shapes, scale, { alpha: 0.28, width: 14 });
    ctx.save();
    if (o.faded) ctx.globalAlpha = 0.85;
    ctx.globalCompositeOperation = 'multiply'; // 白いところはすけて、下の見本が見える
    ctx.drawImage(off, 0, 0);
    ctx.restore();
    if (o.shapes && !o.under) shapes(ctx, o.shapes, scale, { alpha: o.shapeAlpha == null ? 1 : o.shapeAlpha, dash: o.dash });
    return canvas;
  }

  // 道具つきのキャンバス
  function pad(box, opts) {
    opts = opts || {};
    box.textContent = '';
    const root = el('div', 'sk');
    const stage = el('div', 'sk-stage');
    const cv = el('canvas');
    const brush = el('div', 'sk-brush');
    brush.hidden = true;
    stage.appendChild(cv); stage.appendChild(brush);
    const tools = el('div', 'sk-tools card');
    root.appendChild(stage); root.appendChild(tools);
    box.appendChild(root);
    const ctx = cv.getContext('2d');
    let scale = 1;
    let strokes = [];
    let cur = null;
    let color = PALETTE[0];
    let width = WIDTHS[1];
    let eraser = false;
    let fill = false;
    let enabled = true;
    const penW = () => (eraser ? Math.max(16, Math.round(width * 2.5)) : width);
    function redraw() {
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, cv.width, cv.height);
      strokes.forEach((s) => line(ctx, s, scale));
    }
    function fit() {
      const aw = stage.clientWidth - 20;
      const ah = stage.clientHeight - 20;
      if (aw <= 0 || ah <= 0) return;
      const w = Math.min(aw, (ah * W) / H);
      const dpr = window.devicePixelRatio || 1;
      cv.style.width = w + 'px';
      cv.style.height = (w * H) / W + 'px';
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(((w * H) / W) * dpr);
      scale = cv.width / W;
      redraw();
    }
    const ro = new ResizeObserver(fit);
    ro.observe(stage);
    function pos(e) {
      const r = cv.getBoundingClientRect();
      return [Math.round(((e.clientX - r.left) / r.width) * W), Math.round(((e.clientY - r.top) / r.height) * H)].map((v, i) => Math.max(0, Math.min(i ? H : W, v)));
    }
    function showBrush(e) {
      if (!enabled || fill) { brush.hidden = true; return; }
      const sr = stage.getBoundingClientRect();
      const cr = cv.getBoundingClientRect();
      const size = Math.max(6, (penW() * cr.width) / W);
      brush.hidden = false;
      brush.classList.toggle('erase', eraser);
      brush.style.width = brush.style.height = size + 'px';
      brush.style.left = (Math.max(cr.left, Math.min(cr.right, e.clientX)) - sr.left) + 'px';
      brush.style.top = (Math.max(cr.top, Math.min(cr.bottom, e.clientY)) - sr.top) + 'px';
    }
    stage.addEventListener('pointerdown', (e) => {
      if (!enabled) return;
      const p = pos(e);
      if (fill) {
        // 塗りつぶし：1点だけの「線」として記録する（あとから同じ順番で描きなおせる）
        const s0 = { c: color, w: 1, f: 1, p: [p] };
        strokes.push(s0);
        line(ctx, s0, scale);
        if (opts.onChange) opts.onChange();
        return;
      }
      stage.setPointerCapture(e.pointerId);
      cur = { c: eraser ? ERASER : color, w: penW(), p: [p] };
      strokes.push(cur);
      line(ctx, cur, scale);
      showBrush(e);
    });
    stage.addEventListener('pointermove', (e) => {
      showBrush(e);
      if (!cur) return;
      if (!enabled) { end(); return; }
      const p = pos(e);
      const l = cur.p[cur.p.length - 1];
      if (Math.abs(p[0] - l[0]) + Math.abs(p[1] - l[1]) < 3) return;
      cur.p.push(p);
      line(ctx, { c: cur.c, w: cur.w, p: [l, p] }, scale);
    });
    stage.addEventListener('pointerleave', () => { if (!cur) brush.hidden = true; });
    function end() { if (!cur) return; cur = null; if (opts.onChange) opts.onChange(); }
    stage.addEventListener('pointerup', end);
    stage.addEventListener('pointercancel', end);

    // 道具
    const sws = PALETTE.map((c, i) => {
      const b = el('button', 'sk-sw' + (i === 0 ? ' on' : ''));
      b.type = 'button'; b.style.background = c; b.title = '色';
      b.addEventListener('click', () => { color = c; eraser = false; drawTools(); });
      tools.appendChild(b);
      return b;
    });
    tools.appendChild(el('div', 'sk-sep'));
    const wds = WIDTHS.map((w) => {
      const b = el('button', 'sk-wd');
      b.type = 'button'; b.title = '太さ';
      b.appendChild(el('i'));
      b.addEventListener('click', () => { width = w; drawTools(); });
      tools.appendChild(b);
      return b;
    });
    tools.appendChild(el('div', 'sk-sep'));
    const fl = el('button', 'sk-tool'); fl.type = 'button'; fl.textContent = '塗りつぶし';
    fl.addEventListener('click', () => { fill = !fill; if (fill) eraser = false; drawTools(); });
    const er = el('button', 'sk-tool'); er.type = 'button'; er.textContent = '消しゴム';
    er.addEventListener('click', () => { eraser = !eraser; if (eraser) fill = false; drawTools(); });
    const un = el('button', 'sk-tool'); un.type = 'button'; un.textContent = '1つ戻す';
    un.addEventListener('click', () => { if (!enabled || !strokes.length) return; strokes.pop(); redraw(); if (opts.onChange) opts.onChange(); });
    const cl = el('button', 'sk-tool warn'); cl.type = 'button'; cl.textContent = '全部消す';
    cl.addEventListener('click', () => { if (!enabled || !strokes.length) return; strokes = []; redraw(); if (opts.onChange) opts.onChange(); });
    [fl, er, un, cl].forEach((b) => tools.appendChild(b));
    function drawTools() {
      sws.forEach((b, i) => b.classList.toggle('on', !eraser && PALETTE[i] === color));
      wds.forEach((b, i) => {
        b.classList.toggle('on', WIDTHS[i] === width);
        const sz = eraser ? Math.max(16, Math.round(WIDTHS[i] * 2.5)) : WIDTHS[i];
        const d = b.firstChild;
        d.style.width = d.style.height = Math.min(30, sz + 2) + 'px';
        d.classList.toggle('erase', eraser);
      });
      er.classList.toggle('on', eraser);
      fl.classList.toggle('on', fill);
      stage.classList.toggle('fillmode', fill);
    }
    drawTools();
    return {
      el: root,
      strokes: () => strokes.map((s) => ({ c: s.c, w: s.w, p: s.p.slice() })),
      set(list) { strokes = (list || []).map((s) => ({ c: s.c, w: s.w, p: s.p.slice() })); redraw(); },
      clear() { strokes = []; redraw(); },
      enable(b) { enabled = !!b; root.classList.toggle('sk-off', !enabled); stage.classList.toggle('can', enabled); if (!enabled) { brush.hidden = true; end(); } },
      isEmpty: () => !strokes.length,
      destroy() { ro.disconnect(); box.textContent = ''; }
    };
  }
  window.Sketch = { pad, render, shapes, PALETTE, W, H };
})();
