/*
 * 指令解析：把一句話變成購物車動作。純函式，不碰畫面、麥克風或購物車。
 *
 * 原則：寧可多問一次，也不猜。整句話的每個字都必須看得懂：
 *   ok       全部看懂，可直接執行
 *   confirm  看懂餐點，但有不確定之處，要顧客按「對」才執行
 *   unclear  不明確，不執行，請顧客重說
 *   unknown  說了菜單上沒有的編號，整句都不執行
 */
(function (root) {
  const num = root.VO && root.VO.zhNumber ? root.VO.zhNumber : require('./zh-number.js');
  const NUM = '(?:\\d+|[零〇一二兩三四五六七八九十百千]+)';
  const LARGE_QTY = 10; // 一次說到這個數量就先確認

  function normalize(text) {
    return String(text || '')
      .normalize('NFKC')
      .replace(/[两俩倆]/g, '兩').replace(/号/g, '號').replace(/参/g, '參').replace(/单/g, '單')
      .replace(/个|個/g, '個').replace(/鸡|鷄/g, '雞').replace(/卤/g, '滷').replace(/饭/g, '飯')
      .replace(/面/g, '麵').replace(/红/g, '紅').replace(/减/g, '減').replace(/点/g, '點')
      .replace(/删/g, '刪').replace(/来/g, '來').replace(/结|帐|账/g, (c) => (c === '结' ? '結' : '帳'))
      // 「號餐」常見的同音誤字；只在前面是數字時修正
      .replace(new RegExp(`(${NUM})\\s*號\\s*[餐參蠶殘]`, 'g'), '$1號餐')
      .replace(/\s+/g, '');
  }

  function buildLexer(menu) {
    const names = {};
    menu.forEach((m) => [m.name, ...(m.aliases || [])].forEach((n) => { names[normalize(n)] = m.code; }));
    const nameRe = Object.keys(names).sort((a, b) => b.length - a.length).join('|');
    // 順序即優先順序
    const rules = [
      ['CLEAR', /^(?:(?:全部|通通|統統|全都|所有)的?(?:餐點?|東西)?都?(?:取消|刪除|刪掉|不要|清空|清掉)了?|(?:取消|刪除|清空)(?:全部|所有)的?(?:餐點?|東西)?|清空(?:購物車)?)/],
      ['REJECT', /^(?:不是|還是|或者?|不要再|不要加|不用|不想|不能|別|先不|還沒|換|沒有(?!了)|除了|每|到|半|嗎|多少|什麼|幾)/],
      ['DONE', /^(?:我?點(?:好|完)了?|(?:就)?這樣就?(?:好|可以)了?|就這樣|結帳|送出(?:訂單)?|完成|沒有了)/],
      ['HAO', /^好了/],
      ['ITEM', new RegExp(`^第?(${NUM})號餐?`)],
      ['NAME', new RegExp(`^(?:${nameRe})`)],
      ['QTY', new RegExp(`^(${NUM})(?:份|分|個|杯|碗|盤|客)`)],
      ['SET', /^(?:改成|改為|改)/],
      ['REMOVE', /^(?:取消|刪除|刪掉|去掉|拿掉|不要了?)/],
      ['DEC', /^(?:減少|減掉|減|少)/],
      ['EACH', /^(?:都各|各|都)/],
      ['ADD', /^(?:我要|還要|再加|加點|再來|再要|再|加|來|要|點|給我)/],
      ['SEP', /^(?:[,,、.。;;!!??]|還有|另外|然後|以及|跟|和)/],
      ['BA', /^把/],
      ['FILLER', /^(?:我|想|請|幫|麻煩|謝謝|那個|那|呃|嗯|啊|喔|哦|吧|了|的|好|欸|就|數量|老闆|小姐|你好|您好)/],
      ['BARE', new RegExp(`^(${NUM})`)],
    ];
    return function lex(text) {
      const out = [];
      for (let s = text; s;) {
        let hit = null;
        for (const [type, re] of rules) {
          const m = re.exec(s);
          if (m) { hit = { type, text: m[0], n: m[1] ? num.parse(m[1]) : undefined }; break; }
        }
        if (!hit) hit = { type: 'OTHER', text: s[0] };
        if (hit.type === 'NAME') hit.n = names[hit.text];
        s = s.slice(hit.text.length);
        out.push(hit);
      }
      return out;
    };
  }

  function createParser(menu) {
    const lex = buildLexer(menu);
    const codes = new Set(menu.map((m) => m.code));

    return function parse(text) {
      const normalized = normalize(text);
      const base = { normalized, intent: null, ops: [], checkout: false, reasons: [] };
      const fail = (status, reason, extra) => ({ ...base, status, reasons: [reason], ...extra });
      const unclear = (reason) => fail('unclear', reason);

      if (!normalized) return fail('empty', '沒有內容');
      const all = lex(normalized);
      const bad = all.find((t) => t.type === 'REJECT');
      if (bad) return unclear(`語意不明確：「${bad.text}」`);

      const toks = all.filter((t) => t.type !== 'FILLER' && t.type !== 'OTHER');
      const leftover = all.filter((t) => t.type === 'OTHER').map((t) => t.text).join('');
      const hasItem = toks.some((t) => t.type === 'ITEM' || t.type === 'NAME');

      // 整句指令
      if (!hasItem) {
        const rest = toks.filter((t) => t.type !== 'SEP' && t.type !== 'ADD').map((t) => t.type);
        if (!leftover && rest.length === 1) {
          if (rest[0] === 'CLEAR') return { ...base, status: 'ok', intent: 'clear' };
          if (rest[0] === 'DONE' || rest[0] === 'HAO') return { ...base, status: 'ok', intent: 'checkout', checkout: true };
        }
        return unclear(toks.some((t) => t.type === 'QTY') ? '沒有說餐點編號' : '聽不懂這個指令');
      }
      if (toks.some((t) => t.type === 'CLEAR')) return unclear('同時說了全部取消和餐點編號');

      const unknown = toks.find((t) => t.type === 'ITEM' && !codes.has(t.n));
      if (unknown) return fail('unknown', `沒有 ${Number.isNaN(unknown.n) ? unknown.text : unknown.n + ' 號餐'}`, { unknownCode: unknown.n });

      const entries = [], confirm = new Set();
      let verb = 'ADD', verbFresh = false; // 目前的前置動詞、是否剛說出口還沒用到
      let addSaid = false;                 // 明確說過「我要／加」
      let cur = null, pending = null, sep = false, style = null, checkout = false;
      const isItem = (t) => t && (t.type === 'ITEM' || t.type === 'NAME');

      for (let i = 0; i < toks.length; i++) {
        const t = toks[i], n1 = toks[i + 1], n2 = toks[i + 2];
        const n1Type = n1 && n1.type;
        const qtyForCurrent = n1Type === 'QTY' && !isItem(n2);

        if (checkout && t.type !== 'SEP') return unclear('說完「點好了」後又有其他內容');

        switch (t.type) {
          case 'SEP': sep = true; break;
          case 'BA': addSaid = false; break;
          case 'HAO': break;
          case 'DONE': checkout = true; break;

          case 'ADD':
            if (verb !== 'ADD' && verbFresh) return unclear('動作互相矛盾');
            if (['REMOVE', 'DEC', 'SET'].includes(n1Type)) break; // 「我要取消…」
            if (cur && qtyForCurrent) {                           // 「一號餐我要兩份」
              if (cur.action !== 'ADD') return unclear('動作互相矛盾');
              break;
            }
            verb = 'ADD'; verbFresh = false; addSaid = true; cur = null;
            break;

          case 'REMOVE': case 'DEC': case 'SET': {
            const kind = t.type;
            if (verb !== 'ADD' && verbFresh) return unclear('動作互相矛盾');
            const prefix = isItem(n1) || (n1Type === 'QTY' && isItem(n2));
            // 「一號餐 取消 二號餐」分不清要取消哪一個
            if (prefix && cur && !sep && cur.qty === null) return unclear('分不清要更改哪一個餐點');
            if (prefix) {
              if (kind === 'SET') return unclear('不支援把餐點換成另一個，請分兩次說');
              verb = kind; verbFresh = true; cur = null;
              break;
            }
            // 後置：「三號餐取消」「二號餐減少一份」
            if (!cur || cur.action !== 'ADD' || cur.qty !== null || addSaid) return unclear('分不清要更改哪一個餐點');
            if (entries.some((e) => e !== cur && !e.explicit)) return unclear('分不清要更改哪些餐點');
            if (kind !== 'REMOVE' && n1Type !== 'QTY') return unclear('沒有說清楚數量');
            cur.action = kind; cur.explicit = true;
            break;
          }

          case 'ITEM': case 'NAME': {
            const prev = toks[i - 1];
            if (cur && isItem(prev) && prev.type !== t.type) { // 「一號餐雞腿飯」
              if (cur.code !== t.n) return unclear('編號和餐點名稱不一致');
              cur.byName = false;
              break;
            }
            cur = {
              code: t.n, qty: pending, action: verb, explicit: pending !== null || verbFresh,
              byName: t.type === 'NAME', inherited: verb !== 'ADD' && !verbFresh,
              tight: Boolean(prev && prev.type === 'QTY' && prev.suffix),
            };
            if (!style) style = pending !== null ? 'prefix' : 'suffix';
            pending = null; verbFresh = false; sep = false;
            entries.push(cur);
            break;
          }

          case 'QTY':
            if (!(t.n >= 1)) return unclear('數量不正確');
            if (isItem(n1)) {
              const toCurrent = cur && cur.qty === null && !sep && style === 'suffix';
              if (!toCurrent) { pending = t.n; break; }
              t.suffix = true;
            }
            if (!cur || cur.qty !== null) return unclear('數量說了兩次，或沒有對應的餐點');
            cur.qty = t.n; cur.explicit = true;
            break;

          case 'EACH':
            if (n1Type === 'QTY') {
              if (entries.length < 2 || entries.some((e) => e.qty !== null || e.action !== 'ADD')) return unclear('分不清每種餐點的數量');
              if (!(n1.n >= 1) || isItem(n2)) return unclear('分不清每種餐點的數量');
              entries.forEach((e) => { e.qty = n1.n; e.explicit = true; });
              i++;
              break;
            }
            return unclear('請一次說一種餐點的更改');

          case 'BARE': // 「一號餐 2」沒有單位，先確認
            if (!cur || cur.qty !== null || isItem(n1) || !(t.n >= 1)) return unclear('數字不明確');
            cur.qty = t.n; cur.explicit = true;
            confirm.add('數量沒有說單位');
            break;
        }
      }
      if (pending !== null || (verb !== 'ADD' && verbFresh)) return unclear('話沒有說完整');

      const ops = [];
      for (const e of entries) {
        let action = e.action;
        if (action === 'REMOVE' && e.qty !== null) action = 'DEC'; // 「取消一份三號餐」
        if (e.inherited && e.qty !== null) return unclear('分不清是要取消還是要加點');
        if (e.inherited) confirm.add('一次更改多種餐點');
        if (e.tight && e.qty === null) confirm.add('分不清數量屬於前面還是後面的餐點');
        if (e.byName) confirm.add('說的是餐點名稱，不是編號');
        if (e.qty >= LARGE_QTY) confirm.add('數量較多');
        ops.push({ action, code: e.code, qty: action === 'REMOVE' ? null : e.qty === null ? 1 : e.qty });
      }
      if (new Set(ops.map((o) => o.code)).size !== ops.length) {
        if (ops.some((o) => o.action !== 'ADD')) return unclear('同一個餐點有不同的更改');
        confirm.add('同一個餐點說了兩次');
        const merged = new Map();
        ops.forEach((o) => { const m = merged.get(o.code); if (m) m.qty += o.qty; else merged.set(o.code, o); });
        ops.splice(0, ops.length, ...merged.values());
      }
      if (leftover) {
        if (ops.some((o) => o.action !== 'ADD')) return unclear(`聽不懂「${leftover}」`);
        confirm.add(`有聽不懂的字：「${leftover}」`);
      }
      return { ...base, status: confirm.size ? 'confirm' : 'ok', intent: 'edit', ops, checkout, reasons: [...confirm] };
    };
  }

  /*
   * 綜合辨識引擎給的多個候選文字。只會讓結果更保守，不會讓不明確的句子直接執行。
   */
  function createInterpreter(menu, { minConfidence = 0.5 } = {}) {
    const parse = createParser(menu);
    const key = (r) => JSON.stringify([r.intent, r.ops, r.checkout]);
    return function interpret({ transcript, alternatives = [], confidence = null, isFinal = true }) {
      const main = parse(transcript);
      const others = alternatives.filter((a) => a && a !== transcript).map(parse)
        .filter((r) => r.status === 'ok' && r.intent === 'edit');
      if (main.status === 'unclear' || main.status === 'unknown') {
        const keys = new Set(others.map(key));
        if (keys.size === 1) return { ...others[0], status: 'confirm', reasons: ['採用第二順位的辨識結果', ...main.reasons] };
        return main;
      }
      if (main.status !== 'ok' || main.intent !== 'edit') return main;
      const reasons = [];
      if (others.some((r) => key(r) !== key(main))) reasons.push('辨識引擎有兩種可能的結果');
      if (confidence > 0 && confidence < minConfidence) reasons.push('辨識信心偏低'); // 0 代表引擎沒有提供
      if (!isFinal) reasons.push('辨識未完整結束');
      return reasons.length ? { ...main, status: 'confirm', reasons } : main;
    };
  }

  root.VO = root.VO || {};
  root.VO.parser = { createParser, createInterpreter, normalize };
  if (typeof module !== 'undefined') module.exports = root.VO.parser;
})(globalThis);
