"""Forme d'onde de l'extrait pour story.html : python3 story-wave.py musique.mp3 24.78 > story-wave.js"""
import sys, json, subprocess
import numpy as np
SR = 22050; S = .075; D = 16
x = np.frombuffer(subprocess.run(['ffmpeg','-v','error','-ss',sys.argv[2],'-t',str(D),'-i',sys.argv[1],'-ac','1','-ar',str(SR),'-f','f32le','-'],capture_output=True,check=True).stdout,'<f4')
f = np.fft.rfft(x); q = np.fft.rfftfreq(len(x), 1/SR); hi = np.fft.irfft(f*(q > 1500), len(x)); k = int(S*SR)
env = lambda y: np.array([np.sqrt((y[i:i+k]**2).mean()) for i in range(0, len(y)-k, k)])
a, h = env(x), env(hi); v = np.clip(.5*(a/np.percentile(a, 97)) + .6*(h/np.percentile(h, 97)), .012, 1)
i = int(4.5/S); q0 = v[:i]; v[:i] = np.clip(q0/max(q0.max(), 1e-6)*.34, .012, 1)   # intro très basse : agrandie
print('window.WAVE='+json.dumps({'step': S, 'v': [round(float(z), 3) for z in v]}))
