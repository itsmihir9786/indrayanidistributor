-- =============================================================================
-- 0005_categories_and_rules.sql
-- Stage 1: 18 Official Categories + Uncategorised, Product Category Provenance,
-- and Admin-Editable Category Rules
-- =============================================================================

-- 1. Categories table (18 official categories in exact sort_order + hidden Uncategorised)
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  sort_order integer not null,
  icon_name text,
  is_hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_categories_updated_at on public.categories;
create trigger trg_categories_updated_at
  before update on public.categories
  for each row execute function public.set_updated_at();

-- Replace category list with the exact 18 + Uncategorised
delete from public.categories
where name not in (
  'Loose tablet', 'Tablet', 'Syrup', 'Injection 2ml', 'Injection 30 ml',
  'Iv 100 ml', 'Injection antibiotics', 'Syringes', 'Needles', 'Gloves',
  'Diaper', 'Rehab', 'Cream', 'Salines', 'Spray', 'Surgical', 'Dressing',
  'Sutures', 'Uncategorised'
);

insert into public.categories (name, slug, sort_order, icon_name, is_hidden)
values
  ('Loose tablet', 'loose-tablet', 1, 'loose_tablet', false),
  ('Tablet', 'tablet', 2, 'tablet', false),
  ('Syrup', 'syrup', 3, 'syrup', false),
  ('Injection 2ml', 'injection-2ml', 4, 'injection_2ml', false),
  ('Injection 30 ml', 'injection-30-ml', 5, 'injection_30ml', false),
  ('Iv 100 ml', 'iv-100-ml', 6, 'iv_100ml', false),
  ('Injection antibiotics', 'injection-antibiotics', 7, 'injection_antibiotics', false),
  ('Syringes', 'syringes', 8, 'syringes', false),
  ('Needles', 'needles', 9, 'needles', false),
  ('Gloves', 'gloves', 10, 'gloves', false),
  ('Diaper', 'diaper', 11, 'diaper', false),
  ('Rehab', 'rehab', 12, 'rehab', false),
  ('Cream', 'cream', 13, 'cream', false),
  ('Salines', 'salines', 14, 'salines', false),
  ('Spray', 'spray', 15, 'spray', false),
  ('Surgical', 'surgical', 16, 'surgical', false),
  ('Dressing', 'dressing', 17, 'dressing', false),
  ('Sutures', 'sutures', 18, 'sutures', false),
  ('Uncategorised', 'uncategorised', 99, 'uncategorised', true)
on conflict (name) do update set
  slug = excluded.slug,
  sort_order = excluded.sort_order,
  icon_name = excluded.icon_name,
  is_hidden = excluded.is_hidden;

-- 2. Add category provenance columns to products & preserve legacy_category
alter table public.products
  add column if not exists legacy_category text,
  add column if not exists category_source text not null default 'rule' check (category_source in ('rule', 'manual')),
  add column if not exists category_confidence numeric(4, 3) check (category_confidence is null or (category_confidence >= 0 and category_confidence <= 1)),
  add column if not exists category_review_reason text;

-- Preserve original category into legacy_category once (idempotent)
update public.products
set legacy_category = category
where legacy_category is null
  and category is not null;

create index if not exists idx_products_active_category_stock
  on public.products (active, category, stock_status);

create index if not exists idx_products_category_review
  on public.products (category_source, category_confidence);

