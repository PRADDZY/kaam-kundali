create table public.kk_schema_version (
  version integer primary key
);
insert into public.kk_schema_version values (1);

create table public.kk_portfolios (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  recovery_hash text not null unique,
  demo boolean not null default false,
  current_version integer not null default 0,
  status text not null default 'draft' check (status in ('draft', 'published', 'withdrawn', 'deleting'))
);

create table public.kk_sessions (
  session_hash text primary key,
  portfolio_id uuid not null references public.kk_portfolios(id) on delete cascade,
  expires_at timestamptz not null
);

create index kk_sessions_portfolio on public.kk_sessions (portfolio_id);

create table public.kk_assets (
  id uuid primary key default gen_random_uuid(),
  portfolio_id uuid not null references public.kk_portfolios(id) on delete cascade,
  digest text not null,
  storage_key text not null unique,
  width integer not null check (width > 0),
  height integer not null check (height > 0),
  ready boolean not null default false,
  purging boolean not null default false,
  reserved_at timestamptz not null default now(),
  unique (portfolio_id, digest)
);

create table public.kk_publications (
  portfolio_id uuid not null references public.kk_portfolios(id) on delete cascade,
  version integer not null,
  idempotency_key uuid not null,
  expected_version integer not null,
  manifest jsonb not null,
  created_at timestamptz not null default now(),
  primary key (portfolio_id, version),
  unique (portfolio_id, idempotency_key)
);

create table public.kk_rate_windows (
  operation text not null,
  bucket text not null,
  starts_at timestamptz not null,
  requests integer not null,
  primary key (operation, bucket, starts_at)
);

alter table public.kk_schema_version enable row level security;
alter table public.kk_portfolios enable row level security;
alter table public.kk_sessions enable row level security;
alter table public.kk_assets enable row level security;
alter table public.kk_publications enable row level security;
alter table public.kk_rate_windows enable row level security;

revoke all on public.kk_schema_version, public.kk_portfolios, public.kk_sessions,
  public.kk_assets, public.kk_publications, public.kk_rate_windows from public, anon, authenticated;
grant select on public.kk_schema_version to service_role;
grant select, insert, update, delete on public.kk_portfolios, public.kk_sessions,
  public.kk_assets, public.kk_publications, public.kk_rate_windows to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('kaam-kundali', 'kaam-kundali', false, 1048576, array['image/webp']);

create function public.kk_create_owner(
  p_slug text, p_recovery text, p_session text, p_expires timestamptz
) returns public.kk_portfolios
language plpgsql set search_path = '' as $$
declare portfolio public.kk_portfolios;
begin
  insert into public.kk_portfolios (slug, recovery_hash) values (p_slug, p_recovery) returning * into portfolio;
  insert into public.kk_sessions (session_hash, portfolio_id, expires_at)
    values (p_session, portfolio.id, p_expires);
  return portfolio;
end;
$$;

create function public.kk_rate_limit(
  p_operation text, p_ip text, p_session text, p_ip_limit integer,
  p_session_limit integer, p_global_limit integer
) returns boolean
language plpgsql set search_path = '' as $$
declare
  start_time timestamptz := date_bin(interval '10 minutes', now(), timestamptz '2026-01-01 00:00:00+00');
  bucket_names text[] := array['global', 'ip:' || p_ip];
  bucket_limits integer[] := array[p_global_limit, p_ip_limit];
  i integer;
  used integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('kk-rate:' || p_operation, 0));
  if p_session is not null then
    bucket_names := array_append(bucket_names, 'session:' || p_session);
    bucket_limits := array_append(bucket_limits, p_session_limit);
  end if;
  for i in 1..cardinality(bucket_names) loop
    select requests into used from public.kk_rate_windows
      where operation = p_operation and bucket = bucket_names[i] and starts_at = start_time;
    if coalesce(used, 0) >= bucket_limits[i] then return false; end if;
  end loop;
  delete from public.kk_rate_windows where operation = p_operation and starts_at < start_time;
  insert into public.kk_rate_windows (operation, bucket, starts_at, requests)
    select p_operation, unnest(bucket_names), start_time, 1
    on conflict (operation, bucket, starts_at) do update
      set requests = kk_rate_windows.requests + 1;
  return true;
end;
$$;

create function public.kk_reserve_asset(
  p_portfolio uuid, p_digest text, p_width integer, p_height integer, p_id uuid
) returns public.kk_assets
language plpgsql set search_path = '' as $$
declare
  portfolio_status text;
  asset public.kk_assets;
begin
  select status into portfolio_status from public.kk_portfolios where id = p_portfolio for update;
  if not found or portfolio_status = 'deleting' then raise exception 'KK_NOT_FOUND'; end if;
  select * into asset from public.kk_assets where portfolio_id = p_portfolio and digest = p_digest for update;
  if found then
    if asset.purging then raise exception 'KK_ASSET_PURGING'; end if;
    update public.kk_assets set reserved_at = now() where id = asset.id returning * into asset;
    return asset;
  end if;
  insert into public.kk_assets (id, portfolio_id, digest, storage_key, width, height)
    values (p_id, p_portfolio, p_digest, p_portfolio::text || '/' || p_id::text || '.webp', p_width, p_height)
    returning * into asset;
  return asset;
end;
$$;

