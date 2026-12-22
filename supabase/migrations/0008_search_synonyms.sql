-- Search synonyms / composition-to-brand mappings + trigram index on legacy_category

create table if not exists public.search_synonyms (
  id uuid primary key default gen_random_uuid(),
  term text not null,
  alias text not null,
  needs_review boolean not null default true,
  enabled boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_search_synonyms_term_alias_unique
  on public.search_synonyms (lower(term), lower(alias));

create index if not exists idx_search_synonyms_enabled
  on public.search_synonyms (enabled, needs_review);

alter table public.search_synonyms enable row level security;

revoke all on table public.search_synonyms from anon, authenticated;
grant all on table public.search_synonyms to service_role;

drop policy if exists "search_synonyms_service_only" on public.search_synonyms;
create policy "search_synonyms_service_only"
  on public.search_synonyms
  for all
  to service_role
  using (true)
  with check (true);

do $$
begin
  if exists (select 1 from pg_proc where proname = 'set_updated_at') then
    drop trigger if exists trg_search_synonyms_updated_at on public.search_synonyms;
    create trigger trg_search_synonyms_updated_at
      before update on public.search_synonyms
      for each row execute function public.set_updated_at();
  end if;
end $$;

-- Trigram index on legacy_category (holds Marg salt / composition strings) if pg_trgm is available
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_trgm') then
    execute 'create index if not exists idx_products_legacy_category_trgm on public.products using gin (coalesce(legacy_category, '''') gin_trgm_ops)';
  end if;
end $$;

-- Seed common generic-to-brand & salt synonyms (marked needs_review = true for owner verification)
insert into public.search_synonyms (term, alias, needs_review, enabled, notes)
values
  -- Paracetamol / Acetaminophen / PCM
  ('paracetamol', 'acetaminophen', true, true, 'Generic chemical alias'),
  ('paracetamol', 'pcm', true, true, 'Common pharmacy abbreviation'),
  ('paracetamol', 'para', true, true, 'Short salt name used in catalogue'),
  ('paracetamol', 'dolo', true, true, 'Popular paracetamol brand'),
  ('paracetamol', 'crocin', true, true, 'Popular paracetamol brand'),
  ('paracetamol', 'calpol', true, true, 'Paracetamol tablet/syrup brand'),
  ('paracetamol', 'pacimol', true, true, 'Paracetamol brand'),
  ('paracetamol', 'paracip', true, true, 'Cipla paracetamol brand'),
  ('paracetamol', 'febrex', true, true, 'Paracetamol cold/fever combo brand'),
  ('paracetamol', 'metacin', true, true, 'Paracetamol brand'),
  ('paracetamol', 'p 500', true, true, 'Common paracetamol 500mg brand/shorthand'),
  ('paracetamol', 'p 650', true, true, 'Common paracetamol 650mg brand/shorthand'),
  ('paracetamol', 'p500', true, true, 'Compact paracetamol 500mg shorthand'),
  ('paracetamol', 'p650', true, true, 'Compact paracetamol 650mg shorthand'),
  ('paracetamol', 'sumo', true, true, 'Nimesulide + paracetamol / pain relief brand'),
  ('paracetamol', 'fepanil', true, true, 'Paracetamol brand'),
  ('paracetamol', 'paraboost', true, true, 'In-stock paracetamol brand in catalogue'),
  ('paracetamol', 'cetacin', true, true, 'Paracetamol brand in catalogue'),
  ('paracetamol', 'glenpar', true, true, 'Glenmark paracetamol brand in catalogue'),
  ('paracetamol', 'himol', true, true, 'Loose paracetamol brand in catalogue'),
  ('paracetamol', 'neomol', true, true, 'Paracetamol IV/injection brand in catalogue'),
  ('paracetamol', 'cipmol', true, true, 'Cipla paracetamol IV brand in catalogue'),

  -- Ibuprofen
  ('ibuprofen', 'brufen', true, true, 'Popular ibuprofen brand'),
  ('ibuprofen', 'ibugesic', true, true, 'Cipla ibuprofen brand'),
  ('ibuprofen', 'combiflam', true, true, 'Ibuprofen + paracetamol brand'),
  ('ibuprofen', 'ibu', true, true, 'Common ibuprofen abbreviation'),

  -- Diclofenac
  ('diclofenac', 'voveran', true, true, 'Popular diclofenac brand'),
  ('diclofenac', 'dynapar', true, true, 'Diclofenac injection/tablet brand'),
  ('diclofenac', 'diclo', true, true, 'Short salt name used in catalogue'),
  ('diclofenac', 'dologesic', true, true, 'Micro Labs diclofenac + paracetamol brand'),
  ('diclofenac', 'diclogem', true, true, 'Diclofenac + paracetamol brand in catalogue'),

  -- Amoxicillin
  ('amoxicillin', 'amoxycillin', true, true, 'Alternate British spelling'),
  ('amoxicillin', 'mox', true, true, 'Popular amoxicillin brand'),
  ('amoxicillin', 'novamox', true, true, 'Cipla amoxicillin brand'),
  ('amoxicillin', 'almox', true, true, 'Alkem amoxicillin brand in catalogue'),
  ('amoxicillin', 'moxikem', true, true, 'Alkem amoxicillin brand in catalogue'),
  ('amoxicillin', 'augmentin', true, true, 'Amoxicillin + clavulanate brand'),
  ('amoxicillin', 'clavam', true, true, 'Amoxicillin + clavulanate brand'),

  -- Azithromycin
  ('azithromycin', 'azithral', true, true, 'Alembic azithromycin brand'),
  ('azithromycin', 'azee', true, true, 'Cipla azithromycin brand'),
  ('azithromycin', 'azicip', true, true, 'Cipla azithromycin brand in catalogue'),
  ('azithromycin', 'azax', true, true, 'Ranbaxy azithromycin brand in catalogue'),
  ('azithromycin', 'azivee', true, true, 'Vyali azithromycin brand in catalogue'),

  -- Cetirizine
  ('cetirizine', 'cetrizine', true, true, 'Common spelling variant'),
  ('cetirizine', 'cetzine', true, true, 'Popular cetirizine brand'),
  ('cetirizine', 'okacet', true, true, 'Cipla cetirizine brand'),
  ('cetirizine', 'alerid', true, true, 'Cipla cetirizine brand'),
  ('cetirizine', 'incid', true, true, 'Cetirizine brand'),

  -- Pantoprazole
  ('pantoprazole', 'pan', true, true, 'Short brand / generic shorthand'),
  ('pantoprazole', 'pan 40', true, true, 'Alkem pantoprazole 40mg brand'),
  ('pantoprazole', 'pantocid', true, true, 'Sun Pharma pantoprazole brand'),
  ('pantoprazole', 'pantop', true, true, 'Aristo pantoprazole brand'),
  ('pantoprazole', 'pantozen', true, true, 'Pantoprazole brand in catalogue'),
  ('pantoprazole', 'pantodac', true, true, 'Zydus pantoprazole brand'),

  -- Omeprazole
  ('omeprazole', 'omez', true, true, 'Dr Reddy omeprazole brand'),
  ('omeprazole', 'ocid', true, true, 'Zydus omeprazole brand'),
  ('omeprazole', 'omesec', true, true, 'Omeprazole brand'),

  -- Metformin
  ('metformin', 'glycomet', true, true, 'USV metformin brand'),
  ('metformin', 'glucophage', true, true, 'Metformin brand'),
  ('metformin', 'glyciphage', true, true, 'Franco-Indian metformin brand'),
  ('metformin', 'obimet', true, true, 'Metformin brand'),

  -- Amlodipine
  ('amlodipine', 'amlong', true, true, 'Micro Labs amlodipine brand'),
  ('amlodipine', 'amlopres', true, true, 'Cipla amlodipine brand'),
  ('amlodipine', 'stamlo', true, true, 'Dr Reddy amlodipine brand'),
  ('amlodipine', 'amlovas', true, true, 'Macleods amlodipine brand'),

  -- ORS
  ('ors', 'oral rehydration', true, true, 'Full generic description'),
  ('ors', 'electral', true, true, 'FDC ORS brand'),
  ('ors', 'enerzal', true, true, 'Oral rehydration energy drink brand'),
  ('ors', 'walyte', true, true, 'Wallace ORS brand')
on conflict ((lower(term)), (lower(alias))) do nothing;
