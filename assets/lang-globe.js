/* Choix de la langue par un petit globe en pied de page.

   Chaque page garde son propre sélecteur FR / EN (<div class="lang">) et sa propre logique de
   traduction : ce script masque ce sélecteur dans l'en-tête et place à la place un globe dans le
   pied de page. Choisir une langue clique simplement sur le bouton FR ou EN masqué, donc rien ne
   change dans la façon dont chaque page se traduit ni dans la langue mémorisée (bpl_lang).

   À inclure en fin de page : <script src="assets/lang-globe.js"></script> */
(function(){
  var langBox = document.querySelector('.lang');
  if (!langBox) return;

  function hiddenBtn(code){
    var btns = langBox.querySelectorAll('button');
    for (var i = 0; i < btns.length; i++) {
      if (btns[i].textContent.trim().toUpperCase() === code) return btns[i];
    }
    return null;
  }
  if (!hiddenBtn('FR') || !hiddenBtn('EN')) return;   // sélecteur inattendu : on laisse la page telle quelle

  var css =
    '.lang{display:none!important}' +
    '.lg{position:relative;display:inline-block;vertical-align:middle;text-align:left}' +
    '.lg-btn{display:inline-flex;align-items:center;gap:6px;background:transparent;border:1px solid var(--line2,rgba(255,255,255,.12));' +
      'border-radius:999px;color:var(--muted,#89939F);font:inherit;font-size:12px;font-weight:600;padding:5px 10px 5px 8px;cursor:pointer;line-height:1}' +
    '.lg-btn:hover,.lg-btn[aria-expanded="true"]{color:var(--text,#F5F7FA);border-color:var(--muted2,#5F6873)}' +
    '.lg-btn:focus-visible,.lg-menu button:focus-visible{outline:2px solid var(--accent,#00FF9D);outline-offset:2px}' +
    '.lg-btn svg{width:15px;height:15px;flex:none}' +
    '.lg-menu{position:absolute;bottom:calc(100% + 8px);left:50%;transform:translateX(-50%);min-width:140px;padding:5px;' +
      'background:var(--surface,#141A24);border:1px solid var(--line2,rgba(255,255,255,.12));border-radius:10px;' +
      'box-shadow:0 12px 30px rgba(0,0,0,.45);z-index:60}' +
    '.lg-menu[hidden]{display:none}' +
    '.lg-menu button{display:flex;width:100%;align-items:center;justify-content:space-between;gap:12px;background:transparent;border:0;' +
      'border-radius:7px;color:var(--text,#F5F7FA);font:inherit;font-size:13px;padding:8px 10px;cursor:pointer;text-align:left}' +
    '.lg-menu button:hover{background:var(--surface2,#1A2230)}' +
    '.lg-menu button[aria-checked="true"]::after{content:"";width:6px;height:6px;border-radius:50%;background:var(--accent,#00FF9D)}' +
    '.lg-foot{border-top:1px solid var(--line,rgba(255,255,255,.07));padding:16px 0;text-align:center}';
  var style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  var globe = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">' +
    '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/></svg>';

  var wrap = document.createElement('div');
  wrap.className = 'lg';
  wrap.innerHTML =
    '<button type="button" class="lg-btn" aria-haspopup="true" aria-expanded="false" aria-label="Langue / Language">' + globe + '<span class="lg-code"></span></button>' +
    '<div class="lg-menu" role="menu" hidden>' +
      '<button type="button" role="menuitemradio" data-code="FR" lang="fr">Français</button>' +
      '<button type="button" role="menuitemradio" data-code="EN" lang="en">English</button>' +
    '</div>';
  var btn = wrap.querySelector('.lg-btn');
  var menu = wrap.querySelector('.lg-menu');
  var items = menu.querySelectorAll('button');

  function current(){ return (document.documentElement.lang || 'fr').toLowerCase().indexOf('en') === 0 ? 'EN' : 'FR'; }
  function refresh(){
    var c = current();
    wrap.querySelector('.lg-code').textContent = c;
    for (var i = 0; i < items.length; i++) items[i].setAttribute('aria-checked', items[i].getAttribute('data-code') === c ? 'true' : 'false');
  }
  function open(){ menu.hidden = false; btn.setAttribute('aria-expanded', 'true'); (menu.querySelector('[aria-checked="true"]') || items[0]).focus(); }
  function close(focusBtn){ menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); if (focusBtn) btn.focus(); }

  btn.addEventListener('click', function(){ menu.hidden ? open() : close(false); });
  for (var i = 0; i < items.length; i++) {
    items[i].addEventListener('click', function(){
      var target = hiddenBtn(this.getAttribute('data-code'));
      if (target) target.click();
      close(true);
      refresh();
    });
  }
  document.addEventListener('click', function(e){ if (!menu.hidden && !wrap.contains(e.target)) close(false); });
  document.addEventListener('keydown', function(e){
    if (menu.hidden) return;
    if (e.key === 'Escape') { close(true); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      var idx = Array.prototype.indexOf.call(items, document.activeElement);
      items[(idx + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus();
    }
  });

  // La page peut changer de langue d'elle-même (langue mémorisée, langue du navigateur) : on suit.
  new MutationObserver(refresh).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  refresh();

  // Placement : dans la liste de liens du pied de page s'il y en a une, sinon au bout du pied de page,
  // sinon dans un petit pied de page créé pour l'occasion.
  var footer = document.querySelector('footer');
  var links = footer && footer.querySelector('.foot-links');
  if (links) {
    links.appendChild(wrap);
  } else if (footer) {
    var row = document.createElement('div');
    row.style.marginTop = '10px';
    row.appendChild(wrap);
    footer.appendChild(row);
  } else {
    var foot = document.createElement('div');
    foot.className = 'lg-foot';
    foot.appendChild(wrap);
    document.body.appendChild(foot);
  }
})();
