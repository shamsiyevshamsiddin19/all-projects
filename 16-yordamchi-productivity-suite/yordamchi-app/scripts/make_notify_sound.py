#!/usr/bin/env python3
"""Yordamchi bildirishnoma ovozi: "shisha marimba" arpeggio (Re-Fa#-La-Re yuqori).

Boshqa ilovalardan farqlanishi uchun maxsus: yumshoq zarba (attack), juft garmonikalar,
ozgina detune (shimmer) va qisqa "xona" aks-sadosi. 1.3 soniya, ohista tugaydi.
Natija: assets/sounds/notify.ogg (desktop) va Android res/raw/yordamchi_notify.ogg.
"""
import math, random, struct, subprocess, wave, pathlib

SR = 44100
random.seed(7)
NOTES = [(523.25, 0.00, 0.8), (659.25, 0.09, 0.85), (783.99, 0.18, 0.9), (987.77, 0.27, 0.95), (1046.50, 0.40, 1.0), (1318.51, 0.40, 0.7), (1567.98, 0.52, 0.55)]  # C5 E5 G5 B5 C6 + E6 G6 shu'la
DUR = 2.3

def voice(freq, t0, amp, n):
    out = [0.0] * n
    start = int(t0 * SR)
    # garmonikalar: (karra, kuch, so'nish tezligi)
    partials = [(1, 1.0, 5.2), (2, 0.42, 7.5), (3.01, 0.20, 10.0), (4.02, 0.09, 13.0), (5.97, 0.04, 18.0)]
    for i in range(start, n):
        t = (i - start) / SR
        att = min(1.0, t / 0.004)
        s = 0.0
        for k, a, d in partials:
            s += a * math.exp(-d * t) * (math.sin(2 * math.pi * freq * k * t) +
                                         0.35 * math.sin(2 * math.pi * freq * k * 1.0035 * t))
        out[i] = amp * att * s
    return out

def render():
    n = int(DUR * SR)
    dry = [0.0] * n
    for f, t0, a in NOTES:
        v = voice(f, t0, 0.20 * a, n)
        for i in range(n):
            dry[i] += v[i]
    # qisqa aks-sado (xona hissi)
    wet = dry[:]
    for delay, gain in ((0.041, 0.30), (0.083, 0.20), (0.127, 0.13), (0.181, 0.08)):
        d = int(delay * SR)
        for i in range(d, n):
            wet[i] += gain * dry[i - d]
    peak = max(abs(x) for x in wet) or 1
    fade = int(0.25 * SR)
    for i in range(n - fade, n):
        wet[i] *= (n - i) / fade
    return [x / peak * 0.97 for x in wet]

def main():
    root = pathlib.Path(__file__).resolve().parent.parent
    wav = root / "assets" / "sounds" / "notify.wav"
    wav.parent.mkdir(parents=True, exist_ok=True)
    data = render()
    with wave.open(str(wav), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(b"".join(struct.pack("<h", int(max(-1, min(1, x)) * 32767)) for x in data))
    targets = [root / "assets" / "sounds" / "notify.ogg",
               root.parent / "yordamchi-mobile" / "android" / "app" / "src" / "main" / "res" / "raw" / "yordamchi_notify.ogg"]
    for t in targets:
        t.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(wav), "-c:a", "libvorbis", "-q:a", "5", str(t)], check=True)
        print("yozildi:", t)
    wav.unlink()

main()
