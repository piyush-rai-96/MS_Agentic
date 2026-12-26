// The planning maths behind the guided strategy flow: price change dates, scope, guardrails, the
// recommended discount path and its projected results. Pure functions; nothing here saves anything.
//
// SAMPLE MODEL: there is no IA Recommendation Optimization service behind this front end, so
// demand lift, unit cost and the inventory split below stand in for what the optimiser would return.

import { addDays, daysBetween, shortDate } from '../autoClearance/engine';
import { DEFAULT_GUARDRAILS } from '../autoClearance/seed';
import { getNextPcdStart } from '../strategies';
import { exitBucket, exitWindowMeta } from './engine';
import { PRICES_LIVE, SCAN_DATE } from './seed';

/** Demand lift for a discount: (1 / (1 - d)) ^ ELASTICITY. */
const ELASTICITY = 1.8;
/** Unit cost as a share of ticket price. */
const COST_RATIO = 0.4;
/** Used only when the scan has no weeks-of-supply reading. */
const FALLBACK_WOS = 16;
/** A MAP item is capped here until the planner says otherwise. */
export const MAP_MAX_DISCOUNT = 50;

export const GOALS = {
  clear: { label: 'Clear the stock before it exits', short: 'Sell-through first', stTarget: 85 },
  balanced: { label: 'Balance sell-through and margin', short: 'Balanced', stTarget: 70 },
  margin: { label: 'Protect margin dollars', short: 'Margin first', stTarget: 55 },
};

export const PRODUCT_LEVELS = ['Overall', 'Division', 'Department', 'Class', 'Sub-Class', 'Product'];
export const STORE_LEVELS = ['All Stores', 'Cluster', 'Currency', 'Country', 'Channel', 'Store Group', 'Store'];

/** Prices go live on Thursdays. */
export const START_OPTIONS = [PRICES_LIVE, addDays(PRICES_LIVE, 7), addDays(PRICES_LIVE, 14)];

export const dateLabel = shortDate;

export function nextThursday(iso) {
  const day = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return addDays(iso, (4 - day + 7) % 7);
}

export const exitIso = (opp) =>
  opp.weeksToExit != null ? addDays(SCAN_DATE, opp.weeksToExit * 7) : addDays(PRICES_LIVE, 8 * 7 - 1);

/** Splits a date range into price change intervals of `cadence` days; the last may be shorter. */
export function pcdBreakdown(start, end, cadence = 7) {
  const out = [];
  let from = start;
  while (from <= end && out.length < 16) {
    const full = addDays(from, cadence - 1);
    const to = full > end ? end : full;
    out.push({ n: out.length + 1, start: from, end: to, days: daysBetween(from, to) + 1 });
    from = addDays(to, 1);
  }
  return out;
}

/** The stock in scope once the planner has narrowed the store groups. */
export function scopeFor(opp, storeGroups) {
  const all = opp.storeGroups?.length || 1;
  const share = storeGroups?.length ? Math.min(1, storeGroups.length / all) : 1;
  return {
    units: Math.round(opp.units * share),
    value: Math.round(opp.value * share),
    stores: Math.round(opp.stores * share),
    cpids: opp.cpids,
    wos: opp.wos ?? FALLBACK_WOS,
  };
}

export function inventorySummary(scope) {
  const storeOnHand = Math.round(scope.units * 0.78);
  const dcOnHand = Math.round(scope.units * 0.17);
  return {
    storeOnHand,
    dcOnHand,
    inTransit: scope.units - storeOnHand - dcOnHand,
    onOrder: Math.round(scope.units * 0.03),
  };
}

const lift = (discount) => (1 / (1 - discount / 100)) ** ELASTICITY;

