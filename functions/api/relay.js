// 絵と文の伝言ゲーム（POST /api/relay）… Gartic Phone 風
//  - 全員が最初の文を書く → となりの人がその文を絵に → 次の人がその絵を文に → …を人数ぶんくり返す
//  - 前の人の作品だけを見て、次の人に伝える。最後に「どう変わったか」をみんなで見る（発表会）
//  - 本（book）は人数ぶん。本 b のステップ s をうけもつのは order[(b + s) % 人数]
import { party, fail, shuffle, run } from '../../lib/party.js';
import { cleanStrokes } from '../../lib/sketch.js';
import { askJSON } from '../../lib/ai.js';

const READY = 3000;
const NEXT_READY = 2500;
const FIRST_WRITE = 60;
const WRITE = 45;
const GRACE = 2500;
const MAX_TEXT = 40;
const MAX_IDEAS = 3;
const IDEAS = [
  '宇宙で ラーメンを 食べる ねこ', '雨の日に おどる かさ', '空を とぶ 図書館', 'バナナで 電話する おじいさん', '海の中で サッカーする たこ',
  'ロボットが おにぎりを にぎる', '雪だるまが 夏休みに 日焼けする', 'ペンギンが 電車の 運転手', 'ドラゴンが 歯医者で 泣いている', '巨大な プリンに のぼる 山登り',
  'カメが スケートボードで 金メダル', '月で もちつきを する うさぎ', 'くじらの 上に ある 小さな 町', 'えんぴつが 先生の 教室', '時計が ねぼうして あわてる',
  'ひまわりが サングラスを かける', 'おばけが 自動販売機で ジュースを 買う', 'ねこが 回転ずしの 店長', 'トマトが 赤くなるのを はずかしがる', '恐竜が 公園の すべり台で あそぶ'
];

const kindOf = (s) => (s % 2 === 0 ? 'write' : 'draw');
const secOf = (st, s) => (s === 0 ? FIRST_WRITE : kindOf(s) === 'write' ? WRITE : st.drawSec);
const bookOf = (st, uid, s) => { const i = st.order.indexOf(uid); return i < 0 ? -1 : (i - s + st.order.length * 2) % st.order.length; };
const ownerOf = (st, b, s) => st.order[(b + s) % st.order.length];

function beginStep(st, s, now, ready) {
  st.step = s;
  st.stage = 'play';
  st.startAt = now + ready;
  st.endAt = st.startAt + secOf(st, s) * 1000;
  return st;
}
function cleanText(t) { return String(t || '').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT); }

