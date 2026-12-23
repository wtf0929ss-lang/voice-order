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
