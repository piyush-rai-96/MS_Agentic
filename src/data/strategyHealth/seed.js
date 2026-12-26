// UC18 Strategy Health, Gap-to-Action and Recovery. A read/clone-only agent watches one live
// strategy after its PCD 1 actuals load, confirms it is off plan, and prepares sandboxed clone
// scenarios for the planner to review, compare or copy from. Nothing here mutates the live
// strategy; every recovery runs on a clone and needs explicit planner confirmation.
//
// SAMPLE DATA: there is no optimizer, corrected-demand re-scorer or LLM behind this front end, so
// the figures below are the spec's validated sample values for Outerwear Q4 Clear (#STR-2857).

/** Clone naming convention: <strategy> · AGENT · <scenario> · <date>. */
export const CLONE_DATE = '12-19-2026';

/** The strategy's objectives, the bar every scenario is scored against. */
export const OBJECTIVE = { gm: 22, st: 60 };

export const STRATEGY = {
  id: 'STR-2857',
  code: '#STR-2857',
  name: 'Outerwear Q4 Clear',
  division: 'Outerwear',
  channel: 'BnM',
  // Set in Step 1 of the strategy; every money figure in this flow is formatted from it (e.g. 'AED').
  currency: 'USD',
  cluster: 'North America',
  status: 'red', // red | amber | green | held
  confidence: 'confirmed', // early_signal | confirmed
  reoptSufficient: false,
  dataFlag: 'none', // none | inventory_gap | overlap | resync_spike
  trigger: 'T1',
  pcd: 'PCD 1',
  forecastMultiple: 3.1,
  elasticityDivergencePct: 114,
  summary:
    'PCD 1 actuals show 50%+ discounts selling 3.1x forecast. The live GM run-rate is heading to 9% against a 22% objective; the re-optimized plan re-scores to just 11% GM.',
};

/** The reconciled four-point KPI view from Stage 3. */
export const KPIS = [
  { id: 'target', label: 'Original target', note: 'What the plan committed to', st: 60, gm: 22, tone: 'neutral' },
  { id: 'live', label: 'Current live run-rate', note: 'Where PCD 1 actuals are heading', st: 57, gm: 9, tone: 'bad' },
  { id: 'optimizer', label: 'Re-optimized · optimizer view', note: "What the optimizer projects", st: 60, gm: 20, tone: 'warn' },
  { id: 'corrected', label: 'Re-optimized · corrected demand', note: 'After re-scoring on real response', st: 59, gm: 11, tone: 'bad' },
];

/** Optimizer-to-corrected GM gap (20% - 11%), which drives the Padded GM target. */
export const GM_GAP = 9;

export const DATA_CHECKS = ['Inventory coverage >90%', 'SKU-store overlap clear', 'Re-sync verified'];

/** Diagnostic A: price responsiveness vs. ADA elasticity. */
export const PRICE_RESPONSE = {
  divergencePct: 114,
  forecastMultiple: 3.1,
  // One clean sentence; the chart below carries the detail.
  detail:
    'Units at 50%+ off are selling 3.1x forecast (+114% above ADA elasticity), measured on transaction discounts matched to the Finalized plan.',
  nextStep: 'Bulk-edit bleeding discounts',
};

/**
 * The Actual vs. ADA-elasticity unit-response curves by discount depth (sample). Both track until
 * 40%, then Actual surges to ~2.1x the model at 50%+ off — the +114% divergence in Diagnostic A.
 */
export const ELASTICITY_CURVE = {
  depths: ['10%', '20%', '30%', '40%', '50%', '60%', '70%'],
  ada: [100, 118, 140, 165, 195, 230, 270],
  actual: [103, 121, 146, 178, 417, 505, 592],
  // Index into `depths` where the 50%+ bleed zone begins, shaded on the chart.
  bleedFrom: 4,
};

/** Diagnostic B: the 5-band sales-mix shift. Mix columns each sum to 100%. */
export const MIX_BANDS = [
  { band: '<30%', gm: 38, forecast: 25, actual: 10 },
  { band: '30–39%', gm: 29, forecast: 25, actual: 12 },
  { band: '40–49%', gm: 18, forecast: 20, actual: 15 },
  { band: '50–59%', gm: 4, forecast: 18, actual: 21 },
  { band: '60%+', gm: -14, forecast: 12, actual: 42 },
];

