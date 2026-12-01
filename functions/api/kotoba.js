// ことばでおえかき（POST /api/kotoba）
//  - 順番に1人が「説明する人」になる。説明する人だけに見本の図（丸・四角・三角・線）が見える
//  - 説明する人は文字で説明を送る（描く人からの質問はなし）。ほかの人は説明だけを見て、それぞれ自分のキャンバスに描く
//  - 時間切れか全員が「できた」で結果発表：見本とかさねて、にている度（0〜100）を出す
//  - 得点：描いた人はにている度、説明した人はみんなのにている度の平均
//  - 結果発表のときに、AIが説明のよかった点とコツを教える
import { party, fail } from '../../lib/party.js';
import { cleanStrokes, makeTarget, describeTarget, similarity } from '../../lib/sketch.js';
import { askJSON } from '../../lib/ai.js';

const READY = 4000;
const GRACE = 2500;
const RESULT_MS = 30000;
const MAX_LINE = 80;
const MAX_LINES = 40;

function beginRound(st, round, seconds, now) {
  st.round = round;
  st.explainer = st.order[round - 1];
  st.target = makeTarget(2 + ((round - 1) % 3));
  st.stage = 'play';
  st.startAt = now + READY;
  st.endAt = st.startAt + seconds * 1000;
  st.nextAt = 0;
  st.results = null;
  st.explainerPts = 0;
  st.feedback = null;
  st.fbLock = 0;
  return st;
}

// 終わったラウンドを、ふり返り用に残す（絵そのものは pt_subs にある）
function archive(st) {
  if (!st.results || !st.round) return;
  st.hist = (st.hist || []).filter((h) => h.round !== st.round);
  st.hist.push({ round: st.round, explainer: st.explainer, target: st.target, results: st.results, avg: st.explainerPts, feedback: st.feedback || null });
}

async function drawers(ctx) {
  const st = ctx.room.state;
  return (await ctx.active()).filter((p) => p.uid !== st.explainer);
}

