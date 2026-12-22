import {
  LOW_CONFIDENCE_THRESHOLD,
  UNCATEGORISED_CATEGORY,
  type AnyCategoryName,
} from './constants';

export type RuleMatchType = 'keyword' | 'regex';
export type RuleField = 'name' | 'pack' | 'name_or_pack';

export interface CategoryRuleDefinition {
  id?: string;
  pattern: string;
  match_type: RuleMatchType;
  field: RuleField;
  category: AnyCategoryName;
  priority: number;
  enabled: boolean;
  confidence?: number;
  notes?: string | null;
}

export interface ClassifiableProduct {
  id?: string;
  name: string;
  pack?: string | null;
  company?: string | null;
  category?: string | null;
  legacy_category?: string | null;
  category_source?: 'rule' | 'manual' | string | null;
}

export interface ClassificationResult {
  category: AnyCategoryName;
  confidence: number;
  needsReview: boolean;
  reviewReason: string | null;
  matchedRulePattern: string | null;
}

/**
 * Default ordered classification rules.
 * Lower priority number = evaluated earlier.
 * Kept in sync with `0005_categories_and_rules.sql`.
 */
export const DEFAULT_CATEGORY_RULES: readonly CategoryRuleDefinition[] = [
  // 1. Rehab (must run before Tablet so "Knee Cap" is not matched as "Cap")
  {
    pattern:
      '\\b(knee\\s*cap|ls\\s*belt|lumbar|hernia\\s*belt|abdominal\\s*belt|rib\\s*belt|pelvic|cervical\\s*collar|cerv\\.?\\s*(?:collar|pillow|trac)|collar|brace|splint|spiln|support|supp\\b|binder|arm\\s*sling|clavicle|walker|crutch|crutches|walking\\s*stick|wheel\\s*chair|wheelchair|commode|bed\\s*pan|bedpen|urinal\\s*pot|air\\s*bed|water\\s*bed|hot\\s*water\\s*bag|heating\\s*pad|ice\\s*bag|steam\\s*inhaler|vapori[sz]er|nebuli[sz]er|ox[iy]meter|thermometer|digi\\.?\\s*thermo|bp\\s*apparatus|bp\\s*monitor|weight\\s*machine|weighing\\s*scale|stethoscope|traction|orthopaedic|ortho|posture\\s*corrector|finger\\s*cot|insole|heel\\s*cushion|coccyx|backrest|ramp|stocking|varicose|v\\.\\s*vein|wrist\\s*band|ankle\\s*wrap|anklet|elbow\\s*band|shoulder\\s*immob(?:lizer|ilizer)?|knee\\s*immob\\.?|tummy\\s*trimer|cock\\s*up|taylor\\s*brace|cpap)\\b',
    match_type: 'regex',
    field: 'name',
    category: 'Rehab',
    priority: 10,
    enabled: true,
    confidence: 0.94,
    notes: 'Orthopaedic belts, braces, collars, splints, supports, walkers, rehab & homecare devices',
  },
  // 2. Diaper (word-bounded so "Pantoprazole" never matches "pant")
  {
    pattern: '\\b(diaper|diapers|adult\\s*diaper|diaper\\s*pant|diaper\\s*pants|under\\s*pads?)\\b',
    match_type: 'regex',
    field: 'name',
    category: 'Diaper',
    priority: 15,
    enabled: true,
    confidence: 0.96,
    notes: 'Adult diapers and underpads',
  },
  // 3. Gloves
  {
    pattern: '\\b(glove|gloves|underglove|nitrile)\\b',
    match_type: 'regex',
    field: 'name',
    category: 'Gloves',
    priority: 20,
    enabled: true,
    confidence: 0.96,
    notes: 'Surgical, latex and nitrile examination gloves',
  },
  // 4. Sutures
  {
    pattern:
      '\\b(suture|sutures|catgut|chromic|plain\\s*catgut|silk\\b(?!o)|mersilk|prolene|vicryl|ethilon|ethibond|monocryl|trulon|polyglactin|pds\\b|nylon\\s*suture|merisilk|trusilk|surgicryl|trugut|trulene)\\b',
    match_type: 'regex',
    field: 'name',
    category: 'Sutures',
    priority: 25,
    enabled: true,
    confidence: 0.95,
    notes: 'Surgical sutures (catgut, silk, prolene, vicryl, ethilon, ethibond)',
  },
  // 5. Syringes
  {
    pattern: '\\b(syringe|syringes|dispovan|insulin\\s*syringe|tuberculin\\s*syringe|pfs\\s*syringe)\\b',
    match_type: 'regex',
    field: 'name',
    category: 'Syringes',
    priority: 30,
    enabled: true,
    confidence: 0.96,
    notes: 'Disposable, insulin and PFS syringes',
  },
  // 6. Needles
  {
    pattern: '\\b(needle|needles|hypodermic|scalp\\s*vein|butterfly\\s*needle|spinal\\s*needle|cannula|venflon|neoflon|intracath)\\b',
    match_type: 'regex',
    field: 'name',
    category: 'Needles',
    priority: 35,
    enabled: true,
    confidence: 0.93,
    notes: 'Hypodermic/spinal needles, scalp vein sets, IV cannulas',
  },
  // 7. Spray (before Salines/Cream so Nasal Spray / Lotion Spray go to Spray)
  {
    pattern: '\\b(spray|sprays|nasal\\s*spray|aerosol|inhaler|rotacap|rotacaps|respule|respules|budesules|nasal\\s*drops?)\\b',
    match_type: 'regex',
    field: 'name',
    category: 'Spray',
    priority: 40,
    enabled: true,
    confidence: 0.93,
    notes: 'Pain sprays, nasal sprays/drops, inhalers & respules',
  },
  // 8. Dressing (bandages, gauze, cotton, plaster, tapes, swabs, transparent dressings)
  {
    pattern:
      '\\b(bandage|bandages|crepe\\s*ban\\.?|elastic\\s*ban\\.?|gauze|bactigauze|dressing|g-?dress|tegaderm|fixomull|duod[re]+m|patch|plaster|micropore|dynaplast|leukoplast|paper\\s*tape|surgical\\s*tape|transpore|tape|cotton\\s*roll|absorbent\\s*cotton|cotton\\s*wool|cotton\\s*pad|swab|swabs|alcohol\\s*swab|gamjee|tulle|bactigras|bactigrass|paraffin\\s*gauze|roller\\s*bandage|orthoban|soft\\s*roll|cast\\s*padding|pop\\s*bandage|gypsona|bell\\s*cast|primecast|theruptor|band\\s*aid|adhesive\\s*tape|ioban|kollagen|abd\\s*mop|bed\\s*wipes?)\\b',
    match_type: 'regex',
    field: 'name',
    category: 'Dressing',
    priority: 45,
    enabled: true,
    confidence: 0.93,
    notes: 'Bandages, gauze, cotton, plasters, tapes, mops and swabs',
  },
  // 9. Salines (NS, DNS, RL, Sodium Chloride, Dextrose, Electrolyte infusions)
  {
    pattern:
      '(?:\\b(?:saline|normal\\s*saline|sodium\\s*chloride|nacl|dns|rl|ringer\\s*lactate|ringers\\s*lactate|dext\\.?\\s*\\d+%|dextrose\\s*\\d|d5|d10|d25|isolytes?|plasmasol|haemaccel|sterile\\s*water|denilyte|kabilyte|nirlyte|multiple\\s*electrolytes?)|\\bns\\s*(?:\\d+(?:\\.\\d+)?%|\\d+\\s*ml)|\\b0\\.9%|\\b0\\.45%)(?!\\w)',
    match_type: 'regex',
    field: 'name',
    category: 'Salines',
    priority: 50,
    enabled: true,
    confidence: 0.93,
    notes: 'Normal saline, DNS, RL, dextrose and sterile electrolyte infusions',
  },
  // 10. Surgical antiseptics, diagnostic reagents & lab tubes (before Syrup/Injection so 10ml reagents & antiseptic solutions stay in Surgical)
  {
    pattern:
      '\\b(formalin|eusol|cutasept|sanitizer|bacillocid|bactorub|avaguard|cororid|surgical\\s*spirit|hyposept|nicodin|aldine|g-dine|unidine|chlorhexidine|endomax|cidex|lyse|probe\\s*cleaner|fsr\\b|floquant(?:tm)?|autoquant|cleanzer\\s*kit|reagent|rapid\\s*kit|fastvue|bct\\s*fluoride|clot\\s*2ml|scrub|hme\\s*filter|u-?drain|flat\\s*drain|neuro\\s*patties|statlock|laryngeal\\s*mask|blood\\s*tubing|feeding\\s*bag|ecg\\s*jelly|ecg\\s*roll|breast\\s*pump|g-?bone|truseal|vein-?o\\s*line|double\\s*lumen|epidural\\s*set|epi-?kit|electro\\s*surgi|dermi\\s*marker|face\\s*shield|enema)\\b|\\b(?:povidine|povidone|betadine)\\s+\\d+(?:\\.\\d+)?%\\s*(?:sol|solution)\\b|\\bmeri\\.(?=\\s|$)|\\bcel\\.',
    match_type: 'regex',
    field: 'name',
    category: 'Surgical',
    priority: 52,
    enabled: true,
    confidence: 0.92,
    notes: 'Surgical antiseptics, scrubs, diagnostic reagents, lab tubes & OT consumables',
  },
  // 11. Cream (creams, ointments, gels, lotions, pastes, jellies)
  {
    pattern: '\\b(cream|crm|oint|ointment|lotion|paste|balm|emulgel|liniment|jelly|soap|facewash|shampoo)\\b|(?:^|[^a-z])(?!softgel)(?:[a-z]*gel)\\b',
    match_type: 'regex',
    field: 'name',
    category: 'Cream',
    priority: 55,
    enabled: true,
    confidence: 0.91,
    notes: 'Topical creams, ointments, gels, lotions, pastes, jellies & medicated soaps',
  },
  // 12. Syrup (oral liquids, syrups, suspensions, drops)
  {
    pattern: '\\b(syp|syr|syrup|susp|suspn|suspension|elixir|oral\\s*drops?|paed\\s*drops?|ear\\s*drops?|eye\\s*drops?|eye/ear\\s*\\d*\\s*ml\\s*drop|drops?|drop|liquid|oral\\s*soln|solution|expectorant|gargle|mouth\\s*wash|mouthwash|tonic)\\b',
    match_type: 'regex',
    field: 'name',
    category: 'Syrup',
    priority: 60,
    enabled: true,
    confidence: 0.92,
    notes: 'Syrups, suspensions, oral/eye/ear drops, tonics and solutions',
  },
  // 13. Iv 100 ml (non-saline IV infusions & 100ml+ parenteral bottles — never match IV Set)
  {
    pattern:
      '\\b(iv\\b(?!\\s*set)|i\\.v\\.(?!\\s*set)|infusion|mannitol|albumin|albumax|alburel|albusun|aminoden|aminoven|aminowel|voluven|reomix|tna\\s*central|fibroban|metrogyl\\s*100|paracetamol\\s*iv|ofloxacin\\s*iv|ciprofloxacin\\s*iv|levofloxacin\\s*iv|fluconazole\\s*iv|linezolid\\s*iv|(?:100|200|250|300|400|500|1000|1500)\\s*ml\\s*(?:iv|inf|inj|bottle|btl))\\b',
    match_type: 'regex',
    field: 'name_or_pack',
    category: 'Iv 100 ml',
    priority: 65,
    enabled: true,
    confidence: 0.90,
    notes: 'IV infusions and 100ml+ parenteral bottles',
  },
  // 14. Injection antibiotics (injections / vials containing antibiotic salts)
  {
    pattern:
      '\\b(ceftriaxone|amoxiclav|amoxycillin|amoxicillin|clavulanate|clavunate|cefotaxime|ampicillin|gentamicin|amikacin|meropenem|piperacillin|tazobactam|tazobactum|cefoperazone|cefoparazone|sulbactam|sulbactum|cefuroxime|ceftazidime|avibact[au]m|doxycycline|azithromycin|ciprofloxacin|ofloxacin|levofloxacin|moxifloxacin|vancomycin|teicoplanin|linezolid|clindamycin|colistin|polymyxin|ertapenem|imipenem|cilastatin|doripenem|tigecycline|cefepime|cefazolin|ceftizoxime|ornidazole|tinidazole|fluconazole|voriconazole|amphotericin|caspofungin|micafungin|netilmicin|tobramycin|streptomycin|kanamycin|aztreonam|clarithromycin|ceftri|mero|tazact|monocef|taxim|augmentin|mikacin)\\b',
    match_type: 'regex',
    field: 'name',
    category: 'Injection antibiotics',
    priority: 70,
    enabled: true,
    confidence: 0.90,
    notes: 'Antibiotic injections and vials (requires injection/parenteral signal)',
  },
  // 14. Injection 30 ml (10ml - 50ml multi-dose vials)
  {
    pattern: '\\b(?:10|15|20|25|30|40|50)\\s*ml\\b',
    match_type: 'regex',
    field: 'name_or_pack',
    category: 'Injection 30 ml',
    priority: 75,
    enabled: true,
    confidence: 0.86,
    notes: 'Multi-dose injection vials (10ml to 50ml)',
  },
  // 15. Injection 2ml (0.5ml - 5ml small ampoules/vials)
  {
    pattern: '\\b(?:0\\.5|1|1\\.5|2|2\\.5|3|4|5)\\s*ml\\b',
    match_type: 'regex',
    field: 'name_or_pack',
    category: 'Injection 2ml',
    priority: 80,
    enabled: true,
    confidence: 0.86,
    notes: 'Small ampoule/vial injections (0.5ml to 5ml)',
  },
  // 16. Surgical (catheters, tubes, sets, masks, blades, drains, bags, diagnostic kits & disinfectants)
  {
    pattern:
      '\\b(surgical|catheter|cath\\b|polycath|foley|silko\\s*cath|ryles|feeding\\s*tube|suction\\s*tube|endotracheal|et\\s*tube|e\\.?\\s*tube|tt\\s*tube|pt\\s*tube|tracheostomy|urobag|urine\\s*bag|iv\\s*set|i\\.v\\.\\s*set|bt\\s*set|blood\\s*set|drip\\s*set|extension\\s*line|smartsite|three\\s*way|3\\s*way|3way|neb\\s*mask|vented\\s*mask|high-con\\s*mask|oxygen\\s*mask|face\\s*mask|surgical\\s*mask|n95|bouffant|head\\s*cap|surgeon\\s*cap|ot\\s*cap|gown|drape|blade|scalpel|b\\.p\\.\\s*blade|skin\\s*stapler|stapler|liga\\s*clip|mucus\\s*ex(?:tr)?actor|romovac|drainage|speculum|clamp|forcep|scissor|cord\\s*clamp|colostomy|ecg\\s*electrodes?|lancet|glucometer|test\\s*strip|rapid\\s*kit|reagent|fsr\\b|floquant|autoquant|cleanzer\\s*kit|airways?|guedel|ambu\\s*bag|bain\\s*circuit|bipep\\s*tubing|asepto\\s*pump|nasal\\s*pack|netcell|tubal\\s*rings?|steril|autoclave|disposable\\s*apron|shoe\\s*cover|umbilical|pcn\\s*catheter|double\\s*j|dj\\s*stent|triple\\s*lumen|cvp\\s*manometer|stylet|guide\\s*wire|guidewire|camera\\s*cover|cable\\s*cover|hernia\\s*kit|blood\\s*mixer|hydrogen\\s*peroxide|bacillocid|bactorub|avaguard|cororid|surgical\\s*spirit)\\b|\\bmeri\\.(?=\\s|$)',
    match_type: 'regex',
    field: 'name',
    category: 'Surgical',
    priority: 85,
    enabled: true,
    confidence: 0.90,
    notes: 'Surgical disposables, catheters, tubes, sets, masks, blades, diagnostic kits & disinfectants',
  },
  // 17. Loose tablet (explicit loose/jar tablet words — NOT tape/surgical)
  {
    pattern: '\\b(loose\\s*tab|loose\\s*tablet|jar\\s*tab)\\b',
    match_type: 'regex',
    field: 'name_or_pack',
    category: 'Loose tablet',
    priority: 90,
    enabled: true,
    confidence: 0.92,
    notes: 'Explicit loose/jar tablet indicators',
  },
  // 18. Tablet (tabs, tablets, capsules, including 25TAB / CHEWTABS)
  {
    pattern: '(?:\\b|\\d)(tab|tabs|tablet|tablets|chewtabs?|cap|caps|capsule|capsules|softgel|softgels|lozenge|lozenges)\\b',
    match_type: 'regex',
    field: 'name',
    category: 'Tablet',
    priority: 95,
    enabled: true,
    confidence: 0.92,
    notes: 'Tablets and capsules',
  },
];