export const MIX_INSIGHT =
  'Combined 50%+ share jumped from 30% forecast to 63% actual; 60%+ below-cost share surged 3.5x.';

/** Short-term app-side sell-through dip while the demand model catches up. */
export const LAG_NOTICE =
  'Capped or overridden discounts show a short-term app-side sell-through dip while the demand model catches up. It corrects itself as the model relearns and will not happen in reality.';

/**
 * The Step 2 inputs a planner can copy into a fresh live draft, with their live values (sample).
 * A scenario's `settings` lists only what its patch changes; everything else stays as live.
 * Toggle settings are off/on against their two option labels.
 */
export const STEP2_SETTINGS = [
  { id: 'maxDiscount', group: 'Business rules', label: 'Max discount', kind: 'percent', live: 80, min: 1, max: 100 },
  { id: 'stepSize', group: 'Business rules', label: 'Step size', kind: 'percent', live: 5, min: 1, max: 25 },
  { id: 'numMarkdowns', group: 'Business rules', label: 'Number of markdowns', kind: 'count', live: 4, min: 1, max: 12 },
  { id: 'endDate', group: 'Strategy structure', label: 'End date unlock', kind: 'toggle', options: ['Locked', 'Unlocked'], live: false },
  { id: 'storeMd', group: 'Strategy structure', label: 'Store MD level', kind: 'toggle', options: ['National', 'Regional'], live: false },
  { id: 'gmTarget', group: 'Objectives', label: 'GM % target', kind: 'percent', live: 22, min: 1, max: 100 },
  { id: 'stTarget', group: 'Objectives', label: 'ST % target', kind: 'percent', live: 60, min: 1, max: 100 },
];

/**
 * The four clone-based recovery scenarios, ranked on corrected demand. Each carries its business
 * name (and the short form used on charts and tables), both the optimizer and corrected-demand
 * views, the post-optimization metrics, two plain-language pointers and the strategy-level patch.
 */
export const SCENARIOS = [
  {
    id: 'cap45',
    name: '45% Discount Cap',
    short: '45% Cap',
    cta: 'Review 45% Cap',
    cloneId: 'STR-2857-CAP45',
    rank: 1,
    recommended: true,
    keyChange: 'Max discount 80% → 45%',
    changeSize: '1 rule',
    opt: { gm: 23, st: 54 },
    corr: { gm: 21, st: 58 },
    netSales: 1120000,
    markdown: 245000,
    aur: 72,
    aum: 15,
    pointers: [
      'Caps the strategy-level discount at the 45% break-even point',
      'Holds 21% GM and 58% ST, the closest fit to the 22% GM and 60% ST objectives',
    ],
    verdict: 'Closest fit to objective',
    patch: [
      { label: 'Max discount', from: '80%', to: '45%', note: 'Strategy-level, across remaining PCDs' },
      { label: 'Objectives', from: 'GM 22% · ST 60%', to: 'Unchanged', note: 'Targets are not touched' },
    ],
    settings: { maxDiscount: 45 },
  },
  {
    id: 'split',
    name: 'Regional & End-Date Split',
    short: 'Regional Split',
    cta: 'Review Split',
    cloneId: 'STR-2857-SPLIT',
    rank: 2,
    recommended: false,
    keyChange: 'Regional pricing + end date unlocked',
    changeSize: '2 structural',
    opt: { gm: 24, st: 55 },
    corr: { gm: 19, st: 54 },
    netSales: 1080000,
    markdown: 256000,
    aur: 70,
    aum: 13,
    pointers: ['Splits the regional price rules and unlocks the end date', 'Moderate sell-through trade-off, landing ST at 54%'],
    verdict: 'Misses GM by 3 pts',
    patch: [
      { label: 'End date', from: 'Locked', to: 'Unlocked', note: 'Extends the clearance window' },
      { label: 'Store MD level', from: 'National', to: 'Regional', note: 'Splits price rules by region' },
    ],
    settings: { endDate: true, storeMd: true },
  },
  {
    id: 'padgm',
    name: 'Padded GM Target (31%)',
    short: 'Padded GM',
    cta: 'Review Padded GM',
    cloneId: 'STR-2857-PADGM',
    rank: 3,
    recommended: false,
    keyChange: 'GM target 22% → 31%',
    changeSize: '1 objective',
    opt: { gm: 25, st: 53 },
    corr: { gm: 16, st: 52 },
    netSales: 1040000,
    markdown: 268000,
    aur: 68,
    aum: 11,
    pointers: [
      'Pads the GM target by 9 pts (the 20% to 11% gap) to a 31% objective',
      'Cuts corrected sell-through to 52%, 8 pts below the goal',
    ],
    verdict: 'Sacrifices sell-through',
    patch: [
      { label: 'GM % target', from: '22%', to: '31%', note: 'Padded by the 9 pt optimizer gap' },
      { label: 'ST % target', from: '60%', to: 'Unchanged', note: 'Falls to 52% on corrected demand' },
    ],
    settings: { gmTarget: 31 },
  },
  {
    id: 'baseline',
    name: 'Standard Re-Opt (Baseline)',
    short: 'Baseline',
    cta: 'Review Baseline',
    cloneId: 'STR-2857-BASE',
    rank: 4,
    recommended: false,
    keyChange: 'No rule change',
    changeSize: 'No change',
    opt: { gm: 20, st: 60 },
    corr: { gm: 11, st: 59 },
    netSales: 1180000,
    markdown: 311000,
    aur: 64,
    aum: 7,
    pointers: [
      'Reuses the flat ADA elasticity model with no guardrail change',
      'Fails the 22% GM objective by 11 pts on corrected demand',
    ],
    verdict: 'Fails GM objective',
    patch: [{ label: 'Guard rails', from: 'As live', to: 'Unchanged', note: 'Straight re-optimization only' }],
    settings: {},
  },
];

