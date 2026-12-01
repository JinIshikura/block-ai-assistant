// 協力ヒント（POST /api/hint）… Just One 風の協力ゲーム
//  - 順番に1人が「当てる人」。ほかのみんなには答えのことばが見える
//  - みんなは1語だけのヒントを、相談せずに出す → 同じヒントや、答えそのもののヒントは消える
//  - 当てる人は、残ったヒントだけを見て答える。正解するとチームに1点
//  - 「ほかの人と同じにならない、でも伝わる」ことばを考えるゲーム（相手の立場で考える力）
import { party, fail, shuffle } from '../../lib/party.js';
import { normWord } from './umigame.js';
import { ans, check } from './oekaki.js';
import { FALLBACK_TOPICS } from '../../lib/oekaki-topics.js';
import { askJSON } from '../../lib/ai.js';

const READY = 3000;
const CLUE_MS = 60000;
const GUESS_MS = 60000;
const RESULT_MS = 10000;
const GRACE = 1500;
const CHECK_WAIT = 20000;
const MAX_CLUE = 15;

// ---------------------------------------------------------------- お題
async function pickWords(env, count) {
  let list = [];
  try {
    const r = await askJSON(env, {
      name: 'words',
      schema: { type: 'object', properties: { words: { type: 'array', items: { type: 'object', properties: { word: { type: 'string' }, reading: { type: 'string' }, aliases: { type: 'array', items: { type: 'string' } } }, required: ['word', 'reading', 'aliases'] } } }, required: ['words'] },
      example: '{"words":[{"word":"りんご","reading":"りんご","aliases":["リンゴ","林檎"]}]}',
      maxTokens: 1800,
      system: 'あなたは小学生〜中学生向けのことば遊びゲームの出題係です。1語のヒントで当てるゲームのお題を作ります。\n- 小学生が知っている名詞（物・動物・食べ物・場所・乗り物・行事・自然・道具など）。いろいろな種類をまぜる\n- 2〜8文字くらい。人の名前・商品名・むずかしい言葉・こわい言葉は使わない\n- word：ふつうの書き方\n- reading：ひらがなの読み（カタカナ語も ひらがな にする。のばす音は「ー」）\n- aliases：同じものの別の書き方・言い方（漢字・カタカナなど。0〜4個）',
      user: `お題を${count}個作ってください。毎回ちがう組み合わせになるように、思いつきやすいものだけにかたよらないでください。（乱数:${Math.floor(Math.random() * 100000)}）`
    });
    list = Array.isArray(r.words) ? r.words : [];
  } catch (e) { list = []; }
  const seen = new Set();
  const good = [];
  for (const t of list) {
    const reading = normWord(t && t.reading);
    const word = String((t && t.word) || '').trim().slice(0, 20);
    if (!word || !/^[ぁ-ゖー]{2,10}$/.test(reading) || seen.has(reading)) continue;
    seen.add(reading);
    good.push({ word, reading, aliases: (Array.isArray(t.aliases) ? t.aliases : []).map((x) => String(x).slice(0, 20)).slice(0, 6) });
  }
  const fromAi = shuffle(good).slice(0, Math.ceil(count * 0.6));
  const extra = shuffle(FALLBACK_TOPICS.filter((t) => !seen.has(t.reading)));
  return shuffle(fromAi.concat(extra.slice(0, count - fromAi.length))).slice(0, count);
}

