"""Bande-son du réel, entièrement synthétisée (aucun échantillon : libre de droits). 120 BPM."""
import sys, json, wave
import numpy as np
ev = json.load(open(sys.argv[1])); SR = 48000; D = 25; n = SR * D
rng = np.random.default_rng(3); mus = np.zeros((n, 2)); fx = np.zeros((n, 2)); duck = np.ones(n)
def put(b, t, x, g=1, pan=0):
    i = int(t * SR); m = min(len(x), n - i)
    if m > 0:
        b[i:i+m, 0] += x[:m] * g * min(1, 1 - pan); b[i:i+m, 1] += x[:m] * g * min(1, 1 + pan)
T = lambda d: np.arange(int(d * SR)) / SR
def filt(x, lo, hi):
    f = np.fft.rfft(x); q = np.fft.rfftfreq(len(x), 1 / SR)
    return np.fft.irfft(f / (1 + (q / hi) ** 4) * (1 if lo <= 0 else (q / lo) ** 4 / (1 + (q / lo) ** 4)), len(x))
noise = lambda d: rng.standard_normal(int(d * SR))
def kick():
    t = T(.32); return np.sin(2*np.pi*(48*t + 110*.035*(1-np.exp(-t/.035)))) * np.exp(-t/.11) + filt(noise(.32), 1500, 6000)*np.exp(-t/.004)*.25
def clap():
    t = T(.22); e = sum(np.where(t >= o, np.exp(-(t-o)/.012), 0) for o in (0, .011, .022)) + np.where(t > .03, np.exp(-(t-.03)/.055), 0)
    return filt(noise(.22), 900, 5000) * e * .5
def hat(d): return filt(noise(.12), 7000, 15000) * np.exp(-T(.12)/d)
def bass(f, d):
    t = T(d); s = sum(np.sin(2*np.pi*f*k*t)/k*np.exp(-t*k*3) for k in range(1, 9)); return s*np.minimum(1, t/.004)*np.minimum(1, (d-t)/.02)
def stab(fs, d=.5):
    t = T(d); s = sum(np.sin(2*np.pi*f*k*t*(1+dt))/k*np.exp(-t*(5+k*3)) for f in fs for k in range(1, 7) for dt in (-.002, .002)); return s*np.minimum(1, t/.003)/len(fs)
def key(big=1):  # touche mécanique : clic aigu + fond de course
    t = T(.12); return filt(noise(.12), 2200, 9000)*np.exp(-t/.005)*.9 + np.sin(2*np.pi*(150+60*np.exp(-t/.01))*t)*np.exp(-t/.022)*.8*big
def tick(): t = T(.04); return np.sin(2*np.pi*2300*t)*np.exp(-t/.005)*.5
def whoosh(d, up=True):
    t = T(d)/d; x = noise(d); a = filt(x, 300, 1200); b = filt(x, 2000, 8000); m = t if up else 1-t
    return (a*(1-m)+b*m)*(m**2 if up else m**2)*np.minimum(1, (1-t)/.03)
def boom():
    t = T(.9); return np.sin(2*np.pi*(38*t + 70*.06*(1-np.exp(-t/.06))))*np.exp(-t/.28)
def pling(f):
    t = T(.5); return (np.sin(2*np.pi*f*t)+.4*np.sin(2*np.pi*2.01*f*t))*np.exp(-t/.12)*np.minimum(1, t/.002)
K, C, Hs, Ho = kick(), clap(), hat(.018), hat(.05)
# 0-5 s : tension, un pouls sourd et des tics de défilement qui s'emballent
for b in np.arange(0, 3.5, .5): put(mus, b, filt(K, 0, 500), .7)
for b in np.arange(0, 5, .25): put(mus, b, bass(41.2, .22), .22)
t0 = .1
while t0 < 3.45: put(fx, t0, tick(), .3, rng.uniform(-.4, .4)); t0 += max(.035, .2 - .055*t0)
put(fx, 2.5, boom(), .7); put(fx, 0, boom(), .7)
for z in (3.5, 4, 4.5): put(fx, z, boom(), .6); put(fx, z, key(), .7)
put(fx, 4.1, whoosh(.9), .5)
# 5-25 s : rythme plein
root = [55, 55, 43.65, 49]
ch = [(220, 261.6, 329.6), (220, 261.6, 329.6), (174.6, 220, 261.6), (196, 246.9, 293.7)]
for i, b in enumerate(np.arange(5, 24.5, .5)):
    bar = int((b-5)//2) % 4
    if 17 <= b < 17.5 or b == 19.5: continue   # respiration avant le clic, puis avant la fin
    put(mus, b, K, .95); s = int(b*SR); m = int(.22*SR); m = min(m, n-s); duck[s:s+m] = np.minimum(duck[s:s+m], .35+.65*np.arange(m)/m)
    if i % 2: put(mus, b, C, .55)
    put(mus, b+.25, Ho, .3, .15)
    if b >= 9:
        for q in (.125, .375): put(mus, b+q, Hs, .2, -.2)
bm = np.zeros((n, 2))
for b in np.arange(5, 24.5, .25):
    if 17 <= b < 17.5 or 19.5 <= b < 20: continue
    r = root[int((b-5)//2) % 4]; put(bm, b, bass(r*(2 if int(b*4) % 8 in (3, 6) else 1), .23), .42)
for b in np.arange(5, 24, 2):
    if b == 17: continue
    c = ch[int((b-5)//2) % 4]
    for o in (0, .75, 1.25): put(bm, b+o, stab(c), .3 if b < 20 else .38, .2 if o else -.2)
mus += bm * duck[:, None]
# effets calés sur l'image
put(fx, 5, boom(), .9); put(fx, 5.55, whoosh(.4, False), .4); put(fx, 7, key(), 1); put(fx, 7.35, whoosh(.5), .35)
for x in (9, 9.5, 10, 10.5): put(fx, x, whoosh(.18, False), .4)
for x in ev['sel']: put(fx, x, tick(), .45)
for i, x in enumerate(ev['tags']): put(fx, x, key(), 1.25); put(fx, x+.01, pling([659.3, 784, 880, 987.8, 440, 880, 987.8, 1174.7, 1318.5][i]), .28)
put(fx, 16, whoosh(.35, False), .4); put(fx, 17, key(), 1.3); put(fx, 17.08, whoosh(.42), .55); put(fx, 17.5, boom(), .9)
for i in range(9): put(fx, 17.75+i*.125, pling([440, 523.3, 587.3, 659.3, 784, 880, 1046.5, 1174.7, 1318.5][i]), .2, -.4+.1*i); put(fx, 17.75+i*.125, tick(), .3)
put(fx, 19.5, whoosh(.5), .5); put(fx, 20, boom(), 1); put(fx, 21, key(), .9)
put(mus, 24.5, stab((110, 220, 261.6, 329.6), .5), .6); put(fx, 24.5, boom(), .4)
x = np.tanh((mus*.55 + fx*.6)*1.1); x[-2400:] *= np.linspace(1, 0, 2400)[:, None]
w = wave.open(sys.argv[2], 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x/np.abs(x).max()*.95*32767).astype('<i2').tobytes()); w.close()
