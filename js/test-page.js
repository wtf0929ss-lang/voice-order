/* 測試紀錄頁 */
(function () {
  const { log, parser, testCases, MENU, phrases, createSpeaker, stats } = window.VO;
  const $ = (id) => document.getElementById(id);
  const parse = parser.createParser(MENU);
  const STATUS = { ok: '直接執行', confirm: '先問顧客', unclear: '不明確', unknown: '編號不存在', empty: '沒有內容', unlisted: '菜單沒有', tech: '技術問題', choose: '太籠統，追問', silence: '沒有說話', echo: '系統回音' };
  const SOURCE = { mic: '真人語音', typed: '文字模擬', button: '快速回答按鈕', silence: '真人語音', echo: '真人語音', tech: '—' };
  /* 說明判定結果；舊版紀錄的技術錯誤也會正確歸類 */
  function verdict(e) {
    const k = stats.kind(e);
    if (k === 'tech') return `技術問題：${stats.techName(e.reason)}`;
    if (k === 'silence') return '沒有說話';
    return (STATUS[e.status] || e.status) + (e.reason ? `：${e.reason}` : '');
  }
  const CONTEXT = { open: '要點什麼', more: '還需要什麼', qty: '要幾份', confirm: '對不對', which: '哪一種', clear: '全部取消？' };
  const COND = ['subject', 'age', 'noise', 'accent'];
  const sec = (ms) => (ms == null ? '—' : `${(ms / 1000).toFixed(1)} 秒`);
  const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '—');
  const cell = (v, cls) => { const td = document.createElement('td'); if (cls) td.className = cls; if (v instanceof Node) td.append(v); else td.textContent = v ?? '—'; return td; };
  const row = (...c) => { const tr = document.createElement('tr'); tr.append(...c); return tr; };
  const time = (e) => new Date(e.time).toLocaleString('zh-TW', { hour12: false });
  const cond = (e) => COND.map((k) => e[k]).filter(Boolean).join('・') || '—';

  const saved = log.conditions();
  COND.forEach((k) => { $(k).value = saved[k] || ''; $(k).oninput = () => log.setConditions(Object.fromEntries(COND.map((c) => [c, $(c).value.trim()]))); });

  function mark(e) {
    const box = document.createElement('div'); box.className = 'mark';
    [['對', true], ['錯', false]].forEach(([t, v]) => {
      const b = document.createElement('button'); b.textContent = t; b.setAttribute('aria-pressed', e.correct === v);
      b.onclick = () => { log.update(e.id, { correct: e.correct === v ? null : v }); render(); };
      box.append(b);
    });
    return box;
  }
  function render() {
    const keep = (e) => (!$('fNoise').value || e.noise === $('fNoise').value) && (!$('fAccent').value || e.accent === $('fAccent').value);
    const all = log.all().filter(keep), voice = all.filter((e) => e.type === 'voice'), orders = all.filter((e) => e.type === 'order');
    const s = stats.summarize(all), m = s.mic, t = s.typed;
    const fill = (id, items) => $(id).replaceChildren(...items.map(([k, v]) => { const d = document.createElement('div'), b = document.createElement('b'), n = document.createElement('span'); b.textContent = v; n.textContent = k; d.append(b, n); return d; }));
    const part = (a, b) => `${a}（${pct(a, b)}）`;
    fill('stats', [
      ['真人語音句數', m.total], ['直接聽懂', part(m.direct, m.total)], ['先問顧客', part(m.asked, m.total)], ['辨識失敗', part(m.failed, m.total)], ['菜單沒有的餐點', part(m.notOnMenu, m.total)],
      ['判讀正確率', `${pct(m.correct, m.marked)}（已標 ${m.marked}）`], ['有錯卻直接執行', m.wrongExecuted], ['事後復原', m.undone], ['說完到結果（平均）', sec(m.latencyMs)],
    ]);
    fill('tech', [['技術問題合計', s.techTotal], ...Object.entries(s.tech), ['沒有說話', s.silence], ['錄到系統聲音', s.echo]]);
    fill('typedStats', [['文字模擬句數', t.total], ['直接聽懂', part(t.direct, t.total)], ['先問', part(t.asked, t.total)], ['看不懂', part(t.failed, t.total)], ['菜單沒有的餐點', part(t.notOnMenu, t.total)]]);
    $('orderStats').replaceChildren(...s.orders.filter((o) => o.count || ['voice', 'touch', 'mixed', 'typed'].includes(o.method)).map((o) => row(cell(o.name), cell(o.count), cell(o.method === 'legacy' ? '不計算' : sec(o.averageMs)), cell(o.method === 'legacy' ? '—' : o.timed))));
    $('voice').replaceChildren(...voice.slice().reverse().map((e) => row(
      cell(time(e)), cell(cond(e)), cell(SOURCE[stats.kind(e)]), cell(CONTEXT[e.context] || '—'), cell(e.transcript || '（沒有）', 't'), cell(e.parsed || '—'),
      cell(verdict(e), e.status === 'ok' ? 'good' : e.status === 'confirm' ? '' : 'bad'),
      cell(e.outcome + (e.undone ? '（已復原）' : '')), cell(e.confidence ? e.confidence.toFixed(2) : '—'),
      cell(sec(e.listenMs)), cell(sec(e.latencyMs)), cell(e.parseMs == null ? '—' : `${e.parseMs} ms`), cell(stats.kind(e) === 'mic' ? mark(e) : '—'))));
    $('orders').replaceChildren(...orders.slice().reverse().map((o) => row(
      cell(time(o)), cell(cond(o)), cell(stats.METHODS[o.method || 'legacy'] + (o.tech ? '（有技術問題）' : '')), cell(o.items), cell(`$${o.total}`), cell(sec(o.durationMs)), cell(o.method ? `${o.micTurns}（${o.micOk}）` : '—'), cell(o.method ? o.typedTurns : '—'), cell(o.method ? o.touchEdits + o.replyTaps : '—'))));
  }
  $('fNoise').onchange = $('fAccent').onchange = render;

  $('csv').onclick = () => {
    const cols = ['type', 'inputKind', 'time', ...COND, 'source', 'transcript', 'alternatives', 'context', 'turn', 'restarts', 'parsed', 'status', 'sure', 'reason', 'outcome', 'executed', 'undone', 'correct', 'confidence', 'listenMs', 'latencyMs', 'parseMs', 'orderNo', 'items', 'total', 'durationMs', 'method', 'micTurns', 'micOk', 'typedTurns', 'replyTaps', 'touchEdits', 'navTaps', 'talks', 'tech'];
    // 開頭為 = + - @ 的內容加上單引號，避免被試算表當成公式
    const q = (v) => { let s = Array.isArray(v) ? v.join(' / ') : String(v ?? ''); if (/^[=+\-@]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };
    const text = '\ufeff' + [cols.join(','), ...log.all().map((e) => cols.map((c) => q(c === 'inputKind' ? stats.kind(e) : c === 'method' && e.type === 'order' ? e.method || 'legacy' : e[c])).join(','))].join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' })); a.download = 'voice-order-log.csv'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  /* 聲音 */
  const speaker = createSpeaker();
  const showVoice = () => {
    const d = speaker.describe();
    $('voiceNow').textContent = d.source === 'recorded' ? '目前：預先錄製的聲音' : `目前：${d.voice || '沒有台灣國語聲音，可能唸不出來'}`;
  };
  $('voiceMode').value = speaker.getMode();
  $('voiceMode').onchange = () => { speaker.setMode($('voiceMode').value); showVoice(); };
  $('hearIt').onclick = () => speaker.speak([phrases.FIXED.ok, phrases.item(MENU[0], 2), phrases.FIXED.more]);
  if (window.speechSynthesis && speechSynthesis.addEventListener) speechSynthesis.addEventListener('voiceschanged', showVoice);
  showVoice();
  const sample = new Audio();
  [[57, '1 沉穩女聲（目前使用）'], [50, '2 一般女聲'], [32, '3 活潑女聲'], [46, '4 低沉女聲']].forEach(([id, label]) => {
    const b = document.createElement('button'); b.textContent = `試聽 ${label}`;
    b.onclick = () => { speaker.stop(); sample.src = `audio/samples/${id}.mp3`; sample.play().catch(() => {}); };
    $('samples').append(b);
  });

  let armed = null;
  $('clear').onclick = () => {
    if (!armed) { $('clear').textContent = '再按一次確定清除'; armed = setTimeout(() => { armed = null; $('clear').textContent = '清除全部紀錄'; }, 4000); return; }
    clearTimeout(armed); armed = null; $('clear').textContent = '清除全部紀錄'; log.clear(); render();
  };
  const tryIt = () => { const r = parse($('text').value); $('out').textContent = `判定：${STATUS[r.status]}\n動作：${testCases.describe(r) || '無'}\n原因：${r.reasons.join('；') || '無'}`; };
  $('text').oninput = tryIt; tryIt();
  $('auto').onclick = () => {
    const res = testCases.run(parse), bad = res.filter((r) => !r.pass);
    $('autoOut').hidden = false;
    $('autoOut').textContent = `${res.length - bad.length} / ${res.length} 句通過\n` + res.map((r) => `${r.pass ? '通過' : '失敗'}　「${r.text}」→ ${r.actual}${r.pass ? '' : `（預期 ${r.expected}）`}`).join('\n');
  };
  window.addEventListener('storage', (e) => { if (e.key === log.KEY) render(); });
  render();
})();
