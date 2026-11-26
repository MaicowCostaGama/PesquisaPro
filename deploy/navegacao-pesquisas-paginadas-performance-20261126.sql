-- PesquisaPro — navegação paginada de pesquisas (migration aditiva)
-- Contrato: survey-navigation-data.js / survey-navigation-ui.js
-- Esta migration não lê nem devolve formulários, perfis ou eventos individuais.
-- Pré-condição de segurança: confirme que usuários não podem alterar seus
-- próprios campos profiles.role/profiles.status. As RPCs usam esses campos
-- para autorizar gestão; esta migration não altera policies/grants de profiles.

begin;

-- Arquivamento não existia no schema inicial. ADD COLUMN IF NOT EXISTS permite
-- aplicar a migration novamente sem falhar.
alter table public.surveys
  add column if not exists archived_at timestamptz;

-- Índice ordenado comum a todos os escopos, compatível com paginação por
-- created_at DESC, id DESC. A PK existente de survey_team já começa por
-- survey_id e serve às contagens de equipe.
create index if not exists surveys_navigation_page_created_id_idx
  on public.surveys (created_at desc, id desc);

-- As perguntas exibidas no resumo são as perguntas ativas da pesquisa.
create index if not exists survey_questions_navigation_active_survey_idx
  on public.survey_questions (survey_id)
  where is_active = true;

-- Índice parcial para as contagens agregadas de eventos válidos oficiais.
create index if not exists collection_events_navigation_valid_survey_idx
  on public.collection_events (survey_id)
  where status = 'valid' and is_calibration = false;

create or replace function public.admin_survey_navigation_page_v1(
  p_scope text,
  p_offset integer,
  p_limit integer
)
returns table (
  id uuid,
  name text,
  status text,
  archived_at timestamptz,
  created_at timestamptz,
  populacao integer,
  margem_erro numeric,
  nivel_confianca numeric,
  proporcao numeric,
  form_started boolean,
  form_approval_required boolean,
  question_count bigint,
  team_count bigint,
  valid_count bigint
)
language plpgsql
security definer
stable
set search_path = pg_catalog
as $function$
begin
  if p_scope is null or p_scope not in ('open', 'completed', 'archived') then
    raise exception 'invalid survey navigation scope'
      using errcode = '22023';
  end if;

  if p_offset is null or p_offset < 0 then
    raise exception 'p_offset must be greater than or equal to zero'
      using errcode = '22023';
  end if;

  if p_limit is null or p_limit < 1 or p_limit > 101 then
    raise exception 'p_limit must be between 1 and 101'
      using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.profiles as profile
    where profile.id = auth.uid()
      and profile.status = 'ativo'
      and profile.role in ('admin', 'admpro', 'coord', 'gerente')
  ) then
    raise exception 'not authorized'
      using errcode = '42501';
  end if;

  return query
    with page_rows as (
      select
        survey.id,
        survey.name,
        survey.status,
        survey.archived_at,
        survey.created_at,
        survey.populacao,
        survey.margem_erro,
        survey.nivel_confianca,
        survey.proporcao,
        survey.form_started,
        survey.form_approval_required
      from public.surveys as survey
      where
        (
          p_scope = 'open'
          and survey.archived_at is null
          and survey.status in ('rascunho', 'campo')
        )
        or (
          p_scope = 'completed'
          and survey.archived_at is null
          and survey.status = 'encerrada'
        )
        or (
          p_scope = 'archived'
          and survey.archived_at is not null
        )
      order by survey.created_at desc, survey.id desc
      limit p_limit
      offset p_offset
    )
    select
      page_rows.id,
      page_rows.name,
      page_rows.status,
      page_rows.archived_at,
      page_rows.created_at,
      page_rows.populacao,
      page_rows.margem_erro,
      page_rows.nivel_confianca,
      page_rows.proporcao,
      page_rows.form_started,
      page_rows.form_approval_required,
      (
        select count(*)::bigint
        from public.survey_questions as question
        where question.survey_id = page_rows.id
          and question.is_active = true
      ) as question_count,
      (
        select count(*)::bigint
        from public.survey_team as team
        where team.survey_id = page_rows.id
      ) as team_count,
      (
        select count(*)::bigint
        from public.collection_events as event
        where event.survey_id = page_rows.id
          and event.status = 'valid'
          and event.is_calibration = false
      ) as valid_count
    from page_rows
    order by page_rows.created_at desc, page_rows.id desc;
end;
$function$;

create or replace function public.admin_survey_navigation_counts_v1()
returns table (
  open_count bigint,
  field_count bigint,
  draft_count bigint,
  completed_count bigint,
  archived_count bigint
)
language plpgsql
security definer
stable
set search_path = pg_catalog
as $function$
begin
  if not exists (
    select 1
    from public.profiles as profile
    where profile.id = auth.uid()
      and profile.status = 'ativo'
      and profile.role in ('admin', 'admpro', 'coord', 'gerente')
  ) then
    raise exception 'not authorized'
      using errcode = '42501';
  end if;

  return query
    select
      count(*) filter (
        where survey.archived_at is null
          and survey.status in ('rascunho', 'campo')
      )::bigint as open_count,
      count(*) filter (
        where survey.archived_at is null
          and survey.status = 'campo'
      )::bigint as field_count,
      count(*) filter (
        where survey.archived_at is null
          and survey.status = 'rascunho'
      )::bigint as draft_count,
      count(*) filter (
        where survey.archived_at is null
          and survey.status = 'encerrada'
      )::bigint as completed_count,
      count(*) filter (
        where survey.archived_at is not null
      )::bigint as archived_count
    from public.surveys as survey;
end;
$function$;

comment on function public.admin_survey_navigation_page_v1(text, integer, integer) is
  'Retorna uma página de resumos agregados de pesquisas para gestão autorizada; não expõe formulários nem registros individuais.';
comment on function public.admin_survey_navigation_counts_v1() is
  'Retorna uma única linha com contagens agregadas de pesquisas para gestão autorizada.';

-- Remover EXECUTE herdado do padrão PUBLIC (e eventuais concessões prévias a
-- anon/service_role); a única concessão de aplicação é para authenticated.
revoke all on function public.admin_survey_navigation_page_v1(text, integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_survey_navigation_page_v1(text, integer, integer)
  to authenticated;

revoke all on function public.admin_survey_navigation_counts_v1()
  from public, anon, authenticated, service_role;
grant execute on function public.admin_survey_navigation_counts_v1()
  to authenticated;

commit;
