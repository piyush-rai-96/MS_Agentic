// Iris's alert recommendations. Each one reads today's strategies and alerts, so the issue it
// describes is what the workspace actually shows and updates as alerts are created or paused.

import {
  CATEGORIES,
  conditionText,
  draftFromScenario,
  getStrategies,
  SCENARIOS,
  timingPhrase,
  unguardedStrategies,
} from './alertCopilot';
import { SEVERITIES } from './alerts';
import { AS_OF } from './strategies';

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const money = (v) => (Math.abs(v) >= 1e6 ? `$${(Math.abs(v) / 1e6).toFixed(2)}M` : `$${Math.round(Math.abs(v) / 1e3)}K`);
/** Days from the date the data runs to. */
function daysUntil(mdy) {
  const [m, d, y] = mdy.split('-');
  return Math.round((Date.parse(`${y}-${m}-${d}`) - Date.parse(AS_OF)) / 86400000);
}
/** "tomorrow, 12-22-2026" */
function startsWhen(mdy) {
  const days = daysUntil(mdy);
  if (days === 0) return `today, ${mdy}`;
  if (days === 1) return `tomorrow, ${mdy}`;
  return days > 1 ? `in ${days} days, on ${mdy}` : `on ${mdy}`;
}
const count = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const sum = (rows, read) => rows.reduce((total, row) => total + read(row), 0);
const range = (values, suffix) => `${Math.min(...values).toFixed(1)}–${Math.max(...values).toFixed(1)}${suffix}`;
const planRatio = (s, metric) => (s.actual[metric] / s.faTd[metric]) * 100;

/** How many seeded alerts of one kind exist, and whether any is switched on. */
function alertsNamed(alerts, name) {
  const matches = alerts.filter((a) => a.name.startsWith(name));
  return { total: matches.length, active: matches.filter((a) => a.active).length };
}

/** The figures every recommendation and category summary is built from. */
function readWorkspace(alerts) {
  const strategies = getStrategies();
  const behind = strategies.filter((s) => planRatio(s, 'revenue') < 100);
  const pending = strategies.filter((s) => s.stage === 'initial');
  const awaitingFinal = strategies.filter((s) => s.stage === 'final');
  const approved = strategies.filter((s) => s.stage === 'final' || s.stage === 'approved');
  return {
    alerts,
    strategies,
    behind,
    revenueGap: sum(behind, (s) => s.faTd.revenue - s.actual.revenue),
    furthestBehind: [...strategies].sort((a, b) => planRatio(a, 'revenue') - planRatio(b, 'revenue'))[0],
    onPace: strategies.filter((s) => planRatio(s, 'sellThrough') >= 100),
    unguarded: unguardedStrategies(alerts),
    approved,
    deepest: [...strategies].sort((a, b) => b.fa.markdownPct - a.fa.markdownPct)[0],
    markdown: sum(strategies, (s) => s.fa.markdown),
    iaMargin: sum(strategies, (s) => s.ia.gm - s.fa.gm),
    eopUnits: sum(strategies, (s) => s.fa.eopUnits),
    eopCost: sum(strategies, (s) => s.fa.eopCost),
    pending,
    awaitingFinal,
    overdue: awaitingFinal.find((s) => daysUntil(s.start) < 0),
    pendingRevenue: sum(pending, (s) => s.fa.revenue),
    nextLaunch: [...pending].sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0],
    holding: alerts.filter((a) => a.active && a.blocksApproval),
  };
}

/** How many alerts in one category are switched on and off. */
function alertCounts(categoryId, alerts) {
  const { tableCategories } = CATEGORIES.find((c) => c.id === categoryId);
  const matches = alerts.filter((a) => tableCategories.includes(a.category));
  const on = matches.filter((a) => a.active).length;
  return { total: matches.length, on, paused: matches.length - on };
}

