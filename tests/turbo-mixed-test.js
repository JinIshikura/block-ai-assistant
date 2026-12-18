// 高速モード（'warp'：「画面を再描画せずに実行する」ブロック定義だけコンパイル）のテスト
//  いつもの Scratch（interp）と、'warp'、'all'（ぜんぶコンパイル）で、同じ作品を動かして結果をくらべる。
//  とくに：待つ・止める・メッセージを送って待つ・再帰・0.5秒をこえるループ・クローン・引数・動かしながらブロックを変える
//  使い方：NODE_PATH=/home/claude/testenv/node_modules node tests/turbo-mixed-test.js
const VM = require('scratch-vm');
const StorageMod = require('scratch-storage');
const Storage = StorageMod.ScratchStorage || StorageMod.default || StorageMod;
const Turbo = require('./turbo/turbo-node.js');

process.on('unhandledRejection', (e) => { console.error('unhandled', e && e.message); process.exit(2); });
const ASSET = 'cd21514d0531fdffb22204e0ec5ed84a';

// ---- 作品を組み立てる小さな道具 ----
function makeProject () {
    let n = 0;
    const uid = (p) => (p || 'b') + (++n);
    const targets = [];
    const stage = {isStage: true, name: 'Stage', variables: {}, lists: {}, broadcasts: {}, blocks: {}, comments: {}, currentCostume: 0,
        costumes: [{name: 'bg', assetId: 'cd21514d0531fdffb22204e0ec5ed84a', md5ext: 'cd21514d0531fdffb22204e0ec5ed84a.svg', dataFormat: 'svg', rotationCenterX: 240, rotationCenterY: 180}],
        sounds: [], volume: 100, layerOrder: 0, tempo: 60, videoTransparency: 50, videoState: 'on', textToSpeechLanguage: null};
    targets.push(stage);
    const P = {targets, stage};
    P.globalVar = (name, value) => { const id = uid('v'); stage.variables[id] = [name, value]; return {kind: 'var', id, name}; };
    P.globalList = (name) => { const id = uid('l'); stage.lists[id] = [name, []]; return {kind: 'list', id, name}; };
    P.broadcast = (name) => { const id = uid('m'); stage.broadcasts[id] = name; return {id, name}; };
    P.sprite = (name) => {
        const t = {isStage: false, name, variables: {}, lists: {}, broadcasts: {}, blocks: {}, comments: {}, currentCostume: 0,
            costumes: [{name: 'c', assetId: 'cd21514d0531fdffb22204e0ec5ed84a', md5ext: 'cd21514d0531fdffb22204e0ec5ed84a.svg', dataFormat: 'svg', rotationCenterX: 0, rotationCenterY: 0}],
            sounds: [], volume: 100, layerOrder: targets.length, visible: true, x: 0, y: 0, size: 100, direction: 90, draggable: false, rotationStyle: 'all around'};
        targets.push(t);
        const B = t.blocks;
        const S = {t};
        const procs = {};
        S.localVar = (vname, value) => { const id = uid('v'); t.variables[id] = [vname, value]; return {kind: 'var', id, name: vname}; };
        const add = (opcode, extra) => { const id = uid(); B[id] = Object.assign({opcode, next: null, parent: null, inputs: {}, fields: {}, shadow: false, topLevel: false}, extra || {}); return id; };
        // 入力（数・文字・ブロック・引数・変数）
        const input = (parent, v, kind) => {
            if (v && v.kind === 'var') return [3, [12, v.name, v.id], [10, '']];
            if (v && v.kind === 'block') { B[v.id].parent = parent; return v.bool ? [2, v.id] : [3, v.id, [10, '']]; }
            if (v && v.kind === 'arg') { const id = add(v.bool ? 'argument_reporter_boolean' : 'argument_reporter_string_number', {parent, fields: {VALUE: [v.name, null]}}); return v.bool ? [2, id] : [3, id, [10, '']]; }
            if (kind === 'bool') return null;
            return [1, [typeof v === 'number' ? 4 : 10, String(v)]];
        };
        // スタックをつなぐ
        const stack = (items, parent) => {
            let first = null; let prev = null;
            for (const it of items) {
                const id = it(parent);
                if (prev) { B[prev].next = id; B[id].parent = prev; } else { first = id; B[id].parent = parent || null; }
                prev = id;
            }
            return first;
        };
        S.stack = stack;
        S.B = B;
        // ブロック（それぞれ、parent を受けとって id を返す関数）
        S.op = (opcode, ins, fields) => {
            const id = add(opcode, {fields: fields || {}});
            for (const k of Object.keys(ins || {})) { const v = input(id, ins[k], ins[k] && ins[k].bool ? 'bool' : null); if (v) B[id].inputs[k] = v; }
            return {kind: 'block', id, bool: /^operator_(lt|gt|equals|and|or|not)$/.test(opcode)};
        };
        S.cmd = (opcode, ins, fields, subs) => (parent) => {
            const id = add(opcode, {fields: fields || {}});
            for (const k of Object.keys(ins || {})) { const v = input(id, ins[k]); if (v) B[id].inputs[k] = v; }
            for (const k of Object.keys(subs || {})) { const f = stack(subs[k], id); if (f) B[id].inputs[k] = [2, f]; }
            return id;
        };
        S.setVar = (v, val) => S.cmd('data_setvariableto', {VALUE: val}, {VARIABLE: [v.name, v.id]});
        S.changeVar = (v, val) => S.cmd('data_changevariableby', {VALUE: val}, {VARIABLE: [v.name, v.id]});
        S.addToList = (l, val) => S.cmd('data_addtolist', {ITEM: val}, {LIST: [l.name, l.id]});
        S.repeat = (times, body) => S.cmd('control_repeat', {TIMES: times}, {}, {SUBSTACK: body});
        S.forever = (body) => S.cmd('control_forever', {}, {}, {SUBSTACK: body});
        S.ifThen = (cond, body) => S.cmd('control_if', {CONDITION: cond}, {}, {SUBSTACK: body});
        S.wait = (secs) => S.cmd('control_wait', {DURATION: secs});
        S.stop = (what) => (parent) => { const id = add('control_stop', {fields: {STOP_OPTION: [what, null]}, mutation: {tagName: 'mutation', children: [], hasnext: what === 'other scripts in sprite' ? 'true' : 'false'}}); return id; };
        S.broadcastAndWait = (msg) => (parent) => { const id = add('event_broadcastandwait'); const m = add('event_broadcast_menu', {parent: id, shadow: true, fields: {BROADCAST_OPTION: [msg.name, msg.id]}}); B[id].inputs.BROADCAST_INPUT = [1, m]; return id; };
        S.createClone = () => (parent) => { const id = add('control_create_clone_of'); const m = add('control_create_clone_of_menu', {parent: id, shadow: true, fields: {CLONE_OPTION: ['_myself_', null]}}); B[id].inputs.CLONE_OPTION = [1, m]; return id; };
        S.deleteClone = () => S.cmd('control_delete_this_clone');
        S.say = (msg) => S.cmd('looks_say', {MESSAGE: msg});
        S.arg = (name, bool) => ({kind: 'arg', name, bool});
        // ブロック定義
        S.proc = (proccode, argNames, warp, body, boolArgs) => {
            const def = add('procedures_definition', {topLevel: true, x: 0, y: 0});
            const proto = add('procedures_prototype', {parent: def, shadow: true});
            const ids = argNames.map(() => uid('a'));
            argNames.forEach((an, i) => {
                const isB = boolArgs && boolArgs[i];
                const r = add(isB ? 'argument_reporter_boolean' : 'argument_reporter_string_number', {parent: proto, shadow: true, fields: {VALUE: [an, null]}});
                B[proto].inputs[ids[i]] = [1, r];
            });
            B[proto].mutation = {tagName: 'mutation', children: [], proccode, argumentids: JSON.stringify(ids), argumentnames: JSON.stringify(argNames), argumentdefaults: JSON.stringify(argNames.map((a, i) => (boolArgs && boolArgs[i] ? 'false' : ''))), warp: warp ? 'true' : 'false'};
            B[def].inputs.custom_block = [1, proto];
            procs[proccode] = {ids, warp, boolArgs};
            const first = stack(body, def);
            if (first) B[def].next = first;
            return def;
        };
        S.call = (proccode, args) => (parent) => {
            const p = procs[proccode];
            const id = add('procedures_call', {mutation: {tagName: 'mutation', children: [], proccode, argumentids: JSON.stringify(p.ids), warp: p.warp ? 'true' : 'false'}});
            (args || []).forEach((a, i) => { if (a === undefined) return; const v = input(id, a, p.boolArgs && p.boolArgs[i] ? 'bool' : null); if (v) B[id].inputs[p.ids[i]] = v; });
            return id;
        };
        S.script = (hat, body, hatFields) => {
            const h = add(hat, {topLevel: true, x: 0, y: 0, fields: hatFields || {}});
            const first = stack(body, h);
            if (first) B[h].next = first;
            return h;
        };
        S.whenFlag = (body) => S.script('event_whenflagclicked', body);
        S.whenReceive = (msg, body) => S.script('event_whenbroadcastreceived', body, {BROADCAST_OPTION: [msg.name, msg.id]});
        S.whenClone = (body) => S.script('control_start_as_clone', body);
        return S;
    };
    P.json = () => JSON.stringify({targets, monitors: [], extensions: [], meta: {semver: '3.0.0', vm: '0.2.0', agent: ''}});
    return P;
}

