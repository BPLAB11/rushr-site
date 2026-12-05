/* Page Software : recherche par nom, filtres catégorie et disponibilité, statuts et ordre venant de l'admin (onglet Catalogue).
   Les cartes portent data-slug, data-cat, data-status, data-sort, data-keys. Sans réseau, la page garde l'ordre et les statuts écrits dans le HTML. */
(function(){
  var main=document.getElementById('catMain'), soon=document.getElementById('catSoon'), soonHead=document.getElementById('catSoonHead');
  var input=document.getElementById('catQuery'), empty=document.getElementById('catEmpty');
  if(!main||!soon) return;
  var cards=[].slice.call(document.querySelectorAll('#catMain>.featured,#catSoon>.featured'));
  var state={q:'',cat:'',st:''};

  function norm(s){ return String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,''); }

  function place(){
    var ordered=cards.slice().sort(function(a,b){ return (+a.dataset.sort||100)-(+b.dataset.sort||100); });
    ordered.forEach(function(c){ (c.dataset.status==='soon'?soon:main).appendChild(c); });
  }

  function apply(){
    var q=norm(state.q), shown=0, soonShown=0;
    cards.forEach(function(c){
      var name=norm(c.dataset.slug+' '+(c.querySelector('h2,h3')||{}).textContent+' '+c.dataset.keys);
      var ok=c.dataset.hidden!=='1'
        && (!q || name.indexOf(q)!==-1)
        && (!state.cat || c.dataset.cat===state.cat)
        && (!state.st || c.dataset.status===state.st);
      c.style.display=ok?'':'none';
      if(ok){ shown++; if(c.parentNode===soon) soonShown++; }
    });
    // Le titre « D'autres logiciels arrivent » n'apparaît que s'il reste une carte en dessous
    if(soonHead){
      [].forEach.call(soonHead.children,function(el){ if(el!==soon) el.style.display=soonShown?'':'none'; });
      soonHead.style.marginTop=soonShown&&main.querySelector('.featured:not([style*="none"])')?'':'0';
    }
    if(empty) empty.style.display=shown?'none':'';
  }

  document.querySelectorAll('.cat-chip').forEach(function(b){
    b.addEventListener('click',function(){
      var key=b.hasAttribute('data-cat')?'cat':'st', attr=key==='cat'?'data-cat':'data-st';
      state[key]=b.getAttribute(attr);
      document.querySelectorAll('.cat-chip['+attr+']').forEach(function(x){ x.classList.toggle('on',x===b); });
      apply();
    });
  });
  if(input) input.addEventListener('input',function(){ state.q=input.value; apply(); });

  // Statuts, catégories, ordre et visibilité depuis l'admin
  if(window.BPLContent){
    BPLContent.catalog().then(function(rows){
      var by={}; (rows||[]).forEach(function(r){ by[r.slug]=r; });
      if(!rows||!rows.length){ return; }
      cards.forEach(function(c){
        var r=by[c.dataset.slug];
        // Un logiciel masqué dans l'admin n'est pas renvoyé par la base : on cache sa carte
        if(!r){ c.dataset.hidden='1'; return; }
        c.dataset.status=r.status; c.dataset.cat=r.category; c.dataset.sort=r.sort;
        c.dataset.hidden=r.visible===false?'1':'0';
      });
      place(); apply();
    });
  }
  place(); apply();
})();