export const onRequestPost = party({
  game: 'kotoba',
  minPlayers: 2,
  settings: (b) => ({ seconds: [90, 120, 180].includes(Number(b.seconds)) ? Number(b.seconds) : 120 }),
  async start(ctx, act) {
    const order = act.map((p) => p.uid);
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    return beginRound({ order }, 1, ctx.room.settings.seconds, Date.now());
  },
  // とちゅうから入った人も、説明する順番の最後に入る
  async onJoin(ctx) {
    if (ctx.observer) return;
    await ctx.update((r) => { if (r.state.order.includes(ctx.s.id)) return false; r.state.order.push(ctx.s.id); });
  },
  onEnd(r) { if (r.state.stage === 'result') archive(r.state); r.state.stage = 'done'; },
  async advance(ctx) {
    const st = ctx.room.state;
    const now = Date.now();
    if (st.stage === 'play') {
      if (now < st.startAt) return;
      const ds = await drawers(ctx);
      const subs = (await ctx.subs(st.round, 0, 'draw')).filter((x) => ds.some((d) => d.uid === x.uid));
      const done = subs.filter((x) => x.data.done).length;
      if (!(now >= st.endAt + GRACE || (ds.length && done >= ds.length))) return;
      const results = ds.map((d) => {
        const sub = subs.find((x) => x.uid === d.uid);
        return { uid: d.uid, score: similarity(st.target, sub ? sub.data.strokes : []) };
      });
      const avg = results.length ? Math.round(results.reduce((a, x) => a + x.score, 0) / results.length) : 0;
      await ctx.update((r, fx) => {
        if (r.state.stage !== 'play' || r.state.round !== st.round) return false;
        r.state.stage = 'result';
        r.state.results = results;
        r.state.explainerPts = avg;
        r.state.nextAt = now + RESULT_MS;
        fx.push(async () => {
          for (const x of results) await ctx.addScore(x.uid, x.score);
          await ctx.addScore(st.explainer, avg);
        });
      });
    } else if (st.stage === 'result' && now >= st.nextAt) {
      await ctx.update((r) => {
        if (r.state.stage !== 'result' || r.state.round !== st.round) return false;
        archive(r.state);
        if (r.state.round >= r.state.order.length) { r.phase = 'ended'; r.state.stage = 'done'; return; }
        beginRound(r.state, r.state.round + 1, r.settings.seconds, now);
      });
    }
  },
  async view(ctx) {
    const st = ctx.room.state;
    const uid = ctx.s.id;
    const players = await ctx.players();
    const isExplainer = uid === st.explainer;
    const ds = players.filter((p) => !(ctx.room.host_id === p.uid && !ctx.room.host_plays) && p.uid !== st.explainer);
    const subs = await ctx.subs(st.round, 0, 'draw');
    const mine = subs.find((x) => x.uid === uid);
    const showTarget = isExplainer || ctx.observer || st.stage !== 'play' || ctx.room.phase === 'ended';
    const out = {
      round: st.round, rounds: st.order.length, stage: st.stage, startAt: st.startAt, endAt: st.endAt, nextAt: st.nextAt,
      explainer: ctx.nameOf(st.explainer), isExplainer, isDrawer: !isExplainer && !ctx.observer,
      target: showTarget ? st.target : null,
      lines: (await ctx.logs(st.round, 'line')).map((x) => ({ text: x.text, at: x.at })),
      drawers: ds.map((p) => ({ name: p.name, done: !!(subs.find((x) => x.uid === p.uid) || { data: {} }).data.done })),
      mine: st.stage === 'play' && mine ? mine.data : null
    };
    if (ctx.room.phase === 'ended') out.history = (st.hist || []).map((h) => ({ round: h.round, explainer: ctx.nameOf(h.explainer), avg: h.avg }));
    if (st.results && ctx.room.phase !== 'ended') {
      out.results = st.results.map((x) => {
        const sub = subs.find((y) => y.uid === x.uid);
        return { name: ctx.nameOf(x.uid), me: x.uid === uid, score: x.score, strokes: sub ? sub.data.strokes : [] };
      }).sort((a, b) => b.score - a.score);
      out.explainerPts = st.explainerPts;
      out.feedback = st.feedback;
    }
    return out;
  },
  actions: {
    // 説明を1行送る（説明する人だけ）
    async line(ctx) {
      const st = ctx.room.state;
      const now = Date.now();
      if (ctx.room.phase !== 'playing' || st.stage !== 'play') return fail('いまは説明できません');
      if (ctx.s.id !== st.explainer) return fail('説明できるのは、説明する人だけです');
      if (now < st.startAt - 500 || now > st.endAt) return fail('いまは説明できません');
      const text = String(ctx.b.text || '').replace(/\s+/g, ' ').trim().slice(0, MAX_LINE);
      if (!text) return fail('説明を書いてね');
      if ((await ctx.logs(st.round, 'line')).length >= MAX_LINES) return fail('説明は' + MAX_LINES + '行までです');
      await ctx.log(st.round, 'line', text);
    },
    // 描いた絵を送る（とちゅうの保存も、「できた」も）
    async draw(ctx) {
      const st = ctx.room.state;
      if (ctx.room.phase !== 'playing' || st.stage !== 'play') return fail('いまは描けません');
      if (ctx.s.id === st.explainer || ctx.observer) return fail('説明する人は描けません');
      if (Date.now() > st.endAt + GRACE) return fail('時間が終わりました');
      await ctx.put(st.round, 0, 'draw', { strokes: cleanStrokes(ctx.b.strokes), done: !!ctx.b.done });
      if (ctx.b.done) await ctx.advance();
      return { saved: true };
    },
    // 結果発表のときのAIのアドバイス（最初に頼んだ人の通信でだけ作る）
    async feedback(ctx) {
      const st = ctx.room.state;
      if (st.stage !== 'result' || st.feedback) return;
      const now = Date.now();
      const got = await ctx.update((r) => { if (r.state.stage !== 'result' || r.state.round !== st.round || r.state.feedback || (r.state.fbLock && now - r.state.fbLock < 25000)) return false; r.state.fbLock = now; });
      if (!got) return;
      const lines = (await ctx.logs(st.round, 'line')).map((x, i) => (i + 1) + '. ' + x.text).join('\n') || '（説明なし）';
      const scores = (st.results || []).map((x) => x.score);
      const best = scores.length ? Math.max(...scores) : 0;
      let text;
      try {
        const r = await askJSON(ctx.env, {
          name: 'advice',
          schema: { type: 'object', properties: { good: { type: 'string' }, tip: { type: 'string' } }, required: ['good', 'tip'] },
          example: '{"good":"…","tip":"…"}',
          maxTokens: 600,
          system: 'あなたは小学生〜中学生のプログラミング教室の先生です。「ことばでおえかき」というゲームで、説明する人が見本の図を文字だけで説明し、ほかの人はその説明だけを見て絵を描きました（質問はできません）。コンピューターに命令するときと同じで、あいまいさのない説明が大切です。\n説明のよかった点（good）と、もっと伝わるようにするコツ（tip）を、それぞれ40〜70文字くらいのやさしい言葉で書いてください。実際の説明の言葉を引用して具体的に。けなさない。',
          user: `見本の図：${describeTarget(st.target)}\n\n説明：\n${lines}\n\nみんなのにている度：平均${st.explainerPts}点（いちばん高い人${best}点）`
        });
        text = { good: String(r.good || '').slice(0, 140), tip: String(r.tip || '').slice(0, 140) };
      } catch (e) {
        text = { good: '最後まで説明できたね！', tip: '「どこに（上・下・左・右）」「どれくらいの大きさ」「何色」を、1つずつ順番に伝えるともっと伝わるよ。' };
      }
      await ctx.update((r) => { if (r.state.round !== st.round || r.state.feedback) return false; r.state.feedback = text; const h = (r.state.hist || []).find((x) => x.round === st.round); if (h) h.feedback = text; });
    },
    // ふり返り：1つのラウンドの見本・説明・みんなの絵
    async gallery(ctx) {
      const st = ctx.room.state;
      const n = Number(ctx.b.round);
      const h = (st.hist || []).find((x) => x.round === n);
      if (!h) return fail('その回のふり返りはまだありません');
      await ctx.players();
      const subs = await ctx.subs(n, 0, 'draw');
      return {
        gal: {
          round: n, explainer: ctx.nameOf(h.explainer), target: h.target, avg: h.avg, feedback: h.feedback,
          lines: (await ctx.logs(n, 'line')).map((x) => x.text),
          results: h.results.map((x) => ({ name: ctx.nameOf(x.uid), me: x.uid === ctx.s.id, score: x.score, strokes: ((subs.find((y) => y.uid === x.uid) || {}).data || {}).strokes || [] })).sort((a, b) => b.score - a.score)
        }
      };
    },
    // 先生：説明の時間を終わらせる／結果発表を早めに次へ
    async next(ctx) {
      if (!ctx.isHost) return fail('先生だけが使えます', 403);
      const st = ctx.room.state;
      const now = Date.now();
      await ctx.update((r) => {
        if (r.state.round !== st.round) return false;
        if (r.state.stage === 'play') r.state.endAt = now - GRACE - 1;
        else if (r.state.stage === 'result') r.state.nextAt = now;
        else return false;
      });
      await ctx.advance();
    }
  }
});