/** The value or exposure each recommendation addresses. */
const STAKES = {
  'perf-revenue': (w) =>
    w.behind.length
      ? { value: money(w.revenueGap), label: `behind plan to date across ${plural(w.behind.length, 'strategy', 'strategies')}` }
      : { value: money(sum(w.strategies, (s) => s.faTd.revenue)), label: 'of revenue to date worth protecting' },
  'perf-target-early': (w) => ({
    value: money(sum(w.onPace, (s) => s.fa.markdown)),
    label: `of planned markdown on ${plural(w.onPace.length, 'strategy', 'strategies')} selling on or ahead of plan`,
  }),
  'perf-no-lift': (w) => ({ value: money(w.markdown), label: 'of planned markdown that should be speeding up sales' }),
  'pricing-base-change': (w) => ({
    value: money(sum(w.approved, (s) => s.fa.revenue)),
    label: 'of planned revenue rests on approved prices',
  }),
  'pricing-dispersion': (w) => ({
    value: `${w.strategies.filter((s) => s.fa.markdownPct > 40).length} of ${w.strategies.length}`,
    label: 'strategies plan markdowns above 40%, where price swings are most likely',
  }),
  'pricing-ia-drift': (w) => ({ value: money(w.iaMargin), label: 'of gross margin separates IA guidance from your plan' }),
  'inv-stockout': (w) => {
    const { total, active } = alertsNamed(w.alerts, 'Stock-out risk before PCD');
    return total && !active
      ? { value: String(total), label: 'stock-out alerts are paused, leaving low stock unwatched' }
      : { value: count.format(w.eopUnits), label: 'units in plan that need a safe stock floor' };
  },
  'inv-aging': (w) => ({ value: money(w.eopCost), label: 'of stock at cost is still on hand at the end of the plan' }),
  'gov-draft-inaction': (w) => ({
    value: money(w.pendingRevenue),
    label: `of planned revenue is on ${plural(w.pending.length, 'strategy', 'strategies')} awaiting initial approval`,
  }),
};

