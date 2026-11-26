'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=__dirname;
const html=fs.readFileSync(path.join(root,'app.html'),'utf8');
const manifest=JSON.parse(fs.readFileSync(path.join(root,'manifest.webmanifest'),'utf8'));
const installSource=fs.readFileSync(path.join(root,'pwa-install.js'),'utf8');
const workerSource=fs.readFileSync(path.join(root,'push-sw.js'),'utf8');

function makeInstallEnv({userAgent='Android',standalone=false,dismissed=false}={}){
  const listeners={},elements={};
  for(const id of ['pwaInstallBanner','pwaInstallTitle','pwaInstallMessage','pwaInstallAction','pwaInstallDismiss'])elements[id]={id,hidden:id==='pwaInstallBanner',textContent:'',handlers:{},addEventListener(name,fn){this.handlers[name]=fn;}};
  const storage=new Map(dismissed?[["pesquisapro:pwa-install-dismissed:v1",'1']]:[]);
  const ctx={document:{getElementById:id=>elements[id]||null},navigator:{userAgent,platform:userAgent==='iPhone'?'iPhone':'Linux armv8l',maxTouchPoints:1,standalone,serviceWorker:{register(url,options){ctx.registration={url,options};return Promise.resolve({});}}},
    localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)},console:{warn(){}},matchMedia:()=>({matches:standalone}),addEventListener(name,fn){listeners[name]=fn;},Promise,Number,String,Math};
  ctx.window=ctx;vm.createContext(ctx);vm.runInContext(installSource,ctx,{filename:'pwa-install.js'});
  return {ctx,elements,listeners,storage};
}

async function testInstallFlow(){
  assert.equal(manifest.name,'PesquisaPro — Pesquisas e coleta de campo');
  assert.equal(manifest.start_url,'/app.html?source=pwa');
  assert.equal(manifest.display,'standalone');
  assert(manifest.icons.some(icon=>icon.sizes==='192x192'));
  assert(manifest.icons.some(icon=>icon.sizes==='512x512'));
  for(const token of ['rel="manifest"','apple-mobile-web-app-capable','pwa-install.js'])assert(html.includes(token),`app.html deve conter ${token}`);

  const android=makeInstallEnv();
  assert.equal(android.ctx.registration.url,'push-sw.js?v=20261126202200','PWA deve compartilhar service worker com push');
  assert.deepEqual(JSON.parse(JSON.stringify(android.ctx.registration.options)),{scope:'./',updateViaCache:'none'});
  const beforeInstall={preventDefault(){this.prevented=true;},prompt:async()=>{},userChoice:Promise.resolve({outcome:'accepted'})};
  android.listeners.beforeinstallprompt(beforeInstall);
  assert.equal(beforeInstall.prevented,true);
  assert.equal(android.elements.pwaInstallBanner.hidden,false,'Android deve mostrar instalação nativa quando disponível');
  await android.elements.pwaInstallAction.handlers.click();
  assert.equal(android.elements.pwaInstallBanner.hidden,true,'aceite deve fechar o convite');

  const ios=makeInstallEnv({userAgent:'iPhone',standalone:false});
  assert.equal(ios.elements.pwaInstallBanner.hidden,false,'iPhone deve mostrar instrução de Adicionar à Tela de Início');
  await ios.elements.pwaInstallAction.handlers.click();
  assert.match(ios.elements.pwaInstallTitle.textContent,/Tela de Início/);
  ios.elements.pwaInstallDismiss.handlers.click();
  assert.equal(ios.elements.pwaInstallBanner.hidden,true);
  assert.equal(ios.storage.get('pesquisapro:pwa-install-dismissed:v1'),'1');

  const installed=makeInstallEnv({userAgent:'Android',standalone:true});
  assert.equal(installed.elements.pwaInstallBanner.hidden,true,'instalação já existente não deve exibir convite');
  const suppressed=makeInstallEnv({userAgent:'iPhone',dismissed:true});
  assert.equal(suppressed.elements.pwaInstallBanner.hidden,true,'convite dispensado deve permanecer fechado');
}

async function testWorkerBoundaries(){
  const listeners={},added=[];let skipWaiting=0,claimed=0,responded=null;
  const cache={addAll:async urls=>added.push(...urls)};
  const ctx={URL,Promise,fetch:async()=>{throw new Error('offline');},
    caches:{open:async()=>cache,keys:async()=>[],match:async url=>({offlineFallback:url})},
    self:{registration:{scope:'https://www.pesquisa-pro.com/'},location:{origin:'https://www.pesquisa-pro.com'},skipWaiting:async()=>{skipWaiting++;},clients:{claim:async()=>{claimed++;},matchAll:async()=>[],openWindow:async()=>{}} ,addEventListener(name,fn){listeners[name]=fn;}}};
  vm.createContext(ctx);vm.runInContext(workerSource,ctx,{filename:'push-sw.js'});
  const installPromises=[];listeners.install({waitUntil:promise=>installPromises.push(promise)});await Promise.all(installPromises);
  assert.equal(skipWaiting,1);
  assert(added.some(url=>url.endsWith('/offline.html')));
  assert(added.some(url=>url.endsWith('/assets/icon-512.png')));
  assert(!added.some(url=>/app\.html|supabase|collection|profile/i.test(url)),'cache nunca deve incluir app autenticado, API ou dados privados');
  const activatePromises=[];listeners.activate({waitUntil:promise=>activatePromises.push(promise)});await Promise.all(activatePromises);assert.equal(claimed,1);

  listeners.fetch({request:{method:'GET',mode:'navigate',url:'https://www.pesquisa-pro.com/app.html?source=pwa'},respondWith:promise=>{responded=promise;}});
  assert(responded,'navegação app.html deve receber fallback de rede');
  const offline=await responded;assert.equal(offline.offlineFallback,'https://www.pesquisa-pro.com/offline.html');
  responded=null;
  listeners.fetch({request:{method:'GET',mode:'cors',url:'https://project.supabase.co/rest/v1/profiles'},respondWith:()=>{responded=true;}});
  assert.equal(responded,null,'requisições Supabase e API não podem ser interceptadas/copiadas para o cache');
  assert(typeof listeners.push==='function'&&typeof listeners.notificationclick==='function','service worker deve manter notificações push e seus cliques');
}

(async()=>{await testInstallFlow();await testWorkerBoundaries();console.log('pwa-smoke-test: PASS — manifesto, instalação Android/iOS, worker único, Push preservado e cache offline sem dados privados.');})().catch(error=>{console.error(error);process.exitCode=1;});
