/* 塗りつぶし（お絵かき共通）
 *  FloodFill(ctx, x, y, '#RRGGBB') … キャンバスの (x, y)（ピクセル）と同じような色の、つながった場所を塗る
 *  線のふちのぼやけた色まで塗れるように、少しだけ色の差をゆるし、最後に1ピクセル広げる
 */
(function () {
  'use strict';
  const TOL = 72; // 色の差（R・G・Bの差の合計）がこれ以下なら同じ色とみなす
  function hex(c) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(c || ''));
    const n = m ? parseInt(m[1], 16) : 0;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function FloodFill(ctx, x, y, color) {
    const cv = ctx.canvas;
    const w = cv.width;
    const h = cv.height;
    x = Math.floor(x);
    y = Math.floor(y);
    if (x < 0 || y < 0 || x >= w || y >= h) return false;
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    const i0 = (y * w + x) * 4;
    const tr = d[i0];
    const tg = d[i0 + 1];
    const tb = d[i0 + 2];
    const [fr, fg, fb] = hex(color);
    if (Math.abs(tr - fr) + Math.abs(tg - fg) + Math.abs(tb - fb) <= 6) return false; // もう同じ色
    const same = (p) => Math.abs(d[p * 4] - tr) + Math.abs(d[p * 4 + 1] - tg) + Math.abs(d[p * 4 + 2] - tb) <= TOL;
    const mask = new Uint8Array(w * h);
    const stack = [x, y];
    while (stack.length) {
      const sy = stack.pop();
      let sx = stack.pop();
      let p = sy * w + sx;
      if (mask[p] || !same(p)) continue;
      // 左はしまでもどる
      while (sx > 0 && !mask[p - 1] && same(p - 1)) { sx--; p--; }
      let up = false;
      let down = false;
      for (; sx < w && !mask[p] && same(p); sx++, p++) {
        mask[p] = 1;
        if (sy > 0) { const q = p - w; const ok = !mask[q] && same(q); if (ok && !up) { stack.push(sx, sy - 1); up = true; } else if (!ok) up = false; }
        if (sy < h - 1) { const q = p + w; const ok = !mask[q] && same(q); if (ok && !down) { stack.push(sx, sy + 1); down = true; } else if (!ok) down = false; }
      }
    }
    // 1ピクセル広げて、線とのすきまをなくす
    const grow = mask.slice();
    for (let yy = 0; yy < h; yy++) {
      for (let xx = 0; xx < w; xx++) {
        const p = yy * w + xx;
        if (mask[p]) continue;
        if ((xx > 0 && mask[p - 1]) || (xx < w - 1 && mask[p + 1]) || (yy > 0 && mask[p - w]) || (yy < h - 1 && mask[p + w])) grow[p] = 1;
      }
    }
    for (let p = 0; p < grow.length; p++) {
      if (!grow[p]) continue;
      d[p * 4] = fr; d[p * 4 + 1] = fg; d[p * 4 + 2] = fb; d[p * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return true;
  }
  window.FloodFill = FloodFill;
})();
