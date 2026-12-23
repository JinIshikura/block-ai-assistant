// ブロックAIアシスタント：Scratch を軽くする（/bridge/perf.js）
//  page-bridge.js が、Scratch の作品のページで読みこむ。拡張機能の入れ直しはいらない。
//  ・高速モード：「画面を再描画せずに実行する」ブロック定義を JavaScript にコンパイルして動かす（/bridge/turbo.js）
//  ・スプライトが動くたびに、エディターの画面（スプライトの一覧・情報）を作り直さない（見た目は同じ）
//  設定：サーバーの /config.json の "perf"（先生用）。テスト用に localStorage 'bai-perf' で上書きできる。
(function () {
  'use strict';
  if (window.__baiPerf) return;
  window.__baiPerf = { loaded: true };
  const BASE = 'https://block-ai-assistant.pages.dev/';
  const H = Math.floor(Date.now() / 600000);
  const DEFAULTS = {
    compile: 'warp',        // 'warp'（おすすめ）・'all'（ぜんぶ）・'off'
    targetsFilter: true,    // スプライトが動いても、エディターに見える数字が変わらないときは画面を作り直さない
    fastTouching: true,     // 「〜に触れた」を速く調べる（結果は同じ）
    drawSkip: true          // 何も変わっていないコマは、ステージをかき直さない
  };
  const api = () => window.__blockAiApi;

  function readLocal() {
    try { return JSON.parse(localStorage.getItem('bai-perf') || '{}') || {}; } catch (e) { return {}; }
  }
  function loadConfig() {
    return fetch(BASE + 'config.json?h=' + H, { credentials: 'omit' })
      .then((r) => (r.ok ? r.json() : {}))
      .then((c) => (c && c.perf) || {})
      .catch(() => ({}));
  }

  // ---- スプライトが動いても、エディターに見える数字が変わらないときは、画面を作り直さない ----
  //  Scratch は、スプライトが動いたコマごとに「スプライトの一覧・情報」を全部作り直している（targetsUpdate）。
  //  エディターに出ているのは、えらんでいるスプライトの x・y・向き・大きさ（整数にまるめたもの）と、
  //  スプライトの名前・コスチュームなので、それが変わらないときは知らせない。
  function installTargetsFilter(vm, state) {
    if (vm.__baiTargetsFilter) return;
    vm.__baiTargetsFilter = true;
    const orig = vm.emitTargetsUpdate;
    if (typeof orig !== 'function') return;
    // エディターに見える値（えらんでいるスプライトの x・y・向き・大きさ、スプライトの名前・コスチューム など）
    const sigPos = () => {
      const ed = vm.editingTarget;
      let s = ed ? Math.round(ed.x) + ',' + Math.round(ed.y) + ',' + Math.round(ed.direction) + ',' + Math.round(ed.size) : '';
      const ts = vm.runtime.targets;
      for (let i = 0; i < ts.length; i++) if (ts[i].isOriginal) s += ',' + ts[i].currentCostume;
      return s;
    };
    const sigMain = () => {
      const ed = vm.editingTarget;
      let s = ed ? ed.id + '|' + (ed.visible ? 1 : 0) + (ed.draggable ? 1 : 0) + ed.rotationStyle : '';
      const ts = vm.runtime.targets;
      for (let i = 0; i < ts.length; i++) {
        const t = ts[i];
        if (!t.isOriginal) continue;
        const sp = t.sprite;
        s += '|' + t.id + ':' + t.getName() + ':' + (sp ? sp.costumes.length + ':' + sp.sounds.length : '');
      }
      return s;
    };
    let lastMain = null;
    let lastPos = null;
    state.tuSkipped = 0;
    state.tuSent = 0;
    const remember = () => {
      try { lastMain = sigMain(); lastPos = sigPos(); } catch (e) { lastMain = lastPos = null; }
    };
    vm.emitTargetsUpdate = function (triggerProjectChange) {
      // false：作品が動いているあいだ（runtime のコマの終わり）に来るもの。それ以外（名前を変えた など）はいつも通り
      if (triggerProjectChange === false && state.settings.targetsFilter) {
        let m, p;
        try { m = sigMain(); p = sigPos(); } catch (e) { m = p = null; }
        if (m !== null && m === lastMain && p === lastPos) { state.tuSkipped++; return; }
        state.tuSent++;
        const r = orig.apply(this, arguments);
        remember();
        return r;
      }
      const r = orig.apply(this, arguments);
      remember();
      return r;
    };
  }

  // ---- 「〜に触れた」を速く調べる（結果は Scratch とまったく同じ）----
  //  Scratch（scratch-render）の isTouchingDrawables は、重なっている四角の中の点をひとつずつ、
  //  スプライトの絵の上かどうか調べている。その1点ずつの計算（座標の変換と絵のピクセルを見る）を、
  //  同じ式・同じ順番のまま、関数の呼び出しなしで行う。使えない場合（効果がかかっている など）は、いつもの調べ方。
  function installFastTouching(renderer, state) {
    if (!renderer || renderer.__baiFastTouch || typeof renderer.isTouchingDrawables !== 'function') return false;
    const orig = renderer.isTouchingDrawables;
    let SkinProto = null;
    let SilProto = null;
    // 絵（Skin）と、当たり判定用の絵（Silhouette）の「もともとの」関数を見つける
    const learn = (skin) => {
      if (SkinProto || !skin) return;
      let p = Object.getPrototypeOf(skin);
      while (p && !Object.prototype.hasOwnProperty.call(p, 'isTouchingLinear')) p = Object.getPrototypeOf(p);
      if (!p) return;
      const sil = skin._silhouette;
      if (!sil) return;
      let q = Object.getPrototypeOf(sil);
      while (q && !Object.prototype.hasOwnProperty.call(q, 'isTouchingLinear')) q = Object.getPrototypeOf(q);
      if (!q) return;
      SkinProto = p;
      SilProto = q;
    };
    // 1つのスプライトを、速い調べ方で調べられるようにする（できないときは null）
    const sampler = (d) => {
      if (!d || d.enabledEffects !== 0) return null;
      const skin = d.skin;
      if (!skin) return null;
      learn(skin);
      if (!SkinProto) return null;
      const lin = d.isTouching === d._isTouchingLinear;
      const near = d.isTouching === d._isTouchingNearest;
      if (!lin && !near) return null;
      if (skin.isTouchingLinear !== SkinProto.isTouchingLinear || skin.isTouchingNearest !== SkinProto.isTouchingNearest) return null;
      const sil = skin._silhouette;
      if (!sil || sil.isTouchingLinear !== SilProto.isTouchingLinear || sil.isTouchingNearest !== SilProto.isTouchingNearest) return null;
      const m = d._inverseMatrix;
      if (!m || m.length !== 16) return null;
      return { lin, data: sil._colorData, W: sil._width, H: sil._height,
        m0: m[0], m1: m[1], m3: m[3], m4: m[4], m5: m[5], m7: m[7], m12: m[12], m13: m[13], m15: m[15] };
    };
    // Drawable の getLocalPosition と Silhouette の isTouchingLinear / isTouchingNearest と同じ計算
    //  （とちゅうの値は Float32Array に入るので、Math.fround で同じように丸める）
    const touchAt = (s, v0, v1) => {
      const data = s.data;
      if (!data) return false;
      const d = (v0 * s.m3) + (v1 * s.m7) + s.m15;
      let lx = Math.fround(0.5 - (((v0 * s.m0) + (v1 * s.m4) + s.m12) / d));
      let ly = Math.fround((((v0 * s.m1) + (v1 * s.m5) + s.m13) / d) + 0.5);
      if (Math.abs(lx) < 1e-6) lx = 0;
      if (Math.abs(ly) < 1e-6) ly = 0;
      const W = s.W;
      const H = s.H;
      const x = Math.floor(lx * (W - 1));
      const y = Math.floor(ly * (H - 1));
      if (x < W && y < H && x >= 0 && y >= 0 && data[(((y * W) + x) * 4) + 3] > 0) return true;
      if (!s.lin) return false;
      if (x + 1 < W && y < H && x + 1 >= 0 && y >= 0 && data[(((y * W) + x + 1) * 4) + 3] > 0) return true;
      if (x < W && y + 1 < H && x >= 0 && y + 1 >= 0 && data[((((y + 1) * W) + x) * 4) + 3] > 0) return true;
      if (x + 1 < W && y + 1 < H && x + 1 >= 0 && y + 1 >= 0 && data[((((y + 1) * W) + x + 1) * 4) + 3] > 0) return true;
      return false;
    };
    const point = new Float32Array(3);
    renderer.isTouchingDrawables = function (drawableID, candidateIDs) {
      if (!state.settings.fastTouching) return orig.apply(this, arguments);
      if (candidateIDs === undefined) candidateIDs = this._drawList;
      const all = this._allDrawables;
      const candidates = this._candidatesTouching(drawableID, candidateIDs.filter((id) => all[id]._visible));
      if (candidates.length === 0 || !all[drawableID]._visible) return false;
      const bounds = this._candidatesBounds(candidates);
      const drawable = all[drawableID];
      drawable.updateCPURenderAttributes();
      const sd = sampler(drawable);
      const n = candidates.length;
      const cs = new Array(n);
      let allFast = !!sd;
      for (let i = 0; i < n; i++) { cs[i] = sampler(candidates[i].drawable); if (!cs[i]) allFast = false; }
      state.touchFast = (state.touchFast || 0) + (allFast ? 1 : 0);
      state.touchSlow = (state.touchSlow || 0) + (allFast ? 0 : 1);
      const left = bounds.left, right = bounds.right, bottom = bounds.bottom, top = bounds.top;
      if (allFast) {
        for (let x = left; x <= right; x++) {
          for (let y = bottom; y <= top; y++) {
            if (touchAt(sd, x, y)) {
              for (let i = 0; i < n; i++) if (touchAt(cs[i], x, y)) return true;
            }
          }
        }
        return false;
      }
      // 速く調べられないものがまじっているときは、そのぶんだけ、もともとの調べ方を使う
      for (let x = left; x <= right; x++) {
        point[0] = x;
        for (let y = bottom; y <= top; y++) {
          point[1] = y;
          if (sd ? touchAt(sd, x, y) : drawable.isTouching(point)) {
            for (let i = 0; i < n; i++) {
              if (cs[i] ? touchAt(cs[i], x, y) : candidates[i].drawable.isTouching(point)) return true;
            }
          }
        }
      }
      return false;
    };
    renderer.__baiFastTouch = true;
    return true;
  }


  // ---- 何も変わっていないコマは、ステージをかき直さない ----
  //  Scratch は、作品が止まっているときも、1秒に30回ステージをかき直している。
  //  スプライトの場所・向き・大きさ・見た目・効果・ペン・絵の読みこみ など、ステージの見た目を変える命令が
  //  来たときだけかき直す（来たかどうかは、レンダラーの関数をつつんで調べる）。念のため0.5秒に1回はかき直す。
  const RENDER_READONLY = {
    getNativeSize: 1, getDrawableOrder: 1, getBounds: 1, getBoundsForBubble: 1, getCurrentSkinSize: 1, getSkinSize: 1,
    getSkinRotationCenter: 1, isTouchingColor: 1, _getMaxPixelsForCPU: 1, _enterDrawBackground: 1, _exitDrawBackground: 1,
    _isTouchingColorGpuStart: 1, _isTouchingColorGpuFin: 1, isTouchingDrawables: 1, clientSpaceToScratchBounds: 1,
    drawableTouching: 1, drawableTouchingScratchRect: 1, drawableTouchingScratchPoint: 1, pick: 1, extractDrawableScreenSpace: 1,
    extractColor: 1, _touchingBounds: 1, _candidatesTouching: 1, _candidatesBounds: 1, getFencedPositionOfDrawable: 1,
    enterDrawRegion: 1, _doExitDrawRegion: 1, _drawThese: 1, _getConvexHullPointsForDrawable: 1, canHazPixels: 1,
    _visibleDrawList: 1, _endIndexForKnownLayerGroup: 1
  };
  const DRAWABLE_UPDATE = {
    updateDrawablePosition: 1, updateDrawableDirection: 1, updateDrawableScale: 1, updateDrawableDirectionScale: 1,
    updateDrawableVisible: 1, updateDrawableEffect: 1, updateDrawableProperties: 1, updateDrawableSkinId: 1
  };
  function installDrawSkip(vm, state) {
    const R = vm.renderer;
    if (!R || R.__baiDrawSkip || typeof R.draw !== 'function') return false;
    R.__baiDrawSkip = true;
    let dirty = true;
    let maybe = false;
    let lastDraw = 0;
    let skinHooked = false;
    // 前にかいたときの、スプライトごとの見た目の値
    let lastSnaps = new Map();
    const takeSnaps = (all) => {
      const m = new Map();
      for (let i = 0; i < all.length; i++) { const d = all[i]; if (d) m.set(d, { skin: d.skin, v: snap(d) }); }
      return m;
    };
    const changedSinceLastDraw = (all) => {
      let n = 0;
      for (let i = 0; i < all.length; i++) {
        const d = all[i];
        if (!d) continue;
        n++;
        const o = lastSnaps.get(d);
        if (!o || o.skin !== d.skin || !sameSnap(o.v, snap(d))) return true;
      }
      return n !== lastSnaps.size;
    };
    state.drawn = 0;
    state.drawSkipped = 0;
    state.markDirty = () => { dirty = true; };
    // どの命令でかき直しになったか（きれい→よごれ になったときだけ数える。調べる用）
    state.dirtyBy = {};
    const why = (name) => { if (!dirty) state.dirtyBy[name] = (state.dirtyBy[name] || 0) + 1; };
    // スプライト（drawable）のいまの見た目の値
    const snap = (d) => {
      const u = d._uniforms || {};
      const a = [d._position && d._position[0], d._position && d._position[1], d._direction, d._scale && d._scale[0], d._scale && d._scale[1],
        d._visible, d.enabledEffects, d._rotationCenter && d._rotationCenter[0], d._rotationCenter && d._rotationCenter[1]];
      for (const k in u) if (typeof u[k] === 'number') a.push(u[k]);
      return a;
    };
    const sameSnap = (a, b) => {
      if (a.length !== b.length) return false;
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && !(a[i] !== a[i] && b[i] !== b[i])) return false;
      return true;
    };
    // 絵（Skin）が変わった（SVG の読みこみが終わった など）ときも、かき直す
    const hookSkins = () => {
      const all = R._allSkins;
      const sk = all && (Array.isArray(all) ? all.find(Boolean) : null);
      if (!sk) return false;
      let p = Object.getPrototypeOf(sk);
      while (p && !Object.prototype.hasOwnProperty.call(p, 'isTouchingLinear')) p = Object.getPrototypeOf(p);
      if (!p) return true;
      if (!p.__baiEmitHook && typeof p.emit === 'function') {
        const origEmit = p.emit;
        p.emit = function (ev) { why('skin:' + ev); dirty = true; return origEmit.apply(this, arguments); };
        p.__baiEmitHook = true;
      }
      return true;
    };
    skinHooked = hookSkins();
    const proto = Object.getPrototypeOf(R);
    for (const name of Object.getOwnPropertyNames(proto)) {
      if (name === 'constructor' || name === 'draw' || RENDER_READONLY[name]) continue;
      const desc = Object.getOwnPropertyDescriptor(proto, name);
      if (!desc || typeof desc.value !== 'function') continue;
      const orig = desc.value;
      if (DRAWABLE_UPDATE[name]) {
        // スプライトの場所・向きなどは、コマのとちゅうで動かしてもどすこと（物理の「1つ下に動いて地面を調べて、もどる」など）が
        // よくあるので、ここでは「変わったかも」とだけ覚えて、かく直前に、前にかいたときとくらべる
        R[name] = function () {
          maybe = true;
          return orig.apply(this, arguments);
        };
      } else if (name === 'setDrawableOrder') {
        R[name] = function () {
          if (dirty || !Array.isArray(this._drawList)) { why(name); dirty = true; return orig.apply(this, arguments); }
          const before = this._drawList.join(',');
          const r = orig.apply(this, arguments);
          if (this._drawList.join(',') !== before) { why(name); dirty = true; }
          return r;
        };
      } else {
        R[name] = function () {
          why(name);
          dirty = true;
          const r = orig.apply(this, arguments);
          if (!skinHooked) skinHooked = hookSkins();
          return r;
        };
      }
    }
    const origDraw = R.draw;
    // とばしてよいのは、Scratch がコマごとに描くとき（runtime._step の中）だけ。
    //  ほかから描いてすぐ写すとき（学習モードのステージ表示 stageFrame など）は、かならず描く
    //  （WebGL は描いたあと画面に出すと中身が消えるので、とばすと真っ黒が写る）
    let inStep = 0;
    const rt = vm.runtime;
    if (rt && typeof rt._step === 'function' && !rt.__baiStepWrap) {
      rt.__baiStepWrap = true;
      const origStep = rt._step;
      rt._step = function () {
        inStep++;
        try { return origStep.apply(this, arguments); } finally { inStep--; }
      };
    }
    R.draw = function () {
      if (!inStep) {
        state.drawn++;
        lastDraw = Date.now();
        const r0 = origDraw.apply(this, arguments);
        dirty = false;
        maybe = false;
        if (Array.isArray(this._allDrawables)) lastSnaps = takeSnaps(this._allDrawables);
        return r0;
      }
      const now = Date.now();
      const all = this._allDrawables;
      if (!dirty && maybe && state.settings.drawSkip) {
        if (!Array.isArray(all) || changedSinceLastDraw(all)) { why('drawable'); dirty = true; } else maybe = false;
      }
      if (!dirty && !maybe && state.settings.drawSkip && now - lastDraw < 500 && !(this._snapshotCallbacks && this._snapshotCallbacks.length)) {
        state.drawSkipped++;
        return;
      }
      state.drawn++;
      lastDraw = now;
      const r = origDraw.apply(this, arguments);
      dirty = false;
      maybe = false;
      if (Array.isArray(all)) lastSnaps = takeSnaps(all);
      return r;
    };
    const mark = () => { dirty = true; };
    document.addEventListener('visibilitychange', mark);
    document.addEventListener('fullscreenchange', mark);
    window.addEventListener('resize', mark);
    window.addEventListener('pageshow', mark);
    try { R.canvas.addEventListener('webglcontextrestored', mark); } catch (e) { /* noop */ }
    return true;
  }

  // ---- 高速モード（コンパイル） ----
  function loadTurbo(vm, state) {
    const mode = state.settings.compile;
    if (window.BaiTurbo) { state.turbo = window.BaiTurbo.install(vm, { mode }); return; }
    if (mode === 'off') return;
    const s = document.createElement('script');
    s.src = BASE + 'bridge/turbo.js?h=' + H;
    s.onload = () => {
      try {
        if (window.BaiTurbo) state.turbo = window.BaiTurbo.install(vm, { mode: state.settings.compile });
      } catch (e) { if (window.console) console.warn('[高速モード] 使えませんでした', e); }
    };
    (document.head || document.documentElement).appendChild(s);
  }

  function init(vm, settings) {
    const state = window.__baiPerf;
    state.settings = settings;
    state.vm = vm;
    try { installTargetsFilter(vm, state); } catch (e) { /* noop */ }
    try { installFastTouching(vm.renderer, state); } catch (e) { /* noop */ }
    try { installDrawSkip(vm, state); } catch (e) { /* noop */ }
    try { loadTurbo(vm, state); } catch (e) { /* noop */ }
    state.setCompile = (m) => {
      state.settings.compile = m;
      if (state.turbo) state.turbo.setMode(m);
      else if (m !== 'off') loadTurbo(vm, state);
    };
    state.stats = () => ({ settings: state.settings, tuSkipped: state.tuSkipped, tuSent: state.tuSent, touchFast: state.touchFast || 0, touchSlow: state.touchSlow || 0, drawn: state.drawn, drawSkipped: state.drawSkipped, dirtyBy: state.dirtyBy, turbo: state.turbo ? state.turbo.stats() : null });
  }

  // テスト用
  window.__baiPerfLib = { installTargetsFilter, installFastTouching, installDrawSkip, loadTurbo };

  // 数字の欄に全角で打っても半角に直す（/bridge/zenkaku.js）
  function loadZenkaku() {
    if (window.__baiZenkaku) return;
    const s = document.createElement('script');
    s.src = BASE + 'bridge/zenkaku.js?h=' + H;
    (document.head || document.documentElement).appendChild(s);
  }

  // スプライトを消すときの「はい」「いいえ」が画面の外に出ないようにする（/bridge/popfix.js）
  function loadPopfix() {
    if (window.__baiPopfix) return;
    const s = document.createElement('script');
    s.src = BASE + 'bridge/popfix.js?h=' + H;
    (document.head || document.documentElement).appendChild(s);
  }

  function boot() {
    if (window.__baiPerfNoBoot) return;
    try { loadZenkaku(); } catch (e) { /* noop */ }
    try { loadPopfix(); } catch (e) { /* noop */ }
    loadConfig().then((cfg) => {
      const settings = Object.assign({}, DEFAULTS, cfg, readLocal());
      let tries = 0;
      const iv = setInterval(() => {
        const vm = api() && api().findVM();
        if (vm || ++tries > 240) {
          clearInterval(iv);
          if (vm) init(vm, settings);
        }
      }, 500);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
