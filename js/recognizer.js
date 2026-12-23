/*
 * 語音辨識引擎（目前：瀏覽器 Web Speech API）。
 *
 * 要換成本機 Whisper 等引擎時，只要另寫一個提供相同介面的物件：
 *   supported() → {ok, reason}
 *   start(handlers, {waitMs(text), noSpeechMs, maxMs})
 *       handlers = { onListening(), onInterim(text), onResult(result), onError(code) }
 *   stop()    結束收音並取得結果
 *   abort()   放棄，不回傳任何結果
 *   result = { transcript, alternatives[], confidence, isFinal, listenMs, latencyMs, firstMs, restarts }
 * 每次 start() 只會呼叫 onResult 或 onError 其中一個，且只有一次；這是避免重複加點的關鍵。
 *
 * 瀏覽器沒有提供「安靜多久才算說完」的設定：
 *   電腦與 iOS  用連續模式，由這裡的計時器決定何時結束。
 *   Android     引擎自己決定，無法延長。話還沒說完就被切斷時，這裡會立刻重新收音並把前後接起來。
 */
(function (root) {
  const SETTLE_MS = 3000; // 停止後等待結果的上限

  function createWebSpeechRecognizer({ lang = 'zh-TW' } = {}) {
    const SR = root.SpeechRecognition || root.webkitSpeechRecognition;
    const android = /Android/i.test(navigator.userAgent);
    let session = null;

    function supported() {
      if (!root.isSecureContext && location.protocol !== 'file:') return { ok: false, reason: 'insecure' };
      return SR ? { ok: true } : { ok: false, reason: 'unsupported' };
    }

    function start(handlers, { waitMs = () => 1500, noSpeechMs = 8000, maxMs = 20000 } = {}) {
      if (session) session.kill();
      const t0 = performance.now();
      let rec = null, done = false, stopping = false, listening = false, restarts = 0;
      let parts = [];    // 之前幾段（被引擎提早結束的）
      let results = [];  // 目前這一段
      let lastSpeech = null, firstMs = null, error = null, engineAt = 0;
      const timers = {};
      const timer = (name, fn, ms) => { clearTimeout(timers[name]); timers[name] = setTimeout(fn, ms); };
      const segText = () => results.map((r) => r.text).join('').trim();
      function fullText() {
        const now = segText(), prev = parts.map((p) => p.text).join('');
        // 重新收音後引擎又回傳同一段話，不重複計算
        if (!now || prev.endsWith(now)) return prev;
        return now.startsWith(prev) ? now : prev + now;
      }

      function finish(kind, payload) {
        if (done) return;
        done = true;
        Object.values(timers).forEach(clearTimeout);
        if (session === me) session = null;
        if (kind === 'result') handlers.onResult(payload);
        if (kind === 'error') handlers.onError(payload);
      }
      function settle() {
        if (done) return;
        const text = fullText();
        if (!text) return finish('error', error && error !== 'aborted' ? error : 'no-speech');
        const segs = [...parts, ...results], now = performance.now();
        const known = segs.map((r) => r.confidence).filter((c) => c > 0);
        finish('result', {
          transcript: text,
          alternatives: segs.length === 1 ? segs[0].alternatives : [],
          confidence: known.length ? Math.min(...known) : null,
          isFinal: segs.every((r) => r.isFinal),
          listenMs: Math.round(now - t0), latencyMs: Math.round(now - lastSpeech), firstMs, restarts,
        });
      }
      function stop() {
        if (done || stopping) return;
        stopping = true;
        timer('settle', () => { try { rec.abort(); } catch (e) { /* 已結束 */ } settle(); }, SETTLE_MS);
        try { rec.stop(); } catch (e) { settle(); }
      }
      const me = { stop, kill() { finish('none'); try { rec.abort(); } catch (e) { /* 已結束 */ } } };
      session = me;

      function ended() {
        if (done) return;
        const harmless = !error || error === 'no-speech' || error === 'aborted';
        const text = fullText(), quietFor = lastSpeech ? performance.now() - lastSpeech : 0;
        const left = text ? waitMs(text) - quietFor : noSpeechMs - (performance.now() - t0);
        const quick = performance.now() - engineAt < 250; // 一開就結束，多半是裝置不允許，不要一直重試
        const unfinished = text ? waitMs(text) > 2500 : true;
        if (stopping || !harmless || error === 'aborted' || quick || restarts >= 6 || !unfinished || left < 300) return settle();
        // 引擎提早結束，但話可能還沒說完：接著聽
        const t = fullText();
        if (t) parts = [{ text: t, confidence: Math.min(...[...parts, ...results].map((r) => r.confidence || 1)), isFinal: [...parts, ...results].every((r) => r.isFinal), alternatives: [] }];
        results = []; error = null; restarts++;
        launch();
        if (t) timer('silence', stop, Math.max(left, 2500));
      }

      function launch() {
        const mine = rec = new SR();
        rec.lang = lang; rec.interimResults = true; rec.maxAlternatives = 5; rec.continuous = !android;
        engineAt = performance.now();
        const heard = () => { if (!done && !listening) { listening = true; handlers.onListening(); } };
        rec.onaudiostart = heard;
        rec.onresult = (e) => {
          if (done || mine !== rec) return;
          heard();
          const list = Array.from(e.results).map((r) => ({
            text: r[0].transcript, confidence: r[0].confidence, isFinal: r.isFinal,
            alternatives: Array.from(r).slice(1).map((a) => a.transcript.trim()),
          })).filter((r) => r.text);
          const before = segText();
          results = android ? list.slice(-1) : list; // Android 每一筆都是累積的整句話
          const text = fullText();
          if (!text) return;
          if (segText() !== before) {
            lastSpeech = performance.now();
            if (firstMs === null) firstMs = Math.round(lastSpeech - t0);
          }
          handlers.onInterim(text);
          clearTimeout(timers.quiet);
          if (!stopping) timer('silence', stop, Math.max(200, waitMs(text) - (performance.now() - lastSpeech)));
        };
        rec.onerror = (e) => { if (mine === rec) error = e.error || 'unknown'; };
        rec.onend = () => { if (mine === rec) ended(); };
        try { rec.start(); } catch (e) { finish('error', 'start-failed'); }
      }
      timer('quiet', stop, noSpeechMs);
      timer('max', stop, maxMs);
      launch();
    }

    return {
      name: 'web-speech', supported, start,
      stop: () => session && session.stop(),
      abort: () => session && session.kill(),
    };
  }
  root.VO = root.VO || {};
  root.VO.createWebSpeechRecognizer = createWebSpeechRecognizer;
})(globalThis);