// ---- 動かす ----
async function run (projectJson, mode, opts) {
    const o = opts || {};
    const vm = new VM();
    const storage = new Storage();
    // 絵（なにもない SVG）をあらかじめ入れておく（ネットにはつながないので）
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"></svg>');
    if (typeof storage.cache === 'function') storage.cache(storage.AssetType.ImageVector, storage.DataFormat.SVG, svg, ASSET);
    else storage.builtinHelper._store(storage.AssetType.ImageVector, storage.DataFormat.SVG, svg, ASSET);
    vm.attachStorage(storage);
    let api = null;
    if (mode !== 'interp') api = Turbo.install(vm, {mode});
    const says = [];
    vm.runtime.on('SAY', (target, type, text) => says.push(target.getName() + ':' + text));
    vm.start();
    vm.setCompatibilityMode(true);
    const w = console.warn, l = console.log; console.warn = () => {}; console.log = () => {};
    try { await vm.loadProject(projectJson); } finally { console.warn = w; console.log = l; }
    vm.greenFlag();
    const t0 = Date.now();
    let frames = 0;
    await new Promise((resolve) => {
        const iv = setInterval(() => {
            frames++;
            if (o.onFrame) o.onFrame(vm, frames);
            const active = vm.runtime.threads.length;
            if ((!o.frames && active === 0) || (o.frames && frames >= o.frames) || Date.now() - t0 > (o.timeout || 6000)) { clearInterval(iv); resolve(); }
        }, 33);
    });
    const vars = {};
    for (const t of vm.runtime.targets) {
        for (const v of Object.values(t.variables)) {
            const key = (t.isStage ? '' : (t.isOriginal ? t.getName() : t.getName() + '#clone')) + '.' + v.name;
            if (v.type === 'list') vars[key] = v.value.map(String).join(',');
            else if (t.isOriginal || t.isStage) vars[key] = String(v.value);
            else (vars[key] = vars[key] || []).push(String(v.value));
        }
    }
    for (const k of Object.keys(vars)) if (Array.isArray(vars[k])) vars[k] = vars[k].sort().join('|');
    const r = {vars, says, ms: Date.now() - t0, stats: api ? api.stats() : null, threads: vm.runtime.threads.length};
    vm.quit();
    return r;
}

