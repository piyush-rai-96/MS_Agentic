// Auto Clearance setups and last night's evaluation, from section 7 of the product spec.
// A value the spec doesn't give is null and is never shown as if it were known.

export const EVAL_DATE = '2026-12-23';
/** Rule changes and new setups take effect from the next daily run, never retroactively. */
export const NEXT_RUN = '2026-12-24';

export const CURRENCIES = { 'North America': '$' };
export const CLUSTERS = Object.keys(CURRENCIES);

export const CATALOG = {
  '10000_Consumables': ['Packaged_Foods'],
  '1000_Apparel': ['Outerwear', 'Knitwear', 'Denim', 'Holiday_Women', 'Mens_Tailoring', 'Basics', 'Activewear', 'Kids'],
  '2000_Footwear': ['Footwear'],
  '3000_Accessories': ['Accessories', 'Rainwear'],
};
export const DIVISIONS = Object.keys(CATALOG);

/** cond('st_pct', '4w', '<', 35); the first condition of a group has no connector. */
export const cond = (metric, period, operator, min, max = null, connector = 'AND') => ({
  metric,
  period: metric === 'on_hand_units' ? null : period,
  operator,
  min,
  max,
  connector,
});

const group = (id, productLevels, storeLevels, conditions) => ({ id, productLevels, storeLevels, conditions });

/** Guardrail defaults from section 5.5. */
export const DEFAULT_GUARDRAILS = {
  minDiscount: 25,
  maxDiscount: 90,
  minStep: 5,
  maxStep: 25,
  firstMin: 25,
  firstMax: 45,
  minMarkdowns: null,
  maxMarkdowns: null,
};

const config = (fields) => ({
  description: '',
  classes: [],
  storeNote: null,
  productNote: null,
  start: null,
  end: null,
  pcd: null,
  priority: ['gm', 'st'],
  guardrails: DEFAULT_GUARDRAILS,
  createdBy: 'QA',
  createdOn: null,
  modifiedBy: 'QA',
  modifiedOn: null,
  versions: [],
  ...fields,
  currency: CURRENCIES[fields.cluster],
});

