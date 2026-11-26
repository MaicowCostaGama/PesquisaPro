'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const app=fs.readFileSync(path.join(__dirname,'app.js'),'utf8');
const navigationUi=fs.readFileSync(path.join(__dirname,'survey-navigation-ui.js'),'utf8');
function extract(start,end){
  const from=app.indexOf(start),to=app.indexOf(end,from+start.length);
  assert(from>=0&&to>from,`trecho ausente: ${start}`);
  return app.slice(from,to);
}
const tick=async()=>{for(let i=0;i<6;i++)await new Promise(resolve=>setImmediate(resolve));};

async function testScopedEvents(){
  const profile={id:'admin-1',role:'admin'};
  const requested=[];
  const rows=[{id:'event-a',survey_id:'survey-a',researcher_id:'researcher-a',occurred_at:'2026-11-25T10:00:00Z',status:'valid',quota_label:'Centro'}];
  const surveyA={id:'survey-a',name:'Detalhe A',questions:[],team:['Pesquisador A']};
  let context;
  context=vm.createContext({
    CURRENT_PROFILE:profile,APP_DATA_SESSION_EPOCH:4,COLLECTION_EVENTS_SESSION_GENERATION:2,COLLECT_DETAIL_TOKEN:7,COLLECT_IDX:'survey-a',
    COLLECT_DETAIL_SNAPSHOT:surveyA,
    SURVEYS:[{id:'survey-b',name:'Pesquisa B'}],COLLECT_DETAIL_PROFILES:[],
    COLLECT_EVENTS:[{id:'event-b',surveyId:'survey-b',ts:2}],COLLECT_EVENTS_LOADED:false,COLLECT_EVENTS_LOADED_SURVEY_IDS:new Set(),COLLECT_EVENTS_LOADING_SURVEY_IDS:new Set(),COLLECT_EVENTS_LOAD_ERRORS_BY_SURVEY:new Map(),
    COLLECTION_RECORDINGS:{},AUDIT_AUDIO_URLS:{},
    collectSurveyAt(ref){return String(ref)==='survey-a'?surveyA:this.SURVEYS.find(item=>String(item.id)===String(ref))||null;},
    collectDetailRequestCurrent(token,owner,epoch,id){return token===7&&owner===profile&&epoch===4&&String(id)==='survey-a';},
    collectionEventsLoadedForSurvey(ref){const survey=String(ref)==='survey-a'?surveyA:null;return !!(survey&&(context.COLLECT_EVENTS_LOADED||context.COLLECT_EVENTS_LOADED_SURVEY_IDS.has(String(survey.id))));},
    fetchCollectionEvents:async({surveyId})=>{requested.push(surveyId);return {data:rows,error:null};},
    loadCollectionProfileSubset:async ids=>ids.map(id=>({id,name:'Pesquisador A',phone:'',role:'pesq'})),
    collectionEventRowToEntry:row=>({id:row.id,surveyId:row.survey_id,researcherId:row.researcher_id,name:'Pesquisador A',status:row.status,ts:Date.parse(row.occurred_at),calibration:false}),
    loadCollectionRecordingsForEvents:async()=>{},
    refreshCollectCount(){},refreshCollectionTeamRows(){},renderLiveFeed(){},renderCollectionTeamFunnel(){},renderAudit(){},renderCollectQuotaProgress(){},renderCollectEvolution(){},renderCollectMap(){},
    document:{getElementById:()=>null},
    console
  });
  vm.runInContext(extract('async function loadCollectionEventsForSurvey(idx,force=false){','async function pollCollectEvents('),context);
  vm.runInContext('COLLECT_EVENTS=[{id:"event-b",surveyId:"survey-b",ts:2}]',context);
  const loaded=await context.loadCollectionEventsForSurvey('survey-a');
  assert.equal(loaded,true);
  assert.deepEqual(requested,['survey-a'],'consulta scoped deve filtrar pelo UUID escolhido');
  assert.equal(context.COLLECT_EVENTS_LOADED,false,'consulta scoped não pode marcar o cache global como completo');
  assert.equal(context.COLLECT_EVENTS_LOADED_SURVEY_IDS.has('survey-a'),true);
  assert.equal(context.COLLECT_EVENTS_LOADED_SURVEY_IDS.has('survey-b'),false);
  assert.deepEqual(Array.from(vm.runInContext('COLLECT_EVENTS.map(event=>event.surveyId).sort()',context)),['survey-a','survey-b'],'atualizar uma pesquisa deve preservar apenas os outros dados já carregados, sem misturar seus eventos');
  assert.equal(vm.runInContext('COLLECT_EVENTS.find(event=>event.id==="event-b").surveyId',context),'survey-b');
}

