#!/usr/bin/env python3
"""
ROMPILIPOMPOM — score builder.

Authors the game's music inside SoundCraft (the ArtCraft DAW) via its
`soundcraft-cli` engine, then renders two sample-locked loops:

  * music_loop.mp3   — main 24-bar outrun loop (128 BPM, A minor, 45.0 s)
  * music_boost.mp3  — "ROAR overdrive" layer started in sync with the main
                       loop and faded in by the game while the roar is active

Pipeline per session:
  1. phase 1 script: session, tempo, bus/master, tracks, synth patches,
     inserts, sends, faders and empty MIDI clips -> saved as .scraft
  2. phase 2 script: every MIDI note added to those clips -> bounce to WAV
  3. the reverb/echo overhang past the 45.0 s loop point is folded back onto
     the loop head (so the loop seam is continuous), then ffmpeg encodes MP3.

The finished .scraft sessions are written next to this script so the track can
be opened and tweaked in the SoundCraft app.

Usage:  python scripts/music/compose_music.py [--no-encode]
"""

import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import wave

import numpy as np

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
HERE = os.path.join(ROOT, "scripts", "music")
OUT_DIR = os.path.join(ROOT, "public", "assets", "audio")
CLI = os.path.join(os.environ.get("ProgramFiles", r"C:\Program Files"), "ArtCraft", "SoundCraft", "soundcraft-cli.exe")
BUILD = os.path.join(tempfile.gettempdir(), "rompi_music_build")

# ------------------------------------------------------------------ timeline
SR = 48000
BPM = 128.0
PPQ = 960
STEP = PPQ // 4            # 16th note = 240 ticks
BAR_T = PPQ * 4            # 3840 ticks
BARS = 24
BAR_S = 90000              # samples per bar @128 BPM / 48 kHz (exact)
LOOP_S = BARS * BAR_S      # 2,160,000 samples = 45.000 s
TAIL_S = 3 * SR            # 3 s overhang rendered, then folded onto the head
CLIP_S = LOOP_S + TAIL_S
LOOP_SECONDS = LOOP_S / SR

# ------------------------------------------------------------------ harmony
# A minor / C major palette: i-vi-III-VII in A and A', VI-VII-i-V in B.
CHORDS = {
    "Am": dict(root=33, pad=[57, 60, 64, 69], arp=[69, 72, 76, 81, 84], stab=[57, 64, 69], gate=[69, 76, 81]),
    "F":  dict(root=29, pad=[53, 57, 60, 65], arp=[65, 69, 72, 77, 81], stab=[57, 60, 65], gate=[65, 72, 77]),
    "C":  dict(root=36, pad=[52, 55, 60, 64], arp=[64, 67, 72, 76, 79], stab=[55, 60, 64], gate=[64, 72, 76]),
    "G":  dict(root=31, pad=[55, 59, 62, 67], arp=[67, 71, 74, 79, 83], stab=[55, 62, 67], gate=[67, 74, 79]),
    "E":  dict(root=28, pad=[52, 56, 59, 64], arp=[64, 68, 71, 76, 80], stab=[56, 59, 64], gate=[64, 71, 76]),
}
BARS_CH = (
    ["Am", "F", "C", "G"] * 2                       # A   (bars 1-8)
    + ["F", "G", "Am", "Am", "F", "G", "Am", "E"]   # B   (bars 9-16)
    + ["Am", "F", "C", "G"] * 2                     # A'  (bars 17-24)
)

