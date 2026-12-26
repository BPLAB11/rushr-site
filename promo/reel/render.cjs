// Rendu du réel : node promo/reel/render.cjs [sortie.mp4]   (playwright, ffmpeg et python3+numpy requis)
// 30 i/s, 4 sous-images par image moyennées = flou de mouvement.
const {chromium}=require('playwright'),path=require('path'),fs=require('fs'),os=require('os'),{execFileSync,spawn}=require('child_process');
const FPS=30,SUB=4,DUR=25,W=4,out=path.resolve(process.argv[2]||path.join(__dirname,'../clips/rushr-05-remet-de-l-ordre.mp4'));
(async()=>{const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'reel-')),n=FPS*DUR,b=await chromium.launch({args:['--allow-file-access-from-files']});
fs.mkdirSync(path.dirname(out),{recursive:true});let ev;
await Promise.all([...Array(W).keys()].map(async w=>{const p=await b.newPage({viewport:{width:1080,height:1920}});await p.goto('file://'+path.join(__dirname,'reel.html'));
 await p.evaluate(()=>Promise.all([document.fonts.load('800 50px Inter'),...[...document.images].map(i=>i.decode())]));
 if(!w)ev=await p.evaluate(()=>({tags:GT,sel:ST}));
 const a=Math.floor(n*w/W),z=Math.floor(n*(w+1)/W),ff=spawn('ffmpeg',['-y','-v','error','-f','image2pipe','-c:v','mjpeg','-r',String(FPS*SUB),'-i','-','-vf',`tmix=frames=${SUB},select='eq(mod(n\\,${SUB})\\,${SUB-1})',setpts=N/${FPS}/TB,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p`,'-r',String(FPS),'-c:v','libx264','-crf','12','-preset','fast',`${tmp}/${w}.mp4`],{stdio:['pipe','inherit','inherit']});
 const done=new Promise((r,j)=>ff.on('close',c=>c?j(Error('ffmpeg '+c)):r()));
 for(let f=a;f<z;f++)for(let s=0;s<SUB;s++){await p.evaluate(t=>seek(t),(f+s/SUB*.5)/FPS+1e-6);const im=await p.screenshot({type:'jpeg',quality:96});if(!ff.stdin.write(im))await new Promise(r=>ff.stdin.once('drain',r))}
 ff.stdin.end();await done}));
await b.close();fs.writeFileSync(tmp+'/ev.json',JSON.stringify(ev));fs.writeFileSync(tmp+'/l.txt',[...Array(W).keys()].map(i=>`file '${i}.mp4'`).join('\n'));
execFileSync('python3',[path.join(__dirname,'sound.py'),tmp+'/ev.json',tmp+'/a.wav'],{stdio:'inherit'});
execFileSync('ffmpeg',['-y','-v','error','-f','concat','-i',tmp+'/l.txt','-i',tmp+'/a.wav','-af','loudnorm=I=-14:TP=-2.5:LRA=11,alimiter=limit=0.8:level=false','-ar','48000','-c:v','libx264','-crf','17','-preset','slow','-profile:v','high','-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-c:a','aac','-b:a','256k','-t',String(DUR),'-movflags','+faststart',out],{stdio:'inherit'});
console.log(out)})();
