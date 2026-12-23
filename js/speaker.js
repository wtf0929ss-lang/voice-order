/* 語音播報（SpeechSynthesis API）。介面：speak(text)、stop()、unlock()、setEnabled(bool) */
(function (root) {
  function createSpeaker({ lang = 'zh-TW', rate = 0.9 } = {}) {
    const synth = root.speechSynthesis;
    let enabled = true, unlocked = false, current = null; // 保留 current 以免播到一半被瀏覽器回收
    const pickVoice = () => {
      const zh = synth.getVoices().filter((v) => /^(zh|cmn)[-_](TW|Hant)/i.test(v.lang));
      return zh.find((v) => v.localService) || zh[0] || null;
    };
    if (synth) synth.getVoices(); // 提早載入聲音清單
    return {
      supported: Boolean(synth),
      setEnabled(v) { enabled = v; if (!v) this.stop(); },
      /* iOS 需要在使用者點擊時先播過一次，之後才能自動播報 */
      unlock() {
        if (!synth || unlocked) return;
        unlocked = true;
        const u = new SpeechSynthesisUtterance(' ');
        u.volume = 0; synth.speak(u);
      },
      isSpeaking: () => Boolean(synth && (synth.speaking || synth.pending)),
      stop() { if (synth) synth.cancel(); current = null; },
      speak(text) {
        if (!synth || !enabled) return;
        synth.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = lang; u.rate = rate;
        const v = pickVoice(); if (v) u.voice = v;
        u.onend = u.onerror = () => { if (current === u) current = null; };
        current = u;
        synth.speak(u);
      },
    };
  }
  root.VO = root.VO || {};
  root.VO.createSpeaker = createSpeaker;
})(globalThis);
