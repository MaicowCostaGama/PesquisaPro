/* PesquisaPro — único service worker compartilhado por PWA e Web Push. */
const PP_PWA_VERSION='20261126202200';
const PP_PWA_CACHE='pesquisapro-offline-shell-'+PP_PWA_VERSION;
const PP_PWA_SCOPE=self.registration.scope;
const PP_PWA_OFFLINE=new URL('offline.html',PP_PWA_SCOPE).href;
const PP_PWA_SHELL=[PP_PWA_OFFLINE,new URL('assets/icon-512.png',PP_PWA_SCOPE).href];

self.addEventListener('install',event=>{
  event.waitUntil(caches.open(PP_PWA_CACHE).then(cache=>cache.addAll(PP_PWA_SHELL)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys
    .filter(key=>key.startsWith('pesquisapro-offline-shell-')&&key!==PP_PWA_CACHE)
    .map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET'||request.mode!=='navigate')return;
  const url=new URL(request.url);
  if(url.origin!==self.location.origin||!url.pathname.endsWith('/app.html'))return;
  event.respondWith(fetch(request).then(response=>response.ok?response:caches.match(PP_PWA_OFFLINE)).catch(()=>caches.match(PP_PWA_OFFLINE)));
});
self.addEventListener('push',event=>{
  let data={};
  try{data=event.data?event.data.json():{};}catch(ex){data={body:event.data?event.data.text():''};}
  const title=data.title||'Novo aviso — PesquisaPro';
  const options={
    body:data.body||'Há um aviso sobre uma pesquisa. Entre no aplicativo para consultar.',
    icon:data.icon||'assets/icon-512.png',
    badge:data.badge||'assets/favicon-32.png',
    tag:data.tag||('survey-invite-'+(data.survey_id||'general')),
    renotify:true,
    data:{url:data.url||'app.html',invite_id:data.invite_id||null,survey_id:data.survey_id||null}
  };
  event.waitUntil(self.registration.showNotification(title,options));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  let target=new URL('app.html',self.registration.scope).href;
  try{
    const candidate=new URL(event.notification.data?.url||'app.html',self.registration.scope);
    if(candidate.origin===self.location.origin&&candidate.pathname.endsWith('/app.html'))target=candidate.href;
  }catch(ex){/* Ignorar URL inválida recebida no payload Push. */}
  event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{
    for(const client of list){if('focus' in client){client.navigate(target);return client.focus();}}
    if(self.clients.openWindow)return self.clients.openWindow(target);
  }));
});
