// ブロックAIアシスタント - 学習モード
// 普段のモードとは完全に分けた画面。先生の土台作品を開いた「学習用のタブ」でだけ使う。
// スライドで学ぶ → コードを書く → 「判定する」で実際に動かして自動で確かめる。
// 記録は残さない（サーバー導入後に先生の見守り画面とつなぐ）。答えは表示しない。
(function () {
  'use strict';
  if (window.BlockLearn) return;
  const HOST = window.BlockAIHost;
  const BC = window.BlockCode;
  const AI_AFTER_FAILS = 2;

  // ---------------------------------------------------------------
  // Scratchの中とのやり取り（拡張機能が取りつぐ）
  // ---------------------------------------------------------------
  let seq = 0;
  const pending = {};
  window.addEventListener('message', (ev) => {
    if (ev.source !== window.parent || ev.origin !== HOST.origin) return;
    const d = ev.data;
    if (!d || typeof d !== 'object') return;
    if (d.kind === 'rpc-result' && pending[d.id]) {
      const p = pending[d.id];
      delete pending[d.id];
      if (d.error) p.reject(new Error(d.error)); else p.resolve(d.result);
    } else if (d.kind === 'peek-end') {
      startStage();
    }
  });
  function bridge(method, params, timeout) {
    return new Promise((resolve, reject) => {
      const id = 'L' + (++seq) + '_' + Date.now();
      pending[id] = { resolve, reject };
      HOST.post({ kind: 'rpc', id, method, params: params || {} });
      setTimeout(() => {
        if (pending[id]) { delete pending[id]; reject(new Error('Scratchからの応答がありません')); }
      }, timeout || 20000);
    });
  }

  // ---------------------------------------------------------------
  // 画面
  // ---------------------------------------------------------------
  const CSS = `
  :host { all: initial; }
  * { box-sizing: border-box; }
  .root { position: fixed; inset: 0; z-index: 2147483600; display: flex; flex-direction: column; background: #E9EDF2; color: #1F2328; font-family: system-ui, -apple-system, "Hiragino Sans", "Yu Gothic UI", sans-serif; font-size: 15px; }
  .hidden { display: none !important; }
  button { font: inherit; cursor: pointer; }
  header { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 16px; background: #7C4FD0; color: #fff; flex-wrap: wrap; }
  header .ttl { font-size: 17px; font-weight: 700; }
  header .crumb { font-size: 14px; opacity: .95; }
  header .hb { border: none; border-radius: 8px; padding: 8px 14px; background: #fff; color: #4B23A3; font-weight: 700; min-height: 36px; }
  header .hb.ghost { background: #9672DD; color: #fff; }
  main { flex: 1 1 auto; min-height: 0; display: flex; }
  .card { background: #fff; border-radius: 12px; }
  /* 一覧 */
  .home { flex: 1; overflow: auto; padding: 20px; position: relative; }
  .home > * { max-width: 960px; margin-left: auto; margin-right: auto; }
  .stepnav { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 4px; }
  .stepnav button { border: 1.5px solid #C9B8EF; background: #fff; color: #4B23A3; font-weight: 700; border-radius: 999px; padding: 7px 16px; min-height: 38px; cursor: pointer; }
  .stepnav button:hover { background: #F3EFFC; }
  .home h2 { margin: 22px auto 12px; font-size: 20px; }
  .lesson { padding: 16px 18px; margin-bottom: 14px; display: flex; flex-direction: column; gap: 10px; max-width: 900px; }
  .lesson .lt { font-size: 17px; font-weight: 700; }
  .lesson .row { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 8px; }
  .pill { border: 1.5px solid #C5CCD6; border-radius: 10px; padding: 9px 14px; background: #fff; color: #1F2328; min-height: 48px; display: flex; align-items: center; gap: 8px; text-align: left; font-size: 15px; line-height: 1.45; cursor: pointer; }
  .pill:hover { border-color: #7C4FD0; background: #FAF8FE; }
  .pill .no { flex: none; font-size: 12px; font-weight: 700; color: #555B63; background: #EEF0F3; border-radius: 6px; padding: 3px 7px; }
  .pill.done .no { background: #E3F3E8; color: #1F5A32; }
  .pill.test { border-color: #E0A43A; }
  .pill.slides { border-color: #7C4FD0; color: #4B23A3; font-weight: 700; }
  .pill.done { border-color: #2E7D46; color: #1F5A32; }
  .lesson.dojo { background: #FFF8E6; border: 1.5px solid #E9C46A; }
  .lesson .badge { display: inline-block; margin-right: 8px; font-size: 13px; font-weight: 700; border-radius: 6px; padding: 2px 8px; background: #F6D78B; color: #5C3D00; vertical-align: 2px; }
  .lesson.locked { background: #F1F3F6; }
  .pill.next { border: 2.5px solid #7C4FD0; background: #F6F1FF; }
  .pill .nexttag { flex: none; margin-left: auto; font-size: 12px; font-weight: 700; color: #fff; background: #7C4FD0; border-radius: 999px; padding: 2px 9px; }
  .resume { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; background: #F6F1FF; border: 1.5px solid #C9B8EF; border-radius: 12px; padding: 12px 16px; margin: 6px auto 0; max-width: 900px; font-size: 15px; }
  .review { background: #EFF6FF; border: 1.5px solid #93C5FD; border-radius: 12px; padding: 12px 16px; margin: 10px auto 0; max-width: 900px; font-size: 15px; display: flex; flex-direction: column; gap: 8px; }
  .review .rvh { display: flex; align-items: center; justify-content: space-between; gap: 10px; color: #1E3A8A; }
  .review .rvskip { border: 1.5px solid #CBD5E1; background: #fff; color: #334155; border-radius: 999px; padding: 6px 14px; min-height: 36px; cursor: pointer; font-size: 14px; }
  .review .rvi { display: flex; align-items: center; justify-content: space-between; gap: 10px; background: #fff; border-radius: 10px; padding: 8px 12px; }
  .review .rvi button { border: 0; background: #1D4ED8; color: #fff; font-weight: 700; border-radius: 10px; padding: 8px 16px; min-height: 40px; cursor: pointer; font-size: 14px; }
  .pill.extra { border: 1.5px dashed #2E9E5B; background: #F0FDF4; }
  .pill.extra .no { background: #DCFCE7; color: #14532D; }
  .errtip { background: #FFFBEB; border: 2px solid #F59E0B; border-radius: 10px; padding: 10px 12px; font-size: 14px; line-height: 1.6; display: flex; flex-direction: column; gap: 2px; }
  .errtip b { color: #92400E; }
  .extra-ask { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; text-align: left !important; background: #F0FDF4 !important; border-color: #86EFAC !important; color: #14532D !important; }
  .extra-ask button { border: 0; background: #15803D; color: #fff; font-weight: 700; border-radius: 10px; padding: 8px 14px; min-height: 40px; cursor: pointer; font-size: 14px; }
  .resume button { border: 0; background: #7C4FD0; color: #fff; font-weight: 700; border-radius: 10px; padding: 9px 18px; min-height: 42px; cursor: pointer; font-size: 15px; }
  .lesson.locked .lt { color: #4B5563; }
  .lesson .lockmsg { font-size: 14px; color: #4B5563; }
  .pill:disabled { cursor: not-allowed; background: #F1F3F6; color: #6B7280; border-color: #D5DAE1; }
  .pill:disabled:hover { background: #F1F3F6; border-color: #D5DAE1; }
  /* スライド */
  .slides { flex: 1; overflow: auto; display: flex; justify-content: center; padding: 20px; }
  .slide { width: 100%; max-width: 980px; max-height: 100%; padding: 22px 30px 18px; display: flex; flex-direction: column; gap: 14px; overflow: hidden; }
  .slide .scroll { flex: 1 1 auto; min-height: 0; overflow: auto; display: flex; flex-direction: column; gap: 14px; }
  .slide .media { flex: 1 1 auto; min-height: 150px; align-items: stretch !important; }
  .slide .media figure { min-height: 0; }
  .slide figure img { display: block; flex: 1 1 0; min-height: 0; width: 100%; object-fit: contain; object-position: center top; cursor: zoom-in; }
  .slide .media pre.code { max-height: none; }
  .zoom { position: absolute; inset: 0; z-index: 6; background: rgba(0,0,0,.6); overflow: auto; display: flex; justify-content: center; align-items: flex-start; padding: 24px; cursor: zoom-out; }
  .zoom img { max-width: 100%; background: #fff; border-radius: 10px; }
  .slide .meta { display: flex; justify-content: space-between; font-size: 13px; color: #555B63; }
  .slide h1 { margin: 0; font-size: 26px; line-height: 1.35; }
  .slide p { margin: 0; font-size: 17px; line-height: 1.8; }
  .slide .nav { flex: none; margin-top: auto; padding-top: 12px; border-top: 1px solid #EEF0F3; display: flex; justify-content: space-between; align-items: center; gap: 12px; }
  .slide .keyh { font-size: 12px; color: #6B7280; }
  @media (max-height: 700px) {
    .slides { padding: 10px 20px; }
    .slide { padding: 14px 24px 12px; gap: 10px; }
    .slide h1 { font-size: 22px; }
    .slide p { font-size: 15px; line-height: 1.65; }
    .slide .scroll { gap: 10px; }
    .slide pre.code { font-size: 14px; line-height: 1.6; padding: 10px 14px; }
    .slide .nav { padding-top: 8px; }
    .bigbtn { min-height: 44px; padding: 9px 22px; }
  }
  .dots { display: flex; gap: 8px; }
  .dot { width: 10px; height: 10px; border-radius: 50%; background: #C5CCD6; }
  .dot.on { background: #7C4FD0; }
  .bigbtn { border: none; border-radius: 10px; padding: 11px 26px; background: #7C4FD0; color: #fff; font-weight: 700; min-height: 48px; font-size: 16px; }
  .bigbtn.sub { background: #fff; color: #1F2328; border: 1.5px solid #C5CCD6; }
  pre.code { margin: 0; background: #1E1F22; color: #D7DAE0; border-radius: 10px; padding: 14px 16px; font-family: "BIZ UDGothic", Consolas, Menlo, monospace; font-size: 16px; line-height: 1.75; overflow: auto; white-space: pre; }
  /* 演習 */
  .ex { flex: 1; display: flex; gap: 12px; padding: 12px; min-height: 0; overflow: hidden; }
  .ex > * { min-height: 0; max-height: 100%; }
  @media (max-width: 900px) { .ex { flex-wrap: wrap; overflow: auto; } .ex > * { max-height: none; } }
  @media (max-height: 700px) { .stage { max-height: 170px; } .ex { padding: 8px; gap: 8px; } .task { padding: 12px; gap: 8px; } .judge { padding: 10px; gap: 8px; } }
  .task { flex: 1 1 280px; max-width: 330px; min-width: 0; padding: 16px; display: flex; flex-direction: column; gap: 12px; overflow: auto; }
  .task .crumb2 { font-size: 13px; color: #555B63; }
  .task h2 { margin: 0; font-size: 20px; line-height: 1.4; }
  .goals { background: #F3EFFC; border-radius: 10px; padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; font-size: 14px; line-height: 1.6; }
  .goals b { color: #4B23A3; }
  .hints { display: flex; flex-direction: column; gap: 6px; }
  .hint { background: #FFF6E0; border-radius: 8px; padding: 8px 10px; font-size: 14px; line-height: 1.6; color: #4A3500; }
  .tbtn { border: 1.5px solid #C5CCD6; border-radius: 8px; padding: 8px 10px; background: #fff; color: #1F2328; min-height: 44px; }
  .tbtn.hintb { border-color: #E0A43A; background: #FFF6E0; color: #6B4A00; font-weight: 700; }
  .tbtn:disabled { opacity: .55; cursor: default; }
  .edcol { flex: 999 1 440px; min-width: 0; display: flex; flex-direction: column; background: #1E1F22; border-radius: 12px; overflow: hidden; }
  .edtop { display: flex; justify-content: space-between; align-items: center; padding: 10px 14px; border-bottom: 1px solid #2B2D31; color: #AEB4BE; font-size: 13px; gap: 8px; }
  .edtop .lang { background: #855CD6; color: #fff; border-radius: 8px; padding: 6px 12px; font-weight: 700; }
  .editor { flex: 1 1 auto; min-height: 0; display: flex; overflow: hidden; }
  .gutter { flex: none; padding: 12px 10px; background: #18191C; color: #5F6670; text-align: right; font-family: "BIZ UDGothic", Consolas, Menlo, monospace; font-size: 16px; line-height: 1.75; white-space: pre; overflow: hidden; user-select: none; }
  .edwrap { position: relative; flex: 1 1 auto; min-width: 0; overflow: hidden; }
  .edwrap pre, .edwrap textarea { position: absolute; inset: 0; margin: 0; padding: 12px 14px; font-family: "BIZ UDGothic", Consolas, Menlo, monospace; font-size: 16px; line-height: 1.75; white-space: pre; overflow: auto; tab-size: 4; border: 0; }
  .edwrap pre { color: #D7DAE0; pointer-events: none; }
  .edwrap textarea { background: transparent; color: transparent; caret-color: #F5F6F8; resize: none; outline: none; }
  .edwrap textarea::selection { background: rgba(160,130,255,.35); }
  .edfoot { display: flex; gap: 8px; padding: 10px 12px; border-top: 1px solid #2B2D31; flex-wrap: wrap; }
  .eb { border: 1px solid #3A3D44; border-radius: 8px; padding: 9px 14px; background: #2B2D31; color: #D7DAE0; min-height: 44px; }
  .eb.go { border-color: #4CBF56; color: #9BE6A4; }
  .eb.stop { border-color: #E5484D; color: #FFB3B5; }
  .errline { background: rgba(229,72,77,.25); }
  .errline.look { background: rgba(255,196,61,.24); }
  .ig { box-shadow: inset 1px 0 0 #4B5160; }
  .res .why { white-space: pre-line; }
  .moveok { background: #E3F3E8; color: #1F5A32; border: 1.5px solid #86C79A; border-radius: 8px; padding: 8px 10px; font-size: 14px; font-weight: 700; line-height: 1.6; }
  .helpnow { display: flex; flex-wrap: wrap; gap: 8px; }
  .helpnow button { font: inherit; font-size: 14px; font-weight: 700; border: 1.5px solid #E0A84A; background: #FFF6E0; color: #5C3D00; border-radius: 8px; padding: 8px 12px; cursor: pointer; }
  .side { flex: 1 1 320px; max-width: 420px; min-width: 0; display: flex; flex-direction: column; gap: 12px; }
  .slide .body .em { color: #4B23A3; background: #EFE8FC; border-radius: 6px; padding: 1px 6px; font-weight: 800; }
  .stagebox { padding: 10px; display: flex; flex-direction: column; gap: 6px; }
  .stagefocus { border-radius: 10px; outline: none; border: 2px solid transparent; }
  .stagefocus:focus { border-color: #7C4FD0; }
  .stagehint { font-size: 12px; color: #6B7280; text-align: center; }
  .stagefocus:focus + .stagehint { color: #4B23A3; font-weight: 700; }
  .askbox { background: #F3EFFC; border-radius: 8px; padding: 8px; display: flex; flex-direction: column; gap: 6px; }
  .askq { font-size: 14px; font-weight: 700; color: #3B2C82; }
  .askrow { display: flex; gap: 6px; }
  .askin { flex: 1; min-width: 0; min-height: 38px; border: 1.5px solid #C9B8EF; border-radius: 8px; padding: 0 10px; font: inherit; }
  .askok { border: none; border-radius: 8px; padding: 0 14px; background: #7C4FD0; color: #fff; font-weight: 700; }
  .stage { width: 100%; aspect-ratio: 4 / 3; max-height: min(260px, 34vh); border-radius: 8px; background: #DCEFFF; object-fit: contain; display: block; }
  .judge { flex: 1 1 auto; padding: 14px; display: flex; flex-direction: column; gap: 10px; overflow: auto; min-height: 0; }
  .jbtn { border: none; border-radius: 10px; padding: 12px; background: #2E7D46; color: #fff; font-weight: 700; font-size: 16px; min-height: 48px; }
  .judge .jbtn { position: sticky; top: -14px; z-index: 2; flex: none; box-shadow: 0 -14px 0 #fff, 0 6px 0 #fff; }
  .jbtn:disabled { opacity: .6; cursor: default; }
  .jnote { font-size: 13px; color: #555B63; line-height: 1.6; }
  .sum { font-weight: 700; font-size: 15px; border-radius: 8px; padding: 8px 10px; background: #FDE7DD; color: #9A330A; }
  .sum.run { background: #EEF0F3; color: #374151; font-weight: 400; }
  .results { display: flex; flex-direction: column; gap: 8px; }
  .res { display: flex; gap: 8px; align-items: flex-start; font-size: 14px; line-height: 1.55; }
  .res .ic { flex: none; width: 20px; height: 20px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; font-size: 13px; font-weight: 700; margin-top: 1px; }
  .res.ok .ic { background: #E3F3E8; color: #2E7D46; }
  .res.ng .ic { background: #FDE7DD; color: #C2410C; }
  .res.ng .lb { font-weight: 700; color: #9A330A; }
  .res .why { display: block; font-weight: 400; color: #4A3500; background: #FFF6E0; border-radius: 6px; padding: 6px 8px; margin-top: 4px; }
  .ai { border-top: 1px dashed #C5CCD6; padding-top: 10px; display: flex; flex-direction: column; gap: 8px; }
  .ai textarea { width: 100%; min-height: 56px; border: 1.5px solid #C9B8EF; border-radius: 8px; padding: 8px; font: inherit; resize: vertical; }
  .ai .ab { border: 1.5px solid #C9B8EF; border-radius: 8px; padding: 8px; background: #fff; color: #4B23A3; font-weight: 700; min-height: 44px; }
  .ai .reply { background: #F3EFFC; border-radius: 8px; padding: 8px 10px; font-size: 14px; line-height: 1.7; white-space: pre-wrap; }
  .ai .lock { font-size: 13px; color: #555B63; }
  /* 重ねる画面 */
  .over { position: absolute; inset: 0; background: rgba(0,0,0,.45); display: flex; align-items: center; justify-content: center; padding: 20px; z-index: 5; }
  .box { width: 100%; max-width: 520px; background: #fff; border-radius: 16px; padding: 26px 30px; display: flex; flex-direction: column; align-items: center; gap: 14px; text-align: center; }
  .box h1 { margin: 0; font-size: 30px; color: #1F5A32; }
  .box .row { display: flex; gap: 10px; flex-wrap: wrap; justify-content: center; }
  .box .small { font-size: 13px; color: #555B63; line-height: 1.6; }
  /* コードの色（Scratchのブロックと同じ） */
  .k-ev { color: #FFCC33; font-weight: 700; } .k-ct { color: #FFB547; font-weight: 700; } .k-mo { color: #6AA8FF; } .k-lo { color: #B48CFF; }
  .k-sn { color: #E08AE0; } .k-se { color: #6FC8E8; } .k-op { color: #74D67E; } .k-va { color: #FFA04D; }
  .k-li { color: #FF8A5C; } .k-pe { color: #3FD9A8; } .k-fn { color: #FF7A99; } .k-st { color: #C3E88D; }
  .k-nu { color: #F5F6F8; } .k-cm { color: #6B7280; } .k-mk { color: #4A4F57; } .k-zen { color: #FF6B6F; text-decoration: underline wavy #FF6B6F; }
  .edwrap pre .k-ev, .edwrap pre .k-ct { font-weight: 400; -webkit-text-stroke: .45px currentColor; }
  `;

  const host = document.createElement('div');
  host.id = 'blockai-learn';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>${CSS}${window.BlockView ? window.BlockView.CSS : ''}
  .bvslide { flex: 1 1 100%; min-width: 0; }
  .bvslide .bv-cd { font-size: 15px; }
  .bvpane { position: absolute; inset: 0; z-index: 3; background: #fff; overflow: auto; padding: 12px 14px; }
  .bvpane .bvtip { font-size: 13px; color: #555B63; margin: 0 0 8px; }
  .editor { position: relative; }
  /* ならべかえ */
  .pz { position: absolute; inset: 0; z-index: 6; background: #1E1F22; color: #D7DAE0; display: flex; flex-direction: column; overflow: auto; padding: 12px 14px; gap: 10px; user-select: none; -webkit-user-select: none; }
  .pz .pzh { display: flex; align-items: center; justify-content: space-between; gap: 10px; font-size: 14px; line-height: 1.6; background: #2B2D31; border-radius: 8px; padding: 8px 12px; }
  .pz .pzh button { font: inherit; font-weight: 700; border: 1px solid #5A5E68; background: #3A3D44; color: #fff; border-radius: 8px; padding: 6px 12px; cursor: pointer; white-space: nowrap; }
  .pz .area { position: relative; display: flex; flex-direction: column; gap: 5px; padding: 8px; border: 2px dashed #4B5160; border-radius: 10px; min-height: 120px; background-image: repeating-linear-gradient(90deg, #343842 0 1px, transparent 1px 36px); background-position: 8px 0; }
  .pz .ln { display: flex; align-items: center; gap: 8px; width: fit-content; max-width: 100%; min-height: 36px; box-sizing: border-box; border-radius: 7px; padding: 3px 6px 3px 10px; font-family: "BIZ UDGothic", Consolas, Menlo, monospace; font-size: 15px; white-space: pre; background: #33363D; border: 1.5px solid #5A5E68; cursor: grab; touch-action: none; }
  .pz .ln.lock { background: transparent; border-color: transparent; opacity: .75; cursor: default; min-height: 26px; }
  .pz .ln.bad { background: #5C4A1E; border-color: #FFC43D; }
  .pz .ln .bs { display: flex; gap: 3px; margin-left: 6px; }
  .pz .ln .bs button { font: 12px/1 sans-serif; min-width: 26px; height: 26px; border-radius: 6px; border: 1px solid #5A5E68; background: #24262B; color: #D7DAE0; cursor: pointer; padding: 0; }
  .pz .ln .bs button:hover, .pz .ln .bs button:focus-visible { background: #6D4AC9; color: #fff; }
  .pz .empty { color: #9CA3AF; font-size: 14px; padding: 10px 6px; }
  .pz .tray { display: flex; flex-direction: column; gap: 6px; }
  .pz .tray b { font-size: 14px; color: #C9B8FF; }
  .pz .tray .ln { background: #3B2F63; border-color: #8E73DB; }
  .pz .mark { position: absolute; height: 4px; border-radius: 2px; background: #FFC43D; pointer-events: none; min-width: 160px; }
  .pz .ghost { position: fixed; z-index: 50; pointer-events: none; opacity: .92; box-shadow: 0 6px 18px rgba(0,0,0,.45); }
  .root.pzon .ea-bar, .root.pzon .eb.bvtoggle { display: none; }
  .uses { display: flex; flex-direction: column; gap: 0; flex: none; }
  .uses .ul { font-size: 12px; font-weight: 700; color: #4B23A3; margin-bottom: 4px; }
  .uses .ui { display: flex; flex-direction: column; gap: 3px; padding: 7px 0; border-top: 1px solid #EEF0F3; }
  .uses .uc { font-family: "BIZ UDGothic", Consolas, Menlo, monospace; font-size: 12.5px; background: #1E1F23; color: #E6E6E6; border-radius: 5px; padding: 3px 8px; white-space: pre; align-self: flex-start; max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
  .uses .un { font-size: 11.5px; color: #555B63; line-height: 1.5; }
  .uses .uw { font-size: 11.5px; color: #4B23A3; line-height: 1.5; }
  .uses .uw:empty { display: none; }
  .slide .bv-words { margin-top: 4px; }
  .uses .bv-blk { font-size: 12px; padding: 3px 8px; }
  .qz { flex: 1; overflow: auto; padding: 20px; display: flex; justify-content: center; align-items: flex-start; }
  .qcard { width: 100%; max-width: 820px; padding: 22px 28px; display: flex; flex-direction: column; gap: 12px; }
  .qbadge { align-self: flex-start; font-size: 12px; font-weight: 700; color: #6B4A00; background: #FFF1CC; border-radius: 999px; padding: 2px 10px; }
  .qtitle { margin: 0; font-size: 22px; }
  .qtext { margin: 0; font-size: 16px; line-height: 1.7; white-space: pre-wrap; }
  .qchoices { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 10px; }
  .qch { text-align: left; border: 2px solid #C5CCD6; background: #fff; border-radius: 12px; padding: 12px 14px; min-height: 56px; cursor: pointer; display: flex; align-items: center; gap: 10px; font: inherit; font-size: 15px; color: #1F2328; }
  .qch:hover { border-color: #7C4FD0; background: #FAF8FE; }
  .qch .qk { flex: none; width: 26px; height: 26px; border-radius: 50%; background: #EEF0F3; color: #374151; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 13px; }
  .qch.ok { border-color: #2E7D46; background: #E3F3E8; }
  .qch.ng { border-color: #E5484D; background: #FDE7DD; }
  /* 動きでの反応（「視差効果を減らす」設定のPCでは動かさない） */
  @media (prefers-reduced-motion: no-preference) {
    .qch.ok { animation: bai-pop .45s cubic-bezier(.2,1.4,.4,1); }
    .qch.ng { animation: bai-shake .4s ease; }
    .over.clear:not(.hidden) .box { animation: bai-in .35s cubic-bezier(.2,1.3,.4,1); }
    .over.clear:not(.hidden) h1 { animation: bai-bounce .7s .1s cubic-bezier(.2,1.6,.4,1) both; }
    .clear-list > div { animation: bai-up .3s ease both; }
    .clear-list > div:nth-child(2) { animation-delay: .08s; } .clear-list > div:nth-child(3) { animation-delay: .16s; } .clear-list > div:nth-child(n+4) { animation-delay: .24s; }
    .clear-big { animation: bai-pop .6s .25s cubic-bezier(.2,1.5,.4,1) both; }
    .results .res { animation: bai-up .25s ease both; }
    .results .res.ng .ic { animation: bai-shake .4s ease; }
    .pill.next .nexttag { animation: bai-beat 1.6s ease-in-out infinite; }
    .pill.done.justdone { animation: bai-pop .5s cubic-bezier(.2,1.5,.4,1); }
    .bai-confetti { position: absolute; top: -12px; width: 9px; height: 14px; border-radius: 2px; pointer-events: none; z-index: 7; animation: bai-fall var(--d) var(--w) cubic-bezier(.3,.6,.5,1) forwards; }
  }
  @keyframes bai-pop { 0% { transform: scale(1); } 40% { transform: scale(1.06); } 100% { transform: scale(1); } }
  @keyframes bai-shake { 0%, 100% { transform: translateX(0); } 20% { transform: translateX(-7px); } 40% { transform: translateX(6px); } 60% { transform: translateX(-4px); } 80% { transform: translateX(3px); } }
  @keyframes bai-in { from { transform: scale(.85) translateY(12px); opacity: 0; } to { transform: none; opacity: 1; } }
  @keyframes bai-bounce { 0% { transform: scale(.4); opacity: 0; } 60% { transform: scale(1.15); opacity: 1; } 100% { transform: scale(1); } }
  @keyframes bai-up { from { transform: translateY(6px); opacity: 0; } to { transform: none; opacity: 1; } }
  @keyframes bai-beat { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.08); } }
  @keyframes bai-fall { 0% { transform: translate(0, 0) rotate(0); opacity: 1; } 100% { transform: translate(var(--x), 105vh) rotate(var(--r)); opacity: .9; } }
  .qch .qc { font-family: "BIZ UDGothic", Consolas, Menlo, monospace; background: #1E1F23; color: #E6E6E6; border-radius: 6px; padding: 4px 10px; white-space: pre; }
  .qfb { border-radius: 10px; padding: 10px 14px; font-size: 15px; line-height: 1.7; white-space: pre-wrap; }
  .qfb.ok { background: #E3F3E8; color: #1F5A32; }
  .qfb.ng { background: #FFF1CC; color: #5C3B00; }
  .qnav { display: flex; justify-content: space-between; gap: 10px; margin-top: 6px; }
  .refv { flex: 1; overflow: auto; padding: 20px; }
  .refv > * { max-width: 980px; margin-left: auto; margin-right: auto; }
  .refv .grp { background: #fff; border: 1px solid #DDE1E8; border-radius: 12px; padding: 14px 16px; margin-bottom: 14px; }
  .refv .grp h2 { margin: 0 0 10px; font-size: 17px; display: flex; align-items: center; gap: 8px; }
  .refv .grp h2 i { width: 14px; height: 14px; border-radius: 50%; display: inline-block; }
  .refv .item { padding: 8px 0; border-top: 1px solid #EEF0F3; }
  .refv .item:first-of-type { border-top: none; }
  .refv .note { font-size: 13px; color: #555B63; margin: 2px 0 0 36px; }
  </style>
  <div class="root hidden">
    <header>
      <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap">
        <span class="ttl">学習モード</span>
        <span class="crumb"></span>
      </div>
      <div style="display:flex;gap:8px">
        <span class="who" style="align-self:center;font-size:13px;opacity:.9"></span>
        <button class="hb ghost logout hidden" type="button">ログアウト</button>
        <button class="hb ghost sound" type="button" title="効果音のオン・オフ">🔊 音</button>
        <button class="hb ghost go-ref" type="button">対応表</button>
        <button class="hb ghost go-home" type="button">一覧</button>
        <button class="hb quit" type="button">学習をやめる</button>
      </div>
    </header>
    <main>
      <section class="home"></section>
      <section class="slides hidden"><div class="slide card"></div></section>
      <section class="refv hidden"></section>
      <section class="qz hidden"><div class="qcard card">
        <div class="crumb2 qcrumb"></div>
        <div class="qbadge">えらぶ問題</div>
        <h2 class="qtitle"></h2>
        <p class="qtext"></p>
        <div class="qcode"></div>
        <div class="qchoices"></div>
        <div class="qfb hidden"></div>
        <div class="qnav"><button class="bigbtn sub qslides" type="button">スライドを見直す</button><button class="bigbtn qnext hidden" type="button">次へ</button></div>
      </div></section>
      <section class="ex hidden">
        <div class="task card">
          <div class="crumb2"></div>
          <h2 class="ex-title"></h2>
          <div class="goals"></div>
          <div class="uses"></div>
          <div class="hints"></div>
          <div style="margin-top:auto;display:flex;flex-direction:column;gap:8px">
            <button class="tbtn hintb" type="button">ヒントを見る</button>
            <button class="tbtn re-slides" type="button">スライドを見直す</button>
            <button class="tbtn reset" type="button">最初の状態にもどす</button>
          </div>
        </div>
        <div class="edcol">
          <div class="edtop"><span class="lang">Python</span><span class="spr"></span></div>
          <div class="editor"><div class="gutter">1</div><div class="edwrap"><pre class="hl"></pre><textarea class="code" spellcheck="false" autocomplete="off" autocapitalize="off"></textarea></div></div>
          <div class="edfoot">
            <button class="eb go" type="button">▶ 動かしてみる</button>
            <button class="eb stop" type="button">■ 止める</button>
            <button class="eb bvtoggle" type="button">ブロックと見比べる</button>
            <button class="eb peek" type="button">Scratchの画面で見る</button>
          </div>
        </div>
        <div class="side">
          <div class="stagebox card">
            <div class="stagefocus" tabindex="0" title="クリックすると、キーで動かせます"><img class="stage" alt="ステージ" draggable="false"></div>
            <div class="stagehint">ステージをクリックすると、キーで動かせるよ</div>
            <div class="askbox hidden"><div class="askq"></div><div class="askrow"><input class="askin" type="text" placeholder="答えを書いてEnter"><button class="askok" type="button">送る</button></div></div>
          </div>
          <div class="judge card">
            <button class="jbtn" type="button">できた！判定する</button>
            <div class="jnote">プログラムを実際に動かして、目標ができているか確かめるよ。</div>
            <div class="results"></div>
            <div class="ai">
              <div class="lock">判定で${AI_AFTER_FAILS}回うまくいかなかったら、AIにヒントを聞けるよ。</div>
              <div class="open hidden" style="display:flex;flex-direction:column;gap:8px">
                <textarea placeholder="わからないところを書いてね"></textarea>
                <button class="ab" type="button">AIにヒントを聞く</button>
                <div class="reply hidden"></div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
    <div class="over clear hidden"><div class="box">
      <h1>クリア！</h1><div class="clear-title"></div>
      <div class="clear-list" style="align-self:stretch;text-align:left;display:flex;flex-direction:column;gap:6px;background:#F6F7F9;border-radius:10px;padding:12px 16px"></div>
      <div class="row"><button class="bigbtn sub again" type="button">もう一度ためす</button><button class="bigbtn next" type="button">次へ</button></div>
      <div class="small clear-note"></div>
    </div></div>
    <div class="over confirm hidden"><div class="box">
      <div style="font-size:18px;font-weight:700">学習をやめますか？</div>
      <div class="small">いまの演習で書いたコードは保存されません。このタブが閉じて、もとの作品のタブにもどります。</div>
      <div class="row"><button class="bigbtn sub no" type="button">続ける</button><button class="bigbtn yes" type="button">やめる</button></div>
    </div></div>
  </div>`;
  (document.body || document.documentElement).appendChild(host);
  const $ = (s) => root.querySelector(s);
  const el = {
    root: $('.root'), crumb: $('.crumb'), home: $('.home'), slides: $('.slides'), slide: $('.slide'), ex: $('.ex'),
    crumb2: $('.crumb2'), exTitle: $('.ex-title'), goals: $('.goals'), hints: $('.hints'), hintBtn: $('.hintb'),
    ta: $('textarea.code'), hl: $('pre.hl'), gutter: $('.gutter'), spr: $('.spr'), stage: $('.stage'),
    judgeBtn: $('.jbtn'), results: $('.results'), aiLock: $('.ai .lock'), aiOpen: $('.ai .open'), aiIn: $('.ai textarea'),
    aiBtn: $('.ai .ab'), aiReply: $('.ai .reply'), clear: $('.over.clear'), confirm: $('.over.confirm')
  };

  let course = null;
  let lesson = null;
  let slideIdx = 0;
  let ex = null;
  let pz = null; // ならべかえ中：{ rescue, own, rows:[{text,ind}], tray:[] }
  const pzSaved = {}; // できたならべかえ（もう一度開いたとき、完成した形を見せる）
  let exIdx = 0;
  let fails = 0;
  let hintsShown = 0;
  // いま開いている問題の種類：main（ふつうの問題）／extra（おかわり問題）／review（前回むずかしかった問題をもう1回）
  let mode = 'main';
  let exStart = 0; // 問題を開いた時刻（かかった時間の記録に使う）
  let lastErr = '', sameErr = 0; // 同じまちがいが続いた回数（2回でそのまちがい専用のヒントを出す）
  let prog = { cleared: {}, tries: {}, rev: {} }; // サーバーの進み具合（挑戦回数など）
  let reviewQ = []; // 「もう1回」の残り
  let busy = false;
  const cleared = new Set(); // ログインしていればサーバーの記録、していなければこのタブのあいだだけ
  const isStudent = () => { const u = window.BlockAuth && window.BlockAuth.user(); return !!(u && u.role === 'student'); };
  async function authApi(body) {
    const A = window.BlockAuth;
    if (!A || !A.token()) return null;
    try {
      const r = await fetch('/api/auth', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + A.token() }, body: JSON.stringify(body) });
      return await r.json();
    } catch (e) { return null; }
  }
  async function loadProgress() {
    cleared.clear();
    if (!isStudent()) return;
    const d = await authApi({ action: 'myProgress' });
    if (d && d.ok && d.progress) { prog = Object.assign({ cleared: {}, tries: {}, rev: {} }, d.progress); Object.keys(prog.cleared).forEach((k) => cleared.add(k)); }
  }
  // 順番に解放：生徒は、前のレッスンの演習をぜんぶクリアすると次が開く（先生・ログインなしは全部開く）
  const allLessons = () => course.steps.reduce((a, st) => a.concat(st.lessons), []);
  // bridge：あとから足した練習問題。もう先のレッスンに進んでいる子には、やらなくてもよいものとして扱う
  const passedBy = (ls) => { const all = allLessons(); return all.slice(all.indexOf(ls) + 1).some((x) => x.exercises.some((e) => cleared.has(e.id))); };
  // （同じレッスンで、その練習より後ろの問題をクリアしていても、やったものとして扱う）
  const laterInLesson = (ls, e) => { const i = ls.exercises.indexOf(e); return i >= 0 && ls.exercises.slice(i + 1).some((x) => cleared.has(x.id)); };
  const exDone = (ls, e) => cleared.has(e.id) || (!!e.bridge && (laterInLesson(ls, e) || passedBy(ls)));
  const lessonDone = (ls) => ls.exercises.every((e) => exDone(ls, e));
  const listNow = () => (mode === 'extra' ? (lesson.extra || []) : mode === 'review' ? [ex] : lesson.exercises);
  // つまずいたレッスン：3回以上挑戦した問題が2つ以上（おかわり問題をすすめる）
  const struggled = (ls) => ls.exercises.filter((e) => (prog.tries[e.id] || 0) >= 3).length >= 2;
  const today = () => { const d = new Date(Date.now() + 9 * 3600e3); return d.toISOString().slice(0, 10); };
  const dayOf = (t) => new Date(Number(t) + 9 * 3600e3).toISOString().slice(0, 10);
  // 前回むずかしかった問題：前の日にクリアしたうち、3回以上挑戦して、まだ「もう1回」していないもの（多い順に2つ）
  function reviewList() {
    if (!isStudent()) return [];
    const out = [];
    allLessons().forEach((ls) => ls.exercises.forEach((e, i) => {
      const t = prog.cleared[e.id];
      if (e.type === 'quiz' || !t || dayOf(t) === today() || (prog.tries[e.id] || 0) < 3) return;
      if (prog.rev[e.id] && prog.rev[e.id] > t) return;
      out.push({ ls, i, n: prog.tries[e.id] });
    }));
    return out.sort((a, b) => b.n - a.n).slice(0, 2);
  }
  const reviewSkipKey = () => { const u = window.BlockAuth && window.BlockAuth.user(); return 'bai.review.skip.' + ((u && u.id) || 'guest'); };
  // まちがいの種類（エラーの文から決める）
  function errKind(msg, lineText) {
    const m = String(msg || '');
    const lt = String(lineText || '').split('#')[0].trim();
    if (/「:」を付け|：」を付け/.test(m)) return 'colon';
    if (/^(if|elif|else|for|while|def)\b/.test(lt) && !/:$/.test(lt)) return 'colon';
    if (/字下げ|段下げ/.test(m)) return 'indent';
    if (/全角/.test(m)) return 'zen';
    if (/「==」/.test(m)) return 'eq';
    if (/カッコ|「\)」|「\]」|閉じていません|文字の終わり|がありません$/.test(m) && !/という(命令|関数)/.test(m)) return 'paren';
    if (/という(命令|関数)はありません|」は使えません/.test(m)) return 'name';
    return 'syntax';
  }
  const ERR_TIP = {
    colon: 'if・while・for・def や「〜とき」の行は、さいごに「:」（コロン）がいるよ。Scratchのブロックの、口がひらいているところだね。',
    indent: '「:」で終わる行の下は、スペース4つ分さげて書くよ。Tabキーを1回押すと、スペース4つ分（1段）さがるよ（2段なら2回、もどすときは Shift＋Tab）。さげた行が、ブロックの口の中に入る命令になるよ。',
    paren: '( と )、" と " は、かならずペアだよ。1つずつ指でおさえて数えてみよう。',
    eq: 'くらべるときは「==」、変数に入れるときは「=」だよ。if のうしろは「==」。',
    zen: '日本語入力のまま、数字や記号を打っていないかな？ 半角（英数）に切りかえて打ちなおそう。',
    name: '命令の名前のつづりを、スライドの例と1文字ずつ見くらべよう。1文字ちがうだけで、別の名前になるよ。',
    syntax: '赤い行と、その上の行をよく見て、スライドの書き方と見くらべてみよう。',
    judge: '書き方は合っているけれど、動きが目標とちがうみたい。「動かす」で動きを見て、目標を1つずつ読みなおそう。'
  };
  // 同じまちがいが2回続いたら、そのまちがい専用のヒントを出す（問題ごとのヒントがあれば、そちらを出す）
  function noteErr(kind) {
    if (!kind) { lastErr = ''; sameErr = 0; return; }
    sameErr = kind === lastErr ? sameErr + 1 : 1;
    lastErr = kind;
    if (sameErr < 2) return;
    const text = (ex.tips && ex.tips[kind]) || ERR_TIP[kind];
    if (!text) return;
    const d = document.createElement('div');
    d.className = 'errtip';
    d.innerHTML = '<b>💡 ヒント</b><span></span>';
    d.querySelector('span').textContent = pz && kind === 'indent' ? '「:」で終わる行の中に入れる行は、1段右にずらすよ。Scratchの、口がひらいたブロックの中に入れるのと同じだよ。' : text;
    el.results.appendChild(d);
  }
  function isLocked(ls) {
    if (!isStudent()) return false;
    const all = allLessons();
    const k = all.indexOf(ls);
    return k > 0 && !lessonDone(all[k - 1]);
  }
  function nextLesson(ls) { const all = allLessons(); const k = all.indexOf(ls); return k >= 0 && k + 1 < all.length ? all[k + 1] : null; }
  function afterLast() {
    const nx = nextLesson(lesson);
    if (nx && lessonDone(lesson) && !isLocked(nx)) openSlides(nx, 0); else renderHome();
  }
  const lastLabel = () => { const nx = nextLesson(lesson); return nx && lessonDone(lesson) ? '次のレッスンへ' : '一覧にもどる'; };
  // 効果音（音のファイルは使わず、ブラウザでその場で作る）。オン・オフはこの端末に残す
  const sfx = (() => {
    let ctx = null;
    let on = true;
    try { on = localStorage.getItem('bai.sound') !== 'off'; } catch (e) { /* noop */ }
    function tone(freq, start, dur, type, vol) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type || 'sine';
      o.frequency.value = freq;
      const t = ctx.currentTime + start;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol || 0.12, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(ctx.destination);
      o.start(t); o.stop(t + dur + 0.05);
    }
    const SONGS = {
      ok: [[880, 0, 0.12], [1318.5, 0.09, 0.22]],                                   // ピンポン
      ng: [[311, 0, 0.18, 'triangle', 0.09], [262, 0.14, 0.26, 'triangle', 0.09]],  // ぶぶー（やさしめ）
      clear: [[523.3, 0, 0.12], [659.3, 0.1, 0.12], [784, 0.2, 0.12], [1046.5, 0.3, 0.32]],
      lesson: [[523.3, 0, 0.13], [659.3, 0.12, 0.13], [784, 0.24, 0.13], [1046.5, 0.36, 0.2], [784, 0.56, 0.12], [1046.5, 0.68, 0.45]]
    };
    function play(name) {
      if (!on) return;
      try {
        ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
        if (ctx.state === 'suspended') ctx.resume();
        (SONGS[name] || []).forEach((n) => tone(n[0], n[1], n[2], n[3] || 'sine', n[4]));
      } catch (e) { /* 音が出せない環境では何もしない */ }
    }
    return { play, get on() { return on; }, set on(v) { on = !!v; try { localStorage.setItem('bai.sound', on ? 'on' : 'off'); } catch (e) { /* noop */ } } };
  })();

  // 紙ふぶき（レッスンを全部クリアしたとき）
  function confetti(n) {
    try { if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return; } catch (e) { /* noop */ }
    const colors = ['#7C4FD0', '#FFBF00', '#4C97FF', '#59C059', '#FF6680', '#FF8C1A'];
    for (let k = 0; k < (n || 60); k++) {
      const d = document.createElement('div');
      d.className = 'bai-confetti';
      d.style.left = (Math.random() * 100) + '%';
      d.style.background = colors[k % colors.length];
      d.style.setProperty('--x', ((Math.random() - 0.5) * 240) + 'px');
      d.style.setProperty('--r', ((Math.random() - 0.5) * 1080) + 'deg');
      d.style.setProperty('--d', (1.6 + Math.random() * 1.4) + 's');
      d.style.setProperty('--w', (Math.random() * 0.4) + 's');
      el.root.appendChild(d);
      setTimeout(() => d.remove(), 3800);
    }
  }

  // 書きかけのコードを、この端末に残す（生徒ごと・課題ごと）。タブを閉じても続きから書ける
  const draftKey = (id) => { const u = window.BlockAuth && window.BlockAuth.user(); return 'bai.draft.' + ((u && u.id) || 'guest') + '.' + id; };
  const loadDraft = (id) => { try { return localStorage.getItem(draftKey(id)); } catch (e) { return null; } };
  const saveDraft = (id, code, starter) => { try { if (code === starter) localStorage.removeItem(draftKey(id)); else localStorage.setItem(draftKey(id), code); } catch (e) { /* noop */ } };
  let draftTimer = 0;
  function record(ok, more) {
    if (!isStudent() || !ex) return;
    const body = Object.assign({ action: 'record', ex: ex.id, ok: !!ok, hints: hintsShown || 0, sec: exStart ? Math.round((Date.now() - exStart) / 1000) : 0 }, more || {});
    authApi(body).then((d) => { if (d && d.ok && d.progress) prog = Object.assign({ rev: {} }, d.progress); });
  }
  // 保護者への報告文のための記録：AIに聞いたことの要点
  function logAi(q) {
    const A = window.BlockAuth;
    if (!isStudent() || !A || !A.token()) return;
    fetch('/api/activity', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + A.token() }, body: JSON.stringify({ action: 'log', kind: 'ai', from: 'learn', ex: ex ? ex.id : undefined, q }) }).catch(() => {});
  }
  const projectCache = {};

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function hlHtml(code) {
    try {
      return BC.highlight(code, 'py', {}).map((toks) => toks.map((t) => (t.c ? '<span class="k-' + t.c + '">' + esc(t.s) + '</span>' : esc(t.s))).join('')).join('\n');
    } catch (e) { return esc(code); }
  }

  function show(which) {
    el.home.classList.toggle('hidden', which !== 'home');
    el.slides.classList.toggle('hidden', which !== 'slides');
    el.ex.classList.toggle('hidden', which !== 'ex');
    $('.refv').classList.toggle('hidden', which !== 'ref');
    $('.qz').classList.toggle('hidden', which !== 'qz');
    if (which !== 'ex') closeBv();
    const gr = $('.go-ref'); if (gr) gr.textContent = '対応表';
    if (which !== 'ex') stopStage();
  }

  // ---------------------------------------------------------------
  // 一覧
  // ---------------------------------------------------------------
  // つぎにやる問題：まだクリアしていない、開いている問題のうち、いちばん前のもの
  function nextTarget() {
    for (const ls of allLessons()) {
      if (isLocked(ls)) return null;
      const i = ls.exercises.findIndex((e) => !exDone(ls, e));
      if (i >= 0) return { ls, i };
    }
    return null;
  }
  function renderHome() {
    show('home');
    el.crumb.textContent = '';
    el.home.innerHTML = '';
    const nav = document.createElement('div');
    nav.className = 'stepnav';
    el.home.appendChild(nav);
    const nt = cleared.size ? nextTarget() : null;
    if (nt) {
      const bar = document.createElement('div');
      bar.className = 'resume';
      bar.innerHTML = '<span></span><button type="button">続きから始める</button>';
      bar.querySelector('span').textContent = 'つぎは「' + nt.ls.title + '」の「' + nt.ls.exercises[nt.i].title + '」';
      bar.querySelector('button').addEventListener('click', () => openExercise(nt.ls, nt.i));
      el.home.appendChild(bar);
    }
    // 前回むずかしかった問題を、もう1回（授業の日に1回だけ。とばしてもよい）
    const rv = reviewList();
    let skipped = ''; try { skipped = localStorage.getItem(reviewSkipKey()) || ''; } catch (e) { /* noop */ }
    if (rv.length && skipped !== today()) {
      const box = document.createElement('div');
      box.className = 'review';
      box.innerHTML = '<div class="rvh"><b>🔁 前回むずかしかった問題を、もう1回</b><button type="button" class="rvskip">あとで</button></div>';
      rv.forEach((r, k) => {
        const row = document.createElement('div');
        row.className = 'rvi';
        row.innerHTML = '<span></span><button type="button">やってみる</button>';
        row.querySelector('span').textContent = r.ls.title.replace(/^レッスン\d+　/, '') + '　' + r.ls.exercises[r.i].title;
        row.querySelector('button').addEventListener('click', () => { reviewQ = rv.slice(k + 1); openExercise(r.ls, r.i, { review: true }); });
        box.appendChild(row);
      });
      box.querySelector('.rvskip').addEventListener('click', () => { try { localStorage.setItem(reviewSkipKey(), today()); } catch (e) { /* noop */ } box.remove(); });
      el.home.appendChild(box);
    }
    let nextPill = null;
    course.steps.forEach((st, si) => {
      const h = document.createElement('h2');
      h.textContent = st.title;
      const jb = document.createElement('button');
      jb.type = 'button';
      jb.textContent = st.title;
      jb.addEventListener('click', () => { el.home.scrollTo({ top: h.offsetTop - 12, behavior: 'smooth' }); });
      nav.appendChild(jb);
      el.home.appendChild(h);
      st.lessons.forEach((ls) => {
        const c = document.createElement('div');
        const locked = isLocked(ls);
        c.className = 'lesson card' + (ls.dojo ? ' dojo' : '') + (locked ? ' locked' : '');
        c.innerHTML = '<div class="lt"></div><div class="row"></div>';
        c.querySelector('.lt').textContent = (locked ? '🔒 ' : '') + ls.title;
        if (ls.dojo) c.querySelector('.lt').insertAdjacentHTML('afterbegin', '<span class="badge">道場</span>');
        if (locked) c.querySelector('.row').insertAdjacentHTML('beforebegin', '<div class="lockmsg">前のレッスンの演習をぜんぶクリアすると開きます。</div>');
        const nDone = ls.exercises.filter((e) => cleared.has(e.id)).length;
        if (nDone) {
          const tag = document.createElement('span');
          tag.style.cssText = 'margin-left:10px;font-size:13px;font-weight:700;border-radius:999px;padding:2px 10px;' + (nDone === ls.exercises.length ? 'background:#E3F3E8;color:#1F5A32' : 'background:#EEF0F3;color:#374151');
          tag.textContent = nDone === ls.exercises.length ? '✓ ぜんぶクリア' : nDone + ' / ' + ls.exercises.length + ' クリア';
          c.querySelector('.lt').appendChild(tag);
        }
        const row = c.querySelector('.row');
        const sb = document.createElement('button');
        sb.type = 'button'; sb.className = 'pill slides'; sb.textContent = 'スライド（' + ls.slides.length + '枚）';
        sb.disabled = locked;
        sb.addEventListener('click', () => openSlides(ls, 0));
        row.appendChild(sb);
        ls.exercises.forEach((e, i) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'pill' + (cleared.has(e.id) ? ' done' : '') + (ls.dojo ? ' test' : '');
          b.disabled = locked;
          const no = document.createElement('span');
          no.className = 'no';
          no.textContent = (cleared.has(e.id) ? '✓ ' : '') + (e.type === 'quiz' ? 'えらぶ' : '演習' + ls.exercises.slice(0, i + 1).filter((x) => x.type !== 'quiz').length);
          if (e.type === 'quiz') no.style.background = cleared.has(e.id) ? '' : '#FFF1CC';
          const tt = document.createElement('span');
          tt.textContent = e.title;
          b.append(no, tt);
          if (nt && nt.ls === ls && nt.i === i) { b.classList.add('next'); b.insertAdjacentHTML('beforeend', '<span class="nexttag">つぎはここ</span>'); nextPill = c; }
          b.addEventListener('click', () => openExercise(ls, i));
          row.appendChild(b);
        });
        // おかわり問題（レッスンをぜんぶクリアしたら出る。やらなくても先に進める）
        if (ls.extra && ls.extra.length && !locked && (lessonDone(ls) || !isStudent())) {
          ls.extra.forEach((e, i) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'pill extra' + (cleared.has(e.id) ? ' done' : '');
            const no = document.createElement('span');
            no.className = 'no';
            no.textContent = (cleared.has(e.id) ? '✓ ' : '') + 'おかわり' + (i + 1);
            const tt = document.createElement('span');
            tt.textContent = e.title;
            b.append(no, tt);
            b.addEventListener('click', () => openExercise(ls, i, { extra: true }));
            row.appendChild(b);
          });
        }
        el.home.appendChild(c);
      });
    });
    scrollToNext();
  }

  // 一覧を開いたら、「つぎはここ」のレッスンが見えるところまで動かす
  function scrollToNext() {
    const c = el.home.querySelector('.pill.next');
    const card = c && c.closest('.lesson');
    // 最初の画面に見えているときは動かさない（「続きから」の帯が見えるように）
    if (card && card.offsetTop + Math.min(card.offsetHeight, 300) > el.home.clientHeight) el.home.scrollTop = Math.max(0, card.offsetTop - 80);
  }

  // ---------------------------------------------------------------
  // スライド
  // ---------------------------------------------------------------
  document.addEventListener('keydown', (e) => {
    const z = el.root.querySelector('.zoom');
    if (z) { if (e.key === 'Escape' || e.key.startsWith('Arrow')) { e.preventDefault(); z.remove(); } return; }
    if (el.root.classList.contains('hidden') || el.slides.classList.contains('hidden') || !lesson || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); const b = el.slide.querySelector('.nx'); if (b) b.click(); }
    else if (e.key === 'ArrowLeft' && slideIdx > 0) { e.preventDefault(); openSlides(lesson, slideIdx - 1); }
  });
  function openSlides(ls, i) {
    lesson = ls;
    slideIdx = Math.max(0, Math.min(i, ls.slides.length - 1));
    show('slides');
    el.crumb.textContent = ls.title + '　›　スライド';
    const s = ls.slides[slideIdx];
    const last = slideIdx === ls.slides.length - 1;
    el.slide.innerHTML = '<div class="meta"><span></span><span class="cnt"></span></div><h1></h1><div class="scroll"><div class="body" style="display:flex;flex-direction:column;gap:12px"></div>' +
      '<div class="media" style="display:flex;gap:16px;flex-wrap:wrap;align-items:flex-start">' +
      (s.image ? '<figure style="margin:0;flex:1 1 280px;max-width:460px;display:flex;flex-direction:column;gap:6px"><figcaption style="font-size:13px;color:#555B63"></figcaption><img style="border:1px solid #D5DAE1;border-radius:10px;background:#F9F9F9" alt=""></figure>' : '') +
      (s.code ? (s.plain || !window.BlockView ? '<pre class="code" style="flex:1 1 300px;min-width:0"></pre>' : '<div class="bvslide"></div>') : '') + '</div></div>' +
      '<div class="nav"><div style="display:flex;align-items:center;gap:12px"><div class="dots"></div><span class="keyh">← → キーでもめくれます</span></div><div style="display:flex;gap:10px"><button class="bigbtn sub prev" type="button">戻る</button><button class="bigbtn nx" type="button"></button></div></div>';
    el.slide.querySelector('.meta span').textContent = ls.title;
    el.slide.querySelector('.cnt').textContent = 'スライド ' + (slideIdx + 1) + ' / ' + ls.slides.length;
    el.slide.querySelector('h1').textContent = s.title;
    // 【 】でかこんだところは、目立たせる（例：【Tabキーを1回】）
    String(s.text || '').split('\n').forEach((t) => {
      const p = document.createElement('p');
      String(t).split(/【(.+?)】/).forEach((part, k) => {
        if (k % 2) { const b = document.createElement('strong'); b.className = 'em'; b.textContent = part; p.appendChild(b); } else if (part) p.appendChild(document.createTextNode(part));
      });
      el.slide.querySelector('.body').appendChild(p);
    });
    // このスライドで初めて出てくる英語の意味
    if (window.BlockView && s.code) {
      const here = ls.id + ':' + i;
      const list = window.BlockView.wordsIn(s.code).filter((w) => wordFirst[w.name] === here);
      if (list.length) el.slide.querySelector('.body').insertAdjacentHTML('beforeend', window.BlockView.wordsBox(list, '新しく出てきた英語の意味'));
    }
    if (s.code && (s.plain || !window.BlockView)) el.slide.querySelector('pre.code').innerHTML = hlHtml(s.code);
    else if (s.code) el.slide.querySelector('.bvslide').innerHTML = window.BlockView.table(s.code, { highlight: (t) => (t.trim() ? hlHtml(t) : ' ') }) + (s.plain === false ? '' : '');
    if (s.image) {
      const img = el.slide.querySelector('figure img');
      img.src = '/learn/img/' + encodeURIComponent(s.image);
      img.alt = s.caption || 'ブロックの画像';
      el.slide.querySelector('figcaption').textContent = (s.caption || 'ブロック') + '　（クリックで大きく見る）';
      img.addEventListener('click', () => {
        const z = document.createElement('div');
        z.className = 'zoom';
        const big = document.createElement('img');
        big.src = img.src; big.alt = img.alt;
        z.appendChild(big);
        z.addEventListener('click', () => z.remove());
        el.root.appendChild(z);
      });
    }
    const dots = el.slide.querySelector('.dots');
    ls.slides.forEach((_, k) => { const d = document.createElement('span'); d.className = 'dot' + (k === slideIdx ? ' on' : ''); dots.appendChild(d); });
    const prev = el.slide.querySelector('.prev');
    prev.disabled = slideIdx === 0;
    prev.style.visibility = slideIdx === 0 ? 'hidden' : 'visible';
    prev.addEventListener('click', () => openSlides(ls, slideIdx - 1));
    const nx = el.slide.querySelector('.nx');
    nx.textContent = last ? '演習へ' : '次へ';
    nx.addEventListener('click', () => (last ? openExercise(ls, 0) : openSlides(ls, slideIdx + 1)));
  }

  // ---------------------------------------------------------------
  // 演習
  // ---------------------------------------------------------------
  async function getProject(name) {
    if (!projectCache[name]) {
      const r = await fetch('/learn/' + encodeURIComponent(name), { cache: 'no-cache' });
      if (!r.ok) throw new Error('課題の作品を読みこめません');
      projectCache[name] = await r.arrayBuffer();
    }
    return projectCache[name].slice(0);
  }

  const parseCode = (code) => (BC.parseWithDefs ? BC.parseWithDefs(code, 'py', {}) : BC.parse(code, 'py', {}));
  async function applyCode(sprite, code) {
    const r = parseCode(code);
    if (r.error) {
      const e = new Error((r.error.line ? r.error.line + '行目：' : '') + r.error.msg);
      e.line = r.error.line;
      throw e;
    }
    const cur = await bridge('getScripts', { sprite });
    const old = (cur.scripts || []).map((s) => s.topId);
    if (r.functions && r.functions.length) {
      // 自分で作った命令（定義ブロック）を先に作ってから、呼び出すスクリプトを置く
      await bridge('replaceScripts', { sprite, removeTopIds: old, scripts: [] }, 30000);
      for (const f of r.functions) await bridge('defineFunction', { sprite, name: f.name, params: f.params, body: f.body, warp: false }, 15000);
      await bridge('replaceScripts', { sprite, removeTopIds: [], scripts: r.scripts }, 30000);
    } else {
      await bridge('replaceScripts', { sprite, removeTopIds: old, scripts: r.scripts }, 30000);
    }
    return r;
  }

  async function openExercise(ls, i, opt) {
    opt = opt || {};
    lesson = ls;
    exIdx = i;
    mode = opt.extra ? 'extra' : opt.review ? 'review' : 'main';
    if (mode !== 'review') reviewQ = [];
    ex = mode === 'extra' ? ls.extra[i] : ls.exercises[i];
    exStart = Date.now();
    lastErr = ''; sameErr = 0;
    dropPuzzle();
    if (ex.type === 'quiz') { openQuiz(ls, i); return; }
    fails = 0;
    hintsShown = 0;
    show('ex');
    const crumb = mode === 'extra' ? ls.title + '　›　おかわり問題 ' + (i + 1) + ' / ' + ls.extra.length
      : mode === 'review' ? ls.title + '　›　もう1回（前回むずかしかった問題）' : ls.title + '　›　問題 ' + (i + 1) + ' / ' + ls.exercises.length;
    el.crumb.textContent = crumb;
    el.crumb2.textContent = crumb;
    el.exTitle.textContent = ex.title;
    el.goals.innerHTML = '<b>目標</b>';
    ex.goals.forEach((g, k) => { const s = document.createElement('span'); s.textContent = (k + 1) + '. ' + g; el.goals.appendChild(s); });
    renderUses();
    el.hints.innerHTML = '';
    el.hintBtn.disabled = !ex.hints.length;
    el.hintBtn.textContent = 'ヒントを見る（0 / ' + ex.hints.length + '）';
    el.spr.textContent = 'スプライト：' + ex.sprite;
    el.results.innerHTML = '';
    el.results.parentNode.querySelector('.jnote').classList.remove('hidden');
    el.aiIn.value = '';
    el.aiReply.classList.add('hidden');
    el.aiReply.textContent = '';
    updateAi();
    const starter = ex.starter[ex.sprite] || '';
    const draft = mode === 'review' || ex.order ? null : loadDraft(ex.id); // 「もう1回」は最初から
    el.ta.value = draft !== null ? draft : starter;
    errLine = 0;
    paint();
    if (assist) assist.refresh();
    toTop();
    caretToTodo();
    if (ex.order) openPuzzle(false);
    await prepare();
    if (draft !== null && draft !== starter && ex && !el.results.textContent.trim()) el.results.innerHTML = '<div class="jnote">前に書いたコードの続きから始めます。最初からやり直すときは「最初の状態にもどす」。</div>';
    toTop();
    caretToTodo();
  }
  // 「# ここに〜」のメモがあれば、その行にカーソルを置く（すぐ書き始められるように）
  function goLine(n) {
    const ls = el.ta.value.split('\n');
    let pos = 0;
    for (let k = 0; k < n - 1 && k < ls.length; k++) pos += ls[k].length + 1;
    try { el.ta.focus({ preventScroll: true }); el.ta.setSelectionRange(pos + (ls[n - 1] || '').length, pos + (ls[n - 1] || '').length); } catch (e) { /* noop */ }
    const lh = parseFloat(getComputedStyle(el.ta).lineHeight) || 28;
    const want = (n - 1) * lh;
    if (want < el.ta.scrollTop || want > el.ta.scrollTop + el.ta.clientHeight - lh * 2) el.ta.scrollTop = Math.max(0, want - el.ta.clientHeight / 3);
    if (el.hl) el.hl.scrollTop = el.ta.scrollTop;
  }
  function caretToTodo() {
    if (pz) return;
    const v = el.ta.value;
    // 「# 〜を書こう」のメモの行は、選んだ状態にする（そのまま書くと、正しい字下げのままメモと入れかわる）
    const m = /^([ \t]*)(#.*)$/m.exec(v);
    if (!m) return;
    // 子どもが自分で書いたメモは消さない（最初からあるメモだけ）。メモが何行もあるときは、最後のメモの行末に置く
    const memo = String(ex.starter[ex.sprite] || '').split('\n').map((l) => l.trim()).filter((l) => l[0] === '#');
    if (!memo.includes(m[2].trim())) return;
    if (memo.length > 1) {
      const all = v.split('\n');
      let last = -1;
      all.forEach((l, k) => { if (l.trim() === memo[memo.length - 1]) last = k; });
      const p = all.slice(0, last + 1).join('\n').length;
      if (last >= 0) try { el.ta.focus({ preventScroll: true }); el.ta.setSelectionRange(p, p); } catch (e) { /* noop */ }
      return;
    }
    const a = m.index + m[1].length;
    try { el.ta.focus({ preventScroll: true }); el.ta.setSelectionRange(a, a + m[2].length); } catch (e) { /* noop */ }
  }
  // 新しい課題を開いたら、左の目標の欄などをいちばん上から見せる
  function toTop() {
    ['.task', '.judge', '.ex', '.qz', '.slides', '.slide .scroll'].forEach((sel) => { const e = el.root.querySelector(sel); if (e) e.scrollTop = 0; });
    el.ta.scrollTop = 0; el.ta.scrollLeft = 0;
    try { el.ta.setSelectionRange(0, 0); } catch (e) { /* noop */ }
    if (el.hl) el.hl.scrollTop = 0;
  }

  // 英語の名前が、どのスライドで初めて出てくるか
  let wordFirst = {};
  function buildWordFirst() {
    wordFirst = {};
    if (!window.BlockView || !course) return;
    course.steps.forEach((st) => st.lessons.forEach((l) => l.slides.forEach((sl, k) => {
      if (!sl.code) return;
      window.BlockView.wordsIn(sl.code).forEach((w) => { if (!wordFirst[w.name]) wordFirst[w.name] = l.id + ':' + k; });
    })));
  }

  // 左の「この課題で使うコード」（ブロックとの対応つき）
  function renderUses() {
    const box = $('.uses');
    box.innerHTML = '';
    const list = ex.uses || [];
    if (!list.length || !window.BlockView) return;
    const h = document.createElement('div');
    h.className = 'ul';
    h.textContent = 'この課題で使うコード';
    box.appendChild(h);
    list.forEach((u) => {
      const d = document.createElement('div');
      d.className = 'ui';
      d.innerHTML = window.BlockView.blocks(u.code) + '<span class="uc"></span><span class="un"></span><span class="uw"></span>';
      d.querySelector('.uc').innerHTML = hlHtml(u.code);
      d.querySelector('.un').textContent = u.note || '';
      const ws = window.BlockView.wordsIn(u.code);
      d.querySelector('.uw').textContent = ws.length ? 'ことば：' + ws.map((w) => window.BlockView.wordText(w)).join('／') : '';
      box.appendChild(d);
    });
  }

  // えらぶ問題
  function openQuiz(ls, i) {
    show('qz'); toTop();
    el.crumb.textContent = ls.title + '　›　問題 ' + (i + 1) + ' / ' + ls.exercises.length;
    $('.qcrumb').textContent = ls.title + '　›　問題 ' + (i + 1) + ' / ' + ls.exercises.length;
    $('.qtitle').textContent = ex.title;
    $('.qtext').textContent = ex.question || '';
    const B = window.BlockView;
    const cbox = $('.qcode');
    cbox.innerHTML = ex.code ? (ex.codeView === 'code' || !B ? '<pre class="code">' + hlHtml(ex.code) + '</pre>' : B.table(ex.code, { highlight: (t) => (t.trim() ? hlHtml(t) : ' ') })) : '';
    const fb = $('.qfb');
    fb.className = 'qfb hidden';
    fb.textContent = '';
    $('.qnext').classList.add('hidden');
    const chs = $('.qchoices');
    chs.innerHTML = '';
    let tried = 0;
    ex.choices.forEach((c, k) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'qch';
      let inner = '<span class="qk">' + 'ABCD'[k] + '</span>';
      if (c.block && B) inner += B.blocks(c.block);
      else if (c.code) inner += '<span class="qc">' + hlHtml(c.code) + '</span>';
      else inner += '<span></span>';
      b.innerHTML = inner;
      if (!c.block && !c.code) b.lastChild.textContent = c.text || '';
      b.addEventListener('click', () => {
        if (!$('.qnext').classList.contains('hidden')) return;
        tried++;
        if (k === ex.answer) {
          b.classList.add('ok');
          const lastOne = mode === 'main' && lesson.exercises.every((e) => e.id === ex.id || cleared.has(e.id));
          sfx.play(lastOne ? 'lesson' : 'ok');
          if (lastOne) confetti(70);
          fb.className = 'qfb ok';
          fb.textContent = '正解！　' + (ex.explain || '');
          $('.qnext').classList.remove('hidden');
          if (!cleared.has(ex.id)) cleared.add(ex.id);
          $('.qnext').textContent = mode === 'main' && exIdx + 1 < lesson.exercises.length ? '次の演習へ' : lastLabel();
          record(true, { pick: k });
        } else {
          b.classList.add('ng');
          sfx.play('ng');
          fb.className = 'qfb ng';
          fb.textContent = (c.why || 'ちがうよ。') + '　もう一度えらんでね。' + (tried >= 2 && ex.hint ? '\nヒント：' + ex.hint : '');
          record(false, { pick: k, err: 'judge' });
        }
      });
      chs.appendChild(b);
    });
  }
  // Enter キーで「次へ」（えらぶ問題で正解したあと・クリアの画面）
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing || el.root.classList.contains('hidden')) return;
    if (!el.clear.classList.contains('hidden')) { e.preventDefault(); $('.clear .next').click(); return; }
    const qn = $('.qnext');
    if (!$('.qz').classList.contains('hidden') && !qn.classList.contains('hidden')) { e.preventDefault(); qn.click(); }
  });
  $('.qnext').addEventListener('click', goNext);
  // クリアのあとの「次へ」
  function goNext() {
    if (mode === 'review') { const n = reviewQ.shift(); if (n) openExercise(n.ls, n.i, { review: true }); else renderHome(); return; }
    if (mode === 'extra') { if (exIdx + 1 < lesson.extra.length) openExercise(lesson, exIdx + 1, { extra: true }); else afterLast(); return; }
    if (exIdx + 1 < lesson.exercises.length) openExercise(lesson, exIdx + 1); else afterLast();
  }
  $('.qslides').addEventListener('click', () => openSlides(lesson, 0));

  async function prepare() {
    setBusy(true, '準備中…');
    el.results.innerHTML = '<div class="jnote">課題の作品を読みこんでいます…</div>';
    try {
      await bridge('loadProject', { sb3: await getProject(ex.project) }, 40000);
      for (const sp of Object.keys(ex.starter)) {
        try {
          await applyCode(sp, ex.starter[sp]);
        } catch (e) {
          // 「エラーを直す」課題では、最初のコードがわざとまちがっている（ブロックにはしない）
          if (sp !== ex.sprite || !ex.brokenStarter) throw e;
          const cur = await bridge('getScripts', { sprite: sp });
          await bridge('replaceScripts', { sprite: sp, removeTopIds: (cur.scripts || []).map((x) => x.topId), scripts: [] });
        }
      }
      el.results.innerHTML = '';
    } catch (e) {
      el.results.innerHTML = '';
      addResult(false, '課題の準備', '読みこみに失敗しました：' + e.message + '（タブを読みこみ直してね）');
    }
    setBusy(false);
    startStage();
  }

  function setBusy(v, label) {
    busy = v;
    el.judgeBtn.disabled = v;
    el.judgeBtn.textContent = v ? (label || '確かめ中…') : 'できた！判定する';
    root.querySelectorAll('.eb, .reset').forEach((b) => { b.disabled = v; });
  }

  // ステージの絵
  let stageTimer = null;
  let stageOn = false;
  function startStage() {
    if (!ex || el.ex.classList.contains('hidden')) return;
    stageOn = true;
    clearTimeout(stageTimer);
    loopStage();
  }
  function stopStage() { stageOn = false; clearTimeout(stageTimer); showAsk(null); }

  // 「質問して待つ」（input()）に、学習の画面から答える
  const askBox = $('.askbox'); const askQ = $('.askq'); const askIn = $('.askin');
  let askShown = false;
  function showAsk(q) {
    if (q === null || q === undefined) { if (askShown) { askShown = false; askBox.classList.add('hidden'); } return; }
    askQ.textContent = q ? '質問：' + q : '質問に答えてね';
    if (!askShown) { askShown = true; askIn.value = ''; askBox.classList.remove('hidden'); setTimeout(() => askIn.focus(), 30); }
  }
  function sendAsk() { const t = askIn.value; showAsk(null); bridge('answerQuestion', { text: t }).catch(() => {}); }
  $('.askok').addEventListener('click', sendAsk);
  askIn.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); sendAsk(); } });

  // ステージをクリックしてから、キーで動かす・クリックする
  const stageFocus = $('.stagefocus');
  const heldKeys = new Set();
  const stagePos = (e) => { const r = el.stage.getBoundingClientRect(); return { fx: (e.clientX - r.left) / Math.max(1, r.width), fy: (e.clientY - r.top) / Math.max(1, r.height) }; };
  el.stage.addEventListener('mousedown', (e) => { e.preventDefault(); stageFocus.focus(); bridge('stageMouse', Object.assign(stagePos(e), { isDown: true })).catch(() => {}); });
  el.stage.addEventListener('mouseup', (e) => { bridge('stageMouse', Object.assign(stagePos(e), { isDown: false })).catch(() => {}); });
  stageFocus.addEventListener('keydown', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (heldKeys.has(e.key)) return;
    heldKeys.add(e.key);
    bridge('stageKey', { key: e.key, isDown: true }).catch(() => {});
  });
  stageFocus.addEventListener('keyup', (e) => { e.stopPropagation(); heldKeys.delete(e.key); bridge('stageKey', { key: e.key, isDown: false }).catch(() => {}); });
  stageFocus.addEventListener('blur', () => { heldKeys.forEach((k) => bridge('stageKey', { key: k, isDown: false }).catch(() => {})); heldKeys.clear(); });
  async function loopStage() {
    if (!stageOn) return;
    let running = false;
    if (document.hidden) { stageTimer = setTimeout(loopStage, 3000); return; }
    try {
      const r = await bridge('stageFrame', {}, 5000);
      if (r && r.url) el.stage.src = r.url;
      running = !!(r && r.running);
      if (r && r.question !== undefined) showAsk(busy ? null : r.question);
    } catch (e) { /* noop */ }
    // 動いているときはなめらかに、止まっているときは少なめに写す（PCを重くしないため）
    if (stageOn) stageTimer = setTimeout(loopStage, running || busy ? 130 : 1500);
  }

  // コード欄
  let errLine = 0;
  let errLook = false; // true：エラーではなく「ここを見よう」（黄色）
  function paint() {
    let html = hlHtml(el.ta.value);
    // 字下げ1段（空白4つ）ごとに、たての線を出す（どの行がどこの中に入っているか見えるように）
    html = html.split('\n').map((l) => l.replace(/^(?: {4})+/, (sp) => '<span class="ig">    </span>'.repeat(sp.length / 4))).join('\n');
    if (errLine) {
      const ls = html.split('\n');
      if (ls[errLine - 1] !== undefined) ls[errLine - 1] = '<span class="errline' + (errLook ? ' look' : '') + '" style="display:inline-block;min-width:100%">' + (ls[errLine - 1] || ' ') + '</span>';
      html = ls.join('\n');
    }
    el.hl.innerHTML = html + '\n';
    const n = el.ta.value.split('\n').length;
    let g = '';
    for (let k = 1; k <= n; k++) g += k + '\n';
    el.gutter.textContent = g;
    markPuzzle();
    syncScroll();
  }
  function syncScroll() {
    el.hl.scrollTop = el.ta.scrollTop;
    el.hl.scrollLeft = el.ta.scrollLeft;
    el.gutter.scrollTop = el.ta.scrollTop;
  }
  el.ta.addEventListener('input', () => { errLine = 0; paint(); clearTimeout(draftTimer); if (pz) return; const id = ex && ex.id, st = ex && (ex.starter[ex.sprite] || ''), v = el.ta.value; draftTimer = setTimeout(() => { if (id) saveDraft(id, v, st); }, 600); });
  el.ta.addEventListener('scroll', syncScroll);
  // 入力サポート（入力候補・かっこ・字下げ・全角の直し・案内バー）
  const assist = window.EditorAssist ? window.EditorAssist.attach({ ta: el.ta, wrap: el.ta.parentNode, barAfter: $('.editor'), lang: () => 'py', defs: true }) : null;

  // ヒント
  el.hintBtn.addEventListener('click', () => {
    if (!ex || hintsShown >= ex.hints.length) return;
    const d = document.createElement('div');
    d.className = 'hint';
    d.textContent = 'ヒント' + (hintsShown + 1) + '：' + ex.hints[hintsShown];
    el.hints.appendChild(d);
    hintsShown++;
    el.hintBtn.textContent = 'ヒントを見る（' + hintsShown + ' / ' + ex.hints.length + '）';
    el.hintBtn.disabled = hintsShown >= ex.hints.length;
  });
  $('.re-slides').addEventListener('click', () => openSlides(lesson, 0));
  $('.reset').addEventListener('click', () => { if (!busy && ex && pz) { delete pzSaved[ex.id]; const rs = pz.rescue; const own = pz.own; pz = null; openPuzzle(rs, own); el.results.innerHTML = ''; return; } if (!busy && ex) { el.ta.value = ex.starter[ex.sprite] || ''; saveDraft(ex.id, el.ta.value, el.ta.value); errLine = 0; paint(); el.results.innerHTML = ''; caretToTodo(); prepare(); } });

  // 黙って動かない書き方・本物の Python では動かない書き方（pycheck.js）。文字と数の区別は、習うレッスン9から見る
  function pyProblem(code) {
    if (!window.BlockPyCheck || !ex) return null;
    const known = new Set();
    Object.values(ex.starter).forEach((c) => String(c).split('\n').forEach((l) => { const m = /^\s*([^\s=()"#]+)\s*[+-]?=(?!=)/.exec(l); if (m) known.add(m[1]); }));
    const all = allLessons();
    const from = all.findIndex((l) => l.id === 'l9');
    try {
      return window.BlockPyCheck.check(code, { known: [...known], sprites: ['ネコ', 'リンゴ'], checkTypes: from >= 0 && all.indexOf(lesson) >= from, needInt: !!ex.needInt });
    } catch (e) { return null; }
  }
  function showCodeError(e) {
    if (e.line) { errLook = false; errLine = e.line; paint(); goLine(e.line); }
    el.results.innerHTML = '';
    addResult(false, 'コードを読みこめなかった', e.message);
  }
  $('.eb.go').addEventListener('click', async () => {
    if (busy || !ex) return;
    try { await applyCode(ex.sprite, el.ta.value); const pb = pyProblem(el.ta.value); if (pb) { errLook = true; errLine = pb.line; paint(); el.results.innerHTML = ''; addResult(false, pb.line + '行目を見てみよう', pb.msg); } await bridge('greenFlag'); startStage(); if (/key_pressed/.test(el.ta.value)) stageFocus.focus({ preventScroll: true }); } catch (e) { showCodeError(e); }
  });
  $('.eb.stop').addEventListener('click', () => { bridge('stopAll').catch(() => {}); });
  $('.eb.peek').addEventListener('click', async () => {
    if (busy || !ex) return;
    try { await applyCode(ex.sprite, el.ta.value); } catch (e) { showCodeError(e); return; }
    stopStage();
    HOST.post({ kind: 'peek' });
  });

  // ---------------------------------------------------------------
  // 判定
  // ---------------------------------------------------------------
  function canonicalLines(scripts, fnMap) {
    let out = BC.toCode(scripts.map((s, k) => ({ topId: 't' + k, x: 0, y: k * 100, blocks: s.blocks || s })), 'py', { functions: fnMap || {} });
    if (out && typeof out === 'object') out = out.text || '';
    return String(out || '').split('\n').filter((l) => l.trim() && !/^\s*#/.test(l)).map((l) => {
      const ind = (/^ */.exec(l) || [''])[0].length;
      return { text: l.trim().replace(/\s+/g, ' '), indent: Math.floor(ind / 4) };
    });
  }

  const half = (t) => String(t).normalize('NFKC').replace(/[～〜]/g, '~').replace(/、/g, ',');

  // ---- どの行を、どう直せばいいか ----
  // 子どもの書いたコードを、行番号・深さ・そろえた文字にする
  function srcLines(code) {
    const st = [0];
    const out = [];
    String(code).split('\n').forEach((raw, k) => {
      const body = raw.replace(/^\s*#.*$/, '').replace(/\s+$/, '');
      if (!body.trim()) return;
      const ind = (/^ */.exec(body) || [''])[0].length;
      while (st.length > 1 && ind < st[st.length - 1]) st.pop();
      if (ind > st[st.length - 1]) st.push(ind);
      out.push({ n: k + 1, depth: st.length - 1, key: lineKey(body) });
    });
    return out;
  }
  function lineKey(t) {
    return half(t).replace(/\s+#[^"]*$/, '').replace(/'/g, '"').replace(/\s+/g, '')
      .replace(/range\(0,/g, 'range(').replace(/^([^=!<>+\-*/()"]+)([+\-*/])=(.+)$/, '$1=$1$2$3');
  }
  function distance(a, b) {
    let p = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const q = [i];
      for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      p = q;
    }
    return p[b.length];
  }
  // 合っていない「コード」の判定について { line, msg }。見つからなければ null
  function locate(c, code) {
    const src = srcLines(code);
    if (!src.length) return null;
    if (Array.isArray(c.order)) {
      const l = src.find((x) => x.key === lineKey(c.order[0]));
      return l ? { line: l.n, msg: l.n + '行目の順番を見直そう。' } : null;
    }
    let same;
    if (c.pattern) {
      let re = null;
      try { re = new RegExp(half(c.pattern).replace(/ /g, '').replace(/\\s\+/g, '\\s*'), 'u'); } catch (e) { return null; }
      same = src.filter((x) => re.test(x.key));
    } else {
      const want = [c.line].concat(c.alts || []).map(lineKey);
      same = src.filter((x) => want.includes(x.key));
    }
    if (same.length && typeof c.indent === 'number') {
      const l = same.find((x) => x.depth !== c.indent);
      if (l) {
        const d = c.indent - l.depth;
        const next = src[src.indexOf(l) + 1];
        const kids = next && next.depth > l.depth;
        return { line: l.n, msg: l.n + '行目の字下げは、いま' + l.depth + '段。' + c.indent + '段にしよう → この行で ' + (d > 0 ? 'Tabキーを' : 'Shift＋Tab を') + Math.abs(d) + '回' + (kids ? '（中の行もいっしょに選んで押すと、まとめて動くよ）' : '') + '。' };
      }
    }
    if (same.length || !c.line) return null;
    // 近い行をさがす
    const w = lineKey(c.line);
    let best = null;
    src.forEach((x) => { const r = 1 - distance(x.key, w) / Math.max(x.key.length, w.length); if (!best || r > best.r) best = { x, r }; });
    if (!best || best.r < 0.6) return null;
    const a = best.x.key;
    let how = '1文字ずつ見くらべてみよう。';
    if (a.replace(/"/g, '') === w.replace(/"/g, '')) how = a.length < w.length ? '文字をかこむ " " がたりないよ。' : '変数や数は " " でかこまないよ。';
    else if (a.replace(/-?[\d.]+/g, '#') === w.replace(/-?[\d.]+/g, '#')) how = '( ) の中などの、数を見直そう。';
    else if (a.replace(/:$/, '') === w.replace(/:$/, '')) how = '最後の : を見直そう。';
    return { line: best.x.n, msg: '見直すのは' + best.x.n + '行目。' + how };
  }
  // 動かした結果が目標とちがったとき、じっさいはどうだったか
  function whatHappened(list, samples) {
    const last = samples && samples[samples.length - 1];
    if (!last) return '';
    const NAME = { x: 'x座標', y: 'y座標', dir: '向き' };
    const r1 = (n) => Math.round(n * 10) / 10;
    for (const x of list || []) {
      if (evalExpect(x, samples)) continue;
      if (x.kind === 'said') {
        const all = [];
        samples.forEach((s) => { const t = s.sprites[x.sprite] && String(s.sprites[x.sprite].say || ''); if (t && all[all.length - 1] !== t) all.push(t); });
        return all.length ? '動かしてみたら：「' + all.slice(0, 3).join('」→「').slice(0, 60) + '」と言ったよ。' : '動かしてみたら：何も言わなかったよ。';
      }
      if (x.kind === 'var') {
        const v = last.vars ? last.vars[x.name] : undefined;
        return v === undefined ? '変数「' + x.name + '」が、まだないよ。' : '動かしてみたら：「' + x.name + '」は ' + v + ' になったよ。';
      }
      if (x.kind === 'final' && NAME[x.prop]) {
        const sp = last.sprites[x.sprite];
        if (sp) return '動かしてみたら：' + x.sprite + 'の' + NAME[x.prop] + 'は、最後 ' + r1(sp[x.prop]) + ' になったよ。';
      }
      if ((x.kind === 'varies' || x.kind === 'increase' || x.kind === 'decrease') && NAME[x.prop]) {
        const v = valuesOf(samples, x.sprite, x.prop, x.from || 100);
        if (v.length && Math.max(...v) - Math.min(...v) < 1) return '動かしてみたら：' + x.sprite + 'の' + NAME[x.prop] + 'は、変わらなかったよ。';
      }
    }
    return '';
  }

  function checkCode(c, linesBySprite) {
    // 全角と半角の「！」「？」などのちがいは、まちがいにしない
    const norm = (t) => half(String(t)).trim().replace(/\s+/g, ' ');
    const lines = (linesBySprite[c.sprite || ex.sprite] || []).map((l) => ({ text: norm(l.text), indent: l.indent }));
    if (Array.isArray(c.order)) {
      // 決まった順番で行があるか（あいだに別の行があってもよい）
      let k = 0;
      for (const l of lines) { if (k < c.order.length && l.text === norm(c.order[k])) k++; }
      return k === c.order.length ? { ok: true } : { ok: false, msg: c.fail || '行の順番を見直そう。' };
    }
    let same;
    if (c.pattern) {
      let re = null;
      try { re = new RegExp(c.pattern, 'u'); } catch (e) { re = null; }
      same = re ? lines.filter((l) => re.test(l.text)) : [];
    } else {
      // alts：意味が同じ別の書き方（かけ算の順番が反対など）
      const want = [c.line].concat(c.alts || []).map(norm);
      same = lines.filter((l) => want.includes(l.text));
    }
    if (typeof c.count === 'number' && same.length !== c.count) return { ok: false, msg: c.fail || ('その行は ' + c.count + ' 回だけ書こう。') };
    if (same.some((l) => typeof c.indent !== 'number' || l.indent === c.indent)) return { ok: true };
    if (same.length) return { ok: false, msg: (c.fail ? c.fail + '　' : '') + '（行はあるけれど、字下げの深さがちがうよ）' };
    return { ok: false, msg: c.fail || '書き方を見直そう。' };
  }

  // 実際に動かした結果を調べる（ほかの課題でも使えるように、種類ごとに書く）
  function valuesOf(samples, sprite, prop, from) {
    return samples.filter((s) => s.t >= (from || 0)).map((s) => (s.sprites[sprite] ? s.sprites[sprite][prop] : undefined)).filter((v) => typeof v === 'number');
  }
  function compare(a, op, b) {
    switch (op) {
      case '>=': return a >= b;
      case '<=': return a <= b;
      case '>': return a > b;
      case '<': return a < b;
      case '!=': return a !== b;
      default: return a === b;
    }
  }
  function evalExpect(x, samples) {
    if (!samples || !samples.length) return false;
    if (x.kind === 'decrease' || x.kind === 'increase') {
      const v = valuesOf(samples, x.sprite, x.prop, x.from || 100);
      if (v.length < 2) return false;
      const d = x.kind === 'decrease' ? v[0] - Math.min(...v) : Math.max(...v) - v[0];
      return d >= (Number(x.min) || 1);
    }
    if (x.kind === 'returnAfter') {
      // 上にある → 下まで行く → また上にもどる、の順に起きたか（動かす前の位置にまどわされないように）
      const v = valuesOf(samples, x.sprite, x.prop || 'y', x.from || 0);
      const i0 = v.findIndex((n) => n > x.above);
      if (i0 < 0) return false;
      const i1 = v.findIndex((n, k) => k > i0 && n < x.below);
      return i1 >= 0 && v.some((n, k) => k > i1 && n > x.above);
    }
    if (x.kind === 'reach') {
      const v = valuesOf(samples, x.sprite, x.prop, x.from || 0);
      return v.some((n) => (typeof x.below === 'number' ? n < x.below : true) && (typeof x.above === 'number' ? n > x.above : true));
    }
    if (x.kind === 'var') {
      const last = samples[samples.length - 1];
      const raw = last.vars ? last.vars[x.name] : undefined;
      if (raw === undefined) return false;
      const n = Number(raw);
      const val = typeof x.value === 'number' ? n : String(raw);
      if (!compare(val, x.op || '==', x.value)) return false;
      if (x.multipleOf && n % x.multipleOf !== 0) return false;
      return true;
    }
    if (x.kind === 'varSteps') {
      // 変数の増え方：増えるたびに step の倍数ずつ増えているか（最後は min 以上）
      const v = samples.map((sm) => Number(sm.vars ? sm.vars[x.name] : NaN)).filter((n) => !Number.isNaN(n));
      if (!v.length || v[v.length - 1] < (Number(x.min) || 1)) return false;
      for (let k = 1; k < v.length; k++) { const d = v[k] - v[k - 1]; if (d !== 0 && (d < 0 || d % x.step !== 0)) return false; }
      return true;
    }
    if (x.kind === 'said') {
      const texts = x.texts || [x.text];
      const from = x.from || 0;
      return samples.some((s) => s.t >= from && s.sprites[x.sprite] && texts.some((t) => half(s.sprites[x.sprite].say || '').includes(half(t))));
    }
    if (x.kind === 'varies') {
      // from（ミリ秒）からあとに、値が min 以上変わった
      const v = valuesOf(samples, x.sprite, x.prop, x.from);
      if (v.length < 2) return false;
      if (x.prop === 'dir') { let tot = 0; for (let i = 1; i < v.length; i++) { let d = Math.abs(v[i] - v[i - 1]); if (d > 180) d = 360 - d; tot += d; } return tot >= x.min; }
      return Math.max(...v) - Math.min(...v) >= x.min;
    }
    if (x.kind === 'still') {
      // until（ミリ秒）までは動かない（tol 以内）
      const v = samples.filter((s) => s.t >= (x.from || 0) && s.t <= x.until).map((s) => (s.sprites[x.sprite] ? s.sprites[x.sprite][x.prop] : undefined)).filter((n) => typeof n === 'number');
      return v.length >= 2 && Math.max(...v) - Math.min(...v) <= (x.tol || 2);
    }
    if (x.kind === 'notSaid') {
      return !samples.some((s) => s.sprites[x.sprite] && String(s.sprites[x.sprite].say || '').includes(x.text));
    }
    if (x.kind === 'list') {
      const last = samples[samples.length - 1];
      const L = last.lists ? last.lists[x.name] : undefined;
      if (!Array.isArray(L)) return false;
      if (typeof x.minLength === 'number' && L.length < x.minLength) return false;
      if (typeof x.length === 'number' && L.length !== x.length) return false;
      if (x.includes && !x.includes.every((v) => L.map(String).includes(String(v)))) return false;
      return true;
    }
    if (x.kind === 'final') {
      const last = samples[samples.length - 1];
      const sp = last.sprites[x.sprite];
      return !!sp && typeof sp[x.prop] === 'number' && compare(sp[x.prop], x.op || '==', x.value);
    }
    if (x.kind === 'visible') {
      const last = samples[samples.length - 1];
      return !!(last.sprites[x.sprite] && last.sprites[x.sprite].visible === !!x.value);
    }
    return false;
  }

  function addResult(ok, label, why) {
    const d = document.createElement('div');
    d.className = 'res ' + (ok ? 'ok' : 'ng');
    d.innerHTML = '<span class="ic">' + (ok ? '✓' : '✕') + '</span><span class="lb"></span>';
    d.querySelector('.lb').textContent = label;
    if (!ok && why) { const w = document.createElement('span'); w.className = 'why'; w.textContent = pzWords(why); d.querySelector('.lb').appendChild(w); }
    el.results.appendChild(d);
    return d;
  }

  let lastResults = [];
  el.judgeBtn.addEventListener('click', judge);
  async function judge() {
    if (busy || !ex) return;
    if (pz && pz.tray.length) { el.results.innerHTML = ''; addResult(false, 'まだ使っていない行が ' + pz.tray.length + ' つあるよ', '「つかう行」を、ぜんぶ上の箱にならべてから判定しよう。'); return; }
    setBusy(true, '動かして確かめ中…');
    el.results.innerHTML = '<div class="sum run">動かして確かめています…</div>';
    el.results.parentNode.querySelector('.jnote').classList.add('hidden');
    lastResults = [];
    const linesBySprite = {};
    let parsed = null;
    try {
      parsed = await applyCode(ex.sprite, el.ta.value);
    } catch (e) {
      addResult(false, 'コードを読みこめなかった', e.message);
      if (e.line) { errLook = false; errLine = e.line; paint(); goLine(e.line); }
      lastResults.push({ ok: false, label: 'コードを読みこめなかった', why: e.message });
      return finish(false, errKind(e.message, e.line ? el.ta.value.split('\n')[e.line - 1] : ''));
    }
    try {
      linesBySprite[ex.sprite] = canonicalLines(parsed.scripts, parsed.fnMap);
      Object.keys(ex.starter).forEach((sp) => { if (sp !== ex.sprite) { const q = parseCode(ex.starter[sp]); linesBySprite[sp] = canonicalLines(q.scripts, q.fnMap); } });
    } catch (e) { /* noop */ }
    const pb = pyProblem(el.ta.value);
    if (pb) {
      errLook = true; errLine = pb.line; paint(); goLine(pb.line);
      addResult(false, pb.kind === 'type' ? '文字と数を区別している（' + pb.line + '行目）' : pb.line + '行目の書き方', pb.msg);
      lastResults.push({ ok: false, label: pb.line + '行目の書き方', why: pb.msg });
      return finish(false, pb.kind === 'type' ? 'syntax' : pb.kind);
    }
    let all = true;
    let look = 0;
    const src = el.ta.value;
    startStage();
    for (const c of ex.checks) {
      let r;
      if (c.type === 'code') {
        r = checkCode(c, linesBySprite);
        if (!r.ok && (!c.sprite || c.sprite === ex.sprite)) {
          let at = null;
          try { at = locate(c, src); } catch (e) { at = null; }
          if (at) { r.msg = (c.fail || r.msg) + '\n' + at.msg; if (!look) look = at.line; }
        }
      } else if (c.type === 'run') {
        try {
          const timers = (c.answers || []).map((a) => setTimeout(() => { bridge('answerQuestion', { text: String(a.text) }).catch(() => {}); }, Number(a.at) || 0));
          let out;
          try { out = await bridge('runTest', { ms: c.ms, setup: c.setup, keys: c.keys, sampleMs: 100 }, (Number(c.ms) || 3000) + 15000); } finally { timers.forEach(clearTimeout); }
          const okRun = (c.expect || []).every((x) => evalExpect(x, out.samples));
          let real = '';
          if (!okRun) { try { real = whatHappened(c.expect, out.samples); } catch (e) { real = ''; } }
          r = { ok: okRun, msg: okRun ? '' : c.fail + (real ? '\n' + real : '') };
        } catch (e) {
          r = { ok: false, msg: '動かして確かめられませんでした：' + e.message };
        }
      } else {
        continue;
      }
      addResult(r.ok, c.label, r.msg);
      lastResults.push({ ok: r.ok, label: c.label, why: r.msg || '', type: c.type });
      if (!r.ok) all = false;
    }
    // 判定のために隠したスプライトを、元にもどす
    const hidden = new Set();
    ex.checks.forEach((c) => (c.setup || []).forEach((op) => { if (op.sprite && op.visible === false) hidden.add(op.sprite); }));
    if (hidden.size) {
      try { await bridge('runTest', { ms: 200, flag: false, setup: [...hidden].map((sp) => ({ sprite: sp, visible: true, at: 0 })) }, 8000); } catch (e) { /* noop */ }
    }
    if (!all) {
      // 直す行を黄色にする。動きだけは合っているときは、それも伝える
      if (look && el.ta.value === src) { errLook = true; errLine = look; paint(); goLine(look); }
      const runs = lastResults.filter((r) => r.type === 'run');
      if (runs.length && runs.every((r) => r.ok)) {
        const d = document.createElement('div');
        d.className = 'moveok';
        d.textContent = '👏 動きは目標どおり！　あとは、この問題で練習する書き方に直すだけだよ。';
        const sum = el.results.querySelector('.sum');
        if (sum) sum.after(d); else el.results.prepend(d);
      }
    }
    return finish(all);
  }
  // ---------------------------------------------------------------
  // ならべかえ（ばらばらの行を、順番と字下げを考えてならべる）
  //  ・ex.order の問題：新しい書き方を習ったあと、自分で書く前に1問
  //  ・助け舟：ふつうの問題で3回（道場は5回）うまくいかなかったとき。できたら、自分のコードにもどって書く（クリアにはしない）
  //  ならべた結果は el.ta に入れるので、「動かしてみる」と判定はふつうの問題と同じ
  // ---------------------------------------------------------------
  const canRescue = () => !pz && !!ex.puzzle && !ex.order && fails >= (lesson && lesson.dojo ? 5 : 3);
  function pzWords(t) {
    if (!pz) return t;
    return String(t).replace(/この行で Tabキーを1回押すと、1段（空白4つ）さがるよ/, '▶ を1回押すか、右にずらそう').replace(/（?Tabキー1回）?/g, '（▶ 1回）')
      .replace(/Tabキーを(\d)回/g, '▶ を$1回').replace(/Shift＋Tab ?を(\d)回/g, '◀ を$1回').replace(/Shift＋Tab で/g, '◀ で').replace(/（中の行もいっしょに[^）]*）/, '（中の行も、いっしょにずらそう）');
  }
  function openPuzzle(rescue, own) {
    const P = ex.puzzle;
    if (!P) return;
    const saved = pzSaved[ex.id];
    const split = (l) => { const n = (/^ */.exec(l) || [''])[0].length; return { text: l.slice(n), ind: n / 4 }; };
    const lines = P.lines.map(split);
    if (saved) pz = { rescue, own: own !== undefined ? own : el.ta.value, rows: saved.map((r) => Object.assign({}, r)), tray: [] };
    else {
      // まぜる（毎回同じならび。答えの順のままにはしない）
      const tray = lines.map((l) => l.text);
      let seed = 7; for (const c of ex.id) seed = (seed * 31 + c.charCodeAt(0)) % 9973;
      for (let t = 0; t < 9; t++) {
        for (let k = tray.length - 1; k > 0; k--) { seed = (seed * 137 + 41) % 9973; const j = seed % (k + 1); [tray[k], tray[j]] = [tray[j], tray[k]]; }
        if (tray.some((x, k) => x !== lines[k].text) && tray[0] !== lines[0].text) break;
      }
      pz = { rescue, own: own !== undefined ? own : el.ta.value, rows: [], tray };
    }
    closeBv();
    el.root.classList.add('pzon');
    let box = $('.pz');
    if (!box) { box = document.createElement('div'); box.className = 'pz'; $('.editor').appendChild(box); }
    renderPuzzle();
    box.scrollTop = 0;
  }
  function dropPuzzle() {
    pz = null;
    el.root.classList.remove('pzon');
    const box = $('.pz'); if (box) box.remove();
  }
  function closeRescue() {
    if (!pz) return;
    const own = pz.own;
    dropPuzzle();
    el.ta.value = own;
    errLine = 0;
    paint();
    if (assist) assist.refresh();
    try { el.ta.focus({ preventScroll: true }); } catch (e) { /* noop */ }
  }
  function puzzleCode() {
    const P = ex.puzzle;
    const out = P.head.slice();
    pz.rows.forEach((r) => { if (r.text[0] === '@' && out.length) out.push(''); r.line = out.length + 1; out.push('    '.repeat(r.ind) + r.text); });
    if (P.tail.length && P.tail[0][0] === '@' && out.length) out.push('');
    return out.concat(P.tail).join('\n');
  }
  function markPuzzle() {
    if (!pz) return;
    const box = $('.pz');
    if (box) box.querySelectorAll('.area .ln[data-k]').forEach((d) => { const r = pz.rows[Number(d.dataset.k)]; d.classList.toggle('bad', !!errLine && !!r && r.line === errLine); });
  }
  function renderPuzzle(focus) {
    const box = $('.pz');
    if (!box || !pz) return;
    const P = ex.puzzle;
    const STEP = 36;
    const line = (text, ind, cls) => { const d = document.createElement('div'); d.className = 'ln' + (cls ? ' ' + cls : ''); d.style.marginLeft = ind * STEP + 'px'; const c = document.createElement('span'); c.innerHTML = hlHtml(text); d.appendChild(c); return d; };
    const locked = (l) => { const n = (/^ */.exec(l) || [''])[0].length; return line(l.slice(n), n / 4, 'lock'); };
    box.innerHTML = '<div class="pzh"><span></span></div><div class="area"></div><div class="tray"></div>';
    box.querySelector('.pzh span').textContent = '行をつかんで、上の箱に正しい順番でならべよう。中に入る行は、右にずらす（▶）。';
    if (pz.rescue) { const b = document.createElement('button'); b.type = 'button'; b.textContent = '自分のコードにもどる'; b.addEventListener('click', () => { if (busy) return; closeRescue(); el.results.innerHTML = ''; helpButtons(); }); box.querySelector('.pzh').appendChild(b); }
    const area = box.querySelector('.area');
    P.head.forEach((l) => { if (l.trim()) area.appendChild(locked(l)); });
    const change = (fn, f) => { if (busy) return; fn(); renderPuzzle(f); };
    pz.rows.forEach((r, k) => {
      const d = line(r.text, r.ind);
      d.dataset.k = k;
      const bs = document.createElement('span');
      bs.className = 'bs';
      [['▲', '上へ', () => { if (k) pz.rows.splice(k - 1, 0, pz.rows.splice(k, 1)[0]); }, k - 1], ['▼', '下へ', () => { if (k < pz.rows.length - 1) pz.rows.splice(k + 1, 0, pz.rows.splice(k, 1)[0]); }, k + 1],
        ['◀', '左へ1段', () => { r.ind = Math.max(0, r.ind - 1); }, k], ['▶', '右へ1段', () => { r.ind = Math.min(5, r.ind + 1); }, k],
        ['✕', '箱から出す', () => { pz.tray.push(pz.rows.splice(k, 1)[0].text); }, -1]].forEach(([t, name, fn, to], q) => {
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = t; b.title = name; b.setAttribute('aria-label', r.text + ' を' + name);
        b.addEventListener('click', () => change(fn, to >= 0 ? [Math.max(0, Math.min(pz.rows.length - 1, to)), q] : null));
        bs.appendChild(b);
      });
      d.appendChild(bs);
      grab(d, { from: 'rows', k });
      area.appendChild(d);
    });
    if (!pz.rows.length) { const e = document.createElement('div'); e.className = 'empty'; e.textContent = '下の「つかう行」から、ここにならべよう（クリックでも入るよ）'; area.appendChild(e); }
    P.tail.forEach((l) => { if (l.trim()) area.appendChild(locked(l)); });
    const tray = box.querySelector('.tray');
    if (pz.tray.length) { const b = document.createElement('b'); b.textContent = 'つかう行（あと' + pz.tray.length + 'つ）'; tray.appendChild(b); }
    pz.tray.forEach((t, k) => { const d = line(t, 0); d.tabIndex = 0; d.setAttribute('role', 'button'); d.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); change(() => addLast(k)); } }); grab(d, { from: 'tray', k }); tray.appendChild(d); });
    el.ta.value = puzzleCode();
    errLine = 0;
    paint();
    if (focus) { const d = box.querySelector('.area .ln[data-k="' + focus[0] + '"]'); const b = d && d.querySelectorAll('.bs button')[focus[1]]; if (b) b.focus({ preventScroll: true }); }
  }
  // クリックで入れるとき：いちばん下に、上の行と同じ深さで入れる（字下げは自分で考える）
  function baseIndent() { const h = ex.puzzle.head; const l = h.length ? h[h.length - 1] : ''; const n = (/^ */.exec(l) || [''])[0].length / 4; return /:\s*$/.test(l) ? n + 1 : n; }
  function addLast(k) {
    const text = pz.tray.splice(k, 1)[0];
    const prev = pz.rows[pz.rows.length - 1];
    pz.rows.push({ text, ind: /^(@|def )/.test(text) ? 0 : prev ? prev.ind : baseIndent() });
  }
  function grab(d, src) {
    d.addEventListener('pointerdown', (e) => {
      if (busy || e.button || (e.target.closest && e.target.closest('button'))) return;
      e.preventDefault();
      const box = $('.pz');
      const area = box.querySelector('.area');
      const r0 = d.getBoundingClientRect();
      const dx = e.clientX - r0.left; const dy = e.clientY - r0.top;
      let ghost = null; let mark = null; let to = null;
      const place = (ev) => {
        const a = area.getBoundingClientRect();
        if (ev.clientX < a.left - 40 || ev.clientX > a.right + 40 || ev.clientY < a.top - 30 || ev.clientY > a.bottom + 20) return null;
        const items = [...area.querySelectorAll('.ln[data-k]')];
        let idx = items.length;
        for (let k = 0; k < items.length; k++) { const q = items[k].getBoundingClientRect(); if (ev.clientY < q.top + q.height / 2) { idx = k; break; } }
        const ind = Math.max(0, Math.min(5, Math.round((ev.clientX - dx - a.left - 8) / 36)));
        const last = items[items.length - 1]; const locks = [...area.querySelectorAll('.ln.lock')].slice(0, ex.puzzle.head.filter((l) => l.trim()).length); const lk = locks[locks.length - 1];
        const y = idx < items.length ? items[idx].getBoundingClientRect().top - 4 : last ? last.getBoundingClientRect().bottom + 1 : lk ? lk.getBoundingClientRect().bottom + 1 : a.top + 6;
        return { idx, ind, y: y - a.top };
      };
      const move = (ev) => {
        if (!ghost) {
          if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 5) return;
          ghost = d.cloneNode(true); ghost.classList.add('ghost'); ghost.style.marginLeft = '0'; box.appendChild(ghost);
          mark = document.createElement('div'); mark.className = 'mark hidden'; area.appendChild(mark);
          d.style.opacity = '.35';
        }
        ghost.style.left = ev.clientX - dx + 'px'; ghost.style.top = ev.clientY - dy + 'px';
        to = place(ev);
        mark.classList.toggle('hidden', !to);
        if (to) { mark.style.left = 8 + to.ind * 36 + 'px'; mark.style.top = to.y + 'px'; }
      };
      const up = () => {
        window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
        if (!pz || busy) { if (ghost) renderPuzzle(); return; }
        if (!ghost) { if (src.from === 'tray') { addLast(src.k); renderPuzzle(); } return; }
        if (to) {
          const text = src.from === 'tray' ? pz.tray.splice(src.k, 1)[0] : pz.rows.splice(src.k, 1)[0].text;
          let i = to.idx; if (src.from === 'rows' && src.k < i) i--;
          pz.rows.splice(i, 0, { text, ind: to.ind });
        }
        renderPuzzle();
      };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    });
  }
  function finishRescue(all) {
    const run = el.results.querySelector('.sum.run');
    if (!all) { if (run) { run.className = 'sum'; run.textContent = 'おしい！ 順番と字下げを見直そう'; } sfx.play('ng'); return; }
    pzSaved[ex.id] = pz.rows.map((r) => ({ text: r.text, ind: r.ind }));
    sfx.play('clear');
    el.results.innerHTML = '<div class="moveok">🎉 ならべかえ、できた！<br>どの行が、どの行の中に入っているかな？ よく見てから、こんどは自分で書いてみよう。</div>';
    const box = document.createElement('div'); box.className = 'helpnow';
    const b = document.createElement('button'); b.type = 'button'; b.textContent = '✏️ 自分で書いてみる'; b.addEventListener('click', () => { closeRescue(); el.results.innerHTML = ''; });
    box.appendChild(b); el.results.appendChild(box);
  }

  // うまくいかなかったとき、その場でヒントやスライドを開けるようにする
  function helpButtons() {
    const box = document.createElement('div');
    box.className = 'helpnow';
    const add = (t, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.addEventListener('click', () => fn(b)); box.appendChild(b); };
    if (hintsShown < ex.hints.length) add('💡 ヒント' + (hintsShown + 1) + 'を見る', (b) => {
      const text = 'ヒント' + (hintsShown + 1) + '：' + ex.hints[hintsShown];
      el.hintBtn.click();
      const d = document.createElement('div'); d.className = 'hint'; d.textContent = text;
      box.before(d);
      if (hintsShown < ex.hints.length) b.textContent = '💡 ヒント' + (hintsShown + 1) + 'を見る'; else b.remove();
    });
    if (fails >= 3) add('📖 スライドを見直す', () => $('.re-slides').click());
    if (canRescue()) add('🧩 ならべかえで考える', () => { el.results.innerHTML = ''; openPuzzle(true); });
    if (box.children.length) el.results.appendChild(box);
  }
  function finish(all, kind) {
    setBusy(false);
    if (pz && pz.rescue) return finishRescue(all);
    if (!all && !kind) kind = lastResults.some((r) => !r.ok && /字下げ/.test(r.why)) ? 'indent' : 'judge';
    record(all, all ? {} : { err: kind });
    const run = el.results.querySelector('.sum.run');
    if (run) {
      const ng = lastResults.filter((r) => !r.ok).length;
      if (all) run.remove();
      else { run.className = 'sum'; run.textContent = 'まだできていないところが ' + ng + ' つあるよ'; }
    }
    if (all) {
      cleared.add(ex.id);
      sfx.play(lessonDone(lesson) ? 'lesson' : 'clear');
      showClear();
      if (lessonDone(lesson)) confetti(70);
    } else {
      fails++;
      sfx.play('ng');
      noteErr(kind);
      helpButtons();
      updateAi();
      const target = fails === AI_AFTER_FAILS ? el.aiOpen : el.results;
      try { target.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { /* noop */ }
    }
  }

  function showClear() {
    $('.clear-title').textContent = ex.title;
    $('.clear-note').textContent = isStudent() ? 'クリアを記録しました。先生の画面でも見られます。' : 'ログインしていないので、記録は残りません。';
    const list = $('.clear-list');
    list.innerHTML = '';
    lastResults.forEach((r) => { const d = document.createElement('div'); d.textContent = '✓ ' + r.label; d.style.color = '#1F5A32'; list.appendChild(d); });
    const hasNext = mode === 'review' ? reviewQ.length > 0 : exIdx + 1 < listNow().length;
    const lessonClear = mode === 'main' && lessonDone(lesson) && lesson.exercises.indexOf(ex) >= 0;
    const nxL = nextLesson(lesson);
    el.clear.querySelectorAll('.clear-big').forEach((b) => b.remove());
    if (lessonClear) {
      const d = document.createElement('div');
      d.className = 'clear-big';
      d.style.cssText = 'background:#FFF3C4;border:1.5px solid #E9C46A;color:#5C3D00;border-radius:10px;padding:10px 14px;font-weight:700;text-align:center';
      d.textContent = '🎉 ' + lesson.title + ' をぜんぶクリア！' + (nxL ? '　次のレッスンが開きました。' : '　コースをすべてクリアしました！');
      $('.clear-list').before(d);
      // つまずいたレッスンには、おかわり問題をすすめる（とばしてもよい）
      if (lesson.extra && lesson.extra.length && struggled(lesson) && !lesson.extra.every((e) => cleared.has(e.id))) {
        const x = document.createElement('div');
        x.className = 'clear-big extra-ask';
        x.innerHTML = '<span>🍙 似た問題で、もう少し練習してみる？（とばしてもOK）</span><button type="button">おかわり問題をやる</button>';
        x.querySelector('button').addEventListener('click', () => { el.clear.classList.add('hidden'); openExercise(lesson, 0, { extra: true }); });
        $('.clear-list').before(x);
      }
    }
    $('.clear .next').textContent = mode === 'review' ? (hasNext ? '次の「もう1回」へ' : '一覧にもどる') : mode === 'extra' ? (hasNext ? '次のおかわり問題へ' : lastLabel()) : hasNext ? '次の演習へ' : lastLabel();
    el.clear.classList.remove('hidden');
  }
  $('.clear .again').addEventListener('click', () => el.clear.classList.add('hidden'));
  $('.clear .next').addEventListener('click', () => {
    el.clear.classList.add('hidden');
    goNext();
  });

  // ---------------------------------------------------------------
  // AIのヒント（判定で2回うまくいかなかったら）
  // ---------------------------------------------------------------
  function updateAi() {
    const open = fails >= AI_AFTER_FAILS;
    el.aiOpen.classList.toggle('hidden', !open);
    el.aiLock.textContent = open ? 'AIにヒントを聞けるよ。' : '判定で' + AI_AFTER_FAILS + '回うまくいかなかったら、AIにヒントを聞けるよ。（あと' + (AI_AFTER_FAILS - fails) + '回）';
  }
  el.aiBtn.addEventListener('click', async () => {
    if (!ex || fails < AI_AFTER_FAILS || el.aiBtn.disabled) return;
    const q = el.aiIn.value.trim() || 'どこを直せばいいかわかりません';
    logAi((ex ? '「' + ex.title + '」で ' : '') + q);
    el.aiBtn.disabled = true;
    el.aiReply.classList.remove('hidden');
    el.aiReply.textContent = '考えています…';
    const system = [
      'あなたは、Scratchを1年ほど経験した小学校高学年の子どもがPythonを学ぶときの、ヒント係です。',
      '絶対に答えのコードを書かないでください（1行も、一部分も書かない）。',
      '次に見るべき行や、考え方のヒントを、2〜4文の短い日本語で伝えてください。漢字は小学校高学年で習う程度にします。',
      '名前や住所など、個人のことは聞かないでください。課題と関係ない話には、課題にもどるようにやさしく伝えてください。'
    ].concat(pz ? ['いまは「ならべかえ問題」です。ばらばらの行を正しい順番にならべ、▶ と ◀ のボタンで字下げを直します（Tabキーは使いません）。正しい順番をぜんぶ言わず、次に考える1か所だけを伝えてください。'] : []).join('\n');
    const content = '【課題】' + ex.title + '\n【目標】\n' + ex.goals.map((g) => '・' + g).join('\n') +
      '\n【判定の結果】\n' + lastResults.map((r) => (r.ok ? '○ ' : '× ') + r.label + (r.why ? '（' + r.why + '）' : '')).join('\n') +
      '\n【子どものコード（スプライト：' + ex.sprite + '）】\n' + el.ta.value.slice(0, 4000) + '\n【子どもの質問】\n' + q.slice(0, 500);
    const res = await new Promise((resolve) => {
      try { window.chrome.runtime.sendMessage({ type: 'claude', body: { max_tokens: 1500, system, messages: [{ role: 'user', content }] } }, resolve); } catch (e) { resolve({ ok: false, error: e.message }); }
    });
    el.aiBtn.disabled = false;
    if (!res || !res.ok) {
      const m = res && res.error === 'NO_KEY' ? 'AIの設定（教室コード）がまだです。先生に設定してもらってね。' : 'AIとの通信でエラーが出ました。少し待ってもう一度ためしてね。';
      el.aiReply.textContent = m;
      return;
    }
    let text = (res.data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
    text = text.replace(/```[\s\S]*?```/g, '（コードの部分は表示しません）');
    el.aiReply.textContent = text || '（返事がありませんでした）';
  });

  // ---------------------------------------------------------------
  // 開く・やめる
  // ---------------------------------------------------------------
  function renderWho() {
    const u = window.BlockAuth && window.BlockAuth.user();
    $('.who').textContent = u ? (u.name || u.id) + ' さん' : '';
    $('.hb.logout').classList.toggle('hidden', !u);
  }
  window.addEventListener('blockai-auth', async () => {
    renderWho();
    await loadProgress();
    if (course && !el.home.classList.contains('hidden')) renderHome();
  });
  $('.hb.logout').addEventListener('click', () => { if (busy) return; stopStage(); window.BlockAuth.logout(); });
  // ブロックと見比べる（コードの各行をブロックに置きかえて並べる）
  let bvPane = null;
  function closeBv() { if (bvPane) { bvPane.remove(); bvPane = null; } const b = $('.eb.bvtoggle'); if (b) b.textContent = 'ブロックと見比べる'; }
  function openBv() {
    if (!window.BlockView) return;
    closeBv();
    bvPane = document.createElement('div');
    bvPane.className = 'bvpane';
    bvPane.innerHTML = '<p class="bvtip">いまのコードを、行ごとにブロックで表したものです（見るだけ）。書きかえるときは「コードを書く画面にもどる」を押してね。</p>' + window.BlockView.table(el.ta.value, { highlight: (t) => (t.trim() ? hlHtml(t) : ' ') });
    $('.editor').appendChild(bvPane);
    $('.eb.bvtoggle').textContent = 'コードを書く画面にもどる';
  }
  $('.eb.bvtoggle').addEventListener('click', () => { if (bvPane) { closeBv(); el.ta.focus(); } else openBv(); });
  let refFrom = 'home';
  function openRef() {
    if (busy || !window.BlockView) return;
    const v = $('.refv');
    if (!v.dataset.done) {
      const B = window.BlockView;
      let h = '<p style="margin:0 0 14px;color:#374151">左が Scratch のブロック、右が Python のコード。同じ行どうしが同じ命令です。ブロックの白いまる（入れる値）は、コードの ( ) の中に入ります。</p>';
      B.REFERENCE.forEach((g) => {
        h += '<section class="grp"><h2><i style="background:' + B.CAT[g.cat].c + '"></i>' + g.title + '</h2>';
        g.items.forEach((it) => { h += '<div class="item">' + B.table(it.code, { noHead: true, highlight: (t) => (t.trim() ? hlHtml(t) : ' ') }) + '<div class="note">' + it.note.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])) + '</div></div>'; });
        h += '</section>';
      });
      h += '<section class="grp"><h2><i style="background:#7C4FD0"></i>英語の意味</h2>' + Object.keys(B.WORDS).map((w) => '<div class="item">' + B.wordHtml({ name: w, parts: [{ w, d: B.WORDS[w] }] }) + '</div>').join('') + '</section>';
      h += '<div style="text-align:center;margin:10px auto 20px"><button class="bigbtn back-ref" type="button">もどる</button></div>';
      v.innerHTML = h;
      v.dataset.done = '1';
      v.querySelector('.back-ref').addEventListener('click', closeRef);
    }
    refFrom = !el.ex.classList.contains('hidden') ? 'ex' : !el.slides.classList.contains('hidden') ? 'slides' : 'home';
    if (refFrom === 'ex') { el.ex.classList.add('hidden'); $('.refv').classList.remove('hidden'); }
    else { el.home.classList.add('hidden'); el.slides.classList.add('hidden'); $('.refv').classList.remove('hidden'); }
    $('.go-ref').textContent = '対応表を閉じる';
    v.scrollTop = 0;
  }
  function closeRef() {
    $('.refv').classList.add('hidden');
    $('.go-ref').textContent = '対応表';
    if (refFrom === 'ex') el.ex.classList.remove('hidden');
    else if (refFrom === 'slides') el.slides.classList.remove('hidden');
    else el.home.classList.remove('hidden');
  }
  $('.go-ref').addEventListener('click', () => { if ($('.refv').classList.contains('hidden')) openRef(); else closeRef(); });
  const soundBtn = $('.sound');
  const paintSound = () => { soundBtn.textContent = sfx.on ? '🔊 音' : '🔇 音'; soundBtn.setAttribute('aria-pressed', String(sfx.on)); };
  paintSound();
  soundBtn.addEventListener('click', () => { sfx.on = !sfx.on; paintSound(); if (sfx.on) sfx.play('ok'); });
  $('.go-home').addEventListener('click', () => { if (!busy) renderHome(); });
  $('.quit').addEventListener('click', () => el.confirm.classList.remove('hidden'));
  $('.confirm .no').addEventListener('click', () => el.confirm.classList.add('hidden'));
  $('.confirm .yes').addEventListener('click', () => {
    el.confirm.classList.add('hidden');
    stopStage();
    bridge('stopAll').catch(() => {});
    HOST.post({ kind: 'closeTab' });
  });

  async function open() {
    el.root.classList.remove('hidden');
    if (!course) {
      el.home.innerHTML = '<div class="jnote" style="padding:20px">読みこみ中…</div>';
      try {
        const r = await fetch('/learn/course.json', { cache: 'no-cache' });
        course = await r.json();
        buildWordFirst();
        await loadProgress();
      } catch (e) {
        el.home.innerHTML = '<div class="jnote" style="padding:20px">課題を読みこめませんでした。インターネットにつながっているか確かめてね。</div>';
        return;
      }
      renderHome();
    } else if (!el.ex.classList.contains('hidden')) {
      startStage();
    }
  }

  window.BlockLearn = { open, evalExpect, canonicalLines, checkCode, locate, whatHappened };
})();
