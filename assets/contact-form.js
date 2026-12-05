/* Formulaire de contact (pages Contact et Communauté) : prépare le message dans la messagerie de l'utilisateur,
   adressé à contact@thebackpacklab.com. Aucun envoi côté serveur. */
(function(){
  var form=document.getElementById('contactForm'); if(!form) return;
  var err=document.getElementById('cfErr');
  form.addEventListener('submit',function(e){
    e.preventDefault();
    var name=form.name.value.trim(), email=form.email.value.trim(), msg=form.message.value.trim();
    var ok=name && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && msg;
    if(err) err.style.display=ok?'none':'';
    if(!ok) return;
    var topic=form.topic.options[form.topic.selectedIndex].textContent.trim();
    var subject='['+topic+'] '+name;
    var body=msg+'\n\n— '+name+' ('+email+')';
    location.href='mailto:contact@thebackpacklab.com?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body);
    if(window.bplTrack) window.bplTrack('contact_form', form.topic.value);
  });
})();
