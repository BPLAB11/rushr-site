"""Bande-son du réel SoundBox « Chaque pack a sa disquette » : un son par pack, le clac, l'édition, l'atelier.
sound-soundbox2.py ev.json sortie.wav [musique.mp3 début] ; avec WAVE=1, écrit aussi soundbox2-wave.js (formes d'onde affichées à l'écran)."""
import sys, os, json, wave, subprocess
import numpy as np
ev = json.load(open(sys.argv[1])); SR = 48000; D = 27; n = SR*D; B = ev['b']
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
# un son par univers
def chirps(d, ts, f0, f1, dec=.03):
    x = np.zeros(int(d*SR))
    for a, f in zip(ts, rng.uniform(f0, f1, len(ts))):
        t = T(.12); c = sweep(f*(1+2.2*t/.12))*np.exp(-t/dec)*np.minimum(1, t/.003); i = int(a*SR); m = min(len(c), len(x)-i); x[i:i+m] += c[:m]*rng.uniform(.5, 1)
    return x
def crackle(d, n0, a0, a1, lo=1500):
    x = np.zeros(int(d*SR))
    for a in rng.uniform(a0, a1, n0): c = filt(noise(.03), lo, 12000)*np.exp(-T(.03)/.002)*rng.uniform(.3, 1.4); i = int(a*SR); m = min(len(c), len(x)-i); x[i:i+m] += c[:m]
    return x
fade = lambda d, k=.05: np.minimum(1, (d-T(d))/k)
t = T(1.4); roll = 1+.6*np.interp(t, np.linspace(0, 1.4, 24), rng.uniform(-1, 1, 24))   # tonnerre : claquement puis roulement
thun = norm(filt(noise(1.4), 400, 9000)*np.exp(-t/.05)*1.2 + crackle(1.4, 30, 0, .22, 900)*.7 + filt(noise(1.4), 30, 260)*np.exp(-t/.5)*roll*1.3)*fade(1.4, .3)
t = T(.75); fw = norm(sweep(900+2600*np.minimum(1, t/.13))*np.exp(-((t-.07)/.045)**2)*.3 + np.where(t > .14, 1, 0)*(np.sin(2*np.pi*62*t)*np.exp(-np.maximum(0, t-.14)/.1)*1.2 + filt(noise(.75), 200, 5000)*np.exp(-np.maximum(0, t-.14)/.05)) + crackle(.75, 45, .24, .7)*.6)
t = T(.5); gun = norm(filt(noise(.5), 1400, 8000)*np.minimum(1, t/.015)*(1+.35*np.sin(2*np.pi*23*t))*np.exp(-np.maximum(0, t-.28)/.07) + chirps(.5, np.sort(rng.uniform(.05, .38, 14)), 500, 1500, .015)*.5)
t = T(.7); crowd = np.zeros(len(t))   # foule : beaucoup de voix désaccordées, voyelle ouverte, et sifflets
for f in rng.uniform(140, 420, 34): v = f*(1+.12*np.minimum(1, t/.25)+.012*np.sin(2*np.pi*rng.uniform(4, 7)*t+rng.uniform(0, 6))); ph = 2*np.pi*np.cumsum(v)/SR; crowd += sum(np.sin(k*ph+rng.uniform(0, 6))/k for k in range(1, 9))*rng.uniform(.4, 1)
crowd = norm(norm(filt(crowd, 550, 1500)) + norm(filt(noise(.7), 700, 4000))*.35 + sweep(2300+500*np.sin(2*np.pi*3*t))*np.where(t > .15, .12, 0))*np.minimum(1, t/.06)*fade(.7, .25)
comp = np.zeros(int(.5*SR))
for a in (0, .075, .13, .215, .28): k_ = key(); i = int(a*SR); comp[i:i+len(k_)] += k_*rng.uniform(.7, 1)
comp = norm(comp)
def moteur(d, f0, f1): t = T(d); f = np.interp(t, [0, d*.45, d], [f0, f1, f1*.7]); ph = np.cumsum(f)/SR; return norm(filt(((ph % 1)-.5)*(1+.5*np.sin(np.pi*ph)) + noise(d)*.35*(ph % 1 < .25), 45, 1800))*np.minimum(1, t/.02)*fade(d, .12)
eng = moteur(.95, 48, 135); eng_s = moteur(.5, 60, 150)
t = T(.6); kn = norm(sum(np.sin(2*np.pi*f*t)*np.exp(-t/d_)*g for f, d_, g in ((3170, .2, 1), (4310, .16, .8), (5870, .12, .6), (7450, .08, .5))) *np.minimum(1, t/.06) + filt(noise(.6), 3500, 12000)*np.exp(-((t-.07)/.05)**2)*1.1)
t = T(.6); mm = norm(filt(((np.cumsum(np.interp(t, [0, .16, .3, .45], [180, 620, 240, 520]))/SR % 1)-.5), 300, 5000)*np.where(t < .42, .5, 0))
for a, f in ((.0, 410), (.17, 560), (.3, 350), (.43, 240)): u = T(.15); c = (sum(np.sin(2*np.pi*f*h*u)*np.exp(-u/.035)/h**.5 for h in (1, 2.76, 5.4)) + filt(noise(.15), 1500, 8000)*np.exp(-u/.008)*2); i = int(a*SR); mm[i:i+len(c)] += c*.45
mm = norm(mm)
shut = np.zeros(int(.3*SR)); c = filt(noise(.05), 1200, 9000)*np.exp(-T(.05)/.006); shut[:len(c)] += c; i = int(.09*SR); shut[i:i+len(c)] += c*.8; shut = norm(shut)
cine = whoosh(1.35, B, 120, 6500, 2.4, .24, .5); fast = whoosh(.55, .16, 900, 9000, 2, .07)
imp = boom(); imp = norm(imp + filt(noise(.9), 300, 4000)*np.exp(-T(.9)/.06)*.6)
def verb(x, d, mixv):   # réverbération : convolution avec un bruit qui décroît
    y = x if x.ndim == 2 else np.stack([x, x], 1); L = len(y)+int(d*SR); o = np.zeros((L, 2))
    for c in (0, 1): ir = filt(noise(d), 250, 6000)*np.exp(-T(d)/(d/5)); f = np.fft.irfft(np.fft.rfft(y[:, c], 2*L)*np.fft.rfft(ir, 2*L))[:L]; o[:, c] = f/np.abs(f).max()*np.abs(y[:, c]).max()*mixv
    o[:len(y)] += y; return norm(o)
