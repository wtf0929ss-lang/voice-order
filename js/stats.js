/*
 * 測試統計。純函式，定義集中在這裡；test.html 的說明文字與此一致。
 *
 * 訂單依「餐點是怎麼點的」分類（method）：
 *   voice       真人語音：餐點全部用麥克風說出來
 *   typed       文字模擬：餐點全部用打字輸入
 *   touch       觸控：餐點全部用手點，沒有嘗試語音
 *   touch_after 語音未成後改觸控：按過麥克風，但沒有任何一句被聽懂（或沒說話），最後全部用手點
 *   mixed       語音＋觸控：有說話被聽懂，也用手加入、修改、復原或按快速回答
 *   typed_mixed 含文字模擬的混合操作
 *   legacy      改版前的紀錄，當時沒有分開記錄，無法確定
 * 「點好了」「這樣就好」「停止語音」「回去修改」「送出」只是操作流程，不算用觸控點餐。
 */
(function (root) {
  const METHODS = {
    voice: '真人語音', touch: '觸控', mixed: '語音＋觸控', touch_after: '語音未成後改觸控',
    typed: '文字模擬', typed_mixed: '文字模擬＋其他', legacy: '舊紀錄（未分類）',
  };
  /* 只有完整、單一方式且過程沒有技術問題的訂單才計入平均時間 */
  const newTrial = () => ({ start: null, mic: 0, micOk: 0, typed: 0, typedOk: 0, replies: 0, touchEdits: 0, navTaps: 0, talks: 0, tech: 0 });

  function classify(t) {
    const byHand = t.replies + t.touchEdits;
    if (t.typed) return t.mic || t.touchEdits || t.replies ? 'typed_mixed' : 'typed';
    if (t.micOk) return byHand ? 'mixed' : 'voice';
    return t.talks ? 'touch_after' : 'touch';
  }

  /* 技術問題：不是聽錯，而是麥克風、裝置、瀏覽器或網路不能用 */
  const TECH = {
    'not-allowed': '麥克風權限', 'service-not-allowed': '麥克風權限', 'audio-capture': '找不到麥克風',
    unsupported: '瀏覽器不支援', insecure: '不是 https 網址', 'language-not-supported': '瀏覽器不支援', 'needs-tap': '不能自動開麥克風',
    network: '網路或辨識服務', 'start-failed': '麥克風無法啟動',
  };
  const techName = (code) => TECH[code] || '其他技術問題';

  /* 每筆語音紀錄的輸入方式與結果類別；也能讀舊版紀錄 */
  function kind(e) {
    if (e.type !== 'voice') return null;
    if (e.source === 'typed' || e.source === 'button') return e.source;
    if (e.status === 'tech') return 'tech';
    if (e.status === 'error') return e.reason === 'no-speech' ? 'silence' : 'tech';
    if (e.status === 'silence' || e.status === 'echo') return e.status;
    return 'mic';
  }
  const FAILED = ['unclear', 'empty'];
  const failed = (e) => FAILED.includes(e.status) || (e.status === 'unlisted' && e.sure === false);
  const average = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

  function talk(list) {
    const n = (f) => list.filter(f).length;
    const marked = list.filter((e) => typeof e.correct === 'boolean');
    return {
      total: list.length,
      direct: n((e) => e.status === 'ok'),
      asked: n((e) => ['confirm', 'choose'].includes(e.status)),
      notOnMenu: n((e) => e.status === 'unknown' || (e.status === 'unlisted' && e.sure !== false)),
      failed: n(failed),
      undone: n((e) => e.undone),
      marked: marked.length, correct: marked.filter((e) => e.correct).length,
      wrongExecuted: marked.filter((e) => !e.correct && e.executed && e.status === 'ok').length,
      latencyMs: average(list.map((e) => e.latencyMs).filter((v) => v != null)),
    };
  }

  function summarize(list) {
    const by = (k) => list.filter((e) => kind(e) === k);
    const orders = list.filter((e) => e.type === 'order');
    const tech = {};
    by('tech').forEach((e) => { const n = techName(e.reason); tech[n] = (tech[n] || 0) + 1; });
    return {
      mic: talk(by('mic')), typed: talk(by('typed')),
      silence: by('silence').length, echo: by('echo').length, tech, techTotal: by('tech').length,
      orders: Object.keys(METHODS).map((m) => {
        const all = orders.filter((o) => (o.method || 'legacy') === m);
        const timed = m === 'legacy' ? [] : all.filter((o) => !o.tech && o.durationMs != null);
        return { method: m, name: METHODS[m], count: all.length, timed: timed.length, averageMs: average(timed.map((o) => o.durationMs)) };
      }),
    };
  }
  root.VO = root.VO || {};
  root.VO.stats = { METHODS, newTrial, classify, kind, failed, techName, summarize };
  if (typeof module !== 'undefined') module.exports = root.VO.stats;
})(globalThis);
