// Alert Copilot (Ask Iris) rule logic: the four alert classifications, the business scenarios
// Iris recommends from, the alert configuration schema (spec §8.4), natural-language parsing
// and blast-radius checks. Hierarchy values live in ./hierarchy.

import { CHANNELS, DIVISIONS, summarise } from './hierarchy';
import { getStrategyTable } from './strategies';

export const COPILOT_SCOPE_LABEL = 'Alerts · Create via Agent';

export const OPERATORS = {
  '<': 'is below',
  '>': 'is above',
  '<=': 'is at or below',
  '>=': 'is at or above',
  '==': 'is equal to',
};

export const CADENCES = {
  pcdClose: 'PCD Close',
  daily: 'Daily · 06:00',
  weekly: 'Weekly · Mon 07:00',
  dayAfterPcd: '1 day after PCD ends',
};

// ---------- Configuration schema (spec §8.4) ----------

export const SEVERITY_LEVELS = ['Critical', 'High', 'Medium', 'Low'];
export const STRATEGY_STATUSES = ['Active', 'Archived', 'Completed', 'Discarded', 'Draft'];
export const APPROVAL_STATUSES = ['Draft', 'Processing', 'Pending Review', 'Initially Approved', 'Finalised'];
export const LOOK_AT = ['Actual', 'Finalised', 'IA Recommended'];
export const CALCULATIONS = ['Overall', 'Lowest', 'Highest', 'Average'];
export const HORIZONS = ['This PCD', 'Last PCD', 'Last N', 'Season'];
export const CHECK_AT = ['Strategy discounting level', 'Custom level'];
export const RUN_TIMINGS = [
  CADENCES.pcdClose,
  '2 days before PCD starts',
  'When 50% of PCD has elapsed',
  CADENCES.dayAfterPcd,
  CADENCES.daily,
  CADENCES.weekly,
];
export const ACTIVE_PERIODS = ['No end date', 'Until end of season (03-31-2027)'];
export const NOTIFY_CHANNELS = ['In-App', 'Email'];
export const RECIPIENTS = ['Strategy Owner', 'You'];
export const NOTIFY_ON = ['Alert trigger', 'Alert resolution'];
export const COMBINATIONS = { all: 'All combinations', filtered: 'Only the filtered hierarchy combinations' };

/** Approval statuses mapped onto the strategy approval stages used by the dashboard. */
const STATUS_STAGES = {
  Draft: ['initial'],
  Processing: [],
  'Pending Review': ['initial'],
  'Initially Approved': ['final'],
  Finalised: ['approved', 'executed'],
};

/** Scope choices: every strategy, or only those whose prices are at least initially approved. */
export const APPROVED_ONLY = ['Initially Approved', 'Finalised'];
export const EVERY_STRATEGY = ['Pending Review', ...APPROVED_ONLY];

const stagesFor = (statuses) => [...new Set(statuses.flatMap((s) => STATUS_STAGES[s]))];

// The four classifications from the spec. `tableCategories` maps the seeded alerts onto them.
export const CATEGORIES = [
  { id: 'performance', label: 'Performance', focus: 'whether your markdowns are actually moving product', tableCategories: ['Performance'] },
  { id: 'pricing', label: 'Pricing & Margin', focus: 'protecting margin while you clear stock', tableCategories: ['Pricing', 'Pricing & Margin'] },
  { id: 'inventory', label: 'Inventory Risk', focus: 'ending the season with the right stock', tableCategories: ['Inventory Risk'] },
  { id: 'governance', label: 'Governance & Drafts', focus: 'getting every price change approved and launched on time', tableCategories: ['Approval', 'Governance & Drafts'] },
];

const categoryLabel = (id) => CATEGORIES.find((c) => c.id === id).label;

// ---------- Metrics ----------

const ratio = (num, den) => (den ? (num / den) * 100 : 0);

/**
 * Metric catalog. `vsPlan` metrics compare actuals with the finalised plan for the same
 * weeks, so thresholds read as "% of Finalised"; `current` gives today's value per strategy.
 */
export const METRICS = {
  revenue: { label: 'Revenue', vsPlan: true, category: 'performance', current: (r) => ratio(r.actual.revenue, r.faTd.revenue) },
  sellThrough: { label: 'Sell-through %', vsPlan: true, category: 'performance', current: (r) => ratio(r.actual.sellThrough, r.faTd.sellThrough) },
  units: { label: 'Sales units', vsPlan: true, category: 'performance', current: (r) => ratio(r.actual.units, r.faTd.units) },
  rateOfSale: { label: 'Rate of sale', vsPlan: true, category: 'performance' },
  gmPct: { label: 'Gross margin %', vsPlan: true, category: 'pricing', current: (r) => ratio(r.actual.gmPct, r.faTd.gmPct) },
  gm: { label: 'Gross margin', vsPlan: true, category: 'pricing', current: (r) => ratio(r.actual.gm, r.faTd.gm) },
  markdownPct: { label: 'Markdown %', unit: '%', category: 'pricing', current: (r) => r.fa.markdownPct },
  aur: { label: 'AUR', vsPlan: true, category: 'pricing', current: (r) => ratio(r.actual.aur, r.faTd.aur) },
  basePrice: { label: 'Base price', unit: '$', category: 'pricing' },
  inventory: { label: 'Inventory units', unit: ' units', category: 'inventory', global: true },
  productAge: { label: 'Product age', unit: ' days', category: 'inventory', global: true },
  weeksOfSupply: { label: 'Weeks of supply', unit: ' weeks', category: 'inventory', global: true },
};