export const CONFIGS = [
  config({
    id: 'AC-101', version: 4, name: 'Outerwear_NA_Clearance', cluster: 'North America',
    division: '1000_Apparel', departments: ['Outerwear'],
    weeks: 6, start: '2026-12-01', end: '2027-02-06', pcd: 'predemo-098',
    targetSt: 35, targetGm: 30, productMd: 'Class', storeMd: 'Country', approval: 'first_pcd',
    groups: [group('G1', ['Class'], ['Country'], [
      cond('wos', '4w', '>=', 12), cond('st_pct', '4w', '<', 35), cond('on_hand_units', null, '>', 500),
    ])],
  }),
  config({
    id: 'AC-102', version: 2, name: 'Footwear_Winter_NA', cluster: 'North America', storeNote: 'Tier1_NA_Malls store group',
    division: '2000_Footwear', departments: ['Footwear'], classes: ['Winter Boots', 'Snow Boots'],
    weeks: 8, start: '2026-12-01', end: '2027-02-20', pcd: 'winter-pcd-01',
    targetSt: 45, targetGm: 25, productMd: 'Class', storeMd: 'Cluster', approval: 'first_pcd',
    groups: [group('G1', ['Class'], ['Cluster'], [
      cond('wos', '4w', '>=', 12), cond('st_pct', '4w', '<', 40), cond('on_hand_units', null, '>=', 300),
    ])],
  }),
  config({
    id: 'AC-103', version: 3, name: 'Apparel_Promo_Setup', cluster: 'North America',
    division: '1000_Apparel', departments: ['Knitwear', 'Denim'],
    weeks: 8, start: '2026-12-01', end: '2027-02-28',
    targetSt: 90, targetGm: 15, productMd: 'Department', storeMd: 'Cluster', approval: 'none_draft',
    groups: [
      group('G1', ['Department', 'Class'], ['Country'], [
        cond('st_pct', '4w', '<', 35), cond('wos', '4w', '>=', 10), cond('on_hand_units', null, '>', 500),
      ]),
      group('G2', ['Department', 'Class'], ['Country'], [
        cond('ros', '2w', '<=', 15), cond('on_hand_units', null, '>', 400),
      ]),
    ],
  }),
  config({
    id: 'AC-104', version: 2, name: 'Christmas_regex', cluster: 'North America', storeNote: 'Retail channel', createdOn: '2026-09-11',
    division: '1000_Apparel', departments: ['Holiday_Women'], productNote: 'Christmas_Women_Group',
    weeks: 4, start: '2026-12-15', end: '2027-01-18', pcd: 'Christmas_Women',
    targetSt: 60, targetGm: 65, productMd: 'Product', storeMd: 'Channel', approval: 'all_pcds',
    groups: [group('G1', ['Product'], ['Channel'], [
      cond('st_pct', '2w', '<', 45), cond('ros', '2w', '<', 2, null, 'OR'),
    ])],
  }),
  config({
    id: 'AC-105', version: 1, name: 'Arif_AC', cluster: 'North America', createdOn: '2026-10-07',
    division: '1000_Apparel', departments: ['Mens_Tailoring'],
    weeks: 16, start: '2027-01-05', end: '2027-05-01',
    targetSt: 50, targetGm: 30, productMd: 'Product', storeMd: 'Store', approval: 'first_pcd',
    groups: [group('G1', ['Product'], ['Store'], [cond('wos', '8w', '>=', 16), cond('on_hand_units', null, '>=', 50)])],
  }),
  config({
    id: 'AC-106', version: 5, name: 'test99-auto-cl', cluster: 'North America', createdOn: '2026-09-11',
    division: '1000_Apparel', departments: ['Basics'],
    weeks: 14, end: '2027-04-30', pcd: 'predemo-098',
    targetSt: 50, targetGm: 20, productMd: 'Division', storeMd: 'Country', approval: 'first_pcd',
    groups: [group('G1', ['Overall'], ['All Stores'], [cond('wos', '12w', '>=', 20), cond('st_pct', '12w', '<', 25)])],
  }),
  config({
    id: 'AC-107', version: 1, name: 'Consumables_FastMove_NA', cluster: 'North America',
    division: '10000_Consumables', departments: ['Packaged_Foods'],
    weeks: 4, start: '2026-12-01', end: '2027-02-28',
    targetSt: 85, targetGm: 15, productMd: 'Department', storeMd: 'Cluster', approval: 'all_pcds',
    groups: [group('G1', ['Class'], ['Country'], [
      cond('ros', '1w', 'between', 0.5, 3), cond('on_hand_units', null, '>', 800),
    ])],
  }),
  config({
    id: 'AC-108', version: 2, name: 'Denim_Core_NA', cluster: 'North America',
    division: '1000_Apparel', departments: ['Denim'], classes: ['Selvedge Jeans'], storeNote: 'Flagship store group',
    weeks: 10, start: '2026-12-01', end: '2027-03-31', pcd: 'na-q1-pcd',
    targetSt: 50, targetGm: 32, productMd: 'Division', storeMd: 'Country', approval: 'first_pcd',
    groups: [group('G1', ['Department', 'Class'], ['Country'], [cond('wos', '8w', '>=', 16), cond('st_pct', '8w', '<', 30)])],
  }),
];

/**
 * One row per product class each setup evaluated last night. `readings` are keyed metric:period,
 * `weekly` is the weekly drift. `fired` rows had already triggered by the evaluation date.
 */
export const RECORDS = [
  {
    id: 'NM-01', configId: 'AC-101', department: 'Outerwear', className: 'Puffer Jackets', units: 1420, value: 480000,
    readings: { 'st_pct:4w': 38.2, 'wos:4w': 14.6, on_hand_units: 1420 }, weekly: { st_pct: -1.12, wos: 0.25 },
  },
  {
    id: 'NM-02', configId: 'AC-102', department: 'Footwear', className: 'Winter Boots', units: 980, value: 320000,
    readings: { 'st_pct:4w': 33.4, 'wos:4w': 11.2, on_hand_units: 980 }, weekly: { wos: 0.25 },
  },
  {
    id: 'NM-03', configId: 'AC-103', department: 'Knitwear', className: 'Knit Sweaters', units: 1820, value: 510000,
    readings: { 'st_pct:4w': 36.5, 'wos:4w': 13.1, on_hand_units: 1820 }, weekly: { st_pct: -0.48 },
  },
  {
    id: 'NM-04', configId: 'AC-101', department: 'Outerwear', className: 'Windbreakers', units: 480, value: 120000,
    readings: { 'st_pct:4w': 29, 'wos:4w': 15.4, on_hand_units: 480 }, weekly: {}, onOrder: 150, nextReceipt: '2027-01-05',
  },
  {
    id: 'NM-05', configId: 'AC-103', department: 'Denim', className: 'Denim Jackets', units: 1150, value: 490000,
    readings: { 'ros:2w': 16.2, on_hand_units: 1150 }, weekly: { ros: -0.54 },
  },
  {
    id: 'NM-06', configId: 'AC-108', department: 'Denim', className: 'Selvedge Jeans', units: 1100, value: 64000,
    readings: { 'st_pct:8w': 32.4, 'wos:8w': 17.8 }, weekly: { st_pct: -0.63 },
  },
  {
    id: 'LT-03', configId: 'AC-104', department: 'Holiday_Women', className: 'Party Dresses', units: 640, value: 290000,
    readings: {}, weekly: {}, fired: true, firedOn: '2026-12-23',
  },
  {
    id: 'EV-101', configId: 'AC-101', department: 'Outerwear', className: 'Heavy Parkas', units: 920, value: null,
    readings: { 'st_pct:4w': 27.5, 'wos:4w': 16.8, on_hand_units: 920 }, weekly: {}, fired: true, firedOn: null,
  },
  {
    id: 'EV-103', configId: 'AC-103', department: 'Knitwear', className: 'Cardigans', units: 680, value: null,
    readings: { 'st_pct:4w': 28.4, 'wos:4w': 12.6, on_hand_units: 680 }, weekly: {}, fired: true, firedOn: '2026-12-20',
  },
  {
    id: 'EV-105', configId: 'AC-105', department: 'Mens_Tailoring', className: 'Wool Blazers', units: 140, value: null,
    readings: { 'wos:8w': 18.2, on_hand_units: 140 }, weekly: {}, fired: true, firedOn: '2026-12-23',
  },
  {
    id: 'EV-106', configId: 'AC-106', department: 'Basics', className: 'Crew Tees', units: null, value: null,
    readings: { 'st_pct:12w': 21, 'wos:12w': 22.4 }, weekly: {}, fired: true, firedOn: null, queued: true,
  },
];