# ------------------------------------------------------------------ melodies
# Each entry: (16th step in bar, length in 16ths, MIDI pitch, velocity)
HOOK = {
    # --- A theme: call (bar 1), answer (bar 2), lift (bar 3), resolve (bar 4)
    "a1": [(0, 2, 76, 106), (2, 2, 81, 100), (4, 2, 79, 100), (6, 2, 76, 96), (8, 2, 74, 94),
           (10, 2, 76, 98), (12, 4, 72, 102)],
    "a2": [(0, 2, 77, 106), (2, 2, 76, 96), (4, 2, 72, 98), (6, 2, 74, 94), (8, 2, 72, 98),
           (10, 2, 69, 94), (12, 4, 72, 102)],
    "a3": [(0, 2, 76, 106), (2, 2, 79, 100), (4, 2, 76, 98), (6, 2, 74, 94), (8, 2, 72, 98),
           (10, 2, 74, 94), (12, 2, 76, 100), (14, 2, 79, 102)],
    "a4": [(0, 4, 74, 106), (4, 2, 71, 96), (6, 2, 74, 98), (8, 4, 79, 104), (12, 2, 77, 98),
           (14, 2, 74, 96)],
    "a8": [(0, 4, 74, 106), (4, 2, 71, 96), (6, 2, 74, 98), (8, 4, 79, 104), (12, 2, 77, 98),
           (14, 2, 76, 98)],
    # --- B theme: soaring over F-G-Am-Am | F-G-Am-E
    "b9":  [(0, 2, 77, 106), (2, 2, 81, 100), (4, 2, 84, 102), (6, 2, 81, 96), (8, 2, 79, 96),
            (10, 2, 81, 98), (12, 2, 77, 100), (14, 2, 79, 102)],
    "b10": [(0, 2, 79, 106), (2, 2, 83, 100), (4, 2, 86, 102), (6, 2, 83, 96), (8, 2, 81, 96),
            (10, 2, 79, 98), (12, 2, 83, 100), (14, 2, 81, 102)],
    "b11": [(0, 2, 76, 106), (2, 2, 81, 100), (4, 2, 79, 98), (6, 2, 76, 96), (8, 2, 72, 98),
            (10, 2, 74, 94), (12, 4, 76, 102)],
    "b12": [(0, 4, 81, 106), (4, 2, 79, 96), (6, 2, 76, 98), (8, 2, 74, 94), (10, 2, 72, 98),
            (12, 2, 74, 94), (14, 2, 76, 100)],
    "b13": [(0, 2, 77, 106), (2, 2, 81, 100), (4, 2, 84, 102), (6, 2, 81, 96), (8, 2, 79, 96),
            (10, 2, 77, 98), (12, 2, 76, 96), (14, 2, 77, 100)],
    "b14": [(0, 2, 79, 106), (2, 2, 83, 100), (4, 2, 86, 102), (6, 2, 83, 96), (8, 2, 81, 96),
            (10, 2, 79, 98), (12, 2, 74, 98), (14, 2, 76, 100)],
    "b15": [(0, 2, 76, 106), (2, 2, 81, 100), (4, 2, 84, 102), (6, 2, 83, 96), (8, 2, 81, 98),
            (10, 2, 79, 96), (12, 4, 76, 104)],
    "b16": [(0, 2, 76, 106), (2, 2, 80, 100), (4, 2, 83, 102), (6, 2, 86, 102), (8, 2, 83, 98),
            (10, 2, 80, 98), (12, 4, 76, 106)],
}
LEAD_BARS = {
    0: "a1", 1: "a2", 2: "a3", 3: "a4", 4: "a1", 5: "a2", 6: "a3", 7: "a8",
    8: "b9", 9: "b10", 10: "b11", 11: "b12", 12: "b13", 13: "b14", 14: "b15", 15: "b16",
    16: "a1", 17: "a2", 18: "a3", 19: "a4", 20: "a1", 21: "a2", 22: "a3", 23: "a4",
}

ARP_PAT = [0, 1, 2, 3, 4, 3, 2, 1, 0, 1, 2, 3, 4, 3, 2, 1]
BASS_OFFS = [(0, 0, 112), (1, 0, 82), (2, 12, 96), (3, 0, 80), (4, 0, 108), (5, 0, 82), (6, 12, 96),
             (7, 0, 80), (8, 0, 112), (9, 0, 82), (10, 12, 96), (11, 0, 80), (12, 0, 108), (13, 0, 82),
             (14, 12, 96), (15, 0, 84)]


def ev(start, length, pitch, vel):
    return (int(round(start)), int(round(length)), int(pitch), int(vel))


def at(bar, step):
    return bar * BAR_T + step * STEP