async function testQuotaOptionsAreLazyAndMinimal(){
  const requested=[];
  const query={
    select(value){requested.push(['select',value]);return this;},
    in(field,values){requested.push(['in',field,[...values]]);return this;},
    eq(field,value){requested.push(['eq',field,value]);return this;},
    not(field,operator,value){requested.push(['not',field,operator,value]);return this;},
    order(field){requested.push(['order',field]);return this;},
    range(start,end){requested.push(['range',start,end]);return this;},
    then(resolve){resolve({data:[{question_id:'question-db-1',position:0,label:'Centro',quota_pct:50,quota_enabled:true}],error:null});}
  };
  const survey={id:'survey-a',questions:[{id:1,dbId:'question-db-1',text:'Região',opts:[]}],quotas:{}};
  const profile={id:'admin-1',role:'admin'};
  const context=vm.createContext({
    COLLECT_DETAIL_TOKEN:3,APP_DATA_SESSION_EPOCH:8,COLLECT_IDX:'survey-a',CURRENT_PROFILE:profile,COLLECT_DETAIL_SNAPSHOT:survey,SURVEYS:[],
    COLLECT_QUOTA_OPTIONS_SURVEY_ID:null,COLLECT_QUOTA_OPTIONS_STATUS:'idle',COLLECT_QUOTA_OPTIONS_ERROR:'',
    collectSurveyAt:()=>survey,
    collectDetailRequestCurrent:(token,owner,epoch,id)=>token===3&&owner===profile&&epoch===8&&id==='survey-a',
    sb:{from(table){assert.equal(table,'survey_question_options');return query;}},
    clientWithTimeout:async request=>request,renderCollectQuotaProgress(){},console
  });
  vm.runInContext(extract('async function loadCollectionQuotaOptions(idx,force=false){','async function loadCollectionSurveySnapshotById('),context);
  assert.equal(await context.loadCollectionQuotaOptions('survey-a'),true);
  assert.deepEqual(survey.questions[0].opts,['Centro'],'somente a opção com cota deve completar o resumo mínimo');
  assert.equal(survey.quotas[1][0],50);
  assert.deepEqual(requested.find(item=>item[0]==='in'),['in','question_id',['question-db-1']]);
  assert.equal(requested.find(item=>item[0]==='select')[1],'question_id,position,label,quota_pct,quota_enabled','não buscar opções completas nem payloads grandes');
}

function testDetailRouteGuard(){
  let route='collect';
  const context=vm.createContext({COLLECT_DETAIL_TOKEN:9,CURRENT_PROFILE:{id:'admin-1'},APP_DATA_SESSION_EPOCH:12,COLLECT_IDX:'survey-a',document:{querySelector:()=>({dataset:{key:route}})}});
  vm.runInContext(extract('function collectDetailRequestCurrent(token,profile,epoch,surveyId){','function collectionProfileSubset('),context);
  const profile=context.CURRENT_PROFILE;
  assert.equal(context.collectDetailRequestCurrent(9,profile,12,'survey-a'),true,'resposta ainda válida enquanto permanece no detalhe correto');
  route='dashboard';
  assert.equal(context.collectDetailRequestCurrent(9,profile,12,'survey-a'),false,'resposta tardia após sair da Coleta deve ser descartada');
}

