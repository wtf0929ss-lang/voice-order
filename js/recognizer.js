/*
 * 語音辨識引擎（目前：瀏覽器 Web Speech API）。
 *
 * 要換成本機 Whisper 等引擎時，只要另寫一個提供相同介面的物件：
 *   supported: {ok, reason}
 *   start(handlers)  handlers = { onListening(), onInterim(text), onResult(result), onError(code) }
 *   stop()           結束收音並取得結果
 *   abort()          放棄，不回傳任何結果
 *   result = { transcript, alternatives[], confidence, isFinal, listenMs, latencyMs }
 * 每次 start() 只會呼叫 onResult 或 onError 其中一個，且只有一次；這是避免重複加點的關鍵。
 */
(function (root) {
  const SILENCE_MS = 1500;    // 說完後安靜多久就結束
  const NO_SPEECH_MS = 8000;  // 一直沒說話
  const MAX_MS = 15000;       // 單次收音上限
  const SETTLE_MS = 4000;     // 停止後等待結果的上限

  function createWebSpeechRecognizer({ lang = 'zh-TW' } = {}) {
    const SR = root.SpeechRecognition || root.webkitSpeechRecognition;
    // Android Chrome 的連續模式會重複回傳同一段話，因此只用單句模式
    const android = /Android/i.test(navigator.userAgent);
    let session = null;

    function supported() {
      if (!root.isSecureContext && location.protocol !== 'file:') return { ok: false, reason: 'insecure' };
      return SR ? { ok: true } : { ok: false, reason: 'unsupported' };
    }

    function start(handlers) {
      if (session) session.kill();
      const rec = new SR();
      rec.lang = lang;
      rec.interimResults = true;
      rec.maxAlternatives = 3;
      rec.continuous = !android;

      const t0 = performance.now();
      let done = false, results = [], lastSpeech = null, listening = false, error = null;
      const timers = {};
      const timer = (name, fn, ms) => { clearTimeout(timers[name]); timers[name] = setTimeout(fn, ms); };

      function finish(kind, payload) {
        if (done) return;
        done = true;
        Object.values(timers).forEach(clearTimeout);
        if (session === me) session = null;
        if (kind === 'result') handlers.onResult(payload);
        if (kind === 'error') handlers.onError(payload);
      }
      function settle() {
        const text = results.map((r) => r.text).join('');
        if (error && !text) return finish('error', error);
        if (!text.trim()) return finish('error', 'no-speech');
        const now = performance.now();
        const known = results.map((r) => r.confidence).filter((c) => c > 0);
        finish('result', {
          transcript: text.trim(),
          alternatives: results.length === 1 ? results[0].alternatives : [],
          confidence: known.length ? Math.min(...known) : null,
          isFinal: !error && results.every((r) => r.isFinal),
          listenMs: Math.round(now - t0),
          latencyMs: Math.round(now - (lastSpeech || now)),
        });
      }
      function stop() {
        if (done) return;
        timer('settle', () => { try { rec.abort(); } catch (e) { /* 已結束 */ } settle(); }, SETTLE_MS);
        try { rec.stop(); } catch (e) { settle(); }
      }
      const me = { stop, kill() { finish('none'); try { rec.abort(); } catch (e) { /* 已結束 */ } } };
      session = me;

      const heard = () => {
        listening = true;
        if (!done) handlers.onListening();
      };
      rec.onaudiostart = heard;
      rec.onresult = (e) => {
        if (done) return;
        if (!listening) heard();
        const list = Array.from(e.results).map((r) => ({
          text: r[0].transcript, confidence: r[0].confidence, isFinal: r.isFinal,
          alternatives: Array.from(r).slice(1).map((a) => a.transcript.trim()),
        })).filter((r) => r.text);
        // Android 的每一筆都是累積的整句話，取最後一筆即可
        const next = android ? list.slice(-1) : list;
        const before = results.map((r) => r.text).join('');
        results = next;
        const text = results.map((r) => r.text).join('');
        if (text !== before) lastSpeech = performance.now();
        handlers.onInterim(text);
        clearTimeout(timers.quiet);
        timer('silence', stop, SILENCE_MS);
      };
      rec.onerror = (e) => { error = e.error || 'unknown'; };
      rec.onend = settle;
      timer('quiet', stop, NO_SPEECH_MS);
      timer('max', stop, MAX_MS);
      try { rec.start(); } catch (e) { finish('error', 'start-failed'); }
    }

    return {
      name: 'web-speech',
      supported,
      start,
      stop: () => session && session.stop(),
      abort: () => session && session.kill(),
    };
  }
  root.VO = root.VO || {};
  root.VO.createWebSpeechRecognizer = createWebSpeechRecognizer;
})(globalThis);
