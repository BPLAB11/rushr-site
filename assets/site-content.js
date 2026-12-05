/* Contenu administrable du site : catalogue (statuts), témoignages, actualités et notes de version.
   Lecture publique via l'API REST Supabase (clé publiable). Modifiable dans l'admin (onglets Catalogue, Témoignages, Actualités).
   Chaque bloc reste caché tant qu'il n'a rien à montrer : rien d'inventé n'apparaît sur le site. */
(function(){
  var URL='https://vztqykihtnkscwcodkyf.supabase.co/rest/v1/';
  var KEY='sb_publishable_z37RvcwDHOhoyS7GQIxn8Q_ZOifPQ4l';
  var cache={};
  function get(path){
    if(!cache[path]) cache[path]=fetch(URL+path,{headers:{apikey:KEY,Authorization:'Bearer '+KEY}})
      .then(function(r){ return r.ok?r.json():[]; }).catch(function(){ return []; });
    return cache[path];
  }
  function lang(){ return (document.documentElement.lang||'fr').indexOf('en')===0?'en':'fr'; }
  function esc(s){ return String(s==null?'':s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];}); }
  function t(fr,en){ return lang()==='en'?(en||fr):fr; }
  function both(fr,en){ return 'data-fr="'+esc(fr)+'" data-en="'+esc(en||fr)+'"'; }
  function fdate(iso){ try{ return new Date(iso).toLocaleDateString(lang()==='en'?'en-GB':'fr-FR',{day:'numeric',month:'long',year:'numeric'}); }catch(e){ return ''; } }

  var STATUS={available:['Disponible','Available'],beta:['Bêta','Beta'],soon:['Bientôt disponible','Coming soon']};
  var CATS={video:['Vidéo','Video'],audio:['Audio','Audio'],files:['Fichiers','Files']};
  var NAMES={rushr:'Rushr',rename:'RENAME',soundbox:'SoundBox',soniq:'SONIQ'};
  var PRODUCT_OF_VERSION={RUSHR:'rushr',RENAME:'rename'};

  var api={
    catalog:function(){ return get('catalog_items?select=*&order=sort.asc'); },
    testimonials:function(product){ return get('testimonials?select=*&published=eq.true&order=sort.asc,created_at.desc'+(product?'&product=eq.'+encodeURIComponent(product):'')); },
    news:function(){ return get('news_posts?select=*&published=eq.true&order=published_at.desc&limit=20'); },
    versions:function(){ return get('app_version_history?select=product,platform,version,changelog,released_at&order=released_at.desc&limit=30'); },
    statusLabel:function(s){ var l=STATUS[s]||STATUS.soon; return l; },
    catLabel:function(c){ return CATS[c]||[c,c]; },
    esc:esc, both:both, t:t, fdate:fdate
  };
  window.BPLContent=api;

  /* ---------- Témoignages : <div data-bpl-testimonials="rushr|all" data-hide="#sectionId"> ---------- */
  function renderTestimonials(el){
    var product=el.getAttribute('data-bpl-testimonials'); if(product==='all') product='';
    var hide=el.getAttribute('data-hide'); var box=hide?document.querySelector(hide):el;
    api.testimonials(product).then(function(rows){
      if(!rows||!rows.length){ if(box) box.style.display='none'; return; }
      el.innerHTML=rows.slice(0,6).map(function(r){
        var stars=r.rating?'<div class="bpl-stars" aria-label="'+r.rating+'/5">'+'★'.repeat(r.rating)+'<span>'+'★'.repeat(5-r.rating)+'</span></div>':'';
        return '<figure class="bpl-quote">'+stars+
          '<blockquote '+both('« '+r.quote_fr+' »','“'+(r.quote_en||r.quote_fr)+'”')+'>'+esc(t('« '+r.quote_fr+' »','“'+(r.quote_en||r.quote_fr)+'”'))+'</blockquote>'+
          '<figcaption><b>'+esc(r.author)+'</b>'+(r.role?'<span>'+esc(r.role)+'</span>':'')+(r.product&&!product?'<span class="bpl-qp">'+esc(NAMES[r.product]||r.product)+'</span>':'')+'</figcaption></figure>';
      }).join('');
      if(box) box.style.display='';
    });
  }

  /* ---------- Actualités + notes de version : <div data-bpl-news="6" data-hide="#sectionId"> ---------- */
  function firstLine(txt){
    var lines=String(txt||'').split(/\n+/).map(function(s){return s.trim();}).filter(Boolean);
    return lines.length>1?lines.slice(1).join(' ').slice(0,180):(lines[0]||'').slice(0,180);
  }
  function renderNews(el){
    var limit=parseInt(el.getAttribute('data-bpl-news'),10)||6;
    var hide=el.getAttribute('data-hide'); var box=hide?document.querySelector(hide):el;
    Promise.all([api.news(),api.versions()]).then(function(res){
      var items=[];
      (res[0]||[]).forEach(function(n){ items.push({date:n.published_at,kind:['Actualité','News'],title:[n.title_fr,n.title_en],body:[n.body_fr,n.body_en],url:n.url,product:n.product}); });
      // Une seule entrée par version (Windows et Mac publiés le même jour)
      var seen={};
      (res[1]||[]).forEach(function(v){
        var key=v.product+'|'+v.version; if(seen[key]) return; seen[key]=1;
        var slug=PRODUCT_OF_VERSION[v.product]||'';
        var name=NAMES[slug]||v.product;
        items.push({date:v.released_at,kind:['Mise à jour','Update'],title:[name+' '+v.version,name+' '+v.version],body:[firstLine(v.changelog),firstLine(v.changelog)],url:slug||null,product:slug});
      });
      items.sort(function(a,b){ return new Date(b.date)-new Date(a.date); });
      items=items.slice(0,limit);
      if(!items.length){ if(box) box.style.display='none'; return; }
      el.innerHTML=items.map(function(it){
        var tag='<span class="bpl-news-kind" '+both(it.kind[0],it.kind[1])+'>'+esc(t(it.kind[0],it.kind[1]))+'</span>';
        var inner='<div class="bpl-news-meta">'+tag+'<time datetime="'+esc(it.date)+'">'+esc(fdate(it.date))+'</time></div>'+
          '<h3 '+both(it.title[0],it.title[1])+'>'+esc(t(it.title[0],it.title[1]))+'</h3>'+
          (it.body[0]?'<p '+both(it.body[0],it.body[1])+'>'+esc(t(it.body[0],it.body[1]))+'</p>':'');
        return it.url?'<a class="bpl-news" href="'+esc(it.url)+'">'+inner+'</a>':'<div class="bpl-news">'+inner+'</div>';
      }).join('');
      if(box) box.style.display='';
    });
  }

  /* ---------- Statuts du catalogue : éléments [data-bpl-status="slug"] (texte du badge) ---------- */
  function renderStatuses(){
    var els=document.querySelectorAll('[data-bpl-status]'); if(!els.length) return;
    api.catalog().then(function(rows){
      var by={}; (rows||[]).forEach(function(r){ by[r.slug]=r; });
      els.forEach(function(el){
        var r=by[el.getAttribute('data-bpl-status')]; if(!r) return;
        var l=api.statusLabel(r.status), extra=el.getAttribute('data-extra-fr'), extraEn=el.getAttribute('data-extra-en');
        var fr=l[0]+(extra?' · '+extra:''), en=l[1]+(extraEn?' · '+extraEn:'');
        el.setAttribute('data-fr',fr); el.setAttribute('data-en',en); el.textContent=t(fr,en);
        el.setAttribute('data-status',r.status);
      });
    });
  }

  /* ---------- Vidéo de démonstration : <section data-bpl-video="slug"> avec un [data-bpl-video-slot] ---------- */
  function renderVideo(sec){
    var slug=sec.getAttribute('data-bpl-video');
    api.catalog().then(function(rows){
      var r=(rows||[]).filter(function(x){return x.slug===slug;})[0];
      var url=r&&r.video_url; if(!url){ sec.style.display='none'; return; }
      var slot=sec.querySelector('[data-bpl-video-slot]'); if(!slot) return;
      var yt=url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{11})/);
      var vm=url.match(/vimeo\.com\/(\d+)/);
      if(yt) slot.innerHTML='<iframe src="https://www.youtube-nocookie.com/embed/'+yt[1]+'" title="Démonstration" allow="accelerometer; encrypted-media; picture-in-picture; fullscreen" loading="lazy"></iframe>';
      else if(vm) slot.innerHTML='<iframe src="https://player.vimeo.com/video/'+vm[1]+'" title="Démonstration" allow="fullscreen; picture-in-picture" loading="lazy"></iframe>';
      else slot.innerHTML='<video src="'+esc(url)+'" controls playsinline preload="metadata"></video>';
      sec.style.display='';
    });
  }

  /* ---------- Changelogs complets : <div data-bpl-changelog data-hide="#sectionId"> ---------- */
  function renderChangelog(el){
    var hide=el.getAttribute('data-hide'); var box=hide?document.querySelector(hide):el;
    api.versions().then(function(rows){
      var groups={}, order=[];
      (rows||[]).forEach(function(v){
        var key=v.product+'|'+v.version;
        if(!groups[key]){ groups[key]={v:v,platforms:[]}; order.push(key); }
        var pf=v.platform==='mac'?'macOS':(v.platform==='windows'?'Windows':v.platform);
        if(groups[key].platforms.indexOf(pf)===-1) groups[key].platforms.push(pf);
      });
      if(!order.length){ if(box) box.style.display='none'; return; }
      el.innerHTML=order.map(function(k,i){
        var g=groups[k], v=g.v, slug=PRODUCT_OF_VERSION[v.product]||'', name=NAMES[slug]||v.product;
        return '<details'+(i===0?' open':'')+'><summary><b>'+esc(name+' '+v.version)+'</b><span>'+esc(g.platforms.join(' · '))+'</span><span><time datetime="'+esc(v.released_at)+'">'+esc(fdate(v.released_at))+'</time></span></summary>'+
          '<pre>'+esc(v.changelog||'')+'</pre></details>';
      }).join('');
      if(box) box.style.display='';
    });
  }

  function init(){
    document.querySelectorAll('[data-bpl-changelog]').forEach(renderChangelog);
    document.querySelectorAll('[data-bpl-testimonials]').forEach(renderTestimonials);
    document.querySelectorAll('[data-bpl-news]').forEach(renderNews);
    document.querySelectorAll('[data-bpl-video]').forEach(renderVideo);
    renderStatuses();
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',init); else init();
})();