/** What Iris reads, checks and concludes when a category is opened. */
const ANALYSIS = {
  performance: {
    headline: (w) =>
      w.behind.length
        ? `${w.behind.length} of your ${w.strategies.length} strategies are behind their revenue plan, a gap of ${money(w.revenueGap)} so far.`
        : `All ${w.strategies.length} strategies are on their revenue plan today.`,
    signal: (w) =>
      w.behind.length
        ? `${w.behind.length} of ${w.strategies.length} strategies are behind planned revenue`
        : `All ${w.strategies.length} strategies are on planned revenue`,
    steps: (w) => [
      ['Comparing actual revenue with your finalised plan', `${w.behind.length} of ${w.strategies.length} strategies are behind`],
      ['Checking sell-through pace', `${w.onPace.length} strategies are on or ahead of plan`],
      ['Looking for strategies no alert is watching', `${w.unguarded.length} without a performance alert`],
    ],
    summary: (w) =>
      w.behind.length
        ? `${w.behind.length} of your ${w.strategies.length} strategies are behind their revenue plan, a gap of ${money(w.revenueGap)} so far. ${w.furthestBehind.strategy} is furthest behind, at ${planRatio(w.furthestBehind, 'revenue').toFixed(1)}% of plan. ${planRatio(w.furthestBehind, 'revenue') >= 90 ? 'None is below 90% yet, so this is a good time to set a guardrail.' : 'That is more than 10% short, so it is worth acting on now.'}`
        : `Every strategy is on its revenue plan today, so the job now is to hear about the first one that slips.`,
    figures: (w) => [
      { label: 'Behind planned revenue', value: `${w.behind.length} of ${w.strategies.length}` },
      { label: 'Revenue gap to date', value: money(w.revenueGap) },
      { label: 'Without a performance alert', value: w.unguarded.length },
    ],
  },
  pricing: {
    headline: (w) =>
      `IA's latest guidance would earn ${money(w.iaMargin)} ${w.iaMargin >= 0 ? 'more' : 'less'} gross margin than your finalised prices, on ${money(w.markdown)} of planned markdown.`,
    signal: (w) => `${plural(w.approved.length, 'strategy has', 'strategies have')} approved prices to protect`,
    steps: (w) => [
      ['Reading your approved and finalised prices', `${w.approved.length} strategies have approved prices`],
      ['Measuring how deep your markdowns go', `Deepest is ${w.deepest.fa.markdownPct.toFixed(1)}% on ${w.deepest.strategy}`],
      ['Comparing IA margin guidance with your plan', `${money(w.iaMargin)} of gross margin apart`],
    ],
    summary: (w) =>
      `You're planning ${money(w.markdown)} of markdown this season, with the deepest cut at ${w.deepest.fa.markdownPct.toFixed(1)}% on ${w.deepest.strategy}. IA's latest guidance would earn ${money(w.iaMargin)} ${w.iaMargin >= 0 ? 'more' : 'less'} gross margin than your finalised prices, so it pays to watch how that gap moves.`,
    figures: (w) => [
      { label: 'Planned markdown', value: money(w.markdown) },
      { label: 'Deepest markdown', value: `${w.deepest.fa.markdownPct.toFixed(1)}%` },
      { label: 'IA margin vs your plan', value: `${w.iaMargin >= 0 ? '+' : '-'}${money(w.iaMargin)}` },
    ],
  },
  inventory: {
    headline: (w) => {
      const { on, paused } = alertCounts('inventory', w.alerts);
      return `Your plan leaves ${money(w.eopCost)} of stock at cost, ${
        !on && paused ? `and all ${paused} inventory alerts are paused` : `with ${plural(on, 'inventory alert')} on`
      }.`;
    },
    signal: (w) => {
      const { on, paused } = alertCounts('inventory', w.alerts);
      return !on && paused ? `All ${paused} inventory alerts are paused` : `${on} inventory alerts are watching stock`;
    },
    steps: (w) => {
      const { on, paused } = alertCounts('inventory', w.alerts);
      return [
        ['Reviewing the stock your plan leaves behind', `${count.format(w.eopUnits)} units at the end of the plan`],
        ['Checking your inventory alerts', `${on} on, ${paused} paused`],
        ['Looking for stock-out and ageing blind spots', `${money(w.eopCost)} of stock at cost`],
      ];
    },
    summary: (w) => {
      const { on, paused } = alertCounts('inventory', w.alerts);
      const watching = !on && paused ? `Nothing is watching that stock today, because all ${paused} inventory alerts are paused.` : `${on} inventory alerts are on today.`;
      return `Your finalised plan leaves ${count.format(w.eopUnits)} units on hand, worth ${money(w.eopCost)} at cost. ${watching}`;
    },
    figures: (w) => {
      const { on, total } = alertCounts('inventory', w.alerts);
      return [
        { label: 'Units left after markdowns', value: count.format(w.eopUnits) },
        { label: 'Stock value at cost', value: money(w.eopCost) },
        { label: 'Inventory alerts on', value: `${on} of ${total}` },
      ];
    },
  },
  governance: {
    headline: (w) =>
      `${plural(w.pending.length + w.awaitingFinal.length, 'strategy is', 'strategies are')} not fully approved${
        w.overdue ? `, and ${w.overdue.strategy} is already past its ${w.overdue.start} start` : ''
      }.`,
    signal: (w) => `${plural(w.pending.length + w.awaitingFinal.length, 'strategy is', 'strategies are')} not fully approved`,
    steps: (w) => [
      ['Checking which strategies still need approval', `${w.pending.length} initial, ${w.awaitingFinal.length} final`],
      ['Finding the launch dates at risk', w.nextLaunch ? `${w.nextLaunch.strategy} starts ${startsWhen(w.nextLaunch.start)}` : 'No launches waiting'],
      ['Reviewing your approval holds', `${w.holding.length} active alerts can hold approval`],
    ],
    summary: (w) =>
      w.nextLaunch
        ? `${plural(w.pending.length, 'strategy', 'strategies')} carrying ${money(w.pendingRevenue)} of planned revenue ${w.pending.length === 1 ? 'awaits' : 'await'} initial approval, and ${w.awaitingFinal.length} more ${w.awaitingFinal.length === 1 ? 'awaits' : 'await'} final approval.${
            w.overdue ? ` ${w.overdue.strategy} was due to start on ${w.overdue.start} and is still not finally approved.` : ''
          } ${w.nextLaunch.strategy} starts ${startsWhen(w.nextLaunch.start)}.`
        : 'Every strategy has initial approval, so the job now is to catch the next draft that stalls.',
    figures: (w) => [
      { label: 'Awaiting initial approval', value: w.pending.length },
      { label: 'Awaiting final approval', value: w.awaitingFinal.length },
      { label: 'Revenue awaiting initial approval', value: money(w.pendingRevenue) },
      { label: 'Next launch', value: w.nextLaunch?.start ?? 'None' },
    ],
  },
};