-- 3. Editable category_rules table
create table if not exists public.category_rules (
  id uuid primary key default gen_random_uuid(),
  pattern text not null,
  match_type text not null default 'keyword' check (match_type in ('keyword', 'regex')),
  field text not null default 'name' check (field in ('name', 'pack', 'name_or_pack')),
  category text not null references public.categories(name) on update cascade on delete restrict,
  priority integer not null default 100,
  confidence numeric(4, 3) not null default 0.90 check (confidence >= 0 and confidence <= 1),
  enabled boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_category_rules_priority
  on public.category_rules (enabled, priority asc);

drop trigger if exists trg_category_rules_updated_at on public.category_rules;
create trigger trg_category_rules_updated_at
  before update on public.category_rules
  for each row execute function public.set_updated_at();

-- Seed default category_rules only if table is currently empty
insert into public.category_rules (pattern, match_type, field, category, priority, confidence, enabled, notes)
select v.pattern, v.match_type, v.field, v.category, v.priority, v.confidence, v.enabled, v.notes
from (
  values
    ('\b(knee\s*cap|ls\s*belt|lumbar|hernia\s*belt|abdominal\s*belt|rib\s*belt|pelvic|cervical\s*collar|cerv\.?\s*(?:collar|pillow|trac)|collar|brace|splint|spiln|support|supp\b|binder|arm\s*sling|clavicle|walker|crutch|crutches|walking\s*stick|wheel\s*chair|wheelchair|commode|bed\s*pan|bedpen|urinal\s*pot|air\s*bed|water\s*bed|hot\s*water\s*bag|heating\s*pad|ice\s*bag|steam\s*inhaler|vapori[sz]er|nebuli[sz]er|ox[iy]meter|thermometer|digi\.?\s*thermo|bp\s*apparatus|bp\s*monitor|weight\s*machine|weighing\s*scale|stethoscope|traction|orthopaedic|ortho|posture\s*corrector|finger\s*cot|insole|heel\s*cushion|coccyx|backrest|ramp|stocking|varicose|v\.\s*vein|wrist\s*band|ankle\s*wrap|anklet|elbow\s*band|shoulder\s*immob(?:lizer|ilizer)?|knee\s*immob\.?|tummy\s*trimer|cock\s*up|taylor\s*brace|cpap)\b', 'regex', 'name', 'Rehab', 10, 0.94, true, 'Orthopaedic belts, braces, collars, splints, supports, walkers, rehab & homecare devices'),
    ('\b(diaper|diapers|adult\s*diaper|diaper\s*pant|diaper\s*pants|under\s*pads?)\b', 'regex', 'name', 'Diaper', 15, 0.96, true, 'Adult diapers and underpads'),
    ('\b(glove|gloves|underglove|nitrile)\b', 'regex', 'name', 'Gloves', 20, 0.96, true, 'Surgical, latex and nitrile examination gloves'),
    ('\b(suture|sutures|catgut|chromic|plain\s*catgut|silk\b(?!o)|mersilk|prolene|vicryl|ethilon|ethibond|monocryl|trulon|polyglactin|pds\b|nylon\s*suture|merisilk|trusilk|surgicryl|trugut|trulene)\b', 'regex', 'name', 'Sutures', 25, 0.95, true, 'Surgical sutures (catgut, silk, prolene, vicryl, ethilon, ethibond)'),
    ('\b(syringe|syringes|dispovan|insulin\s*syringe|tuberculin\s*syringe|pfs\s*syringe)\b', 'regex', 'name', 'Syringes', 30, 0.96, true, 'Disposable, insulin and PFS syringes'),
    ('\b(needle|needles|hypodermic|scalp\s*vein|butterfly\s*needle|spinal\s*needle|cannula|venflon|neoflon|intracath)\b', 'regex', 'name', 'Needles', 35, 0.93, true, 'Hypodermic/spinal needles, scalp vein sets, IV cannulas'),
    ('\b(spray|sprays|nasal\s*spray|aerosol|inhaler|rotacap|rotacaps|respule|respules|budesules|nasal\s*drops?)\b', 'regex', 'name', 'Spray', 40, 0.93, true, 'Pain sprays, nasal sprays/drops, inhalers & respules'),
    ('\b(bandage|bandages|crepe\s*ban\.?|elastic\s*ban\.?|gauze|bactigauze|dressing|g-?dress|tegaderm|fixomull|duod[re]+m|patch|plaster|micropore|dynaplast|leukoplast|paper\s*tape|surgical\s*tape|transpore|tape|cotton\s*roll|absorbent\s*cotton|cotton\s*wool|cotton\s*pad|swab|swabs|alcohol\s*swab|gamjee|tulle|bactigras|bactigrass|paraffin\s*gauze|roller\s*bandage|orthoban|soft\s*roll|cast\s*padding|pop\s*bandage|gypsona|bell\s*cast|primecast|theruptor|band\s*aid|adhesive\s*tape|ioban|kollagen|abd\s*mop|bed\s*wipes?)\b', 'regex', 'name', 'Dressing', 45, 0.93, true, 'Bandages, gauze, cotton, plasters, tapes, mops and swabs'),
    ('(?:\b(?:saline|normal\s*saline|sodium\s*chloride|nacl|dns|rl|ringer\s*lactate|ringers\s*lactate|dext\.?\s*\d+%|dextrose\s*\d|d5|d10|d25|isolytes?|plasmasol|haemaccel|sterile\s*water|denilyte|kabilyte|nirlyte|multiple\s*electrolytes?)|\bns\s*(?:\d+(?:\.\d+)?%|\d+\s*ml)|\b0\.9%|\b0\.45%)(?!\w)', 'regex', 'name', 'Salines', 50, 0.93, true, 'Normal saline, DNS, RL, dextrose and sterile electrolyte infusions'),
    ('\b(formalin|eusol|cutasept|sanitizer|bacillocid|bactorub|avaguard|cororid|surgical\s*spirit|hyposept|nicodin|aldine|g-dine|unidine|chlorhexidine|endomax|cidex|lyse|probe\s*cleaner|fsr\b|floquant(?:tm)?|autoquant|cleanzer\s*kit|reagent|rapid\s*kit|fastvue|bct\s*fluoride|clot\s*2ml|scrub|hme\s*filter|u-?drain|flat\s*drain|neuro\s*patties|statlock|laryngeal\s*mask|blood\s*tubing|feeding\s*bag|ecg\s*jelly|ecg\s*roll|breast\s*pump|g-?bone|truseal|vein-?o\s*line|double\s*lumen|epidural\s*set|epi-?kit|electro\s*surgi|dermi\s*marker|face\s*shield|enema)\b|\b(?:povidine|povidone|betadine)\s+\d+(?:\.\d+)?%\s*(?:sol|solution)\b|\bmeri\.(?=\s|$)|\bcel\.', 'regex', 'name', 'Surgical', 52, 0.92, true, 'Surgical antiseptics, scrubs, diagnostic reagents, lab tubes & OT consumables'),
    ('\b(cream|crm|oint|ointment|lotion|paste|balm|emulgel|liniment|jelly|soap|facewash|shampoo)\b|(?:^|[^a-z])(?!softgel)(?:[a-z]*gel)\b', 'regex', 'name', 'Cream', 55, 0.91, true, 'Topical creams, ointments, gels, lotions, pastes, jellies & medicated soaps'),
    ('\b(syp|syr|syrup|susp|suspn|suspension|elixir|oral\s*drops?|paed\s*drops?|ear\s*drops?|eye\s*drops?|eye/ear\s*\d*\s*ml\s*drop|drops?|drop|liquid|oral\s*soln|solution|expectorant|gargle|mouth\s*wash|mouthwash|tonic)\b', 'regex', 'name', 'Syrup', 60, 0.92, true, 'Syrups, suspensions, oral/eye/ear drops, tonics and solutions'),
    ('\b(iv\b(?!\s*set)|i\.v\.(?!\s*set)|infusion|mannitol|albumin|albumax|alburel|albusun|aminoden|aminoven|aminowel|voluven|reomix|tna\s*central|fibroban|metrogyl\s*100|paracetamol\s*iv|ofloxacin\s*iv|ciprofloxacin\s*iv|levofloxacin\s*iv|fluconazole\s*iv|linezolid\s*iv|(?:100|200|250|300|400|500|1000|1500)\s*ml\s*(?:iv|inf|inj|bottle|btl))\b', 'regex', 'name_or_pack', 'Iv 100 ml', 65, 0.90, true, 'IV infusions and 100ml+ parenteral bottles'),
    ('\b(ceftriaxone|amoxiclav|amoxycillin|amoxicillin|clavulanate|clavunate|cefotaxime|ampicillin|gentamicin|amikacin|meropenem|piperacillin|tazobactam|tazobactum|cefoperazone|cefoparazone|sulbactam|sulbactum|cefuroxime|ceftazidime|avibact[au]m|doxycycline|azithromycin|ciprofloxacin|ofloxacin|levofloxacin|moxifloxacin|vancomycin|teicoplanin|linezolid|clindamycin|colistin|polymyxin|ertapenem|imipenem|cilastatin|doripenem|tigecycline|cefepime|cefazolin|ceftizoxime|ornidazole|tinidazole|fluconazole|voriconazole|amphotericin|caspofungin|micafungin|netilmicin|tobramycin|streptomycin|kanamycin|aztreonam|clarithromycin|ceftri|mero|tazact|monocef|taxim|augmentin|mikacin)\b', 'regex', 'name', 'Injection antibiotics', 70, 0.90, true, 'Antibiotic injections and vials'),
    ('\b(?:10|15|20|25|30|40|50)\s*ml\b', 'regex', 'name_or_pack', 'Injection 30 ml', 75, 0.86, true, 'Multi-dose injection vials (10ml to 50ml)'),
    ('\b(?:0\.5|1|1\.5|2|2\.5|3|4|5)\s*ml\b', 'regex', 'name_or_pack', 'Injection 2ml', 80, 0.86, true, 'Small ampoule/vial injections (0.5ml to 5ml)'),
    ('\b(surgical|catheter|cath\b|polycath|foley|silko\s*cath|ryles|feeding\s*tube|suction\s*tube|endotracheal|et\s*tube|e\.?\s*tube|tt\s*tube|pt\s*tube|tracheostomy|urobag|urine\s*bag|iv\s*set|i\.v\.\s*set|bt\s*set|blood\s*set|drip\s*set|extension\s*line|smartsite|three\s*way|3\s*way|3way|neb\s*mask|vented\s*mask|high-con\s*mask|oxygen\s*mask|face\s*mask|surgical\s*mask|n95|bouffant|head\s*cap|surgeon\s*cap|ot\s*cap|gown|drape|blade|scalpel|b\.p\.\s*blade|skin\s*stapler|stapler|liga\s*clip|mucus\s*ex(?:tr)?actor|romovac|drainage|speculum|clamp|forcep|scissor|cord\s*clamp|colostomy|ecg\s*electrodes?|lancet|glucometer|test\s*strip|rapid\s*kit|reagent|fsr\b|floquant|autoquant|cleanzer\s*kit|airways?|guedel|ambu\s*bag|bain\s*circuit|bipep\s*tubing|asepto\s*pump|nasal\s*pack|netcell|tubal\s*rings?|steril|autoclave|disposable\s*apron|shoe\s*cover|umbilical|pcn\s*catheter|double\s*j|dj\s*stent|triple\s*lumen|cvp\s*manometer|stylet|guide\s*wire|guidewire|camera\s*cover|cable\s*cover|hernia\s*kit|blood\s*mixer|hydrogen\s*peroxide|bacillocid|bactorub|avaguard|cororid|surgical\s*spirit)\b|\bmeri\.(?=\s|$)', 'regex', 'name', 'Surgical', 85, 0.90, true, 'Surgical disposables, catheters, tubes, sets, masks, blades, diagnostic kits & disinfectants'),
    ('\b(loose\s*tab|loose\s*tablet|jar\s*tab)\b', 'regex', 'name_or_pack', 'Loose tablet', 90, 0.92, true, 'Explicit loose/jar tablet indicators'),
    ('(?:\b|\d)(tab|tabs|tablet|tablets|chewtabs?|cap|caps|capsule|capsules|softgel|softgels|lozenge|lozenges)\b', 'regex', 'name', 'Tablet', 95, 0.92, true, 'Tablets and capsules')
) as v(pattern, match_type, field, category, priority, confidence, enabled, notes)
where not exists (select 1 from public.category_rules);

-- 4. RLS policies for categories and category_rules
alter table public.categories enable row level security;
alter table public.category_rules enable row level security;

drop policy if exists admin_all_categories on public.categories;
create policy admin_all_categories on public.categories
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists admin_all_category_rules on public.category_rules;
create policy admin_all_category_rules on public.category_rules
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 5. Fast category count RPC for homepage (in-stock active products, excludes hidden Uncategorised)
create or replace function public.get_public_category_counts()
returns table (
  name text,
  slug text,
  sort_order integer,
  icon_name text,
  in_stock_count bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    c.name,
    c.slug,
    c.sort_order,
    c.icon_name,
    count(p.id)::bigint as in_stock_count
  from public.categories c
  left join public.products p
    on p.category = c.name
    and p.active = true
    and p.stock_status = 'in_stock'
  where c.is_hidden = false
  group by c.id, c.name, c.slug, c.sort_order, c.icon_name
  order by c.sort_order asc;
$$;

revoke all on function public.get_public_category_counts() from public;
grant execute on function public.get_public_category_counts() to service_role;

grant all on table public.categories, public.category_rules to service_role, authenticated;
