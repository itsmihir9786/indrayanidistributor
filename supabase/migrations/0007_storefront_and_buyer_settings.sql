-- Storefront settings, buyer rate isolation view, and buyer confirmation toggle

alter table public.app_settings
  add column if not exists show_mrp boolean not null default false,
  add column if not exists show_out_of_stock boolean not null default true,
  add column if not exists store_open boolean not null default true,
  add column if not exists announcement_text text,
  add column if not exists shop_timings text,
  add column if not exists min_order_message text,
  add column if not exists send_buyer_confirmations boolean not null default false,
  add column if not exists admin_sessions_revoked_at timestamptz;

-- Public-safe product projection (excludes rate and gst_percent)
create or replace view public.products_public_view as
select
  p.id,
  p.name,
  p.normalized_name,
  p.company,
  p.category,
  p.pack,
  p.hsn,
  p.mrp,
  p.stock_status,
  p.active,
  p.image_url,
  p.image_thumb_url
from public.products p
where p.active = true;

revoke all on public.products_public_view from anon, authenticated;
grant select on public.products_public_view to service_role;

-- Replace public search RPC without rate or gst_percent columns
drop function if exists public.search_products_public(text, text, text, text, int, int);

create or replace function public.search_products_public(
  query_text text default '',
  company_filter text default null,
  category_filter text default null,
  stock_filter text default null,
  page_num int default 1,
  page_size int default 40
)
returns table (
  id uuid,
  name text,
  company text,
  category text,
  pack text,
  hsn text,
  mrp numeric,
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
  lim := least(greatest(coalesce(page_size, 40), 1), 100);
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
