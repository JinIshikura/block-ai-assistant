// 物理演算エンジン（Scratch の標準ブロックだけで作る） 第2版
//  拡張機能がなくても同じように動くように、すべて「定義ブロック」と変数・リストで作る。
//  compile(opts) は、スプライトに入れるブロック（scratch-vm の実行用の形）を返す。
//
//  しくみ
//   ・地面・かべ・坂（物理でないスプライト）とは「〜にふれた」（絵のピクセル）で当たる。
//   ・物理スプライトどうしは、形（まる／しかく）の計算で当たる（スイカゲームと同じやり方）。
//     ぶつかった向き（法線）に、重さに合わせて速さをやりとりし（力積）、めりこんだ分を少しずつもどす。
//     「〜にふれた」を使わないので軽く、ななめにぶつかっても自然にはねる。
//   ・止まったものは「ねむる」（Box2D・Unity と同じ）。ねむっているあいだは、ほとんど計算しない。
(function (root) {
  'use strict';

  // ---- 変数（「このスプライトのみ」） ----
  // 子どもが使う変数は、AI（ブロックAIアシスタント）が作ったとわかるように、頭に 🤖 をつける。
  //  それ以外の「物理_」の変数は、拡張機能のエディターではブロックのパレットに出さない（physics.js）
  //  RENAMED：前の名前 → いまの名前（前の版の作品は、physics.js が名前を変える。変数の ID はそのまま）
  const RENAMED = { '物理_速さx': '🤖物理_速さx', '物理_速さy': '🤖物理_速さy', '物理_地面': '🤖物理_地面', '物理_相手': '🤖物理_相手' };
  const VARS = {
    // 設定
    G: '物理_重力', MU: '物理_すべりやすさ', BOUNCE: '物理_はねかえり', MASS: '物理_重さ', ROT: '物理_回転', AIR: '物理_空気',
    SHAPE: '物理_形', BW: '物理_はば', BH: '物理_たかさ',
    // ようす
    VX: '🤖物理_速さx', VY: '🤖物理_速さy', W: '物理_回転の速さ', GROUND: '🤖物理_地面', HIT_NAME: '🤖物理_相手', ON: '物理_ON',
    SLEEP: '物理_ねむり', PREV: '物理_前', SLOPE: '物理_坂', BELOW: '物理_のっている',
    STUCK: '物理_はまっている', X0: '物理_前x', SX: '物理_止まった場所x', SY: '物理_止まった場所y', WALL: '物理_かべ',
    // 当たり判定（コスチュームごと）：ずらす量、いまの中心のずれ、ふつうの形（コスチュームの設定がないとき）、いまの絵
    // 当たり判定が絵といっしょに回るか（1：回る、0：回らない）
    HROT: '物理_判定の回転',
    OX: '物理_ずらすx', OY: '物理_ずらすy', EOX: '物理_中心x', EOY: '物理_中心y',
    DS: '物理_ふつうの形', DW: '物理_ふつうのはば', DH: '物理_ふつうのたかさ', CN: '物理_いまの絵',
    // みんなのリストの中の自分
    BASE: '物理_わたしの欄', TOKEN: '物理_合言葉',
    // 計算のとちゅう
    HIT: '物理_当たり', TIME: '物理_時刻', TMP: '物理_一時', TMP2: '物理_一時2', Q: '物理_一時3', KB: '物理_相手の欄',
    NX: '物理_向きx', NY: '物理_向きy', PEN: '物理_めりこみ', VT: '物理_一時4',
    AX: '物理_動きやすさx', AY: '物理_動きやすさy', BX: '物理_相手の動きやすさx', BY: '物理_相手の動きやすさy', K: '物理_動きやすさ'
  };
  // ---- リスト（すべてのスプライト用）：物理スプライトどうしが、位置・速さ・形を知らせ合う ----
  //  1番目：最後に書いた時刻。そのあと1台17こずつ
  //  x, y, 速さx, 速さy, 重さの逆数(0=動かない), はばの半分, たかさの半分, 形(1=まる), 受けた速さx, y, 受けたずれx, y,
  //  時刻, ようす(0=空中 1=地面の上 2=ねむり), 合言葉, 名前, 当たる相手, かべ(-1=左 1=右 にかべがある)
  const LIST = '物理_みんな';
  const F = { x: 0, y: 1, vx: 2, vy: 3, im: 4, hw: 5, hh: 6, shape: 7, rx: 8, ry: 9, cx: 10, cy: 11, time: 12, state: 13, token: 14, name: 15, mask: 16, wall: 17 };
  const STRIDE = 18;
  const SUB = 4; // 1回に動かす最大のピクセル（すり抜け防止の小分け）
  const VMAX = 25; // 1コマの最高速度
  const BOUNCE_TH = 2; // これより遅い衝突ははねない（Unity の Bounce Threshold と同じ考え方）
  const WMAX = 40; // 1コマに回る最大の角度（速く転がるまるでも、回るのが追いつくように）
  const FRESH = 0.25; // この秒数より前に書かれた欄は、止まっているとみなす
  const SLEEP_AT = 15; // このコマ数だけ止まっていたら、ねむる（0.5秒）
  const SLOP = 0.3; // このくらいのめりこみは、そのまま（ガタガタしないように）
  const CORR = 0.8; // めりこみを1コマでもどす割合

  // ---- 定義ブロックの名前（中で動くものは名前にすき間を入れて、Python の画面に出さない） ----
  const P = {
    step: { code: '物理_1コマ すすめる', args: [] },
    moveX: { code: '物理_よこに うごく %s', args: ['dx'] },
    moveY: { code: '物理_たてに うごく %s', args: ['dy'] },
    hit: { code: '物理_当たりを しらべる', args: [] },
    hitIn: { code: '物理_まっすぐで しらべる', args: [] },
    probe: { code: '物理_坂を さぐる %s', args: ['向き'] },
    rotate: { code: '物理_回転を すすめる', args: [] },
    tryTurn: { code: '物理_回して みる %s', args: ['角度'] },
    unstick: { code: '物理_めりこみを なおす', args: [] },
    sleep: { code: '物理_ねむって いる', args: [] },
    bodies: { code: '物理_ぶつかりを しらべる', args: [] },
    overlap: { code: '物理_重なりを はかる', args: [] },
    circleBox: { code: '物理_まると しかくの 重なり %s %s %s %s %s %s', args: ['px', 'py', 'bw', 'bh', 'r', 'flip'] },
    resolve: { code: '物理_はねかえりを 計算する', args: [] },
    pick: { code: '物理_絵の形を えらぶ', args: [] },
    register: { code: '物理_とうろく する', args: [] },
    report: { code: '物理_ほうこく する', args: [] },
    reset: { code: '物理_リセット する', args: [] },
    wake: { code: '物理_めざめ チェック', args: [] },
    setup: { code: '物理のせってい 重力 %s すべりやすさ %s はねかえり %s 重さ %s 回転 %s', args: ['重力', 'すべりやすさ', 'はねかえり', '重さ', '回転'], user: true },
    setup2: { code: '物理のくわしいせってい 空気 %s 形 %s はば %s たかさ %s', args: ['空気', '形', 'はば', 'たかさ'], user: true },
    jump: { code: '物理でジャンプ %s', args: ['強さ'], user: true },
    setV: { code: '物理で速さを決める %s %s', args: ['x', 'y'], user: true },
    push: { code: '物理で力をくわえる %s %s', args: ['x', 'y'], user: true },
    launch: { code: '物理で発射する %s %s', args: ['向き', '速さ'], user: true },
    spin: { code: '物理で回す %s', args: ['回る速さ'], user: true },
    stop: { code: '物理をとめる', args: [], user: true },
    go: { code: '物理をうごかす', args: [], user: true }
  };
  const PUBLIC = ['jump', 'setV', 'push', 'launch', 'spin', 'stop', 'go'];
  // 前の版のブロック（作り直すときに消す）
  const LEGACY = ['物理のくわしいせってい 空気 %s 半径 %s', '物理_相手を さがす %s %s %s', '物理_ぶつかって 押す %s %s %s', '物理_重なりを とく'];

  // ---- 式（木で書いて、あとでブロックにする） ----
  const N = (v) => ({ k: 'num', v });
  const T = (v) => ({ k: 'text', v });
  const V = (key) => ({ k: 'var', name: VARS[key] || key });
  const A = (name) => ({ k: 'arg', name });
  const op = (opcode, a, b) => ({ k: 'op', opcode, a, b });
  const add = (a, b) => op('operator_add', a, b);
  const sub = (a, b) => op('operator_subtract', a, b);
  const mul = (a, b) => op('operator_multiply', a, b);
  const div = (a, b) => op('operator_divide', a, b);
  const mod = (a, b) => op('operator_mod', a, b);
  const lt = (a, b) => op('operator_lt', a, b);
  const gt = (a, b) => op('operator_gt', a, b);
  const eq = (a, b) => op('operator_equals', a, b);
  const and = (a, b) => op('operator_and', a, b);
  const or = (a, b) => op('operator_or', a, b);
  const not = (a) => ({ k: 'not', a });
  const fn = (name, a) => ({ k: 'mathop', name, a });
  const abs = (a) => fn('abs', a);
  const neg = (a) => sub(N(0), a);
  const sign = (a) => div(a, abs(a)); // 0 には使わない
  const nowSec = () => mul({ k: 'days' }, N(86400));
  const rand = (a, b) => ({ k: 'rand', a, b });
  const touching = (menu) => ({ k: 'touching', menu });
  const touchingExpr = (expr) => ({ k: 'touching', expr });
  const join = (a, b) => ({ k: 'join', a, b });
  const contains = (a, b) => ({ k: 'contains', a, b });
  const xpos = () => ({ k: 'xpos' });
  const ypos = () => ({ k: 'ypos' });
  const dirR = () => ({ k: 'dir' });
  const sizeR = () => ({ k: 'size' });
  const costumeName = () => ({ k: 'costume' });
  const item = (idx) => ({ k: 'litem', idx });
  const llen = () => ({ k: 'llen' });
  // ステージのはし（上・下・左・右）。絵ではなく、当たり判定（はば・たかさ・ずらす）の数字で調べる（軽い）
  //  sides：'上下左右' のうち当たる向き。ないときは4つとも
  const EDGE = { 左: -240, 右: 240, 下: -180, 上: 180 };
  function edgeCond(sides) {
    const want = typeof sides === 'string' ? sides : '上下左右';
    const parts = [];
    if (want.indexOf('左') >= 0) parts.push(lt(sub(add(xpos(), V('EOX')), hwMe()), N(EDGE.左)));
    if (want.indexOf('右') >= 0) parts.push(gt(add(add(xpos(), V('EOX')), hwMe()), N(EDGE.右)));
    if (want.indexOf('下') >= 0) parts.push(lt(sub(add(ypos(), V('EOY')), hhMe()), N(EDGE.下)));
    if (want.indexOf('上') >= 0) parts.push(gt(add(add(ypos(), V('EOY')), hhMe()), N(EDGE.上)));
    if (!parts.length) return null;
    return parts.reduce((a, b) => or(a, b));
  }
  // はしの内がわへもどす（はみ出している向きだけ）
  function edgeClamp(sides) {
    const out = [];
    if (sides.indexOf('左') >= 0) out.push(IF(lt(sub(add(xpos(), V('EOX')), hwMe()), N(EDGE.左)), [cx(sub(N(EDGE.左), sub(add(xpos(), V('EOX')), hwMe())))]));
    if (sides.indexOf('右') >= 0) out.push(IF(gt(add(add(xpos(), V('EOX')), hwMe()), N(EDGE.右)), [cx(sub(N(EDGE.右), add(add(xpos(), V('EOX')), hwMe())))]));
    if (sides.indexOf('下') >= 0) out.push(IF(lt(sub(add(ypos(), V('EOY')), hhMe()), N(EDGE.下)), [cy(sub(N(EDGE.下), sub(add(ypos(), V('EOY')), hhMe())))]));
    if (sides.indexOf('上') >= 0) out.push(IF(gt(add(add(ypos(), V('EOY')), hhMe()), N(EDGE.上)), [cy(sub(N(EDGE.上), add(add(ypos(), V('EOY')), hhMe())))]));
    return out;
  }
  const edgeSidesOf = (terrain) => { const e = terrain.find((tg) => tg.type === 'edge'); return e && typeof e.sides === 'string' ? e.sides : '上下左右'; };
  const hitSomething = () => not(eq(V('HIT'), T('')));
  const noHit = () => eq(V('HIT'), T(''));
  // 欄の場所：わたし（物理_わたしの欄）、相手（物理_相手の欄）、足もと（物理_のっている）
  const my = (f) => (F[f] ? add(V('BASE'), N(F[f])) : V('BASE'));
  const kb = (f) => (F[f] ? add(V('KB'), N(F[f])) : V('KB'));
  const below = (f) => (F[f] ? add(V('BELOW'), N(F[f])) : V('BELOW'));
  const slots = () => div(sub(llen(), N(1)), N(STRIDE));
  // 自分の大きさ（はば・たかさの半分）。「大きさを〜%にする」にもついていく
  const hwMe = () => mul(V('BW'), div(sizeR(), N(200)));
  const hhMe = () => mul(V('BH'), div(sizeR(), N(200)));
  const where = () => join(xpos(), join(T(','), join(ypos(), join(T(','), dirR()))));

  // ---- 命令 ----
  const set = (key, e) => ({ s: 'set', name: VARS[key] || key, e });
  const change = (key, e) => ({ s: 'change', name: VARS[key] || key, e });
  const cx = (e) => ({ s: 'cx', e });
  const cy = (e) => ({ s: 'cy', e });
  const turnR = (e) => ({ s: 'turnR', e });
  const turnL = (e) => ({ s: 'turnL', e });
  const IF = (c, body, els) => ({ s: 'if', c, body, els });
  const repeat = (n, body) => ({ s: 'repeat', n, body });
  const until = (c, body) => ({ s: 'until', c, body });
  const forever = (body) => ({ s: 'forever', body });
  const call = (p, args) => ({ s: 'call', p, args: args || [] });
  const stopThis = () => ({ s: 'stop' });
  const ladd = (e) => ({ s: 'ladd', e });
  const lclear = () => ({ s: 'lclear' });
  const lrep = (idx, e) => ({ s: 'lrep', idx, e });
  const rotStyle = (v) => ({ s: 'rotstyle', v });

  // 当たる相手を、地面など（絵で調べる）と、物理スプライト（形で計算する）に分ける
  function splitTargets(opts) {
    const terrain = [];
    const bodies = [];
    (opts.targets || []).forEach((tg) => {
      if (tg.type === 'self') bodies.push(opts.spriteName);
      else if (tg.type === 'sprite' && tg.physics) bodies.push(tg.name);
      else terrain.push(tg);
    });
    // 調べる順番：動かないもの（地面・かべなど）→ ステージのはし
    terrain.sort((a, b) => (a.type === 'edge' ? 1 : 0) - (b.type === 'edge' ? 1 : 0));
    const mask = bodies.length ? '|' + bodies.join('|') + '|' : '';
    return { terrain, mask };
  }

  // ---- エンジンの中身 ----
  function engineDefs(opts) {
    // 回転（ROT_ON）と押し合い（INT_ON）は、使うときだけ入れる（ブロックを少なくして、エディターを軽くするため）
    const ROT_ON = opts.rotate !== false;
    const INT_ON = opts.interact !== false;
    const when = (flag, list) => (flag ? list : []);
    const skip = new Set([].concat(ROT_ON ? [] : [P.rotate, P.tryTurn],
      INT_ON ? [] : [P.bodies, P.overlap, P.circleBox, P.resolve, P.register, P.report]));
    const defs = [];
    const def = (p, body) => { if (!skip.has(p)) defs.push({ p, body, warp: !p.user }); };
    const steps = (a) => fn('ceiling', div(abs(a), N(SUB)));
    const { terrain, mask } = splitTargets(opts);
    const myTag = '|' + opts.spriteName + '|';
    // 当たり判定の回転：HROT（回る）か、回らないか。回らないときに、絵が回る（「どの向きにも回転する」）スプライトだけ、
    //  地面やかべを調べるあいだ「左右のみ」にして、まっすぐの絵で調べる（ROTFIX）
    const HROT = !!(opts.settings && opts.settings.hitRotate);
    const ROTFIX = !HROT && (!!(opts.settings && opts.settings.rotate) || opts.rotStyle === 'all around');
    const EDGE_ON = terrain.some((tg) => tg.type === 'edge');
    if (!ROTFIX) skip.add(P.hitIn);
    if (!HROT) skip.add(P.tryTurn);
    const rolling = () => and(eq(V('SHAPE'), N(1)), eq(V('ROT'), N(1)));

    // 1コマ（1/30秒。Scratch のくり返し1回で1コマ）
    def(P.step, [
      set('TIME', nowSec()),
      IF(eq(V('ON'), N(0)), [...when(INT_ON, [call(P.report)]), stopThis()]),
      // ほかの物理スプライトから受けた速さ・ずれ。自分の欄がなくなっていたら、とうろくし直す
      set('X0', xpos()),
      // かべのしるしは、3コマでうすれていく（しるしが毎コマついたり消えたりして、ガタガタしないように）
      ...when(INT_ON, [IF(not(eq(V('WALL'), N(0))), [change('WALL', neg(sign(V('WALL'))))])]),
      ...when(INT_ON, [IF(eq(item(my('token')), V('TOKEN')), [
        IF(not(and(and(eq(item(my('rx')), N(0)), eq(item(my('ry')), N(0))), and(eq(item(my('cx')), N(0)), eq(item(my('cy')), N(0))))), [
          // ねむっているときは起きる（そっとふれただけなら、相手は書きこまない）。
          //  起きているときは、大きくぶつかられたときだけ、ねむりかけを最初からにする
          IF(or(gt(V('SLEEP'), N(SLEEP_AT - 1)), or(gt(add(abs(item(my('rx'))), abs(item(my('ry')))), N(0.5)), gt(add(abs(item(my('cx'))), abs(item(my('cy')))), N(1)))), [set('SLEEP', N(0))]),
          change('VX', item(my('rx'))), change('VY', item(my('ry'))),
          cx(item(my('cx'))),
          // 地面の上にいるときは、下へのずれは地面がささえる（地面にめりこませない）
          IF(not(and(eq(V('GROUND'), N(1)), lt(item(my('cy')), N(0)))), [cy(item(my('cy')))]),
          lrep(my('rx'), N(0)), lrep(my('ry'), N(0)), lrep(my('cx'), N(0)), lrep(my('cy'), N(0))
        ])
      ], [call(P.register)])]),
      // ねむっているときは、起きるかどうかだけ調べる
      // コスチュームが変わったら、その絵の当たり判定にする
      IF(not(eq(costumeName(), V('CN'))), [set('CN', costumeName()), call(P.pick), set('SLEEP', N(0))]),
      IF(gt(V('SLEEP'), N(SLEEP_AT - 1)), [call(P.sleep), IF(gt(V('SLEEP'), N(SLEEP_AT - 1)), [stopThis()])]),
      // 当たり判定の中心（ずらす量 × 大きさ。回るときは向きに合わせて回し、回らないときは左向きで左右を反対にする）
      ...when(INT_ON || EDGE_ON, [IF(and(eq(V('OX'), N(0)), eq(V('OY'), N(0))), [set('EOX', N(0)), set('EOY', N(0))], [
        set('EOX', mul(V('OX'), div(sizeR(), N(100)))),
        set('EOY', mul(V('OY'), div(sizeR(), N(100)))),
        ...(ROT_ON && HROT ? [IF(eq(V('ROT'), N(1)), [
          set('TMP', V('EOX')),
          set('EOX', add(mul(V('TMP'), fn('cos', sub(dirR(), N(90)))), mul(V('EOY'), fn('sin', sub(dirR(), N(90)))))),
          set('EOY', sub(mul(V('EOY'), fn('cos', sub(dirR(), N(90)))), mul(V('TMP'), fn('sin', sub(dirR(), N(90))))))
        ], [IF(lt(dirR(), N(0)), [set('EOX', neg(V('EOX')))])])] : [IF(lt(dirR(), N(0)), [set('EOX', neg(V('EOX')))])])
      ])]),
      // 自分のスクリプトで「x座標を〜ずつ変える」などで、かべや坂にめりこんでいたら、なおす
      call(P.unstick),
      // 重力と空気のていこう
      change('VY', neg(V('G'))),
      IF(not(eq(V('AIR'), N(0))), [
        set('VX', mul(V('VX'), sub(N(1), V('AIR')))),
        set('VY', mul(V('VY'), sub(N(1), V('AIR'))))
      ]),
      // 坂とまさつ（地面か、物理スプライトの上のとき）
      IF(gt(V('GROUND'), N(0)), [
        set('TMP2', N(0)),
        IF(eq(V('GROUND'), N(1)), [
          // 坂の向き：動いているときは、さっき動いたときの上り下り（物理_坂）を使う。止まりそうなときだけ、さぐる
          IF(gt(abs(V('VX')), N(1.5)), [set('TMP2', V('SLOPE'))], [
            call(P.probe, [N(1)]),
            set('TMP2', V('TMP')),
            call(P.probe, [N(-1)]),
            set('TMP2', sub(V('TMP2'), V('TMP')))
          ])
        ]),
        set('TMP', fn('atan', div(abs(V('TMP2')), N(8)))),
        IF(not(eq(V('TMP2'), N(0))), [
          // 坂にそって引っぱられる（転がる玉は 5/7）
          change('VX', ROT_ON
            ? mul(mul(mul(sign(V('TMP2')), V('G')), mul(fn('sin', V('TMP')), fn('cos', V('TMP')))), sub(N(1), mul(N(0.29), rolling())))
            : mul(mul(sign(V('TMP2')), V('G')), mul(fn('sin', V('TMP')), fn('cos', V('TMP')))))
        ]),
        // まさつ（クーロン摩擦。転がる玉は転がり抵抗だけ）
        ...(ROT_ON ? [IF(rolling(),
          [set('TMP', mul(mul(sub(N(1), V('MU')), V('G')), N(0.05)))],
          [set('TMP', mul(mul(sub(N(1), V('MU')), V('G')), fn('cos', V('TMP'))))])]
          : [set('TMP', mul(mul(sub(N(1), V('MU')), V('G')), fn('cos', V('TMP'))))]),
        ...(INT_ON ? [
          // 物理スプライトの上にのっているときは、その速さにあわせる（動く床）
          set('TMP2', N(0)),
          IF(and(gt(V('BELOW'), N(0)), lt(sub(V('TIME'), item(below('time'))), N(FRESH))), [set('TMP2', item(below('vx')))]),
          IF(gt(abs(sub(V('VX'), V('TMP2'))), V('TMP')),
            [change('VX', neg(mul(V('TMP'), sign(sub(V('VX'), V('TMP2'))))))],
            [set('VX', V('TMP2'))])
        ] : [
          IF(gt(abs(V('VX')), V('TMP')), [change('VX', neg(mul(V('TMP'), sign(V('VX')))))], [set('VX', N(0))])
        ])
      ]),
      IF(gt(V('VX'), N(VMAX)), [set('VX', N(VMAX))]),
      IF(lt(V('VX'), N(-VMAX)), [set('VX', N(-VMAX))]),
      IF(gt(V('VY'), N(VMAX)), [set('VY', N(VMAX))]),
      IF(lt(V('VY'), N(-VMAX)), [set('VY', N(-VMAX))]),
      // よこに動く（坂の上り下りの量を 物理_一時3 にためて、坂の向きを覚える）
      set('Q', N(0)),
      call(P.moveX, [V('VX')]),
      IF(and(eq(V('GROUND'), N(1)), gt(abs(V('VX')), N(1.5))), [set('SLOPE', div(mul(N(-8), V('Q')), V('VX')))]),
      call(P.moveY, [V('VY')]),
      // 物理スプライトどうし
      ...when(INT_ON, [call(P.bodies)]),
      ...when(ROT_ON, [IF(eq(V('ROT'), N(1)), [call(P.rotate)])]),
      // 止まっていたら、ねむりに近づく（0.5秒のあいだ、ほとんど動かなかったら、ねむる）
      IF(and(and(gt(V('GROUND'), N(0)), lt(abs(V('VX')), N(1))), and(lt(abs(V('VY')), N(1)), ROT_ON ? lt(abs(V('W')), N(5)) : eq(N(1), N(1)))), [
        IF(eq(V('SLEEP'), N(0)), [set('SX', xpos()), set('SY', ypos()), set('SLEEP', N(1))], [
          IF(and(lt(abs(sub(xpos(), V('SX'))), N(1.5)), lt(abs(sub(ypos(), V('SY'))), N(1.5))), [
            change('SLEEP', N(1)),
            IF(eq(V('SLEEP'), N(SLEEP_AT)), [set('VX', N(0)), set('VY', N(0)), ...when(ROT_ON, [set('W', N(0))]), set('PREV', where())])
          ], [set('SLEEP', N(0))])
        ])
      ], [set('SLEEP', N(0))]),
      ...when(INT_ON, [call(P.report)])
    ]);

    // よこに動く：小分けに動いて、当たったら坂をのぼるか、かべとして止まる
    //  めりこんだら、ぶつかった相手からだけ、はなれる（反対がわにあるものに、めりこまないように）
    const backOffX = () => [
      set('TMP', N(0)),
      until(or(not(eq(V('HIT'), V('TMP2'))), gt(V('TMP'), N(7))), [cx(neg(sign(A('dx')))), change('TMP', N(1)), call(P.hit)])
    ];
    def(P.moveX, [
      repeat(steps(A('dx')), [
        cx(div(A('dx'), steps(A('dx')))),
        call(P.hit),
        IF(hitSomething(), [
          set('TMP2', V('HIT')),
          // 地面の上なら、4ピクセルまでの段差（坂）はのぼる
          set('TMP', N(0)),
          IF(eq(V('GROUND'), N(1)), [
            repeat(N(SUB), [IF(hitSomething(), [cy(N(1)), change('TMP', N(1)), call(P.hit)])])
          ]),
          IF(hitSomething(), [
            set('HIT_NAME', V('TMP2')),
            cy(neg(V('TMP'))),
            set('HIT', V('TMP2')),
            ...backOffX(),
            ...when(INT_ON, [set('WALL', mul(N(3), sign(A('dx'))))]),
            IF(gt(abs(V('VX')), N(BOUNCE_TH)), [set('VX', neg(mul(V('VX'), V('BOUNCE'))))], [set('VX', N(0))]),
            stopThis()
          ], [change('Q', V('TMP'))])
        ], [
          // 地面の上を歩いているときは、下り坂にすいつく
          IF(and(eq(V('GROUND'), N(1)), not(gt(V('VY'), N(0)))), [
            set('TMP', N(0)),
            until(or(hitSomething(), gt(V('TMP'), N(SUB - 1))), [cy(N(-1)), change('TMP', N(1)), call(P.hit)]),
            IF(hitSomething(), [cy(N(1)), change('Q', sub(N(1), V('TMP')))], [cy(V('TMP'))])
          ])
        ])
      ])
    ]);

    // たてに動く：着地したら「地面」、はねかえりで上向きに
    def(P.moveY, [
      set('GROUND', N(0)),
      ...when(INT_ON, [set('BELOW', N(0))]),
      repeat(steps(A('dy')), [
        cy(div(A('dy'), steps(A('dy')))),
        call(P.hit),
        IF(hitSomething(), [
          IF(gt(abs(V('VY')), N(BOUNCE_TH)), [set('HIT_NAME', V('HIT'))]),
          set('TMP2', V('HIT')),
          set('TMP', N(0)),
          until(or(not(eq(V('HIT'), V('TMP2'))), gt(V('TMP'), N(7))), [cy(neg(sign(A('dy')))), change('TMP', N(1)), call(P.hit)]),
          IF(gt(abs(V('VY')), N(BOUNCE_TH)), [set('VY', neg(mul(V('VY'), V('BOUNCE'))))], [set('VY', N(0))]),
          IF(and(lt(A('dy'), N(0)), lt(V('VY'), N(1))), [set('GROUND', N(1))]),
          stopThis()
        ])
      ]),
      // 重力が小さいときも、1ピクセル下に地面があれば「地面」
      IF(not(gt(V('VY'), N(0))), [
        cy(N(-1)), call(P.hit),
        IF(hitSomething(), [set('GROUND', N(1))]),
        cy(N(1))
      ])
    ]);

    // めりこみを なおす：かべ・坂・地面にめりこんでいたら（自分のスクリプトで動かしたときなど）、
    //  5ピクセルまでは上へ（坂や段差をのぼる）、だめなら横の近いほうへ12ピクセルまで出す
    //  それでも出られないとき（ステージの上や横のはしに、絵が大きくはみ出しているときなど）は、その相手を「はまっている」として、
    //  出られるまで当たらないことにする（そのままだと、落ちるたびに押しもどされて、上へ上がっていってしまうため）
    def(P.unstick, [
      set('TMP2', V('STUCK')),
      set('STUCK', T('')),
      call(P.hit),
      IF(noHit(), [stopThis()]),
      // ステージのはしからはみ出しているときは、はしの内がわまで動かす（はしは数字で決まるので、ぴったりもどせる）
      ...when(EDGE_ON, [IF(eq(V('HIT'), T('はし')), edgeClamp(edgeSidesOf(terrain)).concat([call(P.hit), IF(noHit(), [stopThis()])]))]),
      // 前のコマから同じ相手にはまったまま：さがし直さない（軽くするため）
      IF(eq(V('HIT'), V('TMP2')), [set('STUCK', V('HIT')), stopThis()]),
      set('TMP', N(0)),
      // ステージの下のはしは、もう少し上まで出してみる
      set('Q', N(4)),
      IF(eq(V('HIT'), T('はし')), [set('Q', N(30))]),
      until(or(noHit(), gt(V('TMP'), V('Q'))), [cy(N(1)), change('TMP', N(1)), call(P.hit)]),
      IF(noHit(), [stopThis()]),
      cy(neg(V('TMP'))),
      set('TMP', N(0)),
      until(or(noHit(), gt(V('TMP'), N(11))), [
        change('TMP', N(1)),
        cx(V('TMP')), call(P.hit),
        IF(hitSomething(), [cx(mul(N(-2), V('TMP'))), call(P.hit), ...when(INT_ON, [set('WALL', N(3))])], [...when(INT_ON, [set('WALL', N(-3))])]),
        IF(hitSomething(), [cx(V('TMP')), ...when(INT_ON, [set('WALL', N(0))])])
      ]),
      IF(hitSomething(), [set('STUCK', V('HIT'))])
    ]);

    // ねむって いる：動かされた・足もとがなくなった・何かがめりこんだ・のっている相手が起きた、なら起きる
    //  （ねむっていても、ほんの少しだけ動かして「絵が変わった」ことにする。何も動かないと Scratch が同じコマで何度もくり返してしまうため）
    def(P.sleep, [
      IF(not(eq(V('PREV'), where())), [set('SLEEP', N(0)), stopThis()]),
      ...when(INT_ON, [IF(eq(V('GROUND'), N(2)), [
        IF(or(lt(item(below('state')), N(2)), gt(sub(V('TIME'), item(below('time'))), N(FRESH))), [set('SLEEP', N(0)), stopThis()])
      ])]),
      call(P.hit),
      IF(hitSomething(), [set('SLEEP', N(0)), stopThis()]),
      IF(and(eq(V('GROUND'), N(1)), eq(mod(V('SLEEP'), N(3)), N(0))), [
        cy(N(-1)), call(P.hit), cy(N(1)),
        IF(noHit(), [set('SLEEP', N(0)), stopThis()])
      ]),
      cy(N(0)),
      change('SLEEP', N(1)),
      ...when(INT_ON, [IF(eq(item(my('token')), V('TOKEN')), [lrep(N(1), V('TIME')), lrep(my('time'), V('TIME'))], [set('SLEEP', N(0))])])
    ]);

    // 当たりを調べる（地面・かべ・坂など、物理でないもの）：当たっていたら相手の名前、なければ空
    const hitBody = [set('HIT', T(''))];
    terrain.forEach((tg) => {
      let cond, label;
      if (tg.type === 'edge') { cond = edgeCond(tg.sides); label = 'はし'; }
      else { cond = touching(tg.name); label = tg.name; }
      if (!cond) return;
      // はまっている相手（出られなかった相手）は、出られるまで当たらない
      hitBody.push(IF(and(cond, not(eq(V('STUCK'), T(label)))), [set('HIT', T(label)), stopThis()]));
    });
    if (ROTFIX) {
      // 当たり判定が回らない：向きが90度でないときは、調べるあいだだけ「左右のみ」にする（左向きは左右反対のまま）
      def(P.hit, [IF(eq(dirR(), N(90)), [call(P.hitIn)], [rotStyle('left-right'), call(P.hitIn), rotStyle('all around')])]);
      def(P.hitIn, hitBody);
    } else def(P.hit, hitBody);

    // ぶつかりを しらべる：ほかの物理スプライトと形が重なっていたら、はねかえす
    def(P.bodies, [
      set('KB', N(2)),
      repeat(slots(), [
        IF(not(eq(V('KB'), V('BASE'))), [
          // 相手の位置（まだ受け取っていない「ずれ」も入れる）
          set('TMP', sub(add(item(kb('x')), item(kb('cx'))), add(xpos(), V('EOX')))),
          IF(lt(abs(V('TMP')), add(hwMe(), item(kb('hw')))), [
            set('TMP2', sub(add(item(kb('y')), item(kb('cy'))), add(ypos(), V('EOY')))),
            IF(and(lt(abs(V('TMP2')), add(hhMe(), item(kb('hh')))), lt(sub(V('TIME'), item(kb('time'))), N(FRESH))), [
              // 当たる相手か（自分か相手の「当たる相手」に入っていれば当たる）
              IF(or(contains(T(mask || '#'), join(T('|'), join(item(kb('name')), T('|')))), contains(item(kb('mask')), T(myTag))), [
                call(P.overlap),
                IF(gt(V('PEN'), N(0)), [
                  // 相手の上にのっている
                  IF(lt(V('NY'), N(-0.4)), [set('BELOW', V('KB')), IF(eq(V('GROUND'), N(0)), [set('GROUND', N(2))])]),
                  // 重なりを見つけたほうが、両方の分を計算する（相手の分は相手の受け取り欄へ）。
                  //  ただし、自分が地面の上で相手が上にのっているときは、上の相手にまかせる（つみかさねがしずまないように）
                  IF(not(and(gt(V('NY'), N(0.6)), gt(V('GROUND'), N(0)))), [call(P.resolve)])
                ])
              ])
            ])
          ])
        ]),
        change('KB', N(STRIDE))
      ])
    ]);

    // 重なりを はかる：自分と相手（物理_相手の欄）の重なり → 物理_向きx, 物理_向きy（自分から相手への向き）, 物理_めりこみ
    //  物理_一時 ＝ 相手のx − 自分のx、物理_一時2 ＝ 相手のy − 自分のy
    const tieX = (v) => IF(lt(v, N(0)), [set('NX', N(-1))], [IF(gt(v, N(0)), [set('NX', N(1))], [IF(lt(V('BASE'), V('KB')), [set('NX', N(1))], [set('NX', N(-1))])])]);
    const tieY = (v) => IF(lt(v, N(0)), [set('NY', N(-1))], [IF(gt(v, N(0)), [set('NY', N(1))], [IF(lt(V('BASE'), V('KB')), [set('NY', N(1))], [set('NY', N(-1))])])]);
    def(P.overlap, [
      IF(and(eq(V('SHAPE'), N(1)), eq(item(kb('shape')), N(1))), [
        // まる と まる
        set('Q', fn('sqrt', add(mul(V('TMP'), V('TMP')), mul(V('TMP2'), V('TMP2'))))),
        set('PEN', sub(add(hwMe(), item(kb('hw'))), V('Q'))),
        IF(gt(V('Q'), N(0.0001)), [set('NX', div(V('TMP'), V('Q'))), set('NY', div(V('TMP2'), V('Q')))], [tieX(N(0)), set('NY', N(0))])
      ], [
        IF(and(eq(V('SHAPE'), N(0)), eq(item(kb('shape')), N(0))), [
          // しかく と しかく：重なりの少ない向きにおし出す
          set('Q', sub(add(hwMe(), item(kb('hw'))), abs(V('TMP')))),
          set('PEN', sub(add(hhMe(), item(kb('hh'))), abs(V('TMP2')))),
          IF(lt(V('Q'), V('PEN')), [set('PEN', V('Q')), set('NY', N(0)), tieX(V('TMP'))], [set('NX', N(0)), tieY(V('TMP2'))])
        ], [
          // まる と しかく
          IF(eq(V('SHAPE'), N(1)),
            [call(P.circleBox, [neg(V('TMP')), neg(V('TMP2')), item(kb('hw')), item(kb('hh')), hwMe(), N(-1)])],
            [call(P.circleBox, [V('TMP'), V('TMP2'), hwMe(), hhMe(), item(kb('hw')), N(1)])])
        ])
      ])
    ]);
    // まると しかくの 重なり：しかくの中心から見た まるの中心(px, py)、しかくの はば・たかさの半分、まるの半径
    //  flip=1 なら しかくが自分、-1 なら まるが自分
    const sgnA = (v) => IF(lt(v, N(0)), [set('Q', N(-1))], [set('Q', N(1))]);
    def(P.circleBox, [
      IF(gt(A('px'), A('bw')), [set('NX', sub(A('px'), A('bw')))], [IF(lt(A('px'), neg(A('bw'))), [set('NX', add(A('px'), A('bw')))], [set('NX', N(0))])]),
      IF(gt(A('py'), A('bh')), [set('NY', sub(A('py'), A('bh')))], [IF(lt(A('py'), neg(A('bh'))), [set('NY', add(A('py'), A('bh')))], [set('NY', N(0))])]),
      set('Q', fn('sqrt', add(mul(V('NX'), V('NX')), mul(V('NY'), V('NY'))))),
      IF(gt(V('Q'), N(0.0001)), [
        set('PEN', sub(A('r'), V('Q'))),
        set('NX', div(mul(A('flip'), V('NX')), V('Q'))),
        set('NY', div(mul(A('flip'), V('NY')), V('Q')))
      ], [
        // まるの中心が しかくの中に入っている
        set('PEN', sub(add(A('bh'), A('r')), abs(A('py')))),
        IF(lt(sub(add(A('bw'), A('r')), abs(A('px'))), V('PEN')), [
          set('PEN', sub(add(A('bw'), A('r')), abs(A('px')))), sgnA(A('px')), set('NX', mul(A('flip'), V('Q'))), set('NY', N(0))
        ], [sgnA(A('py')), set('NX', N(0)), set('NY', mul(A('flip'), V('Q')))])
      ])
    ]);

    // はねかえす：ぶつかった向きに、重さに合わせて速さをやりとりする（力積）。めりこんだ分を、重さに合わせてもどす
    //  動きやすさ（重さの逆数）は、よこ(x)とたて(y)で別にする：
    //   かべに当たっているものは、かべの向きには動かない。地面の上にいるものは、下には動かない
    const kbm = (f, e) => lrep(kb(f), add(item(kb(f)), e));
    def(P.resolve, [
      set('AX', div(N(1), V('MASS'))), set('AY', V('AX')),
      set('BX', item(kb('im'))), set('BY', V('BX')),
      // 近づく速さ（相手から見た、ぶつかる向きの速さ。マイナスなら近づいている）
      set('TMP2', add(mul(sub(add(item(kb('vx')), item(kb('rx'))), V('VX')), V('NX')), mul(sub(add(item(kb('vy')), item(kb('ry'))), V('VY')), V('NY')))),
      // ねむっている相手に、そっとふれただけなら動かさない（起こさない）
      IF(and(eq(item(kb('state')), N(2)), and(gt(V('TMP2'), N(-1)), lt(V('PEN'), N(2)))), [set('BX', N(0)), set('BY', N(0))]),
      // 地面（か、ほかのもの）の上にいる相手は、下へは動かない。上にいる相手に押された自分も
      IF(and(lt(V('NY'), N(0)), gt(item(kb('state')), N(0))), [set('BY', N(0))]),
      IF(and(gt(V('NY'), N(0)), gt(V('GROUND'), N(0))), [set('AY', N(0))]),
      // かべに当たっているものは、かべのほうへは動かない
      IF(gt(mul(item(kb('wall')), V('NX')), N(0)), [set('BX', N(0))]),
      IF(gt(mul(V('WALL'), neg(V('NX'))), N(0)), [set('AX', N(0))]),
      // 動かない相手をよこに押しているときは、自分も「その向きにかべがある」ことにする（ならんだときに、次々に伝わる）
      IF(and(eq(V('BX'), N(0)), gt(abs(V('NX')), N(0.7))), [set('WALL', mul(N(3), sign(V('NX'))))]),
      // ぶつかる向きの動きやすさの合計
      set('K', add(mul(add(V('AX'), V('BX')), mul(V('NX'), V('NX'))), mul(add(V('AY'), V('BY')), mul(V('NY'), V('NY'))))),
      IF(lt(V('K'), N(0.0001)), [stopThis()]),
      IF(lt(V('TMP2'), N(0)), [
        IF(lt(V('TMP2'), N(-BOUNCE_TH)), [set('HIT_NAME', item(kb('name')))]),
        // 力積 J = −(1+e)・近づく速さ ÷ 動きやすさの合計。e＝はねかえり（小さい衝突ははねない）
        set('TMP2', div(mul(neg(add(N(1), mul(V('BOUNCE'), lt(V('TMP2'), N(-BOUNCE_TH))))), V('TMP2')), V('K'))),
        change('VX', neg(mul(mul(V('TMP2'), V('AX')), V('NX')))),
        change('VY', neg(mul(mul(V('TMP2'), V('AY')), V('NY')))),
        IF(gt(add(V('BX'), V('BY')), N(0)), [kbm('rx', mul(mul(V('TMP2'), V('BX')), V('NX'))), kbm('ry', mul(mul(V('TMP2'), V('BY')), V('NY')))]),
        // まさつ：ふれている面にそった速さのちがいを小さくする（強さは すべりやすさ で決まり、押す力 × まさつの係数 まで）
        //  まるは転がって回るので、まさつの効きが 1/3 になる（円板の回転のしにくさ）
        set('Q', mul(add(mul(add(V('AX'), V('BX')), mul(V('NY'), V('NY'))), mul(add(V('AY'), V('BY')), mul(V('NX'), V('NX')))), add(N(1), mul(N(2), eq(V('SHAPE'), N(1)))))),
        IF(and(lt(V('MU'), N(1)), gt(V('Q'), N(0.0001))), [
          set('VT', div(add(mul(sub(add(item(kb('vx')), item(kb('rx'))), V('VX')), neg(V('NY'))), mul(sub(add(item(kb('vy')), item(kb('ry'))), V('VY')), V('NX'))), V('Q'))),
          IF(gt(abs(V('VT')), mul(sub(N(1), V('MU')), V('TMP2'))), [set('VT', mul(sign(V('VT')), mul(sub(N(1), V('MU')), V('TMP2'))))]),
          change('VX', neg(mul(mul(V('VT'), V('AX')), V('NY')))),
          change('VY', mul(mul(V('VT'), V('AY')), V('NX'))),
          IF(gt(add(V('BX'), V('BY')), N(0)), [kbm('rx', mul(mul(V('VT'), V('BX')), V('NY'))), kbm('ry', neg(mul(mul(V('VT'), V('BY')), V('NX'))))])
        ])
      ]),
      // めりこんだ分をもどす
      IF(gt(V('PEN'), N(SLOP)), [
        set('TMP2', div(mul(sub(V('PEN'), N(SLOP)), N(CORR)), V('K'))),
        cx(neg(mul(mul(V('TMP2'), V('AX')), V('NX')))),
        cy(neg(mul(mul(V('TMP2'), V('AY')), V('NY')))),
        IF(gt(add(V('BX'), V('BY')), N(0)), [kbm('cx', mul(mul(V('TMP2'), V('BX')), V('NX'))), kbm('cy', mul(mul(V('TMP2'), V('BY')), V('NY')))])
      ])
    ]);

    // 坂をさぐる：向きの方へ4ピクセル動かして、地面が何ピクセル下（または上）か → 物理_一時
    def(P.probe, [
      cx(mul(A('向き'), N(4))),
      set('TMP', N(0)),
      call(P.hit),
      IF(hitSomething(), [
        until(or(noHit(), lt(V('TMP'), N(-5))), [cy(N(1)), change('TMP', N(-1)), call(P.hit)]),
        // のぼりきれない高さは坂ではなく、かべ（坂の計算に入れない）
        IF(hitSomething(), [cy(V('TMP')), set('TMP', N(0))], [cy(V('TMP'))])
      ], [
        until(or(hitSomething(), gt(V('TMP'), N(5))), [cy(N(-1)), change('TMP', N(1)), call(P.hit)]),
        cy(V('TMP')),
        change('TMP', N(-1))
      ]),
      cx(neg(mul(A('向き'), N(4))))
    ]);

    // 回してみる（しかくのとき）：角度だけ回したとき、地面にぴったりつくには上下にどれだけ動けばよいか → 物理_一時
    //  2以上＝めりこむ（その向きには回れない）、-2以下＝下に落ちられる（重心が下がる）、そのあいだ＝高さがほぼ同じ
    def(P.tryTurn, [
      turnR(A('角度')),
      set('TMP', N(0)),
      call(P.hit),
      IF(hitSomething(), [
        until(or(noHit(), gt(V('TMP'), N(2))), [cy(N(1)), change('TMP', N(1)), call(P.hit)])
      ], [
        until(or(hitSomething(), lt(V('TMP'), N(-2))), [cy(N(-1)), change('TMP', N(-1)), call(P.hit)])
      ]),
      cy(neg(V('TMP'))),
      turnL(A('角度'))
    ]);

    // 回る：まるは転がる（すべらずに転がる）。しかくは地面の上で、少し回してみて、かたむいて落ちられるならたおれる
    const tip = () => div(mul(V('G'), N(57.3)), mul(N(2), add(hwMe(), N(0.001))));
    const lvl = (k) => lt(abs(V(k)), N(1.5));
    const down = (k) => lt(V(k), N(-1.5));
    def(P.rotate, [
      IF(eq(V('SHAPE'), N(1)), [
        // 地面やほかのものの上では、じっさいに動いた分だけ転がる（すべらずに転がる）
        IF(gt(V('GROUND'), N(0)), [set('W', div(mul(sub(xpos(), V('X0')), N(57.3)), add(hwMe(), N(0.001))))], [set('W', mul(V('W'), N(0.98)))])
      ], HROT ? [
        IF(eq(V('GROUND'), N(1)), [
          call(P.tryTurn, [N(10)]),
          set('TMP2', V('TMP')),
          call(P.tryTurn, [N(-10)]),
          IF(and(down('TMP2'), not(down('TMP'))), [change('W', tip())], [
            IF(and(down('TMP'), not(down('TMP2'))), [change('W', neg(tip()))], [
              IF(and(down('TMP'), down('TMP2')), [
                // 角で立っている：回っている向き（なければ動いている向き）へたおれる
                change('W', mul(sign(add(add(V('W'), mul(V('VX'), N(0.1))), N(0.001))), tip()))
              ], [
                // 片方だけ高さが変わらないときは、そちらへ少しずつ回って落ち着く。両方めりこむなら止まる
                IF(and(lvl('TMP2'), not(lvl('TMP'))), [set('W', N(1))], [IF(and(lvl('TMP'), not(lvl('TMP2'))), [set('W', N(-1))], [set('W', N(0))])])
              ])
            ])
          ])
        ], [IF(eq(V('GROUND'), N(2)), [set('W', mul(V('W'), N(0.8)))], [set('W', mul(V('W'), N(0.98)))])])
      ] : [
        // 当たり判定が回らないときは、しかくは角からたおれない（「物理で回す」の回転だけ、だんだん止まる）
        IF(gt(V('GROUND'), N(0)), [set('W', mul(V('W'), N(0.8)))], [set('W', mul(V('W'), N(0.98)))])
      ]),
      IF(gt(V('W'), N(WMAX)), [set('W', N(WMAX))]),
      IF(lt(V('W'), N(-WMAX)), [set('W', N(-WMAX))]),
      IF(lt(abs(V('W')), N(0.05)), [set('W', N(0)), stopThis()]),
      turnR(V('W')),
      // しかくが回ってめりこんだら、少し上にずらす。だめなら回るのをやめる（まるは形が変わらないので調べない）
      ...when(HROT, [IF(eq(V('SHAPE'), N(0)), [
        call(P.hit),
        IF(hitSomething(), [
          set('TMP', N(0)),
          until(or(noHit(), gt(V('TMP'), N(5))), [cy(N(1)), change('TMP', N(1)), call(P.hit)]),
          IF(hitSomething(), [cy(neg(V('TMP'))), turnL(V('W')), set('W', N(0))])
        ])
      ])])
    ]);

    // とうろく：みんなのリストに自分の欄を作る（使われていない欄があれば使う）
    def(P.register, [
      set('TIME', nowSec()),
      IF(or(eq(llen(), N(0)), gt(sub(V('TIME'), item(N(1))), N(0.3))), [lclear(), ladd(V('TIME'))]),
      set('BASE', N(0)),
      set('KB', N(2)),
      repeat(slots(), [
        IF(and(eq(V('BASE'), N(0)), gt(sub(V('TIME'), item(kb('time'))), N(0.5))), [set('BASE', V('KB'))]),
        change('KB', N(STRIDE))
      ]),
      IF(eq(V('BASE'), N(0)), [set('BASE', add(llen(), N(1))), repeat(N(STRIDE), [ladd(N(0))])]),
      set('TOKEN', rand(N(1), N(999999999))),
      lrep(my('rx'), N(0)), lrep(my('ry'), N(0)), lrep(my('cx'), N(0)), lrep(my('cy'), N(0)),
      lrep(my('token'), V('TOKEN')), lrep(my('name'), T(opts.spriteName)), lrep(my('mask'), T(mask)),
      call(P.report)
    ]);
    // ほうこく：自分の位置・速さ・形をみんなのリストに書く
    def(P.report, [
      IF(not(eq(item(my('token')), V('TOKEN'))), [call(P.register), stopThis()]),
      lrep(N(1), V('TIME')),
      lrep(my('x'), add(xpos(), V('EOX'))), lrep(my('y'), add(ypos(), V('EOY'))), lrep(my('vx'), V('VX')), lrep(my('vy'), V('VY')),
      IF(eq(V('ON'), N(1)), [lrep(my('im'), div(N(1), V('MASS')))], [lrep(my('im'), N(0))]),
      lrep(my('hw'), hwMe()), lrep(my('hh'), hhMe()), lrep(my('shape'), V('SHAPE')), lrep(my('time'), V('TIME')), lrep(my('wall'), V('WALL')),
      IF(gt(V('SLEEP'), N(SLEEP_AT - 1)), [lrep(my('state'), N(2))], [IF(gt(V('GROUND'), N(0)), [lrep(my('state'), N(1))], [lrep(my('state'), N(0))])])
    ]);

    // リセット：速さなどを0にもどす
    def(P.reset, [
      set('VX', N(0)), set('VY', N(0)), set('GROUND', N(0)), set('SLEEP', N(0)), set('SLOPE', N(0)),
      ...when(ROT_ON, [set('W', N(0))]), ...when(INT_ON, [set('BELOW', N(0))]),
      set('HIT_NAME', T('')), set('ON', N(1)), set('TIME', nowSec()), set('CN', T('')), ...when(INT_ON, [set('EOX', N(0)), set('EOY', N(0))])
    ]);
    // めざめ：しばらく止まっていたあとに使われたら、前の速さを消す。ねむっていたら起こす
    def(P.wake, [
      IF(gt(sub(nowSec(), V('TIME')), N(0.3)), [call(P.reset)]),
      set('TIME', nowSec()),
      set('SLEEP', N(0))
    ]);

    // ---- 自分で使うブロック ----
    def(P.setup, [
      set('G', A('重力')), set('MU', A('すべりやすさ')), set('BOUNCE', A('はねかえり')),
      IF(gt(A('重さ'), N(0)), [set('MASS', A('重さ'))], [set('MASS', N(1))]),
      IF(or(or(eq(A('回転'), T('する')), eq(A('回転'), T('ころがる'))), eq(A('回転'), N(1))),
        [set('ROT', N(1)), rotStyle('all around')], [set('ROT', N(0)), ...when(ROT_ON, [set('W', N(0))])]),
      set('SLEEP', N(0))
    ]);
    // くわしいせってい：形・はば・たかさは「ふつうの当たり判定」（コスチュームごとの設定がないときに使う）
    def(P.setup2, [
      set('AIR', A('空気')),
      IF(or(eq(A('形'), T('まる')), eq(A('形'), N(1))), [set('DS', N(1))], [set('DS', N(0))]),
      IF(gt(A('はば'), N(0)), [set('DW', A('はば'))], [set('DW', N(40))]),
      IF(gt(A('たかさ'), N(0)), [set('DH', A('たかさ'))], [set('DH', N(40))]),
      set('CN', T('')), call(P.pick),
      set('SLEEP', N(0))
    ]);
    // 絵の形をえらぶ：コスチュームの名前ごとの当たり判定（形・はば・たかさ・ずらす x/y）。ないときは、ふつうの当たり判定
    const costumes = (opts.settings && opts.settings.costumes) || {};
    const pickBody = [];
    Object.keys(costumes).forEach((name) => {
      const c = costumes[name] || {};
      pickBody.push(IF(eq(costumeName(), T(name)), [
        set('SHAPE', N(c.shape === 'circle' ? 1 : 0)), set('BW', N(+c.width > 0 ? +c.width : 40)), set('BH', N(+c.height > 0 ? +c.height : 40)),
        set('OX', N(+c.ox || 0)), set('OY', N(+c.oy || 0)), stopThis()
      ]));
    });
    def(P.pick, [set('HROT', N(HROT ? 1 : 0))].concat(pickBody, [set('SHAPE', V('DS')), set('BW', V('DW')), set('BH', V('DH')), set('OX', N(0)), set('OY', N(0))]));
    def(P.jump, [call(P.wake), IF(gt(V('GROUND'), N(0)), [set('VY', A('強さ')), set('GROUND', N(0))])]);
    def(P.setV, [call(P.wake), set('VX', A('x')), set('VY', A('y'))]);
    def(P.push, [call(P.wake), change('VX', A('x')), change('VY', A('y'))]);
    def(P.launch, [call(P.wake), set('VX', mul(A('速さ'), fn('sin', A('向き')))), set('VY', mul(A('速さ'), fn('cos', A('向き'))))]);
    def(P.spin, when(ROT_ON, [call(P.wake), set('W', A('回る速さ'))]));
    def(P.stop, [set('ON', N(0))]);
    def(P.go, [call(P.wake), set('ON', N(1))]);
    return defs;
  }

  function engineScripts(opts) {
    const s = opts.settings || {};
    return [
      { key: 'flag', hat: 'event_whenflagclicked', body: [
        call(P.setup, [N(s.gravity ?? 1), N(s.slip ?? 0.5), N(s.bounce ?? 0.2), N(s.mass ?? 1), T(s.rotate ? 'する' : 'しない')]),
        call(P.setup2, [N(s.air ?? 0), T(s.shape === 'circle' ? 'まる' : 'しかく'), N(s.width ?? 40), N(s.height ?? 40)]),
        call(P.reset),
        forever([call(P.step)])
      ] },
      { key: 'clone', hat: 'control_start_as_clone', body: [...(opts.interact !== false ? [call(P.register)] : []), forever([call(P.step)])] }
    ];
  }

  // ---- 木 → scratch-vm のブロック ----
  //  opts: { spriteName, targets, settings, varId(name)→id, listId(name)→id, idPrefix, only: ['hit', ...], argIds: {proccode: [ids]} }
  function compile(opts) {
    const varId = opts.varId;
    const listId = opts.listId || ((nm) => varId(nm));
    const blocks = [];
    let n = 0;
    const salt = opts.salt || Math.random().toString(36).slice(2, 7);
    const uid = () => (opts.idPrefix || 'phys') + '_' + salt + '_' + (++n).toString(36);
    const procInfo = {};
    Object.keys(P).forEach((key) => {
      const p = P[key];
      const fixed = opts.argIds && opts.argIds[p.code];
      procInfo[p.code] = { ids: fixed && fixed.length === p.args.length ? fixed : p.args.map(() => uid()), names: p.args };
    });

    function mk(b) { blocks.push(b); return b; }
    function shadow(opcode, field, value, parent) {
      const id = uid();
      mk({ id, opcode, next: null, parent, inputs: {}, fields: { [field]: { name: field, value: String(value) } }, shadow: true, topLevel: false });
      return id;
    }
    function input(parent, name, e, kind) {
      const shType = kind === 'text' ? ['text', 'TEXT'] : kind === 'whole' ? ['math_whole_number', 'NUM'] : kind === 'int' ? ['math_integer', 'NUM'] : ['math_number', 'NUM'];
      if (kind === 'bool') {
        parent.inputs[name] = { name, block: expr(e, parent), shadow: null };
        return;
      }
      if (e.k === 'num' || e.k === 'text') {
        const sid = shadow(shType[0], shType[1], e.v, parent.id);
        parent.inputs[name] = { name, block: sid, shadow: sid };
        return;
      }
      const sid = shadow(shType[0], shType[1], kind === 'text' ? '' : '0', parent.id);
      parent.inputs[name] = { name, block: expr(e, parent), shadow: sid };
    }
    function block(opcode, parentId, extra) {
      return mk(Object.assign({ id: uid(), opcode, next: null, parent: parentId || null, inputs: {}, fields: {}, shadow: false, topLevel: false }, extra || {}));
    }
    const varField = (name) => ({ name: 'VARIABLE', value: name, id: varId(name), variableType: '' });
    const listField = () => ({ name: 'LIST', value: LIST, id: listId(LIST), variableType: 'list' });
    function expr(e, parent) {
      const pid = parent ? parent.id : null;
      switch (e.k) {
        case 'var': { const b = block('data_variable', pid); b.fields.VARIABLE = varField(e.name); return b.id; }
        case 'arg': { const b = block('argument_reporter_string_number', pid); b.fields.VALUE = { name: 'VALUE', value: e.name }; return b.id; }
        case 'op': {
          const b = block(e.opcode, pid);
          if (['operator_and', 'operator_or'].includes(e.opcode)) { input(b, 'OPERAND1', e.a, 'bool'); input(b, 'OPERAND2', e.b, 'bool'); }
          else if (['operator_lt', 'operator_gt', 'operator_equals'].includes(e.opcode)) { input(b, 'OPERAND1', e.a, 'text'); input(b, 'OPERAND2', e.b, 'text'); }
          else { input(b, 'NUM1', e.a, 'num'); input(b, 'NUM2', e.b, 'num'); }
          return b.id;
        }
        case 'not': { const b = block('operator_not', pid); input(b, 'OPERAND', e.a, 'bool'); return b.id; }
        case 'mathop': { const b = block('operator_mathop', pid); b.fields.OPERATOR = { name: 'OPERATOR', value: e.name }; input(b, 'NUM', e.a, 'num'); return b.id; }
        case 'rand': { const b = block('operator_random', pid); input(b, 'FROM', e.a, 'num'); input(b, 'TO', e.b, 'num'); return b.id; }
        case 'days': return block('sensing_dayssince2000', pid).id;
        case 'xpos': return block('motion_xposition', pid).id;
        case 'ypos': return block('motion_yposition', pid).id;
        case 'dir': return block('motion_direction', pid).id;
        case 'costume': { const b = block('looks_costumenumbername', pid); b.fields.NUMBER_NAME = { name: 'NUMBER_NAME', value: 'name' }; return b.id; }
        case 'size': return block('looks_size', pid).id;
        case 'litem': { const b = block('data_itemoflist', pid); b.fields.LIST = listField(); input(b, 'INDEX', e.idx, 'int'); return b.id; }
        case 'llen': { const b = block('data_lengthoflist', pid); b.fields.LIST = listField(); return b.id; }
        case 'join': { const b = block('operator_join', pid); input(b, 'STRING1', e.a, 'text'); input(b, 'STRING2', e.b, 'text'); return b.id; }
        case 'contains': { const b = block('operator_contains', pid); input(b, 'STRING1', e.a, 'text'); input(b, 'STRING2', e.b, 'text'); return b.id; }
        case 'touching': {
          const b = block('sensing_touchingobject', pid);
          const sid = shadow('sensing_touchingobjectmenu', 'TOUCHINGOBJECTMENU', e.menu || '_mouse_', b.id);
          b.inputs.TOUCHINGOBJECTMENU = { name: 'TOUCHINGOBJECTMENU', block: e.expr ? expr(e.expr, b) : sid, shadow: sid };
          return b.id;
        }
        default: throw new Error('unknown expr ' + e.k);
      }
    }
    function stmts(list, parentId) {
      let first = null, prev = null;
      list.forEach((st) => {
        const b = stmt(st, prev ? prev.id : parentId);
        if (!first) first = b;
        if (prev) prev.next = b.id;
        prev = b;
      });
      return first;
    }
    function subStack(b, name, list) {
      const first = list && list.length ? stmts(list, b.id) : null;
      b.inputs[name] = { name, block: first ? first.id : null, shadow: null };
    }
    function procCall(p, args, pid) {
      const info = procInfo[p.code];
      const b = block('procedures_call', pid, { mutation: { tagName: 'mutation', children: [], proccode: p.code, argumentids: JSON.stringify(info.ids), warp: p.user ? 'false' : 'true' } });
      (args || []).forEach((a, i) => input(b, info.ids[i], a, 'text'));
      return b;
    }
    function stmt(st, pid) {
      switch (st.s) {
        case 'set': { const b = block('data_setvariableto', pid); b.fields.VARIABLE = varField(st.name); input(b, 'VALUE', st.e, 'text'); return b; }
        case 'change': { const b = block('data_changevariableby', pid); b.fields.VARIABLE = varField(st.name); input(b, 'VALUE', st.e, 'num'); return b; }
        case 'cx': { const b = block('motion_changexby', pid); input(b, 'DX', st.e, 'num'); return b; }
        case 'cy': { const b = block('motion_changeyby', pid); input(b, 'DY', st.e, 'num'); return b; }
        case 'turnR': { const b = block('motion_turnright', pid); input(b, 'DEGREES', st.e, 'num'); return b; }
        case 'turnL': { const b = block('motion_turnleft', pid); input(b, 'DEGREES', st.e, 'num'); return b; }
        case 'rotstyle': { const b = block('motion_setrotationstyle', pid); b.fields.STYLE = { name: 'STYLE', value: st.v }; return b; }
        case 'ladd': { const b = block('data_addtolist', pid); b.fields.LIST = listField(); input(b, 'ITEM', st.e, 'text'); return b; }
        case 'lclear': { const b = block('data_deletealloflist', pid); b.fields.LIST = listField(); return b; }
        case 'lrep': { const b = block('data_replaceitemoflist', pid); b.fields.LIST = listField(); input(b, 'INDEX', st.idx, 'int'); input(b, 'ITEM', st.e, 'text'); return b; }
        case 'if': {
          const b = block(st.els ? 'control_if_else' : 'control_if', pid);
          input(b, 'CONDITION', st.c, 'bool');
          subStack(b, 'SUBSTACK', st.body);
          if (st.els) subStack(b, 'SUBSTACK2', st.els);
          return b;
        }
        case 'repeat': { const b = block('control_repeat', pid); input(b, 'TIMES', st.n, 'whole'); subStack(b, 'SUBSTACK', st.body); return b; }
        case 'until': { const b = block('control_repeat_until', pid); input(b, 'CONDITION', st.c, 'bool'); subStack(b, 'SUBSTACK', st.body); return b; }
        case 'forever': { const b = block('control_forever', pid); subStack(b, 'SUBSTACK', st.body); return b; }
        case 'call': return procCall(st.p, st.args, pid);
        case 'stop': return block('control_stop', pid, { fields: { STOP_OPTION: { name: 'STOP_OPTION', value: 'this script' } }, mutation: { tagName: 'mutation', children: [], hasnext: 'false' } });
        default: throw new Error('unknown stmt ' + st.s);
      }
    }

    const tops = [];
    const topInfo = [];
    const only = opts.only ? new Set(opts.only) : null;
    engineDefs(opts).forEach((d) => {
      const key = Object.keys(P).find((k) => P[k] === d.p);
      if (only && !only.has(key)) return;
      const info = procInfo[d.p.code];
      const defB = block('procedures_definition', null);
      const proto = mk({ id: uid(), opcode: 'procedures_prototype', next: null, parent: defB.id, inputs: {}, fields: {}, shadow: true, topLevel: false,
        mutation: { tagName: 'mutation', children: [], proccode: d.p.code, argumentids: JSON.stringify(info.ids), argumentnames: JSON.stringify(info.names), argumentdefaults: JSON.stringify(info.names.map(() => '')), warp: d.warp ? 'true' : 'false' } });
      info.names.forEach((nm, i) => {
        const ar = mk({ id: uid(), opcode: 'argument_reporter_string_number', next: null, parent: proto.id, inputs: {}, fields: { VALUE: { name: 'VALUE', value: nm } }, shadow: true, topLevel: false });
        proto.inputs[info.ids[i]] = { name: info.ids[i], block: ar.id, shadow: ar.id };
      });
      defB.inputs.custom_block = { name: 'custom_block', block: proto.id, shadow: proto.id };
      const first = d.body.length ? stmts(d.body, defB.id) : null;
      if (first) defB.next = first.id;
      defB.topLevel = true;
      tops.push(defB.id);
      topInfo.push({ id: defB.id, kind: 'def', key, code: d.p.code });
    });
    engineScripts(opts).forEach((sc) => {
      if (only && !only.has(sc.key)) return;
      const hat = block(sc.hat, null);
      const first = stmts(sc.body, hat.id);
      hat.next = first.id;
      hat.topLevel = true;
      tops.push(hat.id);
      topInfo.push({ id: hat.id, kind: 'script', key: sc.key });
    });
    let y = opts.y || 0;
    topInfo.forEach((t) => { const b = blocks.find((x) => x.id === t.id); b.x = opts.x || 0; b.y = y; y += 300; });
    // 使っている変数だけを返す（エディターの変数の一覧を、なるべく少なくするため）
    const used = new Set();
    let usesList = false;
    blocks.forEach((b) => { if (b.fields.VARIABLE) used.add(b.fields.VARIABLE.value); if (b.fields.LIST) usesList = true; });
    const split = splitTargets(opts);
    return { blocks, tops, topInfo, vars: Object.values(VARS).filter((v) => used.has(v)), allVars: Object.values(VARS), list: usesList ? LIST : null, procInfo, mask: split.mask, terrain: split.terrain };
  }

  const api = { VERSION: 2, EDGE, VARS, LIST, STRIDE, F, P, PUBLIC, LEGACY, RENAMED, PUBLIC_VARS: Object.values(RENAMED), compile, SUB, SLEEP_AT, splitTargets };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.BaiPhysics = api;
})(typeof window !== 'undefined' ? window : globalThis);
