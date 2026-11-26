/* PesquisaPro — módulos e catálogos carregados sob demanda por rota.
   A ordem dos scripts de cada grupo é preservada, evitando avaliação de globals
   antes de app.js e evitando downloads de telas que o perfil não abriu. */
(function(root){
  'use strict';

  var REPORT_ROUTES={reports:true,'client-progress':true,'client-results':true};
  var REPORT_FILES=[
    'reports-treatment.js',
    'reports-simple-tabulation.js',
    'reports-client.js',
    'reports-client-original-excel.js',
    'reports-tabulation.js',
    'reports-whatsapp.js'
  ];
  var ROUTE_FILES={
    'new-survey':['br-localidades.js','question-options-excel.js','question-currency-autocomplete.js','question-conditional-flow.js','question-nonresponse.js'],
    users:['br-localidades.js'],
    'researcher-profile':['public-cities.js','referral-rewards.js'],
    'referral-rewards':['referral-rewards.js'],
    'researcher-rewards':['referral-rewards.js'],
    commercial:['commercial.js'],
    recruitment:['recruitment.js'],
    collect:['question-nonresponse.js'],
    'app-collect':['question-options-autocomplete.js','question-currency-autocomplete.js','question-conditional-flow.js','question-nonresponse.js']
  };
  var SCRIPT_TIMEOUT_MS=15000;
  var intentSerial=0;
  var currentIntent=null;
  var lastRequest=null;
  var records=Object.create(null);
  var reportGroup={key:'reports',label:'Relatórios',files:REPORT_FILES,state:'idle',promise:null,error:null};
  var routeGroups=Object.create(null);

  function currentProfile(){
    try{if(typeof CURRENT_PROFILE!=='undefined')return CURRENT_PROFILE;}catch(_){/* binding ainda não disponível */}
    return root.CURRENT_PROFILE||null;
  }
  function appDocument(){return root.document||(typeof document!=='undefined'?document:null);}
  function appVersion(){
    var doc=appDocument(),meta=null;
    try{meta=doc&&doc.querySelector&&doc.querySelector('meta[name="pesquisapro-app-version"]');}catch(_){meta=null;}
    return String(meta&&(meta.content||(meta.getAttribute&&meta.getAttribute('content'))||'')||'').trim();
  }
  function scriptUrl(file){var version=appVersion();return version?file+'?v='+encodeURIComponent(version):file;}
  function mainElement(){var doc=appDocument();return doc&&doc.getElementById?doc.getElementById('main'):null;}
  function closeAvailableSidebar(){
    try{if(typeof root.closeSidebar==='function'){root.closeSidebar();return;}}catch(_){/* noop */}
    try{if(typeof closeSidebar==='function')closeSidebar();}catch(_){/* app.js ainda pode não ter sido avaliado */}
  }
  function setMain(html){var main=mainElement();if(main)main.innerHTML=html;}
  function escapeHtml(value){return String(value==null?'':value).replace(/[&<>"']/g,function(character){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character];});}
  function groupForRoute(route){
    if(REPORT_ROUTES[route])return reportGroup;
    var files=ROUTE_FILES[route];
    if(!files)return null;
    if(!routeGroups[route])routeGroups[route]={key:route,label:route==='new-survey'?'Editor de pesquisas':route==='app-collect'?'Coleta do pesquisador':route==='collect'?'Gestão da coleta':route==='researcher-profile'?'Perfil do pesquisador':route==='commercial'?'Comercial':route==='recruitment'?'Recrutamento':route==='users'?'Usuários':'Esta área',files:files,state:'idle',promise:null,error:null};
    return routeGroups[route];
  }
  function showLoading(request){setMain('<div class="empty route-modules-loading" role="status" aria-live="polite">Carregando esta área…</div>');closeAvailableSidebar();}
  function errorMessage(error){
    if(error&&error.uncertain)return 'O carregamento de um módulo demorou mais de 15 segundos. Para evitar executar o mesmo script duas vezes, ele não será reinjetado automaticamente; recarregue o aplicativo e tente abrir esta área novamente.';
    var detail=error&&error.message?String(error.message):'Não foi possível carregar os módulos desta área.';
    return 'Não foi possível carregar esta área. '+detail;
  }
  function isCurrent(request){return !!request&&currentIntent===request&&currentProfile()===request.profile;}
  function showError(request,error){
    if(!isCurrent(request))return;
    var group=groupForRoute(request.key),title=group?group.label:'Esta área';
    setMain('<div class="card route-modules-error" role="alert"><strong>'+escapeHtml(title)+' indisponível no momento</strong><p>'+escapeHtml(errorMessage(error))+'</p><button type="button" class="btn btn-out" onclick="window.PP_ROUTE_MODULES.retry()">Tentar novamente</button></div>');
    closeAvailableSidebar();
  }
  function scriptElementId(file){return 'pp-route-module-'+file.replace(/[^a-zA-Z0-9_-]/g,'-');}
  function markScriptElement(script,file){script.id=scriptElementId(file);if(script.dataset)script.dataset.ppRouteModule=file;else if(script.setAttribute)script.setAttribute('data-pp-route-module',file);}
  function appendTarget(doc){return doc&&(doc.head||doc.body||doc.documentElement);}
  function loadScript(file){
    var existing=records[file];
    if(existing){if(existing.state==='loaded')return Promise.resolve();if(existing.state==='loading')return existing.promise;if(existing.state==='uncertain')return Promise.reject(existing.error);}
    var doc=appDocument();
    if(!doc||typeof doc.createElement!=='function')return Promise.reject(new Error('O documento não permite carregar módulos de rota.'));
    var record=existing||{file:file,state:'new',element:null,promise:null,error:null};
    var script;
    try{script=doc.createElement('script');}catch(error){return Promise.reject(error instanceof Error?error:new Error(String(error)));}
    var settled=false,timer=null;
    record.state='loading';record.element=script;record.error=null;markScriptElement(script,file);
    script.src=scriptUrl(file);script.async=false;script.defer=false;
    record.promise=new Promise(function(resolve,reject){
      function finish(callback,value){if(settled)return;settled=true;if(timer!==null)clearTimeout(timer);script.onload=null;script.onerror=null;callback(value);}
      script.onload=function(){finish(function(){record.state='loaded';resolve();});};
      script.onerror=function(){finish(function(){record.state='error';record.error=new Error('Não foi possível carregar '+file+'.');if(script.parentNode&&script.parentNode.removeChild)script.parentNode.removeChild(script);record.element=null;reject(record.error);});};
      timer=setTimeout(function(){if(settled)return;settled=true;timer=null;script.onload=null;script.onerror=null;record.state='uncertain';record.error=new Error('Tempo esgotado ao carregar '+file+'.');record.error.uncertain=true;reject(record.error);},SCRIPT_TIMEOUT_MS);
      try{var target=appendTarget(doc);if(!target||typeof target.appendChild!=='function')throw new Error('O documento não tem um destino para scripts.');target.appendChild(script);}
      catch(error){finish(function(){record.state='error';record.error=error instanceof Error?error:new Error(String(error));if(script.parentNode&&script.parentNode.removeChild)script.parentNode.removeChild(script);record.element=null;reject(record.error);});}
    });
    records[file]=record;return record.promise;
  }
  function loadGroup(group){
    if(group.promise)return group.promise;
    group.state='loading';group.error=null;
    var chain;
    try{chain=group.files.length?loadScript(group.files[0]):Promise.resolve();}catch(error){chain=Promise.reject(error);}
    for(var index=1;index<group.files.length;index++)(function(file){chain=chain.then(function(){return loadScript(file);});})(group.files[index]);
    group.promise=chain.then(function(){group.state='loaded';group.error=null;return true;}).catch(function(error){group.error=error;group.state=error&&error.uncertain?'blocked':'error';throw error;});
    return group.promise;
  }
  function rerenderIfCurrent(request){
    if(!isCurrent(request))return;
    var goFunction=root.go;
    if(typeof goFunction==='function')goFunction(request.key);else try{if(typeof go==='function')go(request.key);}catch(_){/* app.js ainda não expôs a navegação */}
  }
  function watchGroup(request,promise){promise.then(function(){if(isCurrent(request))rerenderIfCurrent(request);},function(error){if(isCurrent(request))showError(request,error);});}
  function prepare(key,previousKey){
    var route=String(key||''),request={key:route,previousKey:previousKey==null?'':String(previousKey),profile:currentProfile(),token:++intentSerial};
    currentIntent=request;lastRequest=request;
    var group=groupForRoute(route);
    if(!group||group.state==='loaded')return true;
    if(group.state==='blocked'||group.state==='error'){if(group.error)showError(request,group.error);return false;}
    showLoading(request);watchGroup(request,loadGroup(group));return false;
  }
  function retry(){
    var request=lastRequest,group=request&&groupForRoute(request.key);
    if(!request||!group||!isCurrent(request))return false;
    if(group.state==='loaded')return true;
    if(group.state==='blocked'){showError(request,group.error||new Error('O carregamento excedeu o tempo limite.'));return false;}
    if(group.state!=='error'){if(group.state==='loading')showLoading(request);return false;}
    group.promise=null;group.state='idle';group.error=null;showLoading(request);watchGroup(request,loadGroup(group));return false;
  }
  root.PP_ROUTE_MODULES={prepare:prepare,retry:retry,reportRoutes:Object.keys(REPORT_ROUTES),reportFiles:REPORT_FILES.slice(),routeFiles:Object.keys(ROUTE_FILES).reduce(function(result,key){result[key]=ROUTE_FILES[key].slice();return result;},{})};
})(typeof window!=='undefined'?window:globalThis);
