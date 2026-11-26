/* PesquisaPro — UI paginada para navegação de pesquisas e lista de coleta. */
(function(root){
  'use strict';
  var PAGE_SIZE=50,SCOPES={surveys:'open','surveys-done':'completed','surveys-archived':'archived',collect:'open'};
  var offsetByScope={open:0,completed:0,archived:0},pendingViews=new Map(),actionOwner=null;
  var legacy=root.PP_ADMIN_NAV_UI||{},legacyOnNavigate=legacy.onNavigate,legacyReset=legacy.reset;
  function nav(){return root.PP_SURVEY_NAV_DATA;}
  function data(){return root.PP_ADMIN_NAV_DATA;}
  function enabled(){return !!nav()&&!!data()&&!!CURRENT_PROFILE&&['admin','admpro','coord','gerente'].includes(CURRENT_PROFILE.role);}
  function currentRoute(){return document.querySelector('.nav-item.on')?.dataset.key||'';}
  function pageRows(scope,offset){return nav().pageState(scope,offset,PAGE_SIZE);}
  function requestPage(scope,offset,route){
    var state=pageRows(scope,offset);
    if(state.status==='loading'||state.status==='error')return;
    if(state.status==='ready'&&Date.now()-state.loadedAt<nav().cacheTtlMs)return;
    var key=scope+':'+offset,prior=pendingViews.get(key);
    if(prior&&prior.profile===CURRENT_PROFILE&&prior.epoch===APP_DATA_SESSION_EPOCH)return;
    var request={profile:CURRENT_PROFILE,epoch:APP_DATA_SESSION_EPOCH,route:route};pendingViews.set(key,request);
    nav().loadPage(scope,offset,PAGE_SIZE).then(function(){
      if(pendingViews.get(key)!==request)return;pendingViews.delete(key);
      if(CURRENT_PROFILE!==request.profile||APP_DATA_SESSION_EPOCH!==request.epoch||currentRoute()!==request.route)return;
      go(request.route);
    });
  }
  function requestCounts(route){
    var state=nav().countState();
    if(state.status==='loading'||state.status==='error')return;
    if(state.status==='ready'&&Date.now()-state.loadedAt<nav().cacheTtlMs)return;
    var key='counts',prior=pendingViews.get(key);
    if(prior&&prior.profile===CURRENT_PROFILE&&prior.epoch===APP_DATA_SESSION_EPOCH)return;
    var request={profile:CURRENT_PROFILE,epoch:APP_DATA_SESSION_EPOCH,route:route};pendingViews.set(key,request);
    nav().loadCounts(false).then(function(){
      if(pendingViews.get(key)!==request)return;pendingViews.delete(key);
      if(CURRENT_PROFILE!==request.profile||APP_DATA_SESSION_EPOCH!==request.epoch||currentRoute()!==request.route)return;
      go(request.route);
    });
  }
  function countCard(label,key,detail,icon,color){var state=nav().countState(),counts=state.status==='ready'?nav().countValues():null;return {label,key,detail,icon,color,counts};}
  function escape(value){return esc(value==null?'':value);}
  function noticeFor(state,title){
    if(state.status==='error')return '<div class="card"><div class="callout warn" role="alert"><b>Não foi possível carregar '+escape(title)+'.</b><br><span style="font-size:12px">'+escape(state.error)+'</span></div><button type="button" class="btn btn-fill" onclick="window.PP_SURVEY_NAV_UI.retry()">Tentar novamente</button><p class="card-d">Esta navegação usa consultas resumidas paginadas. Se a função não existir no Supabase, execute <code>deploy/navegacao-pesquisas-paginadas-performance-20261126.sql</code> e atualize esta tela.</p></div>';
    return '<div class="card" role="status" aria-busy="true">Carregando resumos…</div>';
  }
  function sample(summary){return surveySample({pop:summary.pop,err:summary.err,conf:summary.conf,prop:summary.prop});}
  function row(summary,scope){
    var completed=scope==='completed',archived=scope==='archived',isAdmin=['admin','admpro'].includes(CURRENT_PROFILE?.role),surveySampleSize=sample(summary),collected=Number(summary.collected)||0;
    var countText=summary.status==='rascunho'&&collected===0?'—':collected.toLocaleString('pt-BR')+' ('+surveyCoveragePct(collected,surveySampleSize)+')';
    var created=summary.createdAt?new Date(summary.createdAt).toLocaleDateString('pt-BR'):'';
    var btn=function(label,action,css){return '<button type="button" class="btn-ghost '+(css||'')+'" '+(actionOwner?'disabled ':'')+'onclick="window.PP_SURVEY_NAV_UI.action('+jsArg(summary.id)+','+jsArg(action)+')">'+label+'</button>';};
    var actions='';
    if(!archived&&!completed&&summary.status==='rascunho')actions+=btn('▶ Iniciar coleta','start');
    if(completed)actions+=btn('Coleta completa','collect','completed-collection-access')+btn('Clientes e acesso','clients','completed-client-access');
    if(!completed&&!archived)actions+=btn('Coleta','collect');
    actions+=btn('Chat','chat');
    if(completed||archived)actions+=btn('Ver relatório','reports');
    if(!completed&&!archived)actions+=btn('Equipe','team')+btn('Editar','edit');
    actions+=btn('Duplicar','duplicate')+btn('📄 PDF formulário','pdf','survey-pdf-action');
    if(archived)actions+=btn('Restaurar','restore');
    else if(completed)actions+=btn('Reabrir','reopen')+btn('Arquivar','archive');
    else actions+=btn('Concluir','finish')+btn('Arquivar','archive');
    if(isAdmin)actions+=btn('Excluir definitivamente','delete','survey-delete-action');
    var status=archived?(STATUS_PILL.arquivada||'<span class="pill pill-gray">Arquivada</span>'):(STATUS_PILL[summary.status]||STATUS_PILL.rascunho);
    return '<tr><td data-label="Pesquisa"><b>'+escape(summary.name)+'</b><div style="font-size:11px;color:var(--ink3)">'+escape(created)+'</div></td><td data-label="Formulário">'+summary.questionCount+' '+(summary.questionCount===1?'pergunta':'perguntas')+'</td><td data-label="Amostra">'+surveySampleSize.toLocaleString('pt-BR')+'</td><td data-label="Coletado">'+countText+'</td><td data-label="Equipe">'+(summary.teamCount?summary.teamCount+' '+(summary.teamCount===1?'pessoa':'pessoas'):'não atribuída')+'</td><td data-label="Status">'+status+'</td><td data-label="Ações" class="survey-actions-cell '+(completed?'completed-survey-actions-cell':'')+'"><div class="survey-row-actions '+(completed?'completed-survey-actions':'')+'">'+actions+'</div></td></tr>';
  }
  function countMarkup(label,value,detail,icon,color){var number=Number(value),display=value==null||!Number.isFinite(number)?'…':number.toLocaleString('pt-BR');return stat(label,display,detail,icon,color);}
  function countsMarkup(scope){
    var state=nav().countState();requestCounts(currentRoute());
    if(state.status==='error')return '<div class="callout warn" role="alert">Contagens resumidas indisponíveis: '+escape(state.error)+' <button class="btn-ghost" type="button" onclick="window.PP_SURVEY_NAV_UI.retryCounts()">Tentar novamente</button></div>';
    var c=state.status==='ready'?nav().countValues():null;
    if(scope==='completed')return '<div class="grid g4" style="margin-bottom:16px">'+countMarkup('Concluídas',c?.completed,'encerradas','✓','#7c3aed')+countMarkup('Coletas totais',null,'contagem por página abaixo','◫','#059669')+countMarkup('Em desenvolvimento',c?.open,'na outra aba','❒','#2563eb')+countMarkup('Arquivadas',c?.archived,'histórico preservado','▤','#64748b')+'</div>';
    if(scope==='archived')return '<div class="grid g2" style="margin-bottom:16px">'+countMarkup('Arquivadas',c?.archived,'fora da operação','▤','#64748b')+countMarkup('Coletas preservadas',null,'contagem por página abaixo','◫','#0891b2')+'</div>';
    return '<div class="grid g4" style="margin-bottom:16px">'+countMarkup('Em desenvolvimento',c?.open,'rascunho + em campo','❒','#2563eb')+countMarkup('Em campo',c?.field,'coletando agora','◷','#059669')+countMarkup('Rascunhos',c?.draft,'aguardando início','✎','#d97706')+countMarkup('Concluídas',c?.completed,'em outra aba','✓','#7c3aed')+'</div>';
  }
  function pagination(scope,state,route){
    var currentOffset=offsetByScope[scope]||0,previous=currentOffset>0;
    return '<div class="survey-nav-pagination"><span>Exibindo '+(state.rows.length?currentOffset+1:0)+'–'+(currentOffset+state.rows.length).toLocaleString('pt-BR')+' pesquisas desta categoria</span><div><button type="button" class="btn btn-out" '+(previous?'':'disabled')+' onclick="window.PP_SURVEY_NAV_UI.page(\''+scope+'\',-1,\''+route+'\')">← Anterior</button><button type="button" class="btn btn-out" '+(state.hasMore?'':'disabled')+' onclick="window.PP_SURVEY_NAV_UI.page(\''+scope+'\',1,\''+route+'\')">Próxima →</button></div></div>';
  }
  function list(scope,route){
    if(!enabled())return legacy.list?legacy.list(route):'<div class="empty">Acesso indisponível.</div>';
    var offset=offsetByScope[scope]||0,state=pageRows(scope,offset);requestPage(scope,offset,route);
    var title=scope==='completed'?'Pesquisas concluídas':scope==='archived'?'Pesquisas arquivadas':'Minhas pesquisas';
    var subtitle=scope==='completed'?'Pesquisas encerradas — consulte os dados da coleta e os relatórios sem reabrir.':scope==='archived'?'Histórico preservado fora das listas operacionais.':'Pesquisas em desenvolvimento (rascunho e em campo).';
    var actions='<button type="button" class="btn btn-out" onclick="window.PP_SURVEY_NAV_UI.refresh()">Atualizar</button>'+(scope!=='open'?'<button type="button" class="btn btn-out" onclick="go(\'surveys\')">← Em desenvolvimento</button>':'')+(scope!=='completed'?'<button type="button" class="btn btn-out" onclick="go(\'surveys-done\')">Concluídas</button>':'')+(scope!=='archived'?'<button type="button" class="btn btn-out" onclick="go(\'surveys-archived\')">Arquivadas</button>':'')+(scope==='open'?'<button type="button" class="btn btn-fill" onclick="newSurvey()">+ Nova pesquisa</button>':'');
    var html=head(title,subtitle,actions)+countsMarkup(scope);
    if(state.status!=='ready')return html+noticeFor(state,'resumos das pesquisas');
    var rows=state.rows.map(function(item){return row(item,scope);}).join('')||'<tr><td colspan="7" class="empty">Nenhuma pesquisa nesta lista.</td></tr>';
    return html+(actionOwner?'<div class="callout mb" role="status" aria-busy="true">Carregando os dados completos somente para a ação selecionada…</div>':'')+'<div class="card"><div class="survey-table-scroll"><table><thead><tr><th>Pesquisa</th><th>Formulário</th><th>Amostra</th><th>Coletado</th><th>Equipe</th><th>Status</th><th>Ações</th></tr></thead><tbody>'+rows+'</tbody></table></div>'+pagination(scope,state,route)+'</div><div class="callout" style="margin-top:16px">A lista consulta apenas 50 resumos por página. Formulários e dados completos são carregados quando uma ação os exige.</div>';
  }
  function collectList(){
    if(!enabled())return '<div class="empty">Acesso indisponível para esta conta.</div>';
    var scope='open',offset=offsetByScope[scope]||0,state=pageRows(scope,offset);requestPage(scope,offset,'collect');
    var html=head('Coleta e campo','Selecione uma pesquisa em andamento para acompanhar os pesquisadores e os registros da coleta','<button type="button" class="btn btn-out" onclick="window.PP_SURVEY_NAV_UI.refresh()">Atualizar</button><button type="button" class="btn btn-out" onclick="go(\'surveys-done\')">Concluídas</button>')+countsMarkup(scope);
    if(state.status!=='ready')return html+noticeFor(state,'pesquisas em andamento');
    var rows=state.rows.map(function(item){var button='<button type="button" class="btn btn-out" onclick="window.PP_SURVEY_NAV_UI.action('+jsArg(item.id)+',\'collect\')">Abrir coleta →</button>';return '<tr><td><b>'+escape(item.name)+'</b><div style="font-size:11px;color:var(--ink3)">'+escape(item.createdAt?new Date(item.createdAt).toLocaleDateString('pt-BR'):'')+'</div></td><td>'+escape(item.status==='campo'?'Em campo':'Rascunho')+'</td><td>'+item.teamCount.toLocaleString('pt-BR')+(item.teamCount===1?' pesquisador':' pesquisadores')+'</td><td>'+item.collected.toLocaleString('pt-BR')+' / '+sample(item).toLocaleString('pt-BR')+' ('+surveyCoveragePct(item.collected,sample(item))+')</td><td>'+button+'</td></tr>';}).join('')||'<tr><td colspan="5" class="empty">Nenhuma pesquisa em andamento.</td></tr>';
    return html+'<div class="card"><div class="card-t">Pesquisas em andamento</div><div class="table-scroll"><table><thead><tr><th>Pesquisa</th><th>Status</th><th>Equipe</th><th>Coletado</th><th></th></tr></thead><tbody>'+rows+'</tbody></table></div>'+pagination(scope,state,'collect')+'</div><div class="callout" style="margin-top:16px">A lista usa contagens agregadas e não baixa o histórico das coletas. O histórico detalhado é consultado somente depois que você abre uma pesquisa.</div>';
  }
  function dashboard(){
    if(!enabled())return legacy.dashboard?legacy.dashboard():'<div class="empty">Acesso indisponível.</div>';
    requestCounts('dashboard');
    if(data())data().ensure('overview');
    var countsState=nav().countState(),overviewState=data().state('overview'),c=countsState.status==='ready'?nav().countValues():null,o=data().ready('overview')?data().overview():null,isAdmin=['admin','admpro'].includes(CURRENT_PROFILE.role);
    var value=function(key){return o&&o[key]!=null?Number(o[key]):null;};
    return head('Painel geral','Visão geral das operações do sistema','<button type="button" class="btn btn-out" onclick="window.PP_SURVEY_NAV_UI.refresh()">Atualizar</button>')+(isAdmin&&o&&o.company_signed===false?'<div class="callout mb">O contrato-quadro ainda não foi assinado pelo PesquisaPro. <button class="btn-ghost" onclick="go(\'contracts\')">Abrir contratos →</button></div>':'')+'<div class="grid g4" style="margin-bottom:18px">'+countMarkup('Pesquisas em campo',c?.field,'coletando dados agora','▤','#2563eb')+countMarkup('Pesquisas em edição',c?.draft,'ainda não publicadas','✎','#d97706')+countMarkup('Pesquisas finalizadas',c?.completed,'coleta encerrada','✓','#059669')+countMarkup('Pesquisadores ativos',value('active_researchers'),'cadastrados no sistema','☺','#7c3aed')+'</div><div class="grid g4" style="margin-bottom:18px">'+countMarkup('Entrevistas realizadas',value('valid_interviews'),'válidas, oficiais e não arquivadas','◫','#0891b2')+countMarkup('Clientes atendidos',value('active_clients'),'clientes ativos no sistema','◆','#059669')+(isAdmin?countMarkup('Cadastros a aprovar',value('pending_signups'),'aguardando aprovação','◷','#d97706'):'')+countMarkup('Contratos pendentes',value('pending_contracts'),'versão vigente, sem assinar','✒','#dc2626')+'</div>'+(countsState.status==='error'?'<div class="callout warn" role="alert">Contagens de pesquisas indisponíveis: '+escape(countsState.error)+' <button type="button" class="btn-ghost" onclick="window.PP_SURVEY_NAV_UI.retryCounts()">Tentar novamente</button></div>':'')+(overviewState.status==='error'?'<div class="callout warn" role="alert">Indicadores do painel indisponíveis: '+escape(overviewState.error)+'</div>':'')+(!o?'<div class="card" role="status" aria-busy="true">Carregando indicadores do painel…</div>':'<div class="card"><div class="card-t">Coletas por dia</div><div class="card-d">Últimos 14 dias · válidas e oficiais · horário de Brasília</div><div style="position:relative;height:230px"><canvas id="adminSummaryChart" role="img" aria-label="Coletas diárias oficiais"></canvas></div><details><summary>Ver valores do gráfico</summary><ul>'+o.daily_counts.map(function(x){return '<li>'+escape(x.day.split('-').reverse().join('/'))+': '+Number(x.count).toLocaleString('pt-BR')+'</li>';}).join('')+'</ul></details></div>');
  }
  async function action(id,name){
    var route=currentRoute(),scope=SCOPES[route],offset=scope?offsetByScope[scope]||0:0,state=scope?pageRows(scope,offset):{rows:[]};
    if(!enabled()||actionOwner||!scope||!state.rows.some(function(item){return item.id===id;}))return;
    var token={id:id,name:name,profile:CURRENT_PROFILE,epoch:APP_DATA_SESSION_EPOCH,route:route};actionOwner=token;
    function owns(){return actionOwner===token&&CURRENT_PROFILE===token.profile&&APP_DATA_SESSION_EPOCH===token.epoch&&currentRoute()===token.route;}
    try{
      if(name==='chat'){chatOpenSurveyChannel(id);return;}
      if(name==='reports'){ACTIVE_CAMPAIGN_ID=id;go('reports');return;}
      if(name==='collect'){
        if(route==='surveys-done')collectOpenCompletedSurvey(id);else collectOpenById(id,'collect');
        return;
      }
      await loadSurveysIfNeeded();
      if(!owns())return;
      if(!SURVEYS_LOADED)throw new Error(SURVEYS_LOAD_ERROR||'Os dados completos não estão disponíveis. Tente novamente.');
      var index=SURVEYS.findIndex(function(s){return s.id===id;});
      if(index<0||SURVEYS[index].summaryOnly===true||!Array.isArray(SURVEYS[index].questions))throw new Error('Formulário completo não encontrado. Nenhuma alteração foi feita.');
      var runners={start:surveyStart,finish:surveyFinish,reopen:surveyReopen,archive:surveyArchive,restore:surveyRestore,delete:surveyDelete,duplicate:surveyDuplicate,edit:surveyEdit,team:surveyTeam,pdf:surveyFormPdfDownload,clients:function(){completedClientsOpen(id);}};
      if(typeof runners[name]!=='function')throw new Error('Ação de pesquisa não reconhecida.');
      await runners[name](index);
    }catch(error){if(owns())alert('Não foi possível abrir esta ação: '+(error?.message||'Tente novamente.'));}
    finally{if(actionOwner===token){actionOwner=null;if(nav())nav().reset();if(data())data().invalidate();if(owns())go(route);}}
  }
  function page(scope,direction,route){
    if(!validScope(scope))return;var next=Math.max(0,(offsetByScope[scope]||0)+Number(direction)*PAGE_SIZE);offsetByScope[scope]=next;
    if(route!==currentRoute())return;go(route);
  }
  function validScope(scope){return ['open','completed','archived'].includes(scope);}
  function refresh(){pendingViews.clear();offsetByScope={open:0,completed:0,archived:0};if(nav())nav().reset();if(data())data().invalidate();var route=currentRoute();if(route)go(route);}
  function retry(){var route=currentRoute(),scope=SCOPES[route];if(!scope)return;var offset=offsetByScope[scope]||0;pendingViews.delete(scope+':'+offset);nav().retryPage(scope,offset,PAGE_SIZE).then(function(result){if(!result.error&&route===currentRoute())go(route);});}
  function retryCounts(){pendingViews.delete('counts');nav().loadCounts(true).then(function(value){if(value&&currentRoute())go(currentRoute());});}
  function onNavigate(key,previousKey){
    if(typeof legacyOnNavigate==='function')legacyOnNavigate.call(legacy,key,previousKey);
    if(['dashboard','surveys','surveys-done','surveys-archived','collect'].includes(key)&&previousKey&&!['dashboard','surveys','surveys-done','surveys-archived','collect'].includes(previousKey)){
      pendingViews.clear();offsetByScope={open:0,completed:0,archived:0};if(nav())nav().reset();
    }
  }
  function reset(){pendingViews.clear();actionOwner=null;offsetByScope={open:0,completed:0,archived:0};if(nav())nav().reset();if(typeof legacyReset==='function')legacyReset.call(legacy);}
  root.PP_SURVEY_NAV_UI={page:page,action:action,retry:retry,retryCounts:retryCounts,refresh:refresh};
  if(root.PP_ADMIN_NAV_UI){root.PP_ADMIN_NAV_UI.dashboard=dashboard;root.PP_ADMIN_NAV_UI.list=function(key){return list(SCOPES[key]||'open',key);};root.PP_ADMIN_NAV_UI.collectList=collectList;root.PP_ADMIN_NAV_UI.action=action;root.PP_ADMIN_NAV_UI.refresh=refresh;root.PP_ADMIN_NAV_UI.onNavigate=onNavigate;root.PP_ADMIN_NAV_UI.reset=reset;}
})(typeof window!=='undefined'?window:globalThis);