const METRIC_KEYWORDS = [
  ['sellThrough', /sell[\s-]?through|\bst\b/],
  ['revenue', /revenue|sales \$|net sales/],
  ['gmPct', /gross margin|\bgm\b|margin/],
  ['markdownPct', /markdown|discount depth/],
  ['rateOfSale', /rate of sale|\bros\b|sales lift/],
  ['units', /sales units|units sold/],
  ['aur', /\baur\b|average unit retail/],
  ['basePrice', /base price/],
  ['inventory', /inventory|on[\s-]?hand|stock ?out|stock units|stock level/],
  ['productAge', /aging|ageing|product age|days old/],
  ['weeksOfSupply', /weeks of supply|\bwos\b/],
];

// ---------- Strategy data ----------

export function getStrategies() {
  return getStrategyTable({ viewBy: 'strategy', criticality: [], stages: [] }).rows.map((r) => {
    const [start, end] = r.dateRange.split(' - ');
    return { ...r, start, end };
  });
}

export const STRATEGY_NAMES = getStrategies().map((s) => s.strategy);

/** Strategies without an active Performance alert watching their revenue or sell-through. */
export function unguardedStrategies(alerts) {
  const guards = alerts.filter((a) => a.active && a.category === 'Performance');
  const guarded = (s) =>
    guards.some((a) =>
      a.covers ? a.covers.includes(s.strategy) : a.strategy === s.strategy || (!a.strategy && a.scope === 'Strategy'),
    );
  return getStrategies().filter((s) => !guarded(s));
}

function compare(value, operator, threshold) {
  switch (operator) {
    case '<': return value < threshold;
    case '>': return value > threshold;
    case '<=': return value <= threshold;
    case '>=': return value >= threshold;
    default: return Math.abs(value - threshold) < 0.5;
  }
}

/** Today's value of the rule's metric for a strategy, or null when it can't be measured yet. */
export function currentValue(rule) {
  if (rule.lookAt === 'IA Recommended' && rule.metric === 'gmPct') return (s) => Math.abs(s.ia.gmPct - s.fa.gmPct);
  return METRICS[rule.metric]?.current ?? null;
}

/** Strategies in scope and, where the metric is measurable today, the ones that would trigger. */
export function blastRadius(draft) {
  if (draft.scope === 'Global') return { kind: 'global', eligible: [], breaching: [] };
  const stages = stagesFor(draft.approvalStatuses);
  const toIso = (mdy) => {
    const [m, d, y] = mdy.split('-');
    return `${y}-${m}-${d}`;
  };
  const inRange = (s) => {
    if (!draft.dateFrom && !draft.dateTo) return true;
    if (draft.dateFrom && toIso(s.end) < toIso(draft.dateFrom)) return false;
    if (draft.dateTo && toIso(s.start) > toIso(draft.dateTo)) return false;
    return true;
  };
  const eligible = getStrategies().filter(
    (s) =>
      stages.includes(s.stage) &&
      (!draft.strategyNames.length || draft.strategyNames.includes(s.strategy)) &&
      (!draft.createdBy?.length || draft.createdBy.some((name) => s.createdBy.split(', ').includes(name))) &&
      inRange(s),
  );
  const current = currentValue(draft.rule);
  const breaching = current ? eligible.filter((s) => compare(current(s), draft.rule.operator, draft.rule.threshold)) : [];
  return { kind: 'strategy', eligible, breaching, measurable: Boolean(current) };
}

/** Strategy dates are stored as MM-DD-YYYY. */
export function validateDateRange(dateFrom, dateTo) {
  if (!dateFrom || !dateTo) return null;
  const toIso = (mdy) => {
    const [m, d, y] = mdy.split('-');
    return `${y}-${m}-${d}`;
  };
  return toIso(dateFrom) <= toIso(dateTo) ? null : 'The start date must be on or before the end date.';
}



// ---------- Business scenarios ----------