const INJECTION_SIGNAL_RE = /\b(inj|inj\.|amp|ampoule|vial|injection)\b/i;
const TABLET_SIGNAL_RE = /(?:\b|\d)(tab|tabs|tablet|tablets|chewtabs?|cap|caps|capsule|capsules|softgel)\b/i;
const BULK_LOOSE_PACK_RE =
  /^(?:(?:100|200|250|500|1000)s?|(?:\d+\s*[*xX]\s*(?:100|200|250|500|1000)s?)|(?:(?:100|250|500|1000)\s*[*xX]\s*\d+s?)|(?:100\s*[*xX]\s*70s?))$/i;
const STRIP_PACK_RE =
  /^(?:(?:1|2|3|4|5|6|7|8|10|12|14|15|18|20|21|24|25|28|30|36|40|45|50|60|70|90)s?|\d+\s*[*xX]\s*(?:1|2|4|5|6|7|8|10|12|14|15|18|20|21|25|28|30)s?(?:\s*[*xX]\s*\d+s?)?)$/i;
const ANTIBIOTIC_SALT_RE =
  /\b(ceftriaxone|amoxiclav|amoxycillin|amoxicillin|clavulanate|clavunate|cefotaxime|ampicillin|gentamicin|amikacin|meropenem|piperacillin|tazobactam|tazobactum|cefoperazone|cefoparazone|sulbactam|sulbactum|cefuroxime|ceftazidime|avibact[au]m|doxycycline|azithromycin|ciprofloxacin|ofloxacin|levofloxacin|moxifloxacin|vancomycin|teicoplanin|linezolid|clindamycin|colistin|polymyxin|ertapenem|imipenem|cilastatin|doripenem|tigecycline|cefepime|cefazolin|ceftizoxime|ornidazole|tinidazole|fluconazole|voriconazole|amphotericin|caspofungin|micafungin|netilmicin|tobramycin|streptomycin|kanamycin|aztreonam|clarithromycin)\b/i;

