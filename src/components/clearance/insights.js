// What Iris and the landing page say about an evaluated class. Every figure comes from the engine.

import {
  addDays,
  formatMoney,
  formatUnits,
  formatWeeks,
  limitText,
  METRICS,
  scan,
  scanAll,
  shortDate,
  sumMoney,
  thresholdOptions,
} from '../../data/autoClearance/engine';
import { pendingProposals } from '../../data/autoClearance/store';

export const STATUS = {
  next_run: { label: 'Starts tomorrow', color: 'success' },
  auto_approved_first_pcd: { label: 'Running', color: 'success' },
  auto_approved_all_pcds: { label: 'Running', color: 'success' },
  draft_pending_approval: { label: 'Waiting for approval', color: 'warning' },
  blocked_date_window: { label: 'Waiting for start date', color: 'warning' },
  queued_next_pcd: { label: 'Queued for next price change', color: 'info' },
  watching: { label: 'Watching', color: 'info' },
  not_triggered: { label: 'Nearly triggering', color: 'warning' },
};

export const badgeFor = (item) => {
  if (item.isGap) return { label: 'Not covered', color: 'info' };
  return item.late ? { label: 'Late risk', color: 'error' } : STATUS[item.status];
};

const ON_HOLD = ['draft_pending_approval', 'blocked_date_window', 'queued_next_pcd'];
const STARTING = ['next_run', 'auto_approved_first_pcd', 'auto_approved_all_pcds'];

export const nameList = (items) => items.map((i) => i.className).join(' and ');
const plural = (n, one, many = `${one}es`) => `${n} ${n === 1 ? one : many}`;
const days = (weeks) => {
  const n = Math.round(weeks * 7);
  return `${n} ${n === 1 ? 'day' : 'days'}`;
};

// ---------- One class ----------

const limit = ({ metric, min }) => (metric === 'wos' ? `${min} weeks` : METRICS[metric].format(min));

/** "3.2 pts over its 35% limit" / "0.8 weeks short of 12 weeks". */
export function shortfall({ condition }) {
  const gap = METRICS[condition.metric].gap(Math.abs(condition.gap));
  return condition.gap > 0 ? `${gap} over the ${limit(condition)} limit` : `${gap} short of ${limit(condition)}`;
}

export const blockerText = (item) => `${METRICS[item.blocking.condition.metric].label.toLowerCase()} is ${shortfall(item.blocking)}`;

/** How much of the planned clearance fits, in the words used beside the bar. */
export function runwayLabel({ runway, deficit, config }) {
  if (!deficit) return `Full ${config.weeks} weeks fit`;
  return deficit < 1 ? `${days(deficit)} short of ${config.weeks} weeks` : `${+runway.toFixed(1)} of ${config.weeks} weeks fit`;
}

/** When a clearance would start and whether it still fits in the season. */
export function timingText(item) {
  const { startsOn, runway, deficit, config, triggered } = item;
  if (!startsOn) return triggered ? '' : 'At its current pace it is not expected to trigger.';
  let starts = `At this pace it triggers on ${shortDate(startsOn)}`;
  if (triggered) starts = `It ${item.status === 'next_run' ? 'starts' : 'triggered'} on ${shortDate(startsOn)}`;
  if (runway == null) return `${starts}.`;
  if (!deficit) return `${starts}, with the full ${config.weeks} weeks before ${shortDate(config.end)}.`;
  return `${starts}, leaving ${formatWeeks(runway)} of the ${config.weeks} it needs before ${shortDate(config.end)}.`;
}

/** Why prices haven't changed even though the rule has passed. */
export function gateText(item) {
  const { config, startsOn } = item;
  const passed = `The rule passed${startsOn ? ` on ${shortDate(startsOn)}` : ''}`;
  switch (item.status) {
    case 'draft_pending_approval':
      return `${passed} and the markdown strategy is ready. It is waiting for a planner.`;
    case 'blocked_date_window':
      return `${passed}, but this setup can't start before ${shortDate(config.start)}. It will begin then by itself.`;
    case 'queued_next_pcd':
      return `${passed}. Prices change on the next date in the ${config.pcd} calendar.`;
    case 'watching':
      return `${config.name} watches it, but last night's numbers don't meet the rule yet.`;
    case 'next_run':
      return "It now meets the rule and will be picked up in tomorrow's run.";
    default:
      return `The clearance is running. ${
        config.approval === 'all_pcds' ? 'Every price change is automatic.' : 'The first price change went live; later ones go to a planner.'
      }`;
  }
}

