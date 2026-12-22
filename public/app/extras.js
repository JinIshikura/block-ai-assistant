/* アクティビティの共通機能（画面）… 参加者募集の名簿・名場面えらび・自己ベストと称号のお知らせ
 *  使い方：Extras.init({ game, guest: () => ゲストの合言葉, confetti: 紙ふぶき })
 *          Extras.update({ word, rid, phase, finished, isHost, rosterAfter: 名簿を入れる場所の前の要素 })  … 部屋の様子が届くたびに呼ぶ
 *          Extras.leave()  … 部屋を出たとき
 *          Extras.pill(親の要素, 称号)  … 名前の横に称号をつける
 *  サーバーは /api/extras。ログインは /app/login.js、絵は /app/sketch.js（Sketch.render）
 */
(function () {
  'use strict';
  const CSS = `
  .ttl{display:inline-block;margin-left:6px;font-size:11px;line-height:1.5;font-weight:700;border-radius:6px;padding:1px 7px;background:#F3E8FF;color:#5B21B6;vertical-align:1px;white-space:nowrap}
  .nm .ttl{display:block;width:fit-content;max-width:100%;overflow:hidden;text-overflow:ellipsis;margin:1px 0 0}
  .ex-roster{width:100%;max-width:620px;border:1.5px solid #DCD8CE;border-radius:14px;padding:12px 16px;background:#FBFAF7;text-align:left;display:flex;flex-direction:column;gap:8px}
  .ex-roster .h{font-weight:700;font-size:15px}
  .ex-roster .h b{font-size:20px}
  .ex-roster .r{display:grid;grid-template-columns:76px minmax(0,1fr);gap:8px;align-items:start}
  .ex-roster .k{font-size:13px;font-weight:700;color:#41505F;padding-top:4px}
  .ex-roster .v{display:flex;flex-wrap:wrap;gap:6px}
  .ex-p{border-radius:999px;padding:3px 12px;font-size:14px;font-weight:700;display:inline-flex;align-items:center;gap:6px}
  .ex-p small{font-weight:500;font-size:12px}
  .ex-p.in{background:#E6F4EA;color:#14532D}
  .ex-p.yet{background:#FDF1DC;color:#7A4A00;box-shadow:inset 0 0 0 1.5px #E0A800}
  .ex-p.off{background:#EFEBE2;color:#5B6672;font-weight:500}
  .ex-p.none{background:none;color:#6B7785;font-weight:500;padding-left:0}
  .ex-dock{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:35;width:max-content;max-width:min(860px,calc(100vw - 32px));background:#fff;border:1.5px solid #0D1B2A;border-radius:16px;padding:10px 14px;display:flex;flex-direction:column;gap:8px;box-shadow:0 14px 40px -14px rgba(13,27,42,.55);font-size:15px;color:#0D1B2A}
  .ex-dock .row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
  .ex-dock .t{font-weight:700}
  .ex-dock .n{color:#41505F;font-size:14px}
  .ex-news{display:flex;flex-wrap:wrap;gap:8px}
  .ex-news span{border-radius:10px;padding:5px 12px;font-weight:700;font-size:14px;background:#FFF4D1;color:#6B4700}
  .ex-news span.title{background:#F3E8FF;color:#5B21B6}
  .ex-news span.record{background:#0D1B2A;color:#fff}
  .ex-b{font:inherit;font-weight:700;border-radius:10px;min-height:42px;padding:0 18px;cursor:pointer;border:1.5px solid #DCD8CE;background:#fff;color:#0D1B2A}
  .ex-b.go{background:#0D1B2A;border-color:#0D1B2A;color:#fff}
  .ex-b.x{padding:0 12px;color:#41505F}
  .ex-b:disabled{opacity:.5;cursor:default}
  body.ex-pad{padding-bottom:110px}
  .ex-ov{position:fixed;inset:0;z-index:46;background:rgba(13,27,42,.5);display:flex;align-items:center;justify-content:center;padding:24px}
  .ex-ov[hidden],.ex-dock[hidden]{display:none}
  .ex-win{width:min(1160px,100%);max-height:calc(100vh - 48px);background:#F3F1EB;border-radius:20px;display:flex;flex-direction:column;overflow:hidden;color:#0D1B2A}
  .ex-head{display:flex;align-items:center;gap:14px;padding:16px 22px;background:#fff;border-bottom:1px solid #DCD8CE}
  .ex-head h2{margin:0;font-family:'Shippori Mincho B1',serif;font-weight:800;font-size:26px;line-height:1.3}
  .ex-head p{margin:2px 0 0;font-size:14px;color:#41505F}
  .ex-head .x{margin-left:auto}
  .ex-body{overflow-y:auto;padding:18px 22px;display:flex;flex-direction:column;gap:16px}
  .ex-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:14px}
  .ex-c{font:inherit;text-align:left;background:#fff;border:2px solid #DCD8CE;border-radius:16px;padding:14px;cursor:pointer;display:flex;flex-direction:column;gap:8px;position:relative;color:#0D1B2A}
  button.ex-c:hover{border-color:#0D1B2A}
  .ex-c:focus-visible{outline:3px solid #1D4ED8;outline-offset:2px}
  .ex-c .tx{font-size:18px;font-weight:700;line-height:1.55;word-break:break-word}
  .ex-c .sb{font-size:13px;color:#41505F;margin-top:auto}
  .ex-c canvas{border-radius:8px;box-shadow:0 0 0 1.5px #DCD8CE;display:block;background:#fff}
  .ex-c.pick{border-color:#1D4ED8;background:#EAF0FE}
  .ex-c.own{cursor:default;opacity:.6}
  .ex-c.aw{border-color:#B7862C;background:#FFF8E3}
  .ex-c.still{cursor:default}
  .ex-c .tag{align-self:flex-start;font-size:12px;font-weight:700;border-radius:6px;padding:2px 8px;background:#1D4ED8;color:#fff}
  .ex-c .tag.own{background:#EFEBE2;color:#41505F}
  .ex-c .tag.aw{background:#B7862C}
  .ex-c .by{font-weight:700;font-size:15px}
  .ex-c .vt{font-size:13px;color:#41505F}
  .ex-win h3{margin:0;font-size:16px}
  .ex-tops{display:flex;flex-wrap:wrap;gap:16px;justify-content:center}
  .ex-tops .ex-c{width:min(360px,100%);border-width:3px;border-color:#1D4ED8;background:#fff;animation:exin .5s ease-out}
  .ex-tops .ex-c.aw{border-color:#B7862C}
  .ex-tops .by{font-family:'Shippori Mincho B1',serif;font-weight:800;font-size:26px}
  @keyframes exin{from{transform:scale(.92);opacity:0}to{transform:none;opacity:1}}
  .ex-foot{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:12px 22px;background:#fff;border-top:1px solid #DCD8CE}
  .ex-foot .n{font-weight:700}
  .ex-foot .sp{margin-left:auto}
  .ex-empty{color:#41505F}
  .confetti,.pt-confetti{z-index:50!important}
  @media (prefers-reduced-motion:reduce){.ex-tops .ex-c{animation:none}}
  `;
  const st = document.createElement('style');
  st.textContent = CSS;
  document.head.appendChild(st);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const sfx = (n) => { if (window.Sfx) window.Sfx.play(n); };

  let C = null;
  const S = { room: null, rid: '', poll: 0, mode: '', busy: false, m: null, cards: null, news: 0, seenOpen: false, seenReveal: false, closed: false, sig: '' };
  let roster = null;
  let dock = null;
  let ov = null;

  async function api(action, data) {
    const token = window.BlockAuth && window.BlockAuth.token();
    const guest = !token && C.guest ? C.guest() : '';
    try {
      const r = await fetch('/api/extras', {
        method: 'POST', credentials: 'same-origin',
        headers: Object.assign({ 'content-type': 'application/json' }, token ? { authorization: 'Bearer ' + token } : guest ? { 'x-guest': guest } : {}),
        body: JSON.stringify(Object.assign({ action, game: C.game, word: S.room && S.room.word }, data || {}))
      });
      return await r.json();
    } catch (e) { return { ok: false, error: 'サーバーにつながりませんでした' }; }
  }

  // ------------------------------------------------------------ 参加者募集の名簿（先生だけ）
  function rosterRow(k, list) {
    const r = el('div', 'r');
    r.appendChild(el('span', 'k', k));
    const v = el('div', 'v');
    list.forEach((x) => v.appendChild(x));
    r.appendChild(v);
    return r;
  }
  const chip = (cls, name, small) => { const c = el('span', 'ex-p ' + cls, name); if (small) c.appendChild(el('small', '', small)); return c; };
  function drawRoster(d) {
    const after = S.room && S.room.rosterAfter;
    if (!after) return;
    if (!roster) { roster = el('section', 'ex-roster'); roster.setAttribute('aria-label', '生徒の名簿'); }
    if (roster.previousSibling !== after) after.after(roster);
    roster.textContent = '';
    // 入ったあとにはなれた生徒（合図がない）は、オンラインに数えない
    const inN = d.joined.filter((p) => p.here).length;
    const on = inN + d.waiting.length;
    const h = el('div', 'h');
    h.append('オンラインの生徒 ', el('b', '', String(on)), '人のうち ', el('b', '', String(inN)), '人が入室' + (d.guests ? '（ほかにゲスト' + d.guests + '人）' : ''));
    roster.appendChild(h);
    roster.appendChild(rosterRow('入った', d.joined.length ? d.joined.map((p) => chip(p.here ? 'in' : 'off', p.name, p.here ? '' : 'はなれている')) : [chip('none', 'まだだれもいません')]));
    roster.appendChild(rosterRow('まだ', d.waiting.length ? d.waiting.map((p) => chip('yet', p.name, p.page ? 'いま ' + p.page : '')) : [chip('none', on ? 'オンラインの生徒は全員入りました' : 'オンラインの生徒はいません')]));
    if (d.offline.length) roster.appendChild(rosterRow('オフライン', d.offline.map((n) => chip('off', n))));
  }

  // ------------------------------------------------------------ 名場面えらび
  const val = (v, unit) => (unit === 'ms' ? Math.floor(v / 60000) + ':' + String(Math.floor((v % 60000) / 1000)).padStart(2, '0') : v + unit);
  function newsText(n) {
    if (n.t === 'best') return n.from == null ? 'はじめての記録：' + n.name + ' ' + val(n.to, n.unit) : '自己ベスト更新！ ' + n.name + ' ' + val(n.from, n.unit) + ' → ' + val(n.to, n.unit);
    return 'クラスの新記録！';
  }
  function drawDock() {
    if (!dock) { dock = el('div', 'ex-dock'); dock.setAttribute('role', 'region'); dock.setAttribute('aria-label', 'ゲームのあと'); document.body.appendChild(dock); }
    const m = S.m;
    const news = S.newsList || [];
    dock.hidden = S.closed || !(m && (m.count > 1 || news.length));
    document.body.classList.toggle('ex-pad', !dock.hidden);
    if (dock.hidden) return;
    dock.textContent = '';
    if (news.length) {
      const nb = el('div', 'ex-news');
      news.filter((n) => n.t !== 'title').forEach((n) => nb.appendChild(el('span', n.t, newsText(n))));
      const ts = news.filter((n) => n.t === 'title');
      if (ts.length) nb.appendChild(el('span', 'title', '新しい称号' + ts.map((n) => '「' + n.name + '」').join('')));
      dock.appendChild(nb);
    }
    const row = el('div', 'row');
    if (m.count > 1) {
      row.appendChild(el('span', 't', m.revealed ? '名場面が発表されました' : m.question));
      if (!m.revealed) row.appendChild(el('span', 'n', m.voted + ' / ' + m.total + '人がえらんだ'));
      const go = el('button', 'ex-b go', m.revealed ? '見る' : m.isHost ? 'カードを見る' : m.pick ? 'えらびなおす' : 'えらぶ');
      go.type = 'button';
      go.addEventListener('click', openOv);
      row.appendChild(go);
      if (m.isHost && !m.opened) {
        const all = el('button', 'ex-b', 'みんなの画面にひらく');
        all.type = 'button';
        all.addEventListener('click', async () => { all.disabled = true; await send('open'); openOv(); });
        row.appendChild(all);
      }
    }
    const x = el('button', 'ex-b x', 'とじる');
    x.type = 'button';
    x.addEventListener('click', () => { S.closed = true; drawDock(); });
    row.appendChild(x);
    dock.appendChild(row);
  }
  async function send(action, data) {
    const d = await api(action, Object.assign({ rid: S.rid, have: S.cards ? S.rid : '' }, data || {}));
    if (d.ok) take(d); else say(d.error);
    return d;
  }
  let msg = '';
  function say(t) { msg = t || ''; S.sig = ''; drawOv(); }
  function openOv() {
    if (!ov) {
      ov = el('div', 'ex-ov');
      ov.addEventListener('click', (e) => { if (e.target === ov) closeOv(); });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ov && !ov.hidden) closeOv(); });
      document.body.appendChild(ov);
    }
    ov.hidden = false;
    S.closed = false;
    S.sig = '';
    drawOv();
  }
  function closeOv() { if (ov) ov.hidden = true; }
  function cardEl(c, r) {
    const m = S.m;
    const giving = m.isHost && (!m.canVote || S.giving); // 先生の賞をえらんでいるとき
    const live = !m.revealed && (giving || (m.canVote && !c.own));
    const b = el(live ? 'button' : 'div', 'ex-c' + (live ? '' : ' still'));
    if (live) b.type = 'button';
    if (m.pick === c.id) b.classList.add('pick');
    if (m.award === c.id) b.classList.add('aw');
    if (!live && !m.revealed && c.own) b.classList.add('own');
    if (m.pick === c.id && !m.revealed) b.appendChild(el('span', 'tag', 'えらんだ'));
    if (m.award === c.id) b.appendChild(el('span', 'tag aw', '先生の賞'));
    if (!live && !m.revealed && c.own) b.appendChild(el('span', 'tag own', (c.kind === 'person' ? 'あなた' : 'あなたのもの') + '（えらべません）'));
    if (c.kind === 'draw') {
      const cv = el('canvas');
      b.appendChild(cv);
      requestAnimationFrame(() => { if (cv.isConnected && window.Sketch) window.Sketch.render(cv, { strokes: c.strokes, width: Math.max(160, b.clientWidth - 28) }); });
    } else b.appendChild(el('span', 'tx', c.text));
    if (r) {
      if (c.kind !== 'person') b.appendChild(el('span', 'by', r.name + ' さん'));
      if (r.win) b.appendChild(el('span', 'vt', r.votes + '票'));
    }
    if (c.sub) b.appendChild(el('span', 'sb', c.sub));
    if (live) {
      b.setAttribute('aria-pressed', String(giving ? m.award === c.id : m.pick === c.id));
      b.addEventListener('click', async () => {
        if (!giving) { sfx('send'); m.pick = c.id; S.sig = ''; drawOv(); await send('vote', { id: c.id }); }
        else { const id = m.award === c.id ? '' : c.id; m.award = id; S.sig = ''; drawOv(); await send('award', { id }); }
      });
    }
    return b;
  }
  function drawOv() {
    const m = S.m;
    if (!ov || ov.hidden || !m || !S.cards) return;
    const sig = [S.giving, m.revealed, m.pick, m.award, m.voted, m.total, msg].join('|');
    if (sig === S.sig) return;
    S.sig = sig;
    const top = ov.querySelector('.ex-body') ? ov.querySelector('.ex-body').scrollTop : 0;
    ov.textContent = '';
    const win = el('div', 'ex-win');
    win.setAttribute('role', 'dialog');
    win.setAttribute('aria-modal', 'true');
    const head = el('div', 'ex-head');
    const ht = el('div');
    ht.appendChild(el('h2', '', m.revealed ? '名場面の発表！' : m.question));
    ht.appendChild(el('p', '', m.revealed ? '' : m.canVote && !S.giving ? (S.cards[0] && S.cards[0].kind === 'person' ? '1人えらんでクリックしてね。だれがだれをえらんだかは、ひみつ。' : 'いいなと思ったものを1つクリックしてね。だれのものかは、発表までひみつ。') : m.isHost ? 'カードをクリックすると「先生の賞」になります（もう一度押すと取り消し）。みんなの投票がそろったら「発表する」。' : ''));
    head.appendChild(ht);
    const x = el('button', 'ex-b x', 'とじる');
    x.type = 'button';
    x.addEventListener('click', closeOv);
    head.appendChild(x);
    win.appendChild(head);
    const body = el('div', 'ex-body');
    if (m.revealed) {
      const by = Object.fromEntries((m.result || []).map((r) => [r.id, r]));
      const isTop = (c) => by[c.id] && (by[c.id].win || m.award === c.id);
      const tops = el('div', 'ex-tops');
      S.cards.filter(isTop).sort((a, b) => by[b.id].win - by[a.id].win).forEach((c) => {
        const e = cardEl(c, by[c.id]);
        if (by[c.id].win) e.insertBefore(el('span', 'tag', 'みんながえらんだ名場面'), e.firstChild);
        tops.appendChild(e);
      });
      if (tops.children.length) body.appendChild(tops); else body.appendChild(el('p', 'ex-empty', '投票がありませんでした。'));
      const rest = S.cards.filter((c) => !isTop(c) && c.kind !== 'person');
      if (rest.length) {
        body.appendChild(el('h3', '', 'ほかのカード'));
        const g = el('div', 'ex-grid');
        rest.forEach((c) => g.appendChild(cardEl(c, by[c.id])));
        body.appendChild(g);
      }
    } else {
      const g = el('div', 'ex-grid');
      S.cards.forEach((c) => g.appendChild(cardEl(c)));
      body.appendChild(g);
    }
    win.appendChild(body);
    if (!m.revealed) {
      const foot = el('div', 'ex-foot');
      foot.appendChild(el('span', 'n', m.voted + ' / ' + m.total + '人がえらんだ'));
      if (msg) foot.appendChild(el('span', 'ex-empty', msg));
      if (m.isHost && m.canVote) {
        const sw = el('button', 'ex-b', S.giving ? '自分の投票にもどる' : '先生の賞をえらぶ');
        sw.type = 'button';
        sw.addEventListener('click', () => { S.giving = !S.giving; drawOv(); });
        foot.appendChild(sw);
      }
      if (m.isHost) {
        const go = el('button', 'ex-b go sp', '発表する');
        go.type = 'button';
        go.addEventListener('click', async () => { go.disabled = true; await send('reveal'); });
        foot.appendChild(go);
      } else foot.appendChild(el('span', 'ex-empty sp', m.pick ? '先生の発表を待っています' : ''));
      win.appendChild(foot);
    }
    ov.appendChild(win);
    body.scrollTop = top;
  }
  function take(d) {
    if (!d.ready) { if (d.gone) reset(); return; }
    msg = '';
    if (d.moment.rid !== S.rid) return;
    if (d.moment.cards) S.cards = d.moment.cards;
    S.m = d.moment;
    S.newsList = d.news || [];
    if (S.newsList.length > S.news) {
      if (S.newsList.slice(S.news).some((n) => n.t !== 'best' || n.from != null)) sfx('important');
      S.news = S.newsList.length;
      S.closed = false;
    }
    // 先生が「みんなの画面にひらく」を押したとき・発表したときは、自動でひらく
    if (S.m.opened && !S.seenOpen) { S.seenOpen = true; if (!S.m.revealed && S.m.count > 1) openOv(); }
    if (S.m.revealed && !S.seenReveal) {
      S.seenReveal = true;
      openOv();
      sfx('fanfare');
      if (C.confetti) C.confetti(70);
    }
    drawDock();
    drawOv();
  }

  // ------------------------------------------------------------ 部屋の様子に合わせて動かす
  function stop() { if (S.poll) clearInterval(S.poll); S.poll = 0; S.mode = ''; }
  function reset() {
    stop();
    Object.assign(S, { giving: false, m: null, cards: null, news: 0, newsList: [], seenOpen: false, seenReveal: false, closed: false, sig: '' });
    msg = '';
    if (dock) dock.hidden = true;
    document.body.classList.remove('ex-pad');
    closeOv();
    if (roster) roster.remove();
  }
  async function step() {
    if (S.busy || !S.room) return;
    S.busy = true;
    const mode = S.mode;
    const d = mode === 'roster' ? await api('roster') : await api('after', { rid: S.rid, have: S.cards ? S.rid : '' });
    S.busy = false;
    if (mode !== S.mode || !d.ok) return;
    if (mode === 'roster') drawRoster(d); else take(d);
  }
  function run(mode, ms) {
    if (S.mode === mode) return;
    stop();
    S.mode = mode;
    S.poll = setInterval(step, ms);
    step();
  }
  window.Extras = {
    init(o) { C = o; },
    update(r) {
      if (r.rid !== S.rid) { reset(); S.rid = r.rid; }
      S.room = r;
      if (r.phase === 'waiting') { if (r.isHost) run('roster', 5000); else stop(); return; }
      if (roster) roster.remove();
      if (r.finished) run('after', 3000); else stop();
    },
    leave() { S.room = null; S.rid = ''; reset(); },
    pill(box, title) { if (title) box.appendChild(el('span', 'ttl', title)); return box; }
  };
})();
