// ワードウルフ（POST /api/wolf）… 話し合いは声で（画面には自分のことば・タイマー・投票だけ）
//  - みんなにことばが配られる。少数派（ウルフ）だけ、にているけれど少しちがうことば
//  - 自分がウルフかどうかはわからない。話し合って、ウルフを見つけて投票する
//  - いちばん票が多い人がウルフなら、ウルフは最後に多数派のことばを当てるチャンス（当たれば逆転）
//  - 同じ票数のときは、その人たちだけでもう一度投票。それでも決まらなければウルフの勝ち
import { party, fail, shuffle } from '../../lib/party.js';
import { normWord } from './umigame.js';
import { check } from './oekaki.js';
import { askJSON } from '../../lib/ai.js';
import { wolfGame } from '../../lib/afterplay.js';

const READY = 5000;
const VOTE_MS = 60000;
const CHANCE_MS = 45000;
const GRACE = 1500;
export const PAIRS = [
  // 食べ物・飲み物
  ['うどん', 'そば'], ['ラーメン', 'うどん'], ['カレー', 'シチュー'], ['パン', 'ごはん'], ['ケーキ', 'プリン'], ['たこやき', 'おこのみやき'],
  ['ハンバーガー', 'サンドイッチ'], ['りんご', 'なし'], ['いちご', 'さくらんぼ'], ['かき', 'みかん'], ['コーヒー', 'こうちゃ'], ['ぎゅうにゅう', 'ヨーグルト'],
  ['おにぎり', 'おすし'], ['ぎょうざ', 'しゅうまい'], ['からあげ', 'とんかつ'], ['アイスクリーム', 'かきごおり'], ['チョコレート', 'クッキー'], ['ポテトチップス', 'ポップコーン'],
  ['スイカ', 'メロン'], ['バナナ', 'パイナップル'], ['みそしる', 'スープ'], ['ピザ', 'グラタン'], ['ドーナツ', 'ホットケーキ'], ['ジュース', 'サイダー'],
  ['たまごやき', 'めだまやき'], ['やきそば', 'スパゲッティ'], ['だいこん', 'にんじん'], ['トマト', 'きゅうり'],
  // 動物・生き物
  ['いぬ', 'ねこ'], ['ペンギン', 'アザラシ'], ['パンダ', 'コアラ'], ['かぶとむし', 'くわがた'], ['ライオン', 'トラ'], ['うさぎ', 'ハムスター'],
  ['イルカ', 'クジラ'], ['ぞう', 'キリン'], ['カエル', 'カメ'], ['ちょうちょ', 'トンボ'], ['ニワトリ', 'アヒル'], ['さる', 'ゴリラ'], ['きんぎょ', 'メダカ'], ['ヘビ', 'トカゲ'],
  // 乗り物
  ['しんかんせん', 'ひこうき'], ['バス', 'タクシー'], ['じてんしゃ', 'いちりんしゃ'], ['でんしゃ', 'ちかてつ'], ['ふね', 'ボート'], ['パトカー', 'きゅうきゅうしゃ'],
  ['トラック', 'ダンプカー'], ['ヘリコプター', 'ドローン'],
  // 学校・道具
  ['えんぴつ', 'ボールペン'], ['けしゴム', 'しゅうせいテープ'], ['ランドセル', 'リュック'], ['ノート', 'メモちょう'], ['じょうぎ', 'コンパス'], ['こくばん', 'ホワイトボード'],
  ['クレヨン', 'いろえんぴつ'], ['はさみ', 'カッター'], ['のり', 'セロハンテープ'], ['たいいくかん', 'こうてい'], ['ほけんしつ', 'しょくいんしつ'], ['きゅうしょく', 'おべんとう'],
  // 家の中
  ['せんぷうき', 'エアコン'], ['ほうき', 'そうじき'], ['テレビ', 'パソコン'], ['スマホ', 'タブレット'], ['まくら', 'クッション'], ['ふとん', 'ベッド'],
  ['れいぞうこ', 'れいとうこ'], ['シャワー', 'おふろ'], ['はブラシ', 'くし'], ['かさ', 'レインコート'], ['くつ', 'サンダル'], ['ぼうし', 'ヘルメット'],
  ['とけい', 'カレンダー'], ['でんしレンジ', 'オーブン'],
  // 場所
  ['うみ', 'プール'], ['としょかん', 'ほんや'], ['ゆうえんち', 'どうぶつえん'], ['すいぞくかん', 'どうぶつえん'], ['コンビニ', 'スーパー'], ['こうえん', 'にわ'],
  ['びょういん', 'くすりや'], ['えき', 'くうこう'], ['やま', 'おか'], ['かわ', 'みずうみ'], ['えいがかん', 'げきじょう'], ['じんじゃ', 'おてら'],
  // スポーツ・遊び・行事
  ['サッカー', 'バスケットボール'], ['やきゅう', 'ソフトボール'], ['テニス', 'たっきゅう'], ['すいえい', 'マラソン'], ['トランプ', 'かるた'], ['おにごっこ', 'かくれんぼ'],
  ['すべりだい', 'ブランコ'], ['なわとび', 'てつぼう'], ['うんどうかい', 'えんそく'], ['おしょうがつ', 'クリスマス'], ['なつやすみ', 'ふゆやすみ'], ['はなび', 'たきび'],
  ['たんじょうび', 'クリスマス'], ['ハロウィン', 'せつぶん'], ['ピアノ', 'ギター'], ['カラオケ', 'ダンス'], ['ゲーム', 'まんが'],
  // 自然・天気
  ['ゆき', 'あめ'], ['たいよう', 'つき'], ['にじ', 'かみなり'], ['さくら', 'うめ'], ['ひまわり', 'チューリップ'], ['なつ', 'ふゆ'], ['あさ', 'よる']
].map(([a, b]) => [{ word: a, reading: normWord(a) }, { word: b, reading: normWord(b) }]);