export const stakeOf = (item) => {
  if (item.value != null) return { value: formatMoney(item.value, item.currency), note: `${formatUnits(item.units)} units` };
  return item.units != null ? { value: formatUnits(item.units), note: 'units' } : null;
};

/** The smallest limit change that starts a late-running class sooner, or null when none is needed. */
export function fixFor(item) {
  if (item.isGap || !item.nearMiss || !item.deficit) return null;
  const best = thresholdOptions(item).find((o) => o.recommended);
  const { condition } = item.blocking;
  return {
    fits: best.fits,
    limit: `${METRICS[condition.metric].label.toLowerCase()} ${limitText(condition, best.value)}`,
    result: best.fits ? `all ${item.config.weeks} weeks` : `${formatWeeks(best.after.runway)} of ${item.config.weeks}`,
  };
}

/** What to do about one class. Empty when there is nothing to do. */
export function adviceFor(item) {
  if (item.isGap) return 'Nothing will mark it down until a setup watches it.';
  const fix = fixFor(item);
  if (fix) return `Move the limit to ${fix.limit} and it starts tomorrow with ${fix.result}.`;
  if (item.nearMiss) return 'Leave the rule as it is. It triggers by itself with time to spare.';
  if (item.late) {
    return `A rule change can't help once it has started. A full run would end ${shortDate(
      addDays(item.startsOn, item.config.weeks * 7),
    )}, so plan for the shorter one.`;
  }
  if (item.status === 'draft_pending_approval') return 'A planner needs to approve the first price. I never approve markdowns.';
  return '';
}

// ---------- One setup ----------

export const itemsOf = (state, configId) => scanAll(state).items.filter((i) => i.config.id === configId);

/** Slow stock in the same part of the business as a setup, that nothing watches. */
export const gapsNear = (state, config) =>
  scanAll(state).gaps.filter((g) => g.cluster === config.cluster && g.division === config.division);

const isPending = (state, configId) => pendingProposals(state).some((p) => p.configId === configId);
const fixable = (items) => items.filter((i) => i.nearMiss && i.deficit > 0);

/** A row offers Iris only when there is a decision to make: a limit worth moving or a change to sign off. */
export const needsIris = (state, configId) => isPending(state, configId) || fixable(itemsOf(state, configId)).length > 0;

/** The one-line state of a setup: the most urgent thing first. */
export function overviewOf(state, configId) {
  const items = itemsOf(state, configId);
  const of = (test) => items.filter(test);
  const line = (tone, list, text) => ({ tone, text: [`${list.length} ${text}`, sumMoney(list)].filter(Boolean).join(' · ') });
  if (isPending(state, configId)) return { tone: 'pending', text: 'Change awaiting approval' };
  const late = of((i) => i.late);
  if (late.length) return line('late', late, late.length === 1 ? 'late risk' : 'late risks');
  const near = of((i) => i.nearMiss);
  if (near.length) return line('near', near, 'nearly triggering');
  const held = of((i) => ON_HOLD.includes(i.status));
  if (held.length) return line('near', held, 'on hold');
  const running = of((i) => STARTING.includes(i.status));
  if (running.length) return line('ok', running, running.every((i) => i.status === 'next_run') ? 'starting tomorrow' : 'running');
  return { tone: 'idle', text: 'Nothing due' };
}

/** The single most useful sentence about a setup today. */
export function headlineFor(state, config, items = itemsOf(state, config.id)) {
  if (isPending(state, config.id)) return 'A change to this rule is waiting for approval.';
  const slipping = fixable(items);
  if (slipping.length) return `${nameList(slipping)} will miss the full ${config.weeks}-week run unless the trigger moves.`;
  const late = items.find((i) => i.late && i.triggered);
  if (late) return `${late.className} started late, ${days(late.deficit)} short of a full run. No rule change can recover that.`;
  const near = items.filter((i) => i.nearMiss);
  if (near.length) return `${nameList(near)} will trigger with time to spare. No change needed.`;
  const held = items.find((i) => ON_HOLD.includes(i.status));
  if (held) return `${held.className}: ${gateText(held)}`;
  return items.length ? 'Everything it has picked up is on track.' : 'Nothing it watches is close to triggering.';
}

