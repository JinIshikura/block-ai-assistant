/* 称号と記録のページ
 *  - 生徒：自分の称号（クリックで名前につける）・自己ベスト・クラスの記録・みんなの称号
 *  - 先生：生徒をえらんで称号を贈る・消す、まちがったクラスの記録を消す
 */
(function () {
  'use strict';
  const GAME = { umigame: 'ウミガメのスープ', oekaki: 'おえかきあてっこ', kotoba: 'ことばでおえかき', hint: '協力ヒント', relay: '絵と文の伝言ゲーム', wolf: 'ワードウルフ' };
  const main = document.getElementById('main');
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const val = (v, unit) => (unit === 'ms' ? Math.floor(v / 60000) + ':' + String(Math.floor((v % 60000) / 1000)).padStart(2, '0') : v + (unit || ''));
  const day = (at) => { const d = new Date(at); return d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate(); };
  let user = null;
  let board = null;
  let people = [];
  let me = null;
  let students = null;
  let picked = null;
  let msg = '';

  async function api(action, data) {
    try {
      const r = await fetch('/api/extras', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + window.BlockAuth.token() }, body: JSON.stringify(Object.assign({ action }, data || {})) });
      const d = await r.json();
      if (r.status === 401) window.BlockAuth.require('ログインが切れました。もう一度ログインしてね。');
      return d;
    } catch (e) { return { ok: false, error: 'サーバーにつながりませんでした。インターネットを確かめてね。' }; }
  }
  const box = (title, note) => { const s = el('section', 'card box'); s.appendChild(el('h2', '', title)); if (note) s.appendChild(el('p', 'hint', note)); return s; };

  // ------------------------------------------------------------ 称号
  function titleCard(t, onPick) {
    const live = t.got && onPick;
    const c = el(live ? 'button' : 'div', 'ti' + (t.got ? ' got' : '') + (t.on ? ' on' : ''));
    const n = el('span', 'n', t.name);
    if (t.on) n.appendChild(el('span', 'tag2', 'つけている'));
    if (t.gift) n.appendChild(el('span', 'tag2 gift', '先生から'));
    c.appendChild(n);
    if (t.how) c.appendChild(el('span', 'h', t.how));
    if (!t.got && t.id !== 'holder') {
      if (t.lower) c.appendChild(el('span', 'c', t.v ? 'いまのベスト ' + val(t.v, t.unit) : 'まだ記録がありません'));
      else {
        const p = el('span', 'p');
        const i = el('i');
        i.style.width = Math.min(100, Math.round((t.v / t.goal) * 100)) + '%';
        p.appendChild(i);
        c.appendChild(p);
        c.appendChild(el('span', 'c', val(t.v, t.unit) + ' / ' + val(t.goal, t.unit)));
      }
    }
    if (live) { c.type = 'button'; c.setAttribute('aria-pressed', String(t.on)); c.addEventListener('click', () => onPick(t.on ? '' : t.id)); }
    return c;
  }
  function titleGrids(s, p, onPick) {
    const list = p.gifts.map((g) => ({ id: g.id, name: g.name, got: true, on: g.on, gift: true, how: day(g.at) + 'にもらった' })).concat(p.titles);
    const put = (title, arr) => {
      if (!arr.length) return;
      s.appendChild(el('h3', '', title + '（' + arr.length + '）'));
      const g = el('div', 'tl');
      arr.forEach((t) => g.appendChild(titleCard(t, onPick)));
      s.appendChild(g);
    };
    put('もっている称号', list.filter((t) => t.got));
    put('これからの称号', list.filter((t) => !t.got));
  }
  function bestTable(p) {
    const t = el('table');
    t.innerHTML = '<thead><tr><th>アクティビティ</th><th>記録</th><th>自己ベスト</th></tr></thead>';
    const b = el('tbody');
    p.bests.forEach((x) => { const r = el('tr'); r.appendChild(el('td', '', GAME[x.game])); r.appendChild(el('td', '', x.name)); const v = el('td', x.v == null ? 'none' : ''); if (x.v == null) v.textContent = 'まだありません'; else v.appendChild(el('span', 'v', val(x.v, x.unit))); r.appendChild(v); b.appendChild(r); });
    t.appendChild(b);
    return t;
  }

  // ------------------------------------------------------------ クラスの記録
  function boardBox() {
    const s = box('クラスの記録');
    const t = el('table');
    t.innerHTML = '<thead><tr><th>記録</th><th>いちばん</th><th>もっている人</th><th></th></tr></thead>';
    const b = el('tbody');
    board.records.forEach((r) => {
      const tr = el('tr');
      const n = el('td', '', r.name);
      n.appendChild(el('div', 'hint', GAME[r.game]));
      tr.appendChild(n);
      if (r.v == null) { const e = el('td', 'none', 'まだありません'); e.colSpan = 3; tr.appendChild(e); } else {
        const v = el('td');
        v.appendChild(el('span', 'v', val(r.v, r.unit)));
        tr.appendChild(v);
        const w = el('td');
        w.appendChild(el('span', 'who', r.who.map((x) => x + 'さん').join('・')));
        if (r.note) w.appendChild(el('div', 'hint', r.note));
        tr.appendChild(w);
        const d = el('td', '', '');
        d.appendChild(el('span', 'hint', day(r.at)));
        if (user.role === 'teacher') {
          const x = el('button', 'sm2', '消す');
          x.type = 'button';
          x.style.marginLeft = '10px';
          x.setAttribute('aria-label', r.name + 'の記録を消す');
          let armed = 0;
          x.addEventListener('click', async () => {
            if (Date.now() - armed > 4000) { armed = Date.now(); x.textContent = 'もう一度押すと消えます'; setTimeout(() => { x.textContent = '消す'; armed = 0; }, 4000); return; }
            const a = await api('delRecord', { k: r.k });
            if (a.ok) { board = a.board; draw(); }
          });
          d.appendChild(x);
        }
        tr.appendChild(d);
      }
      b.appendChild(tr);
    });
    t.appendChild(b);
    s.appendChild(t);
    s.appendChild(el('h3', '', 'みんなでつみあげた数'));
    const g = el('div', 'tot');
    board.totals.forEach((x) => { const d = el('div'); d.appendChild(el('b', '', x.v + x.unit)); d.append(x.name); g.appendChild(d); });
    s.appendChild(g);
    return s;
  }
  function peopleBox() {
    const s = box('みんなの称号');
    const p = el('div', 'ppl');
    people.forEach((x) => { const c = el('span', 'p' + (x.me ? ' me' : ''), x.name); c.appendChild(el('span', 'ttl2', '')); const t = c.lastChild; t.textContent = x.title; t.style.cssText = 'margin-left:8px;font-size:13px;background:var(--acc-l);color:var(--acc-d);border-radius:6px;padding:1px 8px'; p.appendChild(c); });
    if (!people.length) p.appendChild(el('span', 'hint', 'まだだれも称号をつけていません。'));
    s.appendChild(p);
    return s;
  }

  // ------------------------------------------------------------ 生徒の画面
  function drawStudent() {
    const top = box('');
    top.firstChild.remove();
    const now = el('div', 'now');
    now.appendChild(el('span', 'nm', user.name + ' さん'));
    const on = me.titles.concat(me.gifts).find((t) => t.on);
    now.appendChild(el('span', 'tt' + (on ? '' : ' none'), on ? on.name : '称号なし'));
    if (on) { const off = el('button', 'ghost sm', '称号を外す'); off.type = 'button'; off.addEventListener('click', () => wear('')); now.appendChild(off); }
    top.appendChild(now);
    const nums = el('div', 'nums');
    [[me.counts.play, '回 参加'], [me.counts.pb, '回 自己ベスト更新'], [me.counts.moment, '回 名場面'], [me.counts.award, '回 先生の賞']].forEach(([n, t]) => { const d = el('span'); d.appendChild(el('b', '', String(n))); d.append(t); nums.appendChild(d); });
    top.appendChild(nums);
    main.appendChild(top);
    const s = box('称号', 'もっている称号をクリックすると、ゲームの画面で名前の横に出ます。');
    titleGrids(s, me, wear);
    main.appendChild(s);
    const b = box('自己ベスト');
    b.appendChild(bestTable(me));
    main.appendChild(b);
    main.appendChild(boardBox());
    main.appendChild(peopleBox());
  }
  async function wear(id) {
    const d = await api('equip', { t: id });
    if (!d.ok) return;
    me = d.me;
    const b = await api('board');
    if (b.ok) { board = b.board; people = b.people; }
    draw();
  }

  // ------------------------------------------------------------ 先生の画面
  function drawTeacher() {
    const s = box('称号を贈る', '生徒をえらぶと、持っている称号と自己ベストが見られます。がんばったことを、自由な名前の称号にして贈れます（14文字まで）。');
    const f = el('form', 'gf');
    const l1 = el('label', '', '生徒');
    const sel = el('select');
    sel.appendChild(new Option('えらんでください', ''));
    students.forEach((u) => sel.appendChild(new Option(u.name + (u.title ? '（' + u.title + '）' : ''), u.id)));
    sel.value = picked ? picked.student.id : '';
    sel.addEventListener('change', async () => { msg = ''; picked = null; if (sel.value) { const d = await api('student', { id: sel.value }); if (d.ok) picked = d; else msg = d.error; } draw(); });
    l1.appendChild(sel);
    f.appendChild(l1);
    const l2 = el('label', '', '贈る称号');
    const inp = el('input');
    inp.maxLength = 14;
    inp.placeholder = '例：デバッグの達人';
    l2.appendChild(inp);
    f.appendChild(l2);
    const go = el('button', 'primary', '贈る');
    go.type = 'submit';
    go.disabled = !picked;
    f.appendChild(go);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!picked) return;
      go.disabled = true;
      const d = await api('gift', { id: picked.student.id, name: inp.value });
      msg = d.ok ? picked.student.name + 'さんに「' + inp.value.trim() + '」を贈りました。' : d.error;
      if (d.ok) picked = d;
      draw();
    });
    s.appendChild(f);
    s.appendChild(el('div', 'msg', msg));
    if (picked) {
      if (picked.me.gifts.length) {
        s.appendChild(el('h3', '', '先生が贈った称号'));
        const g = el('div', 'ppl');
        picked.me.gifts.forEach((x) => {
          const c = el('span', 'p', x.name + ' ');
          const d = el('button', 'sm2', '取り消す');
          d.type = 'button';
          d.setAttribute('aria-label', x.name + 'を取り消す');
          d.addEventListener('click', async () => { const a = await api('ungift', { id: picked.student.id, t: x.id }); if (a.ok) { picked = a; msg = '「' + x.name + '」を取り消しました。'; } else msg = a.error; draw(); });
          c.appendChild(d);
          g.appendChild(c);
        });
        s.appendChild(g);
      }
      titleGrids(s, Object.assign({}, picked.me, { gifts: [] }), null);
      s.appendChild(el('h3', '', '自己ベスト'));
      s.appendChild(bestTable(picked.me));
    }
    main.appendChild(s);
    main.appendChild(boardBox());
    main.appendChild(peopleBox());
  }

  function draw() {
    const y = window.scrollY;
    main.textContent = '';
    if (user.role === 'teacher') drawTeacher(); else drawStudent();
    window.scrollTo(0, y);
  }
  async function load() {
    const b = await api('board');
    const x = await api(user.role === 'teacher' ? 'students' : 'mine');
    if (!b.ok || !x.ok) { main.textContent = ''; main.appendChild(el('p', 'wait', b.error || x.error || '読みこめませんでした')); return; }
    board = b.board; people = b.people; me = x.me; students = x.students;
    draw();
  }
  function onAuth(u) {
    user = u;
    document.getElementById('user').textContent = u ? (u.role === 'teacher' ? u.name : u.name + ' さん') : '';
    if (u) load(); else { main.textContent = ''; main.appendChild(el('p', 'wait', 'ログインしてね')); }
  }
  window.addEventListener('blockai-auth', (e) => onAuth(e.detail && e.detail.user));
  window.BlockAuth.ready.then(() => {
    if (!window.BlockAuth.enabled) { main.textContent = ''; main.appendChild(el('p', 'wait', 'ログインのしくみが設定されていないため、使えません（先生に連絡してね）')); return; }
    const u = window.BlockAuth.user();
    if (u && !user) onAuth(u);
  });
})();
