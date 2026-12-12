# Σύνθεση πρωτότυπης ιαπωνικής μουσικής υπόκρουσης για το Τίτσου (χωρίς πνευματικά δικαιώματα τρίτων).
# Κλίμακα «in» στο D (D Eb G A Bb), koto (προσθετική σύνθεση), χαμηλό drone, καμπανάκια, reverb.
# Βγαίνει λούπα χωρίς «ραφή»: η ουρά του reverb επιστρέφει στην αρχή.
import numpy as np
from scipy.signal import fftconvolve, lfilter
import wave, sys

SR = 44100
BPM = 66
BEAT = 60 / BPM            # ένα χτύπημα
BARS = 32                  # 32 μέτρα των 4/4 ≈ 116"
L = int(SR * BARS * 4 * BEAT)
rng = np.random.default_rng(7)

def hz(n): return 440 * 2 ** ((n - 69) / 12)
# «in» κλίμακα στο D: D Eb G A Bb (MIDI)
SCALE = [50, 51, 55, 57, 58, 62, 63, 67, 69, 70, 74, 75, 79]

out = np.zeros((L + SR * 6, 2))

def add(sig, t, pan=0.0):
    i = int(t * SR)
    n = min(len(sig), len(out) - i)
    if n <= 0: return
    l, r = np.sqrt(0.5 * (1 - pan)), np.sqrt(0.5 * (1 + pan))
    out[i:i + n, 0] += sig[:n] * l
    out[i:i + n, 1] += sig[:n] * r

def koto(f, dur=3.2, vel=0.5):
    t = np.arange(int(dur * SR)) / SR
    s = np.zeros_like(t)
    for k, a in [(1, 1), (2, .55), (3, .32), (4, .2), (5, .12), (6, .07), (8, .04)]:
        s += a * np.sin(2 * np.pi * f * k * t * (1 + 0.0007 * k)) * np.exp(-t * (1.6 + 1.4 * k))
    att = np.minimum(1, t / 0.012)
    nz = lfilter([0.12], [1, -0.88], rng.standard_normal(len(t)))   # φιλτραρισμένος θόρυβος (όχι «κλικ»)
    s += 0.05 * nz * np.exp(-t * 60)                                 # απαλό «τσίμπημα» της χορδής
    return vel * s * att

def drone(f, dur):
    t = np.arange(int(dur * SR)) / SR
    env = np.minimum(1, t / 3) * np.minimum(1, (dur - t) / 3)
    lfo = 1 + 0.25 * np.sin(2 * np.pi * 0.07 * t)
    s = (np.sin(2 * np.pi * f * t) + 0.35 * np.sin(2 * np.pi * f * 2.002 * t) + 0.15 * np.sin(2 * np.pi * f * 3 * t))
    return 0.11 * s * env * lfo

def chime(f):
    t = np.arange(int(4 * SR)) / SR
    s = sum(a * np.sin(2 * np.pi * f * k * t) * np.exp(-t * d) for k, a, d in [(1, 1, 1.1), (2.76, .5, 2.2), (5.4, .25, 4)])
    return 0.06 * s * np.minimum(1, t / 0.002)

# --- δομή: 4 ενότητες των 8 μέτρων (Α Β Α' Γ) ---
motifs = [
    [(0, 4), (2, 3), (3, 4), (4, 6), (6, 5), (8, 4), (10, 3), (12, 2)],      # Α
    [(0, 5), (1, 6), (2, 5), (4, 7), (6, 6), (8, 5), (11, 4), (12, 3)],      # Β
]
def phrase(start_beat, motif, shift=0, vel=0.5):
    for (b, deg) in motif:
        d = max(0, min(len(SCALE) - 1, deg + shift))
        t = (start_beat + b * 0.5) * BEAT + rng.normal(0, 0.008)      # μικρή ανθρώπινη απόκλιση
        add(koto(hz(SCALE[d]), vel=vel * rng.uniform(.8, 1.05)), t, pan=rng.uniform(-.4, .4))

for bar in range(BARS):
    sec = bar // 8
    sb = bar * 4
    if bar % 2 == 0:
        m = motifs[0] if sec in (0, 2) else motifs[1]
        phrase(sb, m, shift=[0, 0, 1, -1][sec] if bar % 4 else 0, vel=.42 if sec == 0 else .5)
    else:
        # απάντηση: λίγες αραιές νότες, χαμηλότερα
        for b in sorted(rng.choice(8, size=3, replace=False)):
            add(koto(hz(SCALE[rng.integers(0, 6)]), vel=.3), (sb + b * 0.5) * BEAT, pan=rng.uniform(-.6, .6))
    # μπάσο κάθε μέτρο (D ή A)
    add(koto(hz(38 if (bar % 4) < 3 else 45), dur=4, vel=.45), sb * BEAT, pan=-.1)
    if sec == 3 and bar % 2 == 0:
        add(chime(hz(SCALE[rng.integers(8, 13)] + 12)), (sb + 2) * BEAT, pan=rng.uniform(-.7, .7))

# drone σε όλη τη διάρκεια (D2 + A2), ως συνεχής λούπα
add(drone(hz(38), L / SR + 6), 0, pan=-.2)
add(drone(hz(45), L / SR + 6) * .6, 0, pan=.2)

# reverb: συνθετική απόκριση αίθουσας
ir_t = np.arange(int(2.6 * SR)) / SR
ir = lfilter([0.3], [1, -0.7], rng.standard_normal((len(ir_t), 2)), axis=0) * np.exp(-ir_t * 2.4)[:, None]
ir[:int(.02 * SR)] = 0
wet = np.stack([fftconvolve(out[:, c], ir[:, c])[:len(out)] for c in range(2)], 1)
mix = out + 0.06 * wet / np.abs(ir).sum(0).max() * 40

# λούπα: ό,τι περισσεύει μετά το L ξαναμπαίνει στην αρχή
loop = mix[:L].copy()
tail = mix[L:]
loop[:len(tail)] += tail
loop /= np.abs(loop).max() / 0.8
pcm = (loop * 32767).astype(np.int16)
with wave.open(sys.argv[1], 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
print('seconds', round(L / SR, 1))