export const onRequestPost = party({
  game: 'relay',
  minPlayers: 3,
  settings: (b) => ({ drawSec: [60, 90, 120].includes(Number(b.drawSec)) ? Number(b.drawSec) : 90 }),
  async start(ctx, act) {
    const st = { order: shuffle(act.map((p) => p.uid)), drawSec: ctx.room.settings.drawSec };
    st.steps = st.order.length;
    return beginStep(st, 0, Date.now(), READY);
  },
  onEnd(r) { r.state.stage = 'done'; },
  async advance(ctx) {
    const st = ctx.room.state;
    const now = Date.now();
    if (st.stage !== 'play' || now < st.startAt) return;
    const subs = await ctx.subs(0, st.step, 'entry');
    const done = st.order.filter((u) => subs.some((x) => x.uid === u && x.data.done)).length;
    if (!(now >= st.endAt + GRACE || done >= st.order.length)) return;
    const s = st.step;
    // 出さなかった人のぶんは空にしておく（先に入れてから進める。あとから出したものは上書きしない）
    for (const u of st.order) {
      if (subs.some((x) => x.uid === u)) continue;
      const b = bookOf(st, u, s);
      const data = kindOf(s) === 'write' ? { book: b, text: '', done: true, empty: true } : { book: b, strokes: [], done: true, empty: true };
      await run(ctx.D, 'INSERT OR IGNORE INTO pt_subs (rid, round, step, uid, kind, data, at) VALUES (?, 0, ?, ?, ?, ?, ?)', ctx.room.rid, s, u, 'entry', JSON.stringify(data), now);
    }
    await ctx.update((r) => {
      if (r.state.stage !== 'play' || r.state.step !== s) return false;
      if (s + 1 < r.state.steps) beginStep(r.state, s + 1, now, NEXT_READY);
      else { r.state.stage = 'show'; r.state.show = { book: 0, idx: 0 }; }
    });
  },
  async view(ctx) {
    const st = ctx.room.state;
    const uid = ctx.s.id;
    const inGame = st.order.includes(uid);
    const out = {
      stage: st.stage, step: st.step, steps: st.steps, kind: kindOf(st.step), startAt: st.startAt, endAt: st.endAt, inGame,
      show: st.show || null, books: st.order.map((u) => ctx.nameOf(u))
    };
    if (st.stage === 'play') {
      const subs = await ctx.subs(0, st.step, 'entry');
      out.status = st.order.map((u) => ({ name: ctx.nameOf(u), done: subs.some((x) => x.uid === u && x.data.done) }));
      if (inGame) {
        const mine = subs.find((x) => x.uid === uid);
        out.mine = mine ? mine.data : null;
        // 前の人の作品（もう持っているときは送らない）
        if (st.step > 0 && String(ctx.b.have) !== String(st.step)) {
          const b = bookOf(st, uid, st.step);
          const prev = (await ctx.subs(0, st.step - 1, 'entry')).find((x) => x.uid === ownerOf(st, b, st.step - 1));
          out.prev = prev ? { text: prev.data.text, strokes: prev.data.strokes, empty: !!prev.data.empty } : { empty: true };
        }
      }
      out.ideasLeft = MAX_IDEAS - (await ctx.logs(0, 'idea')).filter((x) => x.uid === uid).length;
    }
    return out;
  },
  actions: {
    // 作品を出す（とちゅうの保存も、「できた」も）
    async submit(ctx) {
      const st = ctx.room.state;
      if (ctx.room.phase !== 'playing' || st.stage !== 'play') return fail('いまは出せません');
      if (!st.order.includes(ctx.s.id)) return fail('このゲームには参加していません（見るだけ）');
      if (Date.now() > st.endAt + GRACE) return fail('時間が終わりました');
      if (ctx.b.step != null && Number(ctx.b.step) !== st.step) return fail('時間が終わりました。次のお題に進んだよ');
      const b = bookOf(st, ctx.s.id, st.step);
      const done = !!ctx.b.done;
      if (kindOf(st.step) === 'write') {
        const text = cleanText(ctx.b.text);
        if (done && !text) return fail('文を書いてね');
        await ctx.put(0, st.step, 'entry', { book: b, text, done });
      } else {
        await ctx.put(0, st.step, 'entry', { book: b, strokes: cleanStrokes(ctx.b.strokes), done });
      }
      if (done) await ctx.advance();
      return { saved: true };
    },
    // 最初の文のアイデア（AI。だめなときは用意した文から）
    async idea(ctx) {
      const st = ctx.room.state;
      if (st.stage !== 'play' || st.step !== 0) return fail('アイデアは最初の文のときだけ');
      const used = (await ctx.logs(0, 'idea')).filter((x) => x.uid === ctx.s.id).length;
      if (used >= MAX_IDEAS) return fail('アイデアは' + MAX_IDEAS + '回までです。自分で考えてみよう！');
      await ctx.log(0, 'idea', '');
      let ideas = [];
      try {
        const r = await askJSON(ctx.env, {
          name: 'ideas',
          schema: { type: 'object', properties: { ideas: { type: 'array', items: { type: 'string' } } }, required: ['ideas'] },
          example: '{"ideas":["宇宙で ラーメンを 食べる ねこ"]}',
          maxTokens: 400,
          system: '小学生〜中学生の「絵と文の伝言ゲーム」で、最初に書くお題の文のアイデアを出します。絵に描けて、ちょっとおもしろい、ありえない場面の短い文（12〜25文字くらい）を3つ。こわい・きたない・人を傷つける内容はなし。',
          user: '3つ考えてください。（乱数:' + Math.floor(Math.random() * 100000) + '）'
        });
        ideas = (Array.isArray(r.ideas) ? r.ideas : []).map(cleanText).filter(Boolean).slice(0, 3);
      } catch (e) { ideas = []; }
      if (ideas.length < 3) ideas = ideas.concat(shuffle(IDEAS.slice())).slice(0, 3);
      return { ideas };
    },
    // 1冊の本（発表会・ふり返り用）
    async book(ctx) {
      const st = ctx.room.state;
      const b = Number(ctx.b.book);
      const open = ctx.room.phase === 'ended' || (st.stage === 'show' && st.show && b <= st.show.book);
      if (!open || !(b >= 0 && b < st.order.length)) return fail('まだ見られません');
      await ctx.players();
      const all = await ctx.subsAll(0, 'entry');
      const entries = [];
      for (let s = 0; s < st.steps; s++) {
        const u = ownerOf(st, b, s);
        const x = all.find((y) => y.step === s && y.uid === u);
        entries.push({ kind: kindOf(s), name: ctx.nameOf(u), text: x ? x.data.text || '' : '', strokes: x ? x.data.strokes || [] : [], empty: !x || !!x.data.empty });
      }
      return { bookData: { book: b, owner: ctx.nameOf(st.order[b]), entries } };
    },
    // 発表会を進める・もどす（先生）
    async shownext(ctx) {
      if (!ctx.isHost) return fail('先生だけが使えます', 403);
      await ctx.update((r) => {
        if (r.state.stage !== 'show') return false;
        const sh = r.state.show;
        if (sh.idx < r.state.steps - 1) sh.idx++;
        else if (sh.book < r.state.order.length - 1) { sh.book++; sh.idx = 0; } else { r.phase = 'ended'; r.state.stage = 'done'; }
      });
    },
    async showprev(ctx) {
      if (!ctx.isHost) return fail('先生だけが使えます', 403);
      await ctx.update((r) => {
        if (r.state.stage !== 'show') return false;
        const sh = r.state.show;
        if (sh.idx > 0) sh.idx--;
        else if (sh.book > 0) { sh.book--; sh.idx = r.state.steps - 1; } else return false;
      });
    },
    // 先生：いまのステップを終わらせる
    async next(ctx) {
      if (!ctx.isHost) return fail('先生だけが使えます', 403);
      const st = ctx.room.state;
      const now = Date.now();
      await ctx.update((r) => { if (r.state.stage !== 'play' || r.state.step !== st.step) return false; r.state.endAt = now - GRACE - 1; if (now < r.state.startAt) r.state.startAt = now - 1; });
      await ctx.advance();
    }
  }
});