const strategyDraft = ({ rule, ...fields }) => ({
  scope: 'Strategy',
  description: '',
  notifyMessage: '',
  approvalStatuses: APPROVED_ONLY,
  strategyStatuses: ['Active'],
  strategyNames: [],
  createdBy: [],
  autoIncludeFuture: true,
  dateFrom: null,
  dateTo: null,
  business: { mode: 'all', divisions: [], regions: [], countries: [], channels: [] },
  activePeriod: ACTIVE_PERIODS[0],
  channels: NOTIFY_CHANNELS,
  recipients: RECIPIENTS,
  notifyOn: ['Alert trigger'],
  blocksApproval: false,
  ...fields,
  rule: { calculation: 'Overall', checkAt: CHECK_AT[0], ...rule },
});

const globalDraft = ({ rule, ...fields }) => ({
  scope: 'Global',
  description: '',
  notifyMessage: '',
  activePeriod: ACTIVE_PERIODS[0],
  channels: NOTIFY_CHANNELS,
  recipients: ['You'],
  notifyOn: ['Alert trigger'],
  blocksApproval: false,
  business: { mode: null, divisions: [], regions: [], countries: [], channels: [] },
  ...fields,
  rule: { calculation: 'Overall', checkAt: CHECK_AT[1], ...rule },
});

