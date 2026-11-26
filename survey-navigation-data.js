/* PesquisaPro — página de resumos por categoria para listas de pesquisas.
   Nunca hidrata SURVEYS nem lê perfis, formulários ou eventos individuais. */
(function(root){
  'use strict';
  var RPC_PAGE='admin_survey_navigation_page_v1';
  var RPC_COUNTS='admin_survey_navigation_counts_v1';
  var ROLES={admin:true,admpro:true,coord:true,gerente:true};
  var PAGE_SIZE=50,MAX_PAGE_SIZE=100,TIMEOUT_MS=15000,CACHE_TTL_MS=30000;
  var sessionOwner=null,sessionStarted=false,generation=0,activeControllers=new Set();
  var pages=new Map(),counts={status:'idle',value:null,error:null,loadedAt:0,promise:null};

  function currentProfile(){
    try{if(typeof CURRENT_PROFILE!=='undefined')return CURRENT_PROFILE;}catch(_){/* app ainda não avaliado */}
    return root.CURRENT_PROFILE||null;
  }
  function client(){
    try{if(typeof sb!=='undefined'&&sb)return sb;}catch(_){/* app ainda não avaliado */}
    return root.sb||root.PP_SUPABASE_CLIENT||null;
  }
  function message(error){return String(error&& (error.message||error.error_description||error.details)||error||'Falha ao consultar os resumos.');}
  function resetInternal(){generation++;activeControllers.forEach(function(controller){try{controller.abort();}catch(_){/* noop */}});activeControllers.clear();pages.clear();counts={status:'idle',value:null,error:null,loadedAt:0,promise:null};}
  function syncSession(){
    var profile=currentProfile();
    if(!sessionStarted){sessionStarted=true;sessionOwner=profile;}
    else if(sessionOwner!==profile){resetInternal();sessionOwner=profile;}
    return profile;
  }
  function allowed(){var profile=syncSession();return !!(profile&&profile.id&&profile.status==='ativo'&&ROLES[profile.role]);}
  function validScope(scope){return ['open','completed','archived'].indexOf(scope)>=0;}
  function integer(value,min,max,label){var number=Number(value);if(!Number.isInteger(number)||number<min||number>max)throw new Error(label+' inválido.');return number;}
  function summary(row,index){
    if(!row||typeof row!=='object'||Array.isArray(row))throw new Error('A página de pesquisas retornou uma linha inválida na posição '+index+'.');
    var id=String(row.id||'').trim(),name=String(row.name||'').trim(),status=String(row.status||'').trim();
    if(!id||!name||!status)throw new Error('A página de pesquisas retornou identificadores ou status inválidos.');
    function count(value,label){var n=Number(value);if(!Number.isSafeInteger(n)||n<0)throw new Error('A página de pesquisas retornou '+label+' inválido.');return n;}
    function numeric(value,label){if(value==null)return 0;var n=Number(value);if(!Number.isFinite(n)||n<0)throw new Error('A página de pesquisas retornou '+label+' inválido.');return n;}
    return {id:id,name:name,status:status,archivedAt:row.archived_at==null?null:String(row.archived_at),createdAt:row.created_at==null?null:String(row.created_at),pop:numeric(row.populacao,'população'),err:numeric(row.margem_erro,'margem de erro'),conf:numeric(row.nivel_confianca,'nível de confiança'),prop:numeric(row.proporcao,'proporção'),formStarted:row.form_started===true,formApprovalRequired:row.form_approval_required===true,questionCount:count(row.question_count,'question_count'),teamCount:count(row.team_count,'team_count'),collected:count(row.valid_count,'valid_count'),summaryOnly:true};
  }
  function cloneRows(rows){return rows.map(function(row){return Object.assign({},row);});}
  function queryRpc(name,args,timeout){
    var db=client();if(!db||typeof db.rpc!=='function')return Promise.reject(new Error('O cliente Supabase não está disponível para carregar pesquisas.'));
    var controller=typeof AbortController==='function'?new AbortController():null;
    if(controller)activeControllers.add(controller);
    var query;
    try{query=db.rpc(name,args);if(controller&&query&&typeof query.abortSignal==='function')query=query.abortSignal(controller.signal);}catch(error){if(controller)activeControllers.delete(controller);return Promise.reject(error);}
    var timer;
    var timeoutPromise=new Promise(function(_,reject){timer=setTimeout(function(){if(controller)try{controller.abort();}catch(_){}reject(new Error('A consulta de resumos excedeu '+timeout+' segundos.'));},timeout);});
    return Promise.race([Promise.resolve(query).then(function(result){if(result&&result.error)throw new Error(message(result.error));return result?result.data:null;}),timeoutPromise]).finally(function(){clearTimeout(timer);if(controller)activeControllers.delete(controller);});
  }
  function loadPage(scope,offset,pageSize){
    var profile=syncSession(),limit;
    try{
      if(!allowed())return Promise.resolve({rows:[],hasMore:false,nextOffset:0,error:'A navegação resumida está disponível apenas para a gestão autenticada.'});
      if(!validScope(scope))throw new Error('Categoria de pesquisas inválida.');
      offset=integer(offset==null?0:offset,0,2147483000,'Deslocamento');
      limit=integer(pageSize==null?PAGE_SIZE:pageSize,1,MAX_PAGE_SIZE-1,'Tamanho da página');
    }catch(error){return Promise.resolve({rows:[],hasMore:false,nextOffset:0,error:error.message});}
    var key=scope+':'+offset+':'+limit,now=Date.now(),cached=pages.get(key);
    if(cached&&cached.generation===generation&&now-cached.loadedAt<CACHE_TTL_MS)return Promise.resolve({rows:cloneRows(cached.rows),hasMore:cached.hasMore,nextOffset:cached.nextOffset,error:null});
    if(cached&&cached.promise)return cached.promise;
    var owner=profile,token=generation,entry={status:'loading',rows:[],hasMore:false,nextOffset:offset,error:null,loadedAt:0,promise:null,generation:token};
    pages.set(key,entry);
    entry.promise=queryRpc(RPC_PAGE,{p_scope:scope,p_offset:offset,p_limit:limit+1},TIMEOUT_MS).then(function(data){
      if(currentProfile()!==owner||sessionOwner!==owner||generation!==token)return {rows:[],hasMore:false,nextOffset:offset,error:'Sessão alterada durante a consulta.'};
      if(!Array.isArray(data))throw new Error('A RPC de páginas de pesquisa retornou um formato inválido.');
      if(data.length>limit+1)throw new Error('A RPC retornou mais pesquisas que o limite solicitado.');
      var hasMore=data.length>limit,rows=data.slice(0,limit).map(summary);
      entry.status='ready';entry.rows=rows;entry.hasMore=hasMore;entry.nextOffset=offset+rows.length;entry.error=null;entry.loadedAt=Date.now();entry.promise=null;
      return {rows:cloneRows(rows),hasMore:hasMore,nextOffset:entry.nextOffset,error:null};
    }).catch(function(error){
      if(currentProfile()===owner&&sessionOwner===owner&&generation===token){entry.status='error';entry.error=message(error);entry.loadedAt=0;entry.promise=null;}
      return {rows:[],hasMore:false,nextOffset:offset,error:message(error)};
    });
    return entry.promise;
  }
  function pageState(scope,offset,pageSize){
    syncSession();var limit=pageSize==null?PAGE_SIZE:pageSize,entry=pages.get(scope+':'+offset+':'+limit);
    return entry?{status:entry.status,error:entry.error,loadedAt:entry.loadedAt,hasMore:entry.hasMore,nextOffset:entry.nextOffset,rows:cloneRows(entry.rows)}:{status:'idle',error:null,loadedAt:0,hasMore:false,nextOffset:offset,rows:[]};
  }
  function retryPage(scope,offset,pageSize){syncSession();var limit=pageSize==null?PAGE_SIZE:pageSize,key=scope+':'+offset+':'+limit,entry=pages.get(key);if(entry&&entry.status==='loading')return entry.promise;if(entry)pages.delete(key);return loadPage(scope,offset,limit);}
  function countsValue(data){
    var row=Array.isArray(data)?data[0]:data;
    if(!row||typeof row!=='object'||Array.isArray(row))throw new Error('A RPC de contagens de pesquisa retornou um formato inválido.');
    function n(value,label){var number=Number(value);if(!Number.isSafeInteger(number)||number<0)throw new Error('Contagem inválida: '+label+'.');return number;}
    return {open:n(row.open_count,'pesquisas em desenvolvimento'),field:n(row.field_count,'pesquisas em campo'),draft:n(row.draft_count,'rascunhos'),completed:n(row.completed_count,'pesquisas concluídas'),archived:n(row.archived_count,'pesquisas arquivadas')};
  }
  function loadCounts(force){
    var profile=syncSession();if(!allowed())return Promise.resolve(null);
    if(counts.promise)return counts.promise;
    if(!force&&counts.status==='ready'&&Date.now()-counts.loadedAt<CACHE_TTL_MS)return Promise.resolve(Object.assign({},counts.value));
    var owner=profile,token=generation;counts.status='loading';counts.error=null;
    counts.promise=queryRpc(RPC_COUNTS,{},TIMEOUT_MS).then(function(data){
      if(currentProfile()!==owner||sessionOwner!==owner||generation!==token)return null;
      var row=Array.isArray(data)?data[0]:data;counts.value=countsValue(row);counts.status='ready';counts.error=null;counts.loadedAt=Date.now();return Object.assign({},counts.value);
    }).catch(function(error){if(currentProfile()===owner&&sessionOwner===owner&&generation===token){counts.status='error';counts.error=message(error);counts.loadedAt=0;}return null;}).finally(function(){if(generation===token)counts.promise=null;});
    return counts.promise;
  }
  function countState(){syncSession();return {status:counts.status,error:counts.error,loadedAt:counts.loadedAt};}
  function countValues(){syncSession();return counts.value?Object.assign({},counts.value):null;}
  function reset(){resetInternal();sessionOwner=null;sessionStarted=false;}
  root.PP_SURVEY_NAV_DATA={loadPage:loadPage,pageState:pageState,retryPage:retryPage,loadCounts:loadCounts,countState:countState,countValues:countValues,reset:reset,pageSize:PAGE_SIZE,cacheTtlMs:CACHE_TTL_MS};
})(typeof window!=='undefined'?window:globalThis);
