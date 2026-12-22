-- =============================================================================
-- 0002_rls_and_functions.sql
-- Row Level Security on every table, admin role helper, trigram search RPCs,
-- and Realtime publication for admin live alerts.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Admin role check helper
-- Grants admin if JWT app_metadata.role = 'admin' OR user exists in admin_users.
-- -----------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    or exists (
      select 1 from public.admin_users au where au.user_id = auth.uid()
    ),
    false
  );
$$;

-- -----------------------------------------------------------------------------
-- Enable Row Level Security on EVERY table
-- Public (anon) has NO direct table access; all public queries go through
-- hardened Next.js server routes using the service-role client.
-- -----------------------------------------------------------------------------
alter table public.buyers enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.grade_settings enable row level security;
alter table public.pending_registrations enable row level security;
alter table public.notification_logs enable row level security;
alter table public.import_logs enable row level security;
alter table public.app_settings enable row level security;
alter table public.verification_attempts enable row level security;
alter table public.admin_users enable row level security;

-- Drop & recreate policies cleanly for idempotency
do $$
declare
  tbl text;
  tables text[] := array[
    'buyers',
    'products',
    'orders',
    'order_items',
    'grade_settings',
    'pending_registrations',
    'notification_logs',
    'import_logs',
    'app_settings',
    'verification_attempts',
    'admin_users'
  ];
begin
  foreach tbl in array tables loop
    execute format('drop policy if exists admin_all_%I on public.%I;', tbl, tbl);
    execute format(
      'create policy admin_all_%I on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin());',
      tbl,
      tbl
    );
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- Trigram + prefix search for buyers (PUBLIC SAFE COLUMNS ONLY)
-- NEVER selects or returns phone, whatsapp, email, address, gstin, dlno, grade,
-- or grade_notes.
-- -----------------------------------------------------------------------------
create or replace function public.search_buyers_public(
  query_text text,
  max_results int default 8
)
returns table (
  id uuid,
  name text,
  type text,
  area text,
  city text
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  q text;
  lim int;
begin
  q := lower(regexp_replace(unaccent(coalesce(query_text, '')), '[^a-z0-9\s]', ' ', 'g'));
  q := trim(regexp_replace(q, '\s+', ' ', 'g'));
  lim := least(greatest(coalesce(max_results, 8), 1), 8);

  if length(q) < 2 then
    return;
  end if;

  return query
  select
    b.id,
    b.name,
    b.type,
    b.area,
    b.city
  from public.buyers b
  where b.active = true
    and (
      b.normalized_name like q || '%'
      or b.normalized_name like '% ' || q || '%'
      or b.normalized_name % q
      or similarity(b.normalized_name, q) >= 0.16
    )
  order by
    (b.normalized_name like q || '%') desc,
    (b.normalized_name like '% ' || q || '%') desc,
    similarity(b.normalized_name, q) desc,
    b.name asc
  limit lim;
end;
$$;

-- Revoke direct anon/authenticated execute on search_buyers_public if you want
-- strict server-route-only access (service_role bypasses execute restrictions, or
-- keep server-side calls via service_role). Let's restrict to service_role only.
revoke all on function public.search_buyers_public(text, int) from public;
grant execute on function public.search_buyers_public(text, int) to service_role;

-- -----------------------------------------------------------------------------
-- Trigram + prefix search for products with filters & pagination
-- -----------------------------------------------------------------------------
create or replace function public.search_products_public(
  query_text text default '',
  company_filter text default null,
  category_filter text default null,
  stock_filter text default null,
  page_num int default 1,
  page_size int default 24
)
returns table (
  id uuid,
  name text,
  company text,
  category text,
  pack text,
  hsn text,
  mrp numeric,
  rate numeric,
  gst_percent numeric,
  stock_status text,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  q text;
  lim int;
  off int;
begin
  q := lower(regexp_replace(unaccent(coalesce(query_text, '')), '[^a-z0-9\s]', ' ', 'g'));
  q := trim(regexp_replace(q, '\s+', ' ', 'g'));
  lim := least(greatest(coalesce(page_size, 24), 1), 100);
  off := (greatest(coalesce(page_num, 1), 1) - 1) * lim;

  return query
  with matched as (
    select
      p.id,
      p.name,
      p.company,
      p.category,
      p.pack,
      p.hsn,
      p.mrp,
      p.rate,
      p.gst_percent,
      p.stock_status,
      case
        when length(q) = 0 then 0::real
        else (
          case when p.normalized_name like q || '%' then 2.0 else 0.0 end
          + case when p.normalized_name like '% ' || q || '%' then 1.0 else 0.0 end
          + similarity(p.normalized_name, q)
        )::real
      end as rank_score
    from public.products p
    where p.active = true
      and (company_filter is null or company_filter = '' or p.company = company_filter)
      and (category_filter is null or category_filter = '' or p.category = category_filter)
      and (stock_filter is null or stock_filter = '' or p.stock_status = stock_filter)
      and (
        length(q) = 0
        or (length(q) = 1 and p.normalized_name like q || '%')
        or (
          length(q) >= 2 and (
            p.normalized_name like q || '%'
            or p.normalized_name like '%' || q || '%'
            or p.normalized_name % q
            or similarity(p.normalized_name, q) >= 0.16
            or coalesce(lower(p.company), '') like '%' || q || '%'
            or coalesce(lower(p.category), '') like '%' || q || '%'
          )
        )
      )
  )
  select
    m.id,
    m.name,
    m.company,
    m.category,
    m.pack,
    m.hsn,
    m.mrp,
    m.rate,
    m.gst_percent,
    m.stock_status,
    count(*) over() as total_count
  from matched m
  order by
    m.rank_score desc,
    (m.stock_status = 'out_of_stock') asc,
    m.name asc
  limit lim offset off;
end;
$$;

revoke all on function public.search_products_public(text, text, text, text, int, int) from public;
grant execute on function public.search_products_public(text, text, text, text, int, int) to service_role;

-- -----------------------------------------------------------------------------
-- Enable Supabase Realtime on orders & notification_logs for Admin live alerts
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orders'
    ) then
      alter publication supabase_realtime add table public.orders;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notification_logs'
    ) then
      alter publication supabase_realtime add table public.notification_logs;
    end if;
  end if;
end $$;
