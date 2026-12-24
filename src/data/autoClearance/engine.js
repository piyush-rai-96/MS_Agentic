// Deterministic Auto Clearance rule engine: evaluates rules, forecasts, scans and replays.
// Iris only ever explains what these functions return.

import { EVAL_DATE, MIN_COHORT, NEXT_RUN, PAST_CLEARANCES } from './seed';

const DAY_MS = 86400000;
const toTime = (iso) => Date.parse(`${iso}T00:00:00Z`);
export const addDays = (iso, days) => new Date(toTime(iso) + days * DAY_MS).toISOString().slice(0, 10);
export const daysBetween = (from, to) => Math.round((toTime(to) - toTime(from)) / DAY_MS);
const weeksBetween = (from, to) => daysBetween(from, to) / 7;
const round2 = (n) => +n.toFixed(2);

export const REPLAY_WEEKS = 8;
/** A projected start is a risk once it costs at least this much of the clearance; less is only "tight". */
export const LATE_DEFICIT_WEEKS = 2;

// ---------- Wording ----------

export const METRICS = {
  st_pct: { label: 'Sell-through', format: (v) => `${v}%`, gap: (v) => `${v} pts`, step: 1, tolerance: () => 5 },
  wos: { label: 'Weeks of supply', format: (v) => `${v}`, gap: (v) => `${v} weeks`, step: 0.5, tolerance: () => 1.5 },
  ros: { label: 'Rate of sale', format: (v) => `${v} a week`, gap: (v) => `${v} a week`, step: 1, tolerance: (c) => 0.1 * c.min },
  on_hand_units: { label: 'Stock on hand', format: (v) => `${v.toLocaleString('en-US')} units`, gap: (v) => `${v} units`, step: 25, tolerance: (c) => 0.1 * c.min },
};

const PERIODS = { '1w': 'last week', '2w': 'last 2 weeks', '4w': 'last 4 weeks', '8w': 'last 8 weeks', '12w': 'last 12 weeks' };
const OPERATOR_WORDS = { '<': 'below', '<=': 'at most', '>': 'above', '>=': 'at least' };

export function limitText(c, min = c.min) {
  const { format } = METRICS[c.metric];
  return c.operator === 'between' ? `between ${format(min)} and ${format(c.max)}` : `${OPERATOR_WORDS[c.operator]} ${format(min)}`;
}

export const metricText = (c) => `${METRICS[c.metric].label}${c.period ? ` (${PERIODS[c.period]})` : ''}`;
export const conditionText = (c) => `${metricText(c).toLowerCase()} is ${limitText(c)}`;

export const groupText = (group) =>
  group.conditions
    .map((c, i, all) => {
      if (i === 0) return conditionText(c);
      if (c.connector === 'OR') return ` or ${conditionText(c)}`;
      return `${i === all.length - 1 ? ' and ' : ', '}${conditionText(c)}`;
    })
    .join('');

export const APPROVALS = {
  none_draft: { label: 'Nothing automatic', short: 'Planner approves every price', detail: 'Every price waits as a draft for a planner' },
  first_pcd: { label: 'First price change only', short: 'First price automatic', detail: 'The first markdown goes live by itself; later ones wait for a planner' },
  all_pcds: { label: 'Every price change', short: 'Every price automatic', detail: 'All markdowns go live without review' },
};

