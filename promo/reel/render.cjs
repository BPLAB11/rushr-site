// Rendu du réel : node promo/reel/render.cjs [musique.mp3] [début de l'extrait en s]
// Sort deux fichiers dans promo/clips : avec musique, et bruitages seuls (musique à ajouter dans Instagram).
// Story d'annonce : même commande, avec PAGE=story ou PAGE=story2 devant et un début à 24.78. Réel RENAME : PAGE=rename, début à 22 ; PAGE=rename2, début à 23.28.
// Réel SoundBox : PAGE=soundbox, début à 11.78 ; PAGE=soundbox2, début à 20.73.
// 30 i/s, 4 sous-images moyennées = flou de mouvement. Requis : playwright, ffmpeg, python3 + numpy.
const {chromium}=require('playwright'),path=require('path'),fs=require('fs'),os=require('os'),{execFileSync:x,spawn}=require('child_process');
const FPS=30,SUB=4,PAGE=process.env.PAGE||'reel',DUR=PAGE=='rename'?22:PAGE=='rename2'?25:PAGE=='soundbox2'?27:PAGE.startsWith('story')?12:25,OUT=PAGE=='soundbox'?'soundbox-01-reel':PAGE=='soundbox2'?'soundbox-02-reel-v2':PAGE.startsWith('rename')?(PAGE=='rename'?'rename-01-reel':'rename-02-reel'):'rushr-05-'+PAGE,W=4,dir=path.join(__dirname,'../clips'),[mus,deb='18']=process.argv.slice(2);
(async()=>{const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'reel-')),n=FPS*DUR,b=await chromium.launch({args:['--allow-file-access-from-files']});
fs.mkdirSync(dir,{recursive:true});let ev,next=0;const C=10;
await Promise.all([...Array(W).keys()].map(async w=>{const p=await b.newPage({viewport:{width:1080,height:1920}});await p.goto('file://'+path.join(__dirname,PAGE+'.html'));
 await p.evaluate(()=>Promise.all([document.fonts.load('800 50px Inter'),document.fonts.load('700 50px JBM'),...[...document.images].map(i=>i.decode())]));
 if(!w)ev=await p.evaluate(()=>EV);
 while(next<C){const c=next++,a=n*c/C,z=n*(c+1)/C,ff=spawn('ffmpeg',['-y','-v','error','-f','image2pipe','-c:v','mjpeg','-r',String(FPS*SUB),'-i','-','-vf',`tmix=frames=${SUB},select='eq(mod(n\\,${SUB})\\,${SUB-1})',setpts=N/${FPS}/TB,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p`,'-r',String(FPS),'-c:v','libx264','-crf','14','-preset','veryfast',`${tmp}/${c}.mp4`],{stdio:['pipe','inherit','inherit']});
  const done=new Promise((r,j)=>ff.on('close',k=>k?j(Error('ffmpeg '+k)):r()));let im;
  for(let f=a;f<z;f++)for(let s=0;s<SUB;s++){ // image inchangée = capture réutilisée
   const same=await p.evaluate(t=>{seek(t);const h=document.body.innerHTML,r=h===window._h;window._h=h;return r},(f+s/SUB*.5)/FPS);
   if(!same||!im)im=await p.screenshot({type:'jpeg',quality:96});if(!ff.stdin.write(im))await new Promise(r=>ff.stdin.once('drain',r))}
  ff.stdin.end();await done}}));
await b.close();fs.writeFileSync(tmp+'/ev.json',JSON.stringify(ev));fs.writeFileSync(tmp+'/l.txt',[...Array(C).keys()].map(i=>`file '${i}.mp4'`).join('\n'));
x('ffmpeg',['-y','-v','error','-f','concat','-i',tmp+'/l.txt','-c:v','libx264','-crf','17','-preset','medium','-profile:v','high','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',tmp+'/v.mp4'],{stdio:'inherit'});
const mux=(out,args,af)=>{x('python3',[path.join(__dirname,PAGE=='reel'?'sound.py':`sound-${PAGE}.py`),tmp+'/ev.json',tmp+'/a.wav',...args],{stdio:'inherit'});
 x('ffmpeg',['-y','-v','error','-i',tmp+'/v.mp4','-i',tmp+'/a.wav','-map','0:v','-map','1:a','-c:v','copy','-af',af,'-ar','48000','-c:a','aac','-b:a','256k','-movflags','+faststart',path.join(dir,out)],{stdio:'inherit'});console.log(path.join(dir,out))};
if(mus)mux(`${OUT}-musique.mp4`,[path.resolve(mus),deb],'alimiter=limit=0.8:level=false');
mux(`${OUT}-bruitages-seuls.mp4`,[],'alimiter=limit=0.8:level=false')})();
