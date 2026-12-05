/* Admin : contenu du site (catalogue des logiciels, témoignages, actualités).
   Chargé par admin-reviews.html après le script principal (utilise SB, esc, toast, switchView).
   Les onglets se branchent sur l'événement « bpl:view » envoyé par switchView. */
(function(){
  var VIEWS=['catalog','testimonials','news'];
  var STATUS={available:'Disponible',beta:'Bêta',soon:'Bientôt disponible'};
  var CATS={video:'Vidéo',audio:'Audio',files:'Fichiers'};
  var catalog=[], loaded={};

  document.addEventListener('bpl:view',function(e){
    var v=e.detail;
    VIEWS.forEach(function(k){
      var tab=document.getElementById('mtab-'+k), view=document.getElementById('view-'+k);
      if(tab) tab.classList.toggle('on',v===k);
      if(view) view.style.display=(v===k)?'block':'none';
    });
    if(v==='catalog') loadCatalog();
    if(v==='testimonials') loadTestimonials();
    if(v==='news') loadNews();
  });

  function opt(map,val){ return Object.keys(map).map(function(k){ return '<option value="'+k+'"'+(k===val?' selected':'')+'>'+map[k]+'</option>'; }).join(''); }
  function productOpts(val){
    return '<option value="">Tous / BACKPACK LAB</option>'+catalog.map(function(c){ return '<option value="'+esc(c.slug)+'"'+(c.slug===val?' selected':'')+'>'+esc(c.name)+'</option>'; }).join('');
  }
  async function ensureCatalog(){
    if(catalog.length) return;
    var r=await SB.from('catalog_items').select('*').order('sort');
    if(!r.error) catalog=r.data||[];
  }
  function val(id){ var el=document.getElementById(id); return el?el.value.trim():''; }

  /* ---------- Catalogue ---------- */
  async function loadCatalog(){
    var r=await SB.from('catalog_items').select('*').order('sort');
    var body=document.getElementById('catBody');
    if(r.error){ body.innerHTML='<tr><td colspan="6">Erreur : '+esc(r.error.message)+'</td></tr>'; return; }
    catalog=r.data||[];
    body.innerHTML=catalog.map(function(c){
      return '<tr data-slug="'+esc(c.slug)+'">'+
        '<td><b>'+esc(c.name)+'</b><div class="empty-mini">'+esc(c.slug)+'</div></td>'+
        '<td><select class="in" data-k="status">'+opt(STATUS,c.status)+'</select></td>'+
        '<td><select class="in" data-k="category">'+opt(CATS,c.category)+'</select></td>'+
        '<td><input class="in" data-k="sort" type="number" value="'+esc(c.sort)+'" style="width:70px"></td>'+
        '<td><input class="in" data-k="video_url" placeholder="https://… (mp4 ou YouTube)" value="'+esc(c.video_url||'')+'" style="width:100%"></td>'+
        '<td><label class="switch" title="Visible sur le site"><input type="checkbox" data-k="visible"'+(c.visible?' checked':'')+'><span class="tr"></span></label></td>'+
        '<td><button class="btn btn-primary" onclick="bplSaveCatalog(\''+esc(c.slug)+'\')">Enregistrer</button></td>'+
      '</tr>';
    }).join('');
  }
  window.bplSaveCatalog=async function(slug){
    var tr=document.querySelector('#catBody tr[data-slug="'+slug+'"]'); if(!tr) return;
    var g=function(k){ return tr.querySelector('[data-k="'+k+'"]'); };
    var row={status:g('status').value, category:g('category').value, sort:parseInt(g('sort').value,10)||100,
      video_url:g('video_url').value.trim()||null, visible:g('visible').checked, updated_at:new Date().toISOString()};
    var r=await SB.from('catalog_items').update(row).eq('slug',slug);
    if(r.error) toast('Erreur : '+r.error.message,'err'); else toast('Catalogue mis à jour');
  };

  /* ---------- Témoignages ---------- */
  async function loadTestimonials(){
    await ensureCatalog();
    var sel=document.getElementById('tProduct'); if(sel && !sel.dataset.done){ sel.innerHTML=productOpts(''); sel.dataset.done='1'; }
    var r=await SB.from('testimonials').select('*').order('sort').order('created_at',{ascending:false});
    var body=document.getElementById('tBody');
    if(r.error){ body.innerHTML='<tr><td colspan="5">Erreur : '+esc(r.error.message)+'</td></tr>'; return; }
    var rows=r.data||[];
    document.getElementById('tEmpty').style.display=rows.length?'none':'block';
    body.innerHTML=rows.map(function(t){
      var p=catalog.filter(function(c){return c.slug===t.product;})[0];
      return '<tr><td><b>'+esc(t.author)+'</b><div class="empty-mini">'+esc(t.role||'')+'</div></td>'+
        '<td>'+esc(p?p.name:'—')+'</td>'+
        '<td style="max-width:420px">'+esc(t.quote_fr)+(t.rating?'<div class="empty-mini">'+'★'.repeat(t.rating)+'</div>':'')+'</td>'+
        '<td><label class="switch" title="Publié sur le site"><input type="checkbox"'+(t.published?' checked':'')+' onchange="bplPublishTestimonial(\''+t.id+'\',this.checked)"><span class="tr"></span></label></td>'+
        '<td><button class="btn btn-ghost" onclick="bplDeleteRow(\'testimonials\',\''+t.id+'\')">Supprimer</button></td></tr>';
    }).join('');
  }
  window.bplAddTestimonial=async function(){
    var row={author:val('tAuthor'), role:val('tRole')||null, product:val('tProduct')||null,
      quote_fr:val('tQuoteFr'), quote_en:val('tQuoteEn')||null,
      rating:parseInt(val('tRating'),10)||null, published:document.getElementById('tPublished').checked};
    if(!row.author||!row.quote_fr){ toast('Nom et témoignage (FR) obligatoires','err'); return; }
    var r=await SB.from('testimonials').insert(row);
    if(r.error){ toast('Erreur : '+r.error.message,'err'); return; }
    ['tAuthor','tRole','tQuoteFr','tQuoteEn','tRating'].forEach(function(id){ document.getElementById(id).value=''; });
    toast('Témoignage ajouté'); loadTestimonials();
  };
  window.bplPublishTestimonial=async function(id,on){
    var r=await SB.from('testimonials').update({published:on}).eq('id',id);
    if(r.error) toast('Erreur : '+r.error.message,'err'); else toast(on?'Publié':'Masqué');
  };

  /* ---------- Actualités ---------- */
  async function loadNews(){
    await ensureCatalog();
    var sel=document.getElementById('nProduct'); if(sel && !sel.dataset.done){ sel.innerHTML=productOpts(''); sel.dataset.done='1'; }
    var r=await SB.from('news_posts').select('*').order('published_at',{ascending:false});
    var body=document.getElementById('nBody');
    if(r.error){ body.innerHTML='<tr><td colspan="4">Erreur : '+esc(r.error.message)+'</td></tr>'; return; }
    var rows=r.data||[];
    document.getElementById('nEmpty').style.display=rows.length?'none':'block';
    body.innerHTML=rows.map(function(n){
      return '<tr><td>'+fdate(n.published_at)+'</td><td><b>'+esc(n.title_fr)+'</b><div class="empty-mini">'+esc((n.body_fr||'').slice(0,140))+'</div></td>'+
        '<td><label class="switch" title="Publiée sur le site"><input type="checkbox"'+(n.published?' checked':'')+' onchange="bplPublishNews(\''+n.id+'\',this.checked)"><span class="tr"></span></label></td>'+
        '<td><button class="btn btn-ghost" onclick="bplDeleteRow(\'news_posts\',\''+n.id+'\')">Supprimer</button></td></tr>';
    }).join('');
  }
  function fdate(iso){ try{ return new Date(iso).toLocaleDateString('fr-FR'); }catch(e){ return ''; } }
  window.bplAddNews=async function(){
    var row={title_fr:val('nTitleFr'), title_en:val('nTitleEn')||null, body_fr:val('nBodyFr')||null, body_en:val('nBodyEn')||null,
      url:val('nUrl')||null, product:val('nProduct')||null, published:true};
    if(!row.title_fr){ toast('Titre (FR) obligatoire','err'); return; }
    var r=await SB.from('news_posts').insert(row);
    if(r.error){ toast('Erreur : '+r.error.message,'err'); return; }
    ['nTitleFr','nTitleEn','nBodyFr','nBodyEn','nUrl'].forEach(function(id){ document.getElementById(id).value=''; });
    toast('Actualité publiée'); loadNews();
  };
  window.bplPublishNews=async function(id,on){
    var r=await SB.from('news_posts').update({published:on}).eq('id',id);
    if(r.error) toast('Erreur : '+r.error.message,'err'); else toast(on?'Publiée':'Masquée');
  };

  window.bplDeleteRow=async function(table,id){
    if(!confirm('Supprimer définitivement ?')) return;
    var r=await SB.from(table).delete().eq('id',id);
    if(r.error){ toast('Erreur : '+r.error.message,'err'); return; }
    toast('Supprimé'); if(table==='testimonials') loadTestimonials(); else loadNews();
  };
})();
