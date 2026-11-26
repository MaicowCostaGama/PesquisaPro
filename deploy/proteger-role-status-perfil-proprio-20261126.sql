-- PesquisaPro — pré-requisito de segurança para RPCs que autorizam por profiles.role/status.
-- Os resultados informados mostraram UPDATE concedido a anon e authenticated.
-- Remove UPDATE do papel anon (não usado pela edição autenticada do app) e impede
-- a sessão de alterar o próprio papel/status ou inserir-se como papel de gestão.
-- Atualizações administrativas de outros perfis continuam sujeitas às policies/grants
-- existentes. Confirme policies e privilégios efetivos antes de aplicar em produção.
-- Aplique e valide esta proteção antes da migration de navegação paginada.

begin;

-- O papel anon não precisa alterar perfis; autenticados continuam usando as
-- permissões e policies existentes para operações administrativas autorizadas.
revoke update on table public.profiles from anon;
revoke update (role, status) on table public.profiles from anon;

create or replace function public.prevent_self_service_profile_role_status_change()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.id = v_uid and new.role in ('admin', 'admpro', 'coord', 'gerente') then
      raise exception 'Não é permitido criar o próprio perfil com papel de gestão.'
        using errcode = '42501';
    end if;
    return new;
  end if;

  if v_uid = old.id
     and (
       new.role is distinct from old.role
       or new.status is distinct from old.status
     ) then
    raise exception 'Não é permitido alterar o próprio papel ou status do perfil.'
      using errcode = '42501';
  end if;

  return new;
end;
$function$;

drop trigger if exists profiles_prevent_self_role_status_change
  on public.profiles;

create trigger profiles_prevent_self_role_status_change
before insert or update of role, status
on public.profiles
for each row
execute function public.prevent_self_service_profile_role_status_change();

commit;