def gen_lead():
    out = []
    for bar, key in LEAD_BARS.items():
        for step, dur, pitch, vel in HOOK[key]:
            out.append(ev(at(bar, step), dur * STEP - 22, pitch, vel))
    return out


def gen_boost_lead():
    out = []
    for bar, key in LEAD_BARS.items():
        for step, dur, pitch, vel in HOOK[key]:
            out.append(ev(at(bar, step), int(dur * STEP * 0.72), pitch + 12, vel))
    return out


def gen_bass():
    out = []
    for bar, ch in enumerate(BARS_CH):
        root = CHORDS[ch]["root"]
        for step, off, vel in BASS_OFFS:
            if step == 15 and bar % 4 == 3:
                off, vel = 7, 92
            out.append(ev(at(bar, step), 216, root + off, vel))
    return out


def gen_sub():
    out = []
    for bar, ch in enumerate(BARS_CH):
        root = CHORDS[ch]["root"]
        for step in (0, 4, 8, 12):
            out.append(ev(at(bar, step), 920, root, 100))
    return out


def gen_arp():
    out = []
    for bar, ch in enumerate(BARS_CH):
        pool = CHORDS[ch]["arp"]
        for step, ix in enumerate(ARP_PAT):
            vel = 106 if step % 4 == 0 else (92 if step % 4 == 2 else 80)
            out.append(ev(at(bar, step), 215, pool[ix], vel))
    return out


def gen_pad():
    out = []
    for bar, ch in enumerate(BARS_CH):
        for pitch in CHORDS[ch]["pad"]:
            out.append(ev(at(bar, 0), BAR_T - 20, pitch, 84))
    return out


STAB_STEPS = {}
for b in range(BARS):
    if b in list(range(8, 16)) + list(range(20, 24)) or 20 <= b < 24:
        STAB_STEPS[b] = [(2, 96), (6, 88), (10, 96), (14, 88)]
    else:
        STAB_STEPS[b] = [(6, 86), (14, 82)]


def gen_stabs():
    out = []
    for bar in range(BARS):
        for step, vel in STAB_STEPS[bar]:
            for pitch in CHORDS[BARS_CH[bar]]["stab"]:
                out.append(ev(at(bar, step), 210, pitch, vel))
    return out


def gen_boost_gate():
    out = []
    for bar, ch in enumerate(BARS_CH):
        pool = CHORDS[ch]["gate"]
        for step in range(16):
            if step % 4 == 3:
                continue                    # chugga-chugga rest
            vel = 104 if step % 4 == 0 else 80
            for pitch in pool:
                out.append(ev(at(bar, step), 132, pitch, vel))
    return out


# ---- drums (GM drum map: 36 kick, 38 snare, 39 clap, 42 closed hat, 46 open hat,
#      45/48/50 toms, 49 crash, 51 ride)
def gen_kick():
    out = []
    for bar in range(BARS):
        for step in (0, 4, 8, 12):
            out.append(ev(at(bar, step), 120, 36, 112))
        if bar % 4 == 3:
            out.append(ev(at(bar, 14), 120, 36, 92))
    return out


def gen_snare():
    out = []
    for bar in range(BARS):
        for step in (4, 12):
            out.append(ev(at(bar, step), 150, 38, 112))
            out.append(ev(at(bar, step), 150, 39, 82))
        if bar == 7 or bar == 23:
            for step, vel in ((13, 72), (14, 84), (15, 98)):
                out.append(ev(at(bar, step), 120, 38, vel))
        if bar == 15:
            for step, vel in ((10, 64), (11, 72)):
                out.append(ev(at(bar, step), 120, 38, vel))
    return out


def gen_hats():
    out = []
    for bar in range(BARS):
        if bar < 4 or 16 <= bar < 20:
            for step in range(0, 16, 2):
                out.append(ev(at(bar, step), 90, 42, 64 if step % 4 == 0 else 96))
        elif bar < 8:
            for step in range(16):
                vel = 100 if step % 4 == 2 else (66 if step % 4 == 0 else 62)
                out.append(ev(at(bar, step), 90, 42, vel))
        else:
            for step in range(16):
                if step % 4 == 2:
                    out.append(ev(at(bar, step), 200, 46, 92))
                else:
                    out.append(ev(at(bar, step), 90, 42, 74 if step % 4 == 0 else 64))
    return out


