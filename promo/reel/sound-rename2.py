"""Bande-son de la réel RENAME « ça te parle ? » : mêmes bruitages que sound.py, calés sur rename2.html."""
import sys, json, wave, subprocess
import numpy as np
ev = json.load(open(sys.argv[1])); SR = 48000; D = 25; n = SR * D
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
for i, x in enumerate(ev['w1']): put(x, boom(), .7 if i in (0, 3) else .4); put(x, key(), .9)     # IMG_0097, 98, 99...
for i in range(34): put(3*(i/34)**1.6, tick(), .28, (-1)**i*.5)                                  # le dossier défile
put(ev['s2'], whoosh(.3, False), .4); put(ev['s2']+.45, boom(), .6)
for x in ev['man']:                                                                             # à la main, un par un
    put(x-.12, tick(), .9)
    for i in range(9): put(x+i*.052, key(), .4+.2*rng.random(), .2)
put(ev['drop']-.5, whoosh(.5), .5); put(ev['drop'], boom(), 1); put(ev['drop'], key(), .9); put(ev['drop']+2*B, boom(), .6)
put(ev['dz'], boom(), .7); put(ev['dz'], key(), 1)
for i in range(6): put(ev['dz']+i*.05, tick(), .5, i/6-.4)
put(ev['ch'], key(), .9); put(ev['s4'], boom(), .6); put(ev['s4']+B, tick(), .7)
for x in ev['type']: put(x, key(), .5+.2*rng.random(), .3*rng.random()-.15)
put(ev['tn'], key(), .9); put(ev['tn'], beep(880, .12), .3)
put(ev['go'], boom(), .9); put(ev['go'], key(), 1); put(ev['go'], beep(1760, .3), .35)
put(ev['s5'], boom(), .7); put(ev['s5'], beep(150, .16), .6)
put(ev['un'], key(), 1); put(ev['un'], whoosh(.45, False), .5); put(ev['un'], boom(), .5)
for i in range(6): put(ev['un']+i*.07, tick(), .7, .4-i/6)
put(ev['s6']-.3, whoosh(.3), .4); put(ev['s6'], boom(), 1); put(ev['s6']+2*B, key(), .9); put(ev['s6']+4*B, tick(), .7)
if len(sys.argv) > 3:
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', sys.argv[4], '-t', str(D), '-i', sys.argv[3], '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    m = np.zeros((n, 2)); r = np.frombuffer(raw, '<f4').reshape(-1, 2)[:n]; m[:len(r)] = r
    # l'intro est très basse : relevée, puis ramenée à 0 dB avant le drop pour garder son impact
    t = np.arange(n)/SR; m *= (10 ** (np.interp(t, [0, 4.7, 5.8], [6, 6, 0])/20))[:, None]
    x = m*1.0 + fx*.32*np.interp(t, [0, 5.9, 6], [.8, .8, 1])[:, None]
else: x = fx*.6
x = np.where(np.abs(x) > .7, np.sign(x)*(.7+.28*np.tanh((np.abs(x)-.7)/.28)), x)
x[:240] *= np.linspace(0, 1, 240)[:, None]; k = int(.35*SR); x[-k:] *= (np.linspace(1, 0, k)**1.5)[:, None]
w = wave.open(sys.argv[2], 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x*32767).astype('<i2').tobytes()); w.close()