// ---------------------------------------------------------------- ヒントのチェック
export function cleanClue(s) {
  return String(s || '').normalize('NFKC').replace(/[\s　]+/g, '').slice(0, MAX_CLUE);
}
// AIなしでわかるチェック：答えそのもの・答えをふくむ／同じヒント
export function localCheck(topic, clues) {
  const targets = [topic.reading, topic.word, ...(topic.aliases || [])].map(ans).filter((t) => t && t.length >= 1);
  const out = clues.map((c) => ({ ok: true, why: '' }));
  clues.forEach((c, i) => {
    const a = ans(c.text);
    if (!a) { out[i] = { ok: false, why: 'からっぽ' }; return; }
    if (targets.some((t) => a === t || (t.length >= 2 && a.includes(t)) || (a.length >= 2 && t.includes(a) && a.length >= t.length - 1))) out[i] = { ok: false, why: '答えに近すぎる' };
  });
  const by = new Map();
  clues.forEach((c, i) => { const a = ans(c.text); if (a) by.set(a, (by.get(a) || []).concat(i)); });
  for (const idx of by.values()) if (idx.length > 1) idx.forEach((i) => { if (out[i].ok) out[i] = { ok: false, why: 'ほかの人と同じ' }; });
  return out;
}
async function aiCheck(env, topic, clues, local) {
  const list = clues.map((c, i) => `${i}: ${c.text}`).join('\n');
  const r = await askJSON(env, {
    name: 'clues',
    schema: { type: 'object', properties: { same: { type: 'array', items: { type: 'array', items: { type: 'integer' } } }, bad: { type: 'array', items: { type: 'object', properties: { i: { type: 'integer' }, reason: { type: 'string' } }, required: ['i', 'reason'] } } }, required: ['same', 'bad'] },
    example: '{"same":[[0,2]],"bad":[{"i":1,"reason":"答えに近すぎる"}]}',
    maxTokens: 600,
    system: 'あなたは「1語のヒントで答えを当てる協力ゲーム」の審判です。小学生〜中学生が遊んでいます。\n- same：同じことばと考えるヒントの番号のグループ（ひらがな・カタカナ・漢字のちがい、送りがなのちがい、単数・複数、ほぼ同じ意味の言いかえ。例：「犬」「いぬ」「ワンちゃん」）。2つ以上の番号のグループだけ\n- bad：ルール違反のヒント（答えそのもの・答えをふくむ・答えの外国語への言いかえ・答えと同じ読みの別の書き方・2語以上の文）。reasonは「答えに近すぎる」「1語じゃない」のどちらか\n- 迷うときは違反にしない（ゆるく判定する）。なければ空の配列',
    user: `答え：${topic.word}（${topic.reading}）\nヒント：\n${list}`
  });
  const out = local.map((x) => Object.assign({}, x));
  for (const b of Array.isArray(r.bad) ? r.bad : []) { const i = Number(b && b.i); if (out[i] && out[i].ok) out[i] = { ok: false, why: /1語/.test(String(b.reason)) ? '1語じゃない' : '答えに近すぎる' }; }
  for (const g of Array.isArray(r.same) ? r.same : []) {
    const idx = (Array.isArray(g) ? g : []).map(Number).filter((i) => out[i]);
    if (new Set(idx).size > 1) idx.forEach((i) => { if (out[i].ok) out[i] = { ok: false, why: 'ほかの人と同じ' }; });
  }
  return out;
}
const timeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

// ---------------------------------------------------------------- 進め方
function beginRound(st, round, now, ready) {
  st.round = round;
  st.guesser = st.order[(round - 1) % st.order.length];
  st.stage = 'clue';
  st.startAt = now + ready;
  st.endAt = st.startAt + CLUE_MS;
  st.checked = null;
  st.lock = 0;
  st.guess = null;
  st.result = null;
  return st;
}
async function givers(ctx) {
  const st = ctx.room.state;
  return (await ctx.active()).filter((p) => p.uid !== st.guesser);
}
function rating(score, total) {
  const r = score / Math.max(1, total);
  if (r >= 1) return 'パーフェクト！ 心が通じ合っているチーム！';
  if (r >= 0.8) return 'すばらしい！ おたがいの考えがよくわかっているね。';
  if (r >= 0.6) return 'いいチームワーク！ もう少しで名人。';
  if (r >= 0.4) return 'なかなか！ 相手の立場で考えると、もっと伝わるよ。';
  return 'これから！ 「ほかの人とかぶらない、でも伝わる」ヒントを考えよう。';
}