async function testDemandTriggers(){
  let candidateLoads=0,quotaLoads=0;
  const funnel=vm.createContext({COLLECT_FUNNEL_TAB:'team',COLLECT_DETAIL_CANDIDATES_STATUS:'idle',COLLECT_IDX:'survey-a',COLLECTION_FUNNEL_STAGES:{team:{},available:{}},
    renderCollectionTeamFunnel(){},loadCollectionFunnelCandidates(){candidateLoads++;funnel.COLLECT_DETAIL_CANDIDATES_STATUS='loading';}});
  vm.runInContext(extract('function collectFunnelTab(stage){','function collectFunnelSetSearch('),funnel);
  funnel.collectFunnelTab('team');assert.equal(candidateLoads,0,'funil de equipe não deve carregar candidatos globais');
  funnel.collectFunnelTab('available');assert.equal(candidateLoads,1,'candidatos carregam somente ao abrir a etapa disponível');
  funnel.collectFunnelTab('available');assert.equal(candidateLoads,1,'não iniciar duas cargas concorrentes');

  const elements={collectTabEquipe:{style:{}},collectTabMapa:{style:{}},collectTabAuditoria:{style:{}},collectTabMetas:{style:{}},collectTabEvolucao:{style:{}}};
  const quotas=vm.createContext({COLLECT_IDX:'survey-a',document:{querySelectorAll:()=>[],getElementById:id=>elements[id]||null},
    renderCollectMap(){},renderLiveFeed(){},renderAudit(){},renderCollectQuotaProgress(){},renderCollectEvolution(){},loadCollectionQuotaOptions(){quotaLoads++;}});
  vm.runInContext(extract('function collectTab(btn,which){','function collectQuotaProgressRows('),quotas);
  quotas.collectTab({classList:{add(){}}},'equipe');assert.equal(quotaLoads,0,'opções de cotas não podem carregar na abertura da pesquisa');
  quotas.collectTab({classList:{add(){}}},'metas');assert.equal(quotaLoads,1,'opções de cotas carregam somente ao abrir Metas');
}

function testUuidAndIsolationContracts(){
  assert.match(app,/async function loadCollectionSurveySnapshotById\(surveyId,token,profile,epoch\)[\s\S]*?sb\.from\('surveys'\)\.select\(fields\)\.eq\('id',surveyId\)/,'detalhe deve consultar a pesquisa escolhida por UUID');
  assert.match(app,/sb\.from\('survey_team'\)\.select\('researcher_id'\)\.eq\('survey_id',surveyId\)/,'equipe deve ser consultada somente para a pesquisa selecionada');
  assert.match(navigationUi,/collectOpenById\(id,'collect'\)/,'ação da lista resumida deve preservar UUID e evitar o store global');
  assert.match(app,/initCollectLive\(idx\)[\s\S]*?await loadCollectionEventsForSurvey\(idx\)[\s\S]*?setInterval\(\(\)=>pollCollectEvents\(idx\),20000\)/,'polling deve continuar restrito ao UUID aberto');
  const init=app.slice(app.indexOf('function initCollectLive(idx){'),app.indexOf('\nfunction stopCollectLive(',app.indexOf('function initCollectLive(idx){')));
  assert(!init.includes('loadUsersIfNeeded'),'abertura da gestão não deve baixar todos os usuários');
  assert(!init.includes('loadCollectEventsIfNeeded'),'abertura da gestão não deve baixar o histórico global');
  const reset=app.slice(app.indexOf('function resetCollectionEventCache(){'),app.indexOf('\nasync function fetchCollectionEventPages',app.indexOf('function resetCollectionEventCache(){')));
  for(const token of ['COLLECT_EVENTS_LOADED_SURVEY_IDS.clear()','COLLECT_EVENTS_LOADING_SURVEY_IDS.clear()','COLLECT_EVENTS_LOAD_ERRORS_BY_SURVEY.clear()','COLLECT_QUOTA_OPTIONS_STATUS=\'idle\''])assert(reset.includes(token),`reset de sessão deve limpar ${token}`);
}

(async()=>{
  await testScopedEvents();
  await testQuotaOptionsAreLazyAndMinimal();
  testDetailRouteGuard();
  await testDemandTriggers();
  testUuidAndIsolationContracts();
  await tick();
  console.log('collection-detail-scoped-smoke-test: PASS — UUID, isolamento por pesquisa, eventos sem cache global, perfis subset, funil e opções de cotas sob demanda.');
})().catch(error=>{console.error(error);process.exitCode=1;});