// AIに頼むときは、毎回ちがうなかまを指定する（同じペアばかりにならないように）
const CATEGORIES = ['食べ物', '飲み物', 'おかし', '動物', '海の生き物', '虫', '乗り物', '学校にあるもの', '文房具', '家の中にあるもの', '台所の道具', '町の場所', '遊び', 'スポーツ', '年中行事', '季節', '天気・自然', '楽器', '服・身につけるもの', '仕事'];

// 最近出たことば（部屋をまたいで覚えておく）
async function recentWords(D) {
  if (!D) return [];
  await D.prepare('CREATE TABLE IF NOT EXISTS wf_used (word TEXT PRIMARY KEY, at INTEGER)').run();
  return (await D.prepare('SELECT word FROM wf_used ORDER BY at DESC LIMIT 80').all()).results.map((r) => r.word);
}
async function rememberWords(D, words) {
  if (!D) return;
  const now = Date.now();
  await D.batch(words.map((w) => D.prepare('INSERT OR REPLACE INTO wf_used (word, at) VALUES (?, ?)').bind(w, now)));
  await D.prepare('DELETE FROM wf_used WHERE word NOT IN (SELECT word FROM wf_used ORDER BY at DESC LIMIT 80)').run();
}

export async function pickPair(env, used, rnd = Math.random) {
  const fresh = PAIRS.filter((p) => !used.includes(p[0].word) && !used.includes(p[1].word));
  const fromList = () => { const list = fresh.length ? fresh : PAIRS; return list[Math.floor(rnd() * list.length)]; };
  // 半分は用意したペアから、半分はAIに作ってもらう
  if (rnd() < 0.5) return fromList();
  try {
    const cat = CATEGORIES[Math.floor(rnd() * CATEGORIES.length)];
    const r = await askJSON(env, {
      name: 'pairs',
      schema: { type: 'object', properties: { pairs: { type: 'array', items: { type: 'object', properties: { a: { type: 'object', properties: { word: { type: 'string' }, reading: { type: 'string' } }, required: ['word', 'reading'] }, b: { type: 'object', properties: { word: { type: 'string' }, reading: { type: 'string' } }, required: ['word', 'reading'] } }, required: ['a', 'b'] } } }, required: ['pairs'] },
      example: '{"pairs":[{"a":{"word":"うどん","reading":"うどん"},"b":{"word":"そば","reading":"そば"}}]}',
      maxTokens: 700,
      system: 'あなたは小学生〜中学生向け「ワードウルフ」の出題係です。同じ仲間で、にているけれど少しちがう2つのことば（名詞）のペアを作ります。\n- どちらも小学生が知っていて、説明しあうと「同じかも？」と思うくらいにている\n- 人の名前・商品名・こわい言葉はなし\n- reading はひらがなの読み',
      user: `「${cat}」のなかまで、ことばのペアを5つ作ってください。よくある組み合わせにかたよらず、いろいろ考えてください。${used.length ? '\n次のことばは使わないで：' + used.slice(0, 40).join('、') : ''}`
    });
    const okW = (x) => x.word && /^[ぁ-ゖー]{1,12}$/.test(x.reading);
    const cands = (Array.isArray(r.pairs) ? r.pairs : []).map((p) => [
      { word: String((p.a && p.a.word) || '').trim().slice(0, 16), reading: normWord(p.a && p.a.reading) },
      { word: String((p.b && p.b.word) || '').trim().slice(0, 16), reading: normWord(p.b && p.b.reading) }
    ]).filter(([a, b]) => okW(a) && okW(b) && a.reading !== b.reading && !used.includes(a.word) && !used.includes(b.word));
    if (cands.length) return cands[Math.floor(rnd() * cands.length)];
  } catch (e) { /* 用意したペアへ */ }
  return fromList();
}

