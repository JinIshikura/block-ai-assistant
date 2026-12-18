// ブロックAIアシスタント：高速モード（スクリプトを JavaScript にコンパイルして動かす）
//
// TurboWarp のコンパイラー（vendor/turbowarp-compiler、Mozilla Public License 2.0）を、
// scratch.mit.edu の普通の scratch-vm（作品を動かすしくみ）にあとからつないで使う。
//  ・作品のデータ（ブロック）は何も変えない。保存される作品は普通の Scratch と同じ。
//  ・コンパイルできないスクリプトや、動かしている途中でエラーになったスクリプトは、いつもの Scratch のしくみで動かす。
//  ・ハットブロック（旗が押されたとき など）は、いつもの Scratch がしらべてから、続きをコンパイルしたもので動かす。
//
// 動かし方（mode）
//  'warp'：「画面を再描画せずに実行する」ブロック定義だけをコンパイルする（おすすめ）。
//          ほかのスクリプトはいつもの Scratch で動くので、動かしながらブロックを変えても、すぐに反映される。
//          ブロック定義は1コマのうちに終わるので、次に呼ばれたときには新しいブロックで動く。
//  'all' ：TurboWarp と同じく、スクリプトをぜんぶコンパイルする（いちばん速い）。
//          ただし、動いているスクリプトを変えたときは、もう一度スタートするまで前のまま動く。
//  'off' ：使わない。

const compile = require('../../vendor/turbowarp-compiler/src/compiler/compile');
const compilerExecute = require('../../vendor/turbowarp-compiler/src/compiler/jsexecute');
const {IRGenerator, ScriptTreeGenerator} = require('../../vendor/turbowarp-compiler/src/compiler/irgen');
const {IROptimizer} = require('../../vendor/turbowarp-compiler/src/compiler/iroptimizer');
const {IntermediateRepresentation} = require('../../vendor/turbowarp-compiler/src/compiler/intermediate');
const JSGenerator = require('../../vendor/turbowarp-compiler/src/compiler/jsgen');

const STATUS_RUNNING = 0;
const STATUS_PROMISE_WAIT = 1;
const STATUS_YIELD = 2;
const STATUS_YIELD_TICK = 3;
const STATUS_DONE = 4;
const WARP_TIME = 500;
const VERSION = '1.1.0';
const MODES = {off: 1, warp: 1, all: 1};

function ensureCaches (blocks) {
    const c = blocks._cache;
    if (!c.compiledScripts) c.compiledScripts = {};
    if (!c.compiledProcedures) c.compiledProcedures = {};
    if (typeof c.proceduresPopulated === 'undefined') c.proceduresPopulated = false;
}

// ---- Blocks（ブロックの入れもの）：コンパイルした結果を覚えておく ----
function patchBlocks (runtime) {
    const BP = Object.getPrototypeOf(runtime.flyoutBlocks);
    if (BP.__baiTurbo) return;
    BP.__baiTurbo = true;
    const origReset = BP.resetCache;
    BP.resetCache = function () {
        origReset.call(this);
        this._cache.compiledScripts = {};
        this._cache.compiledProcedures = {};
        this._cache.proceduresPopulated = false;
        this._cache.baiWarp = {};
    };
    BP.getCachedCompileResult = function (blockId) {
        ensureCaches(this);
        if (Object.prototype.hasOwnProperty.call(this._cache.compiledScripts, blockId)) {
            return this._cache.compiledScripts[blockId];
        }
        return null;
    };
    BP.cacheCompileResult = function (blockId, value) {
        ensureCaches(this);
        this._cache.compiledScripts[blockId] = {success: true, value};
    };
    BP.cacheCompileError = function (blockId, error) {
        ensureCaches(this);
        this._cache.compiledScripts[blockId] = {success: false, value: error};
    };
    if (typeof BP.populateProcedureCache !== 'function') {
        // TurboWarp の Blocks.populateProcedureCache と同じ（定義ブロックを一度にさがしておく）
        BP.populateProcedureCache = function () {
            ensureCaches(this);
            if (this._cache.proceduresPopulated) return;
            for (const id in this._blocks) {
                if (!Object.prototype.hasOwnProperty.call(this._blocks, id)) continue;
                const block = this._blocks[id];
                if (block.opcode === 'procedures_prototype') {
                    const name = block.mutation.proccode;
                    if (!this._cache.procedureParamNames[name]) {
                        try {
                            const names = JSON.parse(block.mutation.argumentnames);
                            const ids = JSON.parse(block.mutation.argumentids);
                            const defaults = JSON.parse(block.mutation.argumentdefaults);
                            this._cache.procedureParamNames[name] = [names, ids, defaults];
                        } catch (e) { /* いつもの Scratch のさがし方にまかせる */ }
                    }
                    continue;
                }
                if (block.opcode === 'procedures_definition') {
                    const internal = this._getCustomBlockInternal(block);
                    if (internal) {
                        const name = internal.mutation.proccode;
                        if (!this._cache.procedureDefinitions[name]) {
                            this._cache.procedureDefinitions[name] = id;
                        }
                    }
                }
            }
            this._cache.proceduresPopulated = true;
        };
    }
    // 変数やコメントが変わったときも、コンパイルし直す（TurboWarp と同じ）
    const origListen = BP.blocklyListen;
    const RESET_ON = {var_create: 1, var_delete: 1, var_rename: 1, comment_create: 1, comment_change: 1, comment_delete: 1};
    BP.blocklyListen = function (e) {
        const r = origListen.apply(this, arguments);
        if (e && RESET_ON[e.type]) this.resetCache();
        return r;
    };
}