let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'OK  ' : 'NG  ') + msg); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function compare (name, build, opts, check) {
    const json = build();
    const a = await run(json, 'interp', opts);
    const b = await run(json, 'warp', opts);
    const c = await run(json, 'all', opts);
    const strip = (v) => { const o = Object.assign({}, v); ((opts && opts.ignore) || []).forEach((k) => delete o[k]); return o; };
    const okB = same(strip(a.vars), strip(b.vars)) && same(a.says, b.says);
    ok(okB, name + '：いつもの Scratch と warp で結果が同じ' + (okB ? '' : '\n      interp ' + JSON.stringify(a.vars) + ' ' + JSON.stringify(a.says) + '\n      warp   ' + JSON.stringify(b.vars) + ' ' + JSON.stringify(b.says)) + '（コンパイル ' + b.stats.compiled + '、呼び出し ' + b.stats.calls + '、エラー ' + b.stats.runtimeErrors + '）');
    if (b.stats.runtimeErrors || b.stats.failed) ok(false, name + '：warp でエラー ' + b.stats.lastError);
    if (check) check(a, b, c);
    return {a, b, c};
}

(async () => {
    // 1. 引数（数・文字・真偽・ないとき）と、ブロック定義からブロック定義を呼ぶ（警告なしの定義も、画面を再描画せずに動く）
    await compare('引数とネスト', () => {
        const P = makeProject();
        const log = P.globalList('log');
        const S = P.sprite('A');
        S.proc('inner %s', ['x'], false, [S.addToList(log, S.op('operator_join', {STRING1: 'i', STRING2: S.arg('x')}))]);
        S.proc('f %s %s %b', ['n', 's', 'b'], true, [
            S.addToList(log, S.op('operator_add', {NUM1: S.arg('n'), NUM2: 1})),
            S.addToList(log, S.op('operator_join', {STRING1: S.arg('s'), STRING2: '!'})),
            S.addToList(log, S.arg('b', true)),
            S.call('inner %s', [S.arg('n')])
        ], [false, false, true]);
        S.whenFlag([S.call('f %s %s %b', [41, 'hi', S.op('operator_lt', {OPERAND1: 1, OPERAND2: 2})]), S.call('f %s %s %b', [])]);
        return P.json();
    });

    // 2. 再帰（フィボナッチ）とループ
    await compare('再帰', () => {
        const P = makeProject();
        const r = P.globalVar('r', 0);
        const S = P.sprite('A');
        const fibBody = [
            S.ifThen(S.op('operator_lt', {OPERAND1: S.arg('n'), OPERAND2: 2}), [S.changeVar(r, S.arg('n')), S.stop('this script')]),
            S.call('fib %s', [S.op('operator_subtract', {NUM1: S.arg('n'), NUM2: 1})]),
            S.call('fib %s', [S.op('operator_subtract', {NUM1: S.arg('n'), NUM2: 2})])
        ];
        S.proc('fib %s', ['n'], true, fibBody);
        S.whenFlag([S.setVar(r, 0), S.call('fib %s', [15]), S.say(r)]);
        return P.json();
    });

    // 3. 「このスクリプトを止める」はブロック定義だけ、「すべてを止める」は全部止まる
    await compare('止める', () => {
        const P = makeProject();
        const log = P.globalList('log');
        const S = P.sprite('A');
        S.proc('stopper', [], true, [S.addToList(log, 'a'), S.stop('this script'), S.addToList(log, 'never')]);
        S.proc('stopall', [], true, [S.addToList(log, 'x'), S.stop('all'), S.addToList(log, 'never2')]);
        S.whenFlag([S.call('stopper'), S.addToList(log, 'after-stopper'), S.wait(0.1), S.call('stopall'), S.addToList(log, 'never3')]);
        S.whenFlag([S.wait(0.3), S.addToList(log, 'never4')]);
        return P.json();
    });

    // 4. 待つブロック（ブロック定義の中の「〜秒待つ」）：時間がたってから続きが動く
    await compare('待つ', () => {
        const P = makeProject();
        const log = P.globalList('log');
        const S = P.sprite('A');
        S.proc('slow', [], true, [S.addToList(log, 'start'), S.wait(0.2), S.addToList(log, 'end')]);
        S.whenFlag([S.call('slow'), S.addToList(log, 'after')]);
        S.whenFlag([S.wait(0.1), S.addToList(log, 'middle')]);
        return P.json();
    });

    // 5. メッセージを送って待つ（ブロック定義の中から）
    await compare('送って待つ', () => {
        const P = makeProject();
        const log = P.globalList('log');
        const msg = P.broadcast('go');
        const S = P.sprite('A');
        S.proc('ask', [], true, [S.addToList(log, 'send'), S.broadcastAndWait(msg), S.addToList(log, 'back')]);
        S.whenFlag([S.call('ask'), S.addToList(log, 'done')]);
        S.whenReceive(msg, [S.addToList(log, 'got'), S.wait(0.1), S.addToList(log, 'got2')]);
        return P.json();
    });

    // 6. 0.5秒をこえるループ：とちゅうで次のコマに回して、ちゃんと終わる
    await compare('長いループ', () => {
        const P = makeProject();
        const c = P.globalVar('c', 0);
        const log = P.globalList('log');
        const S = P.sprite('A');
        S.proc('busy', [], true, [S.cmd('control_repeat_until', {CONDITION: S.op('operator_gt', {OPERAND1: S.op('sensing_timer'), OPERAND2: 0.8})}, {}, {SUBSTACK: [S.changeVar(c, 1)]}), S.addToList(log, 'busy-done')]);
        S.whenFlag([S.cmd('sensing_resettimer'), S.call('busy'), S.addToList(log, 'after')]);
        S.whenFlag([S.wait(0.2), S.addToList(log, 'other-ran')]);
        return P.json();
    }, {timeout: 5000, ignore: ['.c']}, (a, b) => {
        // 回数（c）は速さでちがうので、くらべない。順番がいっしょならOK
        ok(a.vars['.log'] === b.vars['.log'], '長いループ：とちゅうでほかのスクリプトも動く（' + b.vars['.log'] + '）');
        console.log('    0.8秒のあいだに回った回数：いつもの Scratch ' + a.vars['.c'] + ' → warp ' + b.vars['.c']);
    });

    // 7. クローン（クローンごとの変数・クローンを消す）
    await compare('クローン', () => {
        const P = makeProject();
        const total = P.globalVar('total', 0);
        const S = P.sprite('A');
        const mine = S.localVar('mine', 0);
        S.proc('grow %s', ['k'], true, [S.repeat(S.arg('k'), [S.changeVar(mine, 1), S.changeVar(total, 1)])]);
        S.proc('bye', [], true, [S.ifThen(S.op('operator_gt', {OPERAND1: mine, OPERAND2: 4}), [S.deleteClone()]), S.changeVar(total, 100)]);
        S.whenFlag([S.setVar(total, 0), S.setVar(mine, 0), S.createClone(), S.createClone(), S.createClone()]);
        S.whenClone([S.call('grow %s', [S.op('operator_add', {NUM1: S.op('control_get_counter'), NUM2: 3})]), S.cmd('control_incr_counter'), S.call('bye')]);
        return P.json();
    });

    // 8. 動かしながらブロックを変える：'warp' はすぐに反映（いつもの Scratch と同じ）、'all' は前のまま
    const editTest = () => {
        const P = makeProject();
        const c = P.globalVar('c', 0);
        const S = P.sprite('A');
        S.proc('step', [], true, [S.changeVar(c, 1)]);
        S.whenFlag([S.setVar(c, 0), S.forever([S.call('step')])]);
        S.whenFlag([S.forever([S.changeVar(c, 0)])]);
        return P.json();
    };
    {
        const json = editTest();
        const edit = (vm, f) => {
            if (f !== 10) return;
            const t = vm.runtime.targets.find((x) => x.getName() === 'A');
            // ブロック定義の中の「c を 1 ずつ変える」の 1 を 1000 にする
            const b = Object.values(t.blocks._blocks).find((x) => x.opcode === 'data_changevariableby' && t.blocks.getTopLevelScript(x.id) && t.blocks.getBlock(t.blocks.getTopLevelScript(x.id)).opcode === 'procedures_definition');
            const shadowId = b.inputs.VALUE.shadow;
            t.blocks.changeBlock({id: shadowId, element: 'field', name: 'NUM', value: '1000'});
        };
        const a = await run(json, 'interp', {frames: 20, onFrame: edit});
        const b = await run(json, 'warp', {frames: 20, onFrame: edit});
        const c = await run(json, 'all', {frames: 20, onFrame: edit});
        const ca = +a.vars['.c'], cb = +b.vars['.c'], cc = +c.vars['.c'];
        ok(ca > 1000, '動かしながら変える：いつもの Scratch はすぐ反映（c=' + ca + '）');
        ok(cb > 1000, '動かしながら変える：warp もすぐ反映（c=' + cb + '、コンパイル ' + b.stats.compiled + ' 回）');
        console.log('    参考：all（ぜんぶコンパイル）は c=' + cc + (cc < 1000 ? '（もう一度スタートするまで前のまま）' : ''));
    }

    // 9. ふつうのブロック定義（画面を再描画する）はコンパイルしない
    await compare('ふつうの定義', () => {
        const P = makeProject();
        const log = P.globalList('log');
        const S = P.sprite('A');
        S.proc('normal', [], false, [S.addToList(log, 'n1'), S.repeat(3, [S.addToList(log, 'loop')])]);
        S.whenFlag([S.call('normal'), S.addToList(log, 'end')]);
        S.whenFlag([S.addToList(log, 'other'), S.addToList(log, 'other2')]);
        return P.json();
    }, null, (a, b) => ok(b.stats.calls === 0, 'ふつうのブロック定義は、いつもの Scratch で動く（呼び出し ' + b.stats.calls + '）'));

    // 10. 速さ：重い計算（画面を再描画せずに、10万回）
    {
        const P = makeProject();
        const s = P.globalVar('s', 0);
        const S = P.sprite('A');
        S.proc('heavy', [], true, [S.setVar(s, 0), S.repeat(100000, [S.setVar(s, S.op('operator_mod', {NUM1: S.op('operator_add', {NUM1: S.op('operator_multiply', {NUM1: s, NUM2: 7}), NUM2: 3}), NUM2: 1013}))])]);
        S.whenFlag([S.call('heavy'), S.call('heavy'), S.call('heavy')]);
        const json = P.json();
        const a = await run(json, 'interp');
        const b = await run(json, 'warp');
        ok(a.vars['.s'] === b.vars['.s'], '重い計算：結果が同じ（' + a.vars['.s'] + '）');
        console.log('    重い計算（10万回×3）：いつもの Scratch ' + a.ms + 'ms → warp ' + b.ms + 'ms');
    }

    console.log(fails ? '失敗 ' + fails : 'ぜんぶOK');
    process.exit(fails ? 1 : 0);
})();