/** Output projections and system values a planner can never copy as targets (read-only). */
export const COPY_EXCLUDED = ['net sales', 'markdown', 'AUR', 'AUM', 'ADA elasticity', 'data flags'];

/** Deterministic ranking order used by the comparison matrix. */
export const RANKING_RULES = [
  'Data-flag gate (none required here)',
  'Primary objective: 22% GM on corrected demand',
  'Secondary objective: 60% ST goal',
  'Strategy-level rule feasibility',
  'Minimal-change tie-breaker (Baseline wins ties)',
];

/**
 * Sample states other than confirmed off-plan, so the prototype covers them. An early signal stops after
 * diagnosis with clones suppressed; a data flag overrides the status and holds every recommendation.
 */
export const AMBER_SAMPLE = {
  code: '#STR-2903',
  name: 'Footwear Fall Clear',
  signal: 'Early signal · 3 days of PCD 1 actuals',
  target: { st: 55, gm: 24 },
  live: { st: 52, gm: 19 },
  summary: 'Units on 40–49% off are running ahead of forecast, pulling the GM run-rate 5 pts under objective.',
  causes: [
    '40–49% band share is 31% actual against 22% forecast',
    'Unit response is +28% above the ADA elasticity model, on limited evidence so far',
  ],
  nextCheck: 'Re-checked when the full PCD 1 actuals load. Clones are prepared only if the signal is confirmed.',
};

export const HOLD_SAMPLE = {
  code: '#STR-2790',
  name: 'Knitwear Winter Clear',
  wouldRead: 'off plan',
  flags: {
    inventory_gap: {
      label: 'Inventory gap',
      failed: 0,
      finding: 'Inventory coverage is 82%, below the 90% needed',
      fix: 'Reload the missing store inventory feed, then re-check.',
    },
    overlap: {
      label: 'SKU-store overlap',
      failed: 1,
      finding: '14 SKU-store combinations also sit in another live strategy',
      fix: 'Remove the overlapping SKU-stores from one strategy, then re-check.',
    },
    resync_spike: {
      label: 'Re-sync spike',
      failed: 2,
      finding: 'A sales restatement arrived after the PCD 1 load and is not yet verified',
      fix: 'Wait for the re-sync to be verified, then re-check.',
    },
  },
};
