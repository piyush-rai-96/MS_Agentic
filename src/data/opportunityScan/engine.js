// Turns the raw scan into ranked, strategy-ready opportunities. Rule-coverage gaps are read from
// the live Auto Clearance data, so covering a gap on either screen removes it here too. Nothing in
// this file creates or changes anything: it only detects, groups, ranks and explains.

import { addDays, scanAll, shortDate } from '../autoClearance/engine';
import { getNextPcdStart } from '../strategies';
import {
  APPROVAL_CUTOFF,
  CHANNEL,
  COUNTRY,
  CURRENCY,
  NEW_RULE_DEFAULTS,
  PRICES_LIVE,
  RULE_GAP_META,
  SCAN_DATE,
  SEED_OPPORTUNITIES,
  SETTINGS,
} from './seed';

const money = (v) => {
  if (v == null) return '-';
  if (Math.abs(v) >= 1e6) return `${CURRENCY}${(v / 1e6).toFixed(2)}M`;
  return `${CURRENCY}${Math.round(v / 1000)}K`;
};
const integer = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
export const formatMoney = money;
export const formatUnits = (n) => (n == null ? '-' : integer.format(n));

export const GAP_TYPES = {
  uncovered: { label: 'Uncovered Stock', color: 'warning', hint: 'Slow stock with no live strategy and no rule' },
  rule: { label: 'Rule Coverage Gap', color: 'info', hint: 'Slow stock in an excluded class or unconfigured department' },
  store: { label: 'Store Gap', color: 'info', hint: 'A live strategy that leaves some stores uncovered' },
};

/**
 * Opportunities are grouped for action the way a strategy is built — by class, by store cluster and
 * by a 2-week exit window — so one strategy can clear everything that runs out of time together.
 * Store gaps keep their own live strategy. The window id is the top of its 2-week band (e.g. `w4` =
 * weeks 3–4); `none` is stock with no set exit date.
 */
export function exitBucket(opp) {
  const w = opp?.weeksToExit;
  if (w == null) return 'none';
  return `w${Math.max(2, Math.ceil(w / 2) * 2)}`;
}

/** Readable label, short label and sort order for a 2-week exit window id. */
export function exitWindowMeta(id) {
  if (id === 'none') return { id, label: 'No set exit date', short: 'No exit date', order: 999 };
  const hi = Number(id.slice(1));
  const lo = hi - 1;
  return { id, label: `Exit in ${lo}\u2013${hi} weeks`, short: `${lo}\u2013${hi} wks`, order: hi };
}

/** A store cluster is the opportunity's non-outlet store groups. */
const clusterGroups = (o) => new Set((o.storeGroups ?? []).filter((g) => !/outlet/i.test(g)));

/**
 * The opportunities a single markdown strategy would cover alongside `opp`: those in the same
 * 2-week exit window (Uncovered Stock OR Rule Coverage Gap) that share a store cluster with it —
 * i.e. a connected store-group footprint, so the group clears on one store scope. Store gaps are
 * left out because they fold into an existing strategy instead.
 */
export function strategyMembers(opp, open) {
  if (!opp || opp.gapType === 'store') return opp ? [opp] : [];
  const win = exitBucket(opp);
  const pool = open.filter((o) => o.gapType !== 'store' && exitBucket(o) === win && o.id !== opp.id);
  const cluster = [opp];
  const covered = clusterGroups(opp);
  let added = true;
  while (added) {
    added = false;
    for (const o of pool) {
      if (cluster.includes(o)) continue;
      const g = clusterGroups(o);
      // Join when the footprints connect (share a store group), or when either side has no groups.
      if (covered.size === 0 || g.size === 0 || [...g].some((x) => covered.has(x))) {
        cluster.push(o);
        g.forEach((x) => covered.add(x));
        added = true;
      }
    }
  }
  return cluster;
}

/** The names of the store clusters a set of opportunities shares, for the "why grouped" line. */
export function clusterNames(opps) {
  const groups = new Set();
  opps.forEach((o) => clusterGroups(o).forEach((g) => groups.add(g)));
  return [...groups].map((g) => g.replace(/_NA(_Malls)?$/, (_, m) => (m ? ' Malls' : '')).replace(/_/g, ' '));
}

/** Urgency multiplies the retail $ at risk when ranking. */
export function urgencyOf(weeksToExit) {
  if (weeksToExit != null && weeksToExit <= 4) return { id: 'high', label: 'High urgency', weeks: weeksToExit, mult: 3, color: 'error' };
  if (weeksToExit != null && weeksToExit <= 8) return { id: 'medium', label: 'Medium urgency', weeks: weeksToExit, mult: 2, color: 'warning' };
  return { id: 'standard', label: 'Standard', weeks: weeksToExit, mult: 1, color: 'info' };
}

