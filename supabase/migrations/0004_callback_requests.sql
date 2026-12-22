-- Callback requests for existing buyers without a registered mobile number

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

alter table public.callback_requests enable row level security;

create policy "Admin full access callback_requests"
  on public.callback_requests for all
  using (public.is_admin())
  with check (public.is_admin());
