/* 統計分類測試。執行：node tests/stats.js */
const assert = require('assert');
const { newTrial, classify, kind, summarize } = require('../js/stats.js');
const T = (o) => classify({ ...newTrial(), ...o });
assert.strictEqual(T({ mic: 3, micOk: 3, talks: 1, navTaps: 2 }), 'voice', '只按點好了、停止，仍是真人語音');
assert.strictEqual(T({ typed: 3, navTaps: 1 }), 'typed');
assert.strictEqual(T({ touchEdits: 2, navTaps: 1 }), 'touch');
assert.strictEqual(T({ mic: 1, micOk: 1, talks: 1, touchEdits: 1 }), 'mixed');
assert.strictEqual(T({ mic: 1, micOk: 1, talks: 1, replies: 1 }), 'mixed', '按快速回答也是用手');
assert.strictEqual(T({ typed: 1, mic: 1 }), 'typed_mixed');
assert.strictEqual(T({ typed: 1, replies: 1 }), 'typed_mixed');
assert.strictEqual(T({ talks: 1, touchEdits: 2 }), 'touch_after');
assert.strictEqual(T({ talks: 1, mic: 2, touchEdits: 2 }), 'touch_after', '說了但都聽不懂');
const v = (o) => ({ type: 'voice', source: 'web-speech', status: 'ok', ...o }), o = (method, durationMs, x) => ({ type: 'order', method, durationMs, tech: 0, ...x });
assert.strictEqual(kind(v({ status: 'error', reason: 'not-allowed' })), 'tech', '舊版的權限錯誤');
assert.strictEqual(kind(v({ status: 'error', reason: 'no-speech' })), 'silence', '舊版的沒有說話');
const s = summarize([
  v({ latencyMs: 1000, correct: true }), v({ status: 'confirm', latencyMs: 2000 }), v({ status: 'unclear' }), v({ status: 'unlisted', sure: true }), v({ status: 'unlisted', sure: false }), v({ status: 'unknown' }),
  v({ correct: false, executed: true }), v({ source: 'typed', latencyMs: null }), v({ source: 'typed', status: 'unclear' }), v({ source: 'button' }),
  v({ status: 'silence' }), v({ status: 'echo' }), v({ status: 'tech', reason: 'not-allowed' }), v({ status: 'tech', reason: 'unsupported' }), v({ status: 'tech', reason: 'network' }),
  o('voice', 30000), o('voice', 50000), o('voice', 900000, { tech: 1 }), o('typed', 1000), o('touch', 20000), o('mixed', 60000), { type: 'order', durationMs: 5, voiceTries: 2, touches: 1 },
]);
assert.deepStrictEqual([s.mic.total, s.mic.direct, s.mic.asked, s.mic.failed, s.mic.notOnMenu, s.mic.latencyMs, s.mic.wrongExecuted], [7, 2, 1, 2, 2, 1500, 1]);
assert.deepStrictEqual([s.typed.total, s.typed.failed, s.silence, s.echo, s.techTotal], [2, 1, 1, 1, 3]);
assert.deepStrictEqual(s.tech, { 麥克風權限: 1, 瀏覽器不支援: 1, 網路或辨識服務: 1 });
const ord = Object.fromEntries(s.orders.map((x) => [x.method, x]));
assert.strictEqual(ord.voice.averageMs, 40000, '文字模擬與有技術問題的訂單不得影響真人語音時間');
assert.deepStrictEqual([ord.voice.count, ord.voice.timed, ord.typed.averageMs, ord.touch.averageMs, ord.mixed.averageMs], [3, 2, 1000, 20000, 60000]);
assert.deepStrictEqual([ord.legacy.count, ord.legacy.averageMs], [1, null], '舊紀錄保留但不計入平均');
console.log('統計分類：通過');
