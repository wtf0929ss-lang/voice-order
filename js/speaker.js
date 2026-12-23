/*
 * 語音播報。兩種來源：
 *   recorded  預先產生的自然語音檔（audio/），免費、離線可用、每台裝置聲音都一樣
 *   device    裝置或瀏覽器內建的聲音（SpeechSynthesis），台灣口音，但品質依裝置而定
 * auto：裝置有品質好的台灣聲音就用裝置的，否則用音檔。可在 test.html 試聽與切換。
 *
 * speak(segments) 回傳 Promise，播完或被中斷時完成：true 表示完整播完。
 */
(function (root) {
  const KEY = 'voice-order-voice-v1';
  const GAP = 130; // 句與句之間的停頓

  /* 分數越高越自然。Edge 的 Natural 最好；Windows 內建的 Hanhan 等舊聲音最機械 */
  function score(v) {
    const n = v.name;
    if (/natural/i.test(n)) return 5;
    if (/premium|enhanced|優質|增強/i.test(n)) return 4;
    if (/google/i.test(n)) return 3;
    if (/hanhan|yating|zhiwei|espeak/i.test(n)) return 0;
    if (/mei-?jia|美佳/i.test(n)) return 2;
    return /android/i.test(navigator.userAgent) ? 3 : 1;
  }

  function createSpeaker({ lang = 'zh-TW', rate = 0.95 } = {}) {
    const synth = root.speechSynthesis, clips = root.VO.audioManifest || {};
    const audio = new Audio(); audio.preload = 'auto';
    let enabled = true, unlocked = false, token = 0, cancel = null, current = null;
    let mode = 'auto';
    try { mode = localStorage.getItem(KEY) || 'auto'; } catch (e) { /* 使用預設 */ }
    if (synth) synth.getVoices();

    const bestVoice = () => (synth ? synth.getVoices() : [])
      .filter((v) => /^(zh|cmn)[-_]?(TW|Hant)/i.test(v.lang)).sort((a, b) => score(b) - score(a))[0] || null;
    function source() {
      if (mode === 'recorded') return 'recorded';
      const v = bestVoice();
      if (mode === 'device') return 'device';
      return v && score(v) >= 2 ? 'device' : 'recorded';
    }

    /* 播一段；done(ok) 只會呼叫一次 */
    function playClip(file, done) {
      let over = false;
      const end = (ok) => { if (over) return; over = true; clearTimeout(guard); audio.onended = audio.onerror = null; done(ok); };
      const guard = setTimeout(() => end(true), 9000);
      cancel = () => { end(null); audio.pause(); };
      audio.onended = () => end(true); audio.onerror = () => end(false);
      audio.src = file;
      const p = audio.play();
      if (p) p.catch(() => end(false));
    }
    function playDevice(text, done) {
      if (!synth) return done(false);
      let over = false;
      const u = current = new SpeechSynthesisUtterance(text); // 保留參照，避免播到一半被瀏覽器回收
      const end = (ok) => { if (over) return; over = true; clearTimeout(guard); done(ok); };
      const guard = setTimeout(() => end(true), 2500 + text.length * 380); // 有些瀏覽器不會回報播完
      cancel = () => { end(null); synth.cancel(); };
      u.lang = lang; u.rate = rate;
      const v = bestVoice(); if (v) u.voice = v;
      u.onend = () => end(true); u.onerror = () => end(false);
      synth.speak(u);
    }

    return {
      supported: true, KEY,
      setEnabled(v) { enabled = v; if (!v) this.stop(); },
      isEnabled: () => enabled,
      getMode: () => mode,
      setMode(m) { mode = m; try { localStorage.setItem(KEY, m); } catch (e) { /* 只在這次有效 */ } },
      describe() { const v = bestVoice(); return { source: source(), voice: v ? v.name : null, score: v ? score(v) : null }; },
      /* 手機需要在使用者點擊時先播過一次，之後才能自動播報 */
      unlock() {
        if (unlocked) return;
        unlocked = true;
        audio.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
        const p = audio.play(); if (p) p.catch(() => {});
        if (synth) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); }
      },
      stop() { token++; const c = cancel; cancel = null; if (c) c(); current = null; },
      speak(segments) {
        this.stop();
        const list = (Array.isArray(segments) ? segments : [segments]).filter(Boolean);
        if (!enabled || !list.length) return Promise.resolve(true);
        const me = token;
        // 整句都有音檔才用音檔，避免一句話裡混兩種聲音
        let useClips = source() === 'recorded' && list.every((t) => clips[t]);
        return new Promise((resolve) => {
          let i = 0;
          const next = () => {
            if (token !== me) return resolve(false);
            if (i >= list.length) { cancel = null; return resolve(true); }
            const text = list[i];
            const after = (ok) => {
              if (ok === null || token !== me) return resolve(false);
              if (!ok && useClips) { useClips = false; return next(); } // 音檔播不出來，改用裝置聲音
              i++; setTimeout(next, i < list.length ? GAP : 0);
            };
            if (useClips) playClip(`audio/${clips[text]}`, after); else playDevice(text, after);
          };
          next();
        });
      },
    };
  }
  root.VO = root.VO || {};
  root.VO.createSpeaker = createSpeaker;
})(globalThis);
