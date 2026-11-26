'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'survey-navigation-data.js'),'utf8');

function row(id,extra={}){return {id,name:`Pesquisa ${id}`,status:'campo',archived_at:null,created_at:'2026-11-20T10:00:00Z',populacao:1000,margem_erro:0.03,nivel_confianca:1.96,proporcao:50,form_started:true,form_approval_required:false,question_count:3,team_count:2,valid_count:7,...extra};}
function environment({profile={id:'admin-1',role:'admin',status:'ativo'}}={}){
  const calls=[];let rows=[row('survey-1'),row('survey-2'),row('survey-3')];
  let counts=[{open_count:3,field_count:2,draft_count:1,completed_count:5,archived_count:4}];
  const context={CURRENT_PROFILE:profile,console:{warn(){},error(){}},Promise,Error,Map,Set,Array,Object,String,Number,JSON,Date,AbortController,setTimeout,clearTimeout,
    SURVEYS:[{id:'full-store-sentinel'}],USERS:[{id:'users-sentinel'}],COLLECT_EVENTS:[{id:'event-sentinel'}],
    sb:{rpc(name,args){calls.push({name,args});return Promise.resolve({data:name==='admin_survey_navigation_page_v1'?rows.slice(args.p_offset,args.p_offset+args.p_limit):counts,error:null});}}};
  context.window=context;vm.createContext(context);vm.runInContext(source,context,{filename:'survey-navigation-data.js'});
  return {context,api:context.PP_SURVEY_NAV_DATA,calls,setRows(value){rows=value;},setCounts(value){counts=value;}};
}
function deferred(){let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};}
const ticks=async()=>{for(let index=0;index<6;index++)await new Promise(resolve=>setImmediate(resolve));};

(async()=>{
  const env=environment();
  const initial=env.api.pageState('open',0,2);
  assert.equal(initial.status,'idle');
  const page=await env.api.loadPage('open',0,2);
  assert.equal(page.error,null);
  assert.equal(page.rows.length,2);
  assert.equal(page.hasMore,true,'página do cliente recebe uma linha excedente para sinalizar próxima página');
  assert.equal(page.nextOffset,2);
  assert.deepEqual(JSON.parse(JSON.stringify(env.calls[0])),{name:'admin_survey_navigation_page_v1',args:{p_scope:'open',p_offset:0,p_limit:3}});
  assert.equal(page.rows[0].summaryOnly,true);
  for(const forbidden of ['questions','opts','options','phone','email','audio','cpf'])assert.equal(Object.hasOwn(page.rows[0],forbidden),false,`resumo não contém ${forbidden}`);
  assert.equal(env.api.pageState('open',0,2).status,'ready');
  assert.equal(env.api.rows,undefined,'módulo não expõe nem hidrata o store completo');
  assert.equal(env.context.SURVEYS[0].id,'full-store-sentinel');
  assert.equal(env.context.USERS[0].id,'users-sentinel');
  assert.equal(env.context.COLLECT_EVENTS[0].id,'event-sentinel');
  await env.api.loadPage('open',0,2);
  assert.equal(env.calls.length,1,'cache TTL evita nova RPC da mesma página');

  const countsBefore=env.api.countValues();assert.equal(countsBefore,null);
  await env.api.loadCounts();
  assert.deepEqual(JSON.parse(JSON.stringify(env.api.countValues())),{open:3,field:2,draft:1,completed:5,archived:4});
  assert.equal(typeof env.api.countValues().then,'undefined','countValues deve ser leitura síncrona do cache');
  assert.equal(env.calls[1].name,'admin_survey_navigation_counts_v1');
  await env.api.loadCounts();assert.equal(env.calls.length,2,'cache TTL evita nova RPC de contagens');

  const objectCounts=environment();objectCounts.setCounts({open_count:8,field_count:6,draft_count:2,completed_count:4,archived_count:1});
  await objectCounts.api.loadCounts();assert.equal(objectCounts.api.countValues().open,8,'compatibilidade com retorno direto em objeto');
  const emptyCounts=environment();emptyCounts.setCounts([]);await emptyCounts.api.loadCounts();assert.equal(emptyCounts.api.countState().status,'error','array vazio deve ser erro, não zero fabricado');

  const denied=environment({profile:{id:'inactive',role:'admin',status:'inativo'}});
  const result=await denied.api.loadPage('open',0,2);
  assert.match(result.error,/gestão autenticada/);
  assert.equal(denied.calls.length,0,'perfil inativo não chama a RPC');
  assert.equal(denied.api.countValues(),null);

  const malformed=environment();malformed.setRows([row('bad',{question_count:-1})]);
  const bad=await malformed.api.loadPage('open',0,2);
  assert.match(bad.error,/question_count inválido/);
  assert.equal(malformed.api.pageState('open',0,2).status,'error');
  assert.equal(malformed.api.pageState('open',0,2).rows.length,0,'não publicar página parcial em retorno inválido');

  const pending=deferred(),pendingCalls=[];
  const sessionContext={CURRENT_PROFILE:{id:'staff-old',role:'admin',status:'ativo'},console:{warn(){},error(){}},Promise,Error,Map,Set,Array,Object,String,Number,JSON,Date,AbortController,setTimeout,clearTimeout,
    sb:{rpc(name,args){const call={name,args,signal:null};pendingCalls.push(call);const query={abortSignal(signal){call.signal=signal;return query;},then(resolve,reject){return pending.promise.then(resolve,reject);}};return query;}}};
  sessionContext.window=sessionContext;vm.createContext(sessionContext);vm.runInContext(source,sessionContext,{filename:'survey-navigation-data-session.js'});
  const stale=sessionContext.PP_SURVEY_NAV_DATA.loadPage('open',0,2);await ticks();
  const staleCall=pendingCalls[0];assert(staleCall.signal&&!staleCall.signal.aborted,'request deve receber signal abortável');
  sessionContext.CURRENT_PROFILE={id:'staff-new',role:'admin',status:'ativo'};sessionContext.PP_SURVEY_NAV_DATA.pageState('open',0,2);
  assert.equal(staleCall.signal.aborted,true,'troca de perfil deve abortar RPC antiga');
  pending.resolve({data:[row('late')],error:null});await stale;await ticks();
  assert.equal(sessionContext.PP_SURVEY_NAV_DATA.pageState('open',0,2).status,'idle','resposta antiga não deve repovoar a nova sessão');

  env.api.reset();assert.equal(env.api.pageState('open',0,2).status,'idle');assert.equal(env.api.countState().status,'idle');
  console.log('survey-navigation-data-smoke-test: PASS — RPCs, paginação, summaries, contagens array/objeto, cache síncrono, TTL, sessão/abort, perfil inativo, validações e isolamento verificados.');
})().catch(error=>{console.error(error);process.exitCode=1;});