def gen_toms():
    out = []
    for step, pitch, vel in ((12, 50, 92), (13, 50, 96), (14, 48, 104), (15, 45, 112)):
        out.append(ev(at(15, step), 240, pitch, vel))
    return out


def gen_cymbals():
    out = []
    for bar, vel in ((0, 102), (8, 100), (12, 82), (16, 100)):
        out.append(ev(at(bar, 0), 480, 49, vel))
    return out


def gen_boost_hats():
    out = []
    for bar in range(BARS):
        for step in range(16):
            if step % 4 == 2:
                out.append(ev(at(bar, step), 180, 46, 96))
            out.append(ev(at(bar, step), 70, 42, 100 if step % 4 == 0 else (84 if step % 4 == 2 else 74)))
        for step in (4, 12):
            out.append(ev(at(bar, step), 200, 51, 68))
    for bar, vel in ((0, 95), (8, 92), (16, 94)):
        out.append(ev(at(bar, 0), 480, 49, vel))
    return out


# ------------------------------------------------------------------ patches
def synth(**kw):
    return kw


PATCH_BASS = synth(osc1_wave=0, osc2_wave=1, osc2_semitones=12, osc2_detune=4, osc_mix=40, cutoff=820,
                   resonance=26, filter_env_amount=52, filter_attack=2, filter_decay=150, filter_sustain=24,
                   filter_release=70, amp_attack=2, amp_decay=170, amp_sustain=68, amp_release=60, glide=0,
                   velocity=42)
PATCH_SUB = synth(osc1_wave=2, osc2_wave=2, osc_mix=0, cutoff=20000, resonance=0, filter_env_amount=0,
                  amp_attack=4, amp_decay=300, amp_sustain=100, amp_release=90, velocity=0)
PATCH_ARP = synth(osc1_wave=0, osc2_wave=1, osc2_semitones=12, osc2_detune=4, osc_mix=30, cutoff=1750,
                  resonance=30, filter_env_amount=62, filter_attack=1, filter_decay=130, filter_sustain=0,
                  filter_release=130, amp_attack=1, amp_decay=170, amp_sustain=0, amp_release=140, velocity=55)
PATCH_PAD = synth(osc1_wave=0, osc2_wave=0, osc2_detune=9, osc_mix=50, cutoff=1600, resonance=8,
                  filter_env_amount=18, filter_attack=260, filter_decay=1400, filter_sustain=62,
                  filter_release=900, amp_attack=170, amp_decay=600, amp_sustain=88, amp_release=800,
                  velocity=20)
PATCH_STABS = synth(osc1_wave=0, osc2_wave=0, osc2_detune=11, osc_mix=50, cutoff=1100, resonance=14,
                    filter_env_amount=42, filter_attack=4, filter_decay=240, filter_sustain=22,
                    filter_release=200, amp_attack=4, amp_decay=260, amp_sustain=42, amp_release=170,
                    velocity=40)
PATCH_LEAD = synth(osc1_wave=0, osc2_wave=1, osc2_semitones=12, osc2_detune=7, osc_mix=34, cutoff=2700,
                   resonance=22, filter_env_amount=36, filter_attack=6, filter_decay=420, filter_sustain=62,
                   filter_release=300, amp_attack=5, amp_decay=240, amp_sustain=84, amp_release=220,
                   velocity=50)
PATCH_B_LEAD = synth(osc1_wave=0, osc2_wave=1, osc2_semitones=0, osc2_detune=8, osc_mix=45, cutoff=3800,
                     resonance=24, filter_env_amount=30, filter_attack=2, filter_decay=160, filter_sustain=18,
                     filter_release=160, amp_attack=1, amp_decay=180, amp_sustain=26, amp_release=150,
                     velocity=52)
PATCH_B_GATE = synth(osc1_wave=1, osc2_wave=0, osc2_semitones=0, osc2_detune=-6, osc_mix=40, cutoff=2200,
                     resonance=34, filter_env_amount=55, filter_attack=1, filter_decay=110, filter_sustain=0,
                     filter_release=110, amp_attack=1, amp_decay=120, amp_sustain=6, amp_release=100,
                     velocity=55)