const bars = (rows, read, isKey) =>
  rows.map((row) => ({ y: Math.round(read(row) * 10) / 10, color: isKey(row) ? '#4259ee' : '#b3bdf8' }));
const byValue = (rows, read) => [...rows].sort((a, b) => read(a) - read(b));

/** One chart per category, with the strategies that need attention picked out. */
const CHARTS = {
  performance: (w) => {
    const read = (s) => planRatio(s, 'revenue') - 100;
    const rows = byValue(w.strategies, read);
    return { title: 'Revenue to date vs finalised plan', unit: 'delta', rows, data: bars(rows, read, (s) => read(s) < 0), note: 'Darker bars are behind plan.' };
  },
  pricing: (w) => {
    const read = (s) => s.fa.markdownPct;
    const rows = byValue(w.strategies, read).reverse();
    return { title: 'Planned markdown, % of net sales', unit: 'percent', rows, data: bars(rows, read, (s) => read(s) > 40), note: 'Darker bars are above 40%.' };
  },
  inventory: (w) => {
    const read = (s) => s.fa.eopCost;
    const rows = byValue(w.strategies, read).reverse();
    const keys = rows.slice(0, 3);
    return { title: 'Stock left at cost after the finalised plan', unit: 'money', rows, data: bars(rows, read, (s) => keys.includes(s)), note: 'Darker bars are the three largest.' };
  },
  governance: (w) => {
    const rows = [...w.pending].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
    return { title: 'Planned revenue awaiting approval, soonest start first', unit: 'money', rows, data: bars(rows, (s) => s.fa.revenue, (s) => s === rows[0]), note: 'The darker bar starts first.' };
  },
};

export const formatChartValue = (value, unit) => {
  if (unit === 'money') return money(value);
  return unit === 'delta' && value > 0 ? `+${value}%` : `${value}%`;
};

/** Everything Iris shows and says about one category, read from today's workspace. */
export function categoryAnalysis(categoryId, alerts) {
  const workspace = readWorkspace(alerts);
  const { headline, signal, steps, summary, figures } = ANALYSIS[categoryId];
  const { on, paused } = alertCounts(categoryId, alerts);
  return {
    headline: headline(workspace),
    signal: signal(workspace),
    summary: summary(workspace),
    figures: figures(workspace),
    chart: CHARTS[categoryId](workspace),
    steps: [
      ...steps(workspace).map(([label, detail]) => ({ label, detail })),
      { label: 'Assessing business impact and ranking', detail: `By priority and value at stake, allowing for ${on} alerts on and ${paused} paused` },
    ],
  };
}

