// AIに聞く（アクティビティ共通）：返事は決まった形（JSON）で受けとる
//  - 1回目：道具（tool）つき・おまかせ → 2回目：文章のJSON → 3回目：軽いモデル
//  - 道具の強制（tool_choice: tool）はモデルの設定によってエラーになるので使わない
//  - 失敗したら例外を投げる（呼ぶ側で予備の動きを用意しておく）
export const MODEL = 'claude-sonnet-5-5';
export const FALLBACK_MODEL = 'claude-haiku-5-5';

function pickJSON(text) {
  const i = text.indexOf('{');
  if (i < 0) return null;
  for (let j = text.lastIndexOf('}'); j > i; j = text.lastIndexOf('}', j - 1)) {
    try { return JSON.parse(text.slice(i, j + 1)); } catch (e) { /* 短くしてためす */ }
  }
  return null;
}

async function once(env, model, o, useTool, ms) {
  const body = { model, max_tokens: o.maxTokens || 1500, system: o.system, messages: [{ role: 'user', content: o.user }] };
  if (useTool) {
    body.tools = [{ name: o.name, description: o.description || o.name, input_schema: o.schema }];
    body.tool_choice = { type: 'auto' };
    body.system = o.system + `\n\n答えは ${o.name} の道具（tool）で返してください。`;
  } else {
    body.system = o.system + '\n\n道具は使えません。次の形のJSONだけを書いてください（ほかの文字は書かない）：\n' + o.example;
  }
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify(body),
    signal: ms ? AbortSignal.timeout(ms) : undefined
  });
  if (!res.ok) {
    let msg = '';
    try { const e = await res.json(); msg = (e && e.error && e.error.message) || ''; } catch (e) { /* noop */ }
    const err = new Error('http ' + res.status + (msg ? ' ' + msg.slice(0, 80) : ''));
    err.status = res.status;
    throw err;
  }
  const d = await res.json();
  const use = (d.content || []).find((c) => c.type === 'tool_use' && c.input);
  if (use) return use.input;
  const j = pickJSON((d.content || []).filter((c) => c.type === 'text').map((c) => c.text).join(''));
  if (j) return j;
  throw new Error('format ' + (d.stop_reason || ''));
}

// o = { name, schema, example（JSONの見本の文字列）, system, user, maxTokens, tries }
//  tries：[[モデル, 道具を使うか, 待つ時間(ms)], …]。急ぐとき（返事がこないと授業が止まるとき）だけ決める
export async function askJSON(env, o) {
  if (!env.ANTHROPIC_API_KEY) throw new Error('no key');
  let last;
  for (const [model, useTool, ms] of o.tries || [[MODEL, true], [MODEL, false], [FALLBACK_MODEL, false]]) {
    try { return await once(env, model, o, useTool, ms); } catch (e) {
      last = e;
      console.log('ai error', o.name, model, useTool ? 'tool' : 'text', e.message);
      if (e.status === 401 || e.status === 403) break;
      if (e.status === 429 || e.status >= 500) await new Promise((r) => setTimeout(r, 400));
    }
  }
  throw last;
}