def plate(mix, pre_delay, decay, size, damping, diffusion, width, low_cut):
    return ("plate_reverb", dict(mix=mix, pre_delay=pre_delay, decay=decay, size=size, damping=damping,
                                 diffusion=diffusion, width=width, low_cut=low_cut))


def mod_delay(mix, feedback, lpf, mod_rate=0.35, mod_depth=9, time=352):
    return ("mod_delay", dict(time=time, feedback=feedback, lpf=lpf, mix=mix, mod_rate=mod_rate, mod_depth=mod_depth))


def chorus(mix, spread, depth=28, rate=0.42, delay=14):
    return ("chorus", dict(rate=rate, depth=depth, mix=mix, spread=spread, delay=delay, feedback=0.0))


def eq(kind, freq, gain=0.0, q=0.7):
    # eq_1band types: 0 Peak, 1 Low Shelf, 2 High Shelf, 3 High Pass, 4 Low Pass, 5 Notch, 6 Band Pass
    return ("eq_1band", dict(type=kind, freq=freq, gain=gain, q=q))


def comp(threshold, ratio, attack, release, makeup=0.0, knee=8.0, limiter=0):
    return ("compressor", dict(threshold=threshold, ratio=ratio, attack=attack, release=release, knee=knee,
                               makeup=makeup, limiter=limiter, mix=100.0))


def sat(drive, tone, mix, bias=0.0, output=0.0):
    return ("saturator", dict(drive=drive, bias=bias, tone=tone, output=output, mix=mix))


MASTER_INSERTS_MAIN = [
    comp(-11.0, 2.0, 20.0, 180.0, makeup=0.0, knee=10.0),
    ("maximizer", dict(threshold=-4.0, ceiling=-0.8, release=120.0)),
]
MASTER_INSERTS_BOOST = [
    comp(-18.0, 2.5, 10.0, 150.0, makeup=12.0, knee=8.0),
    ("maximizer", dict(threshold=-4.5, ceiling=-1.0, release=110.0)),
]


def main_tracks():
    T = []
    T.append(dict(name="Kick", inst="drum_synth", params=dict(kick_tune=-2, kick_decay=340),
                  inserts=[eq(3, 28.0)], send=None, vol=1.5, notes=gen_kick()))
    T.append(dict(name="Snare", inst="drum_synth",
                  params=dict(snare_tune=4, snare_snappy=85, snare_decay=240),
                  inserts=[eq(0, 260.0, -4.0, 0.9), eq(0, 3600.0, 4.0, 0.8),
                           comp(-16.0, 3.5, 6.0, 110.0, makeup=2.5, knee=6.0)],
                  send=("Verb", -11.0), vol=-1.0, notes=gen_snare()))
    T.append(dict(name="Hats", inst="drum_synth", params=dict(hat_decay=36, open_hat_decay=260),
                  inserts=[eq(2, 9500.0, -5.0, 0.7)], send=None, vol=9.0, notes=gen_hats()))
    T.append(dict(name="Toms", inst="drum_synth", params=dict(tom_tune=-1, tom_decay=380),
                  inserts=[], send=("Verb", -12.0), vol=3.0, notes=gen_toms()))
    T.append(dict(name="Cymbals", inst="drum_synth", params=dict(cymbal_decay=1500),
                  inserts=[eq(2, 9000.0, -5.5, 0.7)], send=("Verb", -10.0), vol=4.0, notes=gen_cymbals()))
    T.append(dict(name="Bass", inst="subtractive_synth", params=PATCH_BASS,
                  inserts=[eq(3, 32.0), sat(10.0, 7000.0, 55.0)], send=None, vol=-9.0, notes=gen_bass()))
    T.append(dict(name="Sub", inst="subtractive_synth", params=PATCH_SUB, inserts=[], send=None, vol=-14.5,
                  notes=gen_sub()))
    T.append(dict(name="Arp", inst="subtractive_synth", params=PATCH_ARP,
                  inserts=[chorus(38.0, 100.0, depth=30, rate=0.45, delay=12),
                           mod_delay(mix=16.0, feedback=30.0, lpf=4200.0, mod_rate=0.4, mod_depth=12.0),
                           eq(2, 5000.0, 2.0, 0.7)],
                  send=("Verb", -14.0), vol=5.0, notes=gen_arp()))
    T.append(dict(name="Pad", inst="subtractive_synth", params=PATCH_PAD,
                  inserts=[chorus(46.0, 100.0, depth=36, rate=0.32, delay=18)],
                  send=("Verb", -7.0), vol=-7.0, notes=gen_pad()))
    T.append(dict(name="Stabs", inst="subtractive_synth", params=PATCH_STABS,
                  inserts=[chorus(30.0, 90.0, depth=22, rate=0.4, delay=14),
                           eq(2, 5000.0, 2.0, 0.7)],
                  send=("Verb", -11.0), vol=3.5, notes=gen_stabs()))
    T.append(dict(name="Lead", inst="subtractive_synth", params=PATCH_LEAD,
                  inserts=[chorus(26.0, 85.0, depth=20, rate=0.33, delay=16),
                           mod_delay(mix=18.0, feedback=28.0, lpf=4600.0, mod_rate=0.28, mod_depth=8.0),
                           eq(2, 4200.0, 4.0, 0.7)],
                  send=("Verb", -9.0), vol=2.0, notes=gen_lead()))
    return T