export const exitDateOf = (weeksToExit) => (weeksToExit != null ? shortDate(addDays(SCAN_DATE, weeksToExit * 7)) : null);
export const seasonEndIso = (weeksToExit) => addDays(SCAN_DATE, (weeksToExit ?? 8) * 7);

const weeksPhrase = (w) => (w == null ? 'no exit date set' : `${w} week${w === 1 ? '' : 's'} to exit`);

/** The plain-language, single-line summary shown on every card. */
function summaryText(o) {
  if (o.gapType === 'store') {
    return `${o.cpids} styles across ${o.stores} ${CHANNEL} stores sit outside the ${strategyLabel(o.strategy)} strategy. ${money(o.value)} at retail, ${weeksPhrase(o.weeksToExit)}.`;
  }
  const covered = o.gapType === 'rule' ? ` Not covered by a clearance rule because ${o.reason}` : ' No markdown plan or clearance rule covers it.';
  const pace = o.st == null ? '' : o.planSt == null ? `, sell-through ${o.st}%` : `, sell-through ${o.st}% against a ${o.planSt}% plan`;
  return `${o.cpids} ${o.productGroup} styles in ${o.stores} stores have no markdown plan. ${money(o.value)} at retail${pace}, ${weeksPhrase(o.weeksToExit)}.${covered}`;
}

/** The few words that say why an opportunity is on the list, for compact rows. */
export function shortReason(o) {
  if (o.gapType === 'store') return `${o.stores} stores missing from a live strategy`;
  if (o.gapType === 'rule') {
    return o.extendMode === 'extend' ? 'Class excluded from the clearance rule' : `No clearance rule for ${o.department.replace(/_/g, ' ')}`;
  }
  return o.st != null && o.planSt != null ? `Sell-through ${o.st}% vs ${o.planSt}% plan` : 'No strategy or rule';
}

/** The one action the Agent recommends first, with the reasoning behind it. */
export function recommendedAction(o) {
  if (o.gapType === 'store') {
    return {
      key: 'stores',
      label: 'Add Stores',
      reason: 'The strategy already exists, so adding the missing store groups is the fastest way to cover this stock without rebuilding anything.',
    };
  }
  if (o.gapType === 'uncovered') {
    return {
      key: 'draft',
      label: 'Create Draft Strategy',
      reason: 'Nothing watches this stock today. A markdown strategy puts a managed price plan on it from the next price change, once you optimize and approve it.',
    };
  }
  if (o.weeksToExit != null && o.weeksToExit <= 4) {
    return {
      key: 'draft',
      label: 'Create Draft Strategy',
      reason: `Only ${o.weeksToExit} weeks are left, and a clearance rule waits for its trigger on the daily run. A strategy acts from the next price change; extend the rule afterwards so this is caught next season.`,
    };
  }
  return {
    key: 'rule',
    label: 'Extend Clearance Rule',
    reason: 'There is still time for a rule to work, and extending it keeps watching this class after this season.',
  };
}

/** How an actioned opportunity reads in lists. */
export function resolutionLabel(r) {
  if (r.version === 'V2') return `${r.id} · V2 Draft`;
  if (r.configId) return r.mode === 'extend' ? 'Rule extended' : 'Rule created';
  return `${r.id} · ${r.status === 'draft' ? 'Draft' : r.status}`;
}

export const strategyLabel = (id) =>
  id
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');

/** Which Auto Clearance rule, if any, an excluded-class gap could be extended into. */
export function ruleExtendTarget(gap, clearanceState) {
  return (
    clearanceState.configs.find(
      (c) =>
        c.cluster === gap.cluster &&
        c.division === gap.division &&
        c.departments.includes(gap.department) &&
        c.classes.length > 0 &&
        !c.classes.includes(gap.className),
    ) ?? null
  );
}

/** Builds a rule-coverage opportunity from one live Auto Clearance gap. */
function fromGap(gap, clearanceState) {
  const meta = RULE_GAP_META[gap.id] ?? { weeksToExit: null, cpids: 1, stores: 1, storeGroups: [], map: false, excluded: [] };
  const target = ruleExtendTarget(gap, clearanceState);
  const base = {
    id: `OPP-${gap.id}`,
    gapId: gap.id,
    gapType: 'rule',
    productGroup: gap.className,
    division: gap.division,
    department: gap.department,
    className: gap.className,
    units: gap.units,
    value: gap.value,
    st: gap.st,
    planSt: 70,
    wos: gap.wos,
    reason: lowerFirst(gap.reason),
    ruleConfigId: target?.id ?? null,
    extendMode: target ? 'extend' : 'create',
    why: [
      `Weeks of supply ${gap.wos} against a 12-week trigger`,
      `Sell-through ${gap.st}% in 4 weeks, below the 70% plan pace`,
      target
        ? `Checked against ${target.name}, the department's own clearance criteria`
        : 'No department rule configured, so the standard clearance template applied',
    ],
    ...meta,
  };
  return { ...base, summary: summaryText(base) };
}