create function public.kk_mark_stale_assets(p_portfolio uuid)
returns table (id uuid, storage_key text)
language plpgsql set search_path = '' as $$
begin
  perform 1 from public.kk_portfolios where kk_portfolios.id = p_portfolio and status <> 'deleting' for update;
  if not found then return; end if;
  return query
    with unused as (
      select a.id from public.kk_assets a
        where a.portfolio_id = p_portfolio and (a.purging or a.reserved_at < now() - interval '24 hours')
          and not exists (
            select 1 from public.kk_publications v, jsonb_array_elements(v.manifest -> 'projects') as project
              where v.portfolio_id = p_portfolio and (project -> 'assetIds') ? a.id::text
          )
        order by a.reserved_at, a.id limit 100
    )
    update public.kk_assets a set ready = false, purging = true
      from unused where a.id = unused.id returning a.id, a.storage_key;
end;
$$;

create function public.kk_publish(
  p_portfolio uuid, p_expected integer, p_key uuid, p_manifest jsonb
) returns integer
language plpgsql set search_path = '' as $$
declare
  owner_row public.kk_portfolios;
  previous public.kk_publications;
  next_version integer;
begin
  select * into owner_row from public.kk_portfolios where id = p_portfolio for update;
  if not found or owner_row.status = 'deleting' then raise exception 'KK_NOT_FOUND'; end if;
  select * into previous from public.kk_publications where portfolio_id = p_portfolio and idempotency_key = p_key;
  if found then
    if previous.expected_version <> p_expected or previous.manifest <> p_manifest then
      raise exception 'KK_CONFLICT';
    end if;
    if owner_row.status <> 'published' or owner_row.current_version <> previous.version then
      raise exception 'KK_CONFLICT';
    end if;
    return previous.version;
  end if;
  if owner_row.current_version <> p_expected then raise exception 'KK_CONFLICT'; end if;
  if exists (
    select 1 from jsonb_array_elements(p_manifest -> 'projects') as project,
      jsonb_array_elements_text(project -> 'assetIds') as asset_id
    where not exists (
      select 1 from public.kk_assets where id = asset_id::uuid and portfolio_id = p_portfolio and ready
    )
  ) then raise exception 'KK_UNKNOWN_ASSET'; end if;

  next_version := owner_row.current_version + 1;
  insert into public.kk_publications (portfolio_id, version, idempotency_key, expected_version, manifest)
    values (p_portfolio, next_version, p_key, p_expected, p_manifest);
  update public.kk_portfolios set current_version = next_version, status = 'published' where id = p_portfolio;
  return next_version;
end;
$$;

create function public.kk_publication(p_slug text)
returns table (slug text, version integer, demo boolean, manifest jsonb)
language sql stable set search_path = '' as $$
  select p.slug, v.version, p.demo, v.manifest
    from public.kk_portfolios p join public.kk_publications v
      on v.portfolio_id = p.id and v.version = p.current_version
    where p.slug = p_slug and p.status = 'published';
$$;

create function public.kk_media(p_slug text, p_asset uuid)
returns text
language sql stable set search_path = '' as $$
  select a.storage_key from public.kk_portfolios p
    join public.kk_publications v on v.portfolio_id = p.id and v.version = p.current_version
    join public.kk_assets a on a.portfolio_id = p.id and a.id = p_asset and a.ready
    where p.slug = p_slug and p.status = 'published' and exists (
      select 1 from jsonb_array_elements(v.manifest -> 'projects') as project
        where (project -> 'assetIds') ? p_asset::text
    );
$$;

create function public.kk_examples(p_category text, p_tags text[])
returns table (slug text, demo boolean, profile jsonb, project jsonb, matched_tags text[])
language sql stable set search_path = '' as $$
  with matching as (
    select p.slug, p.demo, v.manifest - 'projects' as profile, j.project, v.created_at,
      array(select tag from jsonb_array_elements_text(j.project -> 'tags') as tag where tag = any(p_tags)) as matches
    from public.kk_portfolios p
    join public.kk_publications v on v.portfolio_id = p.id and v.version = p.current_version
    cross join lateral jsonb_array_elements(v.manifest -> 'projects') as j(project)
    where p.status = 'published' and j.project ->> 'category' = p_category
  ), ranked as (
    select matching.*, row_number() over (partition by matching.slug
      order by cardinality(matches) desc, project ->> 'id') as per_portfolio
    from matching
  )
  select ranked.slug, ranked.demo, ranked.profile, ranked.project, matches from ranked
    where per_portfolio <= 3
    order by cardinality(matches) desc, created_at desc, ranked.slug asc, ranked.project ->> 'id' asc
    limit 24;
$$;

revoke all on function public.kk_create_owner(text,text,text,timestamptz),
  public.kk_rate_limit(text,text,text,integer,integer,integer), public.kk_mark_stale_assets(uuid),
  public.kk_reserve_asset(uuid,text,integer,integer,uuid), public.kk_publish(uuid,integer,uuid,jsonb),
  public.kk_publication(text), public.kk_media(text,uuid), public.kk_examples(text,text[])
  from public, anon, authenticated;
grant execute on function public.kk_create_owner(text,text,text,timestamptz),
  public.kk_rate_limit(text,text,text,integer,integer,integer), public.kk_mark_stale_assets(uuid),
  public.kk_reserve_asset(uuid,text,integer,integer,uuid), public.kk_publish(uuid,integer,uuid,jsonb),
  public.kk_publication(text), public.kk_media(text,uuid), public.kk_examples(text,text[]) to service_role;
