// 物理演算エンジン（Scratch の標準ブロックだけで作る）
//  拡張機能がなくても同じように動くように、すべて「定義ブロック」と変数・リストで作る。
//  compile(opts) は、スプライトに入れるブロック（scratch-vm の実行用の形）を返す。
(function (root) {
  'use strict';

  // ---- 変数（「このスプライトのみ」） ----
  const VARS = {
    G: '物理_重力', MU: '物理_すべりやすさ', BOUNCE: '物理_はねかえり', MASS: '物理_重さ', ROT: '物理_回転', AIR: '物理_空気', R: '物理_半径',
    VX: '物理_速さx', VY: '物理_速さy', W: '物理_回転の速さ', GROUND: '物理_地面', HIT_NAME: '物理_相手', ON: '物理_ON',
    BASE: '物理_わたしの欄', TOKEN: '物理_合言葉', BELOW: '物理_のっている', ROUND: '物理_まるい',
    HIT: '物理_当たり', TIME: '物理_時刻', TMP: '物理_一時', TMP2: '物理_一時2', KB: '物理_相手の欄', PUSHED: '物理_おした'
  };
  // ---- リスト（すべてのスプライト用）：物理スプライトどうしが位置・速さ・重さを知らせ合う ----
  //  1番目：最後に書いた時刻。そのあと1台12こずつ
  const LIST = '物理_みんな';
  const F = { x: 0, y: 1, vx: 2, vy: 3, mass: 4, r: 5, rx: 6, ry: 7, time: 8, ground: 9, token: 10, name: 11 };
  const STRIDE = 12;
  const SUB = 4; // 1回に動かす最大のピクセル（すり抜け防止の小分け）
  const VMAX = 25; // 1コマの最高速度
  const BOUNCE_TH = 2; // これより遅い衝突ははねない（Unity の Bounce Threshold と同じ考え方）
  const WMAX = 15; // 1コマに回る最大の角度
  const FRESH = 0.25; // この秒数より前に書かれた欄は、止まっているとみなす

  // ---- 定義ブロックの名前（中で動くものは名前にすき間を入れて、Python の画面に出さない） ----
  const P = {
    step: { code: '物理_1コマ すすめる', args: [] },
    moveX: { code: '物理_よこに うごく %s', args: ['dx'] },
    moveY: { code: '物理_たてに うごく %s', args: ['dy'] },
    hit: { code: '物理_当たりを しらべる', args: [] },
    probe: { code: '物理_坂を さぐる %s', args: ['向き'] },
    rotate: { code: '物理_回転を すすめる', args: [] },
    tryTurn: { code: '物理_回して みる %s', args: ['角度'] },
    search: { code: '物理_相手を さがす %s %s %s', args: ['名前', 'じく', '向き'] },
    bump: { code: '物理_ぶつかって 押す %s %s %s', args: ['名前', 'じく', '向き'] },
    unoverlap: { code: '物理_重なりを とく', args: [] },
    unstick: { code: '物理_めりこみを なおす', args: [] },
    register: { code: '物理_とうろく する', args: [] },
    report: { code: '物理_ほうこく する', args: [] },
    reset: { code: '物理_リセット する', args: [] },
    wake: { code: '物理_めざめ チェック', args: [] },
    setup: { code: '物理のせってい 重力 %s すべりやすさ %s はねかえり %s 重さ %s 回転 %s', args: ['重力', 'すべりやすさ', 'はねかえり', '重さ', '回転'], user: true },
    setup2: { code: '物理のくわしいせってい 空気 %s 半径 %s', args: ['空気', '半径'], user: true },
    jump: { code: '物理でジャンプ %s', args: ['強さ'], user: true },
    setV: { code: '物理で速さを決める %s %s', args: ['x', 'y'], user: true },
    push: { code: '物理で力をくわえる %s %s', args: ['x', 'y'], user: true },
    launch: { code: '物理で発射する %s %s', args: ['向き', '速さ'], user: true },
    spin: { code: '物理で回す %s', args: ['回る速さ'], user: true },
    stop: { code: '物理をとめる', args: [], user: true },
    go: { code: '物理をうごかす', args: [], user: true }
  };
  const PUBLIC = ['jump', 'setV', 'push', 'launch', 'spin', 'stop', 'go'];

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
  const xpos = () => ({ k: 'xpos' });
  const ypos = () => ({ k: 'ypos' });
  const item = (idx) => ({ k: 'litem', idx });
  const llen = () => ({ k: 'llen' });
  const hitSomething = () => not(eq(V('HIT'), T('')));
  const noHit = () => eq(V('HIT'), T(''));
  // 欄の場所：わたし（物理_わたしの欄）、相手（物理_相手の欄）、足もと（物理_のっている）
  const my = (f) => (F[f] ? add(V('BASE'), N(F[f])) : V('BASE'));
  const kb = (f) => (F[f] ? add(V('KB'), N(F[f])) : V('KB'));
  const below = (f) => (F[f] ? add(V('BELOW'), N(F[f])) : V('BELOW'));
  const slots = () => div(sub(llen(), N(1)), N(STRIDE));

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

  // ---- エンジンの中身 ----
  function engineDefs(opts) {
    // 回転（ROT_ON）と押し合い（INT_ON）は、使うときだけ入れる（ブロックを少なくして、エディターを軽くするため）
    const ROT_ON = opts.rotate !== false;
    const INT_ON = opts.interact !== false;
    const when = (flag, list) => (flag ? list : []);
    const skip = new Set([].concat(ROT_ON ? [] : [P.rotate, P.tryTurn], INT_ON ? [] : [P.search, P.bump, P.unoverlap, P.register, P.report]));
    const defs = [];
    const def = (p, body) => { if (!skip.has(p)) defs.push({ p, body, warp: !p.user }); };
    const steps = (a) => fn('ceiling', div(abs(a), N(SUB)));

    // 1コマ（1/30秒。Scratch のくり返し1回で1コマ）
    def(P.step, [
      set('TIME', nowSec()),
      IF(eq(V('ON'), N(0)), [...when(INT_ON, [call(P.report)]), stopThis()]),
      // ほかの物理スプライトから受けた速さ（押された分）。自分の欄がなくなっていたら、とうろくし直す
      ...when(INT_ON, [IF(eq(item(my('token')), V('TOKEN')), [
        change('VX', item(my('rx'))), change('VY', item(my('ry'))),
        lrep(my('rx'), N(0)), lrep(my('ry'), N(0))
      ], [call(P.register)])]),
      // 自分のスクリプトで「x座標を〜ずつ変える」などで、かべや坂にめりこんでいたら、なおす
      call(P.unstick),
      // 重力と空気のていこう
      change('VY', neg(V('G'))),
      IF(not(eq(V('AIR'), N(0))), [
        set('VX', mul(V('VX'), sub(N(1), V('AIR')))),
        set('VY', mul(V('VY'), sub(N(1), V('AIR'))))
      ]),
      // 坂とまさつ（地面の上のとき）
      IF(eq(V('GROUND'), N(1)), [
        call(P.probe, [N(1)]),
        set('TMP2', V('TMP')),
        call(P.probe, [N(-1)]),
        set('TMP2', sub(V('TMP2'), V('TMP'))),
        set('TMP', fn('atan', div(abs(V('TMP2')), N(8)))),
        IF(not(eq(V('TMP2'), N(0))), [
          // 坂にそって引っぱられる（転がる玉は 5/7）
          change('VX', ROT_ON
            ? mul(mul(mul(sign(V('TMP2')), V('G')), mul(fn('sin', V('TMP')), fn('cos', V('TMP')))), sub(N(1), mul(N(0.29), V('ROUND'))))
            : mul(mul(sign(V('TMP2')), V('G')), mul(fn('sin', V('TMP')), fn('cos', V('TMP')))))
        ]),
        // まさつ（クーロン摩擦。転がる玉は転がり抵抗だけ）
        ...(ROT_ON ? [IF(eq(V('ROUND'), N(1)),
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
      call(P.moveX, [V('VX')]),
      call(P.moveY, [V('VY')]),
      ...when(ROT_ON, [IF(eq(V('ROT'), N(1)), [call(P.rotate)], [set('ROUND', N(0))])]),
      ...when(INT_ON, [call(P.unoverlap), call(P.report)])
    ]);

    // よこに動く：小分けに動いて、当たったら坂をのぼるか、かべ（または物理スプライト）として止まる
    //  めりこんだら、ぶつかった相手からだけ、はなれる（反対がわにあるものに、めりこまないように）
    //  うしろや横でふれているだけの物理スプライトは、じゃまにしない
    const backOffX = () => [
      set('TMP', N(0)),
      until(or(not(eq(V('HIT'), V('TMP2'))), gt(V('TMP'), N(7))), [cx(neg(sign(A('dx')))), change('TMP', N(1)), call(P.hit)])
    ];
    const staticX = [
      // かべや坂：地面の上なら、4ピクセルまでの段差はのぼる
      set('TMP', N(0)),
      IF(eq(V('GROUND'), N(1)), [
        repeat(N(SUB), [IF(hitSomething(), [cy(N(1)), change('TMP', N(1)), call(P.hit)])])
      ]),
      IF(hitSomething(), [
        set('HIT_NAME', V('TMP2')),
        cy(neg(V('TMP'))),
        set('HIT', V('TMP2')),
        ...backOffX(),
        IF(gt(abs(V('VX')), N(BOUNCE_TH)), [set('VX', neg(mul(V('VX'), V('BOUNCE'))))], [set('VX', N(0))]),
        stopThis()
      ])
    ];
    def(P.moveX, [
      repeat(steps(A('dx')), [
        cx(div(A('dx'), steps(A('dx')))),
        call(P.hit),
        IF(hitSomething(), INT_ON ? [
          call(P.bump, [V('HIT'), N(1), sign(A('dx'))]),
          set('TMP2', V('HIT')),
          IF(eq(V('PUSHED'), N(0)), staticX),
          // 前にいる物理スプライト：押し合い（速さのやりとりは「ぶつかる」の中ですんでいる）
          IF(gt(V('PUSHED'), N(0)), [
            set('HIT_NAME', V('TMP2')),
            ...backOffX(),
            stopThis()
          ])
        ] : [set('TMP2', V('HIT')), ...staticX], [
          // 地面の上を歩いているときは、下り坂にすいつく
          IF(and(eq(V('GROUND'), N(1)), not(gt(V('VY'), N(0)))), [
            set('TMP', N(0)),
            until(or(hitSomething(), gt(V('TMP'), N(SUB - 1))), [cy(N(-1)), change('TMP', N(1)), call(P.hit)]),
            IF(hitSomething(), [cy(N(1))], [cy(V('TMP'))])
          ])
        ])
      ])
    ]);

    // たてに動く：着地したら「地面」、はねかえりで上向きに
    const landY = [
      IF(gt(abs(V('VY')), N(BOUNCE_TH)), [set('VY', neg(mul(V('VY'), V('BOUNCE'))))], [set('VY', N(0))]),
      IF(and(lt(A('dy'), N(0)), lt(V('VY'), N(1))), [set('GROUND', N(1))])
    ];
    const backOffY = [
      set('TMP', N(0)),
      until(or(not(eq(V('HIT'), V('TMP2'))), gt(V('TMP'), N(7))), [cy(neg(sign(A('dy')))), change('TMP', N(1)), call(P.hit)])
    ];
    def(P.moveY, [
      set('GROUND', N(0)),
      ...when(INT_ON, [set('BELOW', N(0))]),
      repeat(steps(A('dy')), [
        cy(div(A('dy'), steps(A('dy')))),
        call(P.hit),
        IF(hitSomething(), INT_ON ? [
          call(P.bump, [V('HIT'), N(0), sign(A('dy'))]),
          set('TMP2', V('HIT')),
          IF(gt(V('PUSHED'), N(-1)), [
            IF(gt(abs(V('VY')), N(BOUNCE_TH)), [set('HIT_NAME', V('TMP2'))]),
            ...backOffY,
            // 物理スプライトと大きく重なっているとき（同じ場所にクローンを作ったときなど）は、上にのぼらない（「重なりをとく」で横にはなれる）
            IF(and(gt(V('KB'), N(0)), eq(V('HIT'), V('TMP2'))), [cy(mul(V('TMP'), sign(A('dy'))))]),
            IF(eq(V('PUSHED'), N(0)), landY),
            stopThis()
          ])
        ] : [
          IF(gt(abs(V('VY')), N(BOUNCE_TH)), [set('HIT_NAME', V('HIT'))]),
          set('TMP2', V('HIT')),
          ...backOffY,
          ...landY,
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

    // 重なりをとく：動いたあとも物理スプライトと大きく重なっていたら、横に2ピクセルずつ、はなれる
    def(P.unoverlap, [
      call(P.hit),
      IF(noHit(), [stopThis()]),
      call(P.search, [V('HIT'), N(1), N(0)]),
      IF(lt(V('PUSHED'), N(1)), [stopThis()]),
      set('TMP', sub(xpos(), item(kb('x')))),
      set('TMP2', sub(ypos(), item(kb('y')))),
      IF(lt(add(mul(V('TMP'), V('TMP')), mul(V('TMP2'), V('TMP2'))), mul(N(0.64), mul(add(V('R'), item(kb('r'))), add(V('R'), item(kb('r')))))), [
        IF(eq(V('TMP'), N(0)), [IF(lt(V('BASE'), V('KB')), [set('TMP', N(-1))], [set('TMP', N(1))])]),
        cx(mul(N(2), sign(V('TMP'))))
      ])
    ]);

    // めりこみを なおす：かべ・坂・地面にめりこんでいたら（自分のスクリプトで動かしたときなど）、
    //  5ピクセルまでは上へ（坂や段差をのぼる）、だめなら横の近いほうへ12ピクセルまで出す。物理スプライトとの重なりは「重なりを とく」にまかせる
    def(P.unstick, [
      call(P.hit),
      IF(noHit(), [stopThis()]),
      ...when(INT_ON, [call(P.search, [V('HIT'), N(1), N(0)]), IF(gt(V('PUSHED'), N(0)), [stopThis()])]),
      set('TMP', N(0)),
      until(or(noHit(), gt(V('TMP'), N(4))), [cy(N(1)), change('TMP', N(1)), call(P.hit)]),
      IF(noHit(), [stopThis()]),
      cy(neg(V('TMP'))),
      set('TMP', N(0)),
      until(or(noHit(), gt(V('TMP'), N(11))), [
        change('TMP', N(1)),
        cx(V('TMP')), call(P.hit),
        IF(hitSomething(), [cx(mul(N(-2), V('TMP'))), call(P.hit)]),
        IF(hitSomething(), [cx(V('TMP'))])
      ])
    ]);

    // 当たりを調べる：当たっていたら相手の名前、なければ空
    const hitBody = [set('HIT', T(''))];
    // 調べる順番：動かないもの（地面・かべなど）→ ステージのはし → 物理スプライト → 自分のクローン
    //  （物理スプライトに横からふれていても、地面やかべを見落とさないように）
    const rank = (tg) => (tg.type === 'self' ? 3 : tg.type === 'edge' ? 1 : tg.physics ? 2 : 0);
    (opts.targets || []).slice().sort((a, b) => rank(a) - rank(b)).forEach((tg) => {
      let cond, label;
      if (tg.type === 'edge') { cond = touching('_edge_'); label = 'はし'; }
      else if (tg.type === 'self') { cond = touchingExpr(join(T(opts.spriteName), T(''))); label = opts.spriteName; }
      else { cond = touching(tg.name); label = tg.name; }
      hitBody.push(IF(cond, [set('HIT', T(label)), stopThis()]));
    });
    def(P.hit, hitBody);

    // さがす：名前が同じ物理スプライトの中から、いちばん近いものをさがす → 物理_おした（その欄。いなければ 0）
    //  じく：1＝よこ、0＝たて。向き：1 か -1 なら、その向きにいて動いているものだけ（いないけれど同じ名前のものがいれば -1）、0 なら向きは見ない
    const kX = () => sub(item(kb('x')), xpos());
    const kY = () => sub(item(kb('y')), ypos());
    const along = () => add(mul(kX(), A('じく')), mul(kY(), sub(N(1), A('じく'))));
    const across = () => add(mul(kY(), A('じく')), mul(kX(), sub(N(1), A('じく'))));
    const closer = [set('TMP2', V('TMP')), set('PUSHED', V('KB'))];
    def(P.search, [
      set('PUSHED', N(0)),
      set('TMP2', N(99999)),
      set('KB', N(2)),
      repeat(slots(), [
        IF(and(and(eq(item(kb('name')), A('名前')), not(eq(V('KB'), V('BASE')))), lt(sub(V('TIME'), item(kb('time'))), N(FRESH))), [
          set('TMP', add(abs(kX()), abs(kY()))),
          IF(eq(A('向き'), N(0)), [IF(lt(V('TMP'), V('TMP2')), closer)], [
            IF(gt(item(kb('mass')), N(0)), [
              IF(eq(V('PUSHED'), N(0)), [set('PUSHED', N(-1))]),
              IF(and(and(gt(mul(along(), A('向き')), N(-1)), lt(abs(across()), mul(add(V('R'), item(kb('r'))), N(0.9)))), lt(V('TMP'), V('TMP2'))), closer)
            ])
          ])
        ]),
        change('KB', N(STRIDE))
      ]),
      IF(lt(V('PUSHED'), N(1)), [set('KB', N(0))], [set('KB', V('PUSHED'))])
    ]);

    // ぶつかる：ぶつかった相手が物理スプライトなら、重さに合わせて速さをやりとりする（押し合い）
    //  物理_おした：相手の欄（やりとりした）、0＝物理スプライトではない（かべなど）、-1＝横やうしろでふれているだけ
    def(P.bump, [
      call(P.search, [A('名前'), A('じく'), A('向き')]),
      IF(lt(V('PUSHED'), N(1)), [stopThis()]),
      // 下にいる相手が地面の上にいるなら、動かないものとして着地する（つみかさね）
      IF(and(and(eq(A('じく'), N(0)), lt(A('向き'), N(0))), eq(item(kb('ground')), N(1))), [
        set('BELOW', V('KB')), set('PUSHED', N(0)), stopThis()
      ]),
      // 近づく速さ（相手の速さは、相手がさいごに報告した値）
      set('TMP2', add(mul(sub(V('VX'), item(kb('vx'))), A('じく')), mul(sub(V('VY'), item(kb('vy'))), sub(N(1), A('じく'))))),
      IF(not(gt(mul(V('TMP2'), A('向き')), N(0))), [stopThis()]),
      // 力積 J = (1+e)・近づく速さ ÷ (1/自分の重さ + 1/相手の重さ)。e＝はねかえり（小さい衝突ははねない）
      set('TMP2', div(mul(add(N(1), mul(V('BOUNCE'), gt(abs(V('TMP2')), N(BOUNCE_TH)))), V('TMP2')), add(div(N(1), V('MASS')), div(N(1), item(kb('mass')))))),
      change('VX', neg(mul(div(V('TMP2'), V('MASS')), A('じく')))),
      change('VY', neg(mul(div(V('TMP2'), V('MASS')), sub(N(1), A('じく'))))),
      lrep(kb('rx'), add(item(kb('rx')), mul(div(V('TMP2'), item(kb('mass'))), A('じく')))),
      lrep(kb('ry'), add(item(kb('ry')), mul(div(V('TMP2'), item(kb('mass'))), sub(N(1), A('じく')))))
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

    // 回してみる：角度だけ回したとき、地面にぴったりつくには上下にどれだけ動けばよいか → 物理_一時
    //  2以上＝めりこむ（その向きには回れない）、-2以下＝下に落ちられる（重心が下がる）、そのあいだ＝高さがほぼ同じ
    //  （Scratch は、かたむいた絵の当たり判定が1ピクセルほど太くなるので、1ピクセルより小さい差は見ない）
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

    // 回る：地面の上では、少し回してみて「まるい（転がる）」か「かたむく」かを決める。空中ではそのまま回る
    const tip = () => div(mul(V('G'), N(57.3)), mul(V('R'), N(2)));
    const lvl = (k) => lt(abs(V(k)), N(1.5));
    const down = (k) => lt(V(k), N(-1.5));
    def(P.rotate, [
      IF(eq(V('GROUND'), N(1)), [
        call(P.tryTurn, [N(10)]),
        set('TMP2', V('TMP')),
        call(P.tryTurn, [N(-10)]),
        IF(and(lvl('TMP2'), lvl('TMP')), [
          // まるい：速さに合わせて、すべらずに転がる
          set('ROUND', N(1)),
          set('W', div(mul(V('VX'), N(57.3)), V('R')))
        ], [
          set('ROUND', N(0)),
          IF(and(down('TMP2'), not(down('TMP'))), [change('W', tip())], [
            IF(and(down('TMP'), not(down('TMP2'))), [change('W', neg(tip()))], [
              IF(and(down('TMP'), down('TMP2')), [
                // 角で立っている：回っている向き（なければ動いている向き）へたおれる
                change('W', mul(sign(add(add(V('W'), mul(V('VX'), N(0.1))), N(0.001))), tip()))
              ], [
                // 片方だけ高さが変わらないときは、そちらへ少しずつ回って落ち着く。両方めりこむなら止まる
                IF(lvl('TMP2'), [set('W', N(1))], [IF(lvl('TMP'), [set('W', N(-1))], [set('W', N(0))])])
              ])
            ])
          ])
        ])
      ], [set('W', mul(V('W'), N(0.98)))]),
      IF(gt(V('W'), N(WMAX)), [set('W', N(WMAX))]),
      IF(lt(V('W'), N(-WMAX)), [set('W', N(-WMAX))]),
      IF(lt(abs(V('W')), N(0.05)), [stopThis()]),
      turnR(V('W')),
      call(P.hit),
      IF(hitSomething(), [
        // 回ってめりこんだら、少し上にずらす。だめなら回るのをやめる
        set('TMP', N(0)),
        until(or(noHit(), gt(V('TMP'), N(5))), [cy(N(1)), change('TMP', N(1)), call(P.hit)]),
        IF(hitSomething(), [cy(neg(V('TMP'))), turnL(V('W')), set('W', N(0))])
      ])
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
      lrep(my('rx'), N(0)), lrep(my('ry'), N(0)), lrep(my('token'), V('TOKEN')), lrep(my('name'), T(opts.spriteName)),
      call(P.report)
    ]);
    // ほうこく：自分の位置・速さ・重さをみんなのリストに書く
    def(P.report, [
      IF(not(eq(item(my('token')), V('TOKEN'))), [call(P.register), stopThis()]),
      lrep(N(1), V('TIME')),
      lrep(my('x'), xpos()), lrep(my('y'), ypos()), lrep(my('vx'), V('VX')), lrep(my('vy'), V('VY')),
      IF(eq(V('ON'), N(1)), [lrep(my('mass'), V('MASS'))], [lrep(my('mass'), N(0))]),
      lrep(my('r'), V('R')), lrep(my('time'), V('TIME')), lrep(my('ground'), V('GROUND'))
    ]);

    // リセット：速さなどを0にもどす
    def(P.reset, [
      set('VX', N(0)), set('VY', N(0)), set('GROUND', N(0)),
      ...when(ROT_ON, [set('W', N(0)), set('ROUND', N(0))]), ...when(INT_ON, [set('BELOW', N(0))]),
      set('HIT_NAME', T('')), set('ON', N(1)), set('TIME', nowSec())
    ]);
    // めざめ：しばらく止まっていたあとに使われたら、前の速さを消す
    def(P.wake, [
      IF(gt(sub(nowSec(), V('TIME')), N(0.3)), [call(P.reset)]),
      set('TIME', nowSec())
    ]);

    // ---- 自分で使うブロック ----
    def(P.setup, [
      set('G', A('重力')), set('MU', A('すべりやすさ')), set('BOUNCE', A('はねかえり')),
      IF(gt(A('重さ'), N(0)), [set('MASS', A('重さ'))], [set('MASS', N(1))]),
      IF(or(or(eq(A('回転'), T('する')), eq(A('回転'), T('ころがる'))), eq(A('回転'), N(1))),
        [set('ROT', N(1)), rotStyle('all around')], [set('ROT', N(0)), ...when(ROT_ON, [set('W', N(0))])])
    ]);
    def(P.setup2, [set('AIR', A('空気')), IF(gt(A('半径'), N(0)), [set('R', A('半径'))], [set('R', N(20))])]);
    def(P.jump, [call(P.wake), IF(eq(V('GROUND'), N(1)), [set('VY', A('強さ')), set('GROUND', N(0))])]);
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
        call(P.setup2, [N(s.air ?? 0), N(s.radius ?? 20)]),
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
      procInfo[p.code] = { ids: fixed || p.args.map(() => uid()), names: p.args };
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
        case 'litem': { const b = block('data_itemoflist', pid); b.fields.LIST = listField(); input(b, 'INDEX', e.idx, 'int'); return b.id; }
        case 'llen': { const b = block('data_lengthoflist', pid); b.fields.LIST = listField(); return b.id; }
        case 'join': { const b = block('operator_join', pid); input(b, 'STRING1', e.a, 'text'); input(b, 'STRING2', e.b, 'text'); return b.id; }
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
    return { blocks, tops, topInfo, vars: Object.values(VARS).filter((v) => used.has(v)), allVars: Object.values(VARS), list: usesList ? LIST : null, procInfo };
  }

  const api = { VARS, LIST, STRIDE, F, P, PUBLIC, compile, SUB };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.BaiPhysics = api;
})(typeof window !== 'undefined' ? window : globalThis);
