/* 餐點資料。改菜單只需要改這個檔案（圖片放在 images/）。 */
(function (root) {
  const MENU = [
    { code: 1, name: '雞腿飯', price: 110, unit: '份', image: 'images/1.svg', aliases: [] },
    { code: 2, name: '排骨飯', price: 100, unit: '份', image: 'images/2.svg', aliases: [] },
    { code: 3, name: '滷肉飯', price: 65, unit: '份', image: 'images/3.svg', aliases: ['魯肉飯'] },
    { code: 4, name: '雞肉飯', price: 75, unit: '份', image: 'images/4.svg', aliases: [] },
    { code: 5, name: '牛肉麵', price: 150, unit: '碗', image: 'images/5.svg', aliases: ['牛肉面'] },
    { code: 6, name: '紅茶', price: 30, unit: '杯', image: 'images/6.svg', aliases: [] },
  ];
  root.VO = root.VO || {};
  root.VO.MENU = MENU;
  if (typeof module !== 'undefined') module.exports = MENU;
})(globalThis);