def boost_tracks():
    T = []
    T.append(dict(name="BoostLead", inst="subtractive_synth", params=PATCH_B_LEAD,
                  inserts=[chorus(28.0, 90.0, depth=22, rate=0.4, delay=12),
                           mod_delay(mix=15.0, feedback=24.0, lpf=4800.0, mod_rate=0.3, mod_depth=6.0),
                           eq(2, 5000.0, 2.0, 0.7)],
                  send=None, vol=-9.0, notes=gen_boost_lead()))
    T.append(dict(name="BoostGate", inst="subtractive_synth", params=PATCH_B_GATE,
                  inserts=[chorus(28.0, 100.0, depth=20, rate=0.36, delay=10),
                           mod_delay(mix=10.0, feedback=20.0, lpf=3200.0, mod_rate=0.3, mod_depth=6.0)],
                  send=None, vol=-9.0, notes=gen_boost_gate()))
    T.append(dict(name="BoostHats", inst="drum_synth",
                  params=dict(hat_decay=30, open_hat_decay=300, cymbal_decay=1600),
                  inserts=[eq(2, 9000.0, -7.0, 0.7)], send=None, vol=-3.0, notes=gen_boost_hats()))
    return T


def aux_config_main():
    return dict(name="Verb", inserts=[plate(mix=100, pre_delay=22, decay=2.6, size=78, damping=7200,
                                            diffusion=78, width=90, low_cut=200)], vol=-3.0)


def aux_config_boost():
    return None


# ------------------------------------------------------------------ build
def run_cli(args, timeout=600):
    r = subprocess.run([CLI] + args, capture_output=True, timeout=timeout)
    return (r.returncode, r.stdout.decode("utf-8", "replace"), r.stderr.decode("utf-8", "replace"))


def read_wav(path):
    with wave.open(path, "rb") as w:
        sr = w.getframerate()
        ch = w.getnchannels()
        sw = w.getsampwidth()
        n = w.getnframes()
        raw = w.readframes(n)
    if sw == 2:
        x = np.frombuffer(raw, dtype="<i2").astype(np.float64) / 32768.0
    elif sw == 3:
        b = np.frombuffer(raw, dtype=np.uint8).reshape(-1, 3).astype(np.int32)
        v = b[:, 0] | (b[:, 1] << 8) | (b[:, 2] << 16)
        v = np.where(v >= 0x800000, v - 0x1000000, v)
        x = v.astype(np.float64) / 8388608.0
    elif sw == 4:
        x = np.frombuffer(raw, dtype="<i4").astype(np.float64) / 2147483648.0
    else:
        x = np.frombuffer(raw, dtype=np.uint8).astype(np.float64) / 128.0 - 1.0
    return sr, x.reshape(-1, ch)


