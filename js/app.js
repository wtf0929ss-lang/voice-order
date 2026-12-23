/* 點餐畫面：把收音、對話流程、購物車、播報、紀錄串起來。 */
(function () {
  const { MENU, config, phrases, parser, createCart, createDialogue, createWebSpeechRecognizer, createSpeaker, log, stats } = window.VO;
  const $ = (id) => document.getElementById(id);
  const dish = (code) => MENU.find((m) => m.code === code);

  const cart = createCart(MENU);
  const dialogue = createDialogue({ menu: MENU, cart });
  const recognizer = createWebSpeechRecognizer({ lang: 'zh-TW' }); // 要換引擎改這一行
  const speaker = createSpeaker({ lang: 'zh-TW' });

  const canListen = recognizer.supported();

  let voiceState = 'idle'; // idle | speaking | listening | wait | tap | off
  let trial = stats.newTrial(); // 這張訂單是怎麼點的，定義見 js/stats.js
  let onAnswer = null;
  function touchStart() { if (!trial.start) trial.start = Date.now(); }

  /* ---------- 文字 ---------- */
  const money = (n) => `$${n}`;
  function tell(text, { bad = false, speech = [text] } = {}) {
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
    const badge = el('span', 'badge'); badge.hidden = true;
    const have = el('span', 'have'); have.hidden = true;
    b.append(img, no, info, have, badge);
    b.onclick = () => touchEdit([{ action: 'ADD', code: m.code, qty: 1 }]);
    $('menu').append(b);
    cards.set(m.code, { card: b, have, badge });
  });

  function render() {
    const lines = cart.lines(), focus = document.activeElement && document.activeElement.dataset.key;
    $('lines').replaceChildren(...lines.map((l) => {
      const li = el('li'); li.dataset.code = l.code;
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
    $('undo').hidden = active || !cart.canUndo();
    MENU.forEach((m) => { const h = cards.get(m.code).have, q = cart.qty(m.code); h.hidden = !q; h.textContent = `已點 ${q}`; });
  }
  cart.onChange(render);
  /* 清單較長時，捲到剛更改的那一項（只捲清單，不捲整頁） */
  function reveal(ops) {
    const b = document.querySelector(`[data-key="inc${ops[ops.length - 1].code}"]`), box = $('lines');
    if (b && box.scrollHeight > box.clientHeight) { const li = b.closest('li'); box.scrollTop += li.getBoundingClientRect().top - box.getBoundingClientRect().top; }
  }

  /* 在餐點圖片與購物車上標出剛才更改或正在詢問的餐點 */
  let markTimer = null;
  function clearMarks() {
    clearTimeout(markTimer);
    cards.forEach(({ card, badge }) => { card.classList.remove('added', 'asking', 'removed'); badge.hidden = true; });
    document.querySelectorAll('#lines .changed').forEach((li) => li.classList.remove('changed'));
  }
  function mark(list) {
    clearMarks();
    list.forEach(({ code, kind, qty }) => {
      const { card, badge } = cards.get(code);
      card.classList.add(kind); badge.hidden = false;
      badge.textContent = kind === 'asking' ? '這個嗎？' : kind === 'removed' ? '已取消' : qty ? `＋${qty} ${dish(code).unit}` : `共 ${cart.qty(code)} ${dish(code).unit}`;
      const li = document.querySelector(`#lines li[data-code="${code}"]`);
      if (li && kind === 'added') li.classList.add('changed');
    });
    if (list.length) {
      const c = cards.get(list[list.length - 1].code).card, box = c.getBoundingClientRect(), bottom = $('voice').getBoundingClientRect().top;
      if (box.top < 0 || box.bottom > bottom) window.scrollTo({ top: Math.max(0, window.scrollY + box.top - 20), behavior: 'smooth' });
      if (list[0].kind !== 'asking') markTimer = setTimeout(clearMarks, 4000);
    }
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
    speaker.speak(speech || [title]);
  }
  function answered(v) { const f = onAnswer; onAnswer = null; $('ask').close(); speaker.stop(); if (f) f(v); }
  $('askYes').onclick = () => answered(true);
  $('askNo').onclick = () => answered(false);
  $('ask').addEventListener('cancel', (e) => { e.preventDefault(); answered(false); });

  /* ---------- 共用動作 ---------- */
  function askClear() {
    if (!cart.count()) return tell('您還沒有點餐。', { speech: [phrases.FIXED.empty] });
    ask({ title: '要把餐點全部取消嗎？', yes: '對，全部取消', no: '不要取消', speech: [phrases.FIXED.askClear] }, (yes) => {
      if (yes) { trial.touchEdits++; cart.clear(); dialogue.forget(); tell('餐點已經全部取消。', { speech: [phrases.FIXED.cleared] }); } else tell('好的，餐點沒有更改。', { speech: [phrases.FIXED.kept] });
    });
  }
  function goReview(say) {
    if (!cart.count()) return tell('您還沒有點餐，請先選擇餐點。', { bad: true, speech: [phrases.FIXED.empty] });
    clearMarks();
    receipt($('reviewLines')); $('reviewTotal').textContent = money(cart.total());
    show('review');
    speaker.speak(say || [phrases.FIXED.review, phrases.total(cart.total()), phrases.FIXED.submit]);
  }

  /* ---------- 觸控 ---------- */
  /* 顧客改用觸控時結束語音對話並關閉麥克風，避免錄到播報聲或旁人說話 */
  function touchEdit(ops) {
    touchStart(); trial.touchEdits++; endConversation(); speaker.unlock();
    $('heard').textContent = '';
    const r = cart.apply(ops), d = dish(ops[0].code), now = cart.qty(d.code);
    if (!r.ok) return tell(`${d.name}最多只能點 ${r.max} ${d.unit}。`, { bad: true, speech: [phrases.tooMany(d)] });
    lastVoiceEdit = null;
    mark([{ code: d.code, kind: now ? 'added' : 'removed', qty: ops[0].action === 'ADD' ? 1 : null }]);
    reveal(ops);
    const added = ops[0].action === 'ADD';
    tell(`${added ? `已加入${d.name}，共 ${now} ${d.unit}` : now ? `${d.name}改成 ${now} ${d.unit}` : `${d.name}取消了`}，總共 ${money(cart.total())}`,
      { speech: [added && now === 1 ? phrases.item(d, 1) : now ? phrases.changed(d, now) : phrases.removed(d)] });
  }
  $('checkout').onclick = () => { trial.navTaps++; endConversation(); goReview(); };
  $('clear').onclick = () => { endConversation(); clearMarks(); askClear(); };
  $('undo').onclick = () => {
    trial.touchEdits++; endConversation(); clearMarks();
    if (cart.undo()) {
      if (lastVoiceEdit) log.update(lastVoiceEdit, { undone: true });
      lastVoiceEdit = null; $('heard').textContent = '';
      tell('已經復原上一個動作。', { speech: [phrases.FIXED.restored] });
    }
  };
  $('back').onclick = () => { speaker.stop(); show('order'); tell('可以繼續點餐或修改。', { speech: [] }); };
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
      durationMs: trial.start ? Date.now() - trial.start : null, method: stats.classify(trial), micTurns: trial.mic, micOk: trial.micOk, typedTurns: trial.typed, replyTaps: trial.replies,
      touchEdits: trial.touchEdits, navTaps: trial.navTaps, talks: trial.talks, tech: trial.tech,
    });
    cart.reset(); show('done');
    speaker.speak([phrases.FIXED.done]);
  };
  $('again').onclick = () => {
    speaker.stop(); cart.reset(); dialogue.reset(); dialogue.forget(); clearMarks(); lastVoiceEdit = null; trial = stats.newTrial(); turns = 0; $('heard').textContent = ''; show('order');
    $('message').textContent = canListen.ok ? IDLE_HINT : OFF[canListen.reason];
    $('voice').dataset.tone = '';
  };

  /* ---------- 語音對話 ---------- */
  let lastVoiceEdit = null;
  const IDLE_HINT = '按一下綠色按鈕，用說的就能點餐';
  const OFF = { unsupported: '這個瀏覽器不能用語音，請直接點圖片點餐', insecure: '需要 https 網址才能用語音，請直接點圖片點餐' };
  const ERRORS = {
    'not-allowed': '沒有開啟麥克風權限，請直接點圖片點餐。',
    'service-not-allowed': '這台裝置沒有開啟語音辨識，請直接點圖片點餐。',
    'audio-capture': '找不到麥克風，請直接點圖片點餐。',
    network: '網路不通，暫時不能用語音，請直接點圖片點餐。',
    'language-not-supported': '這台裝置不支援國語辨識，請直接點圖片點餐。',
  };
  let active = false;     // 是否在對話中
  let paused = false;     // 裝置不讓系統自動開麥克風，等顧客按一下再回答
  let tapToTalk = false;  // 同上，之後每回合都請顧客按一下
  let step = 0;           // 每進一步就加一，用來作廢過期的非同步動作
  let spoken = '';        // 最近一次播報內容，用來過濾錄到自己的聲音
  let turns = 0, silentErrors = 0;

  function setVoice(state) {
    voiceState = canListen.ok ? state : 'off';
    $('voice').dataset.state = voiceState; $('voice').dataset.active = active;
    $('micText').textContent = { idle: '按這裡說話', speaking: '按一下馬上說', listening: '正在聽，請說', wait: '請稍等', tap: '按這裡回答', off: '請用手點餐' }[voiceState];
    $('mic').disabled = voiceState === 'off';
    $('stop').hidden = !active;
    $('undo').hidden = active || !cart.canUndo();
  }
  function setReplies(list) {
    $('replies').replaceChildren(...list.map((r) => {
      const b = el('button', '', r.label);
      b.onclick = () => { touchStart(); recognizer.abort(); speaker.stop(); hear({ transcript: r.text, source: 'button' }); };
      return b;
    }));
  }

  /* 把對話流程的一個回合呈現出來：畫面、播報，然後繼續收音或結束 */
  function deliver(turn) {
    const me = ++step;
    $('message').textContent = turn.show;
    $('voice').dataset.tone = ['unclear', 'unknown', 'empty'].includes(turn.status) ? 'bad' : '';
    setReplies(turn.replies);
    mark(turn.flash);
    if (turn.executed && turn.flash.length) reveal(turn.flash);
    if (turn.review) { endConversation(); goReview(turn.say); return; }
    spoken = turn.say.join('');
    if (turn.end) active = false;
    setVoice(active ? 'speaking' : 'idle');
    speaker.speak(turn.say).then((finished) => {
      if (me !== step || !finished || !active) return;
      if (tapToTalk) { paused = true; return setVoice('tap'); }
      setTimeout(() => { if (me === step && active) listen(); }, speaker.isEnabled() ? config.echoGapMs : 0);
    });
  }

  function listen(byTap) {
    const me = ++step;
    paused = false;
    setVoice('wait'); $('heard').textContent = '';
    recognizer.start({
      onListening() { if (me === step) { silentErrors = 0; setVoice('listening'); } },
      onInterim(t) { if (me === step) $('heard').textContent = `聽到：「${t}」`; },
      onResult(r) {
        if (me !== step) return;
        if (isEcho(r)) {
          log.add({ type: 'voice', source: recognizer.name, transcript: r.transcript, status: 'echo', reason: '像是系統自己的播報聲', outcome: '忽略，繼續收音', turn: ++turns });
          return listen();
        }
        hear({ ...r, source: recognizer.name });
      },
      onError(code) {
        if (me !== step) return;
        if (code === 'no-speech') {
          const t = dialogue.silence();
          log.add({ type: 'voice', source: recognizer.name, transcript: '', status: t.status, reason: t.reason, outcome: t.outcome, turn: ++turns });
          return deliver(t);
        }
        voiceError(code, byTap);
      },
    }, { waitMs: dialogue.waitMs, noSpeechMs: config.noSpeechMs, maxMs: config.maxListenMs });
  }

  async function voiceError(code, byTap) {
    const me = step;
    // iPhone 等裝置可能只准在按下按鈕時開麥克風：改成每次按一下再回答，對話內容保留
    if (['not-allowed', 'service-not-allowed', 'start-failed'].includes(code) && !byTap && silentErrors === 0) {
      let denied = false;
      try { denied = (await navigator.permissions.query({ name: 'microphone' })).state === 'denied'; } catch (e) { /* 無法查詢 */ }
      if (me !== step || !active) return;
      if (!denied) { silentErrors++; tapToTalk = true; paused = true;
        log.add({ type: 'voice', source: recognizer.name, transcript: '', status: 'tech', reason: 'needs-tap', outcome: '改成每次按一下再回答，可繼續用語音', turn: ++turns });
        return setVoice('tap');
      }
    }
    const m = ERRORS[code] || '語音暫時不能用，請再試一次，或直接點圖片點餐。';
    log.add({ type: 'voice', source: recognizer.name, transcript: '', status: 'tech', reason: code, outcome: m, turn: ++turns });
    trial.tech++;
    endConversation();
    tell(m, { bad: true });
  }

  /* 錄到系統自己的聲音：剛開麥克風就有聲音，而且內容就是剛才播報的一段 */
  function isEcho(r) {
    const a = parser.normalize(r.transcript).replace(/[^\u4e00-\u9fff\d]/g, ''), b = parser.normalize(spoken).replace(/[^\u4e00-\u9fff\d]/g, '');
    return a.length >= 3 && r.firstMs !== null && r.firstMs < 700 && b.includes(a);
  }

  /* 收到一句話（語音、快速回答按鈕或打字），交給對話流程 */
  function hear(input) {
    const t0 = performance.now();
    const context = dialogue.context();
    const turn = dialogue.hear(input);
    const parseMs = Math.round((performance.now() - t0) * 100) / 100;
    if (turn.undoLast && lastVoiceEdit) log.update(lastVoiceEdit, { undone: true });
    const id = log.add({
      type: 'voice', source: input.source, transcript: input.transcript, alternatives: input.alternatives || [], confidence: input.confidence || null,
      context, status: turn.status, sure: turn.sure, parsed: turn.parsed, reason: turn.reason, outcome: turn.outcome, executed: turn.executed,
      listenMs: input.listenMs ?? null, latencyMs: input.latencyMs ?? null, restarts: input.restarts || 0, parseMs, turn: ++turns,
    });
    const understood = ['ok', 'confirm', 'choose'].includes(turn.status);
    if (input.source === 'button') { if (input.transcript === '這樣就好') trial.navTaps++; else trial.replies++; }
    else if (input.source === 'typed') { trial.typed++; if (understood) trial.typedOk++; }
    else { trial.mic++; if (understood) trial.micOk++; }
    if (turn.executed) lastVoiceEdit = turn.undoLast ? null : id;
    $('heard').textContent = input.source === 'button' ? '' : `聽到：「${input.transcript}」`;
    deliver(turn);
  }

  /* 結束對話並關閉麥克風，已點的餐點保留 */
  function endConversation() {
    step++; active = false; paused = false;
    recognizer.abort(); speaker.stop(); dialogue.reset();
    setReplies([]); setVoice('idle');
  }

  $('mic').onclick = () => {
    speaker.unlock();
    if (voiceState === 'listening') { setVoice('wait'); return recognizer.stop(); }      // 我說完了
    if (voiceState === 'speaking' || paused) { speaker.stop(); return listen(true); }     // 不等播完，直接說
    if (voiceState !== 'idle') return;
    touchStart(); clearMarks(); trial.talks++;
    active = true; silentErrors = 0; $('heard').textContent = '';
    deliver(dialogue.start());
  };
  $('stop').onclick = () => {
    endConversation(); clearMarks(); $('heard').textContent = '';
    $('message').textContent = cart.count() ? '語音已停止。點好了請按「點好了」，要繼續說請按綠色按鈕' : '語音已停止。可以直接點圖片，或按綠色按鈕再說';
    $('voice').dataset.tone = '';
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (active) $('stop').onclick(); speaker.stop(); } });

  /* ---------- 測試模式：index.html?test=1 可用打字代替說話 ---------- */
  if (new URLSearchParams(location.search).has('test')) {
    $('simulate').hidden = false;
    $('simulate').onsubmit = (e) => {
      e.preventDefault();
      const t = $('simText').value.trim(); if (!t) return;
      recognizer.abort(); speaker.unlock(); touchStart(); $('simText').value = '';
      hear({ transcript: t, source: 'typed' });
    };
  }

  render();
  setVoice('idle');
  if (!canListen.ok) {
    $('message').textContent = OFF[canListen.reason];
    // 同一個分頁只記一次，重新整理不重複計算
    let seen = false;
    try { seen = sessionStorage.getItem('voice-order-off') === '1'; sessionStorage.setItem('voice-order-off', '1'); } catch (e) { /* 無法判斷就照記 */ }
    if (!seen) log.add({ type: 'voice', source: recognizer.name, transcript: '', status: 'tech', reason: canListen.reason, outcome: OFF[canListen.reason] });
  }
})();