/** Slow classes in the catalogue. Whether one is a gap is worked out from the active setups. */
export const SLOW_CLASSES = [
  { id: 'CG-01', cluster: 'North America', division: '3000_Accessories', department: 'Accessories', className: 'Cold-Weather Scarves', wos: 18.4, st: 19, ros: 4.1, units: 1100, value: 260000, reason: 'No setup in North America covers the 3000_Accessories division.' },
  { id: 'CG-02', cluster: 'North America', division: '2000_Footwear', department: 'Footwear', className: 'Formal Loafers', wos: 15.2, st: 22.5, ros: 5.4, units: 850, value: 390000, reason: 'Footwear_Winter_NA only watches winter and snow boots, in Tier 1 malls.' },
  { id: 'CG-03', cluster: 'North America', division: '1000_Apparel', department: 'Activewear', className: 'Fleece Hoodies', wos: 14.8, st: 24.1, ros: 6.2, units: 600, value: 270000, reason: 'None of the apparel setups includes the Activewear department.' },
  { id: 'CG-04', cluster: 'North America', division: '1000_Apparel', department: 'Kids', className: 'Winter Puffer Vests', wos: 16.5, st: 21.4, ros: 3.8, units: 350, value: 180000, reason: 'None of the apparel setups includes the Kids department.' },
  { id: 'CG-05', cluster: 'North America', division: '3000_Accessories', department: 'Rainwear', className: 'Travel Umbrellas', wos: 20.5, st: 18, ros: 3.9, units: 840, value: 42000, reason: 'No setup in North America covers the 3000_Accessories division.' },
];

/**
 * Completed clearances used to estimate outcomes: [department, weeks run, sell-through %, margin %].
 * SAMPLE DATA: the spec asks for these fixtures but supplies none. Replace with real history.
 */
export const PAST_CLEARANCES = [
  ['Outerwear', 3, 22.5, 25.1], ['Outerwear', 3, 24, 26.4], ['Outerwear', 4, 25.8, 26], ['Outerwear', 4, 27.1, 27.2],
  ['Outerwear', 4, 26.3, 25.5], ['Outerwear', 5, 29.4, 27.9], ['Outerwear', 5, 28.2, 28.3], ['Outerwear', 5, 30.1, 27.4],
  ['Outerwear', 6, 33.9, 29.6], ['Outerwear', 6, 35.2, 30.4], ['Outerwear', 6, 34.4, 29.1], ['Outerwear', 6, 36.8, 30.9],
  ['Outerwear', 7, 36.1, 30.2], ['Outerwear', 7, 38, 31.1], ['Outerwear', 7, 37.3, 30], ['Outerwear', 8, 39.2, 31.4],
  ['Outerwear', 8, 38.6, 30.7], ['Outerwear', 8, 40.1, 31.8],
  ['Footwear', 5, 36.2, 21.8], ['Footwear', 6, 39.5, 22.9], ['Footwear', 8, 45.4, 25.2], ['Footwear', 9, 46.1, 25.9],
  ['Knitwear', 6, 70.3, 12.1], ['Knitwear', 8, 84.2, 14.6], ['Knitwear', 9, 88, 15.3],
  ['Denim', 7, 74.8, 13.2], ['Denim', 9, 86.5, 15.4],
];
export const MIN_COHORT = 15;