export const SCENARIOS = [
  {
    id: 'perf-revenue',
    question: 'How far behind plan before I flag it?',
    category: 'performance',
    title: 'Catch revenue shortfalls while there is still time to act',
    approach:
      "I'll compare actual revenue with your finalised plan at every price change, and flag any strategy that falls behind while you can still deepen or extend the markdown.",
    outcome: 'Shortfalls surface at PCD close instead of at season end.',
    thresholdReason: 'a 10% shortfall is large enough to act on without flagging everyday noise.',
    build: () =>
      strategyDraft({
        name: 'PCD Revenue Underperformance Guardrail',
        approvalStatuses: EVERY_STRATEGY,
        thresholdOptions: [90, 95, 100],
        severity: 'High',
        runTiming: CADENCES.pcdClose,
        rule: { lookAt: 'Actual', metric: 'revenue', operator: '<', threshold: 90, horizon: 'This PCD' },
      }),
  },
  {
    id: 'perf-target-early',
    question: 'What sell-through pace should I tell you about?',
    category: 'performance',
    title: 'Ease off discounts on strategies running ahead of plan',
    approach:
      "I'll watch season sell-through against plan and tell you when a strategy is keeping pace or better, so you can hold back further markdowns.",
    outcome: 'Margin kept on stock that will sell without a deeper discount.',
    thresholdReason: '100% of plan means stock is selling at least as fast as you planned.',
    build: () =>
      strategyDraft({
        name: 'Sell-Through Target Achieved Early',
        approvalStatuses: EVERY_STRATEGY,
        thresholdOptions: [95, 100, 105],
        severity: 'Medium',
        runTiming: CADENCES.pcdClose,
        rule: { lookAt: 'Actual', metric: 'sellThrough', operator: '>=', threshold: 100, horizon: 'Season' },
      }),
  },
  {
    id: 'perf-no-lift',
    question: 'How much should a price change lift sales, at least?',
    category: 'performance',
    title: 'Spot markdowns that are not lifting sales',
    approach:
      "I'll compare the rate of sale after each price change with the one before it, and flag discounts that did not speed sales up enough.",
    outcome: 'Ineffective discounts get reworked before the next price change.',
    thresholdReason: 'a discount that lifts sales by less than 10% is rarely paying for itself.',
    param: { label: 'Minimum sales lift versus the last price change', options: [105, 110, 120], suffix: '%', default: 110 },
    build: (threshold = 110) =>
      strategyDraft({
        name: 'Markdown Lift Shortfall',
        approvalStatuses: EVERY_STRATEGY,
        severity: 'Medium',
        runTiming: CADENCES.pcdClose,
        rule: { lookAt: 'Actual', metric: 'rateOfSale', operator: '<', threshold, calculation: 'Average', horizon: 'Last PCD', basis: 'of last PCD' },
      }),
  },
  {
    id: 'pricing-base-change',
    question: 'How big a base-price change should I flag?',
    category: 'pricing',
    title: 'Protect approved prices from late base-price changes',
    approach:
      "I'll compare each base price with the price your markdown was calculated on, and flag changes made after approval.",
    outcome: 'Price errors are fixed before they reach the shop floor.',
    thresholdReason: 'a move above $5 changes what the markdown was planned on, while rounding stays quiet.',
    build: () =>
      strategyDraft({
        name: 'Base Price Change After Finalisation',
        thresholdOptions: [2, 5, 10],
        severity: 'High',
        runTiming: CADENCES.dayAfterPcd,
        rule: { lookAt: 'Actual', metric: 'basePrice', operator: '>', threshold: 5, horizon: 'This PCD', basis: 'vs calculation price' },
      }),
  },
  {
    id: 'pricing-dispersion',
    question: 'How wide a price swing is too wide?',
    category: 'pricing',
    title: 'Keep price swings within brand guardrails',
    approach:
      "I'll compare the lowest and highest final price for each class and channel across price changes, and flag swings that are too wide.",
    outcome: 'Consistent shelf prices and fewer customer complaints about erratic pricing.',
    thresholdReason: '75% leaves room for planned markdown steps and still catches erratic swings.',
    build: () =>
      strategyDraft({
        name: 'High Final Price Dispersion',
        approvalStatuses: EVERY_STRATEGY,
        thresholdOptions: [60, 75, 90],
        severity: 'Medium',
        runTiming: CADENCES.pcdClose,
        rule: { lookAt: 'Finalised', metric: 'priceSpread', operator: '>', threshold: 75, unit: '%', horizon: 'Season', basis: 'between lowest & highest PCD at Class × Channel' },
      }),
  },
  {
    id: 'pricing-ia-drift',
    question: 'How much margin drift can you accept?',
    category: 'pricing',
    title: 'Stay close to plan when IA margin guidance moves',
    approach:
      "I'll compare the gross margin IA recommends with the margin you finalised, and flag strategies where the two move apart.",
    outcome: 'You review the gap before the next price change locks in.',
    thresholdReason: '5 points is the point where the difference is big enough to change a pricing decision.',
    param: { label: 'Allowed margin drift', options: [3, 5, 10], suffix: ' pts', default: 5 },
    build: (threshold = 5) =>
      strategyDraft({
        name: 'IA Margin Recommendation Drift',
        approvalStatuses: EVERY_STRATEGY,
        severity: 'Medium',
        runTiming: CADENCES.pcdClose,
        rule: { lookAt: 'IA Recommended', metric: 'gmPct', operator: '>', threshold, unit: ' pts', horizon: 'This PCD', basis: 'drift from Finalised' },
      }),
  },
  {
    id: 'inv-stockout',
    question: 'What stock level counts as low?',
    category: 'inventory',
    title: 'Get ahead of stock-outs before they cost sales',
    approach:
      "I'll check on-hand units every morning and flag products that drop below a safe floor.",
    outcome: 'Products are replenished or re-routed before shelves empty.',
    thresholdReason: '20 units leaves a little time to replenish or move stock.',
    param: { label: 'Safe stock floor', options: [10, 20, 50], suffix: ' units', default: 20 },
    build: (threshold = 20) =>
      globalDraft({
        name: 'Low Inventory Unit Check',
        severity: 'Medium',
        runTiming: CADENCES.daily,
        rule: { lookAt: 'Actual', metric: 'inventory', operator: '<', threshold, horizon: 'This PCD' },
      }),
  },
  {
    id: 'inv-aging',
    question: 'How old is too old for stock?',
    category: 'inventory',
    title: 'Clear ageing stock before it loses value',
    approach:
      "I'll check how long stock has been on hand each week and flag products past your age limit.",
    outcome: 'Slow movers are marked down early, while they can still recover value.',
    thresholdReason: '180 days is roughly two selling seasons.',
    param: { label: 'Age limit', options: [90, 180, 365], suffix: ' days', default: 180 },
    build: (threshold = 180) =>
      globalDraft({
        name: 'Product Aging Limit Exceeded',
        severity: 'Low',
        runTiming: CADENCES.weekly,
        rule: { lookAt: 'Actual', metric: 'productAge', operator: '>', threshold, calculation: 'Highest', horizon: 'Season' },
      }),
  },
  {
    id: 'gov-draft-inaction',
    question: 'How many days without edits before I remind the owner?',
    category: 'governance',
    title: 'Stop draft strategies from missing their price change date',
    approach:
      "I'll watch drafts and strategies awaiting review, and remind owners when one sits untouched as its price change approaches.",
    outcome: 'Price changes launch on the planned date.',
    thresholdReason: '3 days still leaves time to review and approve before launch.',
    param: { label: 'Days untouched before launch', options: [2, 3, 5], suffix: ' days', default: 3 },
    build: (threshold = 3) =>
      strategyDraft({
        name: 'Draft Strategy Inaction Reminder',
        severity: 'Critical',
        runTiming: CADENCES.daily,
        approvalStatuses: ['Draft', 'Pending Review'],
        strategyStatuses: ['Draft'],
        rule: { lookAt: 'Draft', metric: 'untouched', operator: '>=', threshold, unit: ' days', horizon: 'Before PCD starts', basis: 'without edits' },
      }),
  },
];

/** A fresh draft for a scenario, before any follow-up answers. */
export function draftFromScenario(scenarioId) {
  const scenario = SCENARIOS.find((item) => item.id === scenarioId);
  return {
    ...scenario.build(scenario.param?.default),
    scenarioId,
    category: categoryLabel(scenario.category),
    saveForReuse: false,
    reuseName: scenario.title,
  };
}

// ---------- Follow-up questions ----------

