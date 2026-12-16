// ブロックAIアシスタント - 物理（重力）チェックボックス
//  Scratch のエディターの右下（スプライトの情報の欄）に「物理（重力）」を足す。
//  チェックすると、そのスプライトに物理のブロック（定義ブロックと変数）が入り、緑の旗で重力が働く。
//  入れるブロックは Scratch の標準ブロックだけなので、拡張機能がない状態（ふつうの Scratch）でも同じように動く。
//  設定の数字は、旗のスクリプトの「物理のせってい」ブロックの数字として作品に保存される。
//  page-bridge.js（サーバー版）が、エディターの画面のときだけ読みこむ。
(function () {
  'use strict';
  if (typeof window === 'undefined' || window.__baiPhysicsUI) return;
  window.__baiPhysicsUI = true;

  const me = document.currentScript;
  const BASE = (me && me.src && /\/bridge\/physics\.js/.test(me.src)) ? me.src.replace(/physics\.js(\?.*)?$/, '') : 'https://block-ai-assistant.pages.dev/bridge/';
  const api = () => window.__blockAiApi || null;
  const E = () => window.BaiPhysics;

  // ---------------------------------------------------------------
  // 設定の初期値と、えらびやすい数字
  // ---------------------------------------------------------------
  const DEFAULTS = { gravity: 1, slip: 0.5, bounce: 0.2, mass: 1, rotate: false, air: 0, shape: 'box', width: 40, height: 40 };
  const PRESETS = {
    gravity: [['無重力', 0], ['月', 0.17], ['火星', 0.38], ['地球', 1], ['木星', 2.53]],
    slip: [['ゴム', 0], ['木', 0.5], ['氷', 0.95]],
    bounce: [['ねんど', 0], ['ボール', 0.6], ['スーパーボール', 0.9]],
    mass: [['かるい', 0.5], ['ふつう', 1], ['おもい', 3], ['とてもおもい', 10]],
    air: [['なし', 0], ['少し', 0.02], ['水の中', 0.1]]
  };
  // 設定の場所：どの定義ブロックの何番目か、どの変数か
  const SLOTS = {
    gravity: { call: 'setup', i: 0, v: 'G' },
    slip: { call: 'setup', i: 1, v: 'MU' },
    bounce: { call: 'setup', i: 2, v: 'BOUNCE' },
    mass: { call: 'setup', i: 3, v: 'MASS' },
    rotate: { call: 'setup', i: 4, v: 'ROT' },
    air: { call: 'setup2', i: 0, v: 'AIR' },
    shape: { call: 'setup2', i: 1, v: 'SHAPE' },
    width: { call: 'setup2', i: 2, v: 'BW' },
    height: { call: 'setup2', i: 3, v: 'BH' }
  };
  const isCircle = (v) => /^(まる|1|circle|true)$/.test(String(v).trim());

  // ---------------------------------------------------------------
  // 作品の中の物理ブロックを読む
  // ---------------------------------------------------------------
  function codeOf(B, b) {
    if (!b) return '';
    if (b.opcode === 'procedures_call') return (b.mutation && b.mutation.proccode) || '';
    if (b.opcode === 'procedures_definition') {
      const pr = B[b.inputs && b.inputs.custom_block && b.inputs.custom_block.block];
      return (pr && pr.mutation && pr.mutation.proccode) || '';
    }
    return '';
  }
  // 前の版のブロック（LEGACY）も、物理のブロックとして読む（作り直すときに消すため）
  const engineCodes = () => new Set(Object.values(E().P).map((p) => p.code).concat(E().LEGACY || []));
  const LEGACY_SETUP2 = '物理のくわしいせってい 空気 %s 半径 %s';
  const keyOfCode = (code) => Object.keys(E().P).find((k) => E().P[k].code === code) || '';

  // スクリプトの中のブロックを、ぜんぶたどる
  function walk(B, id, fn, depth) {
    let cur = B[id];
    let guard = 0;
    while (cur && guard++ < 2000) {
      fn(cur);
      Object.values(cur.inputs || {}).forEach((inp) => {
        if (inp && inp.block && B[inp.block] && (depth || 0) < 60) walk(B, inp.block, fn, (depth || 0) + 1);
      });
      cur = cur.next ? B[cur.next] : null;
    }
  }

  // 物理エンジンだけでできたスクリプト（旗・クローン）か
  function isPureRunner(B, top) {
    if (!top || (top.opcode !== 'event_whenflagclicked' && top.opcode !== 'control_start_as_clone')) return false;
    const codes = engineCodes();
    let cur = B[top.next];
    let guard = 0;
    let sawStep = false;
    while (cur && guard++ < 30) {
      if (cur.opcode === 'procedures_call') {
        if (!codes.has(codeOf(B, cur))) return false;
      } else if (cur.opcode === 'control_forever') {
        const inner = B[cur.inputs && cur.inputs.SUBSTACK && cur.inputs.SUBSTACK.block];
        if (!inner || inner.next || codeOf(B, inner) !== E().P.step.code) return false;
        sawStep = true;
      } else return false;
      cur = cur.next ? B[cur.next] : null;
    }
    return sawStep;
  }

  function argValue(B, call, i) {
    let ids = [];
    try { ids = JSON.parse(call.mutation.argumentids || '[]'); } catch (e) { ids = []; }
    const inp = call.inputs && call.inputs[ids[i]];
    const b = inp && B[inp.block];
    if (!b) return { literal: true, value: '', id: null };
    if (!b.shadow) return { literal: false, value: null, id: b.id };
    const f = b.fields && (b.fields.TEXT || b.fields.NUM || Object.values(b.fields)[0]);
    return { literal: true, value: f ? f.value : '', id: b.id, field: f ? f.name : 'TEXT' };
  }

  // スプライトの物理のようす
  function readInfo(t) {
    const B = t.blocks._blocks;
    const P = E().P;
    const codes = engineCodes();
    const info = { defs: {}, defTops: [], argIds: {}, pos: {}, runners: [], cloneRunners: [], pureClone: null, setupCall: null, setup2Call: null, targets: null };
    t.blocks.getScripts().forEach((id) => {
      const b = B[id];
      if (!b) return;
      if (b.opcode === 'procedures_definition') {
        const code = codeOf(B, b);
        if (!codes.has(code)) return;
        info.defs[code] = id;
        info.defTops.push(id);
        if ((E().LEGACY || []).indexOf(code) >= 0) info.legacy = true;
        const pr = B[b.inputs.custom_block.block];
        try { info.argIds[code] = JSON.parse(pr.mutation.argumentids || '[]'); } catch (e) { /* noop */ }
        info.pos['def:' + code] = { x: b.x, y: b.y };
        return;
      }
      // 物理を動かしているスクリプト（「物理_1コマ すすめる」を使っている）
      let usesStep = false;
      walk(B, id, (x) => {
        if (x.opcode !== 'procedures_call') return;
        const c = codeOf(B, x);
        if (c === P.step.code) usesStep = true;
        if (c === P.setup.code && !info.setupCall) info.setupCall = x.id;
        if (c === P.setup2.code && !info.setup2Call) info.setup2Call = x.id;
        if (c === LEGACY_SETUP2) { info.legacy = true; if (!info.setup2Call) { info.setup2Call = x.id; info.setup2Legacy = true; } }
      });
      if (!usesStep) return;
      if (b.opcode === 'control_start_as_clone') {
        info.cloneRunners.push(id);
        if (!info.pureClone && isPureRunner(B, b)) { info.pureClone = id; info.pos.clone = { x: b.x, y: b.y }; }
      } else {
        info.runners.push(id);
        if (b.opcode === 'event_whenflagclicked' && !info.pos.flag) info.pos.flag = { x: b.x, y: b.y };
      }
    });
    info.hasEngine = !!info.defs[P.step.code];
    info.enabled = info.hasEngine && info.runners.length > 0;
    info.rotateCode = !!info.defs[P.rotate.code];
    info.interact = !!info.defs[P.bodies.code];
    // 設定（数字）
    const s = Object.assign({}, DEFAULTS);
    info.literal = {};
    Object.keys(SLOTS).forEach((k) => {
      const sl = SLOTS[k];
      const callId = sl.call === 'setup' ? info.setupCall : info.setup2Call;
      if (!callId) return;
      // 前の版のくわしいせっていは「空気」だけ読む
      if (sl.call === 'setup2' && info.setup2Legacy && sl.i > 0) return;
      const a = argValue(B, B[callId], sl.i);
      info.literal[k] = a.literal;
      if (!a.literal) return;
      if (k === 'rotate') s.rotate = /^(する|ころがる|1|true)$/.test(String(a.value).trim());
      else if (k === 'shape') s.shape = isCircle(a.value) ? 'circle' : 'box';
      else if (String(a.value).trim() !== '' && isFinite(Number(a.value))) s[k] = Number(a.value);
    });
    info.settings = s;
    // 当たる相手（「当たりを しらべる」の中の「〜にふれた」）
    const hitId = info.defs[P.hit.code];
    if (hitId) {
      const list = [];
      let cur = B[B[hitId].next];
      let guard = 0;
      while (cur && guard++ < 200) {
        if (cur.opcode === 'control_if') {
          const cond = B[cur.inputs && cur.inputs.CONDITION && cur.inputs.CONDITION.block];
          if (cond && cond.opcode === 'sensing_touchingobject') {
            const m = B[cond.inputs.TOUCHINGOBJECTMENU && cond.inputs.TOUCHINGOBJECTMENU.block];
            if (m && m.opcode === 'operator_join') list.push({ type: 'self' });
            else if (m && m.fields && m.fields.TOUCHINGOBJECTMENU) {
              const v = m.fields.TOUCHINGOBJECTMENU.value;
              if (v === '_edge_') list.push({ type: 'edge' });
              else if (v !== '_mouse_') list.push({ type: 'sprite', name: v });
            }
          }
        }
        cur = cur.next ? B[cur.next] : null;
      }
      info.hitTargets = list.slice();
      info.targets = list;
    }
    // 物理スプライトの相手（「とうろく する」の中で、リストに書く「当たる相手」の文字 |名前|名前|）
    info.maskTargets = [];
    const reg = info.defs[P.register.code];
    if (reg) {
      const F = E().F;
      walkDef(B, reg, (x) => {
        if (x.opcode !== 'data_replaceitemoflist') return;
        const idx = B[x.inputs.INDEX && x.inputs.INDEX.block];
        if (!idx || idx.opcode !== 'operator_add' || textOf(B, idx.inputs.NUM2) !== String(F.mask)) return;
        const v = textOf(B, x.inputs.ITEM);
        if (v === null) return;
        v.split('|').filter(Boolean).forEach((nm) => {
          const tg = nm === t.getName() ? { type: 'self' } : { type: 'sprite', name: nm };
          if (!info.maskTargets.some((m) => m.type === tg.type && (m.name || '') === (tg.name || ''))) info.maskTargets.push(tg);
        });
      });
      info.targets = (info.targets || []).concat(info.maskTargets.filter((m) => !(info.targets || []).some((h) => h.type === m.type && (h.name || '') === (m.name || ''))));
    }
    return info;
  }

  const sprites = (vm) => vm.runtime.targets.filter((x) => x.isOriginal && !x.isStage);
  const physicsSprites = (vm) => sprites(vm).filter((x) => readInfo(x).enabled);

  // 画面の更新用に、物理のようすを覚えておく（ブロックが変わったら作り直す）
  let cache = null;
  function invalidate() { cache = null; }
  function state() {
    if (cache || !VM) return cache || { info: new Map(), phys: new Set() };
    const info = new Map();
    const phys = new Set();
    sprites(VM).forEach((x) => {
      const i = readInfo(x);
      info.set(x.id, i);
      if (i.enabled) phys.add(x.getName());
    });
    cache = { info, phys };
    return cache;
  }

  // 自分のスクリプトで、物理のブロック（物理でジャンプ など）を使っているか
  function usedByKid(t) {
    const B = t.blocks._blocks;
    const codes = engineCodes();
    const info = readInfo(t);
    const skip = new Set(info.defTops.concat(info.pureClone ? [info.pureClone] : []));
    let used = false;
    t.blocks.getScripts().forEach((id) => {
      if (used || skip.has(id)) return;
      walk(B, id, (x) => {
        if (x.opcode !== 'procedures_call') return;
        const c = codeOf(B, x);
        if (!codes.has(c)) return;
        const k = keyOfCode(c);
        if (E().PUBLIC.indexOf(k) >= 0) used = true;
      });
    });
    return used;
  }

  // ---------------------------------------------------------------
  // 物理ブロックを入れる・作り直す・消す
  // ---------------------------------------------------------------
  // 絵の大きさ（大きさ100%のときの はば・たかさ）と形（まる か しかく）を、絵のりんかくから決める
  function autoSize(t) {
    const out = { width: 40, height: 40, shape: 'box' };
    const k = Math.max(0.01, (t.size || 100) / 100);
    let pts = null;
    try {
      const r = t.renderer || (VM && VM.renderer);
      const d = r && r._allDrawables && r._allDrawables[t.drawableID];
      if (d) {
        if (typeof d.needsConvexHullPoints === 'function' && d.needsConvexHullPoints()) d.setConvexHullPoints(r._getConvexHullPointsForDrawable(t.drawableID));
        if (typeof d._getTransformedHullPoints === 'function') pts = d._getTransformedHullPoints();
      }
    } catch (e) { pts = null; }
    if (pts && pts.length >= 3) {
      // 向きの分だけもどして、大きさ100%にする
      const a = ((t.rotationStyle === 'all around' ? t.direction - 90 : 0) * Math.PI) / 180;
      const c = Math.cos(a), sn = Math.sin(a);
      const loc = pts.map((p) => { const x = p[0] - t.x, y = p[1] - t.y; return [(x * c - y * sn) / k, (x * sn + y * c) / k]; });
      const xs = loc.map((p) => p[0]), ys = loc.map((p) => p[1]);
      const l = Math.min(...xs), rr = Math.max(...xs), bb = Math.min(...ys), tt = Math.max(...ys);
      out.width = Math.max(4, Math.round(rr - l));
      out.height = Math.max(4, Math.round(tt - bb));
      // まるい：りんかくの面積が、まわりの四角の約 π/4（0.785）で、中心からのきょりがどこもほぼ同じ、はばとたかさもほぼ同じ
      //  （四角はりんかくの点が4つの角だけなので、面積の割合で見分ける）
      const cx = (l + rr) / 2, cy = (bb + tt) / 2;
      let area = 0;
      for (let i = 0; i < loc.length; i++) { const a = loc[i], b2 = loc[(i + 1) % loc.length]; area += a[0] * b2[1] - b2[0] * a[1]; }
      const fill = Math.abs(area) / 2 / Math.max(1, (rr - l) * (tt - bb));
      const rs = loc.map((p) => Math.hypot(p[0] - cx, p[1] - cy));
      const mean = rs.reduce((x, y) => x + y, 0) / rs.length;
      const sd = Math.sqrt(rs.reduce((x, y) => x + (y - mean) * (y - mean), 0) / rs.length);
      const ratio = out.width / out.height;
      if (loc.length >= 8 && fill > 0.7 && fill < 0.86 && mean > 0 && sd / mean < 0.08 && ratio > 0.85 && ratio < 1.18) out.shape = 'circle';
      return out;
    }
    try {
      const b = t.getBounds();
      if (b) { out.width = Math.max(4, Math.round((b.right - b.left) / k)); out.height = Math.max(4, Math.round((b.top - b.bottom) / k)); }
    } catch (e) { /* noop */ }
    return out;
  }

  function defaultTargets(vm, t) {
    const list = sprites(vm).filter((x) => x !== t).map((x) => ({ type: 'sprite', name: x.getName() }));
    list.push({ type: 'edge' });
    return list;
  }

  function localVar(t, name, type) {
    return Object.values(t.variables).find((v) => v.name === name && v.type === type) || null;
  }

  function newId() {
    return 'phys' + Math.random().toString(36).slice(2, 10) + (Date.now() % 100000).toString(36);
  }

  // たくさんのブロックを、まとめて消す・入れる（1こずつだと、そのたびに「作品が変わった」が出て重いので）
  function bulkDelete(t, topIds) {
    const B = t.blocks._blocks;
    topIds.forEach((top) => {
      if (!B[top]) return;
      t.blocks._deleteScript(top);
      const stack = [top];
      while (stack.length) {
        const id = stack.pop();
        const b = B[id];
        if (!b) continue;
        if (b.next) stack.push(b.next);
        Object.values(b.inputs || {}).forEach((inp) => {
          if (inp.block) stack.push(inp.block);
          if (inp.shadow && inp.shadow !== inp.block) stack.push(inp.shadow);
        });
        delete B[id];
      }
    });
    t.blocks.resetCache();
  }

  function bulkCreate(t, blocks) {
    const B = t.blocks._blocks;
    blocks.forEach((b) => {
      if (B[b.id]) return;
      B[b.id] = b;
      if (b.topLevel) t.blocks._addScript(b.id);
    });
    t.blocks.resetCache();
  }

  function changed(vm) {
    try { vm.runtime.emitProjectChanged(); } catch (e) { /* noop */ }
    invalidate();
  }

  function ensureLocalVars(t, names) {
    const ids = {};
    names.forEach((name) => {
      let v = localVar(t, name, '');
      if (!v) {
        const id = newId();
        t.createVariable(id, name, '');
        v = t.variables[id];
      }
      ids[name] = v.id;
    });
    return ids;
  }

  function ensureList(vm) {
    const stage = vm.runtime.getTargetForStage();
    let v = localVar(stage, E().LIST, 'list');
    if (!v) {
      const id = newId();
      stage.createVariable(id, E().LIST, 'list');
      v = stage.variables[id];
    }
    return v.id;
  }

  // 物理ブロックのならび（ワークスペースで上から置く順）
  function layoutOrder() {
    const P = E().P;
    const first = ['flag', 'clone', 'setup', 'setup2'].concat(E().PUBLIC);
    const rest = Object.keys(P).filter((k) => first.indexOf(k) < 0);
    return first.concat(rest).map((k) => (k === 'flag' || k === 'clone') ? k : 'def:' + P[k].code);
  }

  const needsLayout = new Set();
  const touched = new Set(); // 作り直したスプライト（ブロックの画面を読みこみ直すため）

  // 物理ブロック（定義ブロック）を入れる／作り直す。設定の数字は、旗のスクリプトの中にある
  //  cfg: { settings, targets, rotate, interact, withFlag }
  function install(vm, t, cfg) {
    const Eng = E();
    const info = readInfo(t);
    const physNames = new Set(cfg.physNames || []);
    const names = new Set(sprites(vm).map((x) => x.getName()));
    const targets = (cfg.targets || []).filter((tg) => tg.type !== 'sprite' || (names.has(tg.name) && tg.name !== t.getName()))
      .map((tg) => (tg.type === 'sprite' ? { type: 'sprite', name: tg.name, physics: physNames.has(tg.name) } : { type: tg.type }));
    const pos = Object.assign({}, info.pos, cfg.pos || {});
    // 古い定義ブロック（と、物理だけのクローンのスクリプト）を消す
    bulkDelete(t, info.defTops.concat(info.pureClone ? [info.pureClone] : []));
    const wantClone = !info.cloneRunners.length || !!info.pureClone;
    // 物理スプライトの相手（か自分のクローン）がいるときは、押し合いのブロックを入れる
    const interact = !!cfg.interact || targets.some((tg) => tg.type === 'self' || tg.physics);
    const opts = {
      spriteName: t.getName(), targets, settings: Object.assign({}, DEFAULTS, cfg.settings), rotate: !!cfg.rotate, interact,
      argIds: info.argIds
    };
    const only = Object.keys(Eng.P).concat(wantClone ? ['clone'] : [], cfg.withFlag ? ['flag'] : []);
    // 使う変数（このスプライトのみ）とリスト（すべてのスプライト用）
    const probe = Eng.compile(Object.assign({}, opts, { only, varId: () => 'x', listId: () => 'x' }));
    const ids = ensureLocalVars(t, probe.vars);
    const listId = probe.list ? ensureList(vm) : null;
    const out = Eng.compile(Object.assign({}, opts, { only, varId: (n) => ids[n], listId: () => listId, idPrefix: 'phys' }));
    // 置く場所：前と同じ場所。新しいものは、自分のスクリプトの右がわ
    const tops = t.blocks.getScripts().map((id) => t.blocks._blocks[id]).filter(Boolean);
    const right = tops.length ? Math.max(...tops.map((b) => (b.x || 0))) + 700 : 600;
    let y = Math.max(0, ...Object.values(pos).map((p) => (p && p.y) || 0)) + (Object.keys(pos).length ? 800 : 0);
    const byId = {};
    out.blocks.forEach((b) => { byId[b.id] = b; });
    out.topInfo.forEach((ti) => {
      const b = byId[ti.id];
      const key = ti.kind === 'def' ? 'def:' + ti.code : ti.key;
      if (pos[key]) { b.x = pos[key].x; b.y = pos[key].y; } else { b.x = right; b.y = y; y += 600; }
    });
    bulkCreate(t, out.blocks);
    needsLayout.add(t.id);
    touched.add(t.id);
    changed(vm);
    return out;
  }

  // 名前が変わったときの確かめ：ブロックの中に書いた名前（文字）が、いまの名前と同じか
  //  「〜にふれた」の名前は Scratch が自動で直すが、自分で書いた文字（相手の名前・自分の名前）は直らない
  function textOf(B, inp) {
    const b = inp && B[inp.block];
    const f = b && b.fields && (b.fields.TEXT || b.fields.NUM);
    return f ? String(f.value) : null;
  }
  function namesOk(t) {
    const B = t.blocks._blocks;
    const P = E().P;
    const name = t.getName();
    let good = true;
    const hit = B[readInfo(t).defs[P.hit.code]];
    let cur = hit && hit.next ? B[hit.next] : null;
    let guard = 0;
    while (cur && guard++ < 200) {
      if (cur.opcode === 'control_if') {
        const cond = B[cur.inputs.CONDITION && cur.inputs.CONDITION.block];
        const setb = B[cur.inputs.SUBSTACK && cur.inputs.SUBSTACK.block];
        const label = setb && setb.opcode === 'data_setvariableto' ? textOf(B, setb.inputs.VALUE) : null;
        if (cond && cond.opcode === 'sensing_touchingobject') {
          const m = B[cond.inputs.TOUCHINGOBJECTMENU && cond.inputs.TOUCHINGOBJECTMENU.block];
          if (m && m.opcode === 'operator_join') { if (label !== name || textOf(B, m.inputs.STRING1) !== name) good = false; } else if (m && m.fields && m.fields.TOUCHINGOBJECTMENU) {
            const v = m.fields.TOUCHINGOBJECTMENU.value;
            if (v !== '_edge_' && v !== '_mouse_' && label !== v) good = false;
          }
        }
      }
      cur = cur.next ? B[cur.next] : null;
    }
    // 物理スプライトの相手の名前が、いまもあるか
    const names = new Set(t.runtime.targets.filter((x) => x.isOriginal && !x.isStage).map((x) => x.getName()));
    if ((readInfo(t).maskTargets || []).some((m) => m.type === 'sprite' && !names.has(m.name))) good = false;
    // 押し合いのリストに書く自分の名前（「とうろく」の中）
    const reg = readInfo(t).defs[P.register.code];
    if (reg) {
      walkDef(B, reg, (x) => {
        if (x.opcode !== 'data_replaceitemoflist') return;
        const idx = B[x.inputs.INDEX && x.inputs.INDEX.block];
        if (idx && idx.opcode === 'operator_add' && textOf(B, idx.inputs.NUM2) === String(E().F.name)) {
          const v = textOf(B, x.inputs.ITEM);
          if (v !== null && v !== name) good = false;
        }
      });
    }
    return good;
  }
  function walkDef(B, defId, fn) {
    const d = B[defId];
    if (d && d.next) walk(B, d.next, fn);
  }

  // ほかの物理スプライトも、押し合いのあるなし・当たる相手の分け方・名前に合わせて作り直す
  //  renames：名前が変わったスプライト { 前の名前: いまの名前 }（相手の名前は文字で書いてあるので、自分で直す）
  function syncAll(vm, renames) {
    const phys = physicsSprites(vm);
    const physNames = new Set(phys.map((x) => x.getName()));
    const infos = new Map(phys.map((x) => [x, readInfo(x)]));
    const ren = renames || {};
    const curOf = (x) => (infos.get(x).targets || []).map((tg) => {
      if (tg.type !== 'sprite') return tg;
      const nm = Object.prototype.hasOwnProperty.call(ren, tg.name) ? ren[tg.name] : tg.name;
      return nm === x.getName() ? { type: 'self' } : (nm === tg.name ? tg : { type: 'sprite', name: nm });
    });
    const curs = new Map(phys.map((x) => [x, curOf(x)]));
    const interacts = (x) => {
      const mine = curs.get(x).some((tg) => tg.type === 'self' || (tg.type === 'sprite' && physNames.has(tg.name)));
      const others = phys.some((o) => o !== x && curs.get(o).some((tg) => tg.type === 'sprite' && tg.name === x.getName()));
      return mine || others;
    };
    const names = new Set(sprites(vm).map((s) => s.getName()));
    phys.forEach((x) => {
      const inf = infos.get(x);
      const want = interacts(x);
      const cur = curs.get(x);
      const same = cur.every((tg, i) => tg === inf.targets[i]);
      // 地面など（絵で調べる）に物理スプライトがいない、物理スプライトの相手（形で計算）に物理でないものがいない
      const placeOk = (inf.hitTargets || []).every((tg) => tg.type === 'edge' || (tg.type === 'sprite' && !physNames.has(tg.name))) &&
        (inf.maskTargets || []).every((tg) => tg.type === 'self' || physNames.has(tg.name));
      const goneOk = cur.every((tg) => tg.type !== 'sprite' || names.has(tg.name));
      if (inf.legacy) { migrate(vm, x, inf, cur, [...physNames]); return; }
      if (same && want === inf.interact && inf.rotateCode === !!inf.settings.rotate && placeOk && goneOk && namesOk(x)) return;
      install(vm, x, { settings: inf.settings, targets: cur, rotate: inf.settings.rotate, interact: want, physNames: [...physNames], withFlag: false });
    });
  }

  // 前の版（第1版）の物理ブロックを、新しい版に入れかえる。設定の数字と当たる相手はそのまま。形と大きさは絵から決める
  function migrate(vm, t, inf, targets, physNames) {
    try { vm.stopAll(); } catch (e) { /* noop */ }
    const settings = Object.assign({}, inf.settings, autoSize(t));
    const pos = inf.pos.flag ? { flag: inf.pos.flag } : {};
    stopRunners(t);
    install(vm, t, { settings, targets, rotate: settings.rotate, interact: false, physNames, withFlag: true, pos });
  }

  // 動かしているスクリプトから、物理のブロックだけを取りのぞく（子どもが足したブロックは残す）
  function removeFromChain(t, id) {
    const B = t.blocks._blocks;
    const b = B[id];
    if (!b) return;
    const parent = b.parent ? B[b.parent] : null;
    const next = b.next ? B[b.next] : null;
    if (parent) {
      if (parent.next === id) parent.next = next ? next.id : null;
      else {
        Object.values(parent.inputs || {}).forEach((inp) => {
          if (inp.block === id) inp.block = next ? next.id : null;
        });
      }
      if (next) next.parent = parent.id;
    } else if (next) {
      // いちばん上のブロック（ここには来ないはず）
      next.parent = null;
      next.topLevel = true;
      next.x = b.x; next.y = b.y;
      t.blocks._scripts.push(next.id);
    }
    b.next = null;
    t.blocks.deleteBlock(id);
  }

  function stopRunners(t) {
    const B = t.blocks._blocks;
    const codes = engineCodes();
    const P = E().P;
    const info = readInfo(t);
    info.runners.concat(info.cloneRunners).forEach((top) => {
      const tb = B[top];
      if (!tb) return;
      if (isPureRunner(B, tb)) { bulkDelete(t, [top]); return; }
      // 子どものブロックがまざっているときは、物理のブロックだけをぬく
      const kill = [];
      walk(B, top, (x) => {
        if (x.opcode === 'procedures_call' && codes.has(codeOf(B, x)) && E().PUBLIC.indexOf(keyOfCode(codeOf(B, x))) < 0) kill.push(x.id);
        if (x.opcode === 'control_forever') {
          const inner = B[x.inputs && x.inputs.SUBSTACK && x.inputs.SUBSTACK.block];
          if (inner && !inner.next && codeOf(B, inner) === P.step.code) kill.push(x.id);
        }
      });
      kill.filter((id, i) => kill.indexOf(id) === i).forEach((id) => {
        const x = B[id];
        if (!x) return;
        // forever の中の「1コマ すすめる」は forever ごと消す
        if (x.opcode === 'procedures_call' && x.parent && B[x.parent] && B[x.parent].opcode === 'control_forever' && kill.indexOf(x.parent) >= 0) return;
        removeFromChain(t, id);
      });
      const after = B[top];
      if (after && !after.next) bulkDelete(t, [top]);
    });
    t.blocks.resetCache();
  }

  function disable(vm, t, mode) {
    vm.stopAll();
    stopRunners(t);
    if (mode === 'all') {
      bulkDelete(t, readInfo(t).defTops);
      const names = new Set(E().allVars || Object.values(E().VARS));
      Object.values(t.variables).filter((v) => v.type === '' && names.has(v.name)).forEach((v) => {
        try { vm.runtime.monitorBlocks.deleteBlock(v.id); } catch (e) { /* noop */ }
        t.deleteVariable(v.id);
      });
      // 物理のスプライトがひとつもなくなったら、リストも消す
      if (!sprites(vm).some((x) => x !== t && readInfo(x).hasEngine)) {
        const stage = vm.runtime.getTargetForStage();
        const l = localVar(stage, E().LIST, 'list');
        if (l) {
          try { vm.runtime.monitorBlocks.deleteBlock(l.id); } catch (e) { /* noop */ }
          stage.deleteVariable(l.id);
        }
      }
    }
    changed(vm);
    syncAll(vm);
  }

  // ---------------------------------------------------------------
  // 設定を変える
  // ---------------------------------------------------------------
  //  作品（VM）の数字をすぐ変え、ブロックの画面に出ていれば画面の数字も変える
  //  （画面から VM へのお知らせは少しおくれて来るので、先に VM を変えておく。あとで同じ数字が来ても同じ）
  //  このあとブロックの画面を読みこみ直すときは、画面は変えない（useWs = false）
  function setArg(vm, t, callId, i, value, useWs) {
    const B = t.blocks._blocks;
    const call = B[callId];
    if (!call) return false;
    const a = argValue(B, call, i);
    if (!a.literal || !a.id) return false;
    t.blocks.changeBlock({ id: a.id, element: 'field', name: a.field || 'TEXT', value: String(value) });
    if (useWs !== false) {
      const ws = vm.editingTarget === t && api() ? api().findWorkspace() : null;
      const wb = ws && ws.getBlockById(a.id);
      if (wb && typeof wb.setFieldValue === 'function') {
        try { wb.setFieldValue(String(value), a.field || 'TEXT'); } catch (e) { /* noop */ }
      }
    }
    changed(vm);
    return true;
  }

  // 動いている最中でも、すぐに効くように変数も変える（クローンにも）
  function setLive(vm, t, varKey, value) {
    const name = E().VARS[varKey];
    vm.runtime.targets.filter((x) => x.sprite === t.sprite).forEach((x) => {
      const v = Object.values(x.variables).find((vv) => vv.name === name && vv.type === '');
      if (v) v.value = value;
    });
  }

  function applySetting(vm, t, key, value) {
    const info = readInfo(t);
    const sl = SLOTS[key];
    if (!sl) return;
    const callId = sl.call === 'setup' ? info.setupCall : info.setup2Call;
    if (key === 'rotate') {
      if (callId) setArg(vm, t, callId, sl.i, value ? 'する' : 'しない', false);
      const s = Object.assign({}, readInfo(t).settings, { rotate: !!value });
      vm.stopAll();
      install(vm, t, { settings: s, targets: info.targets || [], rotate: !!value, interact: info.interact, physNames: physicsSprites(vm).map((x) => x.getName()), withFlag: false });
      if (value) { try { t.setRotationStyle('all around'); } catch (e) { /* noop */ } }
      refreshWs(vm, t);
      return;
    }
    if (key === 'shape') {
      const circle = isCircle(value) || value === 'circle';
      if (callId) setArg(vm, t, callId, sl.i, circle ? 'まる' : 'しかく');
      setLive(vm, t, sl.v, circle ? 1 : 0);
      return;
    }
    if ((key === 'width' || key === 'height') && !(value > 0)) value = 40;
    if (callId) setArg(vm, t, callId, sl.i, value);
    if (key === 'mass' && !(value > 0)) value = 1;
    setLive(vm, t, sl.v, value);
  }
  // 絵の大きさ・形に合わせる
  function fitSize(vm, t) {
    const a = autoSize(t);
    applySetting(vm, t, 'width', a.width);
    applySetting(vm, t, 'height', a.height);
    applySetting(vm, t, 'shape', a.shape);
    return a;
  }

  function applyTargets(vm, t, targets) {
    const info = readInfo(t);
    vm.stopAll();
    const physNames = physicsSprites(vm).map((x) => x.getName());
    install(vm, t, { settings: info.settings, targets, rotate: info.settings.rotate, interact: info.interact, physNames, withFlag: false });
    syncAll(vm);
    refreshWs(vm, t);
  }

  function enable(vm, t) {
    const info = readInfo(t);
    vm.stopAll();
    const settings = Object.assign({}, DEFAULTS, autoSize(t));
    const targets = info.targets && info.targets.length ? info.targets : defaultTargets(vm, t);
    const physNames = physicsSprites(vm).map((x) => x.getName()).concat([t.getName()]);
    install(vm, t, { settings, targets, rotate: false, interact: false, physNames, withFlag: true });
    syncAll(vm);
    refreshWs(vm, t);
  }

  // ---------------------------------------------------------------
  // ワークスペース（ブロックの画面）
  // ---------------------------------------------------------------
  function refreshWs(vm, t) {
    const a = api();
    if (a && a.refresh) a.refresh(vm);
    else { try { vm.emitWorkspaceUpdate(); } catch (e) { /* noop */ } }
    if (vm.editingTarget === t) setTimeout(() => layout(vm, t), 60);
    // 左のブロックの一覧（パレット）の「ブロック定義」も、作り直したブロックに合わせる
    setTimeout(refreshPalette, 250);
  }
  //  （Scratch は、ブロックの画面を読みこみ直す「前」にパレットを作るので、そのままだと作り直した定義ブロックが出ない）
  function refreshPalette() {
    const ws = api() && api().findWorkspace();
    if (!ws) return;
    try {
      // 新しい Scratch（Blockly 版の scratch-blocks）
      const tb = typeof ws.getToolbox === 'function' ? ws.getToolbox() : null;
      if (tb && typeof tb.forceRerender === 'function') { tb.forceRerender(); return; }
      // これまでの Scratch
      if (typeof ws.refreshToolboxSelection_ === 'function') { ws.refreshToolboxSelection_(); return; }
      const t2 = ws.toolbox_;
      if (t2 && typeof t2.refreshSelection === 'function') t2.refreshSelection();
    } catch (e) { /* noop */ }
  }

  function rectOf(b) {
    const r = b.getBoundingRectangle();
    return r.topLeft ? { l: r.topLeft.x, t: r.topLeft.y, r: r.bottomRight.x, b: r.bottomRight.y } : { l: r.left, t: r.top, r: r.right, b: r.bottom };
  }

  // 物理のブロックを、自分のスクリプトの右がわに、たてにならべる
  function layout(vm, t) {
    if (!needsLayout.has(t.id) || vm.editingTarget !== t) return;
    const ws = api() && api().findWorkspace();
    if (!ws || typeof ws.getTopBlocks !== 'function') return;
    const info = readInfo(t);
    const keyOf = {};
    info.defTops.forEach((id) => { keyOf[id] = 'def:' + codeOf(t.blocks._blocks, t.blocks._blocks[id]); });
    info.runners.forEach((id) => { if (isPureRunner(t.blocks._blocks, t.blocks._blocks[id])) keyOf[id] = 'flag'; });
    if (info.pureClone) keyOf[info.pureClone] = 'clone';
    const engine = Object.keys(keyOf);
    if (!engine.length || !ws.getBlockById(engine[0])) return;
    needsLayout.delete(t.id);
    try {
      const mine = ws.getTopBlocks(false).filter((b) => !keyOf[b.id] && !(b.isShadow && b.isShadow()));
      let right = 0, top = 0;
      mine.forEach((b) => { const r = rectOf(b); right = Math.max(right, r.r); top = Math.min(top, r.t); });
      const x0 = mine.length ? right + 160 : 0;
      let y = mine.length ? top : 0;
      const order = layoutOrder();
      const sorted = engine.sort((a, b) => order.indexOf(keyOf[a]) - order.indexOf(keyOf[b]));
      sorted.forEach((id) => {
        const blk = ws.getBlockById(id);
        if (!blk || typeof blk.moveBy !== 'function') return;
        const r = rectOf(blk);
        blk.moveBy(x0 - r.l, y - r.t);
        y += (r.b - r.t) + 48;
      });
      // 自分のスクリプトがまだないときは、旗のスクリプト（設定の数字）が見えるようにする
      if (!mine.length && sorted.length && typeof ws.centerOnBlock === 'function') {
        try { ws.centerOnBlock(sorted[0]); } catch (e) { /* noop */ }
      }
    } catch (e) { /* noop */ }
  }

  function showBlocks(vm, t) {
    const ws = api() && api().findWorkspace();
    const info = readInfo(t);
    const id = info.setupCall || info.runners[0];
    if (!ws || !id) return;
    try {
      if (typeof ws.centerOnBlock === 'function') ws.centerOnBlock(id);
      const b = ws.getBlockById(id);
      if (b && typeof b.select === 'function') b.select();
    } catch (e) { /* noop */ }
  }

  // ---------------------------------------------------------------
  // 画面（右下の「物理（重力）」の行・設定・たしかめ）
  // ---------------------------------------------------------------
  const CSS = `
.bai-phys-row{display:flex;align-items:center;gap:.5rem;margin-top:.5rem;padding-top:.45rem;border-top:1px dashed hsla(0,0%,0%,.15);font-size:.75rem;color:#575e75;min-height:1.6rem}
.bai-phys-row.bai-small{gap:.3rem}
.bai-phys-check{display:inline-flex;align-items:center;gap:.3rem;font-weight:bold;cursor:pointer;user-select:none;white-space:nowrap}
.bai-phys-check input{width:1rem;height:1rem;margin:0;accent-color:#4c97ff;cursor:pointer}
.bai-phys-gear{border:1px solid #4c97ff;color:#4c97ff;background:#fff;border-radius:1rem;padding:.12rem .6rem;font-size:.72rem;font-weight:bold;cursor:pointer;white-space:nowrap}
.bai-phys-gear:hover{background:#e9f1fc}
.bai-phys-gear[disabled]{opacity:.35;cursor:default;background:#fff}
.bai-phys-sum{margin-left:auto;opacity:.75;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.bai-phys-badge{position:absolute;top:3px;left:3px;background:#4c97ff;color:#fff;font:bold 9px/1 "Helvetica Neue",Helvetica,Arial,sans-serif;padding:2px 4px;border-radius:6px;pointer-events:none;z-index:2}
.bai-phys-pop{position:fixed;z-index:600;width:340px;max-height:calc(100vh - 16px);overflow:auto;background:#fff;border:2px solid #4c97ff;border-radius:12px;box-shadow:0 8px 28px rgba(0,0,0,.22);font-family:"Helvetica Neue",Helvetica,Arial,sans-serif;color:#575e75;font-size:13px}
.bai-phys-pop *{box-sizing:border-box}
.bai-phys-head{display:flex;align-items:center;gap:.5rem;padding:12px 14px 6px;position:sticky;top:0;background:#fff;z-index:1}
.bai-phys-head b{font-size:15px;color:#3d4152}
.bai-phys-head .bai-name{color:#4c97ff;font-weight:bold;font-size:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:150px}
.bai-phys-x{margin-left:auto;border:0;background:#f0f2f6;width:28px;height:28px;border-radius:50%;font-size:16px;cursor:pointer;color:#575e75}
.bai-phys-sec{padding:9px 14px;border-top:1px solid #eef0f4}
.bai-phys-line{display:flex;align-items:center;gap:8px}
.bai-size{margin-top:6px}.bai-size .bai-phys-num{margin-left:0;width:58px}.bai-size span{font-size:12px}
.bai-phys-line .bai-lab{font-weight:bold;color:#3d4152}
.bai-phys-num{margin-left:auto;width:64px;border:1px solid #d9dde6;border-radius:8px;padding:3px 6px;text-align:right;font-weight:bold;font-size:13px;color:#3d4152}
.bai-phys-range{-webkit-appearance:none;appearance:none;width:100%;height:6px;border-radius:3px;margin:12px 0 6px;background:linear-gradient(to right,#4c97ff var(--p,50%),#dfe3ea var(--p,50%));outline:none;cursor:pointer}
.bai-phys-range::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:18px;height:18px;border-radius:50%;background:#fff;border:2px solid #4c97ff;box-shadow:0 1px 3px rgba(0,0,0,.25)}
.bai-phys-range::-moz-range-thumb{width:16px;height:16px;border-radius:50%;background:#fff;border:2px solid #4c97ff}
.bai-phys-range:disabled,.bai-phys-num:disabled{opacity:.4;cursor:default}
.bai-phys-ends{display:flex;justify-content:space-between;font-size:11px;opacity:.75}
.bai-phys-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}
.bai-phys-chip{border:1px solid #d9dde6;background:#fff;border-radius:14px;padding:3px 9px;font-size:12px;cursor:pointer;color:#575e75}
.bai-phys-chip.on{border-color:#4c97ff;background:#e9f1fc;color:#2a5db0;font-weight:bold}
.bai-phys-seg{display:flex;margin-top:6px;border:1px solid #d9dde6;border-radius:8px;overflow:hidden}
.bai-phys-seg button{flex:1;border:0;background:#fff;padding:6px;font-size:13px;cursor:pointer;color:#575e75}
.bai-phys-seg button.on{background:#4c97ff;color:#fff;font-weight:bold}
.bai-phys-note{font-size:11px;opacity:.8;margin-top:5px;line-height:1.45}
.bai-phys-tg{display:inline-flex;align-items:center;gap:4px;border:1px solid #d9dde6;border-radius:8px;padding:3px 8px;font-size:12px;cursor:pointer;user-select:none;background:#fff}
.bai-phys-tg.on{border-color:#59c059;background:#eefaee;color:#2f7a2f;font-weight:bold}
.bai-phys-tg input{margin:0;accent-color:#59c059}
.bai-phys-tg small{font-size:9px;background:#4c97ff;color:#fff;border-radius:5px;padding:1px 3px;font-weight:bold}
.bai-phys-pop details summary{cursor:pointer;font-weight:bold;color:#3d4152;list-style-position:inside}
.bai-phys-foot{display:flex;gap:10px;align-items:center;padding:10px 14px 14px;border-top:1px solid #eef0f4}
.bai-phys-btn{border:1px solid #d9dde6;background:#f5f7fa;border-radius:10px;padding:7px 12px;font-weight:bold;font-size:13px;cursor:pointer;color:#3d4152;white-space:nowrap}
.bai-phys-btn.blue{background:#4c97ff;border-color:#4c97ff;color:#fff}
.bai-phys-mask{position:fixed;inset:0;background:rgba(0,0,0,.25);z-index:650;display:flex;align-items:center;justify-content:center}
.bai-phys-dlg{background:#fff;border-radius:12px;padding:18px 18px 14px;width:360px;max-width:92vw;font-family:"Helvetica Neue",Helvetica,Arial,sans-serif;color:#575e75;box-shadow:0 8px 28px rgba(0,0,0,.25)}
.bai-phys-dlg h3{margin:0 0 8px;font-size:15px;color:#3d4152}
.bai-phys-dlg p{margin:0 0 14px;font-size:13px;line-height:1.55}
.bai-phys-dlg .bai-btns{display:flex;justify-content:flex-end;gap:8px}
.bai-phys-toast{position:fixed;z-index:640;background:#3d4152;color:#fff;font:bold 13px/1.4 "Helvetica Neue",Helvetica,Arial,sans-serif;padding:8px 12px;border-radius:10px;box-shadow:0 4px 14px rgba(0,0,0,.25);pointer-events:none}
`;

  function el(tag, attrs, kids) {
    const e = document.createElement(tag);
    Object.keys(attrs || {}).forEach((k) => {
      if (k === 'class') e.className = attrs[k];
      else if (k === 'text') e.textContent = attrs[k];
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), attrs[k]);
      else e.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach((c) => { if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }

  const fmt = (v) => {
    const n = Number(v);
    if (!isFinite(n)) return String(v);
    return String(Math.round(n * 1000) / 1000);
  };

  function summary(info) {
    const s = info.settings;
    const g = PRESETS.gravity.find((p) => Math.abs(p[1] - s.gravity) < 1e-6);
    const n = (info.targets || []).length;
    return (g ? g[0] : '重力 ' + fmt(s.gravity)) + '・' + (s.rotate ? '回転する' : '回転しない') + '・当たる相手 ' + n;
  }

  let VM = null;
  let pop = null;
  let popTarget = null;
  let dragging = false;

  function editing() {
    const t = VM && VM.editingTarget;
    return t && !t.isStage ? t : null;
  }
  const learnMode = () => /blockai=learn/.test(location.hash);

  function rowFor(info) {
    const box = document.querySelector('[class*="sprite-info_sprite-info_"]');
    if (!box) return null;
    let row = box.querySelector(':scope > .bai-phys-row');
    // ステージを小さくしているときは、表示・大きさ・向きの欄がない
    const small = !box.querySelector('[class*="toggle-buttons"]');
    if (!row) {
      const cb = el('input', { type: 'checkbox', 'aria-label': '物理（重力）' });
      cb.addEventListener('change', () => onToggle(cb));
      row = el('div', { class: 'bai-phys-row' }, [
        el('label', { class: 'bai-phys-check', title: 'チェックすると、このスプライトに重力が働きます' }, [cb, el('span', { class: 'bai-phys-label', text: '物理（重力）' })]),
        el('button', { class: 'bai-phys-gear', type: 'button', text: '⚙ 設定', onclick: () => { const t = editing(); if (t) openPop(t); } }),
        el('span', { class: 'bai-phys-sum' })
      ]);
      box.appendChild(row);
      fixScrollHeight(box);
    }
    row.classList.toggle('bai-small', small);
    row.querySelector('.bai-phys-label').textContent = small ? '物理' : '物理（重力）';
    return row;
  }

  // 行がふえた分、下のスプライトの一覧が見切れないように高さを合わせる
  function fixScrollHeight(box) {
    try {
      const sw = document.querySelector('[class*="sprite-selector_scroll-wrapper"]');
      if (sw && box) sw.style.height = 'calc(100% - ' + Math.ceil(box.getBoundingClientRect().height) + 'px)';
    } catch (e) { /* noop */ }
  }

  function updateRow() {
    if (!VM) return;
    const box = document.querySelector('[class*="sprite-info_sprite-info_"]');
    if (!box) return;
    const t = editing();
    if (!t || learnMode()) {
      const r = box.querySelector(':scope > .bai-phys-row');
      if (r) { r.style.display = 'none'; fixScrollHeight(box); }
      return;
    }
    const info = state().info.get(t.id) || readInfo(t);
    const row = rowFor(info);
    if (!row) return;
    row.style.display = '';
    const cb = row.querySelector('input');
    cb.checked = info.enabled;
    row.querySelector('.bai-phys-gear').disabled = !info.enabled;
    row.querySelector('.bai-phys-sum').textContent = info.enabled && !row.classList.contains('bai-small') ? summary(info) : '';
    fixScrollHeight(box);
  }

  function updateBadges() {
    if (!VM) return;
    let phys;
    try { phys = state().phys; } catch (e) { return; }
    document.querySelectorAll('[class*="sprite-selector-item_sprite-selector-item"]').forEach((item) => {
      const nameEl = item.querySelector('[class*="sprite-selector-item_sprite-name"]');
      const name = nameEl ? nameEl.textContent : '';
      let badge = item.querySelector('.bai-phys-badge');
      const on = phys.has(name);
      if (on && !badge) {
        badge = el('span', { class: 'bai-phys-badge', text: '物理' });
        if (getComputedStyle(item).position === 'static') item.style.position = 'relative';
        item.appendChild(badge);
      } else if (!on && badge) badge.remove();
    });
  }

  function toast(text, anchor) {
    const tEl = el('div', { class: 'bai-phys-toast', text });
    document.body.appendChild(tEl);
    const r = anchor ? anchor.getBoundingClientRect() : { left: 20, top: 80 };
    const w = tEl.getBoundingClientRect().width;
    tEl.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left)) + 'px';
    tEl.style.top = Math.max(8, r.top - 44) + 'px';
    setTimeout(() => tEl.remove(), 4200);
  }

  function confirmDialog(title, text, okText, onOk, onCancel) {
    const mask = el('div', { class: 'bai-phys-mask' });
    const close = () => mask.remove();
    mask.appendChild(el('div', { class: 'bai-phys-dlg', role: 'dialog' }, [
      el('h3', { text: title }),
      el('p', { text }),
      el('div', { class: 'bai-btns' }, [
        el('button', { class: 'bai-phys-btn', type: 'button', text: 'やめる', onclick: () => { close(); if (onCancel) onCancel(); } }),
        el('button', { class: 'bai-phys-btn blue', type: 'button', text: okText, onclick: () => { close(); onOk(); } })
      ])
    ]));
    document.body.appendChild(mask);
  }

  function onToggle(cb) {
    const t = editing();
    if (!t) { cb.checked = false; return; }
    if (cb.checked) {
      try {
        enable(VM, t);
        updateRow();
        updateBadges();
        openPop(t);
        toast('緑の旗をおすと、重力が働きます', cb);
      } catch (e) {
        cb.checked = false;
        toast('物理のブロックを入れられませんでした');
      }
      return;
    }
    const used = usedByKid(t);
    const title = used ? '物理を止めますか？' : '物理のブロックを消しますか？';
    const text = used
      ? '「物理でジャンプ」などを自分のスクリプトで使っているので、ブロックは消さずに、物理（重力）だけ止めます。'
      : 'このスプライトに入れた物理のブロック（定義ブロック）と、「物理_」の変数を消します。';
    confirmDialog(title, text, used ? '止める' : '消す', () => {
      try { disable(VM, t, used ? 'stop' : 'all'); } catch (e) { /* noop */ }
      closePop();
      refreshWs(VM, t);
      updateRow();
      updateBadges();
    }, () => { cb.checked = true; });
  }

  // ----- 設定のまど -----
  function closePop() {
    if (pop) pop.remove();
    pop = null;
    popTarget = null;
  }

  function placePop() {
    if (!pop) return;
    const box = document.querySelector('[class*="sprite-info_sprite-info_"]');
    const pr = pop.getBoundingClientRect();
    if (!box) { pop.style.right = '16px'; pop.style.top = '60px'; return; }
    const r = box.getBoundingClientRect();
    let left = r.left - pr.width - 12;
    if (left < 8) left = Math.max(8, r.left - pr.width / 2);
    let top = r.bottom - pr.height;
    top = Math.max(8, Math.min(window.innerHeight - pr.height - 8, top));
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
  }

  function slider(key, label, min, max, step, ends, note, log) {
    const num = el('input', { class: 'bai-phys-num', type: 'number', step: String(step), min: String(min), max: String(max) });
    // 重さは「ふつう1」が真ん中にくるように、目もりを対数にする
    const toPos = (v) => (log ? 100 * Math.log(Math.max(min, v) / min) / Math.log(max / min) : Number(v));
    const fromPos = (s) => (log ? Math.round(min * Math.pow(max / min, s / 100) * 10) / 10 : Number(s));
    const rng = el('input', { class: 'bai-phys-range', type: 'range', min: String(log ? 0 : min), max: String(log ? 100 : max), step: String(log ? 1 : step) });
    const paint = () => { const lo = Number(rng.min), hi = Number(rng.max); rng.style.setProperty('--p', ((Number(rng.value) - lo) / (hi - lo) * 100) + '%'); };
    const chips = el('div', { class: 'bai-phys-chips' });
    (PRESETS[key] || []).forEach((p) => {
      chips.appendChild(el('button', { class: 'bai-phys-chip', type: 'button', 'data-v': String(p[1]), text: p[0] + ' ' + p[1], onclick: () => commit(key, p[1]) }));
    });
    let timer = null;
    rng.addEventListener('input', () => {
      dragging = true;
      num.value = fmt(fromPos(rng.value));
      paint();
      clearTimeout(timer);
      timer = setTimeout(() => { commit(key, fromPos(rng.value)); dragging = false; }, 120);
    });
    rng.addEventListener('change', () => { clearTimeout(timer); commit(key, fromPos(rng.value)); dragging = false; });
    num.addEventListener('change', () => {
      let v = Number(num.value);
      if (!isFinite(v)) return;
      v = Math.max(min, Math.min(max, v));
      commit(key, v);
    });
    const sec = el('div', { class: 'bai-phys-sec', 'data-key': key }, [
      el('div', { class: 'bai-phys-line' }, [el('span', { class: 'bai-lab', text: label }), num]),
      rng,
      ends ? el('div', { class: 'bai-phys-ends' }, [el('span', { text: ends[0] }), el('span', { text: ends[1] })]) : null,
      chips,
      note ? el('div', { class: 'bai-phys-note', text: note }) : null
    ]);
    sec.__set = (v, literal) => {
      num.value = fmt(v);
      rng.value = String(toPos(v));
      paint();
      num.disabled = rng.disabled = literal === false;
      chips.querySelectorAll('.bai-phys-chip').forEach((c) => c.classList.toggle('on', Math.abs(Number(c.getAttribute('data-v')) - Number(v)) < 1e-6));
    };
    return sec;
  }

  function commit(key, v) {
    const t = popTarget;
    if (!t || !VM) return;
    try { applySetting(VM, t, key, v); } catch (e) { /* noop */ }
    fillPop();
    updateRow();
  }

  function openPop(t) {
    closePop();
    popTarget = t;
    pop = el('div', { class: 'bai-phys-pop', role: 'dialog', 'aria-label': '物理の設定' });
    pop.appendChild(el('div', { class: 'bai-phys-head' }, [
      el('b', { text: '物理の設定' }), el('span', { class: 'bai-name' }),
      el('button', { class: 'bai-phys-x', type: 'button', text: '×', title: 'とじる', onclick: closePop })
    ]));
    pop.appendChild(slider('gravity', '重力の強さ', 0, 3, 0.01, null, null));
    pop.appendChild(slider('slip', 'すべりやすさ', 0, 1, 0.01, ['すべりにくい', 'すべりやすい'], null));
    pop.appendChild(slider('bounce', 'はねかえり', 0, 1, 0.01, null, null));
    pop.appendChild(slider('mass', '重さ', 0.1, 10, 0.1, ['かるい', 'おもい'], 'ほかの物理スプライトと押し合うときに使います（落ちる速さは変わりません）。', true));
    const seg = el('div', { class: 'bai-phys-seg' }, [
      el('button', { type: 'button', 'data-v': '0', text: 'しない', onclick: () => commit('rotate', false) }),
      el('button', { type: 'button', 'data-v': '1', text: 'する', onclick: () => commit('rotate', true) })
    ]);
    pop.appendChild(el('div', { class: 'bai-phys-sec', 'data-key': 'rotate' }, [
      el('div', { class: 'bai-phys-line' }, [el('span', { class: 'bai-lab', text: '回転' })]), seg,
      el('div', { class: 'bai-phys-note', text: '「する」にすると、ボールはころがり、箱は角からたおれます。キャラクターは「しない」がおすすめ。' })
    ]));
    const shapeSeg = el('div', { class: 'bai-phys-seg' }, [
      el('button', { type: 'button', 'data-v': 'circle', text: 'まる', onclick: () => commit('shape', 'circle') }),
      el('button', { type: 'button', 'data-v': 'box', text: 'しかく', onclick: () => commit('shape', 'box') })
    ]);
    pop.appendChild(el('div', { class: 'bai-phys-sec', 'data-key': 'shape' }, [
      el('div', { class: 'bai-phys-line' }, [el('span', { class: 'bai-lab', text: '形' })]), shapeSeg,
      el('div', { class: 'bai-phys-note', text: 'ほかの物理スプライトとぶつかるときの形です。まるは、回転「する」のときころがります。' })
    ]));
    pop.appendChild(el('div', { class: 'bai-phys-sec', 'data-key': 'targets' }, [
      el('div', { class: 'bai-phys-line' }, [el('span', { class: 'bai-lab', text: '当たる相手' }), el('span', { class: 'bai-phys-note', style: 'margin:0 0 0 auto', text: 'えらばなかった相手はすりぬける' })]),
      el('div', { class: 'bai-phys-chips bai-tgs' }),
      el('div', { class: 'bai-phys-note bai-tg-note' })
    ]));
    const det = el('details', { class: 'bai-phys-sec' }, [el('summary', { text: 'くわしい設定' })]);
    det.appendChild(slider('air', '空気のていこう', 0, 0.2, 0.005, null, '大きくすると、ゆっくり落ちて、ゆっくり止まります。'));
    const sizeNum = (key) => {
      const n = el('input', { class: 'bai-phys-num', type: 'number', step: '1', min: '2', max: '480', 'data-size': key });
      n.addEventListener('change', () => { const v = Number(n.value); if (isFinite(v) && v > 0) commit(key, Math.max(2, Math.min(480, v))); });
      return n;
    };
    det.appendChild(el('div', { class: 'bai-phys-sec', 'data-key': 'size' }, [
      el('div', { class: 'bai-phys-line' }, [el('span', { class: 'bai-lab', text: '大きさ（はば・たかさ）' })]),
      el('div', { class: 'bai-phys-line bai-size' }, [el('span', { text: 'はば' }), sizeNum('width'), el('span', { text: 'たかさ' }), sizeNum('height')]),
      el('div', { class: 'bai-phys-chips' }, [el('button', { class: 'bai-phys-chip', type: 'button', text: '絵の大きさと形に合わせる', onclick: () => { if (popTarget) { try { fitSize(VM, popTarget); } catch (e) { /* noop */ } fillPop(); updateRow(); } } })]),
      el('div', { class: 'bai-phys-note', text: '大きさ100%のときの大きさです。「大きさを〜%にする」で変えても、ついていきます。' })
    ]));
    pop.appendChild(det);
    pop.appendChild(el('div', { class: 'bai-phys-foot' }, [
      el('button', { class: 'bai-phys-btn', type: 'button', text: 'ブロックを見る', onclick: () => { if (popTarget) showBlocks(VM, popTarget); } }),
      el('div', { class: 'bai-phys-note', style: 'margin:0', text: 'ここで変えた数字は、ブロックの数字として作品に保存されます。拡張機能がなくても同じように動きます。' })
    ]));
    document.body.appendChild(pop);
    fillPop();
    placePop();
  }

  function fillPop() {
    if (!pop || !popTarget) return;
    const t = popTarget;
    if (!VM.runtime.getTargetById(t.id)) { closePop(); return; }
    const info = readInfo(t);
    if (!info.enabled) { closePop(); return; }
    pop.querySelector('.bai-name').textContent = t.getName();
    ['gravity', 'slip', 'bounce', 'mass', 'air'].forEach((k) => {
      const sec = pop.querySelector('[data-key="' + k + '"]');
      if (sec && sec.__set) sec.__set(info.settings[k], info.literal[k]);
    });
    pop.querySelectorAll('[data-key="rotate"] .bai-phys-seg button').forEach((b) => b.classList.toggle('on', (b.getAttribute('data-v') === '1') === !!info.settings.rotate));
    pop.querySelectorAll('[data-key="shape"] .bai-phys-seg button').forEach((b) => { b.classList.toggle('on', b.getAttribute('data-v') === info.settings.shape); b.disabled = info.literal.shape === false; });
    ['width', 'height'].forEach((k) => {
      const n = pop.querySelector('[data-size="' + k + '"]');
      if (n && document.activeElement !== n) { n.value = fmt(info.settings[k]); n.disabled = info.literal[k] === false; }
    });
    // 当たる相手
    const box = pop.querySelector('.bai-tgs');
    box.textContent = '';
    const cur = info.targets || [];
    const has = (tg) => cur.some((x) => x.type === tg.type && (x.name || '') === (tg.name || ''));
    const phys = new Set(physicsSprites(VM).map((x) => x.getName()));
    const opts = sprites(VM).filter((x) => x !== t).map((x) => ({ type: 'sprite', name: x.getName() }));
    opts.push({ type: 'edge' }, { type: 'self' });
    opts.forEach((tg) => {
      const on = has(tg);
      const cb = el('input', { type: 'checkbox' });
      cb.checked = on;
      const label = tg.type === 'edge' ? 'ステージのはし' : tg.type === 'self' ? '自分のクローン' : tg.name;
      const chip = el('label', { class: 'bai-phys-tg' + (on ? ' on' : '') }, [cb, el('span', { text: label }), tg.type === 'sprite' && phys.has(tg.name) ? el('small', { text: '物理' }) : null]);
      cb.addEventListener('change', () => {
        const next = cur.filter((x) => !(x.type === tg.type && (x.name || '') === (tg.name || '')));
        if (cb.checked) next.push(tg);
        try { applyTargets(VM, t, next); } catch (e) { /* noop */ }
        fillPop();
        updateRow();
        updateBadges();
      });
      box.appendChild(chip);
    });
    const note = pop.querySelector('.bai-tg-note');
    const physOn = cur.filter((x) => (x.type === 'sprite' && phys.has(x.name)) || x.type === 'self').length;
    note.textContent = (physOn ? '「物理」のしるしがある相手とは、重さで押し合います。' : '') + (cur.length > 8 ? '当たる相手が多いと、動きがおそくなることがあります。' : '');
  }

  // ---------------------------------------------------------------
  // はじめる
  // ---------------------------------------------------------------
  function init(vm) {
    if (VM) return;
    VM = vm;
    if (!document.getElementById('bai-phys-css')) {
      const st = el('style', { id: 'bai-phys-css' });
      st.textContent = CSS;
      (document.head || document.documentElement).appendChild(st);
    }
    let queued = false;
    const tick = () => {
      if (queued) return;
      queued = true;
      (window.requestAnimationFrame || setTimeout)(() => {
        queued = false;
        try { updateRow(); } catch (e) { /* noop */ }
        try { updateBadges(); } catch (e) { /* noop */ }
      });
    };
    new MutationObserver((muts) => {
      // 自分で足したもの（行・しるし・まど）だけの変化は見ない
      if (muts.every((m) => m.target && m.target.closest && m.target.closest('.bai-phys-row,.bai-phys-pop,.bai-phys-badge'))) return;
      tick();
    }).observe(document.body, { childList: true, subtree: true });
    // targetsUpdate は、スプライトが動くたびに（毎コマ）来るので、ここでは軽いことだけをする
    let lastEditing = null;
    let lastSig = '';
    let lastNames = new Map();
    vm.on('targetsUpdate', () => {
      const t = editing();
      if (t !== lastEditing) {
        lastEditing = t;
        if (t && needsLayout.has(t.id)) setTimeout(() => layout(vm, t), 120);
        if (pop && popTarget !== t) { if (t && readInfo(t).enabled) openPop(t); else closePop(); }
        tick();
      }
      // スプライトがふえた・へった・名前が変わった
      const list = sprites(vm);
      const sig = list.map((x) => x.id + ':' + x.getName()).join('|');
      if (sig !== lastSig) {
        // 名前が変わったスプライト（同じスプライトで名前だけちがう）。id には「|」や「:」が入ることがあるので、文字にせずに覚えておく
        const renames = {};
        list.forEach((x) => { const old = lastNames.get(x.id); if (old !== undefined && old !== x.getName()) renames[old] = x.getName(); });
        lastNames = new Map(list.map((x) => [x.id, x.getName()]));
        lastSig = sig;
        invalidate();
        tick();
        // 物理スプライトの名前が変わった・コピーした・消したとき、前の版の物理ブロックがある作品を開いたときは、
        //  ブロックの中の名前や押し合いを直す（直すところがなければ何もしない）
        try {
          touched.clear();
          syncAll(vm, renames);
          const t2 = editing();
          if (t2 && touched.has(t2.id)) refreshWs(vm, t2);
        } catch (e) { /* noop */ }
      }
    });
    // ブロックが変わったら（数字を直接変えたときなど）、表示を作り直す
    let pend = null;
    vm.runtime.on('PROJECT_CHANGED', () => {
      invalidate();
      clearTimeout(pend);
      pend = setTimeout(() => {
        tick();
        try { if (pop && !dragging) fillPop(); } catch (e) { /* noop */ }
      }, 250);
    });
    window.addEventListener('resize', () => placePop());
    document.addEventListener('mousedown', (ev) => {
      if (!pop) return;
      if (pop.contains(ev.target) || (ev.target.closest && ev.target.closest('.bai-phys-row,.bai-phys-mask'))) return;
      // ステージやブロックの画面をさわっているあいだは、まどをひらいたままにする（動きを見ながら調整できるように）
      if (ev.target.closest && ev.target.closest('[class*="stage_stage"],[class*="stage-wrapper"],.blocklyWorkspace,.blocklySvg,[class*="sprite-info"]')) return;
      closePop();
    }, true);
    tick();
  }

  function boot() {
    const go = (Eng) => {
      if (!Eng) return;
      let tries = 0;
      const iv = setInterval(() => {
        const vm = api() && api().findVM();
        if (vm || ++tries > 240) {
          clearInterval(iv);
          if (vm) init(vm);
        }
      }, 500);
    };
    if (window.BaiPhysics) { go(window.BaiPhysics); return; }
    const s = document.createElement('script');
    s.src = BASE + 'physics-engine.js?h=' + Math.floor(Date.now() / 600000);
    s.onload = () => go(window.BaiPhysics || null);
    (document.head || document.documentElement).appendChild(s);
  }

  // テスト用に中身を見せる
  window.__baiPhysicsUIApi = { readInfo, install, enable, disable, applySetting, applyTargets, syncAll, migrate, usedByKid, stopRunners, autoSize, fitSize, summary, namesOk, DEFAULTS, init, openPop, fillPop, updateRow, closePop };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
