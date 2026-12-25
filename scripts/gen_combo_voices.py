"""
ROMPILIPOMPOM — coin-combo voice asset generator.

Renders the three combo callouts on top of the shared VoiceStudio / OmniVoice
pipeline from gen_voice.py:

  combo_pompa.wav      15-coin tier  — breathy, falling-pitch female moan
  combo_amonga.wav     30-coin tier  — young, bright male announcer call
  combo_kongalala.wav  60-coin tier  — mid-deep male call (between the normal
                                       narration tone and the ROMPILIPOMPOM roar)

The signature ROMPILIPOMPOM clip (rompilipompom.wav) is never touched here.

Raw takes are cached in scripts/combo_raw/<name>.wav (clean VoiceStudio takes).
Delete a cache file to re-synthesize that voice from the VoiceStudio server.
Every raw take and every mastered result is validated (voicing ratio, pitch
range, roughness, spectral brightness, hiss share), because VoiceStudio output
is nondeterministic and a fair share of takes come back glitched.

Output: public/assets/audio/combo_pompa.wav
        public/assets/audio/combo_amonga.wav
        public/assets/audio/combo_kongalala.wav

Usage: python scripts/gen_combo_voices.py [pompa|amonga|kongalala|all]
"""
import os
import sys
import tempfile
import wave

import numpy as np
from scipy import signal

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_voice as gv

RAW_SR = gv.RAW_SR
OUT_DIR = gv.OUT_DIR
RAW_CACHE_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "combo_raw")
TMP = tempfile.mkdtemp(prefix="rompi_combo_voice_")


# ----------------------------------------------------------------------------
# raw takes (text, instruct tags, speed, seeds) — VoiceStudio / OmniVoice
# ----------------------------------------------------------------------------
TAKES = {
    # name -> list of (text, instruct, speed, seeds)
    "pompa": [
        ("Poohm-paah...", "female, young adult, low pitch, american accent", 0.6, [31, 11, 5, 23, 3, 9, 42, 7, 17]),
    ],
    "amonga": [
        ("Amonga!", "male, teenager, high pitch, american accent", 0.92, [3, 21, 42, 8, 15, 31, 7]),
        ("Amonga!", "male, young adult, high pitch, american accent", 0.95, [42, 3, 21, 5, 11, 17, 23, 31, 9, 13, 19, 27, 33, 51, 77, 99, 101]),
    ],
    "kongalala": [
        ("Kongalala!", "male, middle-aged, moderate pitch, american accent", 0.86, [4, 3, 8, 15, 27, 21, 42, 11, 23]),
    ],
}

# raw-take gate: ranges and quality floors a clean VoiceStudio take must meet
RAW_WINDOW = {
    "pompa": dict(
        f0=(175.0, 290.0), p90_max=330.0, dur=(0.45, 1.20),
        vr_min=0.55, rough_max=0.14, hi5_max=0.03, cen_max=1000.0, v_min=8,
    ),
    "amonga": dict(
        f0=(170.0, 260.0), p90_max=330.0, dur=(0.40, 1.00),
        vr_min=0.55, rough_max=0.16, hi5_max=0.03, cen_max=1000.0, v_min=8,
    ),
    "kongalala": dict(
        f0=(105.0, 155.0), p90_max=180.0, dur=(0.55, 1.20),
        vr_min=0.55, rough_max=0.12, hi5_max=0.03, cen_max=1000.0, v_min=10,
    ),
}

# mastered-clip gate + ranking target (f0 in Hz, dur in seconds)
FINAL_WINDOW = {
    "pompa": dict(
        f0=(160.0, 265.0), dur=(0.85, 1.55), cen=(420.0, 1150.0),
        hi5_max=0.035, vr_min=0.35, v_min=10, ideal_f0=195.0, ideal_dur=1.15, dur_w=35.0,
    ),
    "amonga": dict(
        f0=(195.0, 305.0), dur=(0.62, 1.10), cen=(1000.0, 1900.0),
        hi5_max=0.035, vr_min=0.30, v_min=8, ideal_f0=238.0, ideal_dur=0.85, dur_w=40.0,
    ),
    "kongalala": dict(
        f0=(100.0, 155.0), dur=(1.00, 1.60), cen=(450.0, 1100.0),
        hi5_max=0.035, vr_min=0.35, v_min=12, ideal_f0=124.0, ideal_dur=1.30, dur_w=30.0,
    ),
}

