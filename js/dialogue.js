/*
 * 對話流程：像店員一樣，記得剛才問了什麼、顧客回答的是什麼。
 * 純邏輯，不碰麥克風、喇叭與畫面，可以單獨測試。
 *
 * start() / hear(input) / silence() / touched() 都回傳一個「回合」：
 *   say      要播報的語句（陣列，每段對應一個音檔）
 *   show     畫面上的大字
 *   replies  快速回答按鈕 [{label, text}]，按了等於說那句話
 *   listen   播報後是否繼續收音；end 表示對話結束
 *   flash    要在畫面上標示的餐點編號 [{code, kind:'added'|'removed'|'asking'}]
 *   review   是否進入訂單確認畫面（送出一定要用手按）
 *   status, parsed, reason, outcome, executed   給測試紀錄用
 */
(function (root) {
  const need = (k, f) => (root.VO && root.VO[k]) || require(f);
  const num = need('zhNumber', './zh-number.js');
  const { createInterpreter, normalize, NEAR_REASONS } = need('parser', './parser.js');
  const P = need('phrases', './phrases.js');
  const defaults = need('config', './config.js');

  const NUM = '(\\d+|[零〇一二兩三四五六七八九十]+)';
  const YES = /^(?:對+啊?|對的|對沒錯|沒錯|是的?|是啊|好的?|好啊|嗯+|要|可以|正確|確定|ok|OK)$/;
  const NO = /^(?:不對|不是|錯了?|不要|不用|沒有|不好|取消|弄錯了?|聽錯了?)/;
  const WRONG = /^(?:不對|不是(?:這個)?|錯了?|弄錯了?|聽錯了?|取消|拿掉|不是我說的)$/;
  const FINISHED = /^(?:不用|不要|沒有|沒|不需要|夠)$/;
  const WANT_MORE = /^(?:要|有|還要|好|對|是|嗯+|我還要|再來)$/;
  const strip = (s) => normalize(s).replace(/[,,、.。;;!!??]/g, '').replace(/謝謝|麻煩|[啊喔哦呃欸吧啦]/g, '').replace(/(?<=.)了$/, '');

  function createDialogue({ menu, cart, config = {} }) {
    const cfg = { ...defaults, ...config };
    const interpret = createInterpreter(menu, cfg);
    const dish = (code) => menu.find((m) => m.code === code);
    const F = P.FIXED;
    const portion = (o) => `${dish(o.code).name}${num.quantity(o.qty)}${dish(o.code).unit}`;

    let ctx = { type: 'open' };
    let fails = 0, silences = 0, last = null; // last：最近加入的餐點編號
    let justDid = false; // 上一句話是否更改了購物車；只有這時說「不對」才會復原

    /* ---------- 組出回合 ---------- */
    const turn = (say, extra) => ({ say, show: '', replies: [], listen: true, end: false, flash: [], review: false, status: 'ok', parsed: '', reason: '', outcome: '', executed: false, ...extra });
    const qtyReplies = (d) => [1, 2, 3, 4].map((n) => ({ label: `${n} ${d.unit}`, text: `${num.quantity(n)}${d.unit}` })).concat({ label: '不要了', text: '不要' });
    const yesNo = [{ label: '對', text: '對' }, { label: '不對', text: '不對' }];
    const doneReply = () => (cart.count() ? [{ label: '這樣就好', text: '這樣就好' }] : []);

    function describe(ops, checkout) {
      const v = { ADD: '加', DEC: '減', SET: '改成', REMOVE: '取消' };
      return ops.map((o) => `${o.code}號${v[o.action]}${o.action === 'REMOVE' ? '' : o.qty}`).concat(checkout ? '點好了' : []).join('、');
    }
    const opText = (o) => (o.action === 'ADD' ? (o.given ? portion(o) : dish(o.code).name)
      : o.action === 'SET' ? `${dish(o.code).name}改成${num.quantity(o.qty)}${dish(o.code).unit}`
        : o.action === 'DEC' ? `${dish(o.code).name}減少${num.quantity(o.qty)}${dish(o.code).unit}` : `取消${dish(o.code).name}`);
    const opSay = (o) => (o.action === 'ADD' ? (o.given ? P.item(dish(o.code), o.qty) : P.name(dish(o.code)))
      : o.action === 'SET' ? P.changed(dish(o.code), o.qty) : `${opText(o)}。`);

    /* ---------- 問題 ---------- */
    function askQty(op, checkout, meta = {}) {
      const d = dish(op.code);
      ctx = { type: 'qty', code: op.code, checkout };
      return turn([P.askQty(d)], { show: `${d.name}，要幾${d.unit}？`, replies: qtyReplies(d), flash: [{ code: op.code, kind: 'asking' }], outcome: '詢問數量', ...meta });
    }
    function askConfirm(ops, checkout, meta = {}) {
      ctx = { type: 'confirm', ops, checkout };
      return turn([F.youMean, ...ops.map(opSay), F.right], {
        show: `您是說「${ops.map(opText).join('、')}」，對嗎？`, replies: yesNo,
        flash: ops.map((o) => ({ code: o.code, kind: 'asking' })), outcome: '詢問是否正確', ...meta });
    }
    function askWhich(codes, qty, meta = {}) {
      ctx = { type: 'which', codes, qty };
      return turn([F.which], {
        show: '請問要哪一種？', outcome: '詢問是哪一種',
        replies: codes.length <= 4 ? codes.map((c) => ({ label: dish(c).name, text: dish(c).name })) : [],
        flash: codes.length <= 4 ? codes.map((c) => ({ code: c, kind: 'asking' })) : [], ...meta });
    }
    /* 說了類別，而且菜單上只有一種：先說明有什麼，不當成顧客已經點了 */
    function askOnly(code, qty, meta = {}) {
      const d = dish(code);
      ctx = { type: 'confirm', ops: [{ action: 'ADD', code, qty: qty || 1, given: Boolean(qty) }], checkout: false };
      return turn([P.only(d)], { show: `我們有${d.name}，要嗎？`, replies: [{ label: '要', text: '要' }, { label: '不要', text: '不要' }], flash: [{ code, kind: 'asking' }], outcome: '只說了類別，詢問是否要這一種', ...meta });
    }
    /* 菜單上沒有的餐點：告知，不加入也不推薦其他餐點；原本還沒回答的問題繼續問 */
    function notListed(r) {
      const meta = { reason: r.reasons.join('；'), sure: r.sure };
      if (!r.sure) return { ...failed('unlisted', meta.reason, { say: [F.notOnMenu], show: `菜單上沒有「${r.item}」，請再說一次` }), sure: false };
      fails = 0;
      const again = pendingQuestion();
      return turn([F.notSold, ...(again.say.length ? again.say : [F.lookMenu])], {
        show: `我們沒有賣「${r.item}」。${again.show || '請看圖片上的餐點'}`, replies: again.replies, flash: again.flash, status: 'unlisted', outcome: '告知沒有賣，沒有加入', ...meta });
    }
    function askMore(before, show, meta = {}) {
      ctx = { type: 'more' };
      return turn([...before, F.more], { show: `${show}還需要什麼嗎？`, replies: doneReply(), ...meta });
    }
    function review(before, meta = {}) {
      ctx = { type: 'open' };
      if (!cart.count()) return { ...askMore([F.empty], '您還沒有點餐，', { outcome: '購物車是空的', ...meta }), executed: false };
      return turn([...before, F.review, P.total(cart.total()), F.submit], { show: '請確認餐點', listen: false, end: true, review: true, outcome: '進入訂單確認', executed: true, ...meta });
    }
    function askClear(meta = {}) {
      if (!cart.count()) return askMore([F.empty], '您還沒有點餐，', { outcome: '購物車是空的', ...meta });
      ctx = { type: 'clear' };
      return turn([F.askClear], { show: '餐點要全部取消嗎？', replies: [{ label: '對，全部取消', text: '對' }, { label: '不要取消', text: '不要' }], outcome: '詢問是否全部取消', ...meta });
    }

    function failed(status, reason, { say = [F.sayAgain], show = '不好意思，我沒聽清楚，請再說一次' } = {}) {
      fails++;
      if (fails >= cfg.maxFails) {
        ctx = { type: 'open' }; fails = 0;
        return turn([F.giveUp], { show: '請直接點圖片，或請店員幫忙', listen: false, end: true, status, reason, outcome: '連續聽不懂，改請顧客觸控' });
      }
      const again = pendingQuestion();
      return turn(fails === 1 ? [...say, ...again.say] : [...say, ...(again.say.length ? again.say : [F.hint]), F.useTouch], {
        show: again.show || (fails === 1 ? show : `${show}，例如「雞腿飯一份」`), replies: again.replies, flash: again.flash, status, reason, outcome: '請顧客重說' });
    }
    /* 還沒得到答案的問題，用來重問 */
    function pendingQuestion() {
      const keep = ctx;
      if (ctx.type === 'qty') { const d = dish(ctx.code); return { say: [P.askQtyAgain(d)], show: `${d.name}要幾${d.unit}？`, replies: qtyReplies(d), flash: [{ code: ctx.code, kind: 'asking' }] }; }
      let t = null;
      if (ctx.type === 'confirm') t = askConfirm(ctx.ops, ctx.checkout);
      if (ctx.type === 'which') t = askWhich(ctx.codes, ctx.qty);
      if (ctx.type === 'clear') t = askClear();
      ctx = keep;
      return t ? { say: t.say, show: t.show, replies: t.replies, flash: t.flash } : { say: [], show: '', replies: doneReply(), flash: [] };
    }

    /* ---------- 執行 ---------- */
    function execute(ops, checkout, meta = {}) {
      const res = cart.apply(ops);
      const parsed = describe(ops, checkout);
      if (!res.ok) {
        const d = dish(res.code);
        const [say, show] = {
          not_in_cart: [P.notInCart(d), `您沒有點${d.name}，`],
          too_few: [P.onlyHave(d), `${d.name}只有 ${res.have} ${d.unit}，沒有更改，`],
          too_many: [P.tooMany(d), `${d.name}最多 ${res.max} ${d.unit}，沒有更改，`],
        }[res.error];
        return askMore([say], show, { parsed, outcome: show.replace(/，$/, ''), ...meta });
      }
      fails = 0; justDid = true;
      const say = [F.ok], shown = [];
      ops.forEach((o) => {
        const d = dish(o.code), now = cart.qty(o.code);
        if (o.action === 'ADD') { say.push(P.item(d, o.qty)); shown.push(`${d.name} ${o.qty} ${d.unit}`); last = o.code; }
        else if (now) { say.push(P.changed(d, now)); shown.push(`${d.name}改成 ${now} ${d.unit}`); last = o.code; }
        else { say.push(P.removed(d)); shown.push(`取消${d.name}`); }
      });
      const flash = ops.map((o) => ({ code: o.code, kind: cart.qty(o.code) ? 'added' : 'removed', qty: o.action === 'ADD' ? o.qty : null }));
      const done = { parsed, flash, executed: true, outcome: `已更新：${shown.join('、')}`, ...meta };
      if (checkout) return review(say, done);
      return askMore(say, `好的，${shown.join('、')}。`, done);
    }

    /* 處理一句完整的指令 */
    function command(r) {
      const meta = { status: r.status, parsed: describe(r.ops, r.checkout), reason: r.reasons.join('；') };
      if (r.intent === 'clear') return askClear({ ...meta, parsed: '全部取消' });
      if (r.intent === 'checkout') return review([], { ...meta, parsed: '點好了' });
      if (r.status === 'unlisted') return notListed(r);
      if (r.status === 'choose') return r.codes.length === 1 ? askOnly(r.codes[0], r.qty, meta) : askWhich(r.codes, r.qty, meta);
      if (r.status === 'unknown') {
        if (r.suggest) {
          const s = interpret({ transcript: r.suggest });
          if (s.intent === 'edit') {
            const t = askConfirm(s.ops, s.checkout, { ...meta, outcome: '編號不存在，詢問是否為同音的編號' });
            return { ...t, say: [F.noSuch, ...t.say], show: `沒有 ${r.unknownCode} 號餐。${t.show}` };
          }
        }
        return failed('unknown', meta.reason, { say: [F.noSuch], show: '沒有這個編號，請說一號到六號，或餐點名稱' });
      }
      if (r.status === 'ok' || r.status === 'confirm') {
        const missing = cfg.askQuantity && r.ops.some((o) => o.action === 'ADD' && !o.given);
        const single = r.ops.length === 1;
        // 「雞腿」這種簡稱且沒說數量：問「雞腿飯，要幾份？」本身就會讓顧客確認餐點
        const nearOnly = r.reasons.every((x) => NEAR_REASONS.includes(x));
        if (missing && single && (r.status === 'ok' || nearOnly)) return askQty(r.ops[0], r.checkout, meta);
        if (missing && !single) return askConfirm(r.ops.map((o) => ({ ...o, given: true })), r.checkout, { ...meta, status: 'confirm', reason: [...r.reasons, '有餐點沒說數量，先以一份詢問'].join('；') });
        if (r.status === 'confirm') return askConfirm(r.ops, r.checkout, meta);
        return execute(r.ops, r.checkout, meta);
      }
      if (r.bareQty) {
        if (r.again && last) return askConfirm([{ action: 'ADD', code: last, qty: r.bareQty, given: true }], false, { ...meta, status: 'confirm' });
        return askWhich(menu.map((m) => m.code), r.bareQty, meta);
      }
      return failed(r.status, meta.reason);
    }

    /* ---------- 各種問題的回答 ---------- */
    function answerQty(input) {
      const { code, checkout } = ctx, d = dish(code);
      const read = (s) => {
        const m = new RegExp(`^(?:我?要|給我|來|大概|就)*${NUM}(?:份|分|個|杯|碗|盤|客)?(?:就好|好)?$`).exec(strip(s));
        const n = m ? num.parse(m[1]) : NaN;
        return n >= 1 ? n : null;
      };
      const t = strip(input.transcript), n = read(input.transcript);
      const others = (input.alternatives || []).map(read).filter((x) => x);
      const give = (qty) => [{ action: 'ADD', code, qty, given: true }];
      if (n) {
        const reasons = [];
        if (others.some((x) => x !== n)) reasons.push('辨識引擎有兩種可能的數量');
        if (input.confidence > 0 && input.confidence < cfg.minConfidence) reasons.push('辨識信心偏低');
        if (input.isFinal === false) reasons.push('辨識未完整結束');
        if (n >= cfg.largeQuantity) reasons.push('數量較多');
        return reasons.length ? askConfirm(give(n), checkout, { status: 'confirm', parsed: describe(give(n)), reason: reasons.join('；') }) : execute(give(n), checkout);
      }
      if (NO.test(t) || t === '算') {
        const rest = afterNo(input);
        if (rest) return rest;
        return askMore([F.ok], `好的，不加${d.name}。`, { parsed: '不要', outcome: `沒有加入${d.name}` });
      }
      // 「兩份，再一杯紅茶」「要兩份」：把問題裡的餐點補回去再理解一次
      const alone = interpret(input);
      if (alone.status === 'unlisted') return notListed(alone);
      const together = interpret({ ...input, transcript: `${code}號餐${input.transcript}`, alternatives: [] });
      if (alone.status !== 'ok' && ['ok', 'confirm'].includes(together.status) && together.ops.some((o) => o.code === code && o.given)) return command(together);
      if (alone.intent === 'edit' && alone.ops.length === 1 && alone.ops[0].code === code && !alone.ops[0].given) return askQty(alone.ops[0], checkout); // 只重複說「雞腿飯」
      if (others.length) return askConfirm(give(others[0]), checkout, { status: 'confirm', parsed: describe(give(others[0])), reason: '採用其他順位的辨識結果' });
      if (alone.intent || alone.status === 'choose' || alone.status === 'unknown') {
        // 顧客改說別的餐點：先處理那一個，並說明原本的還沒加入
        const next = command(alone);
        if (alone.intent !== 'edit') return next;
        return { ...next, say: [P.notAdded(d), ...next.say], reason: [next.reason, `${d.name}未回答數量，沒有加入`].filter(Boolean).join('；') };
      }
      return failed(alone.status, '沒有聽到數量');
    }
    /* 「不是，我要排骨飯」：否定之後接著說的內容 */
    function afterNo(input) {
      const rest = normalize(input.transcript).replace(NO, '').replace(/^[了啊喔,,、.。]+/, '');
      if (!/[\u4e00-\u9fff\d]{2,}/.test(rest)) return null;
      const r = interpret({ ...input, transcript: rest, alternatives: [] });
      if (r.status === 'unlisted') ctx = { type: 'open' }; // 原本的已被否定，不再追問
      const usable = r.intent === 'edit' || r.status === 'choose' || (r.status === 'unlisted' && r.sure);
      return usable ? command(r) : null;
    }

    function hear(input) {
      silences = 0;
      const t = strip(input.transcript);
      const c = ctx, canRevert = justDid;
      justDid = false;
      if (c.type === 'qty') return answerQty(input);

      if (c.type === 'confirm' || c.type === 'clear') {
        if (YES.test(t)) {
          fails = 0;
          if (c.type === 'clear') { cart.clear(); last = null; return askMore([F.cleared], '已經全部取消。', { parsed: '對', outcome: '已清空', executed: true }); }
          if (cfg.askQuantity && c.ops.length === 1 && c.ops[0].action === 'ADD' && !c.ops[0].given) return askQty(c.ops[0], c.checkout, { parsed: '對' });
          return execute(c.ops, c.checkout);
        }
        if (NO.test(t)) {
          if (c.type === 'clear') return askMore([F.kept], '好的，沒有更改。', { parsed: '不要', outcome: '顧客選擇不清空' });
          const rest = afterNo(input);
          if (rest) return rest;
          ctx = { type: 'open' };
          return turn([F.retry], { show: '不好意思，那請您再說一次', replies: doneReply(), parsed: '不對', outcome: '顧客回答不對，沒有加入' });
        }
        const r = interpret(input);
        if (c.type === 'confirm' && (r.intent === 'edit' || ['choose', 'unlisted'].includes(r.status))) return command(r);
        return failed('unclear', '沒有聽到對或不對');
      }

      if (c.type === 'more') {
        if (FINISHED.test(t)) return review([], { parsed: '點好了' });
        if (WRONG.test(t)) {
          if (!canRevert || !cart.canUndo()) return failed('unclear', '沒有可以復原的動作');
          const before = cart.count(); cart.undo();
          ctx = { type: 'open' };
          return turn([cart.count() < before ? F.undone : F.restored, F.retry], { show: '好的，已經改回來。請您再說一次', replies: doneReply(), parsed: '復原', outcome: '顧客說不對，已復原上一個動作', executed: true, undoLast: true });
        }
        if (WANT_MORE.test(t)) { ctx = { type: 'open' }; return turn([F.listening], { show: '請說您要的餐點', replies: doneReply(), parsed: '還要點', outcome: '請顧客繼續說' }); }
        // 「改成兩份」「少一份」沒說餐點時，指的是剛剛那一個
        if (last && /^(?:改|減|少)/.test(t)) {
          const r = interpret({ ...input, transcript: `${last}號餐${t}`, alternatives: [] });
          if (r.intent === 'edit' && r.ops.length === 1) return command(r);
        }
      }
      if (c.type === 'which') {
        const r = interpret(input);
        if (r.intent === 'edit' && r.ops.length === 1 && r.ops[0].action === 'ADD' && !r.ops[0].given && c.qty) {
          const op = { ...r.ops[0], qty: c.qty, given: true };
          return r.status === 'ok' && c.qty < cfg.largeQuantity ? execute([op], r.checkout) : askConfirm([op], r.checkout, { status: 'confirm', reason: r.reasons.join('；') });
        }
        if (r.status === 'choose' && r.codes.length >= c.codes.length) return failed('unclear', '仍然沒有說是哪一種');
        if (NO.test(t) && !r.intent) return askMore([F.ok], '好的。', { parsed: '不要', outcome: '顧客不選' });
        return command(r.status === 'choose' ? { ...r, qty: r.qty || c.qty } : r);
      }
      if (c.type === 'open' && FINISHED.test(t) && cart.count()) return review([], { parsed: '點好了' });
      return command(interpret(input));
    }

    function silence() {
      silences++;
      const meta = { status: 'silence', reason: '沒有聽到聲音' };
      if (silences >= 2) {
        const pend = ctx.type === 'qty' ? [P.notAdded(dish(ctx.code))] : [];
        const c = ctx; ctx = { type: 'open' }; silences = 0;
        return turn([...pend, F.bye], { show: `${c.type === 'qty' ? `${dish(c.code).name}還沒有加入。` : ''}需要點餐時，再按一下按鈕`, listen: false, end: true, replies: doneReply(), outcome: '沒有回應，結束對話', ...meta });
      }
      const q = pendingQuestion();
      if (q.say.length) return turn(q.say, { show: q.show, replies: q.replies, flash: q.flash, outcome: '再問一次', ...meta });
      if (cart.count()) return turn([F.moreAgain], { show: '還需要別的嗎？不用的話，請說「這樣就好」', replies: doneReply(), outcome: '再問一次', ...meta });
      return turn([F.hint], { show: '您可以說「雞腿飯一份」', outcome: '提示說法', ...meta });
    }

    return {
      hear, silence,
      start() {
        silences = 0; fails = 0;
        const more = cart.count() > 0;
        ctx = { type: more ? 'more' : 'open' };
        return turn([more ? F.more : F.greet], { show: more ? '還需要什麼嗎？' : '您好，請問要點什麼？', replies: doneReply() });
      },
      /* 顧客改用觸控、按停止：放下還沒回答的問題 */
      reset() { ctx = { type: 'open' }; fails = 0; silences = 0; justDid = false; },
      forget() { last = null; },
      context: () => ctx.type,
      /* 依目前聽到的內容，決定還要安靜多久才算說完 */
      waitMs(text) {
        const t = strip(text), w = cfg.wait;
        if (!t) return w.partial;
        if (ctx.type === 'confirm' || ctx.type === 'clear') { if (YES.test(t)) return w.answer; if (NO.test(t)) return w.noQuantity; }
        if (ctx.type === 'more' && (FINISHED.test(t) || WRONG.test(t))) return w.complete;
        if (ctx.type === 'qty' && new RegExp(`^${NUM}(?:份|分|個|杯|碗|盤|客)$`).test(t)) return w.answer;
        const r = interpret({ transcript: ctx.type === 'qty' ? `${ctx.code}號餐${text}` : text });
        if (['clear', 'checkout'].includes(r.intent)) return w.complete;
        if (r.intent === 'edit') return r.ops.every((o) => o.given || o.action === 'REMOVE') ? w.complete : w.noQuantity;
        if (['choose', 'unknown', 'unlisted'].includes(r.status)) return w.noQuantity;
        return w.partial; // 還聽不懂，可能只說了一半，多等一下
      },
    };
  }
  root.VO = root.VO || {};
  root.VO.createDialogue = createDialogue;
  if (typeof module !== 'undefined') module.exports = { createDialogue };
})(globalThis);
