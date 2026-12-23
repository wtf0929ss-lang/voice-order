/* 中文數字與阿拉伯數字互轉（0–9999） */
(function (root) {
  const D = { 零: 0, '〇': 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  const C = '零一二三四五六七八九';

  function parse(s) {
    if (/^\d+$/.test(s)) return Number(s);
    if (!/[十百千]/.test(s)) { // 「二三」視為逐位念出的 23
      let out = '';
      for (const c of s) { if (!(c in D)) return NaN; out += D[c]; }
      return out ? Number(out) : NaN;
    }
    let total = 0, digit = null;
    for (const c of s) {
      if (c in D) { if (digit) return NaN; digit = D[c]; continue; }
      const unit = { 十: 10, 百: 100, 千: 1000 }[c];
      if (!unit) return NaN;
      total += (digit === null ? 1 : digit) * unit;
      digit = null;
    }
    return total + (digit || 0);
  }

  function toChinese(n) {
    if (n < 10) return C[n];
    if (n < 20) return '十' + (n % 10 ? C[n % 10] : '');
    let out = '', zero = false;
    for (const [v, u] of [[1000, '千'], [100, '百'], [10, '十'], [1, '']]) {
      const d = Math.floor(n / v) % 10;
      if (d) { if (zero) out += '零'; out += C[d] + u; zero = false; }
      else if (out) zero = true;
    }
    return out;
  }
  /* 數量念法：2 念「兩」 */
  const quantity = (n) => (n === 2 ? '兩' : toChinese(n));

  root.VO = root.VO || {};
  root.VO.zhNumber = { parse, toChinese, quantity };
  if (typeof module !== 'undefined') module.exports = root.VO.zhNumber;
})(globalThis);
