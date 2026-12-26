"""Bande-son de la story : mêmes bruitages que sound.py, calés sur story.html."""
import sys, json, wave, subprocess
import numpy as np
ev = json.load(open(sys.argv[1])); SR = 48000; D = 12; n = SR * D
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
put(0, boom(), .7); put(0, key(), .5); put(1.7, boom(), .7); put(1.7, key(), .6)
put(ev['drop']-.9, whoosh(.9), .55); put(ev['drop'], boom(), 1); put(ev['drop'], key(), .8)
for i in range(3): put(ev['c2']+i*ev['b']/2, key(), .8)
put(ev['c3']-.3, whoosh(.3), .4); put(ev['c3'], boom(), .7); put(ev['c3']+ev['b'], tick(), .5); put(ev['c3']+2*ev['b'], tick(), .5)
if len(sys.argv) > 3:
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', sys.argv[4], '-t', str(D), '-i', sys.argv[3], '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    m = np.zeros((n, 2)); r = np.frombuffer(raw, '<f4').reshape(-1, 2)[:n]; m[:len(r)] = r
    # l'intro est très basse : relevée, puis ramenée à 0 dB avant le drop pour garder son impact
    t = np.arange(n)/SR; m *= (10 ** (np.interp(t, [0, 3.2, 4.3], [8, 8, 0])/20))[:, None]
    x = m*1.0 + fx*.32*np.interp(t, [0, 4.4, 4.5], [.8, .8, 1])[:, None]
else: x = fx*.6
x = np.where(np.abs(x) > .7, np.sign(x)*(.7+.28*np.tanh((np.abs(x)-.7)/.28)), x)
x[:240] *= np.linspace(0, 1, 240)[:, None]; k = int(.35*SR); x[-k:] *= (np.linspace(1, 0, k)**1.5)[:, None]
w = wave.open(sys.argv[2], 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x*32767).astype('<i2').tobytes()); w.close()
