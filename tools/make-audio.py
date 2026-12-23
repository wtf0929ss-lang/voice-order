"""
預先產生語音檔（免費、離線）。改了 js/phrases.js 或 js/menu.js 的名稱後要重跑。

  pip install sherpa-onnx numpy opencc-python-reimplemented pypinyin      另需 ffmpeg 與 node
  下載並解壓縮（https://github.com/k2-fsa/sherpa-onnx/releases）：
    tts-models/kokoro-multi-lang-v1_1.tar.bz2                    語音合成，Apache 2.0
    asr-models/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17.tar.bz2   只用來檢查念得對不對
  python tools/make-audio.py <合成模型資料夾> <辨識模型資料夾> [--voice 57] [--all] [--samples]

只補做缺少的句子；換聲音時加 --all 全部重做。

每一句產生後都會再辨識一次；聽起來不對的會換語速重做，仍不對的列在最後供人工試聽。
"""
import argparse, hashlib, json, re, subprocess, sys
from multiprocessing import Pool
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SAMPLES = {57: '沉穩女聲', 50: '一般女聲', 32: '活潑女聲', 46: '低沉女聲'}
SAMPLE_TEXT = '好的，雞腿飯兩份。還需要什麼嗎？'
G = {}


def init(tts_dir, asr_dir):
    import sherpa_onnx as so
    from opencc import OpenCC
    d, a = tts_dir, asr_dir
    G['tts'] = so.OfflineTts(so.OfflineTtsConfig(model=so.OfflineTtsModelConfig(
        kokoro=so.OfflineTtsKokoroModelConfig(model=f'{d}/model.onnx', voices=f'{d}/voices.bin', tokens=f'{d}/tokens.txt',
            data_dir=f'{d}/espeak-ng-data', dict_dir=f'{d}/dict', lexicon=f'{d}/lexicon-us-en.txt,{d}/lexicon-zh.txt'), num_threads=1)))
    G['asr'] = so.OfflineRecognizer.from_sense_voice(model=f'{a}/model.int8.onnx', tokens=f'{a}/tokens.txt', language='zh', num_threads=1)
    G['cc'] = OpenCC('t2s')


def plain(s):
    s = re.sub(r'[^\u4e00-\u9fff]', '', G['cc'].convert(s))
    from pypinyin import lazy_pinyin
    return lazy_pinyin(s)  # 比讀音，不比字，同音字不算錯


def trim(w, sr):
    loud = np.where(np.abs(w) > 0.012)[0]
    if len(loud):
        w = w[max(0, loud[0] - int(.03 * sr)):loud[-1] + int(.09 * sr)]
    w = w.copy()
    n = int(.02 * sr)
    w[:n] *= np.linspace(0, 1, n)
    w[-n:] *= np.linspace(1, 0, n)
    voiced = w[np.abs(w) > .03]
    gain = .13 / (np.sqrt((voiced ** 2).mean()) + 1e-6) if len(voiced) else 1
    return np.clip(w * min(gain, .95 / (np.abs(w).max() + 1e-6)), -1, 1)


def make(job):
    text, sid, path = job
    heard = []
    for speed in (.92, .86, 1.0, .8, .96, .89):
        g = G['tts'].generate(G['cc'].convert(text), sid=sid, speed=speed)
        w = trim(np.array(g.samples, dtype=np.float32), g.sample_rate)
        st = G['asr'].create_stream()
        st.accept_waveform(g.sample_rate, np.concatenate([w, np.zeros(4800, np.float32)]))
        G['asr'].decode_stream(st)
        ok = plain(st.result.text) == plain(text)
        if ok or not heard:
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(g.sample_rate), '-ac', '1', '-i', '-',
                            '-c:a', 'libmp3lame', '-b:a', '48k', str(path)], input=w.astype('<f4').tobytes(), check=True)
        if ok:
            return text, None
        heard.append(st.result.text)
    return text, heard


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('tts'); ap.add_argument('asr')
    ap.add_argument('--voice', type=int, default=57); ap.add_argument('--samples', action='store_true'); ap.add_argument('--all', action='store_true')
    o = ap.parse_args()
    out = ROOT / 'audio'
    (out / 'samples').mkdir(parents=True, exist_ok=True)
    if o.samples:
        jobs = [(SAMPLE_TEXT, v, out / 'samples' / f'{v}.mp3') for v in SAMPLES]
    else:
        texts = json.loads(subprocess.check_output(['node', '-e',
            "console.log(JSON.stringify(require('./js/phrases.js').all(require('./js/menu.js'))))"], cwd=ROOT))
        names = {t: hashlib.sha1(t.encode()).hexdigest()[:10] + '.mp3' for t in texts}
        for f in out.glob('*.mp3'):
            if o.all or f.name not in names.values():
                f.unlink()
        jobs = [(t, o.voice, out / n) for t, n in names.items() if not (out / n).exists()]
    bad = []
    with Pool(4, init, (o.tts, o.asr)) as p:
        for i, (t, h) in enumerate(p.imap_unordered(make, jobs), 1):
            if h:
                bad.append((t, h))
            if i % 50 == 0:
                print(i, '/', len(jobs), flush=True)
    if not o.samples:
        (ROOT / 'js' / 'audio-manifest.js').write_text(
            '/* 由 tools/make-audio.py 產生，請勿手動修改 */\n(function (root) {\n  root.VO = root.VO || {};\n  root.VO.audioManifest = '
            + json.dumps(names, ensure_ascii=False, indent=0) + ';\n})(globalThis);\n', encoding='utf-8')
    print(f'完成 {len(jobs)} 句，需要人工試聽 {len(bad)} 句')
    for t, h in bad:
        print(' ', t, '→', h)
