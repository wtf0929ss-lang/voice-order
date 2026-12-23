/*
 * 餐點資料（圖片放在 images/）。改餐點名稱或單位後，要重新產生語音檔。
 *   aliases  等同正式名稱，可直接加入
 *   near     簡稱或相近說法，會先跟顧客確認
 *   sounds   每個字的同音字，辨識引擎寫錯字時用；命中後也會先確認
 */
(function (root) {
  const MENU = [
    { code: 1, name: '雞腿飯', price: 110, unit: '份', image: 'images/1.svg', aliases: ['雞腿便當'], near: ['雞腿'], sounds: '雞機基激積擊,腿退推,飯範販犯番' },
    { code: 2, name: '排骨飯', price: 100, unit: '份', image: 'images/2.svg', aliases: ['排骨便當'], near: ['排骨'], sounds: '排牌派,骨古股鼓谷,飯範販犯番' },
    { code: 3, name: '滷肉飯', price: 65, unit: '份', image: 'images/3.svg', aliases: ['魯肉飯', '滷肉便當'], near: ['滷肉', '魯肉'], sounds: '滷魯爐路綠鹵露,肉弱漏,飯範販犯番' },
    { code: 4, name: '雞肉飯', price: 75, unit: '份', image: 'images/4.svg', aliases: ['雞肉便當'], near: ['雞肉'], sounds: '雞機基激積擊,肉弱漏,飯範販犯番' },
    { code: 5, name: '牛肉麵', price: 150, unit: '碗', image: 'images/5.svg', aliases: [], near: ['牛肉', '麵'], sounds: '牛流劉留,肉弱漏,麵免' },
    { code: 6, name: '紅茶', price: 30, unit: '杯', image: 'images/6.svg', aliases: [], near: ['茶', '飲料'], sounds: '紅洪宏虹鴻,茶查察叉差' },
  ];
  /* 說了這些詞但不知道是哪一種時，要問顧客 */
  const GROUPS = { 肉飯: [3, 4], 雞飯: [1, 4], 便當: [1, 2, 3, 4], 飯: [1, 2, 3, 4] };
  MENU.groups = GROUPS;
  root.VO = root.VO || {};
  root.VO.MENU = MENU;
  if (typeof module !== 'undefined') module.exports = MENU;
})(globalThis);
