// Images de contrôle : node promo/reel/stills.js <dossier> 0 1.5 3.6 ...
const {chromium}=require('playwright'),path=require('path');
(async()=>{const b=await chromium.launch({args:['--allow-file-access-from-files']}),p=await b.newPage({viewport:{width:1080,height:1920}});
p.on('pageerror',e=>console.log('ERR',e.message));p.on('requestfailed',r=>console.log('FAIL',r.url()));
await p.goto('file://'+path.join(__dirname,process.env.PAGE||'reel.html'));await p.evaluate(()=>Promise.all([document.fonts.load('800 50px Inter'),...[...document.images].map(i=>i.decode())]));
const [dir,...ts]=process.argv.slice(2);for(const t of ts){await p.evaluate(t=>seek(+t),t);await p.screenshot({path:`${dir}/s_${String(Math.round(t*1000)).padStart(6,'0')}.png`})}
await b.close()})();
