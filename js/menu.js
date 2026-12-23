/*
 * 餐點資料（圖片放在 images/）。改餐點名稱或單位後，要重新產生語音檔。
 *   aliases  同一道菜的不同寫法（魯肉飯＝滷肉飯），可直接加入
 *   near     簡稱（雞腿、雞腿便當），會先跟顧客確認。不要放「其實是別道菜」的名稱
 *   sounds   每個字的同音字，辨識引擎寫錯字時用；命中後也會先確認
 */
(function (root) {
  const MENU = [
    { code: 1, name: '雞腿飯', price: 110, unit: '份', image: 'images/1.svg', aliases: [], near: ['雞腿', '雞腿便當'], sounds: '雞機基激積擊,腿退推,飯範販犯番' },
    { code: 2, name: '排骨飯', price: 100, unit: '份', image: 'images/2.svg', aliases: [], near: ['排骨', '排骨便當'], sounds: '排牌派,骨古股鼓谷,飯範販犯番' },
    { code: 3, name: '滷肉飯', price: 65, unit: '份', image: 'images/3.svg', aliases: ['魯肉飯'], near: ['滷肉', '魯肉', '滷肉便當'], sounds: '滷魯爐路綠鹵露,肉弱漏,飯範販犯番' },
    { code: 4, name: '雞肉飯', price: 75, unit: '份', image: 'images/4.svg', aliases: [], near: ['雞肉', '雞肉便當'], sounds: '雞機基激積擊,肉弱漏,飯範販犯番' },
    { code: 5, name: '牛肉麵', price: 150, unit: '碗', image: 'images/5.svg', aliases: [], near: ['牛肉'], sounds: '牛流劉留,肉弱漏,麵免' },
    { code: 6, name: '紅茶', price: 30, unit: '杯', image: 'images/6.svg', aliases: [], near: [], sounds: '紅洪宏虹鴻,茶查察叉差' },
  ];
  /* 說了這些詞但不知道是哪一種時，要問顧客 */
  const GROUPS = { 肉飯: [3, 4], 雞飯: [1, 4], 便當: [1, 2, 3, 4], 飯: [1, 2, 3, 4], 麵: [5], 茶: [6], 飲料: [6] };
  MENU.groups = GROUPS;
  /*
   * 常見但菜單上沒有的餐點：聽到時直接告知沒有賣，不推測成其他餐點。
   * 沒列在這裡的（例如「某某飯」）也不會被當成菜單上的餐點，只是會請顧客再說一次。
   * 日後菜單新增其中一項時不必刪除，菜單名稱優先。
   */
  MENU.unlisted = ('奶茶 珍珠奶茶 珍奶 綠茶 青茶 烏龍茶 麥茶 冬瓜茶 花茶 奶綠 鮮奶茶 紅茶拿鐵 紅茶牛奶 鮮奶紅茶 檸檬紅茶 蜂蜜紅茶 咖啡 拿鐵 可樂 汽水 雪碧 果汁 柳橙汁 豆漿 米漿 牛奶 啤酒 多多 '
    + '控肉飯 焢肉飯 爌肉飯 火雞肉飯 雞排飯 豬排飯 魚排飯 牛肉飯 豬肉飯 豬腳飯 鴨肉飯 鵝肉飯 燒肉飯 叉燒飯 炒飯 蛋炒飯 燴飯 咖哩飯 白飯 飯糰 雞腿排飯 控肉便當 雞排便當 魚排便當 素食便當 '
    + '排骨麵 雞腿麵 雞肉麵 陽春麵 乾麵 湯麵 炒麵 涼麵 麻醬麵 炸醬麵 擔仔麵 牛肉湯麵 餛飩麵 羊肉麵 豬腳麵 泡麵 烏龍麵 義大利麵 牛肉麵線 麵線 米粉 粄條 冬粉 '
    + '水餃 鍋貼 餛飩 湯 牛肉湯 排骨湯 貢丸湯 蛋花湯 味噌湯 粥 滷蛋 荷包蛋 茶葉蛋 燙青菜 青菜 小菜 豆干 海帶 臭豆腐 雞排 雞塊 薯條 漢堡 三明治 吐司 蛋餅 火鍋 排骨酥').split(' ');
  root.VO = root.VO || {};
  root.VO.MENU = MENU;
  if (typeof module !== 'undefined') module.exports = MENU;
})(globalThis);