def write_wav16(path, sr, x):
    x = np.clip(x, -1.0, 1.0)
    # TPDF dither for the 16-bit master
    rng = np.random.default_rng(1234)
    d = (rng.random(x.shape) - rng.random(x.shape)) / 32768.0
    q = np.round((x + d) * 32767.0).astype("<i2")
    with wave.open(path, "wb") as w:
        w.setnchannels(x.shape[1])
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(q.tobytes())


def build_session(tag, tracks, master_inserts, aux, sniff=False):
    os.makedirs(BUILD, exist_ok=True)
    cmds = [("session.new", dict(name=f"Rompi {tag}", template="blank", sample_rate=SR)),
            ("event.tempo", dict(bpm=BPM))]
    if aux:
        cmds.append(("mix.new_bus", dict(name=aux["name"])))
        cmds.append(("track.new", dict(name=aux["name"], kind="aux", format="stereo")))
    cmds.append(("track.new", dict(name="Master", kind="master")))
    for slot, (plug, params) in enumerate(master_inserts):
        cmds.append(("mix.insert", dict(track="Master 1", slot=slot, plugin=plug, params=params)))
    if aux:
        for slot, (plug, params) in enumerate(aux["inserts"]):
            cmds.append(("mix.insert", dict(track=aux["name"], slot=slot, plugin=plug, params=params)))
        cmds.append(("mix.volume", dict(track=aux["name"], db=aux["vol"])))
    for t in tracks:
        cmds.append(("track.new", dict(name=t["name"], kind="instrument", instrument=t["inst"])))
        for k, v in (t.get("params") or {}).items():
            cmds.append(("mix.instrument_param", dict(track=t["name"], param=k, value=float(v))))
        for slot, (plug, params) in enumerate(t.get("inserts") or []):
            cmds.append(("mix.insert", dict(track=t["name"], slot=slot, plugin=plug, params=params)))
        if t.get("send"):
            bus, level = t["send"]
            cmds.append(("mix.send", dict(track=t["name"], slot=0, bus=bus, level_db=float(level))))
        cmds.append(("mix.volume", dict(track=t["name"], db=float(t["vol"]))))
    for t in tracks:
        cmds.append(("midi.new_clip", dict(track=t["name"], start=0, length=CLIP_S)))

    sc1 = os.path.join(BUILD, f"{tag}_setup.sc")
    io.open(sc1, "w", encoding="utf-8", newline="\n").write(
        "\n".join(c + " " + json.dumps(a) for c, a in cmds) + "\n")
    base = os.path.join(BUILD, f"{tag}_base.scraft")
    rc, out, err = run_cli(["script", sc1, "--save", base, "--keep-going"])
    if err.strip():
        print(f"[{tag}] setup stderr:\n{err.strip()[:2000]}")
    clip_ids = []
    for line in out.splitlines():
        if line.startswith("midi.new_clip: "):
            clip_ids.append(json.loads(line[len("midi.new_clip: "):])["clip"])
    if len(clip_ids) != len(tracks):
        raise RuntimeError(f"[{tag}] expected {len(tracks)} clips, got {len(clip_ids)}\n{out[-1500:]}\n{err[:1500]}")

    notes = []
    midi_tracks = [t for t in tracks if t.get("notes")]
    # clip ids were handed out for every track in order; map by name
    clip_of = {}
    j = 0
    for t in tracks:
        clip_of[t["name"]] = clip_ids[j]
        j += 1
    for t in midi_tracks:
        cid = clip_of[t["name"]]
        for (start_ticks, length_ticks, pitch, vel) in t["notes"]:
            notes.append(("midi.note_add", dict(clip=cid, pitch=pitch, start_ticks=start_ticks,
                                                 length_ticks=length_ticks, velocity=vel)))
    sc2 = os.path.join(BUILD, f"{tag}_notes.sc")
    io.open(sc2, "w", encoding="utf-8", newline="\n").write(
        "\n".join(c + " " + json.dumps(a) for c, a in notes) + "\n")
    raw = os.path.join(BUILD, f"{tag}_raw.wav")
    final = os.path.join(HERE, f"music_{tag.lower()}.scraft")
    rc, out, err = run_cli(["script", sc2, "--in", base, "--bounce", raw, "--save", final, "--keep-going"])
    if rc != 0 or err.strip():
        print(f"[{tag}] notes run rc={rc}\nstderr: {err.strip()[:2000]}")
    summary = None
    for line in out.splitlines():
        line = line.strip()
        if line.startswith("{") and '"lufs"' in line:
            summary = json.loads(line)
    print(f"[{tag}] {len(notes)} notes -> {raw}  summary={summary}  session={final}")
    return raw, summary


