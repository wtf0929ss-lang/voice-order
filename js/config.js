/* 語音互動設定。調整等待時間、詢問方式都在這裡。 */
(function (root) {
  root.VO = root.VO || {};
  root.VO.config = {
    askQuantity: true,      // 沒說數量時主動詢問；false 則直接當作一份
    minConfidence: 0.5,     // 辨識信心低於此值就先確認
    maxFails: 3,            // 連續聽不懂幾次後結束對話，改請顧客用觸控或找店員
    largeQuantity: 10,      // 一次說到這個數量就先確認
    // 說完後安靜多久才算說完（毫秒）
    wait: { answer: 1000, complete: 1300, noQuantity: 1900, partial: 3000 },
    noSpeechMs: 9000,       // 一直沒說話，多久後系統再問一次
    maxListenMs: 30000,     // 單次收音上限
    echoGapMs: 350,         // 播報結束後隔多久才開麥克風
  };
  if (typeof module !== 'undefined') module.exports = root.VO.config;
})(globalThis);