/** The questions Iris asks, one at a time. A level the user already typed is not asked again. */
export const configQuestions = (draft) => [
  ...(!draft.scenarioId && draft.rule.threshold != null ? [] : ['level']),
  'scope',
  'notify',
];

/** The trigger level's choices and unit. */
export function levelParam(draft) {
  const scenario = SCENARIOS.find((item) => item.id === draft.scenarioId);
  if (scenario?.param) return scenario.param;
  const unit = thresholdUnit(draft.rule);
  return { options: draft.thresholdOptions ?? [], suffix: `${unit}${METRICS[draft.rule.metric]?.vsPlan ? ' of plan' : ''}` };
}

export const formatLevel = (value, suffix) => (suffix === '$' ? `$${value}` : `${value}${suffix}`);

const sameList = (a, b) => a.length === b.length && a.every((item) => b.includes(item));
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const flagsToday = (radius) => (radius.measurable ? `${radius.breaching.length || 'None'} would flag today` : null);

const notifyText = ({ recipients, channels }) =>
  `${recipients.length > 1 ? 'You and the strategy owner' : recipients[0] === 'You' ? 'Only you' : 'The strategy owner'}, by ${
    channels.length > 1 ? 'in-app and email' : channels[0] === 'Email' ? 'email only' : 'in-app only'
  }`;

function scopeOptions(draft) {
  if (draft.scope === 'Global') {
    const business = { mode: 'all', divisions: [], regions: [], countries: [], channels: [] };
    return [{ id: 'all', label: `All ${DIVISIONS.length} divisions`, patch: { business }, recommended: true }];
  }
  const option = (id, approvalStatuses, label) => {
    const radius = blastRadius({ ...draft, approvalStatuses, strategyNames: [] });
    return {
      id,
      label: label(radius.eligible.length),
      hint: flagsToday(radius),
      patch: { approvalStatuses, strategyNames: [], autoIncludeFuture: true },
      recommended: sameList(draft.baseline.approvalStatuses, approvalStatuses),
    };
  };
  if (draft.baseline.approvalStatuses.includes('Draft')) {
    return [option('drafts', draft.baseline.approvalStatuses, (n) => `All ${plural(n, 'strategy', 'strategies')} awaiting initial approval`)];
  }
  return [
    option('every', EVERY_STRATEGY, (n) => `All ${n} strategies, including ones awaiting approval`),
    option('approved', APPROVED_ONLY, (n) => `Only the ${n} with initially or fully approved prices`),
  ].sort((a, b) => b.recommended - a.recommended);
}

function notifyOptions(draft) {
  const both = NOTIFY_CHANNELS;
  const choices =
    draft.scope === 'Global'
      ? [[['You'], both], [['You'], ['In-App']], [['You'], ['Email']]]
      : [[RECIPIENTS, both], [['You'], both], [['You'], ['Email']]];
  return choices.map(([recipients, channels]) => ({
    id: `${recipients.join()}-${channels.join()}`,
    label: notifyText({ recipients, channels }),
    patch: { recipients, channels },
    recommended: sameList(draft.baseline.recipients, recipients) && sameList(draft.baseline.channels, channels),
  }));
}

/** Why a typed trigger level can't be used, or null when it can. */
export function levelError(draft, value) {
  const number = Number(value);
  if (value === '' || !Number.isFinite(number) || number <= 0) return 'Enter a number above zero.';
  const { suffix } = levelParam(draft);
  if (/units|days/.test(suffix) && !Number.isInteger(number)) return 'Enter a whole number.';
  if (draft.rule.metric === 'markdownPct' && number > 100) return 'Markdown cannot be more than 100%.';
  return /%/.test(suffix) && number > 300 ? 'Enter a percentage of 300 or less.' : null;
}

/** What can be picked by hand for the scope question, and the draft change that picking makes. */
export function pickerValues(draft) {
  if (draft.scope === 'Global') {
    return {
      options: DIVISIONS,
      patch: (divisions) => ({ business: { ...draft.business, mode: 'selected', divisions } }),
    };
  }
  const approvalStatuses = draft.baseline.approvalStatuses.includes('Draft') ? draft.baseline.approvalStatuses : EVERY_STRATEGY;
  return {
    options: blastRadius({ ...draft, approvalStatuses, strategyNames: [] }).eligible.map((s) => s.strategy),
    patch: (strategyNames) => ({ approvalStatuses, strategyNames, autoIncludeFuture: false }),
  };
}