function resetAllCaches (runtime) {
    for (const t of runtime.targets) if (t.isOriginal) t.blocks.resetCache();
    runtime.flyoutBlocks.resetCache();
    runtime.monitorBlocks.resetCache();
}

// ---- コンパイルしたコードが使う「ブロックのなかみ」（runtime.ext_scratch3_*）----
//  普通の scratch-vm はこれを外に出していないので、同じ動きをするブロックの関数（primitive）を呼ぶ
function installExtShims (runtime) {
    const prim = op => runtime._primitives[op];
    const util = {
        target: null,
        thread: null,
        stackFrame: {},
        get runtime () { return runtime; },
        get sequencer () { return runtime.sequencer; },
        ioQuery (device, func, args) {
            const d = runtime.ioDevices[device];
            if (d && d[func]) return d[func].apply(d, args);
        },
        startHats (hat, fields, target) { return runtime.startHats(hat, fields, target); },
        stopAll () { runtime.stopAll(); },
        stopOtherTargetThreads () { runtime.stopForTarget(this.target, this.thread); },
        yield () {},
        yieldTick () {},
        startBranch () {},
        stackTimerFinished () { return true; },
        stackTimerNeedsInit () { return false; },
        startStackTimer () {}
    };
    const call = (op, args, target) => {
        const fn = prim(op);
        if (!fn) return;
        util.target = target;
        return fn(args, util);
    };
    const def = (name, obj) => {
        if (runtime[name]) return;
        Object.defineProperty(runtime, name, {value: obj, configurable: true, writable: true});
    };
    def('ext_scratch3_looks', {
        // かべ（0〜100 など）におさめる：ゆうれい 0〜100、明るさ -100〜100、ほかはそのまま
        clampEffect (effect, value) {
            if (effect === 'ghost') return Math.min(100, Math.max(0, value));
            if (effect === 'brightness') return Math.min(100, Math.max(-100, value));
            return value;
        },
        _renderBubble (target) { call(target.visible ? 'looks_show' : 'looks_hide', {}, target); },
        _setBackdrop (stage, value, zeroIndex) {
            if (zeroIndex === true) return call('looks_nextbackdrop', {}, stage);
            return call('looks_switchbackdropto', {BACKDROP: value}, stage);
        },
        _setCostume (target, value) { return call('looks_switchcostumeto', {COSTUME: value}, target); },
        _say (message, target) { return call('looks_say', {MESSAGE: message}, target); },
        _think (message, target) { return call('looks_think', {MESSAGE: message}, target); }
    });
    def('ext_scratch3_motion', {
        _moveSteps (steps, target) { return call('motion_movesteps', {STEPS: steps}, target); },
        _ifOnEdgeBounce (target) { return call('motion_ifonedgebounce', {}, target); }
    });
    def('ext_scratch3_operators', {
        _random (from, to) { return prim('operator_random')({FROM: from, TO: to}); }
    });
    const sensing = {
        getAttributeOf (args) { return call('sensing_of', args, runtime.getTargetForStage()); }
    };
    Object.defineProperty(sensing, '_answer', {get: () => prim('sensing_answer')({}, util)});
    def('ext_scratch3_sensing', sensing);
    const control = {
        _createClone (option, target) { return call('control_create_clone_of', {CLONE_OPTION: option}, target); }
    };
    Object.defineProperty(control, '_counter', {
        get: () => prim('control_get_counter')({}, util),
        set: v => {
            const now = prim('control_get_counter')({}, util);
            if (v === 0) prim('control_clear_counter')({}, util);
            else if (v === now + 1) prim('control_incr_counter')({}, util);
        }
    });
    def('ext_scratch3_control', control);
    // ペン（拡張機能を入れているときだけ使われる）
    const penCall = (op, args, target) => call(op, args, target);
    if (!runtime.ext_pen) {
        Object.defineProperty(runtime, 'ext_pen', {
            configurable: true,
            get: () => (prim('pen_clear') ? penShim : undefined)
        });
    }
    const penShim = {
        clear () { prim('pen_clear')({}, util); },
        _getPenState (target) { return {target}; },
        _penDown (target) { penCall('pen_penDown', {}, target); },
        _penUp (target) { penCall('pen_penUp', {}, target); },
        _stamp (target) { penCall('pen_stamp', {}, target); },
        _setOrChangeColorParam (param, value, state, change) {
            penCall(change ? 'pen_changePenColorParamBy' : 'pen_setPenColorParamTo', {COLOR_PARAM: param, VALUE: value}, state.target);
        },
        _changePenSizeBy (size, target) { penCall('pen_changePenSizeBy', {SIZE: size}, target); },
        _setPenSizeTo (size, target) { penCall('pen_setPenSizeTo', {SIZE: size}, target); },
        _changePenHueBy (hue, target) { penCall('pen_changePenHueBy', {HUE: hue}, target); },
        _setPenHueToNumber (hue, target) { penCall('pen_setPenHueToNumber', {HUE: hue}, target); },
        _changePenShadeBy (shade, target) { penCall('pen_changePenShadeBy', {SHADE: shade}, target); },
        _setPenShadeToNumber (shade, target) { penCall('pen_setPenShadeToNumber', {SHADE: shade}, target); },
        _setPenColorToColor (color, target) { penCall('pen_setPenColorToColor', {COLOR: color}, target); }
    };
}

