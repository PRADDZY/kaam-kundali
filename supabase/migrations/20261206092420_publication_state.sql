alter table public.kk_portfolios
  add column state_revision integer not null default 0 check (state_revision >= 0);

-- Existing snapshots remain readable. Their legacy keys lack a state revision.
alter table public.kk_publications
  add column expected_state_revision integer check (expected_state_revision >= 0);

-- A rollout pauses owner writes while the app switches to these RPCs. The
-- existing public read RPCs remain available throughout the switch.
revoke execute on function public.kk_publish(uuid,integer,uuid,jsonb) from service_role;
revoke update on public.kk_portfolios, public.kk_assets from service_role;

alter function public.kk_reserve_asset(uuid,text,integer,integer,uuid)
  rename to kk_reserve_asset_v2;
alter function public.kk_reserve_asset_v2(uuid,text,integer,integer,uuid)
  security definer;
alter function public.kk_mark_stale_assets(uuid) rename to kk_mark_stale_assets_v2;
alter function public.kk_mark_stale_assets_v2(uuid) security definer;

create function public.kk_finish_asset_v2(p_portfolio uuid, p_asset uuid)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  completed uuid;
begin
  perform 1 from public.kk_portfolios where id = p_portfolio and status <> 'deleting' for update;
  if not found then raise exception 'KK_NOT_FOUND'; end if;
  update public.kk_assets set ready = true
    where id = p_asset and portfolio_id = p_portfolio and not purging
    returning id into completed;
  if not found then raise exception 'KK_ASSET_PURGING'; end if;
  return completed;
end;
$$;

create function public.kk_publish_v2(
  p_portfolio uuid, p_expected integer, p_expected_state_revision integer,
  p_key uuid, p_manifest jsonb
) returns public.kk_portfolios
language plpgsql security definer set search_path = '' as $$
declare
  owner_row public.kk_portfolios;
  previous public.kk_publications;
  next_version integer;
begin
  select * into owner_row from public.kk_portfolios where id = p_portfolio for update;
  if not found or owner_row.status = 'deleting' then raise exception 'KK_NOT_FOUND'; end if;
  if p_expected_state_revision is null then raise exception 'KK_CONFLICT'; end if;

  select * into previous from public.kk_publications where portfolio_id = p_portfolio and idempotency_key = p_key;
  if found then
    if previous.expected_version is distinct from p_expected
      or previous.expected_state_revision is distinct from p_expected_state_revision
      or previous.manifest is distinct from p_manifest
      or owner_row.status <> 'published'
      or owner_row.current_version <> previous.version
      or owner_row.state_revision <> previous.expected_state_revision + 1
    then raise exception 'KK_CONFLICT'; end if;
    return owner_row;
  end if;

  if owner_row.current_version is distinct from p_expected
    or owner_row.state_revision is distinct from p_expected_state_revision
  then raise exception 'KK_CONFLICT'; end if;
  if exists (
    select 1 from jsonb_array_elements(p_manifest -> 'projects') as project,
      jsonb_array_elements_text(project -> 'assetIds') as asset_id
    where not exists (
      select 1 from public.kk_assets
        where id = asset_id::uuid and portfolio_id = p_portfolio and ready and not purging
    )
  ) then raise exception 'KK_UNKNOWN_ASSET'; end if;

  next_version := owner_row.current_version + 1;
  insert into public.kk_publications (portfolio_id, version, idempotency_key,
    expected_version, expected_state_revision, manifest)
  values (p_portfolio, next_version, p_key, p_expected, p_expected_state_revision, p_manifest);
  update public.kk_portfolios
    set current_version = next_version, status = 'published', state_revision = state_revision + 1
    where id = p_portfolio returning * into owner_row;
  return owner_row;
end;
$$;

create function public.kk_withdraw_v2(p_portfolio uuid, p_expected_state_revision integer)
returns public.kk_portfolios
language plpgsql security definer set search_path = '' as $$
declare
  owner_row public.kk_portfolios;
