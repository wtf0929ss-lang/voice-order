/* 執行：node tests/run.js */
const assert = require('assert');
const MENU = require('../js/menu.js');
const num = require('../js/zh-number.js');
const { createParser, createInterpreter } = require('../js/parser.js');
const { createCart } = require('../js/cart.js');
const cases = require('../js/test-cases.js');

const res = cases.run(createParser(MENU));
const bad = res.filter((r) => !r.pass);
bad.forEach((r) => console.log(`✗「${r.text}」 預期 ${r.expected}，實際 ${r.actual}`));
console.log(`指令解析：${res.length - bad.length}/${res.length} 通過`);

for (let i = 1; i < 10000; i++) assert.strictEqual(num.parse(num.toChinese(i)), i);
assert.strictEqual(num.toChinese(250), '二百五十');
assert.strictEqual(num.toChinese(105), '一百零五');

const it = createInterpreter(MENU);
assert.strictEqual(it({ transcript: '四號餐', confidence: 0.9 }).status, 'ok');
assert.strictEqual(it({ transcript: '四號餐', confidence: 0.3 }).status, 'confirm');
assert.strictEqual(it({ transcript: '四號餐', confidence: 0 }).status, 'ok');
assert.strictEqual(it({ transcript: '四號餐', isFinal: false }).status, 'confirm');
assert.strictEqual(it({ transcript: '一號餐', alternatives: ['二號餐'] }).status, 'confirm');
assert.strictEqual(it({ transcript: '十號餐', alternatives: ['四號餐'] }).status, 'confirm');
assert.strictEqual(it({ transcript: '十號餐', alternatives: ['四號餐', '一號餐'] }).status, 'unknown');

assert.strictEqual(it({ transcript: '四份雞腿飯', alternatives: ['十份雞腿飯'] }).status, 'confirm');
// 菜單外餐點：不因其他候選而改成菜單上的餐點；反過來有疑慮時要先確認
assert.strictEqual(it({ transcript: '奶茶一杯', alternatives: ['紅茶一杯'] }).status, 'unlisted');
assert.strictEqual(it({ transcript: '紅茶一杯', alternatives: ['奶茶一杯'] }).status, 'confirm');
assert.strictEqual(it({ transcript: '雞堆飯一份', alternatives: ['雞腿飯一份'] }).status, 'confirm');
assert.strictEqual(it({ transcript: '雞堆飯一份' }).status, 'unlisted');
// 清單上的每一項都不得變成可執行或待確認的動作
const p0 = createParser(MENU);
MENU.unlisted.forEach((n) => ['', '我要', '一份', '兩杯'].forEach((q) => { const r = p0(n + q); assert(r.status === 'unlisted' && !r.ops.length, `${n + q} → ${r.status}`); }));
// 菜單新增同名餐點後，以菜單為準
const M2 = [...MENU, { code: 7, name: '奶茶', price: 40, unit: '杯' }]; M2.groups = MENU.groups; M2.unlisted = MENU.unlisted;
assert.strictEqual(createParser(M2)('奶茶一杯').ops[0].code, 7);

const c = createCart(MENU);
c.apply([{ action: 'ADD', code: 1, qty: 2 }, { action: 'ADD', code: 6, qty: 1 }]);
assert.strictEqual(c.total(), 250);
assert.strictEqual(c.apply([{ action: 'ADD', code: 2, qty: 1 }, { action: 'REMOVE', code: 3 }]).error, 'not_in_cart');
assert.strictEqual(c.total(), 250, '失敗時整批不生效');
assert.strictEqual(c.apply([{ action: 'DEC', code: 1, qty: 3 }]).error, 'too_few');
assert.strictEqual(c.apply([{ action: 'ADD', code: 1, qty: 19 }]).error, 'too_many');
c.clear(); assert.strictEqual(c.total(), 0); c.undo(); assert.strictEqual(c.total(), 250);
console.log('數字、候選結果、購物車：通過');
process.exit(bad.length ? 1 : 0);