// ---- スクリプトをコンパイルする（TurboWarp の Thread.tryCompile と同じ流れ）----
function makeTryCompile (runtime, state) {
    return function tryCompile (thread) {
        if (!thread.blockContainer) return;
        thread.triedToCompile = true;
        const canCache = !thread.stackClick;
        const topBlock = thread.topBlock;
        const blocks = thread.blockContainer.getBlock(topBlock) ? thread.blockContainer : runtime.flyoutBlocks;
        ensureCaches(blocks);
        ensureCaches(thread.blockContainer);
        const cached = canCache && blocks.getCachedCompileResult(topBlock);
        if (cached && !cached.success) return;
        let result;
        if (cached) {
            result = cached.value;
        } else {
            try {
                result = compile(thread);
                state.compiled++;
                if (canCache) blocks.cacheCompileResult(topBlock, result);
            } catch (error) {
                state.failed++;
                state.lastError = String(error && error.message || error);
                if (canCache) blocks.cacheCompileError(topBlock, error);
                return;
            }
        }
        try {
            thread.procedures = {};
            for (const procedureCode of Object.keys(result.procedures)) {
                thread.procedures[procedureCode] = result.procedures[procedureCode](thread);
            }
            const startingFunction = result.startingFunction(thread);
            if (result.yields) {
                thread.generator = startingFunction();
                thread.compiledFunction = null;
            } else {
                thread.generator = null;
                thread.compiledFunction = startingFunction;
            }
        } catch (error) {
            state.failed++;
            state.lastError = String(error && error.message || error);
            thread.procedures = null;
            thread.generator = null;
            thread.compiledFunction = null;
            if (canCache) blocks.cacheCompileError(topBlock, error);
            return;
        }
        thread.executableHat = false;
        thread.compatibilityStackFrame = null;
        if (!thread.blockContainer.forceNoGlow) {
            thread.blockGlowInFrame = thread.topBlock;
            thread.requestScriptGlowInFrame = true;
        }
        thread.isCompiled = true;
    };
}


