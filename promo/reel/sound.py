"""Bande-son du réel : bruitages synthétisés + musique (facultative).
python3 sound.py evenements.json sortie.wav [musique] [debut_en_s]"""
import sys, json, wave, subprocess
import numpy as np
ev = json.load(open(sys.argv[1])); W = {float(k): v for k, v in ev['w'].items()}; SR = 48000; D = 25; n = SR * D
rng = np.random.default_rng(3); fx = np.zeros((n, 2))
def put(t, x, g=1, pan=0):
    i = int(t * SR); m = min(len(x), n - i)
    if m > 0:
        fx[i:i+m, 0] += x[:m] * g * min(1, 1 - pan); fx[i:i+m, 1] += x[:m] * g * min(1, 1 + pan)
T = lambda d: np.arange(int(d * SR)) / SR
def filt(x, lo, hi):
    f = np.fft.rfft(x); q = np.fft.rfftfreq(len(x), 1 / SR)
    return np.fft.irfft(f / (1 + (q / hi) ** 4) * ((q / lo) ** 4 / (1 + (q / lo) ** 4)), len(x))
noise = lambda d: rng.standard_normal(int(d * SR))
def key():  # touche mécanique : clic aigu + fond de course
    t = T(.12); return filt(noise(.12), 2200, 9000)*np.exp(-t/.005)*.9 + np.sin(2*np.pi*(150+60*np.exp(-t/.01))*t)*np.exp(-t/.022)*.8
def tick(): t = T(.04); return np.sin(2*np.pi*2300*t)*np.exp(-t/.005)*.5
def whoosh(d, up=True):
    t = T(d)/d; x = noise(d); a = filt(x, 300, 1200); b = filt(x, 2000, 8000); m = t if up else 1-t
    return (a*(1-m)+b*m)*m**2*np.minimum(1, (1-t)/.03)*np.minimum(1, t/.02)
def boom(): t = T(.9); return np.sin(2*np.pi*(38*t + 70*.06*(1-np.exp(-t/.06))))*np.exp(-t/.28)
# accroche : tics de défilement qui s'emballent, puis les trois zooms
t0 = .1
while t0 < W[3.5]-.05: put(t0, tick(), .3, rng.uniform(-.4, .4)); t0 += max(.035, .2 - .05*t0)
put(0, boom(), .6); put(W[2.5], boom(), .6)
for z in (3.5, 4, 4.5): put(W[z], boom(), .55); put(W[z], key(), .6)
put(W[5]-.5, whoosh(.5), .45); put(W[5], boom(), .8); put(W[5.6], whoosh(.4, False), .35)
put(W[7], key(), 1); put(W[7.4], whoosh(.5), .3)
for x in (9, 9.5, 10, 10.5): put(W[x], whoosh(.18, False), .35)
for x in ev['sel']: put(x, tick(), .55 if x < 11.28 else .4)
for x in ev['tags']: put(x, key(), 1.1)
put(W[17.25], whoosh(.35, False), .35); put(W[18.25], key(), 1.2); put(W[18.25]+.05, whoosh(W[18.75]-W[18.25]-.05), .4)
for i in range(9): put(W[19]+i*ev['beat']/4, tick(), .45, -.4+.1*i)
put(W[21.25]-.4, whoosh(.4), .4); put(W[22.75], key(), .9)
if len(sys.argv) > 3:
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', sys.argv[4], '-t', str(D), '-i', sys.argv[3], '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    m = np.zeros((n, 2)); r = np.frombuffer(raw, '<f4').reshape(-1, 2)[:n]; m[:len(r)] = r
    # l'intro est très basse : relevée, puis ramenée à 0 dB avant le drop pour garder son impact
    t = np.arange(n)/SR; m *= (10 ** (np.interp(t, [0, 3.4, 3.8, 6.8, 7.6, 9.4, 10.9], [8, 8, 2, 2, 7, 7, 0])/20))[:, None]
    x = m*1.0 + fx*.32*np.interp(t, [0, 11.2, 11.3], [.8, .8, 1])[:, None]
else: x = fx*.6
x = np.where(np.abs(x) > .7, np.sign(x)*(.7+.28*np.tanh((np.abs(x)-.7)/.28)), x)
x[:240] *= np.linspace(0, 1, 240)[:, None]; k = int(.35*SR); x[-k:] *= (np.linspace(1, 0, k)**1.5)[:, None]
w = wave.open(sys.argv[2], 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x*32767).astype('<i2').tobytes()); w.close()
