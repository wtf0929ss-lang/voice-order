/* 測試紀錄頁 */
(function () {
  const { log, parser, testCases, MENU, phrases, createSpeaker } = window.VO;
  const $ = (id) => document.getElementById(id);
  const parse = parser.createParser(MENU);
  const STATUS = { ok: '直接執行', confirm: '先問顧客', unclear: '不明確', unknown: '編號不存在', empty: '沒有內容', error: '辨識失敗', choose: '太籠統，追問', silence: '沒有說話', echo: '系統回音' };
  const CONTEXT = { open: '要點什麼', more: '還需要什麼', qty: '要幾份', confirm: '對不對', which: '哪一種', clear: '全部取消？' };
  const COND = ['subject', 'age', 'noise', 'accent'];
  const sec = (ms) => (ms == null ? '—' : `${(ms / 1000).toFixed(1)} 秒`);
  const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '—');
  const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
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
    const real = voice.filter((e) => !['typed', 'button'].includes(e.source) && !['silence', 'echo'].includes(e.status)), marked = real.filter((e) => typeof e.correct === 'boolean');
    const count = (...s) => real.filter((e) => s.includes(e.status)).length;
    const voiceOnly = orders.filter((o) => o.voiceTries && o.touches <= 1), touchOnly = orders.filter((o) => !o.voiceTries);
    const stats = [
      ['語音次數', real.length],
      ['直接執行', `${count('ok')}（${pct(count('ok'), real.length)}）`],
      ['先問顧客', count('confirm', 'choose')],
      ['辨識失敗', `${count('unclear', 'unknown', 'empty', 'error')}（${pct(count('unclear', 'unknown', 'empty', 'error'), real.length)}）`],
      ['判讀正確率', `${pct(marked.filter((e) => e.correct).length, marked.length)}（已標 ${marked.length}）`],
      ['有錯卻直接執行', marked.filter((e) => !e.correct && e.status === 'ok' && e.executed).length],
      ['顧客按復原', real.filter((e) => e.undone).length],
      ['說完到結果（平均）', sec(avg(real.map((e) => e.latencyMs).filter((v) => v != null)))],
      ['語音點餐平均時間', sec(avg(voiceOnly.map((o) => o.durationMs)))],
      ['觸控點餐平均時間', sec(avg(touchOnly.map((o) => o.durationMs)))],
    ];
    $('stats').replaceChildren(...stats.map(([k, v]) => { const d = document.createElement('div'), b = document.createElement('b'), s = document.createElement('span'); b.textContent = v; s.textContent = k; d.append(b, s); return d; }));
    $('voice').replaceChildren(...voice.slice().reverse().map((e) => row(
      cell(time(e)), cell(cond(e)), cell(CONTEXT[e.context] || '—'), cell(e.transcript || '（沒有）', 't'), cell(e.parsed || '—'),
      cell(STATUS[e.status] + (e.reason ? `：${e.reason}` : ''), e.status === 'ok' ? 'good' : e.status === 'confirm' ? '' : 'bad'),
      cell(e.outcome + (e.undone ? '（已復原）' : '') + (e.source === 'typed' ? '（打字）' : e.source === 'button' ? '（按按鈕）' : '')), cell(e.confidence ? e.confidence.toFixed(2) : '—'),
      cell(sec(e.listenMs)), cell(sec(e.latencyMs)), cell(e.parseMs == null ? '—' : `${e.parseMs} ms`), cell(mark(e)))));
    $('orders').replaceChildren(...orders.slice().reverse().map((o) => row(
      cell(time(o)), cell(cond(o)), cell(!o.voiceTries ? '觸控' : o.touches <= 1 ? '語音' : '語音＋觸控'), cell(o.items), cell(`$${o.total}`), cell(sec(o.durationMs)), cell(`${o.voiceTries}（${o.voiceOk}）`), cell(o.touches))));
  }
  $('fNoise').onchange = $('fAccent').onchange = render;

  $('csv').onclick = () => {
    const cols = ['type', 'time', ...COND, 'source', 'transcript', 'alternatives', 'context', 'turn', 'restarts', 'parsed', 'status', 'reason', 'outcome', 'executed', 'undone', 'correct', 'confidence', 'listenMs', 'latencyMs', 'parseMs', 'orderNo', 'items', 'total', 'durationMs', 'voiceTries', 'voiceOk', 'talks', 'touches'];
    // 開頭為 = + - @ 的內容加上單引號，避免被試算表當成公式
    const q = (v) => { let s = Array.isArray(v) ? v.join(' / ') : String(v ?? ''); if (/^[=+\-@]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };
    const text = '\ufeff' + [cols.join(','), ...log.all().map((e) => cols.map((c) => q(e[c])).join(','))].join('\r\n');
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