// ---- 'warp'：「画面を再描画せずに実行する」ブロック定義を、ひとつずつコンパイルする ----
// TurboWarp の IRGenerator.generate() と同じ流れで、入り口をスクリプトではなくブロック定義にしたもの
function compileProcedureEntry (target, variant) {
    const blocks = target.blocks;
    const pseudoThread = {target, blockContainer: blocks, topBlock: null, stackClick: false};
    ensureCaches(blocks);
    blocks.populateProcedureCache();
    const irgen = new IRGenerator(pseudoThread);
    irgen.addProcedureDependencies([variant]);
    const procedureTreeCache = blocks._cache.compiledProcedures;
    while (irgen.proceduresToCompile.size > 0) {
        irgen.compilingProcedures = irgen.proceduresToCompile;
        irgen.proceduresToCompile = new Map();
        for (const [procedureVariant, definitionId] of irgen.compilingProcedures.entries()) {
            if (procedureTreeCache[procedureVariant]) {
                const result = procedureTreeCache[procedureVariant];
                irgen.procedures[procedureVariant] = result;
                irgen.addProcedureDependencies(result.dependedProcedures);
            } else {
                const generator = new ScriptTreeGenerator(pseudoThread);
                generator.setProcedureVariant(procedureVariant);
                if (procedureVariant.charAt(0) === 'W') generator.enableWarp();
                const compiledProcedure = irgen.generateScriptTree(generator, definitionId);
                irgen.procedures[procedureVariant] = compiledProcedure;
                procedureTreeCache[procedureVariant] = compiledProcedure;
            }
        }
    }
    const entry = irgen.procedures[variant];
    if (!entry) throw new Error('cannot find procedure ' + variant);
    irgen.analyzedProcedures = new Set();
    while (irgen.analyzeScript(entry)) irgen.analyzedProcedures = new Set();
    const ir = new IntermediateRepresentation(entry, irgen.procedures);
    new IROptimizer(ir).optimize();
    const factories = {};
    for (const procedureVariant of Object.keys(ir.procedures)) {
        const script = ir.procedures[procedureVariant];
        if (!script.cachedCompileResult) script.cachedCompileResult = new JSGenerator(script, ir, target).compile();
        factories[procedureVariant] = script.cachedCompileResult;
    }
    return {factories};
}

function isDeclaredWarp (blocks, procedureCode) {
    const definition = blocks.getProcedureDefinition(procedureCode);
    if (!definition) return false;
    const definitionBlock = blocks.getBlock(definition);
    const inner = definitionBlock && definitionBlock.inputs && definitionBlock.inputs.custom_block &&
        blocks.getBlock(definitionBlock.inputs.custom_block.block);
    const warp = inner && inner.mutation && inner.mutation.warp;
    if (typeof warp === 'boolean') return warp;
    if (typeof warp === 'string') return warp === 'true';
    return false;
}

// このスレッド（スクリプト）用に、コンパイルしたブロック定義を用意する
function getThreadProcedure (state, thread, variant) {
    const blocks = thread.target.blocks;
    ensureCaches(blocks);
    const c = blocks._cache;
    if (!c.baiWarp) c.baiWarp = {};
    const cache = c.baiWarp;
    let entry = cache[variant];
    if (entry === undefined) {
        const t0 = Date.now();
        try {
            entry = compileProcedureEntry(thread.target, variant);
            state.compiled++;
        } catch (error) {
            entry = null;
            state.failed++;
            state.lastError = String(error && error.message || error);
        }
        state.compileMs += Date.now() - t0;
        cache[variant] = entry;
    }
    if (!entry) return null;
    // ブロックが変わったら（cache が新しくなったら）、このスレッドの分も作り直す
    if (thread.baiProcCache !== cache) {
        thread.baiProcCache = cache;
        thread.baiProcReady = {};
        thread.procedures = {};
    }
    if (!thread.baiProcReady[variant]) {
        for (const procedureVariant of Object.keys(entry.factories)) {
            if (!thread.procedures[procedureVariant]) thread.procedures[procedureVariant] = entry.factories[procedureVariant](thread);
        }
        thread.baiProcReady[variant] = true;
    }
    return thread.procedures[variant];
}