const lowerFirst = (text) => (text ? text.charAt(0).toLowerCase() + text.slice(1) : text);

/** Every opportunity the scan would surface today, before dismissals and resolutions. */
function detect(clearanceState) {
  const gaps = scanAll(clearanceState).gaps;
  const ruleOpps = gaps.map((gap) => fromGap(gap, clearanceState));
  const seeded = SEED_OPPORTUNITIES.map((o) => ({ ...o, summary: summaryText(o) }));
  return [...seeded, ...ruleOpps];
}

const rankScore = (o) => (o.value ?? 0) * urgencyOf(o.weeksToExit).mult;

/** Whether a dismissed opportunity has grown enough to re-alert. */
function reAlerts(o, dismissal) {
  if (!dismissal) return false;
  const grown = (o.value - dismissal.value) / Math.max(1, dismissal.value);
  return grown * 100 >= SETTINGS.realertGrowthPct;
}

/**
 * The scan result: ranked open opportunities, the ones already actioned, and the totals the
 * notification and tab badge use. Reads both stores so it always reflects the latest rule changes.
 */
export function listOpportunities(oppState, clearanceState) {
  const resolution = (o) => oppState.drafts[o.id] ?? oppState.storeAdds[o.id] ?? oppState.extensions[o.id] ?? null;
  const detected = detect(clearanceState)
    .map((o) => ({ ...o, urgency: urgencyOf(o.weeksToExit), exitDate: exitDateOf(o.weeksToExit), score: rankScore(o) }))
    .sort((a, b) => b.score - a.score);

  const open = [];
  const resolved = [];
  detected.forEach((o) => {
    const done = resolution(o);
    if (done) {
      resolved.push({ ...o, resolution: done });
      return;
    }
    const dismissal = oppState.dismissed[o.id];
    if (dismissal && !reAlerts(o, dismissal)) return;
    open.push(o);
  });

  return {
    open,
    resolved,
    totalValue: open.reduce((sum, o) => sum + (o.value ?? 0), 0),
    byType: Object.fromEntries(Object.keys(GAP_TYPES).map((t) => [t, open.filter((o) => o.gapType === t).length])),
  };
}

export const findOpportunity = (oppState, clearanceState, id) => {
  const { open, resolved } = listOpportunities(oppState, clearanceState);
  return open.find((o) => o.id === id) ?? resolved.find((o) => o.id === id) ?? null;
};

// ---------- Prefills for the one-click actions ----------

/** Create Draft Strategy (UC7): scope pre-filled for Markdown Workbench Step 1. */
export function draftPrefill(o) {
  return {
    cluster: COUNTRY,
    currency: 'USD',
    country: COUNTRY,
    channel: CHANNEL,
    division: o.division,
    department: o.department,
    className: o.className ?? null,
    productGroup: o.productGroup,
    cpids: o.cpids,
    stores: o.stores,
    storeGroups: o.storeGroups ?? [],
    units: o.units,
    value: o.value,
    start: PRICES_LIVE_LABEL,
  };
}

/** Add Stores (UC7 Edit): a V2 draft for the live strategy, missing store groups pre-selected. */
export function storePrefill(o) {
  return {
    strategy: o.strategy,
    strategyLabel: strategyLabel(o.strategy),
    owner: o.owner,
    storeGroups: o.storeGroups ?? [],
    stores: o.stores,
    cpids: o.cpids,
    value: o.value,
    effective: shortDate(getNextPcdStart(o.strategy) ?? PRICES_LIVE),
  };
}

/** Extend Clearance Rule (UC15): the department rule to widen, or a new rule to stand up. */
export function rulePrefill(o, clearanceState) {
  const config = o.ruleConfigId ? clearanceState.configs.find((c) => c.id === o.ruleConfigId) : null;
  return {
    mode: o.extendMode,
    config,
    className: o.className,
    department: o.department,
    division: o.division,
    newRule: {
      ...NEW_RULE_DEFAULTS,
      name: `${o.department.replace(/_/g, ' ')}_NA_Clearance`,
      cluster: COUNTRY,
      currency: CURRENCY,
      division: o.division,
      departments: [o.department],
      classes: [o.className],
      start: null,
      end: seasonEndIso(o.weeksToExit),
      pcd: null,
      description: `Auto-created from an Opportunity scan for ${o.className}`,
      storeNote: null,
      productNote: null,
    },
  };
}

export const PRICES_LIVE_LABEL = shortDate(PRICES_LIVE);
export const CUTOFF_LABEL = shortDate(APPROVAL_CUTOFF);
export const SCAN_LABEL = shortDate(SCAN_DATE);

export const STORE_GROUP_OPTIONS = ['Tier1_NA_Malls', 'Metro_NA', 'Suburban_NA', 'Outlet_NA'];
export const DISMISS_REASONS = ['Going to outlet', 'Promo planned', 'Hold for full price'];
