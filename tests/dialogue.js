/* 對話流程測試。執行：node tests/dialogue.js
 * 每段：[顧客說, 系統回應的狀態, 購物車]。(沈默) 代表沒說話 */
const MENU = require('../js/menu.js');
const { createCart } = require('../js/cart.js');
const { createDialogue } = require('../js/dialogue.js');
const S = '(沈默)';
const T = {
  '完整對話': [['雞腿飯', 'qty', ''], ['兩份', 'more', '1x2'], ['再來一杯紅茶', 'more', '1x2 6x1'], ['這樣就好了', 'review', '1x2 6x1']],
  '說編號也會問數量': [['一號餐', 'qty', ''], ['兩', 'more', '1x2'], ['不用了', 'review', '1x2']],
  '一次說完': [['我要一號餐兩份', 'more', '1x2'], ['沒有了，謝謝', 'review', '1x2']],
  '回答數量的各種說法': [['雞腿飯', 'qty', ''], ['要兩份就好', 'more', '1x2'], ['排骨飯', 'qty', '1x2'], ['一個', 'more', '1x2 2x1'], ['紅茶', 'qty', '1x2 2x1'], ['3杯', 'more', '1x2 2x1 6x3']],
  '回答數量又加點': [['雞腿飯', 'qty', ''], ['兩份，再一杯紅茶', 'more', '1x2 6x1']],
  '回答數量又加點（沒有標點）': [['雞腿飯', 'qty', ''], ['兩份紅茶一杯', 'more', '1x2 6x1']],
  '問數量時改說別的': [['雞腿飯', 'qty', ''], ['排骨飯一份', 'more', '2x1']],
  '問數量時反悔': [['雞腿飯', 'qty', ''], ['不要了', 'more', ''], ['不是', 'more', '']],
  '不對只復原剛剛那一步': [['紅茶一杯', 'more', '6x1'], ['雞腿飯', 'qty', '6x1'], ['不要', 'more', '6x1'], ['不對', 'more', '6x1']],
  '問數量時更正': [['雞腿飯', 'qty', ''], ['不是，我要雞肉飯兩碗', 'more', '4x2']],
  '問數量時重複餐點': [['雞腿飯', 'qty', ''], ['雞腿飯', 'qty', ''], ['雞腿飯一份', 'more', '1x1']],
  '數量聽不清楚': [['雞腿飯', 'qty', ''], ['今天很熱', 'qty', ''], ['一份', 'more', '1x1']],
  '數量有兩種可能': [['雞腿飯', 'qty', ''], [{ transcript: '四份', alternatives: ['十份'] }, 'confirm', ''], ['對', 'more', '1x4']],
  '數量過大': [['雞腿飯', 'qty', ''], ['二十份', 'confirm', ''], ['不對', 'open', '']],
  '簡稱': [['雞腿', 'qty', ''], ['一份', 'more', '1x1']],
  '同音字先確認': [['雞退飯一份', 'confirm', ''], ['對', 'more', '1x1']],
  '確認時更正': [['爐肉範一份', 'confirm', ''], ['不是，雞肉飯一份', 'more', '4x1']],
  '太籠統': [['我要兩碗肉飯', 'which', ''], ['滷肉飯', 'more', '3x2']],
  '只說數量': [['我要兩份', 'which', ''], ['排骨飯', 'more', '2x2']],
  '籠統再籠統': [['我要飯', 'which', ''], ['雞肉飯', 'qty', ''], ['一碗', 'more', '4x1']],
  '十號問是不是四號': [['十號餐', 'confirm', ''], ['對', 'qty', ''], ['一份', 'more', '4x1']],
  '是四號餐被寫成十四號餐': [['十四號餐兩份', 'confirm', ''], ['對', 'more', '4x2']],
  '不存在的編號': [['八號餐', 'open', ''], ['九號餐', 'open', ''], ['八號餐', 'end', '']],
  '剛加錯，說不對': [['雞腿飯一份', 'more', '1x1'], ['紅茶一杯', 'more', '1x1 6x1'], ['不對', 'open', '1x1'], ['排骨飯一份', 'more', '1x1 2x1']],
  '改剛才的數量': [['雞腿飯一份', 'more', '1x1'], ['改成兩份', 'more', '1x2'], ['少一份', 'more', '1x1']],
  '再一份': [['雞腿飯一份', 'more', '1x1'], ['再一份', 'confirm', '1x1'], ['對', 'more', '1x2']],
  '還要': [['雞腿飯一份', 'more', '1x1'], ['還要', 'open', '1x1'], ['紅茶兩杯', 'more', '1x1 6x2']],
  '全部取消': [['雞腿飯一份', 'more', '1x1'], ['全部取消', 'clear', '1x1'], ['不要', 'more', '1x1'], ['全部取消', 'clear', '1x1'], ['對', 'more', '']],
  '取消單項': [['雞腿飯一份跟紅茶一杯', 'more', '1x1 6x1'], ['紅茶不要了', 'more', '1x1'], ['取消滷肉飯', 'more', '1x1']],
  '多樣沒說數量': [['雞腿飯跟紅茶', 'confirm', ''], ['對', 'more', '1x1 6x1']],
  '點完直接結帳': [['雞腿飯，這樣就好', 'qty', ''], ['一份', 'review', '1x1']],
  '沒點就結帳': [['點好了', 'more', '']],
  '沒回應': [[S, 'open', ''], [S, 'end', '']],
  '問數量後沒回應，不可加入': [['雞腿飯', 'qty', ''], [S, 'qty', ''], [S, 'end', '']],
  '連續聽不懂就停止': [['今天很熱', 'open', ''], ['你吃飽沒', 'open', ''], ['走吧', 'end', '']],
  '旁人聊天不會加點': [['雞腿飯一份', 'more', '1x1'], ['你昨天去哪裡', 'more', '1x1'], ['雞腿飯還是排骨飯好吃', 'more', '1x1'], ['一份', 'which', '1x1']],
  '信心低先確認': [[{ transcript: '雞腿飯一份', confidence: 0.3 }, 'confirm', '']],
  '超過上限': [['紅茶二十杯', 'confirm', ''], ['對', 'more', '6x20'], ['紅茶一杯', 'more', '6x20']],
};
let bad = 0, n = 0;
for (const [name, steps] of Object.entries(T)) {
  const cart = createCart(MENU), d = createDialogue({ menu: MENU, cart });
  d.start();
  for (const [said, state, items] of steps) {
    const t = said === S ? d.silence() : d.hear(typeof said === 'string' ? { transcript: said } : said);
    const got = t.review ? 'review' : t.end ? 'end' : d.context();
    const have = cart.lines().map((l) => `${l.code}x${l.qty}`).join(' ');
    n++;
    if (got !== state || have !== items) { bad++; console.log(`✗ ${name}：「${said.transcript || said}」預期 ${state} [${items}]，實際 ${got} [${have}]　${t.show}`); break; }
  }
}
console.log(`對話流程：${Object.keys(T).length} 段對話、${n} 回合，失敗 ${bad}`);
process.exit(bad ? 1 : 0);
