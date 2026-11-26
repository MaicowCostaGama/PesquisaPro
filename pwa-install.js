/* PesquisaPro PWA — instalação e registro do service worker compartilhado com Push. */
(function(){
  'use strict';
  var VERSION='20261126202200';
  var banner=document.getElementById('pwaInstallBanner');
  var title=document.getElementById('pwaInstallTitle');
  var message=document.getElementById('pwaInstallMessage');
  var action=document.getElementById('pwaInstallAction');
  var dismiss=document.getElementById('pwaInstallDismiss');
  var installPrompt=null;
  var dismissedKey='pesquisapro:pwa-install-dismissed:v1';

  function isStandalone(){
    return (window.matchMedia&&window.matchMedia('(display-mode: standalone)').matches)||navigator.standalone===true;
  }
  function isIos(){
    return /iphone|ipad|ipod/i.test(navigator.userAgent||'')||
      (navigator.platform==='MacIntel'&&Number(navigator.maxTouchPoints)>1);
  }
  function dismissed(){try{return localStorage.getItem(dismissedKey)==='1';}catch(_){return false;}}
  function showBanner(label,text,buttonText){
    if(!banner||isStandalone()||dismissed())return;
    if(title)title.textContent=label;
    if(message)message.textContent=text;
    if(action)action.textContent=buttonText;
    banner.hidden=false;
  }
  function hideBanner(){if(banner)banner.hidden=true;}

  if('serviceWorker' in navigator){
    navigator.serviceWorker.register('push-sw.js?v='+VERSION,{scope:'./',updateViaCache:'none'})
      .catch(function(error){console.warn('Não foi possível preparar o app instalável; notificações Push continuarão disponíveis se já estiverem habilitadas.',error);});
  }

  window.addEventListener('beforeinstallprompt',function(event){
    event.preventDefault();installPrompt=event;
    showBanner('Instale o PesquisaPro','Acesse o sistema como um aplicativo no seu dispositivo.','Instalar');
  });
  window.addEventListener('appinstalled',function(){installPrompt=null;hideBanner();});

  if(action)action.addEventListener('click',async function(){
    if(installPrompt){
      var promptEvent=installPrompt;installPrompt=null;
      try{
        await promptEvent.prompt();
        var choice=await promptEvent.userChoice;
        if(choice&&choice.outcome==='accepted')hideBanner();
        else showBanner('Instalação disponível','Você também pode instalar pelo menu do navegador.','Tentar novamente');
      }catch(error){showBanner('Instale o PesquisaPro','Use o menu do navegador e escolha “Instalar app”.','Como instalar');}
      return;
    }
    if(isIos()){
      showBanner('Adicionar à Tela de Início','No Safari: toque em Compartilhar e selecione “Adicionar à Tela de Início”.','Entendi');
      return;
    }
    showBanner('Instale o PesquisaPro','Abra o menu do navegador e selecione “Instalar app” ou “Adicionar à tela inicial”.','Entendi');
  });
  if(dismiss)dismiss.addEventListener('click',function(){try{localStorage.setItem(dismissedKey,'1');}catch(_){}hideBanner();});

  if(isIos()&&!isStandalone())showBanner('Instale o PesquisaPro no iPhone','No Safari: toque em Compartilhar e selecione “Adicionar à Tela de Início”.','Como instalar');
})();