/** Week-by-week results of a discount path; `discounts[i]` applies to `pcds[i]`. */
export function simulate(scope, pcds, discounts) {
  const ticket = scope.value / scope.units;
  const weekly = scope.units / scope.wos;
  let left = scope.units;
  const rows = pcds.map((p, i) => {
    const discount = discounts[i] ?? 0;
    const units = Math.min(left, Math.round(weekly * lift(discount) * (p.days / 7)));
    left -= units;
    const sales = units * ticket * (1 - discount / 100);
    const margin = sales - units * ticket * COST_RATIO;
    return {
      ...p,
      discount,
      price: ticket * (1 - discount / 100),
      units,
      sales,
      margin,
      markdown: (units * ticket * discount) / 100,
      gmPct: sales ? (margin / sales) * 100 : 0,
      st: ((scope.units - left) / scope.units) * 100,
    };
  });
  const sum = (key) => rows.reduce((t, r) => t + r[key], 0);
  const sales = sum('sales');
  return {
    rows,
    units: sum('units'),
    sales,
    margin: sum('margin'),
    markdown: sum('markdown'),
    gmPct: sales ? (sum('margin') / sales) * 100 : 0,
    st: ((scope.units - left) / scope.units) * 100,
    leftUnits: left,
    leftValue: left * ticket,
  };
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * The discount path that best serves the goal inside the guardrails: among paths that reach the
 * goal's sell-through target, the one with the most margin; if none does, the highest sell-through.
 */
export function recommendDiscounts(scope, pcds, plan) {
  const target = GOALS[plan.goal ?? 'balanced'].stTarget;
  const lo = clamp(plan.firstMin, plan.minDiscount, plan.maxDiscount);
  const hi = clamp(plan.firstMax, lo, plan.maxDiscount);
  const steps = [0, 5, 10, 15, 20, 25].filter((s) => s === 0 || (s >= plan.minStep && s <= plan.maxStep));
  let best = null;
  for (let first = lo; first <= hi; first += 5) {
    for (const step of steps) {
      let current = first;
      let changes = 1;
      const path = pcds.map((_, i) => {
        const next = Math.min(plan.maxDiscount, current + step);
        if (i && next > current && (!plan.maxMarkdowns || changes < plan.maxMarkdowns)) {
          current = next;
          changes += 1;
        }
        return current;
      });
      const result = simulate(scope, pcds, path);
      const meets = result.st >= target;
      const score = meets ? result.margin : result.st;
      if (!best || (meets && !best.meets) || (meets === best.meets && score > best.score)) best = { path, meets, score };
    }
  }
  return best.path;
}

/** The starting plan for an opportunity, before the planner changes anything. */
export function defaultPlan(opp) {
  const start = PRICES_LIVE;
  const exit = exitIso(opp);
  return {
    name: `${opp.productGroup} Clearance · NA BnM`,
    comment: '',
    goal: null,
    start,
    end: exit > addDays(start, 6) ? exit : addDays(start, 6),
    cadence: 7,
    storeGroups: (opp.storeGroups ?? []).filter((g) => !/outlet/i.test(g)),
    inventoryOnly: true,
    productMd: ['Class'],
    storeMd: ['Store Group'],
    minDiscount: DEFAULT_GUARDRAILS.minDiscount,
    maxDiscount: opp.map ? MAP_MAX_DISCOUNT : 70,
    minStep: DEFAULT_GUARDRAILS.minStep,
    maxStep: DEFAULT_GUARDRAILS.maxStep,
    firstMin: DEFAULT_GUARDRAILS.firstMin,
    firstMax: DEFAULT_GUARDRAILS.firstMax,
    maxMarkdowns: null,
    disabled: [],
    overrides: {},
    priceTickets: true,
    notifyStores: true,
  };
}

/** Guardrail values with switched-off ones relaxed, as the optimiser would see them. */
function effective(plan) {
  const off = new Set(plan.disabled);
  return {
    ...plan,
    ...(off.has('discount') && { minDiscount: 5, maxDiscount: 90 }),
    ...(off.has('step') && { minStep: 5, maxStep: 25 }),
    ...(off.has('first') && { firstMin: 5, firstMax: 90 }),
    ...(off.has('count') && { maxMarkdowns: null }),
  };
}

export function objectivesFor(goal) {
  const target = GOALS[goal ?? 'balanced'].stTarget;
  const st = { label: 'Sell-through', value: `at least ${target}%` };
  if (goal === 'margin') return [{ label: 'GM $', value: 'maximise' }, st];
  return [st, { label: 'GM $', value: 'maximise within the target' }];
}

export function guardrailRows(plan, pcdCount) {
  return [
    { key: 'discount', label: 'Min–max discount %', min: 'minDiscount', max: 'maxDiscount', flexibility: 'Inflexible' },
    { key: 'step', label: 'Discount step %', min: 'minStep', max: 'maxStep', flexibility: 'Flexible' },
    { key: 'first', label: 'First markdown %', min: 'firstMin', max: 'firstMax', flexibility: 'Flexible' },
    { key: 'count', label: 'Number of markdowns', min: null, max: 'maxMarkdowns', flexibility: 'Flexible', placeholder: String(pcdCount) },
  ].map((row, i) => ({ ...row, priority: i + 1, enabled: !plan.disabled.includes(row.key) }));
}

/** The stock expected to be left on `date`, after selling at full price since the scan. */
function stockOn(scope, date) {
  const weekly = scope.units / scope.wos;
  const units = Math.max(1, scope.units - Math.round((weekly * Math.max(0, daysBetween(SCAN_DATE, date))) / 7));
  return { ...scope, units, value: (scope.value * units) / scope.units, wos: units / weekly };
}

/** Optimised prices for a plan, with any manual discount overrides applied on top. */
export function optimise(opp, plan) {
  const scope = stockOn(scopeFor(opp, plan.storeGroups), plan.start);
  const pcds = pcdBreakdown(plan.start, plan.end, plan.cadence);
  const recommended = recommendDiscounts(scope, pcds, effective(plan));
  const discounts = recommended.map((d, i) => plan.overrides[i] ?? d);
  return {
    scope,
    pcds,
    recommended,
    discounts,
    result: simulate(scope, pcds, discounts),
    baseline: simulate(scope, pcds, []),
    target: GOALS[plan.goal ?? 'balanced'].stTarget,
  };
}

/** What happens to an opportunity's stock if nothing is done, and with the recommended plan. */
export function impactOf(opp) {
  const goal = opp.weeksToExit != null && opp.weeksToExit <= 4 ? 'clear' : 'balanced';
  const start = opp.gapType === 'store' ? (getNextPcdStart(opp.strategy) ?? PRICES_LIVE) : PRICES_LIVE;
  const plan = { ...defaultPlan(opp), goal, start };
  if (plan.end < addDays(start, 6)) plan.end = addDays(start, 6);
  const { pcds, discounts, result, baseline, scope } = optimise(opp, plan);
  const later = { ...plan, start: addDays(start, 7) };
  const delayed = later.start <= plan.end ? optimise(opp, later).result : null;
  return {
    goal,
    start,
    end: plan.end,
    hasExit: opp.weeksToExit != null,
    weeklyUnits: Math.round(scope.units / scope.wos),
    startUnits: scope.units,
    pcds,
    discounts,
    plan: result,
    baseline,
    delayed,
  };
}

// ---------- Grouped (multi-opportunity) strategy ----------

export const hasMap = (opps) => opps.some((o) => o.map);

/** A readable, editable name for a strategy that clears a whole exit-window group. */
export function groupName(opps) {
  if (opps.length === 1) return `${opps[0].productGroup} Clearance · NA BnM`;
  return `NA BnM Clearance · ${exitWindowMeta(exitBucket(opps[0])).label.toLowerCase()}`;
}

/** The Agent's recommended plan for a group, before the planner changes anything. */
export function defaultGroupPlan(opps) {
  const urgent = opps[0].weeksToExit != null && opps[0].weeksToExit <= 4;
  return {
    name: groupName(opps),
    goal: urgent ? 'clear' : 'balanced',
    start: PRICES_LIVE,
    cadence: 7,
    // null means each class keeps its own ceiling (up to 70%); a number caps every class.
    maxDiscount: null,
    // The cap applied to MAP items only, unless the planner caps the whole strategy.
    mapCap: hasMap(opps) ? MAP_MAX_DISCOUNT : null,
    dropped: [],
  };
}

/** One class's plan inside a group: the group's goal, start and cadence, with its own exit and cap. */
function memberPlan(opp, group) {
  const base = defaultPlan(opp);
  let cap = base.maxDiscount;
  if (opp.map && group.mapCap != null) cap = Math.min(cap, group.mapCap);
  if (group.maxDiscount != null) cap = Math.min(cap, group.maxDiscount);
  const start = group.start;
  const exit = exitIso(opp);
  return {
    ...base,
    goal: group.goal ?? base.goal ?? 'balanced',
    start,
    cadence: group.cadence,
    maxDiscount: cap,
    end: exit > addDays(start, 6) ? exit : addDays(start, 6),
    overrides: {},
  };
}

/** Optimises every class in the group on its own, then totals the result for the strategy. */
export function optimiseGroup(opps, group) {
  const included = opps.filter((o) => !group.dropped.includes(o.id));
  const members = included.map((opp) => {
    const plan = memberPlan(opp, group);
    const { discounts, result, baseline, pcds, scope } = optimise(opp, plan);
    return { opp, plan, discounts, result, baseline, pcds, scope };
  });
  const sum = (pick) => members.reduce((t, m) => t + pick(m), 0);
  const units = sum((m) => m.result.units);
  const sales = sum((m) => m.result.sales);
  const margin = sum((m) => m.result.margin);
  const scopeUnits = sum((m) => m.scope.units);
  const soldUnits = sum((m) => m.scope.units - m.result.leftUnits);
  const totals = {
    classes: members.length,
    value: sum((m) => m.opp.value),
    units,
    sales,
    margin,
    markdown: sum((m) => m.result.markdown),
    leftValue: sum((m) => m.result.leftValue),
    baselineSales: sum((m) => m.baseline.sales),
    baselineLeftValue: sum((m) => m.baseline.leftValue),
    st: scopeUnits ? (soldUnits / scopeUnits) * 100 : 0,
    gmPct: sales ? (margin / sales) * 100 : 0,
    pcds: members.length ? Math.max(...members.map((m) => m.pcds.length)) : 0,
    stores: sum((m) => m.scope.stores),
  };
  return { members, totals };
}

/**
 * A simulation of the Workbench optimizer run for a drafted strategy, in the shape the product's
 * Simulation Results view uses: an IA Recommended plan and the Finalized plan the planner locks in.
 *
 * IA Recommended is the optimizer's path for the strategy's goal. Finalized stands in for the
 * planner pushing about 5 points deeper before approval to clear more ahead of the exit date — so,
 * as in the live product, it carries more units and markdown and a little less margin. Sample only.
 */
export function simulateGroupResults(opps, group) {
  const included = opps.filter((o) => !group.dropped?.includes(o.id));
  const members = included.map((opp) => {
    const plan = memberPlan(opp, group);
    const { scope, pcds, recommended } = optimise(opp, plan);
    const finalDiscounts = recommended.map((d) => Math.min(plan.maxDiscount, d + 5));
    return {
      scope,
      recResult: simulate(scope, pcds, recommended),
      finResult: simulate(scope, pcds, finalDiscounts),
    };
  });
  const scopeUnits = members.reduce((t, m) => t + m.scope.units, 0);
  const roll = (pick) => {
    const units = members.reduce((t, m) => t + pick(m).units, 0);
    const sales = members.reduce((t, m) => t + pick(m).sales, 0);
    const margin = members.reduce((t, m) => t + pick(m).margin, 0);
    const markdown = members.reduce((t, m) => t + pick(m).markdown, 0);
    const sold = members.reduce((t, m) => t + (m.scope.units - pick(m).leftUnits), 0);
    return {
      st: scopeUnits ? (sold / scopeUnits) * 100 : 0,
      gmPct: sales ? (margin / sales) * 100 : 0,
      aur: units ? sales / units : 0,
      // AUM here is average unit margin (Sales Margin $ / units), consistent with the Sales Margin
      // row above it in the simulation view — not the markdown-per-unit used on the dashboard totals.
      aum: units ? margin / units : 0,
      sales,
      margin,
      units,
      markdown,
    };
  };
  return { recommended: roll((m) => m.recResult), finalized: roll((m) => m.finResult), scopeUnits };
}

/** Reads typed requirements and returns the changes that apply to a whole group plan. */
export function parseGroupRequirements(text, opps, group) {
  const pseudo = { minDiscount: 5, maxDiscount: group.maxDiscount ?? 70, start: group.start, end: addDays(group.start, 365) };
  const { patch } = parseRequirements(text, opps[0], pseudo);
  const next = {};
  const notes = [];
  if (patch.goal) {
    next.goal = patch.goal;
    notes.push(`priority set to ${GOALS[patch.goal].short.toLowerCase()}`);
  }
  if (patch.maxDiscount != null) {
    next.maxDiscount = patch.maxDiscount;
    notes.push(`discount capped at ${patch.maxDiscount}%`);
  }
  if (patch.cadence) {
    next.cadence = patch.cadence;
    notes.push(patch.cadence === 7 ? 'prices reviewed weekly' : 'prices reviewed every 2 weeks');
  }
  if (patch.start) {
    next.start = patch.start;
    notes.push(`start ${dateLabel(patch.start)}`);
  }
  if (patch.name) {
    next.name = patch.name;
    notes.push(`named “${patch.name}”`);
  }
  return { patch: next, notes };
}

const MONTHS = { dec: '2026-12', jan: '2027-01', feb: '2027-02', mar: '2027-03' };
const dateFrom = (month, day) => `${MONTHS[month.slice(0, 3).toLowerCase()]}-${String(day).padStart(2, '0')}`;
const DATE_WORDS = '(dec|jan|feb|mar)[a-z]*\\.?\\s*(\\d{1,2})';

/**
 * Reads requirements a planner types in plain words, e.g. "keep it under 50% and start Jan 7".
 * Returns the plan changes and a note for each, so the Agent can say what it understood.
 */
export function parseRequirements(text, opp, plan) {
  const t = text.toLowerCase();
  const patch = {};
  const notes = [];

  const max = t.match(/(?:max(?:imum)?(?: discount)?(?: of)?|no more than|not more than|under|below|up to|at most|cap(?:ped)?(?: (?:it )?at)?|deeper than)\s*(\d{1,2})\s*(?:%|percent)/);
  if (max) {
    patch.maxDiscount = clamp(Number(max[1]), 5, 90);
    if (plan.minDiscount > patch.maxDiscount) patch.minDiscount = patch.maxDiscount;
    notes.push(`discount capped at ${patch.maxDiscount}%`);
  }

  if (/balanc/.test(t)) patch.goal = 'balanced';
  else if (/protect (?:the )?margin|margin first|prioriti[sz]e margin|keep (?:the )?margin|more margin/.test(t)) patch.goal = 'margin';
  else if (/clear|sell.?through|sell (?:it )?out|get rid/.test(t)) patch.goal = 'clear';
  if (patch.goal) notes.push(`priority set to ${GOALS[patch.goal].short.toLowerCase()}`);

  if (/bi-?weekly|every (?:two|2) weeks|fortnight/.test(t)) patch.cadence = 14;
  else if (/weekly|every week/.test(t)) patch.cadence = 7;
  if (patch.cadence) notes.push(patch.cadence === 7 ? 'prices reviewed weekly' : 'prices reviewed every 2 weeks');

  const start = t.match(new RegExp(`start(?:ing)?\\s*(?:on|from)?\\s*${DATE_WORDS}`));
  const nextWeek = /start(?:ing)?\s*next week/.test(t);
  if (start || nextWeek) {
    const asked = start ? dateFrom(start[1], start[2]) : START_OPTIONS[1];
    const thursday = nextThursday(asked < PRICES_LIVE ? PRICES_LIVE : asked);
    patch.start = thursday;
    notes.push(thursday === asked ? `start ${dateLabel(thursday)}` : `start moved to Thursday ${dateLabel(thursday)}, when prices can go live`);
  }

  const end = t.match(new RegExp(`(?:\\bby|until|till|end(?:ing)?(?: on)?)\\s*${DATE_WORDS}`));
  if (end) patch.end = dateFrom(end[1], end[2]);
  const nextStart = patch.start ?? plan.start;
  const nextEnd = patch.end ?? plan.end;
  if (nextEnd < addDays(nextStart, 6)) patch.end = addDays(nextStart, 6);
  if (end) notes.push(`end ${dateLabel(patch.end)}`);

  const groups = (opp.storeGroups ?? []).filter((g) => !/outlet/i.test(g));
  const named = (g) => new RegExp(g.split('_')[0].replace(/(\d)/, ' ?$1'), 'i').test(t);
  const only = /\bonly\b|just\b/.test(t) && groups.filter(named);
  const without = /exclude|without|drop|remove|skip/.test(t) && groups.filter(named);
  if (only?.length) patch.storeGroups = only;
  else if (without?.length && without.length < groups.length) patch.storeGroups = groups.filter((g) => !without.includes(g));
  if (patch.storeGroups) notes.push(`store groups ${patch.storeGroups.join(', ')}`);

  const name = text.match(/(?:call|name) (?:it|the strategy) ["“']?([^"”'.]+)["”']?/i);
  if (name) {
    patch.name = name[1].trim();
    notes.push(`named “${patch.name}”`);
  }

  // Any change to the inputs makes earlier manual prices stale.
  if (Object.keys(patch).some((k) => k !== 'name')) patch.overrides = {};
  return { patch, notes };
}