begin
  select * into owner_row from public.kk_portfolios where id = p_portfolio for update;
  if not found or owner_row.status = 'deleting' then raise exception 'KK_NOT_FOUND'; end if;
  if owner_row.status <> 'published'
    or owner_row.state_revision is distinct from p_expected_state_revision
  then raise exception 'KK_CONFLICT'; end if;
  update public.kk_portfolios set status = 'withdrawn', state_revision = state_revision + 1
    where id = p_portfolio returning * into owner_row;
  return owner_row;
end;
$$;

create function public.kk_begin_delete_v2(p_portfolio uuid, p_expected_state_revision integer)
returns public.kk_portfolios
language plpgsql security definer set search_path = '' as $$
declare
  owner_row public.kk_portfolios;
begin
  select * into owner_row from public.kk_portfolios where id = p_portfolio for update;
  if not found then raise exception 'KK_NOT_FOUND'; end if;
  if owner_row.status = 'deleting' then return owner_row; end if;
  if owner_row.state_revision is distinct from p_expected_state_revision then raise exception 'KK_CONFLICT'; end if;
  update public.kk_portfolios set status = 'deleting', state_revision = state_revision + 1
    where id = p_portfolio returning * into owner_row;
  return owner_row;
end;
$$;

create function public.kk_finish_delete_v2(p_portfolio uuid)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  portfolio_status text;
begin
  select status into portfolio_status from public.kk_portfolios where id = p_portfolio for update;
  if not found then return true; end if;
  if portfolio_status <> 'deleting' or exists (
    select 1 from public.kk_assets where portfolio_id = p_portfolio
  ) then return false; end if;
  delete from public.kk_portfolios where id = p_portfolio;
  return true;
end;
$$;

create function public.kk_owner_publication_v2(p_portfolio uuid)
returns table (version integer, state_revision integer, status text, manifest jsonb)
language sql stable set search_path = '' as $$
  select p.current_version, p.state_revision, p.status, v.manifest
    from public.kk_portfolios p
    left join public.kk_publications v
      on v.portfolio_id = p.id and v.version = p.current_version and p.status <> 'deleting'
    where p.id = p_portfolio;
$$;

create function public.kk_owner_media_v2(
  p_portfolio uuid, p_asset uuid, p_version integer, p_state_revision integer
) returns table (version integer, state_revision integer, status text, storage_key text)
language sql stable set search_path = '' as $$
  select p.current_version, p.state_revision, p.status, a.storage_key
    from public.kk_portfolios p
    left join public.kk_publications v on v.portfolio_id = p.id and v.version = p.current_version
      and p.status in ('published', 'withdrawn')
      and p.current_version = p_version and p.state_revision = p_state_revision
    left join public.kk_assets a on a.portfolio_id = p.id and a.id = p_asset and a.ready and not a.purging
      and exists (
        select 1 from jsonb_array_elements(v.manifest -> 'projects') as project
          where (project -> 'assetIds') ? p_asset::text
      )
    where p.id = p_portfolio;
$$;

revoke all on function public.kk_reserve_asset_v2(uuid,text,integer,integer,uuid),
  public.kk_mark_stale_assets_v2(uuid), public.kk_finish_asset_v2(uuid,uuid),
  public.kk_publish_v2(uuid,integer,integer,uuid,jsonb), public.kk_withdraw_v2(uuid,integer),
  public.kk_begin_delete_v2(uuid,integer), public.kk_finish_delete_v2(uuid),
  public.kk_owner_publication_v2(uuid), public.kk_owner_media_v2(uuid,uuid,integer,integer)
  from public, anon, authenticated;

grant execute on function public.kk_reserve_asset_v2(uuid,text,integer,integer,uuid),
  public.kk_mark_stale_assets_v2(uuid), public.kk_finish_asset_v2(uuid,uuid),
  public.kk_publish_v2(uuid,integer,integer,uuid,jsonb), public.kk_withdraw_v2(uuid,integer),
  public.kk_begin_delete_v2(uuid,integer), public.kk_finish_delete_v2(uuid),
  public.kk_owner_publication_v2(uuid), public.kk_owner_media_v2(uuid,uuid,integer,integer)
  to service_role;

insert into public.kk_schema_version (version) values (2);