async function newGame(ctx, act, prev) {
  const recent = await recentWords(ctx.D).catch(() => []);
  const used = [...new Set(((prev && prev.used) || []).concat(recent))];
  const pair = shuffle((await pickPair(ctx.env, used)).slice());
  await rememberWords(ctx.D, [pair[0].word, pair[1].word]).catch(() => {});
  const n = act.length;
  const want = Math.min(Number(ctx.room.settings.wolves) || 1, Math.max(1, Math.floor((n - 1) / 2)));
  const ids = act.map((p) => p.uid);
  const wolves = shuffle(ids.slice()).slice(0, want);
  const now = Date.now();
  return {
    game: ((prev && prev.game) || 0) + 1, order: ids, majority: pair[0], minority: pair[1], wolves,
    stage: 'talk', startAt: now + READY, endAt: now + READY + ctx.room.settings.talkSec * 1000,
    votes: {}, candidates: null, revote: false, out: null, guess: null, winner: null,
    used: used.concat([pair[0].word, pair[1].word]).slice(-40)
  };
}
const wordOf = (st, uid) => (st.wolves.includes(uid) ? st.minority : st.order.includes(uid) ? st.majority : null);

// 票を数える
export function tally(order, votes, candidates) {
  const count = {};
  for (const u of order) if (votes[u] && (!candidates || candidates.includes(votes[u]))) count[votes[u]] = (count[votes[u]] || 0) + 1;
  const max = Math.max(0, ...Object.values(count));
  const top = max ? Object.keys(count).filter((u) => count[u] === max) : [];
  return { count, top };
}

export const onRequestPost = party({
  game: 'wolf',
  minPlayers: 3,
  settings: (b) => ({ talkSec: [120, 180, 300].includes(Number(b.talkSec)) ? Number(b.talkSec) : 180, wolves: Number(b.wolves) === 2 ? 2 : 1 }),
  async start(ctx, act) { return newGame(ctx, act, null); },
  onEnd(r) { if (r.state.stage !== 'result') r.state.stage = 'done'; },
  async advance(ctx) {
    const st = ctx.room.state;
    const now = Date.now();
    if (st.stage === 'talk' && now >= st.endAt) {
      await ctx.update((r) => { if (r.state.stage !== 'talk' || r.state.game !== st.game) return false; r.state.stage = 'vote'; r.state.endAt = now + VOTE_MS; });
    } else if (st.stage === 'vote') {
      const voted = st.order.filter((u) => st.votes[u]).length;
      if (now >= st.endAt + GRACE || voted >= st.order.length) await closeVote(ctx);
    } else if (st.stage === 'chance' && now >= st.endAt + GRACE) {
      await finish(ctx, '');
    }
  },
  async view(ctx) {
    const st = ctx.room.state;
    const uid = ctx.s.id;
    const reveal = st.stage === 'result' || ctx.room.phase === 'ended';
    const mine = wordOf(st, uid);
    const pid = (u) => ctx.pidOf(u);
    await ctx.players();
    const out = {
      game: st.game, stage: st.stage, startAt: st.startAt, endAt: st.endAt, revote: !!st.revote,
      inGame: st.order.includes(uid), myWord: mine ? mine.word : null, wolvesN: st.wolves.length,
      people: st.order.map((u) => ({ pid: pid(u), name: ctx.nameOf(u), me: u === uid, voted: !!st.votes[u], candidate: !st.candidates || st.candidates.includes(u) })),
      myVote: st.votes[uid] ? pid(st.votes[uid]) : null
    };
    if (ctx.observer || reveal) {
      out.majority = st.majority.word;
      out.minority = st.minority.word;
      out.wolves = st.wolves.map(pid);
    }
    if (st.out) { out.out = pid(st.out); out.outName = ctx.nameOf(st.out); out.amOut = st.out === uid; }
    if (reveal) {
      out.votes = st.order.filter((u) => st.lastVotes && st.lastVotes[u]).map((u) => ({ from: ctx.nameOf(u), to: ctx.nameOf(st.lastVotes[u]) }));
      out.winner = st.winner;
      out.guess = st.guess;
      out.why = st.why;
      out.iWon = !!st.winner && st.order.includes(uid) && (st.winner === 'wolf') === st.wolves.includes(uid);
    }
    return out;
  },
  actions: {
    async vote(ctx) {
      const st = ctx.room.state;
      if (ctx.room.phase !== 'playing' || st.stage !== 'vote') return fail('いまは投票できません');
      if (!st.order.includes(ctx.s.id)) return fail('このゲームには参加していません');
      const to = await ctx.uidOfPid(String(ctx.b.pid || ''));
      if (!to || !st.order.includes(to)) return fail('その人には投票できません');
      if (to === ctx.s.id) return fail('自分には投票できません');
      if (st.candidates && !st.candidates.includes(to)) return fail('決選投票は、同じ票数の人の中から選んでね');
      await ctx.update((r) => { if (r.state.stage !== 'vote' || r.state.game !== st.game) return false; r.state.votes[ctx.s.id] = to; });
      await ctx.advance();
    },
    // 投票されたウルフの最後のチャンス
    async guess(ctx) {
      const st = ctx.room.state;
      if (ctx.room.phase !== 'playing' || st.stage !== 'chance') return fail('いまは答えられません');
      if (ctx.s.id !== st.out) return fail('答えられるのは、投票で選ばれたウルフだけです');
      const text = String(ctx.b.text || '').normalize('NFKC').trim().slice(0, 20);
      if (!text) return fail('ことばを書いてね');
      await finish(ctx, text);
    },
    // 先生：話し合いを終える／投票をしめきる
    async next(ctx) {
      if (!ctx.isHost) return fail('先生だけが使えます', 403);
      const st = ctx.room.state;
      const now = Date.now();
      if (st.stage === 'talk') { await ctx.update((r) => { if (r.state.stage !== 'talk') return false; r.state.stage = 'vote'; r.state.endAt = now + VOTE_MS; }); return; }
      if (st.stage === 'vote') { await closeVote(ctx); return; }
      if (st.stage === 'chance') { await finish(ctx, ''); }
    },
    // 先生：次のゲーム（点数はそのまま）
    async nextgame(ctx) {
      if (!ctx.isHost) return fail('先生だけが使えます', 403);
      if (ctx.room.state.stage !== 'result') return fail('結果が出てから次のゲームにしてね');
      const act = await ctx.active();
      if (act.length < 3) return fail('3人以上そろってからにしてね');
      const st = await newGame(ctx, act, ctx.room.state);
      await ctx.update((r) => { if (r.state.stage !== 'result') return false; r.state = st; });
    }
  }
});