function safeCompileRegex(pattern: string): RegExp | null {
  try {
    return new RegExp(pattern, 'i');
  } catch {
    return null;
  }
}

function getFieldText(product: ClassifiableProduct, field: RuleField): string {
  const name = (product.name || '').trim();
  const pack = (product.pack || '').trim();
  if (field === 'name') return name;
  if (field === 'pack') return pack;
  return `${name} ${pack}`.trim();
}

function ruleMatchesText(rule: CategoryRuleDefinition, text: string): boolean {
  if (!text) return false;
  if (rule.match_type === 'keyword') {
    return text.toLowerCase().includes(rule.pattern.trim().toLowerCase());
  }
  const re = safeCompileRegex(rule.pattern);
  return re ? re.test(text) : false;
}

function extractMlNumbers(text: string): number[] {
  const matches = text.match(/\b(\d+(?:\.\d+)?)\s*ml\b/gi) || [];
  const nums: number[] = [];
  for (const m of matches) {
    const val = parseFloat(m);
    if (Number.isFinite(val) && val > 0) nums.push(val);
  }
  return nums;
}

function normalizeLegacyText(product: ClassifiableProduct): string {
  const legacy = (product.legacy_category || product.category || '').trim();
  return legacy === 'A' ? '' : legacy;
}

