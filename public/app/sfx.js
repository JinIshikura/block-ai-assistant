/* 効果音（ゲーム用）：音のファイルは使わず、ブラウザの中で音を作る（Web Audio）
 *  - Sfx.play('correct') のように鳴らす。Sfx.toggle() で音あり／なしを切りかえ（このPCに覚える）
 *  - ブラウザは、画面を一度クリック（キー入力）するまで音を出せないので、最初の操作で音の準備をする
 */
(function () {
  'use strict';
  let ctx = null;
  let muted = false;
  try { muted = localStorage.getItem('sfx:muted') === '1'; } catch (e) { muted = false; }
  function ac() {
    if (!ctx) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      ctx = new C();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  ['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, () => { ac(); }, { passive: true }));

  // 1つの音：高さ(Hz)・始まり(秒後)・長さ(秒)
  function tone(freq, start, dur, o) {
    const c = ac();
    if (!c) return;
    o = o || {};
    const t = c.currentTime + start;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (o.slide) osc.frequency.exponentialRampToValueAtTime(o.slide, t + dur);
    const v = o.vol == null ? 0.15 : o.vol;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(c.destination);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }
  const seq = (notes, o) => notes.forEach(([f, t, d]) => tone(f, t, d, o));

  const SOUNDS = {
    tick: () => tone(880, 0, 0.07, { type: 'square', vol: 0.05 }),                 // カウントダウン
    go: () => seq([[523, 0, 0.12], [784, 0.1, 0.3]], { type: 'triangle', vol: 0.16 }), // スタート
    myturn: () => seq([[659, 0, 0.12], [784, 0.1, 0.12], [988, 0.2, 0.35]], { type: 'triangle', vol: 0.16 }), // 自分の番
    correct: () => seq([[523, 0, 0.18], [659, 0.08, 0.18], [784, 0.16, 0.18], [1047, 0.24, 0.45]], { type: 'triangle', vol: 0.17 }), // 自分が正解
    other: () => seq([[1175, 0, 0.12], [1568, 0.08, 0.25]], { vol: 0.08 }),           // ほかの人が正解
    close: () => seq([[440, 0, 0.1], [494, 0.09, 0.16]], { type: 'triangle', vol: 0.14 }), // おしい
    wrong: () => tone(220, 0, 0.28, { type: 'sawtooth', vol: 0.06, slide: 150 }),    // ざんねん
    send: () => tone(700, 0, 0.05, { vol: 0.05 }),                                    // 送った
    yes: () => seq([[784, 0, 0.1], [1175, 0.07, 0.2]], { vol: 0.13 }),                // はい
    no: () => seq([[392, 0, 0.1], [294, 0.08, 0.2]], { type: 'triangle', vol: 0.14 }), // いいえ
    neutral: () => tone(587, 0, 0.14, { vol: 0.09 }),                                 // 関係ありません など
    important: () => seq([[1319, 0, 0.15], [1568, 0.06, 0.15], [2093, 0.12, 0.3]], { vol: 0.07 }), // 重要
    hint: () => { tone(1047, 0, 0.6, { vol: 0.1 }); tone(1568, 0, 0.6, { vol: 0.05 }); tone(1319, 0.15, 0.5, { vol: 0.06 }); }, // ヒント
    notice: () => tone(740, 0, 0.18, { vol: 0.07, slide: 1100 }),                     // 流れる知らせ
    reveal: () => seq([[392, 0, 0.25], [523, 0.1, 0.25], [659, 0.2, 0.4]], { type: 'triangle', vol: 0.13 }), // 答え発表
    fanfare: () => seq([[523, 0, 0.12], [523, 0.14, 0.12], [523, 0.28, 0.12], [659, 0.42, 0.25], [784, 0.7, 0.7]], { type: 'square', vol: 0.06 }) // 結果発表
  };

  // 描く音：えんぴつで紙をこするような小さな音（ザラザラした音を高い音だけにしぼって使う）
  //  pen.start(消しゴムなら true) → pen.move(速さ 0〜1) → pen.end()。目立たないよう、とても小さい音にする
  let noiseBuf = null;
  function noise(c) {
    if (noiseBuf) return noiseBuf;
    noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return noiseBuf;
  }
  const PEN_VOL = 0.035;
  let pen = null;
  const penApi = {
    start(erase) {
      if (muted) return;
      const c = ac();
      if (!c) return;
      this.end();
      const src = c.createBufferSource();
      src.buffer = noise(c);
      src.loop = true;
      const f = c.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = erase ? 900 : 3200;
      f.Q.value = erase ? 0.8 : 1.4;
      const g = c.createGain();
      g.gain.value = 0;
      src.connect(f); f.connect(g); g.connect(c.destination);
      src.start();
      pen = { src, g, c, erase };
    },
    move(speed) {
      if (!pen) return;
      const v = Math.min(1, Math.max(0, speed)) * PEN_VOL * (pen.erase ? 1.3 : 1);
      pen.g.gain.setTargetAtTime(v, pen.c.currentTime, 0.03);
      // 動きが止まったら、すぐ静かにする
      clearTimeout(pen.quiet);
      pen.quiet = setTimeout(() => { if (pen) pen.g.gain.setTargetAtTime(0, pen.c.currentTime, 0.04); }, 90);
    },
    end() {
      if (!pen) return;
      const p = pen;
      pen = null;
      clearTimeout(p.quiet);
      p.g.gain.setTargetAtTime(0, p.c.currentTime, 0.03);
      setTimeout(() => { try { p.src.stop(); } catch (e) { /* noop */ } }, 200);
    }
  };
  // 見ている人用：線が届いたときの、ごく短い「シャッ」
  function scratch() {
    const c = ac();
    if (!c) return;
    const src = c.createBufferSource();
    src.buffer = noise(c);
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 3000;
    f.Q.value = 1.2;
    const g = c.createGain();
    const t = c.currentTime;
    const dur = 0.12 + Math.random() * 0.1;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.018, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(c.destination);
    src.start(t, Math.random());
    src.stop(t + dur + 0.02);
  }
  SOUNDS.scratch = scratch;

  window.Sfx = {
    pen: penApi,
    play(name) { if (muted || !SOUNDS[name]) return; try { SOUNDS[name](); } catch (e) { /* 音が出せないときは何もしない */ } },
    get muted() { return muted; },
    toggle() { muted = !muted; if (muted) penApi.end(); try { localStorage.setItem('sfx:muted', muted ? '1' : '0'); } catch (e) { /* noop */ } if (!muted) this.play('send'); return muted; },
    // ボタンを「音あり／音なし」の切りかえにする
    bind(btn) {
      const draw = () => { btn.textContent = muted ? '🔇 音なし' : '🔊 音あり'; btn.setAttribute('aria-pressed', String(!muted)); };
      btn.addEventListener('click', () => { this.toggle(); draw(); });
      draw();
    }
  };
})();