async function closeVote(ctx) {
  const st = ctx.room.state;
  const { top } = tally(st.order, st.votes, st.candidates);
  await ctx.update((r, fx) => {
    const s = r.state;
    if (s.stage !== 'vote' || s.game !== st.game) return false;
    s.lastVotes = Object.assign({}, s.votes);
    if (top.length === 1) {
      s.out = top[0];
      if (s.wolves.includes(top[0])) { s.stage = 'chance'; s.endAt = Date.now() + CHANCE_MS; return; }
      return settle(s, 'wolf', 'ウルフではない人が選ばれました', fx, ctx);
    }
    if (top.length > 1 && !s.revote) {
      s.revote = true; s.candidates = top; s.votes = {}; s.endAt = Date.now() + VOTE_MS;
      return;
    }
    return settle(s, 'wolf', top.length ? '同じ票数で決まりませんでした' : 'だれも投票しませんでした', fx, ctx);
  });
}
function settle(s, winner, why, fx, ctx) {
  s.stage = 'result';
  s.winner = winner;
  s.why = why;
  const winners = s.order.filter((u) => (winner === 'wolf') === s.wolves.includes(u));
  fx.push(async () => {
    for (const u of winners) await ctx.addScore(u, 1);
    await wolfGame(ctx.D, ctx.room, s, await ctx.players());
  });
}
async function finish(ctx, text) {
  const st = ctx.room.state;
  let correct = false;
  if (text) {
    correct = check(st.majority, text) === 'correct';
    if (!correct) {
      try {
        const r = await Promise.race([askJSON(ctx.env, {
          name: 'wolfguess',
          schema: { type: 'object', properties: { correct: { type: 'boolean' } }, required: ['correct'] },
          example: '{"correct":true}',
          maxTokens: 100,
          system: 'ことば当ての判定です。正しいことばと、プレイヤーの答えが同じものを指していれば correct: true（書き方・言い方のちがいはOK。にているだけの別のものはNG）。',
          user: `正しいことば：${st.majority.word}（${st.majority.reading}）\nプレイヤーの答え：${text}`
        }), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 8000))]);
        correct = !!(r && r.correct === true);
      } catch (e) { /* AIなしの判定のまま */ }
    }
  }
  await ctx.update((r, fx) => {
    const s = r.state;
    if (s.stage !== 'chance' || s.game !== st.game) return false;
    s.guess = text;
    if (correct) settle(s, 'wolf', 'ウルフが多数派のことばを当てて逆転！', fx, ctx);
    else settle(s, 'village', text ? 'ウルフは多数派のことばを当てられませんでした' : 'ウルフは答えられませんでした', fx, ctx);
  });
}