export const onRequestPost = party({
  game: 'hint',
  minPlayers: 3,
  settings: (b) => ({ total: [8, 10, 13].includes(Number(b.total)) ? Number(b.total) : 10 }),
  async start(ctx, act) {
    const total = ctx.room.settings.total;
    const words = await pickWords(ctx.env, total);
    return beginRound({ order: shuffle(act.map((p) => p.uid)), words, total: words.length, score: 0, hist: [] }, 1, Date.now(), READY);
  },
  async onJoin(ctx) {
    if (ctx.observer) return;
    await ctx.update((r) => { if (r.state.order.includes(ctx.s.id)) return false; r.state.order.push(ctx.s.id); });
  },
  onEnd(r) { r.state.stage = 'done'; },
  async advance(ctx) {
    const st = ctx.room.state;
    const now = Date.now();
    if (st.stage === 'clue') {
      if (now < st.startAt) return;
      const gs = await givers(ctx);
      const subs = (await ctx.subs(st.round, 0, 'clue')).filter((x) => gs.some((g) => g.uid === x.uid));
      if (!(now >= st.endAt + GRACE || (gs.length && subs.length >= gs.length))) return;
      await ctx.update((r) => { if (r.state.stage !== 'clue' || r.state.round !== st.round) return false; r.state.stage = 'check'; r.state.lock = 0; });
    }
    if (ctx.room.state.stage === 'check') {
      const s2 = ctx.room.state;
      if (s2.lock && now - s2.lock < CHECK_WAIT) return;
      const got = await ctx.update((r) => { if (r.state.stage !== 'check' || r.state.round !== s2.round || (r.state.lock && now - r.state.lock < CHECK_WAIT)) return false; r.state.lock = now; });
      if (!got) return;
      await ctx.players();
      const subs = await ctx.subs(s2.round, 0, 'clue');
      const clues = subs.map((x) => ({ uid: x.uid, text: x.data.text }));
      const topic = s2.words[s2.round - 1];
      const local = localCheck(topic, clues);
      let res = local;
      // AIのチェックは時間がかかりすぎたら、AIなしの結果を使う
      if (clues.length) { try { res = await timeout(aiCheck(ctx.env, topic, clues, local), 15000); } catch (e) { res = local; } }
      const checked = clues.map((c, i) => ({ uid: c.uid, text: c.text, ok: res[i].ok, why: res[i].why }));
      await ctx.update((r) => {
        if (r.state.stage !== 'check' || r.state.round !== s2.round) return false;
        r.state.checked = checked;
        r.state.stage = 'guess';
        r.state.endAt = Date.now() + GUESS_MS;
      });
    } else if (st.stage === 'guess' && now >= st.endAt + GRACE) {
      await finishGuess(ctx, null);
    } else if (st.stage === 'result' && now >= st.nextAt) {
      await ctx.update((r) => {
        if (r.state.stage !== 'result' || r.state.round !== st.round) return false;
        if (r.state.round >= r.state.total) { r.phase = 'ended'; r.state.stage = 'done'; return; }
        beginRound(r.state, r.state.round + 1, now, 2000);
      });
    }
  },
  async view(ctx) {
    const st = ctx.room.state;
    const uid = ctx.s.id;
    const isGuesser = uid === st.guesser;
    const seeWord = ctx.observer || !isGuesser || st.stage === 'result' || ctx.room.phase === 'ended';
    const topic = st.words[st.round - 1];
    const gs = (await ctx.players()).filter((p) => !(ctx.room.host_id === p.uid && !ctx.room.host_plays) && p.uid !== st.guesser);
    const subs = await ctx.subs(st.round, 0, 'clue');
    const mine = subs.find((x) => x.uid === uid);
    const out = {
      round: st.round, total: st.total, score: st.score, stage: st.stage, startAt: st.startAt, endAt: st.endAt, nextAt: st.nextAt || 0,
      guesser: ctx.nameOf(st.guesser), isGuesser, isGiver: !isGuesser && !ctx.observer,
      word: seeWord && topic ? topic.word : null,
      reading: seeWord && topic && topic.reading !== ans(topic.word) ? topic.reading : null,
      givers: gs.map((p) => ({ name: p.name, done: subs.some((x) => x.uid === p.uid) })),
      myClue: mine ? mine.data.text : ''
    };
    if (st.checked) {
      const all = st.checked.map((c) => ({ name: ctx.nameOf(c.uid), text: c.text, ok: c.ok, why: c.why, me: c.uid === uid }));
      // 当てる人には、消えたヒントの中身を見せない（結果発表まで）
      if (isGuesser && st.stage === 'guess') { out.clues = all.filter((c) => c.ok); out.removed = all.length - out.clues.length; } else { out.clues = all; out.removed = all.filter((c) => !c.ok).length; }
    }
    if (st.result) { out.result = st.result; out.guess = st.guess || ''; }
    if (ctx.room.phase === 'ended') {
      out.rating = rating(st.score, st.round || st.total);
      out.history = (st.hist || []).map((h) => ({ word: h.word, guesser: ctx.nameOf(h.guesser), guess: h.guess, result: h.result, clues: h.clues.map((c) => ({ name: ctx.nameOf(c.uid), text: c.text, ok: c.ok, why: c.why })) }));
    }
    return out;
  },
  actions: {
    async clue(ctx) {
      const st = ctx.room.state;
      const now = Date.now();
      if (ctx.room.phase !== 'playing' || st.stage !== 'clue' || now < st.startAt - 500 || now > st.endAt + GRACE) return fail('いまはヒントを出せません');
      if (ctx.s.id === st.guesser || ctx.observer) return fail('当てる人はヒントを出せません');
      const text = cleanClue(ctx.b.text);
      if (!text) return fail('ヒントを1語で書いてね');
      if (/[、。,.・／/]/.test(text) && text.length > 6) return fail('ヒントは1語だけにしてね');
      await ctx.put(st.round, 0, 'clue', { text });
      await ctx.advance();
    },
    async guess(ctx) {
      const st = ctx.room.state;
      if (ctx.room.phase !== 'playing' || st.stage !== 'guess') return fail('いまは答えられません');
      if (ctx.s.id !== st.guesser) return fail('答えられるのは、当てる人だけです');
      const text = String(ctx.b.text || '').normalize('NFKC').trim().slice(0, 20);
      if (!ctx.b.pass && !text) return fail('答えを書いてね');
      await finishGuess(ctx, ctx.b.pass ? null : text);
    },
    // 先生：いまの段階を終わらせる
    async next(ctx) {
      if (!ctx.isHost) return fail('先生だけが使えます', 403);
      const st = ctx.room.state;
      const now = Date.now();
      if (st.stage === 'guess') { await finishGuess(ctx, null); return; }
      await ctx.update((r) => {
        if (r.state.round !== st.round) return false;
        if (r.state.stage === 'clue') r.state.endAt = now - GRACE - 1;
        else if (r.state.stage === 'result') r.state.nextAt = now;
        else if (r.state.stage === 'check') r.state.lock = 0;
        else return false;
        if (r.state.stage === 'clue' && now < r.state.startAt) r.state.startAt = now - 1;
      });
      await ctx.advance();
    }
  }
});

