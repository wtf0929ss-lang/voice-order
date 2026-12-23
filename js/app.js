/* 點餐畫面：把辨識、解析、購物車、播報、紀錄串起來。 */
(function () {
  const { MENU, zhNumber, parser, createCart, createWebSpeechRecognizer, createSpeaker, log } = window.VO;
  const $ = (id) => document.getElementById(id);
  const dish = (code) => MENU.find((m) => m.code === code);

  const cart = createCart(MENU);
  const interpret = parser.createInterpreter(MENU);
  const recognizer = createWebSpeechRecognizer({ lang: 'zh-TW' }); // 要換引擎改這一行
  const speaker = createSpeaker({ lang: 'zh-TW' });

  let voiceState = 'idle'; // idle | listening | wait | off
  let fails = 0;
  let trial = newTrial();
  let onAnswer = null;
  function newTrial() { return { start: null, voice: 0, voiceOk: 0, touch: 0 }; }
  function touchStart() { if (!trial.start) trial.start = Date.now(); }

  /* ---------- 文字 ---------- */
  const money = (n) => `$${n}`;
  const portion = (code, qty) => `${dish(code).name}${zhNumber.quantity(qty)}${dish(code).unit}`;
  const totalSpeech = () => `目前總金額為${zhNumber.toChinese(cart.total())}元。`;
  function opsText(ops, done) {
    const groups = { ADD: [], DEC: [], SET: [], REMOVE: [] };
    ops.forEach((o) => groups[o.action].push(o.action === 'REMOVE' ? dish(o.code).name : o.action === 'SET' ? `${dish(o.code).name}改成${zhNumber.quantity(o.qty)}${dish(o.code).unit}` : portion(o.code, o.qty)));
    const verb = { ADD: '加入', DEC: '減少', SET: '將', REMOVE: '取消' };
    return Object.keys(groups).filter((k) => groups[k].length).map((k) => (done ? '已' : '') + verb[k] + groups[k].join('、'));
  }
  function cartError(e) {
    const d = dish(e.code);
    return {
      not_in_cart: `您沒有點${d.name}，餐點沒有更改。`,
      too_few: `${d.name}目前只有${zhNumber.quantity(e.have || 0)}${d.unit}，餐點沒有更改。`,
      too_many: `${d.name}最多只能點${zhNumber.toChinese(e.max || 0)}${d.unit}，餐點沒有更改。`,
    }[e.error];
  }
  function tell(text, { bad = false, speech = text } = {}) {
    $('message').textContent = text;
    $('voice').dataset.tone = bad ? 'bad' : '';
    speaker.speak(speech);
  }

  /* ---------- 畫面 ---------- */
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }

  const cards = new Map();
  MENU.forEach((m) => {
    const b = el('button', 'dish');
    b.setAttribute('aria-label', `${m.code} 號餐 ${m.name} ${m.price} 元，點一下加一${m.unit}`);
    const img = el('img'); img.src = m.image; img.alt = '';
    const no = el('span', 'no'); no.append(el('b', '', m.code), '號餐');
    const info = el('span', 'info'); info.append(el('span', 'name', m.name), el('span', 'price', money(m.price)));
    const have = el('span', 'have'); have.hidden = true;
    b.append(img, no, info, have);
    b.onclick = () => touchEdit([{ action: 'ADD', code: m.code, qty: 1 }]);
    $('menu').append(b);
    cards.set(m.code, have);
  });

  function render() {
    const lines = cart.lines(), focus = document.activeElement && document.activeElement.dataset.key;
    $('lines').replaceChildren(...lines.map((l) => {
      const li = el('li');
      const step = el('div', 'step');
      const btn = (text, label, key, ops, cls) => {
        const b = el('button', cls, text); b.setAttribute('aria-label', label); b.dataset.key = `${key}${l.code}`; b.onclick = () => touchEdit(ops); return b;
      };
      step.append(
        btn('−', `${l.name}減少一${l.unit}`, 'dec', [{ action: 'DEC', code: l.code, qty: 1 }]),
        el('output', '', l.qty),
        btn('+', `${l.name}增加一${l.unit}`, 'inc', [{ action: 'ADD', code: l.code, qty: 1 }]),
      );
      li.append(el('span', 'n', `${l.code}號 ${l.name}`), el('span', 's', money(l.subtotal)), step,
        btn('刪除', `刪除${l.name}`, 'del', [{ action: 'REMOVE', code: l.code }], 'del'));
      return li;
    }));
    if (focus) { const f = document.querySelector(`[data-key="${focus}"]`); if (f) f.focus(); }
    const none = !lines.length;
    $('empty').hidden = !none; $('clear').hidden = none; $('checkout').disabled = none;
    $('total').textContent = $('miniTotal').textContent = money(cart.total());
    $('miniCount').textContent = `共 ${cart.count()} 份`;
    $('undo').hidden = !cart.canUndo();
    MENU.forEach((m) => { const h = cards.get(m.code), q = cart.qty(m.code); h.hidden = !q; h.textContent = `已點 ${q}`; });
  }
  cart.onChange(render);
  /* 清單較長時，捲到剛更改的那一項（只捲清單，不捲整頁） */
  function reveal(ops) {
    const b = document.querySelector(`[data-key="inc${ops[ops.length - 1].code}"]`), box = $('lines');
    if (b && box.scrollHeight > box.clientHeight) { const li = b.closest('li'); box.scrollTop += li.getBoundingClientRect().top - box.getBoundingClientRect().top; }
  }

  function show(id) {
    document.querySelectorAll('.screen').forEach((s) => { s.hidden = s.id !== id; });
    window.scrollTo(0, 0);
  }
  function receipt(target) {
    target.replaceChildren(...cart.lines().map((l) => {
      const li = el('li'); li.append(el('span', '', l.name), el('span', '', `${l.qty} ${l.unit}`), el('span', '', money(l.subtotal))); return li;
    }));
  }

  /* 詢問視窗。只接受觸控回答，避免旁人說話誤觸 */
  function ask({ title, heard = '', list = [], yes, no, speech }, answer) {
    $('askTitle').textContent = title;
    $('askHeard').textContent = heard; $('askHeard').hidden = !heard;
    $('askList').replaceChildren(...list.map((t) => el('li', '', t)));
    $('askYes').textContent = yes; $('askNo').textContent = no;
    onAnswer = answer;
    $('ask').showModal();
    speaker.speak(speech || title);
  }
  function answered(v) { const f = onAnswer; onAnswer = null; $('ask').close(); speaker.stop(); if (f) f(v); }
  $('askYes').onclick = () => answered(true);
  $('askNo').onclick = () => answered(false);
  $('ask').addEventListener('cancel', (e) => { e.preventDefault(); answered(false); });

  /* ---------- 共用動作 ---------- */
  function askClear(done = () => {}) {
    if (!cart.count()) { tell('您還沒有點餐。'); return done('購物車是空的'); }
    ask({ title: '要把餐點全部取消嗎？', yes: '對，全部取消', no: '不要取消' }, (yes) => {
      if (yes) { cart.clear(); tell('餐點已經全部取消。'); } else tell('好的，餐點沒有更改。');
      done(yes ? '已清空' : '顧客選擇不清空');
    });
  }
  function goReview() {
    if (!cart.count()) { tell('您還沒有點餐，請先選擇餐點。', { bad: true }); return false; }
    recognizer.abort(); setVoice('idle');
    receipt($('reviewLines')); $('reviewTotal').textContent = money(cart.total());
    show('review');
    speaker.speak(`請確認您的餐點及金額，總共${zhNumber.toChinese(cart.total())}元。確認後即可送出訂單。`);
    return true;
  }

  /* ---------- 觸控 ---------- */
  function cancelListening() { // 觸控時停止收音，避免播報聲被錄進去
    if (voiceState === 'listening' || voiceState === 'wait') { recognizer.abort(); setVoice('idle'); }
  }
  function touchEdit(ops) {
    touchStart(); trial.touch++; cancelListening(); speaker.unlock();
    $('heard').textContent = '';
    const r = cart.apply(ops);
    if (!r.ok) return tell(cartError(r), { bad: true });
    reveal(ops);
    const s = opsText(ops, true).join('，');
    tell(`${s}，總共 ${money(cart.total())}`, { speech: `${s}，${totalSpeech()}` });
  }
  $('checkout').onclick = () => { trial.touch++; goReview(); };
  $('clear').onclick = () => { trial.touch++; cancelListening(); askClear(); };
  $('undo').onclick = () => {
    trial.touch++; cancelListening();
    if (cart.undo()) {
      const rows = log.all(), last = rows.filter((e) => e.type === 'voice').pop();
      if (last && last.id === lastVoiceEdit) log.update(last.id, { undone: true });
      lastVoiceEdit = null; $('heard').textContent = '';
      tell('已經復原上一個動作。', { speech: `已經復原，${totalSpeech()}` });
    }
  };
  $('back').onclick = () => { speaker.stop(); show('order'); tell('可以繼續點餐或修改。'); };
  $('toCart').onclick = () => $('cart').scrollIntoView({ behavior: 'smooth' });
  $('sound').onclick = () => {
    const on = $('sound').getAttribute('aria-pressed') !== 'true';
    $('sound').setAttribute('aria-pressed', on); $('sound').textContent = `語音播報：${on ? '開' : '關'}`;
    speaker.setEnabled(on);
  };
  $('submit').onclick = () => {
    if (!cart.count()) return; // 防止連按送出兩次
    const no = String(Math.floor(Math.random() * 900) + 100);
    $('orderNo').textContent = no; receipt($('doneLines')); $('doneTotal').textContent = money(cart.total());
    log.add({
      type: 'order', orderNo: no, total: cart.total(), items: cart.lines().map((l) => `${l.code}x${l.qty}`).join(' '),
      durationMs: trial.start ? Date.now() - trial.start : null, voiceTries: trial.voice, voiceOk: trial.voiceOk, touches: trial.touch,
    });
    cart.reset(); show('done');
    speaker.speak(`點餐完成，您的號碼是${[...no].map((d) => zhNumber.toChinese(Number(d))).join('')}號，謝謝您。`);
  };
  $('again').onclick = () => {
    speaker.stop(); cart.reset(); trial = newTrial(); fails = 0; $('heard').textContent = ''; show('order');
    $('message').textContent = canListen.ok ? '按一下綠色按鈕，說「一號餐兩份」' : OFF[canListen.reason];
    $('voice').dataset.tone = '';
  };

  /* ---------- 語音 ---------- */
  let lastVoiceEdit = null;
  const OFF = { unsupported: '這個瀏覽器不能用語音，請直接點圖片點餐', insecure: '需要 https 網址才能用語音，請直接點圖片點餐' };
  const canListen = recognizer.supported();
  function setVoice(s) {
    voiceState = canListen.ok ? s : 'off';
    $('voice').dataset.state = voiceState;
    $('micText').textContent = { idle: '按這裡說話', listening: '正在聽，請說', wait: '請稍等', off: '請用手點餐' }[voiceState];
    $('mic').disabled = voiceState === 'off';
  }
  const ERRORS = {
    'not-allowed': '沒有開啟麥克風權限，請直接點圖片點餐。',
    'service-not-allowed': '這台裝置沒有開啟語音辨識，請直接點圖片點餐。',
    'audio-capture': '找不到麥克風，請直接點圖片點餐。',
    network: '網路不通，暫時不能用語音，請直接點圖片點餐。',
    'no-speech': '沒有聽到聲音，請按按鈕再說一次。',
    'language-not-supported': '這台裝置不支援國語辨識，請直接點圖片點餐。',
  };
  function voiceFailed(message) {
    fails++;
    if (fails >= 2 && !message.includes('點圖片')) message += '也可以直接點圖片點餐。';
    tell(message, { bad: true });
  }

  $('mic').onclick = () => {
    if (voiceState === 'listening') { setVoice('wait'); recognizer.stop(); return; }
    if (voiceState !== 'idle') return;
    touchStart(); trial.voice++;
    speaker.unlock();
    const wasSpeaking = speaker.isSpeaking();
    speaker.stop(); // 先停止播報再收音，避免錄到自己的聲音
    setVoice('wait'); $('heard').textContent = ''; $('message').textContent = '準備中，請稍等'; $('voice').dataset.tone = '';
    const pressedAt = trial;
    setTimeout(() => {
      if (voiceState !== 'wait' || trial !== pressedAt || $('order').hidden) return setVoice('idle');
      recognizer.start({
        onListening() { if (voiceState === 'wait') { setVoice('listening'); $('message').textContent = '請說餐點編號和份數'; } },
        onInterim(t) { $('heard').textContent = `聽到：「${t}」`; },
        onResult(r) { setVoice('idle'); handleSpeech({ ...r, source: recognizer.name }); },
        onError(code) {
          setVoice('idle');
          const m = ERRORS[code] || '語音暫時不能用，請再試一次，或直接點圖片點餐。';
          log.add({ type: 'voice', source: recognizer.name, transcript: '', status: 'error', reason: code, outcome: m });
          voiceFailed(m);
        },
      });
    }, wasSpeaking ? 350 : 0);
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) { cancelListening(); speaker.stop(); } });

  function handleSpeech(input) {
    const t0 = performance.now();
    const r = interpret(input);
    const parseMs = Math.round((performance.now() - t0) * 100) / 100;
    $('heard').textContent = `聽到：「${input.transcript}」`;
    const id = log.add({
      type: 'voice', source: input.source, transcript: input.transcript, alternatives: input.alternatives || [],
      confidence: input.confidence || null, status: r.status, parsed: describe(r), reason: r.reasons.join('；'),
      listenMs: input.listenMs ?? null, latencyMs: input.latencyMs ?? null, parseMs, outcome: '等待顧客確認',
    });
    const outcome = (text, ok) => { log.update(id, { outcome: text, executed: Boolean(ok) }); if (ok) { trial.voiceOk++; fails = 0; } };

    const execute = () => {
      const res = cart.apply(r.ops);
      if (!res.ok) { const m = cartError(res); outcome(m, false); return voiceFailed(m); }
      lastVoiceEdit = id; reveal(r.ops);
      const s = opsText(r.ops, true).join('，');
      outcome(s, true);
      if (r.checkout && cart.count()) return goReview();
      tell(`${s}，總共 ${money(cart.total())}`, { speech: `${s}，${totalSpeech()}` });
    };

    if (r.status === 'unknown') {
      const codes = MENU.map((m) => m.code);
      outcome('編號不存在', false);
      return voiceFailed(`${r.reasons[0]}，請說${zhNumber.toChinese(Math.min(...codes))}號到${zhNumber.toChinese(Math.max(...codes))}號。`);
    }
    if (r.status === 'unclear' || r.status === 'empty') {
      outcome('請顧客重說', false);
      return voiceFailed(r.reasons[0] === '沒有說餐點編號' ? '請連同餐點編號一起說，例如「一號餐兩份」。' : '聽不清楚您要點什麼，請再說一次，例如「一號餐兩份」。');
    }
    if (r.intent === 'clear') return askClear((o) => outcome(o, o === '已清空'));
    if (r.intent === 'checkout') { const ok = goReview(); return outcome(ok ? '進入訂單確認' : '購物車是空的', ok); }
    if (r.status === 'confirm') {
      const list = opsText(r.ops, false);
      return ask({ title: '請問是這樣嗎？', heard: `聽到：「${input.transcript}」`, list, yes: '對', no: '不對，重說', speech: `請問是${list.join('，')}嗎？` }, (yes) => {
        if (yes) return execute();
        outcome('顧客回答不對', false);
        voiceFailed('好的，沒有更改。請按按鈕再說一次。');
      });
    }
    execute();
  }
  function describe(r) {
    if (r.intent === 'clear') return '全部取消';
    if (r.intent === 'checkout') return '點好了';
    const v = { ADD: '加', DEC: '減', SET: '改成', REMOVE: '取消' };
    return r.ops.map((o) => `${o.code}號${v[o.action]}${o.qty ?? ''}`).concat(r.checkout ? '點好了' : []).join('、');
  }

  /* ---------- 測試模式：index.html?test=1 可用打字代替說話 ---------- */
  if (new URLSearchParams(location.search).has('test')) {
    $('simulate').hidden = false;
    $('simulate').onsubmit = (e) => {
      e.preventDefault();
      const t = $('simText').value.trim(); if (!t) return;
      cancelListening(); touchStart(); trial.voice++; $('simText').value = '';
      handleSpeech({ transcript: t, source: 'typed' });
    };
  }

  setVoice('idle');
  if (!canListen.ok) $('message').textContent = OFF[canListen.reason];
  render();
})();