/**
 * Classifies a product into one of the 18 official categories or 'Uncategorised'.
 * Pure deterministic function — safe to run in dry-run, live migration, or unit tests.
 */
export function classifyProduct(
  product: ClassifiableProduct,
  customRules?: readonly CategoryRuleDefinition[]
): ClassificationResult {
  const name = (product.name || '').trim();
  const pack = (product.pack || '').trim();
  const legacy = normalizeLegacyText(product);
  const nameAndPack = `${name} ${pack}`.trim();

  const rules = (customRules ?? DEFAULT_CATEGORY_RULES)
    .filter((r) => r.enabled)
    .slice()
    .sort((a, b) => a.priority - b.priority);

  const hasInjectionSignal =
    INJECTION_SIGNAL_RE.test(nameAndPack) || /\b(inj|vial|amp)\b/i.test(legacy);
  const hasOralTabletSignal = TABLET_SIGNAL_RE.test(name) && !/\bknee\s*cap\b/i.test(name);
  const hasSyrupSignal =
    /\b(syp|syr|syrup|susp|suspn|suspension|elixir|drops?|drop|gargle|mouth\s*wash|mouthwash|lactulose|lactolose)\b/i.test(
      `${name} ${legacy}`
    );
  const hasTopicalOrCosmeticSignal = /\b(facewash|shampoo|soap|wash|cream|ointment|gel|lotion|oil)\b/i.test(name);
  const hasNonInjectionMlBlocker =
    /\b(gargle|scrub|oil|cleaner|tube|bct|powder|reagent|lyse|fsr|formalin|sanitizer|chlorhexidine|povidine)\b/i.test(
      `${name} ${legacy}`
    );

  // Check if antibiotic injection is indicated in name OR legacy_category
  const hasAntibioticInLegacy = ANTIBIOTIC_SALT_RE.test(legacy);
  const hasParenteralDoseInName = /\b(1\.125|1\.5|2\.25|3\.375|4\.5|0\.5|1|2)\s*gm\b|\b1miu\b/i.test(name);

  for (const rule of rules) {
    const text = getFieldText(product, rule.field);
    let matched = ruleMatchesText(rule, text);

    if (!matched && rule.category === 'Injection antibiotics' && hasAntibioticInLegacy && (hasInjectionSignal || hasParenteralDoseInName)) {
      matched = true;
    }

    if (!matched) continue;

    // Guard: 'Syrup' must not swallow surgical antiseptic solutions or lab formalin
    if (
      rule.category === 'Syrup' &&
      /\b(povidine\s*sol|chlorhexidine|formalin|cutasept|proponol|propanol|eusol)\b/i.test(`${name} ${legacy}`) &&
      !/\b(gargle|mouth\s*wash|mouthwash)\b/i.test(`${name} ${legacy}`)
    ) {
      continue;
    }

    // Guard: 'Injection antibiotics' must NOT swallow oral tablets/syrups/topicals
    if (
      rule.category === 'Injection antibiotics' &&
      (hasOralTabletSignal || hasSyrupSignal || hasTopicalOrCosmeticSignal || (!hasInjectionSignal && !hasParenteralDoseInName))
    ) {
      continue;
    }

    // Guard: 'Injection 2ml' / 'Injection 30 ml' must NOT swallow oral syrups/tablets/topicals/scrubs/reagents
    if (
      (rule.category === 'Injection 2ml' || rule.category === 'Injection 30 ml') &&
      (hasSyrupSignal || hasOralTabletSignal || hasTopicalOrCosmeticSignal || hasNonInjectionMlBlocker)
    ) {
      continue;
    }

    // Guard: 'Iv 100 ml' must not swallow oral syrups or facewash/shampoo
    if (rule.category === 'Iv 100 ml' && (hasSyrupSignal || hasTopicalOrCosmeticSignal)) {
      continue;
    }

    // Guard: 'Tablet' must not swallow Rehab "Knee Cap"
    if (rule.category === 'Tablet' && /\bknee\s*cap\b/i.test(name)) {
      continue;
    }

    const baseConf = Number(rule.confidence ?? 0.9);

    if (rule.category === 'Loose tablet') {
      return {
        category: 'Loose tablet',
        confidence: Math.max(0.85, baseConf),
        needsReview: false,
        reviewReason: null,
        matchedRulePattern: rule.pattern,
      };
    }

    if (rule.category === 'Tablet') {
      if (
        BULK_LOOSE_PACK_RE.test(pack) ||
        /\b(1000s|500s|loose)\b/i.test(name) ||
        /\b(l\s*tab|loose)\b/i.test(legacy)
      ) {
        return {
          category: 'Loose tablet',
          confidence: 0.91,
          needsReview: false,
          reviewReason: null,
          matchedRulePattern: 'tablet-bulk-pack',
        };
      }

      if (STRIP_PACK_RE.test(pack)) {
        return {
          category: 'Tablet',
          confidence: 0.95,
          needsReview: false,
          reviewReason: null,
          matchedRulePattern: rule.pattern,
        };
      }

      return {
        category: 'Tablet',
        confidence: 0.65,
        needsReview: true,
        reviewReason: pack
          ? `Verify Loose tablet vs Tablet (pack: ${pack})`
          : 'Pack missing — verify Loose tablet vs Tablet',
        matchedRulePattern: rule.pattern,
      };
    }

    if (rule.category === 'Injection 2ml') {
      const mls = extractMlNumbers(nameAndPack);
      const exact2 = mls.includes(2);
      const conf = hasInjectionSignal ? (exact2 ? 0.95 : 0.84) : 0.78;
      return {
        category: 'Injection 2ml',
        confidence: conf,
        needsReview: !hasInjectionSignal,
        reviewReason: hasInjectionSignal ? null : 'Inferred from small ml volume without explicit INJ word',
        matchedRulePattern: rule.pattern,
      };
    }

    if (rule.category === 'Injection 30 ml') {
      const mls = extractMlNumbers(nameAndPack);
      const exact30 = mls.includes(30);
      const conf = hasInjectionSignal ? (exact30 ? 0.95 : 0.84) : 0.78;
      return {
        category: 'Injection 30 ml',
        confidence: conf,
        needsReview: !hasInjectionSignal,
        reviewReason: hasInjectionSignal ? null : 'Inferred from 10–50ml volume without explicit INJ word',
        matchedRulePattern: rule.pattern,
      };
    }

    const needsReview = baseConf < LOW_CONFIDENCE_THRESHOLD;
    return {
      category: rule.category,
      confidence: baseConf,
      needsReview,
      reviewReason: needsReview ? 'Low rule confidence' : null,
      matchedRulePattern: rule.pattern,
    };
  }

  // Fallback check: non-antibiotic IV 100ml+ bottles only when IV/infusion/parenteral signal is in legacy or name
  if (
    !hasSyrupSignal &&
    !hasTopicalOrCosmeticSignal &&
    (hasInjectionSignal || /\b(iv|infusion|paracetamol\s*iv|metrogyl|cipro|oflox|levoflox|fluconazole|linezolid)\b/i.test(`${name} ${legacy}`)) &&
    /\b(?:100|200|250|300|400|500|1000)\s*ml\b/i.test(nameAndPack)
  ) {
    return {
      category: 'Iv 100 ml',
      confidence: 0.80,
      needsReview: false,
      reviewReason: null,
      matchedRulePattern: 'fallback-100ml-iv',
    };
  }

  // Fallback check: Injection without ml size in name/pack -> check legacy_category ml, else Uncategorised
  if (hasInjectionSignal) {
    const legacyMls = extractMlNumbers(legacy);
    if (legacyMls.some((v) => v <= 5)) {
      return {
        category: 'Injection 2ml',
        confidence: 0.78,
        needsReview: false,
        reviewReason: null,
        matchedRulePattern: 'legacy-ml-small',
      };
    }
    if (legacyMls.some((v) => v >= 10 && v <= 50)) {
      return {
        category: 'Injection 30 ml',
        confidence: 0.78,
        needsReview: false,
        reviewReason: null,
        matchedRulePattern: 'legacy-ml-large',
      };
    }
    if (legacyMls.some((v) => v >= 100)) {
      return {
        category: 'Iv 100 ml',
        confidence: 0.82,
        needsReview: false,
        reviewReason: null,
        matchedRulePattern: 'legacy-ml-iv',
      };
    }

    return {
      category: UNCATEGORISED_CATEGORY,
      confidence: 0.35,
      needsReview: true,
      reviewReason: 'Injection ml size not stated (2ml vs 30 ml)',
      matchedRulePattern: null,
    };
  }

  // Fallback check: bulk loose tablet packs without TAB keyword
  if (BULK_LOOSE_PACK_RE.test(pack) && !hasTopicalOrCosmeticSignal && !hasSyrupSignal) {
    return {
      category: 'Loose tablet',
      confidence: 0.82,
      needsReview: false,
      reviewReason: null,
      matchedRulePattern: 'pack-bulk-loose',
    };
  }

  // Fallback check: company / legacy hints
  const company = (product.company || '').trim();
  if (/\b(tynor|vissco|mediquip|dynamic\s*techno)\b/i.test(company)) {
    return {
      category: 'Rehab',
      confidence: 0.82,
      needsReview: false,
      reviewReason: null,
      matchedRulePattern: 'company-rehab-brand',
    };
  }

  if (/\b(suture)\b/i.test(legacy)) {
    return {
      category: 'Sutures',
      confidence: 0.84,
      needsReview: false,
      reviewReason: null,
      matchedRulePattern: 'legacy-suture',
    };
  }

  if (/\b(surgical|catheter|venflo|scalp|iv\s*set|extension\s*line|neb\s*mask|rapid\s*kit|reagent|airway)\b/i.test(legacy)) {
    return {
      category: 'Surgical',
      confidence: 0.82,
      needsReview: false,
      reviewReason: null,
      matchedRulePattern: 'legacy-surgical',
    };
  }

  if (/\b(bandage|cotton|paper\s*tape|dressing|wipes)\b/i.test(legacy)) {
    return {
      category: 'Dressing',
      confidence: 0.82,
      needsReview: false,
      reviewReason: null,
      matchedRulePattern: 'legacy-dressing',
    };
  }

  if (/\b(gloves)\b/i.test(legacy)) {
    return {
      category: 'Gloves',
      confidence: 0.85,
      needsReview: false,
      reviewReason: null,
      matchedRulePattern: 'legacy-gloves',
    };
  }

  if (/\b(oint|ointment|cream|gel|lotion)\b/i.test(legacy)) {
    return {
      category: 'Cream',
      confidence: 0.80,
      needsReview: false,
      reviewReason: null,
      matchedRulePattern: 'legacy-cream',
    };
  }

  if (/\b(syrup|syp|susp|suspn|suspension|drops?|chlorhexidine)\b/i.test(legacy)) {
    return {
      category: 'Syrup',
      confidence: 0.78,
      needsReview: false,
      reviewReason: null,
      matchedRulePattern: 'legacy-syrup',
    };
  }

  if (/\b(tab|tablet|tablets|cap|caps|capsule)\b/i.test(legacy)) {
    const isLooseLegacy = /\bl\s+tab\b/i.test(legacy) || BULK_LOOSE_PACK_RE.test(pack);
    if (isLooseLegacy) {
      return {
        category: 'Loose tablet',
        confidence: 0.82,
        needsReview: false,
        reviewReason: null,
        matchedRulePattern: 'legacy-loose-tab',
      };
    }
    return {
      category: 'Tablet',
      confidence: 0.68,
      needsReview: true,
      reviewReason: 'Matched from legacy category — verify Loose tablet vs Tablet',
      matchedRulePattern: 'legacy-tab',
    };
  }

  return {
    category: UNCATEGORISED_CATEGORY,
    confidence: 0.0,
    needsReview: true,
    reviewReason: 'No category signal matched',
    matchedRulePattern: null,
  };
}

export function shouldPreserveManualCategory(product: {
  category_source?: string | null;
}): boolean {
  return product.category_source === 'manual';
}
