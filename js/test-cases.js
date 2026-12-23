/* 指令解析測試句。node 測試與 test.html 共用。ops 格式：動作+編號x數量 */
(function (root) {
  const CASES = [
    // 需求書列出的指令
    ['一號餐', 'ok', '+1x1'], ['我要二號餐', 'ok', '+2x1'], ['三號餐兩份', 'ok', '+3x2'],
    ['我要兩份四號餐', 'ok', '+4x2'], ['一號餐一份，六號餐兩杯', 'ok', '+1x1 +6x2'],
    ['再加一份二號餐', 'ok', '+2x1'], ['取消三號餐', 'ok', '取消3'], ['二號餐減少一份', 'ok', '-2x1'],
    ['全部取消', 'ok', 'clear'], ['點好了', 'ok', 'checkout'],
    ['我要一號餐兩份。', 'ok', '+1x2'], ['再加一杯六號餐。', 'ok', '+6x1'], ['點好了。', 'ok', 'checkout'],
    // 辨識引擎常見寫法
    ['1號餐', 'ok', '+1x1'], ['3號餐2份', 'ok', '+3x2'], ['1號餐1份6號餐2杯', 'ok', '+1x1 +6x2'],
    ['我要 2 份 4 號餐', 'ok', '+4x2'], ['５號餐２碗', 'ok', '+5x2'], ['一号餐两份', 'ok', '+1x2'],
    ['1號參2分', 'ok', '+1x2'], ['兩份一號餐三杯六號餐', 'ok', '+1x2 +6x3'],
    // 口語變化
    ['呃，那個，我要一號餐，謝謝', 'ok', '+1x1'], ['一號餐跟六號餐', 'ok', '+1x1 +6x1'],
    ['一號餐跟二號餐各兩份', 'ok', '+1x2 +2x2'], ['一號餐我要兩份', 'ok', '+1x2'],
    ['一號餐雞腿飯兩份', 'ok', '+1x2'], ['一號餐，再加兩份二號餐', 'ok', '+1x1 +2x2'],
    ['我不要三號餐', 'ok', '取消3'], ['三號餐不要了', 'ok', '取消3'], ['我要取消三號餐', 'ok', '取消3'],
    ['我要把三號餐取消', 'ok', '取消3'], ['取消一份三號餐', 'ok', '-3x1'], ['一號餐改成三份', 'ok', '=1x3'],
    ['取消一號餐，加一份二號餐', 'ok', '取消1 +2x1'], ['一號餐兩份，點好了', 'ok', '+1x2 checkout'],
    ['一號餐好了', 'ok', '+1x1'], ['全部都不要了', 'ok', 'clear'], ['這樣就好', 'ok', 'checkout'],
    // 要先問過顧客
    ['雞腿飯一份', 'confirm', '+1x1'], ['一號餐十二份', 'confirm', '+1x12'],
    ['三號餐兩份四號餐', 'confirm', '+3x2 +4x1'], ['一號餐一號餐', 'confirm', '+1x2'],
    ['一號餐2', 'confirm', '+1x2'], ['取消一號餐和二號餐', 'confirm', '取消1 取消2'],
    ['一號餐飯多', 'confirm', '+1x1'],
    // 不得執行
    ['八號餐', 'unknown', ''], ['十號餐兩份', 'unknown', ''], ['一號餐一份，九號餐一份', 'unknown', ''],
    ['12號餐', 'unknown', ''], ['我要兩份', 'unclear', ''], ['今天天氣很好', 'unclear', ''],
    ['一號餐還是二號餐', 'unclear', ''], ['不是一號餐是二號餐', 'unclear', ''], ['不要再加一號餐', 'unclear', ''],
    ['一號餐不要辣', 'unclear', ''], ['一號餐換成二號餐', 'unclear', ''], ['一號餐改成二號餐', 'unclear', ''],
    ['一號餐零份', 'unclear', ''], ['一號餐多少錢', 'unclear', ''], ['還沒點好', 'unclear', ''],
    ['不要全部取消', 'unclear', ''], ['一號餐兩份三份', 'unclear', ''], ['一號餐二號餐取消', 'unclear', ''],
    ['取消一號餐，二號餐兩份', 'unclear', ''], ['一號到六號各一份', 'unclear', ''], ['二號餐雞腿飯', 'unclear', ''],
    ['一號餐半份', 'unclear', ''], ['是號餐', 'unclear', ''], ['', 'empty', ''],
  ];
  const SIGN = { ADD: '+', DEC: '-', SET: '=' };
  function describe(r) {
    if (r.intent === 'clear' || r.intent === 'checkout') return r.intent;
    const s = r.ops.map((o) => (o.action === 'REMOVE' ? `取消${o.code}` : `${SIGN[o.action]}${o.code}x${o.qty}`));
    if (r.checkout) s.push('checkout');
    return s.join(' ');
  }
  function run(parse) {
    return CASES.map(([text, status, ops]) => {
      const r = parse(text), got = describe(r);
      return { text, expected: `${status} ${ops}`.trim(), actual: `${r.status} ${got}`.trim(), pass: r.status === status && got === ops };
    });
  }
  root.VO = root.VO || {};
  root.VO.testCases = { CASES, run, describe };
  if (typeof module !== 'undefined') module.exports = root.VO.testCases;
})(globalThis);
