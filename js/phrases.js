/*
 * 系統會說的每一句話。每一段都對應一個預先產生的音檔（audio/），
 * 改了文字後要重新產生音檔：見 tools/make-audio.py。沒有音檔的句子會改用裝置內建的聲音。
 */
(function (root) {
  const num = (root.VO && root.VO.zhNumber) || require('./zh-number.js');
  const MAX_QTY = 20, MAX_TOTAL_CLIP = 1000;

  const FIXED = {
    greet: '您好，請問要點什麼？',
    ok: '好的。',
    more: '還需要什麼嗎？',
    moreAgain: '還需要別的嗎？不用的話，請說，這樣就好。',
    listening: '請說。',
    hint: '您可以說，雞腿飯一份。',
    sayAgain: '不好意思，我沒聽清楚，請再說一次。',
    useTouch: '也可以直接點圖片。',
    giveUp: '不好意思，請直接點圖片，或請店員幫忙。',
    bye: '好的，需要點餐時，再按一下按鈕。',
    youMean: '您是說，',
    right: '對嗎？',
    which: '請問要哪一種呢？',
    noSuch: '不好意思，沒有這個編號。',
    notSold: '不好意思，我們沒有賣這一樣。',
    notOnMenu: '不好意思，菜單上沒有這一樣，請再說一次。',
    lookMenu: '請看圖片上的餐點。',
    askClear: '餐點要全部取消嗎？',
    cleared: '全部取消了。',
    kept: '好的，沒有更改。',
    undone: '好的，已經拿掉了。',
    restored: '好的，已經改回來了。',
    retry: '不好意思，那請您再說一次。',
    empty: '您還沒有點餐。',
    review: '請看一下餐點和金額。',
    submit: '沒問題的話，請按綠色按鈕送出訂單。',
    done: '點餐完成，謝謝您。',
  };
  const money = (n) => num.toChinese(n).replace(/二(?=[百千])/g, '兩');
  const P = {
    FIXED,
    item: (d, q) => `${d.name}${num.quantity(q)}${d.unit}。`,
    changed: (d, q) => `${d.name}改成${num.quantity(q)}${d.unit}了。`,
    removed: (d) => `${d.name}取消了。`,
    name: (d) => `${d.name}。`,
    askQty: (d) => `${d.name}，請問要幾${d.unit}？`,
    askQtyAgain: (d) => `${d.name}要幾${d.unit}呢？`,
    notAdded: (d) => `${d.name}還沒有加進去。`,
    notInCart: (d) => `您沒有點${d.name}。`,
    tooMany: (d) => `${d.name}最多只能點${num.toChinese(MAX_QTY)}${d.unit}。`,
    onlyHave: (d) => `${d.name}沒有點那麼多。`,
    only: (d) => `我們有${d.name}，要嗎？`,
    total: (n) => `總共${money(n)}元。`,
    /* 需要預先產生音檔的全部句子 */
    all(menu) {
      const out = Object.values(FIXED);
      menu.forEach((d) => {
        for (let q = 1; q <= MAX_QTY; q++) out.push(P.item(d, q), P.changed(d, q));
        out.push(P.removed(d), P.name(d), P.askQty(d), P.askQtyAgain(d), P.notAdded(d), P.notInCart(d), P.tooMany(d), P.onlyHave(d), P.only(d));
      });
      for (let n = 30; n <= MAX_TOTAL_CLIP; n += 5) out.push(P.total(n));
      return [...new Set(out)];
    },
  };
  root.VO = root.VO || {};
  root.VO.phrases = P;
  if (typeof module !== 'undefined') module.exports = P;
})(globalThis);
