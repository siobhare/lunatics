"""Запуск: python3 tools/voices.py <папка с голосами> <корень проекта>. Подробности в tools/README.md
Озвучивает src/voiceLines.json и пишет src/voices.data.json (ogg/opus в base64).
Голоса Piper «dmitri» и «denis» (набор NabuCasa voice-datasets, CC0).
Маленьким голос поднимается вместе с формантами, большим опускается и подмешивается рык."""
import base64, json, os, re, subprocess, sys
import numpy as np, soundfile as sf
import pyworld as pw
from scipy.signal import butter, sosfilt
TTS, ROOT = sys.argv[1], sys.argv[2]
lines = json.load(open(ROOT + '/src/voiceLines.json'))
os.chdir(TTS)
import say
clean = lambda t: t.replace('-а', 'а').replace('Бе-е-е', 'Бэээ')
say.dictionary([clean(t) for v in lines.values() for t in v])
V = {n: say.Voice(n) for n in ('dmitri', 'denis')}
# Во сколько раз меняются высота голоса, размер рта (форманты) и темп; у каждого вида чуть своя высота
SHAPE = {'small': (2.15, 1.24, 0.84), 'medium': (1.05, 1.03, 0.92), 'large': (0.5, 0.84, 0.84)}


def reshape(a, pitch, mouth):
    """Вокодер WORLD: высота и форманты меняются отдельно, поэтому слова остаются разборчивыми"""
    x = a.astype(np.float64)
    f0, t = pw.harvest(x, 22050, f0_floor=60, f0_ceil=450)
    sp, ap = pw.cheaptrick(x, f0, t, 22050), pw.d4c(x, f0, t, 22050)
    bins = np.arange(sp.shape[1])
    warp = lambda m: np.array([np.interp(bins / mouth, bins, r) for r in m])
    sp = np.ascontiguousarray(np.exp(warp(np.log(sp + 1e-12))))
    return pw.synthesize(f0 * pitch, sp, np.ascontiguousarray(warp(ap)), 22050)


OUT = {}; os.makedirs('/tmp/vo', exist_ok=True); size = 0
for key, texts in lines.items():
    kind = 'large' if key == 'king' else next(k for k in SHAPE if k in key)
    n = int(key[-1]) if key[-1].isdigit() else 0
    pitch, mouth, speed = SHAPE[kind]
    pitch *= 1 + ((n * 5) % 9 - 4) * 0.045
    voice = V['dmitri' if (kind == 'large') or (kind == 'medium' and n % 2) else 'denis']
    OUT[key] = []
    for i, t in enumerate(texts):
        ph = say.ipa(clean(t))
        np.random.seed(7)
        a = voice(ph, speed=speed, noise=0.75, nw=0.85)
        a = reshape(a, pitch, mouth)
        e = np.abs(a) > 0.02 * np.abs(a).max(); w = np.flatnonzero(e)
        a = a[max(0, w[0] - 400): w[-1] + 1500]
        if kind == 'large':
            x = np.arange(len(a)) / 22050
            growl = a * (0.5 + 0.5 * np.sign(np.sin(2 * np.pi * 34 * x)))
            low = sosfilt(butter(2, 420, 'low', fs=22050, output='sos'), np.tanh(a * 6 / np.abs(a).max()))
            a = a / np.abs(a).max() * 0.9 + growl / np.abs(a).max() * 0.16 + low * 0.16
        a = np.tanh(a / np.abs(a).max() * 1.7); a[-600:] *= np.linspace(1, 0, 600)
        a = a / np.sqrt((a ** 2).mean()) * 0.2; a = np.clip(a, -0.98, 0.98)
        p = f'/tmp/vo/{key}-{i}'; sf.write(p + '.wav', a, 22050)
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', p + '.wav', '-c:a', 'libopus', '-b:a', '24k', '-ar', '24000', p + '.ogg'], check=True)
        d = open(p + '.ogg', 'rb').read(); size += len(d)
        OUT[key].append(base64.b64encode(d).decode())
        print(key, i, t, ph, round(len(a) / 22050, 2))
json.dump(OUT, open(ROOT + '/src/voices.data.json', 'w'), separators=(',', ':'))
print('всего', size)