const INSIGHTS = {
  'perf-revenue': ({ strategies, alerts }) => {
    const unguarded = unguardedStrategies(alerts).length;
    const lowest = [...strategies].sort((a, b) => planRatio(a, 'revenue') - planRatio(b, 'revenue'))[0];
    return {
      issue: `No alert compares revenue with your finalised plan${
        unguarded ? `, and ${plural(unguarded, 'strategy', 'strategies')} ${unguarded === 1 ? 'has' : 'have'} no performance alert at all` : ''
      }. ${lowest.strategy} is furthest behind today, at ${planRatio(lowest, 'revenue').toFixed(1)}% of plan.`,
      why: 'If a price change under-delivers and you only hear about it at season end, those selling days cannot be recovered.',
    };
  },
  'perf-target-early': ({ strategies }) => {
    const ahead = strategies.filter((s) => planRatio(s, 'sellThrough') >= 100).length;
    return {
      issue: ahead
        ? `${plural(ahead, 'strategy is', 'strategies are')} on or ahead of planned sell-through to date, and nothing tells you when to ease off discounting.`
        : 'No alert tells you when a strategy is selling faster than planned.',
      why: 'Every extra point of discount on stock that is already on track comes straight out of margin.',
    };
  },
  'perf-no-lift': ({ strategies }) => ({
    issue: `Your finalised markdowns run at ${range(strategies.map((s) => s.fa.markdownPct), '%')} of net sales, and no alert checks whether each price change speeds up sales.`,
    why: 'A deeper discount that does not lift the rate of sale costs margin without clearing stock.',
  }),
  'pricing-base-change': ({ strategies }) => {
    const approved = strategies.filter((s) => s.stage === 'final' || s.stage === 'approved').length;
    return {
      issue: `${plural(approved, 'strategy has', 'strategies have')} initially or fully approved prices, and no alert checks for base-price changes made underneath them.`,
      why: 'A changed base price quietly changes the discount your customers actually see.',
    };
  },
  'pricing-dispersion': ({ strategies }) => {
    const deepest = [...strategies].sort((a, b) => b.fa.markdownPct - a.fa.markdownPct)[0];
    return {
      issue: `Planned markdowns reach ${deepest.fa.markdownPct.toFixed(1)}% on ${deepest.strategy}, and nothing limits how far prices swing between price changes.`,
      why: 'Sharp swings confuse shoppers and teach them to wait for the next cut.',
    };
  },
  'pricing-ia-drift': ({ strategies }) => {
    const drifts = strategies.map((s) => Math.abs(s.ia.gmPct - s.fa.gmPct));
    const over = drifts.filter((d) => d > 5).length;
    return {
      issue: over
        ? `IA's margin guidance is more than 5 points from your finalised plan on ${plural(over, 'strategy', 'strategies')}.`
        : `IA's recommended margin is ${range(drifts, ' points')} away from your finalised plan across ${strategies.length} strategies, just under a 5-point tolerance.`,
      why: 'IA reacts to the latest sales, so a widening gap means your finalised prices may no longer be the best choice.',
    };
  },
  'inv-stockout': ({ alerts }) => {
    const { total, active } = alertsNamed(alerts, 'Stock-out risk before PCD');
    return {
      issue:
        total && !active
          ? `All ${total} of your stock-out risk alerts are paused, so low stock is not being watched.`
          : 'No alert checks on-hand units against a safe stock floor.',
      why: 'A product that runs out before its price change loses the very sales the markdown was meant to create.',
    };
  },
  'inv-aging': ({ alerts }) => {
    const { total, active } = alertsNamed(alerts, 'EOP inventory above plan');
    return {
      issue: `No alert tracks how long stock has been on hand${
        total && !active ? `, and all ${total} end-of-period inventory alerts are paused` : ''
      }.`,
      why: 'The longer stock sits, the deeper the markdown needed to move it.',
    };
  },
  'gov-draft-inaction': ({ strategies }) => {
    const pending = strategies.filter((s) => s.stage === 'initial');
    const next = [...pending].sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0];
    return {
      issue: next
        ? `${plural(pending.length, 'strategy is', 'strategies are')} still awaiting initial approval. The first, ${next.strategy}, starts ${startsWhen(next.start)}.`
        : 'No alert notices a draft strategy that has stopped moving.',
      why: 'Your approval alerts flag pending price changes, but none notices a draft that has simply stalled.',
    };
  },
};

const capitalise = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/** The recommendation for one scenario: the issue, why it matters, the alert and its outcome. */
export function opportunityFor(scenarioId, alerts) {
  const scenario = SCENARIOS.find((s) => s.id === scenarioId);
  const draft = draftFromScenario(scenarioId);
  return {
    id: scenarioId,
    categoryId: scenario.category,
    category: CATEGORIES.find((c) => c.id === scenario.category).label,
    title: scenario.title,
    severity: draft.severity,
    ...INSIGHTS[scenarioId]({ strategies: getStrategies(), alerts }),
    stake: STAKES[scenarioId](readWorkspace(alerts)),
    action: `${capitalise(conditionText(draft.rule))}, checked ${timingPhrase(draft.runTiming)}.`,
    outcome: scenario.outcome,
    existing: alerts.find((a) => a.scenarioId === scenarioId) ?? null,
  };
}

const bySeverity = (a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity);

/** Every recommendation in a classification, the ones still open first. */
export const opportunitiesIn = (categoryId, alerts) =>
  SCENARIOS.filter((s) => s.category === categoryId)
    .map((s) => opportunityFor(s.id, alerts))
    .sort((a, b) => Number(Boolean(a.existing)) - Number(Boolean(b.existing)) || bySeverity(a, b));

/** The most urgent open recommendation of each classification, most urgent first. */
export const topOpportunities = (alerts) =>
  CATEGORIES.map((c) => opportunitiesIn(c.id, alerts).find((o) => !o.existing))
    .filter(Boolean)
    .sort(bySeverity);
