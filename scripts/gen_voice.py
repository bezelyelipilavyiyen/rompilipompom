"""
ROMPILIPOMPOM — signature voice asset generator.

1. Asks a local VoiceStudio / OmniVoice server (default http://127.0.0.1:3900,
   override with VOICESTUDIO_URL) for several takes of the name using the
   deepest supported voice-design tags ("male, middle-aged, very low pitch,
   american accent"). Each take is scored by measured pitch and duration and
   the lowest, cleanest one wins. Falls back to Windows' built-in SAPI voice
   when the server is unreachable so the pipeline still works offline.
2. Masters the take into an ultra-deep, heavily produced announcer call:
   pitched and formant-shifted down, layered with a saturated growl band and a
   pushed chest band, stereo Haas doubles, slapback echoes, a short arena tail,
   glue compression and a dense soft-clipped limiter. 44.1 kHz stereo 16-bit.

Output: public/assets/audio/rompilipompom.wav

Usage: python scripts/gen_voice.py
"""
import json
import os
import subprocess
import tempfile
import urllib.request
import wave
import numpy as np
from scipy import signal
from scipy.ndimage import maximum_filter1d

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "public", "assets", "audio")
os.makedirs(OUT_DIR, exist_ok=True)
TMP = tempfile.mkdtemp(prefix="rompi_voice_")
RAW_SR = 44100

VS_URL = os.environ.get("VOICESTUDIO_URL", "http://127.0.0.1:3900").rstrip("/")

# (text, instruct tags, seed, speed) — the best few that answer are compared.
# VoiceStudio accepts a fixed tag vocabulary: accent / age / gender / pitch.
VOICESTUDIO_TAKES = [
    ("Rompi-Lee-Pom-Pom!", "male, middle-aged, low pitch, american accent", 21, 0.95),
    ("Rompi-Lee-Pom-Pom!", "male, middle-aged, low pitch, american accent", 3, 0.95),
    ("Rompi-Lee-Pom-Pom!", "male, middle-aged, low pitch, american accent", 9, 1.0),
    ("Rompi-Lee-Pom-Pom!", "male, middle-aged, low pitch, american accent", 33, 0.95),
    ("Rompi-Lee-Pom-Pom!", "male, middle-aged, low pitch, american accent", 42, 1.0),
]

# Pitch/formant scaling applied to the raw take (1.0 = untouched). The raw
# take already sits around 85-95 Hz; a light drop keeps it deep without
# smearing the consonants into mud.
PITCH_DOWN = {"voicestudio": 0.88, "sapi": 0.64}


# ----------------------------------------------------------------------------
# raw takes
# ----------------------------------------------------------------------------
def read_wav_bytes(data):
    """Decode a RIFF/WAVE byte string -> (sr, mono float64)."""
    path = os.path.join(TMP, "vs_take.wav")
    with open(path, "wb") as f:
        f.write(data)
    with wave.open(path, "rb") as w:
        sr = w.getframerate()
        ch = w.getnchannels()
        sw = w.getsampwidth()
        n = w.getnframes()
        raw = w.readframes(n)
    if sw == 2:
        x = np.frombuffer(raw, dtype=np.int16).astype(np.float64) / 32768.0
    elif sw == 3:
        a = np.frombuffer(raw, dtype=np.uint8).reshape(-1, 3)
        v = a[:, 0].astype(np.int32) | (a[:, 1].astype(np.int32) << 8) | (a[:, 2].astype(np.int8).astype(np.int32) << 16)
        x = v.astype(np.float64) / 8388608.0
    elif sw == 4:
        x = np.frombuffer(raw, dtype=np.int32).astype(np.float64) / 2147483648.0
    else:
        x = np.frombuffer(raw, dtype=np.uint8).astype(np.float64) / 128.0 - 1.0
    if ch > 1:
        x = x.reshape(-1, ch).mean(axis=1)
    return sr, x


def voice_studio_take(text, instruct, seed, speed):
    body = {
        "model": "omnivoice",
        "input": text,
        "voice": "default",
        "instruct": instruct,
        "response_format": "wav",
        "language": "en",
        "num_step": 32,
        "seed": seed,
        "speed": speed,
    }
    req = urllib.request.Request(
        VS_URL + "/v1/audio/speech",
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=240) as r:
        data = r.read()
    if data[:4] != b"RIFF":
        raise RuntimeError("VoiceStudio returned non-WAV payload")
    return read_wav_bytes(data)