/** One question: what to ask, the choices and which choice the draft currently holds. */
export function setupQuestion(draft, key) {
  if (key === 'level') {
    const { options, suffix } = levelParam(draft);
    const scenario = SCENARIOS.find((item) => item.id === draft.scenarioId);
    return {
      title: 'Trigger level',
      prompt: scenario?.question ?? 'What level should trigger it?',
      note: scenario?.thresholdReason,
      answer: draft.rule.threshold == null ? null : formatLevel(draft.rule.threshold, suffix),
      custom: true,
      options: options.map((value) => ({
        id: String(value),
        label: formatLevel(value, suffix),
        hint: flagsToday(blastRadius({ ...draft, rule: { ...draft.rule, threshold: value } })),
        patch: { rule: { threshold: value } },
        recommended: draft.baseline.rule.threshold === value,
        selected: draft.rule.threshold === value,
      })),
    };
  }
  if (key === 'scope') {
    const global = draft.scope === 'Global';
    const { business, strategyNames, approvalStatuses } = draft;
    const options = scopeOptions(draft).map((o) => ({
      ...o,
      selected: global
        ? business.mode === 'all' && !business.regions.length
        : !strategyNames?.length && sameList(approvalStatuses, o.patch.approvalStatuses),
    }));
    let answer = options.find((o) => o.selected)?.label ?? null;
    if (global && business.mode === 'selected') {
      answer = [summarise(business.divisions, 'All divisions'), business.regions.length ? summarise(business.regions, '') : null]
        .filter(Boolean)
        .join(' · ');
    } else if (!global && strategyNames.length) {
      answer = summarise(strategyNames, '');
    }
    return {
      title: global ? 'Divisions' : 'Strategies',
      prompt: global ? 'Which divisions should I watch?' : 'Which strategies should I watch?',
      answer,
      picker: global ? 'divisions' : 'strategies',
      options,
    };
  }
  return {
    title: 'Notify',
    prompt: 'Who should hear about it?',
    answer: notifyText(draft),
    options: notifyOptions(draft).map((o) => ({
      ...o,
      selected: sameList(draft.recipients, o.patch.recipients) && sameList(draft.channels, o.patch.channels),
    })),
  };
}

// ---------- Presentation helpers ----------

const METRIC_LABELS = { ...Object.fromEntries(Object.entries(METRICS).map(([k, m]) => [k, m.label])), priceSpread: 'price spread' };

export const thresholdUnit = (rule) => {
  const m = METRICS[rule.metric];
  return rule.unit ?? (m?.vsPlan ? '%' : m?.unit ?? '');
};

/** A threshold with its unit: "$5" for money, "90%" or "20 units" for everything else. */
export const formatThreshold = (value, rule) => {
  const unit = thresholdUnit(rule);
  return unit === '$' ? `$${value}` : `${value}${unit}`;
};

export function ruleText({ lookAt, metric, operator, threshold, unit, basis, horizon, calculation }) {
  if (metric === 'untouched') return `Draft strategy untouched for ${threshold}+ days before PCD starts`;
  const m = METRICS[metric];
  const suffix = unit ?? (m?.vsPlan ? '%' : m?.unit ?? '');
  const of = basis ?? (m?.vsPlan ? 'of Finalised' : '');
  const calc = calculation && calculation !== 'Overall' ? ` (${calculation.toLowerCase()})` : '';
  const level = suffix === '$' ? `$${threshold}` : `${threshold}${suffix}`;
  return [`${lookAt} ${METRIC_LABELS[metric]}${calc}`, OPERATORS[operator], level, of, horizon ? `· ${horizon}` : '']
    .filter(Boolean)
    .join(' ');
}

export const listOrAll = (values, all) => (values?.length ? values.join(', ') : all);

const COMPARISONS = { '<': 'is below', '>': 'is more than', '<=': 'is at or below', '>=': 'reaches at least', '==': 'equals' };

/** The trigger in retail language, e.g. "actual revenue is below 90% of the finalised plan". */
export function conditionText(rule) {
  const { lookAt, metric, operator, threshold } = rule;
  const value = threshold ?? 'your chosen value';
  const compare = COMPARISONS[operator];
  switch (metric) {
    case 'untouched':
      return `a draft has had no edits for ${value} days or more before its price change starts`;
    case 'priceSpread':
      return `final prices for the same class and channel differ by more than ${value}% across price changes`;
    case 'basePrice':
      return `a base price moves by more than $${value} from the price the markdown was calculated on`;
    case 'inventory':
      return `on-hand stock ${compare} ${value} units`;
    case 'productAge':
      return `stock has been on hand for more than ${value} days`;
    case 'rateOfSale':
      return `rate of sale after a price change is below ${value}% of the previous one`;
    default: {
      if (lookAt === 'IA Recommended' && metric === 'gmPct') {
        return `IA's recommended gross margin differs from your finalised plan by more than ${value} points`;
      }
      const m = METRICS[metric];
      const subject = `${lookAt === 'IA Recommended' ? 'IA recommended' : lookAt.toLowerCase()} ${m.label.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())}`;
      const level = threshold == null ? value : formatThreshold(threshold, rule);
      return `${subject} ${compare} ${level}${m.vsPlan ? ' of the finalised plan' : ''}`;
    }
  }
}

export const combinationsLabel = (draft) =>
  draft.business.mode === 'selected' ? COMBINATIONS.filtered : COMBINATIONS.all;

