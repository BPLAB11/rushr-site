"""Bande-son du réel SoundBox : trois mauvais sons, trois whooshs, et le bon sur la coupe.
sound-soundbox.py ev.json sortie.wav [musique.mp3 début] ; avec WAVE=1, écrit aussi soundbox-wave.js (formes d'onde affichées à l'écran)."""
import sys, os, json, wave, subprocess
import numpy as np
ev = json.load(open(sys.argv[1])); SR = 48000; D = 25; n = SR*D; B = ev['b']
rng = np.random.default_rng(5); fx = np.zeros((n, 2))
def put(t, x, g=1, pan=0):
    i = int(t*SR); x = x if x.ndim == 2 else np.stack([x*min(1, 1-pan), x*min(1, 1+pan)], 1); m = min(len(x), n-i); fx[i:i+m] += x[:m]*g
T = lambda d: np.arange(int(d*SR))/SR
def filt(x, lo, hi):
    f = np.fft.rfft(x); q = np.fft.rfftfreq(len(x), 1/SR)
    return np.fft.irfft(f/(1+(q/hi)**4)*((q/lo)**4/(1+(q/lo)**4)), len(x))
noise = lambda d: rng.standard_normal(int(d*SR)); norm = lambda x, g=.9: x/np.abs(x).max()*g
sweep = lambda f: np.sin(2*np.pi*np.cumsum(f)/SR)
def key(): t = T(.12); return filt(noise(.12), 2200, 9000)*np.exp(-t/.005)*.9 + np.sin(2*np.pi*(150+60*np.exp(-t/.01))*t)*np.exp(-t/.022)*.8
def tick(): t = T(.04); return np.sin(2*np.pi*2300*t)*np.exp(-t/.005)*.5
def popp(f): t = T(.09); return sweep(f*(1+.8*t/.09))*np.exp(-t/.025)*np.minimum(1, t/.002)*.6
def boom(d=.9): t = T(d); return np.sin(2*np.pi*(38*t+70*.06*(1-np.exp(-t/.06))))*np.exp(-t/.28)
def beep(f, d=.09): t = T(d); return np.sin(2*np.pi*f*t)*np.minimum(1, t/.003)*np.exp(-t/(d*.4))*.5
def whoosh(d, pk, lo, hi, w1, w2, sub=0):   # bruit dont la bande monte jusqu'à la crête puis redescend, de gauche à droite
    t = T(d); e = np.where(t < pk, (t/pk)**w1, np.exp(-(t-pk)/w2)); c = np.exp(-((t-pk)/(pk*.55))**2); fr = np.geomspace(lo, hi, 7); y = np.zeros(len(t))
    for i, f in enumerate(fr): y += filt(noise(d), f*.7, f*1.4)*np.exp(-((c*6-i)/1.7)**2)*(1+i*.22)
    y = norm(y*e); y += sub*np.sin(2*np.pi*np.cumsum(45+35*c)/SR)*e; y *= np.minimum(1, (d-t)/.08); p = np.clip((t-pk)/(pk*.8), -1, 1)*.55
    return norm(np.stack([y*np.sqrt((1-p)/2), y*np.sqrt((1+p)/2)], 1))
# mauvais sons
t = T(.62); boing = norm(sweep(170+130*np.sin(2*np.pi*9*t)*np.exp(-t/.25)+260*t)*np.exp(-t/.2) + .4*sweep(2*(170+130*np.sin(2*np.pi*9*t)*np.exp(-t/.25)+260*t))*np.exp(-t/.12))
t = T(.6); saw = lambda f: sum(np.sin(2*np.pi*f*k*t)/k for k in range(1, 14)); klax = norm(filt((saw(392)+saw(494)), 250, 3500)*np.minimum(1, t/.012)*np.minimum(1, (.6-t)/.05)*((t < .17)|(t > .24)))
def quack(d=.24):
    t = T(d); f = 330-190*(t/d)**.7; x = sum(np.sin(2*np.pi*k*np.cumsum(f)/SR)/k**.6 for k in range(1, 22)); return filt(x, 800, 1900)*np.minimum(1, t/.015)*np.minimum(1, (d-t)/.07)