function makeWarpCall (runtime, state, origCall) {
    // コンパイルしたコードを1回すすめる（compilerExecute がグローバルな状態をととのえて、止める合図 RETIRE も受け止める）
    const step = (thread, frame) => {
        const gen = frame.baiGen;
        let done = false;
        const savedGenerator = thread.generator;
        const savedFunction = thread.compiledFunction;
        thread.generator = {next: () => {
            const r = gen.next();
            done = r.done;
            return r;
        }};
        thread.compiledFunction = null;
        compilerExecute.saveGlobalState();
        try {
            compilerExecute(thread);
        } finally {
            compilerExecute.restoreGlobalState();
            thread.generator = savedGenerator;
            thread.compiledFunction = savedFunction;
        }
        return done;
    };
    const run = (thread, frame) => {
        let done;
        try {
            done = step(thread, frame);
        } catch (error) {
            // コンパイルしたコードのエラー：このブロック定義は、次からはいつもの Scratch で動かす
            state.runtimeErrors++;
            state.lastError = String(error && error.message || error);
            try { thread.target.blocks._cache.baiWarp[frame.baiVariant] = null; } catch (e) { /* noop */ }
            if (typeof console !== 'undefined') console.warn('[高速モード] ブロック定義の途中でエラー。次からはいつもの Scratch で動かします:', error);
            done = true;
        }
        if (thread.status === STATUS_DONE) {
            // 「このスクリプトを止める」などで、スクリプトごと止まった
            frame.baiGen = null;
            return;
        }
        if (done) {
            frame.baiGen = null;
            frame.baiDone = true;
            return;
        }
        // とちゅうで止まった（待つブロック、0.5秒をこえた など）：次のコマで続きから
        if (thread.status !== STATUS_PROMISE_WAIT) thread.status = STATUS_YIELD_TICK;
    };
    return function (args, util) {
        if (state.mode === 'off') return origCall(args, util);
        const thread = util.thread;
        if (!thread || thread.isCompiled || !thread.target) return origCall(args, util);
        const frame = util.stackFrame;
        if (frame.baiGen) return run(thread, frame);
        if (frame.baiDone || frame.executed) return;
        const procedureCode = args.mutation && args.mutation.proccode;
        const blocks = thread.target.blocks;
        const info = blocks.getProcedureParamNamesIdsAndDefaults(procedureCode);
        if (info === null) return; // ブロック定義がない（いつもの Scratch と同じく何もしない）
        const stackFrame = thread.peekStackFrame();
        const inWarp = !!(stackFrame && stackFrame.warpMode);
        if (!inWarp && !isDeclaredWarp(blocks, procedureCode)) return origCall(args, util);
        const variant = 'W' + procedureCode;
        let params = frame.baiParams;
        if (!params) {
            const [, paramIds, paramDefaults] = info;
            params = [];
            for (let i = 0; i < paramIds.length; i++) {
                params.push(Object.prototype.hasOwnProperty.call(args, paramIds[i]) ? args[paramIds[i]] : paramDefaults[i]);
            }
            // いつもの Scratch と同じく、時間切れ（0.5秒）のときは、次のコマから始める
            if (inWarp && thread.warpTimer && thread.warpTimer.timeElapsed() > WARP_TIME) {
                frame.baiParams = params;
                thread.status = STATUS_YIELD;
                return;
            }
        }
        const fn = getThreadProcedure(state, thread, variant);
        if (!fn) return origCall(args, util);
        state.calls++;
        frame.baiParams = null;
        frame.baiVariant = variant;
        // 1回目：compilerExecute の中で関数を呼ぶ。待つことのあるブロック定義は generator が返ってくるので、
        // それを覚えて、次のコマからは続きを動かす
        frame.baiGen = {next: () => {
            const r = fn(...params);
            if (Object.prototype.toString.call(r) === '[object Generator]') {
                frame.baiGen = r;
                return r.next();
            }
            return {done: true, value: r};
        }};
        return run(thread, frame);
    };
}