// 当てる人の答え（null はパス・時間切れ）
async function finishGuess(ctx, text) {
  const st = ctx.room.state;
  const topic = st.words[st.round - 1];
  let result = 'pass';
  if (text) {
    const c = check(topic, text);
    result = c === 'correct' ? 'correct' : 'wrong';
    if (result === 'wrong') {
      // 書き方や言い方のちがいはAIにも聞く（ゆるく）
      try {
        const r = await timeout(askJSON(ctx.env, {
          name: 'guess',
          schema: { type: 'object', properties: { correct: { type: 'boolean' } }, required: ['correct'] },
          example: '{"correct":true}',
          maxTokens: 100,
          system: 'ことば当てゲームの判定です。答えと、プレイヤーの答えが同じものを指していれば correct: true（書き方・言い方・方言・ひらがなカタカナ漢字のちがいはOK。別のものはNG）。',
          user: `正しい答え：${topic.word}（${topic.reading}）\nプレイヤーの答え：${text}`
        }), 8000);
        if (r && r.correct === true) result = 'correct';
      } catch (e) { /* AIなしの判定のまま */ }
    }
  }
  await ctx.update((r) => {
    if (r.state.stage !== 'guess' || r.state.round !== st.round) return false;
    r.state.stage = 'result';
    r.state.result = result;
    r.state.guess = text || '';
    if (result === 'correct') r.state.score++;
    r.state.nextAt = Date.now() + RESULT_MS;
    r.state.hist = (r.state.hist || []).concat([{ word: topic.word, guesser: r.state.guesser, guess: text || '', result, clues: r.state.checked || [] }]);
  });
}