clac = norm(filt(noise(.16), 900, 9000)*np.exp(-T(.16)/.008) + np.sin(2*np.pi*210*T(.16))*np.exp(-T(.16)/.03)*.9)
clac2 = np.zeros(int(.3*SR)); clac2[:len(clac)] += clac; i = int(.07*SR); clac2[i:i+len(clac)] += clac*.7
# atelier : le son se construit node après node
t = T(1.1); bruit = norm(noise(1.1))*.8; filtre = whoosh(1.1, B, 200, 5000, 2, .22); wet = verb(thun, .9, .9)[:int(1.1*SR)]
fin = filtre.copy(); fin += wet[:len(fin)]*.55; fin = norm(fin); fin2 = verb(fin, .8, .3)
S = {'thun': thun, 'eng': eng, 'cine': cine, 'imp': imp, 'noise': bruit, 'filt': filtre, 'wet': wet, 'mixs': fin, 'cine2': fin2[:int(1.4*SR)]}
# 0-3 s : la disquette tombe
put(0, fast, .4); put(ev['hit'], boom(), 1); put(ev['hit'], clac, .9); put(ev['hit'], thun, .8); put(ev['hit']+B, key(), .9); put(ev['p']-16.5*B, whoosh(.5, .15, 500, 6000, 1.5, .1), .55); put(ev['p']-14*B, whoosh(.5, .15, 500, 6000, 1.5, .1), .55)
# défilé : un univers par temps
for i, (x, g) in enumerate(zip((thun, fw, gun, crowd, comp, eng_s, kn, mm, shut, cine), (1.1, 1.1, .8, .9, 1, 1, .8, .9, 1, 1))): put(ev['s2']+i*B, x, g, (-.25, .25)[i % 2]); put(ev['s2']+i*B, boom(.4), .4)
# installation
put(ev['s3']+.1, whoosh(ev['p']-ev['s3']-.1, ev['p']-ev['s3']-.12, 200, 5000, 2.2, .02), .6); put(ev['p'], clac2, 1.6); put(ev['p'], boom(), 1); put(ev['p']+2*B, beep(988, .25), .6); put(ev['p']+2*B+.08, beep(1480, .4), .6)
for i in range(6): put(ev['p']+3*B+i*B/2, tick(), .8, i/6-.4)
# dossiers importés
put(ev['p']+4*B, boom(), .6); put(ev['p']+4.2*B, whoosh(ev['imp']-ev['p']-4.2*B, .6, 250, 4000, 1.6, .12), .45); put(ev['imp'], boom(), .8); put(ev['imp'], key(), 1)
for i in range(3): put(ev['imp']+(1+i)*B/2, clac2, .9, (i-1)*.4)
# édition
put(ev['s4'], boom(), .7); put(ev['p']+11.5*B, key(), 1.2); put(ev['p']+11.5*B, cine[int(.2*SR):int(.7*SR)], .4); put(ev['p']+12.3*B, tick(), 1.2); put(ev['p']+13*B, shut, 1); put(ev['p']+14*B, key(), .9)
dry = {'thun': thun, 'eng': eng, 'cine': verb(cine, 1.2, .8), 'imp': verb(imp, 1.4, .8)}
for k, x in ev['clips']: put(x, dry[k], {'eng': .75, 'thun': .9, 'cine': 1, 'imp': 1.1}[k])
put(ev['play'], tick(), 1)
# atelier
put(ev['s5'], boom(), .8); put(ev['s5'], key(), 1)
for x in ev['node']: put(x, beep(520, .1), .7); put(x, key(), .7)
for x in ev['link']: put(x+.12, clac, .6)
put(ev['node'][0], bruit[:int(.3*SR)]*np.linspace(1, 0, int(.3*SR)), .35); put(ev['node'][1]+.05, fast, .5); put(ev['node'][2], thun[:int(.4*SR)], .7)
put(ev['hear'], fin2, 1.4); put(ev['send'], key(), 1); put(ev['send']+.05, fast, .5)
put(ev['s6'], boom(), 1); put(ev['s6'], clac2, .8)
for i in range(10): put(ev['s6']+i*.05, clac, .3, i/10-.5)
put(ev['s6']+B, key(), .8); put(ev['s6']+3*B, tick(), .8)
if len(sys.argv) > 3:
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', sys.argv[4], '-t', str(D), '-i', sys.argv[3], '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    m = np.zeros((n, 2)); r = np.frombuffer(raw, '<f4').reshape(-1, 2)[:n]; m[:len(r)] = r
    # avant le drop la musique reste un fond : ce sont les sons qui racontent
    t = np.arange(n)/SR; m *= (10**(np.interp(t, [0, 7.8, 8.45], [1, 1, 0])/20))[:, None]
    x = m + fx*np.interp(t, [0, 8.9, 9.6], [.6, .6, .46])[:, None]
else: x = fx*.66
x = np.where(np.abs(x) > .7, np.sign(x)*(.7+.28*np.tanh((np.abs(x)-.7)/.28)), x)
x[:240] *= np.linspace(0, 1, 240)[:, None]; k = int(.35*SR); x[-k:] *= (np.linspace(1, 0, k)**1.5)[:, None]
w = wave.open(sys.argv[2], 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x*32767).astype('<i2').tobytes()); w.close()
if os.environ.get('WAVE'):
    mono = lambda y: y if y.ndim == 1 else np.abs(y).max(1)
    env = lambda y, c: [round(float(z), 3) for z in (lambda v: v/v.max())(np.array([np.sqrt((p**2).mean()) for p in np.array_split(mono(y), c)]))]
    v = np.array([np.sqrt((x[i:i+2400]**2).mean()) for i in range(0, n, 2400)]); v = np.clip(v/np.percentile(v, 96), .02, 1)
    open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'soundbox2-wave.js'), 'w').write('window.WV='+json.dumps({'step': .05, 'mix': [round(float(z), 3) for z in v], 's': {a: env(b, 48) for a, b in S.items()}})+'\n')
