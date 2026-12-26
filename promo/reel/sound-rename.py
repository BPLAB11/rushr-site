"""Bande-son de la réel RENAME : mêmes bruitages que sound.py, calés sur rename.html."""
import sys, json, wave, subprocess
import numpy as np
ev = json.load(open(sys.argv[1])); SR = 48000; D = 22; n = SR * D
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
def beep(f, d=.09): t = T(d); return np.sin(2*np.pi*f*t)*np.minimum(1, t/.003)*np.minimum(1, (d-t)/.02)*.5
B = ev['b']
put(0, boom(), .7); put(.9, beep(150, .16), .8); put(.9, key(), .5)              # « C'est quoi ? »
for i in range(26): put(ev['ta']+i*.034, tick(), .35, (-1)**i*.4)                # la liste se remplit
put(ev['ta']+.12, key(), .7); put(ev['tb'], boom(), .7); put(ev['tb'], key(), .8)
put(ev['tw']-.2, whoosh(.35), .5)
for x in ev['type']: put(x, key(), .55+.2*rng.random(), .3*rng.random()-.15)     # frappe au clavier
put(ev['drop']-.55, whoosh(.5), .5); put(ev['drop'], boom(), 1); put(ev['drop'], key(), 1); put(ev['drop'], beep(1760, .3), .3)
for i in range(30): put(ev['drop']+i*.015, tick(), .3, i/30-.5)                  # tout se renomme
put(ev['c0'], boom(), .6)
for i in range(6): put(ev['x']+2*i*B, boom(), .55); put(ev['x']+2*i*B, key(), .8); put(ev['x']+(2*i+1)*B - B/2, tick(), .8)
put(ev['v'], boom(), .7); put(ev['v']+2*B, whoosh(.3, False), .5); put(ev['v']+2*B, key(), .8)
put(ev['e']-.3, whoosh(.3), .4); put(ev['e'], boom(), .9); put(ev['e']+2*B, key(), .9); put(ev['e']+4*B, tick(), .6)
if len(sys.argv) > 3:
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', sys.argv[4], '-t', str(D), '-i', sys.argv[3], '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    m = np.zeros((n, 2)); r = np.frombuffer(raw, '<f4').reshape(-1, 2)[:n]; m[:len(r)] = r
    # l'intro est très basse : relevée, puis ramenée à 0 dB avant le drop pour garder son impact
    t = np.arange(n)/SR; m *= (10 ** (np.interp(t, [0, 5.9, 7.1], [6, 6, 0])/20))[:, None]
    x = m*1.0 + fx*.32*np.interp(t, [0, 7.18, 7.28], [.8, .8, 1])[:, None]
else: x = fx*.6
x = np.where(np.abs(x) > .7, np.sign(x)*(.7+.28*np.tanh((np.abs(x)-.7)/.28)), x)
x[:240] *= np.linspace(0, 1, 240)[:, None]; k = int(.35*SR); x[-k:] *= (np.linspace(1, 0, k)**1.5)[:, None]
w = wave.open(sys.argv[2], 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x*32767).astype('<i2').tobytes()); w.close()