canard = np.zeros(int(.62*SR)); q = quack(); canard[:len(q)] += q; canard[int(.32*SR):int(.32*SR)+len(q)] += q*.8; canard = norm(canard)
fast = whoosh(.55, .16, 900, 9000, 2, .07); air = whoosh(1, .5, 500, 3200, 1.2, .22); cine = whoosh(1.35, B, 120, 6500, 2.4, .24, .5)
imp = boom(); imp = norm(imp + filt(noise(.9), 300, 4000)*np.exp(-T(.9)/.06)*.6)
t = T(1); rise = norm(filt(noise(1), 800, 7000)*t**2); braam = norm(filt(sum(np.sin(2*np.pi*55*k*t)/k for k in range(1, 20)), 40, 900)*np.minimum(1, t/.05)*np.exp(-t/.5))
S = {'bad0': boing, 'bad1': klax, 'bad2': canard, 'fast': fast, 'air': air, 'cine': cine, 'imp': imp, 'clk': key(), 'rise': rise, 'braam': braam}
# 0-3 s : « Monte le son »
put(0, boom(), .9); put(0, key(), .8)
for i in range(15):
    if i in (3, 4, 5) or i > 8: put(.12+i*.11, popp(330*1.07**i), .6, (i % 3-1)*.6)
put(ev['q'], boom(), .8); put(ev['q'], key(), .8)
for i in range(3): put(ev['q']+.75+i*.3, tick(), .6)
# 3-6 s : trois mauvais sons, chrono
for i in range(11): put(ev['s2']+i*.25, tick(), .5, .4)
for x, s, g in zip(ev['bad'], (boing, klax, canard), (.95, .5, .8)): put(x-.22, popp(500), .5); put(x-.03, tick(), .8); put(x, s, g)
# 6-10 s : la bibliothèque
put(ev['s3'], boom(), 1); put(ev['s3'], cine[int(.3*SR):], .35)
for i in range(5): put(ev['s3']+B+i*B/2, popp(520*1.12**i), .8, i/5-.4)
beat = np.arange(ev['s3'], ev['tr'][0]-.05, B)   # pouls discret jusqu'aux essais
for i, x in enumerate(beat): put(x, boom(.35), .42); put(x+B/2, filt(noise(.05), 6000, 14000)*np.exp(-T(.05)/.012), .22)
put(ev['s4'], key(), .8)
for x in ev['key']: put(x, key(), .9)
# les trois whooshs : tout le reste se tait
put(ev['tr'][0], fast, .6); put(ev['tr'][1], air, .5); put(ev['tr'][2], cine, 1.15); put(ev['tr'][2]+B, imp, .75)
for x in ev['tr']: put(x-.02, tick(), .6)
put(ev['fav'], beep(1318, .3), .7); put(ev['fav']+.09, beep(1976, .45), .7)
# glisser, caler, monter
put(ev['s5'], key(), .7); put(ev['snap'], key(), 1); put(ev['snap'], cine, 1.2); put(ev['p'], imp, 1.1)
put(ev['s6']-.25, fast, .3); put(ev['s6'], boom(), .8); put(ev['s6']+B, key(), .8); put(ev['s6']+4*B, tick(), .8)
if len(sys.argv) > 3:
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', sys.argv[4], '-t', str(D), '-i', sys.argv[3], '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    m = np.zeros((n, 2)); r = np.frombuffer(raw, '<f4').reshape(-1, 2)[:n]; m[:len(r)] = r
    # avant le drop la musique reste un fond : ce sont les sons qui racontent
    t = np.arange(n)/SR; m *= (10**(np.interp(t, [0, 16.8, 17.4], [-2, -2, 0])/20))[:, None]
    x = m + fx*np.interp(t, [0, 17.9, 18.6], [.6, .6, .34])[:, None]
else: x = fx*.66
x = np.where(np.abs(x) > .7, np.sign(x)*(.7+.28*np.tanh((np.abs(x)-.7)/.28)), x)
x[:240] *= np.linspace(0, 1, 240)[:, None]; k = int(.35*SR); x[-k:] *= (np.linspace(1, 0, k)**1.5)[:, None]
w = wave.open(sys.argv[2], 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x*32767).astype('<i2').tobytes()); w.close()
if os.environ.get('WAVE'):
    mono = lambda y: y if y.ndim == 1 else np.abs(y).max(1)
    env = lambda y, c: [round(float(z), 3) for z in (lambda v: v/v.max())(np.array([np.sqrt((p**2).mean()) for p in np.array_split(mono(y), c)]))]
    v = np.array([np.sqrt((x[i:i+2400]**2).mean()) for i in range(0, n, 2400)]); v = np.clip(v/np.percentile(v, 96), .02, 1)
    open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'soundbox-wave.js'), 'w').write('window.WV='+json.dumps({'step': .05, 'mix': [round(float(z), 3) for z in v], 's': {a: env(b, 48) for a, b in S.items()}})+'\n')