export function productText({ scope, business }) {
  if (scope === 'Global' && !business.mode) return 'Not selected yet';
  return `${summarise(business.divisions, 'All divisions', 3)} · all departments`;
}

export function storeText({ business }) {
  const channels = business.channels.length && business.channels.length < CHANNELS.length ? business.channels.join(', ') : 'BnM and Ecom';
  return [summarise(business.regions, 'All regions', 3), business.countries.length ? summarise(business.countries, '', 3) : null, channels]
    .filter(Boolean)
    .join(' · ');
}

export function timingPhrase(runTiming) {
  if (runTiming === CADENCES.pcdClose) return 'at every PCD close';
  if (runTiming.startsWith('Daily')) return 'every day';
  if (runTiming.startsWith('Weekly')) return 'every week';
  return runTiming.charAt(0).toLowerCase() + runTiming.slice(1).replace(/^(\d)/, 'at $1');
}

export function dateRangeText(draft) {
  if (!draft.dateFrom && !draft.dateTo) return 'Any date';
  return `${draft.dateFrom || 'Any start'} – ${draft.dateTo || 'Any end'}`;
}

export function strategyText(draft) {
  const names = draft.strategyNames.length
    ? draft.strategyNames.join(', ')
    : `All ${blastRadius(draft).eligible.length} matching strategies`;
  return `${names}${!draft.strategyNames.length && draft.autoIncludeFuture ? ' · includes future ones' : ''}`;
}

/** The ledger row written when a draft is confirmed (same fields as the manual form). */
export function toAlertFields(draft) {
  return {
    name: draft.name,
    category: draft.category,
    severity: draft.severity,
    scope: draft.scope,
    runTiming: draft.runTiming,
    blocksApproval: draft.blocksApproval,
    rule: ruleText(draft.rule),
    source: 'IRIS',
    scenarioId: draft.scenarioId,
    ...(draft.scope === 'Strategy' && { covers: blastRadius(draft).eligible.map((s) => s.strategy) }),
  };
}

/** Existing alerts that already watch the same metric family, for duplicate warnings. */
export function findOverlaps(draft, alerts) {
  const label = METRICS[draft.rule.metric]?.label.toLowerCase().replace(' %', '');
  if (!label) return [];
  return alerts.filter((a) => a.active && (a.name.toLowerCase().includes(label) || a.rule === ruleText(draft.rule)));
}

// ---------- Natural language ----------

const SEVERITY_WORDS = /\b(critical|high|medium|low)\b/;
const capitalise = (s) => s[0].toUpperCase() + s.slice(1);

function parseCadence(text) {
  const before = text.match(/(\d+)\s*days?\s*before\s*(?:the\s*)?(?:pcd|price change)/);
  if (before) return `${before[1]} days before PCD starts`;
  const after = text.match(/(\d+)\s*days?\s*after\s*(?:the\s*)?(?:pcd|price change)/);
  if (after) return `${after[1]} day${after[1] === '1' ? '' : 's'} after PCD ends`;
  if (/\bdaily\b|every day/.test(text)) return CADENCES.daily;
  if (/\bweekly\b|every week/.test(text)) return CADENCES.weekly;
  if (/pcd close|price change closes|end of (?:the )?pcd/.test(text)) return CADENCES.pcdClose;
  return null;
}

const stripCadence = (text) =>
  text.replace(/(\d+)\s*days?\s*(before|after)\s*(?:the\s*)?(?:pcd|price change)(?:\s*(starts|ends))?/g, ' ');

function parseOperator(text) {
  if (/at least|reaches|hits|or above|or more/.test(text)) return '>=';
  if (/at most|or below|or less/.test(text)) return '<=';
  if (/below|under|less than|drops?|falls?|lower than|short of|</.test(text)) return '<';
  if (/above|over|exceeds?|more than|greater|higher than|>/.test(text)) return '>';
  return null;
}

function parseThreshold(text) {
  const match = stripCadence(text).match(/(\d+(?:\.\d+)?)\s*(%|percent|pts?|points?|units?|days?)?/);
  return match ? Number(match[1]) : null;
}

