// 高速モード（コンパイル）のテスト：TurboWarp の実行テスト用の作品（test/fixtures/execute）を、
// 普通の scratch-vm で「いつもの動かし方」と「高速モード」の両方で動かして、結果が同じになるかをくらべる。
//  使い方：NODE_PATH=... node tests/turbo-fixture-test.js [ファイル名の一部]
//  作品のフォルダ：FIXTURES=（TurboWarp/scratch-vm の test/fixtures/execute）
const fs = require('fs');
const path = require('path');
const VM = require('scratch-vm');
const StorageMod = require('scratch-storage');
const Storage = StorageMod.ScratchStorage || StorageMod.default || StorageMod;
const Turbo = require('./turbo/turbo-node.js');

const DIR = process.env.FIXTURES || '/home/claude/tw/scratch-vm/test/fixtures/execute';
process.on('unhandledRejection', () => {});
process.on('uncaughtException', (e) => { if (!/Audio Context/.test(String(e && e.message))) console.error('uncaught', e); });
const only = process.argv[2] ? new RegExp(process.argv[2]) : null;
const files = fs.readdirSync(DIR).filter((f) => /\.sb[23]?$/i.test(f) && (!only || only.test(f))).sort();

const quiet = () => {
    const w = console.warn, e = console.error, l = console.log, i = console.info, d = console.debug;
    console.warn = console.error = console.log = console.info = console.debug = () => {};
    return () => { console.warn = w; console.error = e; console.log = l; console.info = i; console.debug = d; };
};

function runOne (file, compiled) {
    return new Promise((resolve) => {
        const restore = quiet();
        const vm = new VM();
        vm.attachStorage(new Storage());
        let api = null;
        if (compiled) api = Turbo.install(vm, {mode: process.env.MODE || 'all'});
        const res = {pass: 0, fails: [], plan: null, end: false, error: null};
        vm.runtime.on('SAY', (target, type, text) => {
            text = String(text);
            const cmd = text.split(/\s+/, 1)[0].toLowerCase();
            const rest = text.substring(cmd.length).trim();
            if (cmd === 'pass') res.pass++;
            else if (cmd === 'fail') res.fails.push(rest);
            else if (cmd === 'plan') res.plan = Number(rest);
            else if (cmd === 'end') { res.end = true; }
        });
        let done = false;
        const finish = () => {
            if (done) return;
            done = true;
            clearInterval(iv);
            clearTimeout(to);
            try { vm.quit(); } catch (e) { /* noop */ }
            if (api) res.stats = api.stats();
            restore();
            resolve(res);
        };
        let iv = null;
        const to = setTimeout(() => { res.error = res.error || 'timeout'; finish(); }, 8000);
        vm.start();
        vm.clear();
        vm.setCompatibilityMode(false);
        vm.setTurboMode(false);
        vm.loadProject(fs.readFileSync(path.join(DIR, file))).then(() => {
            vm.greenFlag();
            iv = setInterval(() => {
                const active = vm.runtime.threads.filter((t) => !t.updateMonitor).length;
                if (active === 0 || res.end) finish();
            }, 50);
        }).catch((e) => { res.error = 'load: ' + (e && e.message || e); finish(); });
    });
}

(async () => {
    let same = 0, diff = 0, bothBad = 0, compiledOk = 0;
    const diffs = [];
    let totalCompiled = 0, totalFailedCompile = 0, totalRuntimeErr = 0;
    for (const f of files) {
        const a = await runOne(f, false);
        const b = await runOne(f, true);
        const okA = !a.error && a.end && a.fails.length === 0;
        const okB = !b.error && b.end && b.fails.length === 0;
        if (b.stats) { totalCompiled += b.stats.compiled; totalFailedCompile += b.stats.failed; totalRuntimeErr += b.stats.runtimeErrors; }
        if (okB) compiledOk++;
        if (okA === okB && a.pass === b.pass) same++;
        else if (!okA && !okB) bothBad++;
        else { diff++; diffs.push({f, interp: {pass: a.pass, fails: a.fails.slice(0, 3), end: a.end, err: a.error}, compiled: {pass: b.pass, fails: b.fails.slice(0, 3), end: b.end, err: b.error, stats: b.stats}}); }
        if (process.env.VERBOSE) console.log((okA ? 'ok ' : 'NG ') + (okB ? 'ok ' : 'NG ') + f + ' ' + a.pass + '/' + b.pass + (b.stats ? ' c=' + b.stats.compiled + ' f=' + b.stats.failed + ' e=' + b.stats.runtimeErrors + ' calls=' + b.stats.calls : '') + (okA !== okB ? '  <-- ' + JSON.stringify({a: a.fails.slice(0, 2), ae: a.error, b: b.fails.slice(0, 2), be: b.error}) : ''));
    }
    console.log(`作品 ${files.length}：結果が同じ ${same}、ちがう ${diff}（どちらも合格しない ${bothBad}）。高速モードで合格 ${compiledOk}`);
    console.log(`コンパイルしたスクリプト ${totalCompiled}、コンパイルできなかった ${totalFailedCompile}、動かしている途中のエラー ${totalRuntimeErr}`);
    diffs.forEach((d) => console.log('DIFF ' + d.f + ' ' + JSON.stringify(d)));
    process.exit(diff ? 1 : 0);
})();
