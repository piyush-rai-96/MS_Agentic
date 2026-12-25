// UC16 Opportunity Detection: the recurring scan that finds markdown-eligible stock with no live
// strategy and no auto-clearance rule, plus stores missing from active strategies. Rule-coverage
// gaps are read live from the Auto Clearance data so both screens always agree; the uncovered-stock
// and store-level opportunities below are the sample bundles the scan produced this week.
//
// SAMPLE DATA: the product has no CPID, store-group or promotion feed yet, so the counts, store
// groups and exit windows here stand in for what a real scan would return.

import { cond, DEFAULT_GUARDRAILS } from '../autoClearance/seed';

/** The scan runs right after the Monday inventory refresh so planners have Mon–Tue to act. */
export const SCAN_DATE = '2026-12-21';
/** Wednesday 12:00 AM EST is the final approval cutoff before prices go live Thursday. */
export const APPROVAL_CUTOFF = '2026-12-30';
export const PRICES_LIVE = '2026-12-31';
export const CURRENCY = '$';
export const COUNTRY = 'North America';
export const CHANNEL = 'BnM';

/** Client-configurable rules the scan honours. */
export const SETTINGS = {
  /** A dismissed opportunity only returns if its retail $ at risk grows by at least this much. */
  realertGrowthPct: 20,
  /** Groups under this retail $ at risk are merged up to the department. */
  minGroupValue: 25000,
  /** Receipts newer than this are held back from the scan. */
  newReceiptWeeks: 4,
  /** Store groups tagged Outlet are kept out of standard opportunity alerts. */
  excludeOutlet: true,
};

/** A reusable fallback trigger for a brand-new rule created from an unconfigured department. */
export const FALLBACK_GROUP = {
  id: 'G1',
  productLevels: ['Class'],
  storeLevels: ['Country'],
  conditions: [
    cond('wos', '4w', '>=', 12),
    cond('st_pct', '4w', '<', 35),
    cond('on_hand_units', null, '>', 300),
  ],
};

export const NEW_RULE_DEFAULTS = {
  weeks: 6,
  targetSt: 50,
  targetGm: 25,
  productMd: 'Class',
  storeMd: 'Country',
  approval: 'none_draft',
  guardrails: DEFAULT_GUARDRAILS,
  priority: ['st', 'gm'],
  groups: [FALLBACK_GROUP],
};

// Extra scope the Auto Clearance gap records don't carry: how the uncovered stock spreads across
// CPIDs, stores and store groups, when it exits, and which units the scan held back.
export const RULE_GAP_META = {
  'CG-01': { weeksToExit: 3, cpids: 14, stores: 96, storeGroups: ['Metro_NA', 'Suburban_NA'], map: false, excluded: [] },
  'CG-02': { weeksToExit: 7, cpids: 9, stores: 78, storeGroups: ['Tier1_NA_Malls', 'Metro_NA'], map: true, excluded: [] },
  'CG-03': { weeksToExit: 5, cpids: 12, stores: 110, storeGroups: ['Metro_NA'], map: false, excluded: [{ units: 120, reason: 'new receipts in the last 4 weeks' }] },
  'CG-04': { weeksToExit: 4, cpids: 8, stores: 64, storeGroups: ['Suburban_NA'], map: false, excluded: [{ units: 60, reason: 'an active PromoSmart promotion' }] },
  'CG-05': { weeksToExit: 10, cpids: 6, stores: 40, storeGroups: ['Metro_NA'], map: false, excluded: [] },
};

/**
 * Uncovered-stock and store-level opportunities, already grouped into one strategy-ready bundle
 * each. `gapType` is one of 'uncovered' | 'store'; rule-coverage gaps are derived from Auto Clearance.
 */
export const SEED_OPPORTUNITIES = [
  {
    id: 'OPP-U1',
    gapType: 'uncovered',
    productGroup: "Women's Knit Tops",
    division: '1000_Apparel',
    department: 'Womenswear Tops',
    className: 'Knit Tops',
    cpids: 38,
    stores: 120,
    storeGroups: ['Metro_NA', 'Suburban_NA'],
    units: 9100,
    value: 410000,
    weeksToExit: 6,
    st: 22,
    planSt: 45,
    wos: 14,
    ageWeeks: 10,
    map: false,
    why: [
      'Sell-through 22% against a 45% plan pace',
      'On hand 10 weeks with 14 weeks of supply, 6 weeks to season end',
    ],
    excluded: [{ units: 120, reason: 'an active PromoSmart promotion' }],
  },
  {
    id: 'OPP-U2',
    gapType: 'uncovered',
    productGroup: "Men's Lightweight Jackets",
    division: '2000_Outerwear',
    department: 'Transitional Outerwear',
    className: 'Lightweight Jackets',
    cpids: 22,
    stores: 86,
    storeGroups: ['Metro_NA'],
    units: 5400,
    value: 295000,
    weeksToExit: 3,
    st: 18,
    planSt: 40,
    wos: 17,
    ageWeeks: 12,
    map: true,
    why: [
      'Sell-through 18% against a 40% plan pace',
      '17 weeks of supply with only 3 weeks to the exit date',
    ],
    excluded: [{ units: 40, reason: 'new receipts in the last 4 weeks' }],
  },
  {
    id: 'OPP-S1',
    gapType: 'store',
    strategy: 'spring-transition-apparel',
    owner: 'Priya Nair',
    productGroup: 'Spring Transition Apparel',
    division: '1000_Apparel',
    department: 'Transitional Apparel',
    cpids: 10,
    stores: 45,
    storeGroups: ['Metro_NA', 'Suburban_NA'],
    units: 6200,
    value: 220000,
    weeksToExit: 7,
    st: 27,
    wos: 13,
    map: false,
    why: [
      'The live strategy covers 12 stores; 45 more stores in North America hold eligible stock',
      'Uncovered stores are in the same Country, Division and Channel',
    ],
    excluded: [],
  },
  {
    id: 'OPP-S2',
    gapType: 'store',
    strategy: 'electronics-q1-markdown',
    owner: 'Arjun Mehta',
    productGroup: 'Q1 Electronics',
    division: '20000_Electronics',
    department: 'Small Electronics',
    cpids: 6,
    stores: 30,
    storeGroups: ['Suburban_NA'],
    units: 2100,
    value: 160000,
    weeksToExit: 9,
    st: 24,
    wos: 15,
    map: false,
    why: [
      'The live strategy covers 14 stores; 30 more stores hold eligible stock',
      'Uncovered stores are in the same Country, Division and Channel',
    ],
    excluded: [],
  },
];