/** The business facts shown when a row is hovered. */
export function peekFor(state, config) {
  const items = itemsOf(state, config.id);
  const atRisk = items.filter((i) => i.late || i.nearMiss);
  const shown = atRisk.length ? atRisk : items;
  const scope = config.classes.length ? config.classes : config.departments.length ? config.departments : ['All classes'];
  return {
    status: overviewOf(state, config.id),
    needsIris: needsIris(state, config.id),
    scope: `${scope.join(', ')} · ${config.division}`,
    facts: [
      [atRisk.length ? 'Stock to clear' : 'Stock picked up', sumMoney(shown) || '-'],
      ['Season ends', shortDate(config.end)],
      ['Clearance', `${config.weeks} weeks`],
    ],
    classes: items.map((i) => ({
      id: i.id,
      name: i.className,
      note: i.runway != null && (i.late || i.nearMiss) ? runwayLabel(i) : badgeFor(i).label,
      late: i.late,
    })),
    headline: headlineFor(state, config, items),
  };
}

// ---------- Portfolio ----------

export const FOCUS = {
  late: {
    label: 'Too late to finish',
    focus: 'Clearances likely to run out of season',
    headline: (items) => {
      const saved = items.filter((i) => fixFor(i)?.fits);
      const risk = `${sumMoney(items)} of stock is set to run out of season.`;
      return saved.length ? `${risk} ${sumMoney(saved)} of it can still get a full run with one limit change each.` : risk;
    },
    empty: 'Every clearance in view has enough time to finish.',
  },
  near: {
    label: 'Nearly triggering',
    focus: 'One condition away from clearance',
    headline: (items) => {
      const waiting = items.filter((i) => i.deficit > 0);
      const fine = items.filter((i) => !i.deficit);
      return [
        `${plural(items.length, 'class')} worth ${sumMoney(items)} missed by a single condition.`,
        waiting.length && `${waiting.length} would lose selling time by waiting.`,
        fine.length && `${nameList(fine)} can be left alone.`,
      ]
        .filter(Boolean)
        .join(' ');
    },
    empty: 'Nothing is within reach of triggering right now.',
  },
  gaps: {
    label: 'Not covered',
    focus: 'Slow stock that no setup is watching',
    headline: (items) =>
      `${sumMoney(items)} of slow stock has no setup watching it. ${items[0].className} is the largest at ${formatMoney(items[0].value, items[0].currency)}.`,
    empty: 'Every slow class in view is watched by a setup.',
  },
  waiting: {
    label: 'On hold',
    focus: 'Triggered, but prices have not changed yet',
    headline: (items) => `${plural(items.length, 'class')} met the rule, but prices haven't changed yet.`,
    empty: 'Nothing is on hold.',
  },
};

export const regionText = ({ clusters, divisions }) =>
  `${clusters.length ? clusters.join(' and ') : 'all countries'}${divisions.length ? `, ${divisions.join(' and ')}` : ''}`;

/** The one thing most worth doing next: rescue a late clearance, then cover a gap. */
export function nextStep(state) {
  const { near, gaps } = scan(state);
  const queued = new Set(pendingProposals(state).map((p) => p.itemId));
  const open = near.filter((i) => !queued.has(i.id));
  const item = open.find((i) => i.late) ?? null;
  if (item) return { kind: 'tune', item, text: `bring ${item.className} forward` };
  if (gaps[0]) return { kind: 'create', item: gaps[0], text: `cover ${gaps[0].className}` };
  const tight = open.find((i) => i.deficit > 0);
  return tight ? { kind: 'tune', item: tight, text: `bring ${tight.className} forward` } : null;
}