def synth_sapi(text, rate, name):
    txt_path = os.path.join(TMP, name + ".txt")
    wav_path = os.path.join(TMP, name + ".wav")
    ps1_path = os.path.join(TMP, name + ".ps1")
    with open(txt_path, "w", encoding="utf-8") as f:
        f.write(text)
    ps1 = f"""
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.SelectVoice('Microsoft David Desktop')
$s.Rate = {rate}
$s.Volume = 100
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(44100, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$s.SetOutputToWaveFile('{wav_path}', $fmt)
$text = Get-Content -Raw -Encoding UTF8 '{txt_path}'
$s.Speak($text)
$s.Dispose()
"""
    with open(ps1_path, "w", encoding="utf-8") as f:
        f.write(ps1)
    subprocess.run(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", ps1_path], check=True)
    with wave.open(wav_path, "rb") as w:
        sr = w.getframerate()
        n = w.getnframes()
        data = np.frombuffer(w.readframes(n), dtype=np.int16).astype(np.float64) / 32768.0
    return sr, data


# ----------------------------------------------------------------------------
# measurement helpers (used to pick the deepest raw take)
# ----------------------------------------------------------------------------
def trim_silence(x, sr, thresh=0.014, pad_head=0.015, pad_tail=0.05):
    win = max(1, int(sr * 0.01))
    env = np.convolve(np.abs(x), np.ones(win) / win, mode="same")
    idx = np.where(env > thresh)[0]
    if len(idx) == 0:
        return x
    a = max(0, idx[0] - int(sr * pad_head))
    b = min(len(x), idx[-1] + int(sr * pad_tail))
    return x[a:b]


def median_f0(x, sr, fmin=50.0, fmax=320.0):
    """Robust autocorrelation pitch estimate over voiced frames (0 if none)."""
    win = int(sr * 0.06)
    hop = int(sr * 0.02)
    lo = max(1, int(sr / fmax))
    hi = min(win - 2, int(sr / fmin))
    vals = []
    for i in range(0, max(1, len(x) - win), hop):
        s = x[i:i + win]
        if len(s) < win or np.sqrt((s ** 2).mean()) < 0.03:
            continue
        s = s - s.mean()
        ac = np.correlate(s, s, "full")[win - 1:]
        if ac[0] <= 0:
            continue
        ac = ac / ac[0]
        k = int(np.argmax(ac[lo:hi])) + lo
        if ac[k] > 0.45:
            vals.append(sr / k)
    return float(np.median(vals)) if vals else 0.0


def take_score(x, sr):
    """Lower is better: deepest realistic pitch, duration near 1.45 s."""
    x = trim_silence(x, sr)
    f0 = median_f0(x, sr)
    if f0 <= 0:
        return 1e9, f0, 0.0
    dur = len(x) / sr
    if dur < 1.05 or dur > 2.2:
        return 1e8, f0, dur
    return f0 + 30.0 * abs(dur - 1.45), f0, dur


def get_raw_take():
    best = None
    tried = 0
    for text, instruct, seed, speed in VOICESTUDIO_TAKES:
        if tried >= 3:
            break
        try:
            sr, x = voice_studio_take(text, instruct, seed, speed)
        except Exception as e:
            print("VoiceStudio take failed:", repr(text), "seed", seed, "->", e)
            continue
        tried += 1
        score, f0, dur = take_score(x, sr)
        print(f"VoiceStudio take ok: seed={seed:>3}  {dur:.2f}s @ {sr} Hz  f0~{f0:.1f} Hz  score={score:.1f}")
        if best is None or score < best[0]:
            best = (score, sr, x, seed)
    if best is not None:
        print(f"picked take: seed={best[3]} (score {best[0]:.1f})")
        return best[1], best[2], "voicestudio"

    print("VoiceStudio unavailable — falling back to SAPI.")
    for text, rate in (("Rompilipompom!", -1), ("Rompi lee pom pom!", -2)):
        try:
            sr, x = synth_sapi(text, rate, "sapi_take")
            print(f"SAPI take ok: {text!r} -> {len(x)/sr:.2f}s @ {sr} Hz")
            return sr, x, "sapi"
        except Exception as e:
            print("SAPI take failed:", e)
    raise RuntimeError("No TTS backend available")


# ----------------------------------------------------------------------------
# DSP helpers
# ----------------------------------------------------------------------------
def butter_filt(x, sr, kind, cutoff, order=2):
    sos = signal.butter(order, cutoff, btype=kind, fs=sr, output="sos")
    return signal.sosfilt(sos, x)


def shelf(x, sr, f0, gain_db, kind="low"):
    A = 10 ** (gain_db / 40.0)
    w0 = 2 * np.pi * f0 / sr
    alpha = np.sin(w0) / 2 * np.sqrt((A + 1 / A) * (1 / 0.707 - 1) + 2)
    cw = np.cos(w0)
    sq = 2 * np.sqrt(A) * alpha
    if kind == "low":
        b0 = A * ((A + 1) - (A - 1) * cw + sq)
        b1 = 2 * A * ((A - 1) - (A + 1) * cw)
        b2 = A * ((A + 1) - (A - 1) * cw - sq)
        a0 = (A + 1) + (A - 1) * cw + sq
        a1 = -2 * ((A - 1) + (A + 1) * cw)
        a2 = (A + 1) + (A - 1) * cw - sq
    else:
        b0 = A * ((A + 1) + (A - 1) * cw + sq)
        b1 = -2 * A * ((A - 1) + (A + 1) * cw)
        b2 = A * ((A + 1) + (A - 1) * cw - sq)
        a0 = (A + 1) - (A - 1) * cw + sq
        a1 = 2 * ((A - 1) - (A + 1) * cw)
        a2 = (A + 1) + (A - 1) * cw - sq
    b = np.array([b0, b1, b2]) / a0
    a = np.array([1.0, a1 / a0, a2 / a0])
    return signal.lfilter(b, a, x)


def peak_eq(x, sr, f0, gain_db, q=1.0):
    A = 10 ** (gain_db / 40.0)
    w0 = 2 * np.pi * f0 / sr
    alpha = np.sin(w0) / (2 * q)
    cw = np.cos(w0)
    b0 = 1 + alpha * A
    b1 = -2 * cw
    b2 = 1 - alpha * A
    a0 = 1 + alpha / A
    a1 = -2 * cw
    a2 = 1 - alpha / A
    b = np.array([b0, b1, b2]) / a0
    a = np.array([1.0, a1 / a0, a2 / a0])
    return signal.lfilter(b, a, x)


def pitch_shift(x, factor):
    """Resample so pitch and formants scale by `factor` (<1 = lower and longer)."""
    up = int(round(1000.0 / factor))
    return signal.resample_poly(x, up, 1000)


def make_room(sr, length=0.95, decay=6.0, seed=23, lp=4200.0):
    """Stereo exponential-noise impulse response for a short arena/plate tail."""
    rng = np.random.default_rng(seed)
    n = int(sr * length)
    t = np.arange(n) / sr
    left = rng.standard_normal(n) * np.exp(-decay * t)
    right = rng.standard_normal(n) * np.exp(-decay * t)
    # tiny pre-slope so the tail blooms instead of clicking
    bloom = int(sr * 0.012)
    ramp = np.linspace(0, 1, bloom)
    left[:bloom] *= ramp
    right[:bloom] *= ramp
    left = butter_filt(left, sr, "lowpass", lp)
    right = butter_filt(right, sr, "lowpass", lp)
    norm = max(np.abs(left).max(), np.abs(right).max())
    return np.stack([left / norm, right / norm], axis=1)


def compress(st, sr, thresh_db=-16.0, ratio=2.8, attack=0.006, release=0.15, knee_db=8.0, makeup_db=0.0):
    """Feed-forward peak compressor with soft knee (stereo-linked)."""
    peak = np.abs(st).max(axis=1)
    hold = maximum_filter1d(peak, size=max(1, int(sr * attack)))
    a_rel = np.exp(-1.0 / (sr * release))
    env = signal.lfilter([1 - a_rel], [1, -a_rel], hold, zi=[hold[0] * a_rel])[0]
    lvl = 20 * np.log10(np.maximum(env, 1e-7))
    over = lvl - thresh_db
    slope = 1.0 - 1.0 / ratio
    gr = np.where(
        over <= -knee_db / 2,
        0.0,
        np.where(over >= knee_db / 2, slope * over, slope * (over + knee_db / 2) ** 2 / (2 * knee_db)),
    )
    gain = 10 ** ((makeup_db - gr) / 20.0)
    return st * gain[:, None]


def master_take(x, sr, kind):
    """Turn a raw TTS take into the game's deep, crisp announcer call."""
    if sr != RAW_SR:
        g = np.gcd(RAW_SR, sr)
        x = signal.resample_poly(x, RAW_SR // g, sr // g)
        sr = RAW_SR

    x = trim_silence(x, sr)
    x = x / (np.abs(x).max() + 1e-9)

    # 1) light pitch + formant drop: deep, but consonants stay legible
    x = pitch_shift(x, PITCH_DOWN[kind])
    f = int(sr * 0.004)
    x[:f] *= np.linspace(0, 1, f)
    x[-f:] *= np.linspace(1, 0, f)

    # 2) announcer EQ on the body layer: warm chest, scooped mud, forward
    #    consonants so every syllable of the call reads on laptop speakers
    body = butter_filt(x, sr, "highpass", 45, order=2)
    body = shelf(body, sr, 100, 3.0, "low")
    body = peak_eq(body, sr, 180, 1.5, 0.8)
    body = peak_eq(body, sr, 260, -3.0, 1.0)  # de-mud
    body = peak_eq(body, sr, 720, 1.5, 0.9)
    body = peak_eq(body, sr, 2800, 5.0, 1.0)  # presence / consonant bite
    body = peak_eq(body, sr, 4200, 2.5, 1.2)
    body = shelf(body, sr, 7000, 4.0, "high")  # air
    body = body / (np.abs(body).max() + 1e-9)

    # 3a) parallel growl layer: a light touch of saturated mids for grit
    growl = butter_filt(body, sr, "highpass", 180, order=2)
    growl = np.tanh(growl * 2.2)
    growl = butter_filt(growl, sr, "lowpass", 5200, order=2)
    growl = peak_eq(growl, sr, 1600, 1.5, 1.1)
    growl = growl / (np.abs(growl).max() + 1e-9)

    # 3b) parallel chest layer: low band only, kept subtle so it adds weight
    #     without swallowing the word
    chest = butter_filt(body, sr, "lowpass", 130, order=4)
    chest = np.tanh(chest * 2.2)
    chest = butter_filt(chest, sr, "lowpass", 150, order=4)
    chest = chest / (np.abs(chest).max() + 1e-9)

    core = body + 0.10 * growl + 0.14 * chest
    core = shelf(core, sr, 85, 1.5, "low")
    core = core / (np.abs(core).max() + 1e-9)

    # 4) stereo field: solid mono core, light high-passed doubles, short room
    n = len(core)
    tail = int(sr * 0.40)
    total = n + tail
    out_l = np.zeros(total)
    out_r = np.zeros(total)
    out_l[:n] += core
    out_r[:n] += core

    side_src = butter_filt(core, sr, "highpass", 420, order=2)
    for delay_s, gain, pan in ((0.010, 0.07, 0.28), (0.016, 0.07, 0.72)):
        d = int(sr * delay_s)
        seg = side_src * gain * 1.4
        out_l[d:d + n] += seg * (1 - pan)
        out_r[d:d + n] += seg * pan

    for delay_s, gain, lp in ((0.105, 0.06, 2600), (0.210, 0.025, 1700)):
        d = int(sr * delay_s)
        if d >= total:
            continue
        seg = butter_filt(core, sr, "lowpass", lp, order=2)[: total - d]
        out_l[d:d + len(seg)] += seg * gain * 0.92
        out_r[d:d + len(seg)] += seg * gain * 1.08

    ir = make_room(sr)
    wl = signal.fftconvolve(core, ir[:, 0])
    wr = signal.fftconvolve(core, ir[:, 1])
    pre = int(sr * 0.022)
    wet_len = min(len(wl), total - pre)
    wet_l = np.zeros(total)
    wet_r = np.zeros(total)
    wet_l[pre:pre + wet_len] = butter_filt(wl[:wet_len], sr, "highpass", 180, order=2)
    wet_r[pre:pre + wet_len] = butter_filt(wr[:wet_len], sr, "highpass", 180, order=2)
    out_l += wet_l * 0.07
    out_r += wet_r * 0.07

    st = np.stack([out_l, out_r], axis=1)

    # 5) glue compression, gentle limiter, trim + fades
    st = compress(st, sr, thresh_db=-18.0, ratio=2.2, attack=0.004, release=0.12, knee_db=8.0, makeup_db=3.0)
    st = st / (np.abs(st).max() + 1e-9)
    st = np.tanh(st * 1.15) / np.tanh(1.15)
    st = np.stack([shelf(st[:, 0], sr, 75, 1.0, "low"), shelf(st[:, 1], sr, 75, 1.0, "low")], axis=1)
    st = st / (np.abs(st).max() + 1e-9)
    end = min(len(st), n + int(sr * 0.30))
    st = st[:end]
    fo = int(sr * 0.20)
    st[-fo:] *= (np.linspace(1, 0, fo) ** 1.8)[:, None]
    fi = int(sr * 0.003)
    st[:fi] *= np.linspace(0, 1, fi)[:, None]
    st = st / (np.abs(st).max() + 1e-9) * 0.97
    return st, sr


def main():
    sr, raw, kind = get_raw_take()
    out, sr = master_take(raw, sr, kind)
    out16 = np.clip(out * 32767, -32768, 32767).astype(np.int16)
    path = os.path.join(OUT_DIR, "rompilipompom.wav")
    with wave.open(path, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(out16.tobytes())
    mono = out.mean(axis=1)
    idx = np.where(np.abs(mono) > 0.02)[0]
    act = (idx[-1] - idx[0]) / sr if len(idx) else 0
    rms = float(np.sqrt((mono[idx[0]:idx[-1]] ** 2).mean())) if len(idx) else 0
    f0 = median_f0(trim_silence(mono, sr), sr)
    print(
        f"wrote {path}  {len(out)/sr:.2f}s  active={act:.2f}s  peak={np.abs(out).max():.3f}  "
        f"rms={rms:.3f}  f0~{f0:.1f}Hz  {os.path.getsize(path)} bytes  [{kind}]"
    )


if __name__ == "__main__":
    main()
