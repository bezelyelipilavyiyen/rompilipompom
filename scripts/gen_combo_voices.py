"""
ROMPILIPOMPOM — coin-combo voice asset generator.

Renders the three combo callouts on top of the shared VoiceStudio / OmniVoice
pipeline from gen_voice.py. Delivery is modelled on the arcade-announcer stutter
call ("M-M-M-Monsterkill"), kept light so it reads as a quick vocal bounce: the
word's opening syllable is repeated twice in tight, room-glued pulses, then the
full word slams in over a sub impact through a saturated, heavily compressed
announcer chain with doubles, slap echoes and a hall tail.

  combo_pompa.wav      15-coin tier  — punchy female announcer
  combo_amonga.wav     30-coin tier  — bright young male announcer
  combo_kongalala.wav  60-coin tier  — deep male announcer with chest/growl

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
# OmniVoice only accepts demographic/quality tags (female, male, young adult,
# middle-aged, teenager, low/moderate/high pitch, accents, whisper). The
# aggressive arcade delivery comes from the all-caps take text plus the
# stutter/saturation/compression chain below.
TAKES = {
    # name -> list of (text, instruct, speed, seeds)
    "pompa": [
        ("POMPA!", "female, young adult, low pitch, american accent", 0.98, [400, 401, 402, 403, 404, 405, 406, 407]),
        ("Pompa!", "female, young adult, low pitch, american accent", 0.95, [408, 409, 410, 411]),
    ],
    "amonga": [
        ("Amonga!", "male, young adult, high pitch, american accent", 1.1, [202, 200, 203, 204, 207, 208]),
        ("AMONGA!", "male, young adult, high pitch, american accent", 1.05, [201, 205, 206]),
    ],
    "kongalala": [
        ("KONGALALA!", "male, middle-aged, low pitch, american accent", 1.05, [300, 301, 302, 303]),
        ("Kongalala!", "male, middle-aged, low pitch, american accent", 1.02, [304, 305, 306]),
    ],
}

# raw-take gate: ranges and quality floors a clean VoiceStudio take must meet
RAW_WINDOW = {
    "pompa": dict(
        f0=(190.0, 330.0), p90_max=380.0, dur=(0.45, 1.35),
        vr_min=0.50, rough_max=0.15, hi5_max=0.02, cen_max=1400.0, v_min=8,
    ),
    "amonga": dict(
        f0=(155.0, 245.0), p90_max=330.0, dur=(0.45, 1.25),
        vr_min=0.55, rough_max=0.12, hi5_max=0.02, cen_max=900.0, v_min=12,
    ),
    "kongalala": dict(
        f0=(80.0, 130.0), p90_max=160.0, dur=(0.50, 1.30),
        vr_min=0.55, rough_max=0.10, hi5_max=0.02, cen_max=900.0, v_min=14,
    ),
}

# mastered-clip gate + ranking target (f0 is no longer tracked post-saturation;
# duration in seconds, centroid in Hz)
FINAL_WINDOW = {
    "pompa": dict(
        dur=(1.10, 2.20), cen=(900.0, 3000.0), hi5_max=0.04,
        ideal_dur=1.38, ideal_cen=1500.0, dur_w=30.0,
    ),
    "amonga": dict(
        dur=(1.10, 2.30), cen=(700.0, 2600.0), hi5_max=0.04,
        ideal_dur=1.42, ideal_cen=900.0, dur_w=30.0,
    ),
    "kongalala": dict(
        dur=(1.40, 2.70), cen=(600.0, 2400.0), hi5_max=0.04,
        ideal_dur=1.84, ideal_cen=900.0, dur_w=25.0,
    ),
}

# SAPI fallback voices (Windows built-in) — only used when VoiceStudio is down
SAPI_VOICES = {
    "pompa": ("Microsoft Zira Desktop", "Pompa!", 0),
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


def trim_env(x, sr, rel=0.045, pad_head=0.008, pad_tail=0.03):
    """Envelope trim: cut to the voiced body so slicing starts at the onset."""
    w = max(1, int(sr * 0.003))
    env = np.sqrt(np.convolve(x ** 2, np.ones(w) / w, mode="same"))
    mx = env.max() + 1e-9
    idx = np.where(env > rel * mx)[0]
    if not len(idx):
        return x
    a = max(0, idx[0] - int(sr * pad_head))
    b = min(len(x), idx[-1] + int(sr * pad_tail))
    return x[a:b]


def prep(raw, sr, pitch=1.0):
    x, sr = to_raw_sr(raw, sr)
    x = x / (np.abs(x).max() + 1e-9)
    x = trim_env(x, sr)
    if abs(pitch - 1.0) > 1e-4:
        x = gv.pitch_shift(x, pitch)
        x = trim_env(x, sr)
    x = x / (np.abs(x).max() + 1e-9)
    return x, sr


def make_pulses(word, sr, pulses, spacing, plen, ramp, fade_out=0.011, fade_in=0.002):
    """Stutter intro: peak-normalised copies of the word's opening syllable.

    Each pulse is the first `plen` seconds of the processed word, faded in/out
    so there are no clicks, placed `spacing` apart and scaled by `ramp`.
    """
    sl = word[: int(sr * plen)].copy()
    sl = sl / (np.abs(sl).max() + 1e-9)
    fo = min(len(sl) // 2, int(sr * fade_out))
    sl[-fo:] *= (np.linspace(1, 0, fo) ** 1.3)
    fi = max(1, int(sr * fade_in))
    sl[:fi] *= np.linspace(0, 1, fi) ** 0.6
    dry = np.zeros(int(sr * ((pulses - 1) * spacing + plen + 0.02)))
    for i in range(pulses):
        pos = int(sr * i * spacing)
        g = ramp[i] if i < len(ramp) else ramp[-1]
        dry[pos:pos + len(sl)] += sl * g
    return dry


def sat(x, drive=2.2, bias=0.08):
    """Asymmetric tanh drive: adds odd grit plus a little even warmth."""
    y = np.tanh(drive * (x + bias)) - np.tanh(drive * bias)
    return y / (np.abs(y).max() + 1e-9)


def mono_compress(x, sr, thresh_db=-20.0, ratio=4.0, attack=0.002, release=0.08,
                  knee_db=6.0, makeup_db=5.0):
    st = np.stack([x, x], axis=1)
    y = gv.compress(st, sr, thresh_db=thresh_db, ratio=ratio, attack=attack,
                    release=release, knee_db=knee_db, makeup_db=makeup_db)
    return y[:, 0]


def impact(sr, f0=78.0, f1=42.0, dur=0.28, gain=0.16):
    """Short saturated sub sweep that lands under the main word."""
    n = int(sr * dur)
    t = np.arange(n) / sr
    f = f0 + (f1 - f0) * (t / dur) ** 0.7
    ph = 2 * np.pi * np.cumsum(f) / sr
    env = np.exp(-t * 11.0) * np.minimum(1.0, t / 0.004)
    return np.tanh(np.sin(ph) * 1.6) * env * gain


def build_callout(word, sr, *, pulses, spacing, plen, ramp, gap, tail_s, room, room_gain,
                  echoes, doubles, comp=None, impact_gain=0.0, pulse_room=0.020,
                  seed_p=5, pulse_ir_len=0.28, pulse_pre=0.010, pulse_decay=7.5,
                  peak=0.95, sub_tanh=1.06):
    """Assemble tight stutter pulses + compressed wet word into the stereo callout.

    The full word is compressed and gets the doubles, echoes, arena room and
    sub impact; the pulses carry their own short-room glue so the two beats
    bloom together like a vocal bounce instead of a hard cut. Soft-clipped and
    peak-set at the end.
    """
    word = word / (np.abs(word).max() + 1e-9)
    word_at = pulses * spacing + gap
    ws = int(sr * word_at)
    wstem = mono_compress(word, sr, **comp) if comp else word
    wstem = wstem / (np.abs(wstem).max() + 1e-9)
    n = len(wstem)
    tail = int(sr * tail_s)
    wlen = n + tail
    left = np.zeros(wlen)
    right = np.zeros(wlen)
    left[:n] += wstem
    right[:n] += wstem
    for hp_hz, delay_s, gain, pan in doubles:
        src = gv.butter_filt(wstem, sr, "highpass", hp_hz, order=2)
        d = int(sr * delay_s)
        seg = src * gain * 1.4
        end = min(wlen, d + n)
        seg = seg[: end - d]
        left[d:end] += seg * (1 - pan)
        right[d:end] += seg * pan
    for delay_s, gain, lp_hz in echoes:
        d = int(sr * delay_s)
        if d >= wlen:
            continue
        seg = gv.butter_filt(wstem, sr, "lowpass", lp_hz, order=2)[: wlen - d]
        left[d:d + len(seg)] += seg * gain * 0.92
        right[d:d + len(seg)] += seg * gain * 1.08
    if room_gain > 0:
        ir = gv.make_room(sr, **room)
        wl = signal.fftconvolve(wstem, ir[:, 0])
        wr = signal.fftconvolve(wstem, ir[:, 1])
        m = min(len(wl), wlen)
        wet_l = np.zeros(wlen)
        wet_r = np.zeros(wlen)
        wet_l[:m] = gv.butter_filt(wl[:m], sr, "highpass", 180, order=2)
        wet_r[:m] = gv.butter_filt(wr[:m], sr, "highpass", 180, order=2)
        left += wet_l * room_gain
        right += wet_r * room_gain
    total = ws + wlen
    out_l = np.zeros(total)
    out_r = np.zeros(total)
    out_l[ws:] += left
    out_r[ws:] += right
    dry = make_pulses(word, sr, pulses, spacing, plen, ramp)
    out_l[:len(dry)] += dry
    out_r[:len(dry)] += dry
    if pulse_room > 0:
        glue = gv.make_room(sr, length=pulse_ir_len, decay=pulse_decay, seed=seed_p, lp=5200.0)
        gl = signal.fftconvolve(dry, glue[:, 0])
        gr = signal.fftconvolve(dry, glue[:, 1])
        pre = int(sr * pulse_pre)
        gm = min(len(gl), total - pre)
        out_l[pre:pre + gm] += gv.butter_filt(gl[:gm], sr, "highpass", 240, order=2) * pulse_room
        out_r[pre:pre + gm] += gv.butter_filt(gr[:gm], sr, "highpass", 240, order=2) * pulse_room
    if impact_gain > 0:
        imp = impact(sr, gain=impact_gain)
        m = min(len(imp), total - ws)
        out_l[ws:ws + m] += imp[:m]
        out_r[ws:ws + m] += imp[:m]
    st = np.stack([out_l, out_r], axis=1)
    st = st / (np.abs(st).max() + 1e-9)
    st = np.tanh(st * sub_tanh) / np.tanh(sub_tanh)
    fo = min(len(st), int(sr * 0.22))
    st[-fo:] *= (np.linspace(1, 0, fo) ** 1.8)[:, None]
    fi = min(len(st), int(sr * 0.003))
    st[:fi] *= np.linspace(0, 1, fi)[:, None]
    st = st / (np.abs(st).max() + 1e-9) * peak
    return st


# ----------------------------------------------------------------------------
# per-voice mastering chains
# ----------------------------------------------------------------------------
ANN_COMP = dict(thresh_db=-19.0, ratio=3.8, attack=0.002, release=0.09, makeup_db=5.0)


def master_pompa(raw, sr):
    x, sr = prep(raw, sr, pitch=0.96)
    # bite EQ: chest, de-mud, sharp presence
    x = gv.butter_filt(x, sr, "highpass", 140, order=2)
    x = gv.shelf(x, sr, 210, 2.5, "low")
    x = gv.peak_eq(x, sr, 340, -2.2, 1.0)
    x = gv.peak_eq(x, sr, 820, 1.0, 0.9)
    x = gv.peak_eq(x, sr, 1500, 2.0, 1.0)
    x = gv.peak_eq(x, sr, 3000, 6.5, 0.9)
    x = gv.peak_eq(x, sr, 4800, 3.5, 1.1)
    x = gv.shelf(x, sr, 7500, 6.0, "high")
    x = x / (np.abs(x).max() + 1e-9)
    x = sat(x, drive=2.4, bias=0.10)
    x = gv.butter_filt(x, sr, "highpass", 140, order=2)
    return build_callout(
        x, sr, pulses=2, spacing=0.105, plen=0.080,
        ramp=[0.64, 0.82], gap=0.030, tail_s=0.55,
        room=dict(length=0.70, decay=6.5, seed=7, lp=5200.0), room_gain=0.055,
        doubles=[(500, 0.013, 0.06, 0.25), (500, 0.020, 0.06, 0.75)],
        echoes=[(0.11, 0.035, 3600.0), (0.22, 0.016, 2400.0)],
        comp=ANN_COMP, impact_gain=0.07, pulse_room=0.020, seed_p=5,
    ), RAW_SR


def master_amonga(raw, sr):
    x, sr = prep(raw, sr, pitch=1.08)
    # bright announcer EQ: slim low end, strong presence, plenty of air
    x = gv.butter_filt(x, sr, "highpass", 120, order=2)
    x = gv.shelf(x, sr, 170, -1.5, "low")
    x = gv.peak_eq(x, sr, 330, -2.5, 1.0)
    x = gv.peak_eq(x, sr, 1200, 2.0, 0.9)
    x = gv.peak_eq(x, sr, 2900, 7.5, 0.95)
    x = gv.peak_eq(x, sr, 4500, 5.5, 1.1)
    x = gv.peak_eq(x, sr, 6200, 3.0, 1.1)
    x = gv.shelf(x, sr, 7200, 7.5, "high")
    x = x / (np.abs(x).max() + 1e-9)
    x = sat(x, drive=2.2, bias=0.10)
    x = gv.butter_filt(x, sr, "highpass", 120, order=2)
    return build_callout(
        x, sr, pulses=2, spacing=0.110, plen=0.076,
        ramp=[0.64, 0.82], gap=0.032, tail_s=0.60,
        room=dict(length=0.75, decay=6.2, seed=31, lp=6000.0), room_gain=0.050,
        doubles=[(600, 0.010, 0.05, 0.25), (600, 0.016, 0.05, 0.75)],
        echoes=[(0.10, 0.030, 5200.0), (0.20, 0.013, 3600.0)],
        comp=ANN_COMP, impact_gain=0.11, pulse_room=0.020, seed_p=9,
    ), RAW_SR


def master_kongalala(raw, sr):
    x, sr = prep(raw, sr, pitch=0.98)
    # announcer EQ: warm chest, scooped mud, clear consonants
    x = gv.butter_filt(x, sr, "highpass", 50, order=2)
    x = gv.shelf(x, sr, 105, 3.0, "low")
    x = gv.peak_eq(x, sr, 185, 1.5, 0.8)
    x = gv.peak_eq(x, sr, 280, -2.8, 1.0)
    x = gv.peak_eq(x, sr, 720, 1.5, 0.9)
    x = gv.peak_eq(x, sr, 2900, 5.0, 1.0)
    x = gv.peak_eq(x, sr, 4300, 2.5, 1.2)
    x = gv.shelf(x, sr, 7000, 4.5, "high")
    x = x / (np.abs(x).max() + 1e-9)
    x = sat(x, drive=2.0, bias=0.10)
    # growl + chest layers for extra weight
    growl = gv.butter_filt(x, sr, "highpass", 190, order=2)
    growl = np.tanh(growl * 2.4)
    growl = gv.butter_filt(growl, sr, "lowpass", 5500, order=2)
    growl = growl / (np.abs(growl).max() + 1e-9)
    chest = gv.butter_filt(x, sr, "lowpass", 150, order=4)
    chest = np.tanh(chest * 2.0)
    chest = gv.butter_filt(chest, sr, "lowpass", 170, order=4)
    chest = chest / (np.abs(chest).max() + 1e-9)
    x = x + 0.11 * growl + 0.12 * chest
    x = gv.butter_filt(x, sr, "highpass", 48, order=2)
    x = x / (np.abs(x).max() + 1e-9)
    return build_callout(
        x, sr, pulses=2, spacing=0.120, plen=0.084,
        ramp=[0.64, 0.82], gap=0.035, tail_s=0.70,
        room=dict(length=0.80, decay=6.0, seed=13, lp=4400.0), room_gain=0.055,
        doubles=[(450, 0.012, 0.07, 0.28), (450, 0.018, 0.07, 0.72)],
        echoes=[(0.125, 0.040, 2800.0), (0.25, 0.017, 1900.0)],
        comp=ANN_COMP, impact_gain=0.17, pulse_room=0.020, seed_p=17,
    ), RAW_SR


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
    if m["dur"] < win["dur"][0] or m["dur"] > win["dur"][1]:
        return False, f"dur {m['dur']:.2f}s"
    if m["hi5"] > win["hi5_max"]:
        return False, f"hiss {m['hi5']:.3f}"
    if final:
        if not (win["cen"][0] <= m["cen"] <= win["cen"][1]):
            return False, f"centroid {m['cen']:.0f}Hz"
        return True, ""
    if m["v"] < win["v_min"]:
        return False, f"only {m['v']} voiced frames"
    if not (win["f0"][0] <= m["f0"] <= win["f0"][1]):
        return False, f"f0 {m['f0']:.0f}Hz"
    if m["vr"] < win["vr_min"]:
        return False, f"voiced ratio {m['vr']:.2f}"
    if m["p90"] > win["p90_max"]:
        return False, f"p90 {m['p90']:.0f}Hz"
    if m["rough"] > win["rough_max"]:
        return False, f"rough {m['rough']:.2f}"
    if m["cen"] > win["cen_max"]:
        return False, f"centroid {m['cen']:.0f}Hz"
    return True, ""


def final_score(m, win):
    return abs(m["cen"] - win["ideal_cen"]) / 20.0 + win["dur_w"] * abs(m["dur"] - win["ideal_dur"])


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
                    f"{fm['dur']:.2f}s cen={fm['cen']:.0f}Hz"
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
            f"      master -> {fm['dur']:.2f}s cen={fm['cen']:.0f}Hz  "
            f"{'OK' if fok else 'reject: ' + fwhy}"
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
        f"rms={rms:.3f}  cen={m['cen']:.0f}Hz  hi5={m['hi5']:.3f}  "
        f"{os.path.getsize(path)} bytes  [{kind}]"
    )


def main():
    only = sys.argv[1:] or ["all"]
    names = list(MASTERS) if "all" in only else [n for n in only if n in MASTERS]
    for name in names:
        write_voice(name)


if __name__ == "__main__":
    main()
