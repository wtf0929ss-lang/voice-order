/* 購物車：只管資料與規則，不碰畫面。整批動作全部成功才生效。 */
(function (root) {
  const MAX_QTY = 20;
  function createCart(menu) {
    const byCode = new Map(menu.map((m) => [m.code, m]));
    let items = new Map(); // code -> qty
    let history = null;    // 上一步，供「復原」使用
    const listeners = [];
    const changed = () => listeners.forEach((f) => f());

    /* ops: [{action:'ADD'|'DEC'|'SET'|'REMOVE', code, qty}] → {ok} 或 {ok:false, error, code} */
    function apply(ops) {
      const next = new Map(items);
      for (const { action, code, qty } of ops) {
        if (!byCode.has(code)) return { ok: false, error: 'unknown', code };
        const have = next.get(code) || 0;
        if (action !== 'ADD' && !have) return { ok: false, error: 'not_in_cart', code };
        if (action === 'DEC' && qty > have) return { ok: false, error: 'too_few', code, have };
        const n = action === 'ADD' ? have + qty : action === 'DEC' ? have - qty : action === 'SET' ? qty : 0;
        if (n > MAX_QTY) return { ok: false, error: 'too_many', code, max: MAX_QTY };
        if (n > 0) next.set(code, n); else next.delete(code);
      }
      history = items; items = next; changed();
      return { ok: true };
    }
    return {
      apply,
      clear() { history = items; items = new Map(); changed(); },
      reset() { history = null; items = new Map(); changed(); },
      canUndo: () => history !== null,
      undo() { if (!history) return false; items = history; history = null; changed(); return true; },
      qty: (code) => items.get(code) || 0,
      lines: () => [...items].map(([code, qty]) => ({ ...byCode.get(code), qty, subtotal: qty * byCode.get(code).price })),
      count: () => [...items.values()].reduce((a, b) => a + b, 0),
      total: () => [...items].reduce((s, [c, q]) => s + q * byCode.get(c).price, 0),
      onChange: (f) => listeners.push(f),
    };
  }
  root.VO = root.VO || {};
  root.VO.createCart = createCart;
  if (typeof module !== 'undefined') module.exports = { createCart, MAX_QTY };
})(globalThis);