/** Threshold, severity, cadence, blocking, channel or recipient changes to apply to a draft. */
export function parseMutation(text) {
  const t = text.toLowerCase();
  const patch = {};
  const threshold = parseThreshold(t);
  if (threshold !== null) patch.threshold = threshold;
  const severity = t.match(SEVERITY_WORDS);
  if (severity) patch.severity = capitalise(severity[1]);
  const cadence = parseCadence(t);
  if (cadence) patch.runTiming = cadence;
  if (/notify only|don'?t block|do not block|unblock/.test(t)) patch.blocksApproval = false;
  else if (/block/.test(t)) patch.blocksApproval = true;
  if (/email only|only (by )?email/.test(t)) patch.channels = ['Email'];
  else if (/in-?app only|only in-?app/.test(t)) patch.channels = ['In-App'];
  if (/only me|just me|notify me only/.test(t)) patch.recipients = ['You'];
  if (/resol/.test(t)) patch.notifyOn = NOTIFY_ON;
  const calculation = CALCULATIONS.find((c) => new RegExp(`\\b${c.toLowerCase()}\\b`).test(t) && c !== 'Overall');
  if (calculation) patch.calculation = calculation;
  return Object.keys(patch).length ? patch : null;
}

/** Name for an alert described in plain English, e.g. "Sell-Through Below 85% · 2 days before PCD". */
export function customAlertName({ metric: metricKey, operator, threshold }, runTiming) {
  const metric = METRICS[metricKey];
  const title = metric.label.replace(' %', '').replace(/\b\w/g, (c) => c.toUpperCase());
  const direction = operator.startsWith('<') ? 'Below' : 'Above';
  const level = metric.unit === '$' ? `$${threshold ?? '…'}` : `${threshold ?? '…'}${metric.vsPlan || metric.unit === '%' ? '%' : ''}`;
  const timing = /before/.test(runTiming) ? ` · ${runTiming.replace(' starts', '')}` : '';
  return `${title} ${direction} ${level}${timing}`;
}

/** Builds a draft from a plain-English rule; anything missing is asked as a follow-up. */
export function draftFromText(text) {
  const t = text.toLowerCase();
  const metricKey = METRIC_KEYWORDS.find(([, pattern]) => pattern.test(t))?.[0];
  if (!metricKey) return null;
  const metric = METRICS[metricKey];
  const threshold = parseThreshold(t);
  const operator = parseOperator(t) ?? (metricKey === 'productAge' ? '>' : '<');
  const severity = t.match(SEVERITY_WORDS)?.[1];
  const horizon = /last pcd/.test(t) ? 'Last PCD' : /season/.test(t) ? 'Season' : 'This PCD';
  const cadence = parseCadence(t) ?? (metric.global ? CADENCES.daily : CADENCES.pcdClose);
  const rule = { lookAt: /ia recommend/.test(t) ? 'IA Recommended' : 'Actual', metric: metricKey, operator, threshold, horizon };

  const base = metric.global ? globalDraft : strategyDraft;
  const name = customAlertName(rule, cadence);

  return {
    ...base({
      name,
      severity: severity ? capitalise(severity) : metric.global ? 'Medium' : 'High',
      runTiming: cadence,
      rule,
      ...(!metric.global && (metric.category === 'performance' || metricKey === 'markdownPct') && { approvalStatuses: EVERY_STRATEGY }),
    }),
    scenarioId: null,
    category: categoryLabel(metric.category),
    saveForReuse: false,
    reuseName: name,
    thresholdOptions: metric.vsPlan ? [80, 85, 90] : metricKey === 'productAge' ? [90, 180, 365] : metric.unit === '$' ? [2, 5, 10] : [10, 20, 50],
  };
}

/** Classifies a typed message for the copilot. */
export function classify(text, { hasOpenDraft }) {
  const t = text.toLowerCase();
  const channel = t.match(/\b(slack|teams|whatsapp|sms|text message)\b/);
  if (channel) return { kind: 'unsupported-channel', channel: capitalise(channel[1]) };
  if (/strateg/.test(t) && /guardrail|coverage|covered|unprotected|without (an? )?alert|no alert/.test(t)) {
    return { kind: 'coverage' };
  }
  if (/\b(show|list|which|find|what are)\b/.test(t) && /alerts?\b/.test(t)) {
    const blocking = /block|holding/.test(t);
    const triggered = /trigger|fired|need my attention/.test(t);
    return {
      kind: 'list',
      status: /paused|off\b|inactive/.test(t) ? 'paused' : /\bactive\b|\bon\b|running/.test(t) ? 'active' : null,
      severity: t.match(SEVERITY_WORDS)?.[1] ? capitalise(t.match(SEVERITY_WORDS)[1]) : null,
      blocking,
      triggered,
    };
  }
  if (/opportunit|recommendations?\b.*\bshow|show\b.*\brecommendations?|suggest|what should i (watch|monitor)/.test(t)) {
    return { kind: 'opportunities' };
  }
  const isEdit = /^(make|change|set|use|switch|bump|lower|raise|increase|decrease|instead|only|notify|also|and )/.test(t.trim());
  if (hasOpenDraft && (isEdit || !METRIC_KEYWORDS.some(([, p]) => p.test(t)))) {
    const patch = parseMutation(t);
    if (patch) return { kind: 'mutation', patch };
  }
  const draft = draftFromText(text);
  if (draft) return { kind: 'create', draft };
  const category = CATEGORIES.find((c) => t.includes(c.label.toLowerCase().split(' ')[0]));
  if (category) return { kind: 'category', categoryId: category.id };
  return { kind: 'unknown' };
}