def fold_loop(raw_path, tag):
    sr, x = read_wav(raw_path)
    if sr != SR or x.shape[1] != 2:
        raise RuntimeError(f"[{tag}] unexpected wav format {sr} {x.shape}")
    if len(x) < LOOP_S:
        raise RuntimeError(f"[{tag}] bounce too short: {len(x)} < {LOOP_S}")
    main = x[:LOOP_S].copy()
    tail = x[LOOP_S:]
    if len(tail) > LOOP_S:
        tail = tail[:LOOP_S]
    main[: len(tail)] += tail
    main -= main.mean(axis=0, keepdims=True)
    pk = float(np.abs(main).max())
    # the maximizer ceiling is -0.8 dBFS; guard against inter-sample overs
    if pk > 0.985:
        main *= 0.985 / pk
    print(f"[{tag}] folded loop: {len(main) / SR:.3f}s  peak={20 * np.log10(np.abs(main).max() + 1e-12):.2f} dBFS  "
          f"rms={20 * np.log10(np.sqrt((main ** 2).mean()) + 1e-12):.2f} dBFS  tail={len(tail) / SR:.2f}s")
    return sr, main


def ffmpeg_exe():
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        return shutil.which("ffmpeg")


def encode(sr, x, out_mp3, kbps):
    wav = os.path.join(BUILD, os.path.basename(out_mp3).replace(".mp3", ".wav"))
    write_wav16(wav, sr, x)
    exe = ffmpeg_exe()
    if not exe:
        raise RuntimeError("ffmpeg not found (pip install imageio-ffmpeg)")
    r = subprocess.run([exe, "-y", "-hide_banner", "-loglevel", "error", "-i", wav, "-codec:a", "libmp3lame",
                        "-b:a", f"{kbps}k", "-ar", "48000", "-ac", "2", "-id3v2_version", "0",
                        "-metadata", "title=ROMPILIPOMPOM", "-metadata", "artist=SoundCraft", out_mp3],
                       capture_output=True, timeout=300)
    if r.returncode != 0:
        raise RuntimeError("ffmpeg failed: " + r.stderr.decode("utf-8", "replace")[:800])
    print(f"encoded {out_mp3}  {os.path.getsize(out_mp3) / 1024:.0f} KB")


def main():
    no_encode = "--no-encode" in sys.argv
    os.makedirs(BUILD, exist_ok=True)
    os.makedirs(OUT_DIR, exist_ok=True)

    tracks = main_tracks()
    total_notes = sum(len(t.get("notes") or []) for t in tracks)
    print(f"main session: {len(tracks)} tracks, {total_notes} notes, loop {LOOP_SECONDS:.3f}s, clip {CLIP_S / SR:.1f}s")
    raw, summ = build_session("main", tracks, MASTER_INSERTS_MAIN, aux_config_main())
    sr, loop = fold_loop(raw, "main")

    btracks = boost_tracks()
    btotal = sum(len(t.get("notes") or []) for t in btracks)
    print(f"boost session: {len(btracks)} tracks, {btotal} notes")
    braw, bsumm = build_session("boost", btracks, MASTER_INSERTS_BOOST, aux_config_boost())
    bsr, bloop = fold_loop(braw, "boost")

    if not no_encode:
        encode(sr, loop, os.path.join(OUT_DIR, "music_loop.mp3"), 160)
        encode(bsr, bloop, os.path.join(OUT_DIR, "music_boost.mp3"), 128)
    print("done.")


if __name__ == "__main__":
    main()
