export const ORDERED_CATEGORIES = [
  'Loose tablet',
  'Tablet',
  'Syrup',
  'Injection 2ml',
  'Injection 30 ml',
  'Iv 100 ml',
  'Injection antibiotics',
  'Syringes',
  'Needles',
  'Gloves',
  'Diaper',
  'Rehab',
  'Cream',
  'Salines',
  'Spray',
  'Surgical',
  'Dressing',
  'Sutures',
] as const;

export const UNCATEGORISED_CATEGORY = 'Uncategorised' as const;

export type OfficialCategoryName = (typeof ORDERED_CATEGORIES)[number];
export type AnyCategoryName = OfficialCategoryName | typeof UNCATEGORISED_CATEGORY;

export const ALL_CATEGORY_NAMES: readonly AnyCategoryName[] = [
  ...ORDERED_CATEGORIES,
  UNCATEGORISED_CATEGORY,
] as const;

export const LOW_CONFIDENCE_THRESHOLD = 0.72;

export interface CategoryMeta {
  name: OfficialCategoryName;
  slug: string;
  sortOrder: number;
  iconKey:
    | 'loose_tablet'
    | 'tablet'
    | 'syrup'
    | 'injection_2ml'
    | 'injection_30ml'
    | 'iv_100ml'
    | 'injection_antibiotics'
    | 'syringes'
    | 'needles'
    | 'gloves'
    | 'diaper'
    | 'rehab'
    | 'cream'
    | 'salines'
    | 'spray'
    | 'surgical'
    | 'dressing'
    | 'sutures';
  shortHint: string;
}

export const CATEGORY_METADATA: readonly CategoryMeta[] = [
  { name: 'Loose tablet', slug: 'loose-tablet', sortOrder: 1, iconKey: 'loose_tablet', shortHint: 'Bulk & jar tablets' },
  { name: 'Tablet', slug: 'tablet', sortOrder: 2, iconKey: 'tablet', shortHint: 'Strips & capsules' },
  { name: 'Syrup', slug: 'syrup', sortOrder: 3, iconKey: 'syrup', shortHint: 'Syrups, drops & suspensions' },
  { name: 'Injection 2ml', slug: 'injection-2ml', sortOrder: 4, iconKey: 'injection_2ml', shortHint: 'Small ampoules (0.5–5 ml)' },
  { name: 'Injection 30 ml', slug: 'injection-30-ml', sortOrder: 5, iconKey: 'injection_30ml', shortHint: 'Multi-dose vials (10–50 ml)' },
  { name: 'Iv 100 ml', slug: 'iv-100-ml', sortOrder: 6, iconKey: 'iv_100ml', shortHint: 'IV infusions & 100 ml+ bottles' },
  { name: 'Injection antibiotics', slug: 'injection-antibiotics', sortOrder: 7, iconKey: 'injection_antibiotics', shortHint: 'Antibiotic vials & injections' },
  { name: 'Syringes', slug: 'syringes', sortOrder: 8, iconKey: 'syringes', shortHint: 'Disposable & insulin syringes' },
  { name: 'Needles', slug: 'needles', sortOrder: 9, iconKey: 'needles', shortHint: 'Needles, cannulas & scalp veins' },
  { name: 'Gloves', slug: 'gloves', sortOrder: 10, iconKey: 'gloves', shortHint: 'Surgical & examination gloves' },
  { name: 'Diaper', slug: 'diaper', sortOrder: 11, iconKey: 'diaper', shortHint: 'Adult diapers & underpads' },
  { name: 'Rehab', slug: 'rehab', sortOrder: 12, iconKey: 'rehab', shortHint: 'Braces, belts, walkers & ortho' },
  { name: 'Cream', slug: 'cream', sortOrder: 13, iconKey: 'cream', shortHint: 'Creams, ointments, gels & lotions' },
  { name: 'Salines', slug: 'salines', sortOrder: 14, iconKey: 'salines', shortHint: 'NS, DNS, RL & electrolyte fluids' },
  { name: 'Spray', slug: 'spray', sortOrder: 15, iconKey: 'spray', shortHint: 'Pain, nasal & antiseptic sprays' },
  { name: 'Surgical', slug: 'surgical', sortOrder: 16, iconKey: 'surgical', shortHint: 'Catheters, tubes, sets & instruments' },
  { name: 'Dressing', slug: 'dressing', sortOrder: 17, iconKey: 'dressing', shortHint: 'Bandages, gauze, cotton & tapes' },
  { name: 'Sutures', slug: 'sutures', sortOrder: 18, iconKey: 'sutures', shortHint: 'Catgut, silk, prolene & vicryl' },
] as const;

const SLUG_TO_CATEGORY = new Map<string, OfficialCategoryName>(
  CATEGORY_METADATA.map((c) => [c.slug, c.name])
);

const NAME_TO_META = new Map<string, CategoryMeta>(
  CATEGORY_METADATA.map((c) => [c.name.toLowerCase(), c])
);

export function resolveCategoryBySlug(slug: string): OfficialCategoryName | null {
  return SLUG_TO_CATEGORY.get(slug.trim().toLowerCase()) ?? null;
}

export function getCategoryMeta(name: string | null | undefined): CategoryMeta | null {
  if (!name) return null;
  return NAME_TO_META.get(name.trim().toLowerCase()) ?? null;
}

export function isOfficialCategory(name: string | null | undefined): name is OfficialCategoryName {
  if (!name) return false;
  return NAME_TO_META.has(name.trim().toLowerCase());
}
