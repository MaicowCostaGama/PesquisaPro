'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'survey-navigation-ui.js'),'utf8');
function deferred(){let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};}
const ticks=async()=>{for(let index=0;index<6;index++)await new Promise(resolve=>setImmediate(resolve));};

function env(options={}){
  const pageCalls=[],goCalls=[],retryCalls=[],dataEnsures=[];
  let route=options.route||'surveys',pageStatus=options.pageStatus||'error',pageError=options.pageError||'RPC temporariamente indisponível';
  let countStatus=options.countStatus||'ready',countError=options.countError||'Falha ao contar pesquisas';
  const counts={open:4,field:2,draft:2,completed:1,archived:0};
  const overview=options.overview||{active_researchers:1234,active_clients:23,pending_signups:4,pending_contracts:5,valid_interviews:2345,company_signed:true,daily_counts:[]};
  const nav={cacheTtlMs:30000,
    pageState(scope,offset,size){pageCalls.push({scope,offset,size});return {status:pageStatus,error:pageStatus==='error'?pageError:null,loadedAt:pageStatus==='ready'?Date.now():0,rows:[],hasMore:false};},
    countState(){return {status:countStatus,error:countStatus==='error'?countError:null,loadedAt:countStatus==='ready'?Date.now():0};},
    countValues(){return counts;},
    loadPage(scope,offset,size){if(options.pageDeferred)return options.pageDeferred.promise.then(result=>{pageStatus='error';pageError=result.error;return result;});return Promise.resolve({error:pageError});},
    loadCounts(){if(options.countDeferred)return options.countDeferred.promise.then(result=>{countStatus='error';countError=result.error;return null;});countStatus='error';return Promise.resolve(null);},
    retryPage(){retryCalls.push('page');return Promise.resolve({error:null});},reset(){pageStatus='idle';countStatus='idle';}};
  const overviewStatus=options.overviewStatus||'ready';
  const data={ensure(name){dataEnsures.push(name);return Promise.resolve(null);},state(){return {status:overviewStatus,error:null,loadedAt:Date.now()};},ready(){return overviewStatus==='ready';},overview(){return overview;},invalidate(){},reset(){}};
  const legacy={list(){return '<div>legacy</div>';},dashboard(){return '<div>legacy dashboard</div>';},reset(){legacy.resetCalls=(legacy.resetCalls||0)+1;}};
  const context={CURRENT_PROFILE:{id:'admin-1',role:'admin',status:'ativo'},APP_DATA_SESSION_EPOCH:1,PP_SURVEY_NAV_DATA:nav,PP_ADMIN_NAV_DATA:data,PP_ADMIN_NAV_UI:legacy,
    document:{querySelector(){return {dataset:{key:route}};},querySelectorAll(){return [];},getElementById(){return null;}},
    head:(title,description,actions='')=>`<header><h1>${title}</h1><p>${description}</p>${actions}</header>`,stat:(label,value,detail)=>`<div>${label}:${value}:${detail}</div>`,
    esc:value=>String(value??'').replace(/[&<>]/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[ch])),jsArg:value=>JSON.stringify(String(value)),surveySample:()=>1000,surveyCoveragePct:()=> '0%',
    STATUS_PILL:{arquivada:'Arquivada',campo:'Em campo',rascunho:'Rascunho',encerrada:'Concluída'},go(key){route=key;goCalls.push(key);},Date,Map,Promise,Number,String,Object,Array,Intl,Math,console:{warn(){},error(){}}};
  context.window=context;vm.createContext(context);vm.runInContext(source,context,{filename:'survey-navigation-ui.js'});
  return {context,ui:legacy,navigation:context.PP_SURVEY_NAV_UI,pageCalls,goCalls,retryCalls,dataEnsures,nav,setRoute(value){route=value;},getRoute(){return route;}};
}

(async()=>{
  const test=env();
  const html=test.ui.list('surveys');
  assert(html.includes('RPC temporariamente indisponível'),'falha da RPC deve aparecer, não ficar presa em loading');
  assert(html.includes('Tentar novamente'),'erro da página deve oferecer retry explícito');
  assert(html.includes('PP_SURVEY_NAV_UI.retry()'),'botão deve chamar retry exposto');
  assert.equal(test.pageCalls[0].offset,0);
  test.navigation.page('open',1,'surveys');
  test.ui.reset();
  assert.equal(test.ui.resetCalls,1,'reset deve chamar o hook legado uma única vez, sem recursão');
  test.ui.list('surveys');
  assert.equal(test.pageCalls.at(-1).offset,0,'reset deve zerar offset antes de outra sessão');
  test.navigation.page('open',1,'surveys');
  test.ui.onNavigate('users','surveys');
  test.ui.onNavigate('surveys','users');
  test.ui.list('surveys');
  assert.equal(test.pageCalls.at(-1).offset,0,'retorno de outra área deve começar no início');
  await test.navigation.retry();
  assert.deepEqual(test.retryCalls,['page'],'retry chama a recuperação do recurso paginado');
  assert(test.goCalls.includes('surveys'),'a tela só retoma após retry concluído');

  const pagePending=deferred(),pageFailure=env({pageStatus:'idle',pageDeferred:pagePending});
  const loading=pageFailure.ui.list('surveys');
  assert(loading.includes('Carregando resumos'),'RPC pendente deve mostrar o estado de carregamento');
  pagePending.resolve({error:'RPC de página ausente'});await ticks();
  assert(pageFailure.goCalls.includes('surveys'),'falha assíncrona de página deve renderizar novamente a rota');
  assert(pageFailure.ui.list('surveys').includes('RPC de página ausente'),'após falha, a tela deve expor erro e botão de retry');

  const countPending=deferred(),countFailure=env({route:'dashboard',countStatus:'idle',countDeferred:countPending,overviewStatus:'ready'});
  countFailure.ui.dashboard();countPending.resolve({error:'RPC de contagens ausente'});await ticks();
  assert(countFailure.goCalls.includes('dashboard'),'falha assíncrona das contagens deve renderizar novamente o painel');
  assert(countFailure.ui.dashboard().includes('RPC de contagens ausente'),'dashboard deve mostrar erro e caminho para retry das contagens');

  const dashboard=env({overview:{active_researchers:1234,active_clients:23,pending_signups:4,pending_contracts:5,valid_interviews:2345,company_signed:true,daily_counts:[]}});
  const dashboardHtml=dashboard.ui.dashboard();
  assert(dashboardHtml.includes('Pesquisadores ativos:1.234'),'contagens acima de mil devem manter o separador de milhar brasileiro');
  assert(dashboardHtml.includes('Entrevistas realizadas:2.345'),'indicadores devem ser formatados numericamente uma única vez');
  assert(!dashboardHtml.includes('1,234')&&!dashboardHtml.includes('NaN'),'dashboard não deve tratar texto localizado como número nem emitir NaN');
  const pendingOverview=env({overviewStatus:'idle'}).ui.dashboard();
  assert(pendingOverview.includes('Pesquisadores ativos:…'),'indicadores pendentes devem aparecer como desconhecidos');
  assert(!pendingOverview.includes('NaN'),'indicadores pendentes não podem virar NaN');
  console.log('survey-navigation-ui-smoke-test: PASS — hooks sem recursão, retry, estados assíncronos de erro, paginação/reset e contagens pt-BR verificados.');
})().catch(error=>{console.error(error);process.exitCode=1;});
