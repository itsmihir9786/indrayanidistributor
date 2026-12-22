-- =============================================================================
-- Indrayani Distributor — Complete Idempotent Schema Setup (0001 - 0004)
-- Paste this entire file into Supabase Dashboard -> SQL Editor -> Run
-- =============================================================================

create extension if not exists pg_trgm;
create extension if not exists unaccent;
create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- Updated-at trigger helper
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 1. Buyers (Medical shops, hospitals, clinics)
-- Note: `grade` and `grade_notes` are INTERNAL ONLY and must NEVER be returned
-- to public routes, autocomplete, or buyer session payloads.
-- -----------------------------------------------------------------------------
create table if not exists public.buyers (
  id uuid primary key default gen_random_uuid(),
  external_code text unique,
  name text not null,
  normalized_name text not null,
  type text not null default 'medical' check (type in ('medical', 'hospital', 'clinic', 'other')),
  grade text check (grade in ('A', 'B', 'C', 'D', 'E', 'F')),
  grade_notes text,
  contact_person text,
  phone text,
  whatsapp text,
  email text,
  address text,
  area text,
  city text,
  gstin text,
  drug_licence_no text,
  active boolean not null default true,
  source_files text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_buyers_normalized_name_trgm
  on public.buyers using gin (normalized_name gin_trgm_ops);

create index if not exists idx_buyers_active_name
  on public.buyers (active, normalized_name);

create index if not exists idx_buyers_grade
  on public.buyers (grade);

create index if not exists idx_buyers_phone
  on public.buyers (phone);

drop trigger if exists trg_buyers_updated_at on public.buyers;
create trigger trg_buyers_updated_at
  before update on public.buyers
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 2. Products
-- -----------------------------------------------------------------------------
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  external_code text unique,
  name text not null,
  normalized_name text not null,
  company text,
  category text,
  pack text,
  hsn text,
  mrp numeric(12, 2) check (mrp is null or mrp >= 0),
  rate numeric(12, 2) not null default 0 check (rate >= 0),
  gst_percent numeric(5, 2) not null default 0 check (gst_percent >= 0 and gst_percent <= 100),
  stock_status text not null default 'in_stock' check (stock_status in ('in_stock', 'limited', 'out_of_stock')),
  active boolean not null default true,
  source_files text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_products_normalized_name_trgm
  on public.products using gin (normalized_name gin_trgm_ops);

create index if not exists idx_products_active_company_category
  on public.products (active, company, category);

create index if not exists idx_products_stock_status
  on public.products (stock_status);

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 3. Orders (readable ID: IND-0001, IND-0002, ...)
-- -----------------------------------------------------------------------------
create sequence if not exists public.order_number_seq start with 1 increment by 1;

create table if not exists public.orders (
  id text primary key default ('IND-' || lpad(nextval('public.order_number_seq')::text, 4, '0')),
  buyer_id uuid not null references public.buyers(id) on delete restrict,
  status text not null default 'new' check (
    status in ('new', 'pending_approval', 'confirmed', 'packed', 'dispatched', 'delivered', 'cancelled')
  ),
  payment_mode text not null default 'direct' check (payment_mode = 'direct'),
  notes text,
  subtotal_estimate numeric(12, 2),
  gst_estimate numeric(12, 2),
  total_estimate numeric(12, 2) not null default 0 check (total_estimate >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.orders
  add column if not exists subtotal_estimate numeric(12, 2),
  add column if not exists gst_estimate numeric(12, 2);

create index if not exists idx_orders_buyer_created
  on public.orders (buyer_id, created_at desc);

create index if not exists idx_orders_status_created
  on public.orders (status, created_at desc);

drop trigger if exists trg_orders_updated_at on public.orders;
create trigger trg_orders_updated_at
  before update on public.orders
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 4. Order Items (rate & name snapshotted on server at order placement)
-- -----------------------------------------------------------------------------
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id text not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name_snapshot text not null,
  pack_snapshot text,
  gst_percent_snapshot numeric(5, 2) not null default 0,
  qty integer not null check (qty > 0),
  rate_snapshot numeric(12, 2) not null check (rate_snapshot >= 0)
);

create index if not exists idx_order_items_order_id
  on public.order_items (order_id);

-- -----------------------------------------------------------------------------
-- 5. Grade Settings (Internal credit/approval rules per grade A-F)
-- -----------------------------------------------------------------------------
create table if not exists public.grade_settings (
  grade text primary key check (grade in ('A', 'B', 'C', 'D', 'E', 'F')),
  max_order_value numeric(12, 2) check (max_order_value is null or max_order_value >= 0),
  requires_approval boolean not null default false,
  blocked boolean not null default false,
  description text,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_grade_settings_updated_at on public.grade_settings;
create trigger trg_grade_settings_updated_at
  before update on public.grade_settings
  for each row execute function public.set_updated_at();

insert into public.grade_settings (grade, max_order_value, requires_approval, blocked, description)
values
  ('A', null, false, false, 'Top-tier regular buyer — unlimited order value, instant confirmation'),
  ('B', 100000, false, false, 'Reliable buyer — auto-confirmed up to ₹1,00,000'),
  ('C', 50000, false, false, 'Standard buyer — auto-confirmed up to ₹50,000'),
  ('D', 25000, true, false, 'Watchlist — requires manual distributor approval'),
  ('E', 10000, true, false, 'Strict credit control — requires manual approval, ₹10,000 limit'),
  ('F', 0, true, true, 'Blocked — buyer must contact distributor directly')
on conflict (grade) do nothing;

-- -----------------------------------------------------------------------------
-- 6. Pending Registrations ("Not listed? Request registration")
-- -----------------------------------------------------------------------------
create table if not exists public.pending_registrations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  type text not null default 'medical' check (type in ('medical', 'hospital', 'clinic', 'other')),
  contact_person text,
  phone text not null,
  whatsapp text,
  email text,
  address text,
  area text,
  city text,
  gstin text,
  drug_licence_no text,
  notes text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  approved_buyer_id uuid references public.buyers(id) on delete set null,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_pending_registrations_status
  on public.pending_registrations (status, created_at desc);

-- -----------------------------------------------------------------------------
-- 7. Notification Logs (Nodemailer & WhatsApp delivery audit & failures)
-- -----------------------------------------------------------------------------
create table if not exists public.notification_logs (
  id uuid primary key default gen_random_uuid(),
  order_id text references public.orders(id) on delete cascade,
  channel text not null check (channel in ('email', 'whatsapp')),
  recipient text not null,
  status text not null check (status in ('sent', 'failed', 'skipped')),
  attempts integer not null default 1,
  error_message text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_notification_logs_created
  on public.notification_logs (created_at desc);

create index if not exists idx_notification_logs_status
  on public.notification_logs (status, created_at desc);

-- -----------------------------------------------------------------------------
-- 8. Import Logs (CLI & /admin/import history)
-- -----------------------------------------------------------------------------
create table if not exists public.import_logs (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in ('buyers', 'products')),
  source_file text not null,
  total_rows integer not null default 0,
  inserted_count integer not null default 0,
  updated_count integer not null default 0,
  skipped_count integer not null default 0,
  error_count integer not null default 0,
  errors jsonb not null default '[]'::jsonb,
  imported_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_import_logs_created
  on public.import_logs (created_at desc);

-- -----------------------------------------------------------------------------
-- 9. App Settings (singleton configuration row)
-- -----------------------------------------------------------------------------
create table if not exists public.app_settings (
  id text primary key default 'default' check (id = 'default'),
  show_rates boolean not null default true,
  require_phone_verification boolean not null default true,
  admin_email text,
  admin_whatsapp text,
  shop_name text not null default 'Indrayani Distributor',
  shop_phone text,
  shop_whatsapp text,
  shop_address text,
  shop_gstin text,
  shop_dlno text,
  dispatch_cutoff text,
  delivery_areas text,
  return_policy_text text,
  updated_at timestamptz not null default now()
);

alter table public.app_settings
  add column if not exists shop_whatsapp text,
  add column if not exists dispatch_cutoff text,
  add column if not exists delivery_areas text,
  add column if not exists return_policy_text text;

drop trigger if exists trg_app_settings_updated_at on public.app_settings;
create trigger trg_app_settings_updated_at
  before update on public.app_settings
  for each row execute function public.set_updated_at();

insert into public.app_settings (id, show_rates, require_phone_verification, shop_name)
values ('default', true, true, 'Indrayani Distributor')
on conflict (id) do nothing;

-- -----------------------------------------------------------------------------
-- 10. Verification Attempts (5 failed attempts -> 15-minute lockout)
-- -----------------------------------------------------------------------------
create table if not exists public.verification_attempts (
  buyer_id uuid primary key references public.buyers(id) on delete cascade,
  failed_count integer not null default 0,
  locked_until timestamptz,
  last_attempt_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 11. Admin Users mapping (in addition to auth.users app_metadata.role = 'admin')
-- -----------------------------------------------------------------------------
create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  created_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 12. Callback Requests (existing buyers without a registered mobile number)
-- -----------------------------------------------------------------------------
create table if not exists public.callback_requests (
  id uuid primary key default gen_random_uuid(),
  reference_code text not null,
  buyer_id uuid references public.buyers(id) on delete set null,
  buyer_name text not null,
  phone text not null,
  notes text,
  cart_snapshot jsonb not null default '[]'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'called', 'resolved')),
  created_at timestamptz not null default now()
);

create index if not exists idx_callback_requests_created
  on public.callback_requests (status, created_at desc);

-- -----------------------------------------------------------------------------
-- 13. Admin Role Helper & Row Level Security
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
alter table public.callback_requests enable row level security;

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
    'admin_users',
    'callback_requests'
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

drop policy if exists "Admin full access callback_requests" on public.callback_requests;

-- -----------------------------------------------------------------------------
-- 14. Public Trigram Search RPCs (restricted to service_role)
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

revoke all on function public.search_buyers_public(text, int) from public;
grant execute on function public.search_buyers_public(text, int) to service_role;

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
-- 15. Realtime Publication for Admin Live Alerts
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

-- -----------------------------------------------------------------------------
-- 16. Sync any pre-created admin auth users into admin_users
-- -----------------------------------------------------------------------------
insert into public.admin_users (user_id, email)
select id, email from auth.users
where coalesce(raw_app_meta_data ->> 'role', '') = 'admin'
on conflict (user_id) do nothing;

-- -----------------------------------------------------------------------------
-- 17. Explicit Schema & Table Grants (required when default privileges omit them)
-- -----------------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;