# SAPI fallback voices (Windows built-in) — only used when VoiceStudio is down
SAPI_VOICES = {
    "pompa": ("Microsoft Zira Desktop", "Poohm paah", -2),
    "amonga": ("Microsoft David Desktop", "Amonga!", 1),
    "kongalala": ("Microsoft David Desktop", "Kongalala!", 0),
}


# ----------------------------------------------------------------------------
# DSP helpers specific to the combo voices
# ----------------------------------------------------------------------------
def to_raw_sr(x, sr):
    if sr != RAW_SR:
        g = np.gcd(RAW_SR, sr)
        x = signal.resample_poly(x, RAW_SR // g, sr // g)
    return x, RAW_SR


def fade_edges(x, sr, fi=0.003, fo=0.02):
    a = min(len(x) // 4, int(sr * fi))
    b = min(len(x) // 3, int(sr * fo))
    if a > 1:
        x[:a] *= np.linspace(0, 1, a)
    if b > 1:
        x[-b:] *= np.linspace(1, 0, b)
    return x


def trim_voiced(x, sr, fmin=65.0, fmax=460.0, thresh=0.42, lead=0.015, tail=0.04):
    """Keep only the voiced region (+ small pads). Drops leading noise and
    trailing glitch chirps / breath that VoiceStudio sometimes appends."""
    x = x / (np.abs(x).max() + 1e-9)
    win = int(sr * 0.03)
    hop = int(sr * 0.01)
    lo = max(2, int(sr / fmax))
    hi = min(win - 2, int(sr / fmin))
    first = None
    last = None
    for i in range(0, max(1, len(x) - win), hop):
        s = x[i:i + win]
        if np.sqrt((s ** 2).mean()) < 0.05:
            continue
        s = s - s.mean()
        ac = np.correlate(s, s, "full")[win - 1:]
        if ac[0] <= 1e-12:
            continue
        ac = ac / ac[0]
        k = int(np.argmax(ac[lo:hi])) + lo
        if ac[k] >= thresh:
            if first is None:
                first = i
            last = i + win
    if first is None:
        return x
    a = max(0, first - int(sr * lead))
    b = min(len(x), last + int(sr * tail))
    return x[a:b]


def pitch_glide(x, start=1.05, end=0.89, power=1.2):
    """Variable-rate resample: pitch + formants slide from `start` to `end`."""
    n = len(x)
    m = int(n / ((start + end) * 0.5)) + 8
    t = np.linspace(0.0, 1.0, m)
    rate = start + (end - start) * (t ** power)
    pos = np.cumsum(rate)
    pos = pos[pos < (n - 1)]
    return np.interp(pos, np.arange(n), x)


def breath_layer(x, sr, seed=4, lo=650.0, hi=5200.0):
    """Airy noise gated by the voiced envelope — turns a vowel into a breathy moan."""
    rng = np.random.default_rng(seed)
    env = np.abs(x)
    win = max(1, int(sr * 0.024))
    env = np.convolve(env, np.ones(win) / win, mode="same")
    env = env / (env.max() + 1e-9)
    nz = rng.standard_normal(len(x))
    nz = gv.butter_filt(nz, sr, "highpass", lo, order=2)
    nz = gv.butter_filt(nz, sr, "lowpass", hi, order=2)
    nz = nz * (env ** 0.85)
    return nz / (np.abs(nz).max() + 1e-9)


def stereo_stage(core, sr, tail_s, doubles, echoes, room, room_gain=0.06, room_pre=0.022):
    n = len(core)
    tail = int(sr * tail_s)
    total = n + tail
    out_l = np.zeros(total)
    out_r = np.zeros(total)
    out_l[:n] += core
    out_r[:n] += core

    for hp_hz, delay_s, gain, pan in doubles:
        src = gv.butter_filt(core, sr, "highpass", hp_hz, order=2)
        d = int(sr * delay_s)
        seg = src * gain * 1.4
        end = min(total, d + n)
        seg = seg[: end - d]
        out_l[d:end] += seg * (1 - pan)
        out_r[d:end] += seg * pan

    for delay_s, gain, lp_hz in echoes:
        d = int(sr * delay_s)
        if d >= total:
            continue
        seg = gv.butter_filt(core, sr, "lowpass", lp_hz, order=2)[: total - d]
        out_l[d:d + len(seg)] += seg * gain * 0.92
        out_r[d:d + len(seg)] += seg * gain * 1.08

    if room_gain > 0:
        ir = gv.make_room(sr, **room)
        wl = signal.fftconvolve(core, ir[:, 0])
        wr = signal.fftconvolve(core, ir[:, 1])
        pre = int(sr * room_pre)
        wet_len = min(len(wl), total - pre)
        wet_l = np.zeros(total)
        wet_r = np.zeros(total)
        wet_l[pre:pre + wet_len] = gv.butter_filt(wl[:wet_len], sr, "highpass", 180, order=2)
        wet_r[pre:pre + wet_len] = gv.butter_filt(wr[:wet_len], sr, "highpass", 180, order=2)
        out_l += wet_l * room_gain
        out_r += wet_r * room_gain

    return np.stack([out_l, out_r], axis=1)


def finish(st, sr, core_len, tail_s, fade_s, peak=0.94):
    end = min(len(st), core_len + int(sr * tail_s))
    st = st[:end]
    fo = min(end, int(sr * fade_s))
    st[-fo:] *= (np.linspace(1, 0, fo) ** 1.8)[:, None]
    fi = min(len(st), int(sr * 0.003))
    st[:fi] *= np.linspace(0, 1, fi)[:, None]
    st = st / (np.abs(st).max() + 1e-9) * peak
    return st


# ----------------------------------------------------------------------------
# per-voice mastering chains
# ----------------------------------------------------------------------------
def master_pompa(raw, sr):
    x, sr = to_raw_sr(raw, sr)
    x = trim_voiced(x, sr)
    x = gv.trim_silence(x, sr)
    x = x / (np.abs(x).max() + 1e-9)

    # 1) slightly lower pitch, then a gentle falling glide -> drawn-out moan
    x = gv.pitch_shift(x, 0.95)
    x = pitch_glide(x, start=1.05, end=0.89, power=1.2)
    fade_edges(x, sr, fi=0.006, fo=0.03)

    # 2) breathy body: warm vowel + airy noise riding the envelope
    body = gv.butter_filt(x, sr, "highpass", 130, order=2)
    body = gv.shelf(body, sr, 200, 1.5, "low")
    body = gv.peak_eq(body, sr, 290, 1.0, 0.8)
    body = gv.peak_eq(body, sr, 640, -2.5, 0.9)
    body = gv.peak_eq(body, sr, 1150, 2.5, 1.0)
    body = gv.peak_eq(body, sr, 3300, 4.5, 1.0)
    body = gv.shelf(body, sr, 6800, 7.0, "high")
    body = body / (np.abs(body).max() + 1e-9)
    breath = breath_layer(x, sr, seed=4, lo=900.0, hi=6500.0)
    core = body + 0.36 * breath
    core = np.tanh(core * 1.12) / np.tanh(1.12)
    core = core / (np.abs(core).max() + 1e-9)

    # 3) soft stereo plate — sultry, close, not arena-sized
    st = stereo_stage(
        core,
        sr,
        tail_s=0.36,
        doubles=[(420, 0.012, 0.06, 0.28), (420, 0.019, 0.06, 0.72)],
        echoes=[(0.115, 0.055, 2500.0), (0.23, 0.022, 1600.0)],
        room=dict(length=0.62, decay=8.0, seed=7, lp=5200.0),
        room_gain=0.065,
    )

    st = gv.compress(st, sr, thresh_db=-18.0, ratio=2.0, attack=0.005, release=0.13, knee_db=8.0, makeup_db=2.5)
    st = st / (np.abs(st).max() + 1e-9)
    st = np.tanh(st * 1.08) / np.tanh(1.08)
    return finish(st, sr, len(core), tail_s=0.34, fade_s=0.22, peak=0.93), RAW_SR


def master_amonga(raw, sr):
    x, sr = to_raw_sr(raw, sr)
    x = trim_voiced(x, sr)
    x = gv.trim_silence(x, sr)
    x = x / (np.abs(x).max() + 1e-9)

    # 1) lift pitch + formants: young, ringing, bright male call
    x = gv.pitch_shift(x, 1.12)
    fade_edges(x, sr, fi=0.003, fo=0.02)

    # 2) bright announcer EQ — slim low end, strong presence, plenty of air
    #    (kept mostly below 7 kHz so the clip stays clean instead of hissy)
    body = gv.butter_filt(x, sr, "highpass", 140, order=2)
    body = gv.shelf(body, sr, 170, -3.0, "low")
    body = gv.peak_eq(body, sr, 330, -2.5, 1.0)
    body = gv.peak_eq(body, sr, 1200, 2.0, 0.9)
    body = gv.peak_eq(body, sr, 2900, 7.5, 0.95)
    body = gv.peak_eq(body, sr, 4500, 5.5, 1.1)
    body = gv.peak_eq(body, sr, 6200, 3.0, 1.1)
    body = gv.shelf(body, sr, 7200, 8.0, "high")
    body = body / (np.abs(body).max() + 1e-9)

    # 3) saturated sheen for the same announcer grit as the roar, but bright
    sheen = gv.butter_filt(body, sr, "highpass", 400, order=2)
    sheen = np.tanh(sheen * 2.0)
    sheen = gv.butter_filt(sheen, sr, "lowpass", 11000, order=2)
    sheen = sheen / (np.abs(sheen).max() + 1e-9)
    core = body + 0.12 * sheen
    core = core / (np.abs(core).max() + 1e-9)

    # 4) tight stereo slap + bright plate
    st = stereo_stage(
        core,
        sr,
        tail_s=0.30,
        doubles=[(600, 0.008, 0.04, 0.25), (600, 0.013, 0.04, 0.75)],
        echoes=[(0.08, 0.04, 6000.0), (0.16, 0.016, 4000.0)],
        room=dict(length=0.58, decay=8.2, seed=31, lp=6800.0),
        room_gain=0.045,
    )

    st = gv.compress(st, sr, thresh_db=-16.0, ratio=2.1, attack=0.005, release=0.12, knee_db=8.0, makeup_db=2.0)
    st = st / (np.abs(st).max() + 1e-9)
    st = np.tanh(st * 1.08) / np.tanh(1.08)
    return finish(st, sr, len(core), tail_s=0.28, fade_s=0.16, peak=0.95), RAW_SR


def master_kongalala(raw, sr):
    x, sr = to_raw_sr(raw, sr)
    x = trim_voiced(x, sr)
    x = gv.trim_silence(x, sr)
    x = x / (np.abs(x).max() + 1e-9)

    # 1) light pitch drop: deeper than plain narration, well above the roar
    x = gv.pitch_shift(x, 0.93)
    fade_edges(x, sr, fi=0.004, fo=0.02)

    # 2) announcer EQ — warm chest, scooped mud, clear consonants
    body = gv.butter_filt(x, sr, "highpass", 50, order=2)
    body = gv.shelf(body, sr, 110, 2.0, "low")
    body = gv.peak_eq(body, sr, 185, 1.5, 0.8)
    body = gv.peak_eq(body, sr, 280, -2.8, 1.0)
    body = gv.peak_eq(body, sr, 720, 1.5, 0.9)
    body = gv.peak_eq(body, sr, 2900, 4.5, 1.0)
    body = gv.peak_eq(body, sr, 4300, 2.0, 1.2)
    body = gv.shelf(body, sr, 7000, 3.5, "high")
    body = body / (np.abs(body).max() + 1e-9)

    # 3) light growl + chest layers (same family as the roar, gentler)
    growl = gv.butter_filt(body, sr, "highpass", 190, order=2)
    growl = np.tanh(growl * 1.6)
    growl = gv.butter_filt(growl, sr, "lowpass", 5500, order=2)
    growl = gv.peak_eq(growl, sr, 1700, 1.5, 1.1)
    growl = growl / (np.abs(growl).max() + 1e-9)
    chest = gv.butter_filt(body, sr, "lowpass", 150, order=4)
    chest = np.tanh(chest * 1.8)
    chest = gv.butter_filt(chest, sr, "lowpass", 170, order=4)
    chest = chest / (np.abs(chest).max() + 1e-9)
    core = body + 0.07 * growl + 0.09 * chest
    core = gv.shelf(core, sr, 95, 1.0, "low")
    core = core / (np.abs(core).max() + 1e-9)

    # 4) stereo field: solid mono core, light doubles, short arena tail
    st = stereo_stage(
        core,
        sr,
        tail_s=0.38,
        doubles=[(450, 0.010, 0.07, 0.28), (450, 0.016, 0.07, 0.72)],
        echoes=[(0.105, 0.05, 2700.0), (0.21, 0.02, 1800.0)],
        room=dict(length=0.85, decay=6.5, seed=13, lp=4600.0),
        room_gain=0.06,
    )

    st = gv.compress(st, sr, thresh_db=-18.0, ratio=2.2, attack=0.005, release=0.13, knee_db=8.0, makeup_db=3.0)
    st = st / (np.abs(st).max() + 1e-9)
    st = np.tanh(st * 1.12) / np.tanh(1.12)
    return finish(st, sr, len(core), tail_s=0.34, fade_s=0.2, peak=0.95), RAW_SR


MASTERS = {
    "pompa": (master_pompa, "combo_pompa.wav"),
    "amonga": (master_amonga, "combo_amonga.wav"),
    "kongalala": (master_kongalala, "combo_kongalala.wav"),
}


# ----------------------------------------------------------------------------
# measurement / validation
# ----------------------------------------------------------------------------
def analyze(x, sr, rel_rms=0.03, fmax=480.0):
    """Pitch track + quality summary for a raw take or a mastered clip.

    Pitch uses the first strong autocorrelation peak (so colored hiss and
    half-period octave errors don't masquerade as clean voiced frames).
    """
    if x.ndim > 1:
        x = x.mean(axis=1)
    x = x / (np.abs(x).max() + 1e-9)

    win = int(sr * 0.05)
    hop = int(sr * 0.025)
    lo = max(2, int(sr / fmax))
    hi = min(win - 2, int(sr / 60.0))
    vals = []
    loud = 0
    for i in range(0, max(1, len(x) - win), hop):
        s = x[i:i + win]
        if len(s) < win or np.sqrt((s ** 2).mean()) < rel_rms:
            continue
        loud += 1
        s = s - s.mean()
        ac = np.correlate(s, s, "full")[win - 1:]
        if ac[0] <= 1e-12:
            continue
        ac = ac / ac[0]
        gmax = ac[lo:hi].max()
        if gmax < 0.3:
            continue
        for k in range(lo + 1, hi - 1):
            if ac[k] > ac[k - 1] and ac[k] >= ac[k + 1] and ac[k] >= 0.45 and ac[k] >= 0.8 * gmax:
                vals.append(sr / k)
                break

    a = np.array(vals) if vals else np.array([0.0])
    f, p = signal.welch(x, sr, nperseg=min(4096, len(x)))
    tot = p.sum() + 1e-12
    d = np.abs(np.diff(a)) / np.maximum(a[1:], 1.0) if len(a) > 1 else np.array([9.0])
    env = np.convolve(np.abs(x), np.ones(max(1, int(sr * 0.01))) / max(1, int(sr * 0.01)), mode="same")
    idx = np.where(env > 0.02)[0]
    act = (idx[-1] - idx[0]) / sr if len(idx) else 0.0
    return dict(
        dur=len(x) / sr,
        act=act,
        v=len(vals),
        vr=len(vals) / max(1, loud),
        f0=float(np.median(a)),
        p90=float(np.percentile(a, 90)),
        rough=float(np.median(d)),
        cen=float((f * p).sum() / tot),
        hi15=float(p[f >= 1500].sum() / tot),
        hi5=float(p[f >= 5000].sum() / tot),
    )


def check(m, win, final=False):
    """Compare a measurement to a gate. Returns (ok, short_reason)."""
    if m["v"] < win["v_min"]:
        return False, f"only {m['v']} voiced frames"
    if m["dur"] < win["dur"][0] or m["dur"] > win["dur"][1]:
        return False, f"dur {m['dur']:.2f}s"
    if not (win["f0"][0] <= m["f0"] <= win["f0"][1]):
        return False, f"f0 {m['f0']:.0f}Hz"
    if m["vr"] < win["vr_min"]:
        return False, f"voiced ratio {m['vr']:.2f}"
    if m["hi5"] > win["hi5_max"]:
        return False, f"hiss {m['hi5']:.3f}"
    if final:
        if not (win["cen"][0] <= m["cen"] <= win["cen"][1]):
            return False, f"centroid {m['cen']:.0f}Hz"
    else:
        if m["p90"] > win["p90_max"]:
            return False, f"p90 {m['p90']:.0f}Hz"
        if m["rough"] > win["rough_max"]:
            return False, f"rough {m['rough']:.2f}"
        if m["cen"] > win["cen_max"]:
            return False, f"centroid {m['cen']:.0f}Hz"
    return True, ""


def final_score(m, win):
    return abs(m["f0"] - win["ideal_f0"]) + win["dur_w"] * abs(m["dur"] - win["ideal_dur"])


# ----------------------------------------------------------------------------
# raw take sourcing
# ----------------------------------------------------------------------------
def load_wav_mono(path):
    with wave.open(path, "rb") as w:
        sr = w.getframerate()
        ch = w.getnchannels()
        n = w.getnframes()
        x = np.frombuffer(w.readframes(n), dtype=np.int16).astype(np.float64) / 32768.0
    if ch > 1:
        x = x.reshape(-1, ch).mean(axis=1)
    return sr, x


def synth_sapi_named(text, rate, voice_name, tag):
    txt_path = os.path.join(TMP, tag + ".txt")
    wav_path = os.path.join(TMP, tag + ".wav")
    ps1_path = os.path.join(TMP, tag + ".ps1")
    with open(txt_path, "w", encoding="utf-8") as f:
        f.write(text)
    ps1 = f"""
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
try {{ $s.SelectVoice('{voice_name}') }} catch {{ }}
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
    gv.subprocess.run(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", ps1_path], check=True)
    with wave.open(wav_path, "rb") as w:
        sr = w.getframerate()
        n = w.getnframes()
        data = np.frombuffer(w.readframes(n), dtype=np.int16).astype(np.float64) / 32768.0
    return sr, data


def fresh_voicestudio_takes(name, limit):
    """Yield up to `limit` raw takes from VoiceStudio, cycling seeds/variants."""
    n = 0
    for text, instruct, speed, seeds in TAKES[name]:
        for seed in seeds:
            if n >= limit:
                return
            n += 1
            try:
                sr, x = gv.voice_studio_take(text, instruct, seed, speed)
            except Exception as e:
                print(f"  [{name}] VoiceStudio take failed seed={seed}: {e!r}")
                continue
            yield f"seed={seed}", sr, x


def get_mastered(name, master, max_good=3, max_requests=24):
    """Return (stereo_out, sr, kind) for the best validated mastered take."""
    raw_win = RAW_WINDOW[name]
    fin_win = FINAL_WINDOW[name]

    # 1) cached clean take (scripts/combo_raw/<name>.wav)
    cache = os.path.join(RAW_CACHE_DIR, name + ".wav")
    if os.path.exists(cache):
        sr, raw = load_wav_mono(cache)
        m = analyze(raw, sr, rel_rms=0.04)
        ok, why = check(m, raw_win)
        if ok:
            out, osr = master(raw, sr)
            fm = analyze(out, osr, rel_rms=0.02)
            fok, fwhy = check(fm, fin_win, final=True)
            if fok:
                print(
                    f"  [{name}] cache take accepted (raw f0~{m['f0']:.0f}Hz vr={m['vr']:.2f} rough={m['rough']:.2f}) -> "
                    f"{fm['dur']:.2f}s f0~{fm['f0']:.0f}Hz cen={fm['cen']:.0f}Hz"
                )
                return out, osr, "cache"
            print(f"  [{name}] cache take rejected after master: {fwhy}")
        else:
            print(f"  [{name}] cache take rejected: {why}")

    # 2) fresh VoiceStudio takes, validated before and after mastering
    good = []
    for label, sr, raw in fresh_voicestudio_takes(name, max_requests):
        if len(good) >= max_good:
            break
        m = analyze(raw, sr, rel_rms=0.04)
        ok, why = check(m, raw_win)
        print(
            f"  [{name}] VS {label} {m['dur']:.2f}s f0~{m['f0']:.0f}Hz vr={m['vr']:.2f} "
            f"rough={m['rough']:.2f} cen={m['cen']:.0f}Hz  {'OK' if ok else 'reject: ' + why}"
        )
        if not ok:
            continue
        out, osr = master(raw, sr)
        fm = analyze(out, osr, rel_rms=0.02)
        fok, fwhy = check(fm, fin_win, final=True)
        print(
            f"      master -> {fm['dur']:.2f}s f0~{fm['f0']:.0f}Hz cen={fm['cen']:.0f}Hz "
            f"voiced={fm['vr']:.2f}  {'OK' if fok else 'reject: ' + fwhy}"
        )
        if fok:
            good.append((final_score(fm, fin_win), out, osr, fm, label))
    if good:
        good.sort(key=lambda c: c[0])
        score, out, osr, fm, label = good[0]
        print(f"  [{name}] picked {label} (score {score:.1f})")
        return out, osr, "voicestudio"

    # 3) SAPI fallback
    print(f"  [{name}] VoiceStudio produced no clean take — falling back to SAPI.")
    sapi_voice, sapi_text, sapi_rate = SAPI_VOICES[name]
    sr, raw = synth_sapi_named(sapi_text, sapi_rate, sapi_voice, "sapi_" + name)
    out, osr = master(raw, sr)
    fm = analyze(out, osr, rel_rms=0.02)
    fok, fwhy = check(fm, fin_win, final=True)
    if not fok:
        print(f"  [{name}] WARNING: SAPI fallback misses target ({fwhy})")
    return out, osr, "sapi"


def write_voice(name):
    master, filename = MASTERS[name]
    print(f"{name}:")
    out, sr, kind = get_mastered(name, master)
    out16 = np.clip(out * 32767, -32768, 32767).astype(np.int16)
    path = os.path.join(OUT_DIR, filename)
    with wave.open(path, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(out16.tobytes())
    mono = out.mean(axis=1)
    idx = np.where(np.abs(mono) > 0.02)[0]
    act = (idx[-1] - idx[0]) / sr if len(idx) else 0
    rms = float(np.sqrt((mono[idx[0]:idx[-1]] ** 2).mean())) if len(idx) else 0
    m = analyze(out, sr, rel_rms=0.02)
    print(
        f"  wrote {path}  {len(out)/sr:.2f}s  active={act:.2f}s  peak={np.abs(out).max():.3f}  "
        f"rms={rms:.3f}  f0~{m['f0']:.1f}Hz  cen={m['cen']:.0f}Hz  voicing={m['vr']:.2f}  "
        f"{os.path.getsize(path)} bytes  [{kind}]"
    )


def main():
    only = sys.argv[1:] or ["all"]
    names = list(MASTERS) if "all" in only else [n for n in only if n in MASTERS]
    for name in names:
        write_voice(name)


if __name__ == "__main__":
    main()