function install (vm, options) {
    const runtime = vm && vm.runtime;
    if (!runtime || !runtime.sequencer) return null;
    if (runtime.__baiTurbo) return runtime.__baiTurbo;
    // ページの決まり（CSP）で new Function が使えないときは、何もしない
    try {
        // eslint-disable-next-line no-new-func
        if (new Function('return 1')() !== 1) return null;
    } catch (e) {
        return null;
    }
    const opts = options || {};
    let mode = opts.mode || (opts.enabled ? 'all' : 'off');
    if (!MODES[mode]) mode = 'off';
    const state = {mode, compiled: 0, failed: 0, runtimeErrors: 0, lastError: '', calls: 0, compileMs: 0};
    Object.defineProperty(state, 'enabled', {get: () => state.mode === 'all'});
    runtime.compilerOptions = Object.assign({warpTimer: true}, runtime.compilerOptions || {}, {enabled: state.mode !== 'off', warpTimer: true});
    runtime.baiHatsRunByInterpreter = true;
    if (!('debug' in runtime)) runtime.debug = false;
    if (!runtime.sampler) runtime.sampler = {enableBasic: false, enableCommands: false, pc: [0]};
    if (typeof runtime.getAddonBlock !== 'function') runtime.getAddonBlock = () => null;
    if (typeof runtime.emitCompileError !== 'function') runtime.emitCompileError = () => {};
    installExtShims(runtime);
    patchBlocks(runtime);

    const tryCompile = makeTryCompile(runtime, state);

    // 「画面を再描画せずに実行する」ブロック定義を呼ぶブロック（procedures_call）を、コンパイルしたものに切りかえる
    const origCall = runtime._primitives.procedures_call;
    if (typeof origCall === 'function') runtime._primitives.procedures_call = makeWarpCall(runtime, state, origCall);

    // 新しいスクリプト（スレッド）を始めるときに、コンパイルする
    const origPush = runtime._pushThread;
    runtime._pushThread = function (id, target, opts2) {
        const thread = origPush.apply(this, arguments);
        if (thread && state.mode === 'all' && !(opts2 && opts2.updateMonitor)) tryCompile(thread);
        return thread;
    };
    const origRestart = runtime._restartThread;
    runtime._restartThread = function (thread) {
        const t2 = origRestart.apply(this, arguments);
        if (t2 && t2 !== thread && thread.triedToCompile && state.mode === 'all') tryCompile(t2);
        return t2;
    };

    // コンパイルしたスレッドは、コンパイルしたコードで1回動かす
    const seq = runtime.sequencer;
    const origStepThread = seq.stepThread;
    seq.stepThread = function (thread) {
        if (thread.isCompiled) {
            try {
                compilerExecute(thread);
            } catch (error) {
                // 動かしている途中でエラーになった：このスクリプトは止めて、次からはいつもの Scratch で動かす
                state.runtimeErrors++;
                state.lastError = String(error && error.message || error);
                try {
                    const blocks = thread.blockContainer && thread.blockContainer.getBlock(thread.topBlock) ? thread.blockContainer : runtime.flyoutBlocks;
                    if (blocks && !thread.stackClick) blocks.cacheCompileError(thread.topBlock, error);
                } catch (e) { /* noop */ }
                try { seq.retireThread(thread); } catch (e) { thread.status = STATUS_DONE; }
                if (typeof console !== 'undefined') console.warn('[高速モード] スクリプトの途中でエラー。いつもの Scratch で動かします:', error);
            }
            return;
        }
        return origStepThread.apply(this, arguments);
    };
    const origRetire = seq.retireThread;
    seq.retireThread = function (thread) {
        const r = origRetire.apply(this, arguments);
        if (thread.isCompiled) {
            thread.procedures = null;
            thread.generator = null;
            thread.compiledFunction = null;
        }
        return r;
    };

    const setMode = (m) => {
        if (!MODES[m]) m = 'off';
        state.mode = m;
        runtime.compilerOptions.enabled = m !== 'off';
        // 次に始めるスクリプト（'warp' は次に呼ばれるブロック定義）から切りかわる。いま動いているスクリプトは、そのまま動く
        resetAllCaches(runtime);
    };
    const api = {
        VERSION,
        getMode: () => state.mode,
        setMode,
        isEnabled: () => state.mode !== 'off',
        setEnabled: (on) => setMode(on ? 'all' : 'off'),
        stats: () => ({mode: state.mode, enabled: state.mode === 'all', compiled: state.compiled, failed: state.failed, runtimeErrors: state.runtimeErrors, lastError: state.lastError,
            calls: state.calls, compileMs: state.compileMs,
            compiledThreads: runtime.threads.filter(t => t.isCompiled).length, threads: runtime.threads.length}),
        resetAllCaches: () => resetAllCaches(runtime)
    };
    // primitive をとりかえたので、ブロックごとの覚え（実行キャッシュ）を作り直す
    resetAllCaches(runtime);
    runtime.__baiTurbo = api;
    return api;
}

module.exports = {install, VERSION};