export const formatDate = (iso) => (iso ? `${iso.slice(5)}-${iso.slice(0, 4)}` : '-');
export const shortDate = (iso) =>
  new Date(toTime(iso)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
export const formatUnits = (n) => n.toLocaleString('en-US');
export const formatWeeks = (n) => `${+n.toFixed(1)} weeks`;

export function formatMoney(value, currency) {
  if (value >= 1e6) return `${currency}${(value / 1e6).toFixed(2)}M`;
  return `${currency}${Math.round(value / 1000)}K`;
}

/** Money is only ever added within a currency. */
export function sumMoney(items) {
  const totals = new Map();
  items.forEach((i) => i.value != null && totals.set(i.currency, (totals.get(i.currency) ?? 0) + i.value));
  return [...totals].map(([currency, value]) => formatMoney(value, currency)).join(' + ');
}
export const sumUnits = (items) => items.reduce((total, i) => total + (i.units ?? 0), 0);

// ---------- Rule evaluation ----------

const readingKey = (c) => (c.period ? `${c.metric}:${c.period}` : c.metric);

function evaluateCondition(c, observed) {
  if (observed == null) return { ...c, observed: null, passed: false, gap: null };
  const passed = {
    '<': observed < c.min,
    '<=': observed <= c.min,
    '>': observed > c.min,
    '>=': observed >= c.min,
    between: observed >= c.min && observed <= c.max,
  }[c.operator];
  const bound = c.operator === 'between' && observed > c.max ? c.max : c.min;
  return { ...c, observed, passed, gap: passed ? 0 : round2(observed - bound) };
}

/** AND binds tighter than OR: the group passes when any run of ANDed conditions passes. */
export function evaluateGroup(group, readings) {
  const conditions = group.conditions.map((c) => evaluateCondition(c, readings[readingKey(c)]));
  const clauses = conditions.reduce((all, c, i) => {
    if (i === 0 || c.connector === 'OR') all.push([]);
    all.at(-1).push(c);
    return all;
  }, []);
  return { ...group, conditions, passed: clauses.some((clause) => clause.every((c) => c.passed)) };
}

/** The date a failing condition crosses its limit at the current weekly pace, or null. */
function forecast(c, record) {
  if (c.metric === 'on_hand_units') {
    return record.nextReceipt && record.readings.on_hand_units + (record.onOrder ?? 0) > c.min ? record.nextReceipt : null;
  }
  const drift = record.weekly[c.metric];
  if (!drift || Math.sign(drift) === Math.sign(c.gap)) return null;
  return addDays(EVAL_DATE, Math.ceil((Math.abs(c.gap) / Math.abs(drift)) * 7));
}

function runwayFor(startsOn, config) {
  if (!startsOn || !config.end) return { startsOn, runway: null, deficit: 0 };
  const from = config.start && config.start > startsOn ? config.start : startsOn;
  const runway = weeksBetween(from, config.end);
  return { startsOn, runway, deficit: Math.max(0, config.weeks - runway) };
}

function executionStatus(record, config) {
  if (!record.fired) return 'next_run';
  if (config.start && config.start > EVAL_DATE) return 'blocked_date_window';
  if (config.approval === 'none_draft') return 'draft_pending_approval';
  if (record.queued) return 'queued_next_pcd';
  return config.approval === 'all_pcds' ? 'auto_approved_all_pcds' : 'auto_approved_first_pcd';
}

/** One evaluated class with everything the page and Iris need to know about it. */
function evaluateRecord(record, config) {
  const groups = config.groups.map((g) => evaluateGroup(g, record.readings));
  // What has already fired stays fired: rule changes are not retroactive.
  const triggered = Boolean(record.fired) || groups.some((g) => g.passed);
  let blocking = null;
  if (!triggered) {
    groups.forEach((g) => {
      const failing = g.conditions.filter((c) => !c.passed);
      const [only] = failing;
      if (failing.length !== 1 || only.gap == null || Math.abs(only.gap) > METRICS[only.metric].tolerance(only)) return;
      blocking ??= { groupId: g.id, index: g.conditions.indexOf(only), condition: only };
    });
  }
  let startsOn = null;
  if (record.fired) startsOn = record.firedOn;
  else if (triggered) startsOn = NEXT_RUN;
  else if (blocking) startsOn = forecast(blocking.condition, record);
  const timing = runwayFor(startsOn, config);
  return {
    ...record,
    config,
    cluster: config.cluster,
    currency: config.currency,
    division: config.division,
    groups,
    triggered,
    blocking,
    nearMiss: Boolean(blocking),
    ...timing,
    late: triggered ? timing.deficit > 0 : timing.deficit >= LATE_DEFICIT_WEEKS,
    status: triggered ? executionStatus(record, config) : 'not_triggered',
  };
}

// ---------- Scans ----------

const inFilters = (item, { clusters, divisions }) =>
  (!clusters.length || clusters.includes(item.cluster)) && (!divisions.length || divisions.includes(item.division));

export const configsIn = (state, filters = state.filters) => state.configs.filter((c) => inFilters(c, filters));

export const covers = (config, { cluster, division, department, className }) =>
  config.cluster === cluster &&
  config.division === division &&
  (!config.departments.length || config.departments.includes(department)) &&
  (!config.classes.length || config.classes.includes(className));

export const gapReadings = (g) => ({ 'wos:4w': g.wos, 'st_pct:4w': g.st, on_hand_units: g.units });

/** Slow stock that a setup has started to watch, evaluated like any other class. It has no weekly pace yet. */
function newlyWatched(g, config) {
  const item = evaluateRecord({ ...g, configId: config.id, readings: gapReadings(g), weekly: {} }, config);
  return item.triggered ? item : { ...item, blocking: null, nearMiss: false, status: 'watching' };
}

const byValue = (a, b) => (b.value ?? 0) - (a.value ?? 0);
const NO_FILTERS = { clusters: [], divisions: [] };

export function scan(state, filters = state.filters) {
  const byId = new Map(state.configs.map((c) => [c.id, c]));
  const adopted = state.slowClasses.flatMap((g) => {
    const config = state.configs.find((c) => covers(c, g));
    return config ? [newlyWatched(g, config)] : [];
  });
  const items = state.records
    .filter((r) => byId.has(r.configId))
    .map((r) => evaluateRecord(r, byId.get(r.configId)))
    .concat(adopted)
    .filter((i) => inFilters(i, filters));
  const gaps = state.slowClasses
    .filter((g) => (g.wos >= 14 || g.st < 25) && !state.configs.some((c) => covers(c, g)))
    .map((g) => ({ ...g, currency: state.currencies[g.cluster], isGap: true }))
    .filter((g) => inFilters(g, filters));
  return {
    items,
    near: items.filter((i) => i.nearMiss).sort(byValue),
    late: items.filter((i) => i.late).sort(byValue),
    gaps: gaps.sort(byValue),
    waiting: items.filter((i) => ['draft_pending_approval', 'blocked_date_window', 'queued_next_pcd'].includes(i.status)),
    live: items.filter((i) => i.status.startsWith('auto_approved')),
  };
}

export const scanAll = (state) => scan(state, NO_FILTERS);
export const findItem = (state, id) => {
  const all = scanAll(state);
  return all.items.find((i) => i.id === id) ?? all.gaps.find((g) => g.id === id) ?? null;
};

// ---------- Threshold changes ----------

export const withThreshold = (config, { groupId, index }, value) => ({
  ...config,
  groups: config.groups.map((g) =>
    g.id === groupId ? { ...g, conditions: g.conditions.map((c, i) => (i === index ? { ...c, min: value } : c)) } : g,
  ),
});

/** The effect of one threshold value on one class: when it would start and whether the clearance fits. */
export function whatIf(item, value) {
  const after = evaluateRecord(item, withThreshold(item.config, item.blocking, value));
  return { value, after, fits: after.runway != null && after.deficit === 0, nextRun: after.triggered };
}

/** Values worth offering: just short of catching it, the smallest that does, and one step wider. */
export function thresholdOptions(item) {
  const { condition } = item.blocking;
  const { step } = METRICS[condition.metric];
  const direction = Math.sign(condition.gap);
  let k = 1;
  while (k < 40 && !whatIf(item, round2(condition.min + direction * step * k)).nextRun) k += 1;
  const steps = k > 1 ? [k - 1, k, k + 1] : [k, k + 1];
  return steps.map((n) => ({ ...whatIf(item, round2(condition.min + direction * step * n)), recommended: n === k }));
}

export function thresholdError(item, value) {
  const { condition } = item.blocking;
  if (!Number.isFinite(value) || value <= 0) return 'Enter a number above zero.';
  if (condition.metric === 'st_pct' && value > 100) return 'Sell-through can be at most 100%.';
  if (condition.operator === 'between' && value >= condition.max) return `Keep the lower limit under ${condition.max}.`;
  if (value === condition.min) return 'That is the current value.';
  return null;
}

const average = (rows, i) => rows.reduce((total, r) => total + r[i], 0) / rows.length;

/** Outcome estimate from past clearances that ran as long as this one would; needs MIN_COHORT of them. */
function projectOutcome(item, after) {
  const cohort = PAST_CLEARANCES.filter(([department]) => department === item.department);
  if (cohort.length < MIN_COHORT) return { cohort: cohort.length, current: null, proposed: null };
  const ranFor = (runway) => {
    const weeks = Math.min(item.config.weeks, Math.floor(runway ?? 0));
    const closest = Math.min(...cohort.map((r) => Math.abs(r[1] - weeks)));
    const rows = cohort.filter((r) => Math.abs(r[1] - weeks) === closest);
    const st = average(rows, 2);
    return { st, gm: average(rows, 3), leftover: Math.round(item.units * (1 - st / 100)) };
  };
  return { cohort: cohort.length, current: ranFor(item.runway), proposed: ranFor(after.runway) };
}

/**
 * Replays a proposed threshold over the last REPLAY_WEEKS weeks and tomorrow's run. Past readings
 * are taken back from last night's along each metric's weekly pace.
 */
export function replay(state, item, value) {
  const before = scanAll(state).items.filter((i) => i.config.id === item.config.id);
  const changed = withThreshold(item.config, item.blocking, value);
  const afterAll = before.map((i) => evaluateRecord(i, changed));
  const after = afterAll.find((i) => i.id === item.id);
  const { groupId, condition } = item.blocking;
  const proposedGroup = changed.groups.find((g) => g.id === groupId);

  const weeks = Array.from({ length: REPLAY_WEEKS }, (_, i) => REPLAY_WEEKS - 1 - i).map((back) => {
    const readings = Object.fromEntries(
      Object.entries(item.readings).map(([key, v]) => [key, round2(v - (item.weekly[key.split(':')[0]] ?? 0) * back)]),
    );
    return {
      date: addDays(EVAL_DATE, -7 * back),
      reading: readings[readingKey(condition)],
      passed: evaluateGroup(proposedGroup, readings).passed,
    };
  });
  const added = afterAll.filter((i, n) => i.triggered && !before[n].triggered);
  return {
    value,
    before: item,
    after,
    added,
    lateBefore: before.filter((i) => i.late).length,
    lateAfter: afterAll.filter((i) => i.late).length,
    daysEarlier: item.startsOn && after.startsOn ? daysBetween(after.startsOn, item.startsOn) : null,
    weeks,
    firstWeek: weeks.find((w) => w.passed)?.date ?? null,
    tomorrow: added,
    outcome: projectOutcome(item, after),
  };
}