/** The next step, spelled out: what it does and what it is worth. */
export function nextAsk(next) {
  if (!next) return [];
  const { kind, item } = next;
  const worth = item.value != null ? formatMoney(item.value, item.currency) : null;
  let label = `Create a setup for ${item.className}${worth ? `, ${worth} of stock that nothing is watching` : ''}`;
  if (kind === 'tune') {
    const gain = fixFor(item)?.fits ? `a full ${item.config.weeks}-week clearance` : 'more time to clear';
    label = `Bring ${item.className} forward so ${worth ? `its ${worth} of stock` : 'it'} gets ${gain}`;
  }
  return [{ id: `next:${item.id}`, type: kind, itemId: item.id, label }];
}

/** "department and class, for each country": the level a rule is checked at. */
export const levelText = ({ productLevels, storeLevels }) => {
  const products = productLevels.join(' and ').toLowerCase();
  const stores = storeLevels.join(' and ').toLowerCase();
  return `${products === 'overall' ? 'overall total' : products}, ${stores === 'all stores' ? 'across all stores' : `for each ${stores}`}`;
};

// ---------- Suggested follow-ups ----------

function whyLabel(item) {
  const name = item.value != null ? `${item.className}, ${formatMoney(item.value, item.currency)} of stock,` : item.className;
  if (item.nearMiss) return `What is stopping ${name} from being marked down?`;
  if (ON_HOLD.includes(item.status)) return `Why have ${item.className} prices not changed, even though the rule has passed?`;
  if (item.status === 'watching') return `What has to happen before ${item.className} start clearing?`;
  return `Where does the ${item.className} clearance stand today?`;
}

/** What naturally comes after each kind of answer. */
const FOLLOWS = {
  brief: ['why', 'limits', 'missing'],
  why: ['runway', 'limits', 'missing'],
  runway: ['why', 'limits', 'missing'],
  limits: ['runway', 'missing', 'history'],
  missing: ['limits', 'runway', 'history'],
  history: ['limits', 'runway', 'why'],
  tune: ['why', 'limits'],
  replay: ['limits', 'missing'],
};

/** Up to three questions about one setup that fit the last answer and haven't been asked. */
export function setupAsks(state, configId, asked, after = 'brief') {
  const config = state.configs.find((c) => c.id === configId);
  if (!config) return [];
  const items = itemsOf(state, configId);
  const open = items.filter((i) => !asked.has(`why:${i.id}`));
  const focus = open.find((i) => i.late && i.nearMiss) ?? open.find((i) => i.nearMiss || i.late) ?? open[0];
  const ask = (type, label) => ({ id: `${type}:${configId}`, type, configId, label });
  const gaps = gapsNear(state, config);
  const division = config.division.replace(/^\d+_/, '');
  const available = {
    why: focus && { id: `why:${focus.id}`, type: 'why', itemId: focus.id, label: whyLabel(focus) },
    runway:
      items.some((i) => i.runway != null) &&
      ask('runway', `Can every class still get a full ${config.weeks}-week clearance before the season ends on ${shortDate(config.end)}?`),
    limits: ask('limits', 'How deep can the markdowns go, and which price changes need a planner?'),
    missing: gaps.length > 0 && ask('missing', `Which slow ${division} stock, worth ${sumMoney(gaps)}, is no setup watching?`),
    history: config.versions.length > 0 && ask('history', 'What changed in earlier versions of this trigger rule?'),
  };
  return FOLLOWS[after]
    .map((type) => available[type])
    .filter((q) => q && !asked.has(q.id))
    .slice(0, 3);
}

const SCAN_ASKS = {
  late: (value) => `Which classes, worth ${value}, are too late to finish a full clearance?`,
  near: (value) => `Which classes, worth ${value}, missed their trigger by just one condition?`,
  gaps: (value) => `Which slow stock, worth ${value}, has no setup watching it?`,
};

/** The other portfolio views worth opening. */
export function scanAsks(state, kind) {
  const found = scan(state);
  return Object.keys(SCAN_ASKS)
    .filter((k) => k !== kind && found[k].length)
    .map((k) => ({ id: `scan:${k}`, type: 'scan', kind: k, label: SCAN_ASKS[k](sumMoney(found[k])) }));
}
