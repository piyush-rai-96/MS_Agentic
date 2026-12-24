// Turns a gap, a sentence or a few answers into a complete Auto Clearance setup.

import {
  addDays,
  APPROVALS,
  conditionText,
  covers,
  daysBetween,
  evaluateGroup,
  formatMoney,
  formatUnits,
  groupText,
  scanAll,
  shortDate,
  gapReadings,
} from './engine';
import { CATALOG, CLUSTERS, cond, CURRENCIES, DEFAULT_GUARDRAILS, DIVISIONS, NEXT_RUN } from './seed';

// ---------- Presets, each taken from a setup the team already runs ----------

const RULES = [
  {
    id: 'early', label: 'Act early',
    conditions: [cond('wos', '4w', '>=', 10), cond('st_pct', '4w', '<', 40), cond('on_hand_units', null, '>=', 300)],
  },
  {
    id: 'standard', label: 'Standard', recommended: true,
    conditions: [cond('wos', '4w', '>=', 12), cond('st_pct', '4w', '<', 40), cond('on_hand_units', null, '>=', 300)],
  },
  {
    id: 'strict', label: 'Only clear-cut cases',
    conditions: [cond('wos', '4w', '>=', 16), cond('st_pct', '4w', '<', 30), cond('on_hand_units', null, '>=', 300)],
  },
];

const GOALS = [
  { id: 'clear', label: 'Clear the stock', targetSt: 50, targetGm: 20, priority: ['st', 'gm'] },
  { id: 'balanced', label: 'Balance both', targetSt: 45, targetGm: 25, priority: ['st', 'gm'], recommended: true },
  { id: 'margin', label: 'Protect margin', targetSt: 35, targetGm: 30, priority: ['gm', 'st'] },
];

/** Season end and price change calendar already used by setups in each country. */
const CLUSTER_DEFAULTS = {
  'North America': { end: '2027-02-28', pcd: 'predemo-098', weeks: [4, 6, 8] },
};

const QUESTION_ORDER = ['cover', 'trigger', 'goal', 'duration', 'approval'];

export const scopeLabel = (d) => (d.classes.length ? d.classes : d.departments.length ? d.departments : [d.division]).join(', ');
const targetsText = (g) => `${g.targetSt}% sell-through, ${g.targetGm}% margin`;
const slug = (text) => text.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');

// ---------- Draft ----------

function uniqueName(base, configs) {
  const taken = new Set(configs.map((c) => c.name.toLowerCase()));
  let name = base;
  for (let n = 2; taken.has(name.toLowerCase()); n += 1) name = `${base}_${n}`;
  return name;
}

/** Everything that follows from the scope: name, currency, calendar and season end. */
function withScope(draft, scope, configs) {
  const next = { ...draft, gapId: null, ...scope };
  const defaults = CLUSTER_DEFAULTS[next.cluster];
  next.currency = CURRENCIES[next.cluster];
  next.end = defaults.end;
  next.pcd = defaults.pcd;
  if (!draft.named) next.name = uniqueName(`${slug(scopeLabel(next))}_NA_Clearance`, configs);
  return next;
}

export const gapScope = (gap) => ({
  gapId: gap.id,
  cluster: gap.cluster,
  division: gap.division,
  departments: [gap.department],
  classes: [gap.className],
});

const standardRule = RULES.find((r) => r.recommended);
const defaultTargets = (({ targetSt, targetGm, priority }) => ({ targetSt, targetGm, priority }))(GOALS.find((g) => g.recommended));
const groupsFor = (conditions) => [{ id: 'G1', productLevels: ['Class'], storeLevels: ['Country'], conditions }];

/** `answered` holds the questions the user has already settled, for example in the same sentence. */
export function newDraft({ scope, patch = {}, answered = [] }, state) {
  const base = {
    named: false,
    description: '',
    cluster: null,
    departments: [],
    classes: [],
    storeNote: null,
    productNote: null,
    groups: groupsFor(standardRule.conditions),
    ...defaultTargets,
    weeks: 6,
    start: NEXT_RUN,
    end: CLUSTER_DEFAULTS[CLUSTERS[0]].end,
    approval: 'first_pcd',
    productMd: 'Class',
    storeMd: 'Cluster',
    guardrails: DEFAULT_GUARDRAILS,
  };
  const scoped = scope ? withScope(base, scope, state.configs) : base;
  const settled = [...(scope ? ['cover'] : []), ...answered];
  return {
    ...scoped,
    ...patch,
    // A scope Iris already knows isn't a question; anything else settled shows as answered.
    queue: [...answered, ...QUESTION_ORDER.filter((q) => !settled.includes(q))],
    queueIndex: answered.length,
  };
}

export function applyPatch(draft, { scope, ...patch }, state) {
  const next = scope ? withScope(draft, scope, state.configs) : draft;
  return { ...next, ...patch };
}

/** Folds answers given in free text into the questions, wherever the conversation has got to. */
export function settle(draft, keys) {
  const done = draft.queue.slice(0, draft.queueIndex);
  const fresh = keys.filter((k) => draft.queue.includes(k) && !done.includes(k));
  const rest = draft.queue.slice(draft.queueIndex).filter((k) => !fresh.includes(k));
  return { ...draft, queue: [...done, ...fresh, ...rest], queueIndex: done.length + fresh.length };
}

// ---------- What the draft would do ----------


const slowIn = (draft, state) =>
  state.slowClasses.filter((g) =>
    covers({ cluster: draft.cluster, division: draft.division, departments: draft.departments, classes: draft.classes }, g),
  );

/** Tests the drafted rule on last night's readings for the slow classes it covers. */
export function testDraft(draft, state) {
  if (!draft.cluster) return { watched: [], caught: [] };
  const watched = slowIn(draft, state).map((g) => ({ ...g, currency: CURRENCIES[g.cluster] }));
  return { watched, caught: watched.filter((g) => draft.groups.some((group) => evaluateGroup(group, gapReadings(g)).passed)) };
}

/** Active setups that already watch some of the same products in the same cluster. */
export const overlapping = (draft, state) =>
  state.configs.filter(
    (c) =>
      c.cluster === draft.cluster &&
      c.division === draft.division &&
      (!draft.departments.length || !c.departments.length || draft.departments.some((d) => c.departments.includes(d))) &&
      (!draft.classes.length || !c.classes.length || draft.classes.some((k) => c.classes.includes(k))),
  );

export const lastSafeStart = (draft, weeks = draft.weeks) => addDays(draft.end, -7 * weeks);
const maxWeeks = (draft) => Math.floor(daysBetween(draft.start, draft.end) / 7);

export function draftError(draft, state) {
  const name = draft.name?.trim();
  const { minDiscount, maxDiscount, firstMin, firstMax } = draft.guardrails;
  if (!name) return 'Give this setup a name so your team can recognise it.';
  if (state.configs.some((c) => c.name.toLowerCase() === name.toLowerCase())) return `“${name}” is already in use. Pick another name.`;
  if (draft.weeks < 1) return 'The clearance needs to run for at least one week.';
  if (draft.weeks > maxWeeks(draft)) return `The season ends on ${shortDate(draft.end)}, so the clearance can run for at most ${maxWeeks(draft)} weeks.`;
  if (minDiscount >= maxDiscount) return 'The smallest discount has to be below the largest one.';
  if (firstMin < minDiscount || firstMax > maxDiscount || firstMin > firstMax)
    return `The first markdown (${firstMin}% to ${firstMax}%) has to sit inside the overall discount range (${minDiscount}% to ${maxDiscount}%).`;
  return null;
}

// ---------- Questions ----------

const sameRule = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const QUESTIONS = {
  cover: (draft, state) => ({
    title: 'Covers',
    prompt: 'What should this setup watch?',
    note: 'these classes are selling slowly and no setup is watching them',
    answer: draft.cluster ? `${scopeLabel(draft)} in ${draft.cluster}` : '',
    options: scanAll(state)
      .gaps.filter((g) => !state.filters.clusters.length || state.filters.clusters.includes(g.cluster))
      .map((g, i) => ({
        id: g.id,
        label: g.className,
        hint: `${formatMoney(g.value, g.currency)} · ${g.st}% sold in 4 weeks`,
        recommended: i === 0,
        selected: draft.gapId === g.id,
        patch: { scope: gapScope(g) },
      })),
    extra: 'scope',
  }),
  trigger: (draft, state) => {
    const { watched } = testDraft(draft, state);
    return {
      title: 'Starts when',
      prompt: 'How slow is too slow?',
      note: 'it is the rule your winter footwear setup already uses',
      answer: RULES.find((r) => sameRule(r.conditions, draft.groups[0].conditions))?.label ?? groupText(draft.groups[0]),
      options: RULES.map((r) => {
        const { caught } = testDraft({ ...draft, groups: groupsFor(r.conditions) }, state);
        const [wos, st] = r.conditions;
        const effect = !watched.length ? '' : caught.length ? ' · starts tomorrow' : ' · would keep waiting';
        return {
          id: r.id,
          label: r.label,
          hint: `${wos.min}+ weeks of supply, under ${st.min}% sold${effect}`,
          recommended: r.recommended,
          selected: sameRule(r.conditions, draft.groups[0].conditions),
          patch: { groups: groupsFor(r.conditions) },
        };
      }),
      tip: 'Or type your own, for example “supply over 14 weeks and sell-through under 30%”.',
    };
  },
  goal: (draft) => ({
    title: 'Aims for',
    prompt: 'What matters most for this stock?',
    note: 'it is the middle ground among your current setups',
    answer: `${GOALS.find((g) => g.targetSt === draft.targetSt && g.targetGm === draft.targetGm)?.label ?? 'Your own targets'}: ${targetsText(draft)}`,
    options: GOALS.map(({ id, label, recommended, targetSt, targetGm, priority }) => ({
      id,
      label,
      hint: targetsText({ targetSt, targetGm }),
      recommended,
      selected: draft.targetSt === targetSt && draft.targetGm === targetGm,
      patch: { targetSt, targetGm, priority },
    })),
  }),
  duration: (draft) => {
    const { weeks } = CLUSTER_DEFAULTS[draft.cluster ?? CLUSTERS[0]];
    return {
      title: 'Runs for',
      prompt: 'How long should each clearance run?',
      note: `the season ends ${shortDate(draft.end)}, and this leaves room for stock that slows down later`,
      answer: `${draft.weeks} weeks`,
      options: weeks.map((w, i) => ({
        id: String(w),
        label: `${w} weeks`,
        hint: `can start as late as ${shortDate(lastSafeStart(draft, w))}`,
        recommended: i === 1,
        selected: draft.weeks === w,
        patch: { weeks: w },
      })),
    };
  },
  approval: (draft) => ({
    title: 'Approval',
    prompt: 'How much should happen without a planner?',
    note: 'clearance starts on time, and people still decide on the deeper cuts',
    answer: APPROVALS[draft.approval].label,
    options: Object.entries(APPROVALS).map(([id, { label, detail }]) => ({
      id,
      label,
      hint: detail,
      recommended: id === 'first_pcd',
      selected: draft.approval === id,
      patch: { approval: id },
    })),
  }),
};

export const setupQuestion = (draft, key, state) => ({ key, ...QUESTIONS[key](draft, state) });

export const SCOPE_CHOICES = { clusters: CLUSTERS, divisions: DIVISIONS, departmentsIn: (division) => CATALOG[division] ?? [] };

// ---------- Understanding typed requests ----------

const words = (text) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .map((w) => (w.length > 3 ? w.replace(/s$/, '') : w));

/** The product class a sentence is about: an evaluated one or a gap. */
export function findEntity(text, state) {
  const said = new Set(words(text));
  const { items, gaps } = scanAll(state);
  const cluster = CLUSTERS.find((c) => said.has(c.toLowerCase()));
  const score = (i) => {
    const name = words(i.className);
    return name.filter((w) => said.has(w)).length / name.length + (cluster && i.cluster === cluster ? 0.01 : 0);
  };
  const [best] = [...items, ...gaps].map((i) => ({ item: i, score: score(i) })).sort((a, b) => b.score - a.score);
  return best && best.score >= 0.5 ? best.item : null;
}

export function findConfig(text, state) {
  const lower = text.toLowerCase();
  const exact = state.configs.find((c) => lower.includes(c.name.toLowerCase()) || lower.includes(c.id.toLowerCase()));
  if (exact) return exact;
  const said = new Set(words(text));
  return state.configs.find((c) => c.departments.some((d) => words(d).every((w) => said.has(w)))) ?? null;
}

/** A department named in the text, for a setup wider than one class. */
export function findDepartment(text, state) {
  const said = new Set(words(text));
  const cluster = CLUSTERS.find((c) => said.has(c.toLowerCase())) ?? state.filters.clusters[0] ?? CLUSTERS[0];
  for (const [division, departments] of Object.entries(CATALOG)) {
    const department = departments.find((d) => words(d).every((w) => said.has(w)));
    if (department) return { cluster, division, departments: [department], classes: [] };
  }
  return null;
}

const BELOW = '(?:is |falls |drops |goes )?(?:below|under|less than|<)';
const ABOVE = '(?:is |goes |rises )?(?:above|over|more than|at least|>=?)';
const RULE_PATTERNS = [
  ['st_pct', '<', new RegExp(`(?:sell[- ]?through|\\bst\\b)[^\\d,]{0,12}?${BELOW}\\s*(\\d+(?:\\.\\d+)?)`, 'i')],
  ['wos', '>=', new RegExp(`(?:weeks of supply|\\bwos\\b|supply)\\s*${ABOVE}\\s*(\\d+(?:\\.\\d+)?)`, 'i')],
  ['on_hand_units', '>=', new RegExp(`(?:on[- ]?hand|stock|units)[^\\d,]{0,8}?${ABOVE}\\s*([\\d,]+)`, 'i')],
];
const number = (match) => (match ? Number(match[1].replace(/,/g, '')) : null);

/** Reads settings out of a sentence. Returns the patch, the questions it settles and what changed. */
export function parseSetup(text, draft) {
  const patch = {};
  const answered = [];
  const changes = [];
  const settleKey = (key) => !answered.includes(key) && answered.push(key);

  const current = draft?.groups[0].conditions ?? standardRule.conditions;
  const limits = RULE_PATTERNS.map(([metric, operator, pattern]) => ({ metric, operator, value: number(text.match(pattern)) })).filter((r) => r.value != null);
  if (limits.length) {
    const conditions = [...current];
    limits.forEach(({ metric, operator, value }) => {
      const at = conditions.findIndex((c) => c.metric === metric);
      if (at >= 0) conditions[at] = { ...conditions[at], min: value };
      else conditions.push(cond(metric, '4w', operator, value));
    });
    patch.groups = groupsFor(conditions);
    settleKey('trigger');
    changes.push(...limits.map(({ metric }) => `Starts when ${conditionText(conditions.find((c) => c.metric === metric))}`));
  }

  // "6 weeks", but not "last 4 weeks", "12 weeks of supply" or "supply over 14 weeks".
  const weeks = text.match(/(?<!last )(?<!over )(?<!above )(?<!under )(?<!than )(?<!least )\b(\d+)[ -]?weeks?\b(?! of supply)/i);
  if (weeks) {
    patch.weeks = Number(weeks[1]);
    settleKey('duration');
    changes.push(`Runs for ${patch.weeks} weeks`);
  }

  const goal =
    (/protect(ing)? (the |our )?margin|margin first/i.test(text) && 'margin') ||
    (/(clear|shift|sell) (the |all |all the |this )?stock|sell as much|clear it|stock first/i.test(text) && 'clear') ||
    (/balance (both|them)|balanced? (goal|target)/i.test(text) && 'balanced');
  if (goal) {
    const { targetSt, targetGm, priority, label } = GOALS.find((g) => g.id === goal);
    Object.assign(patch, { targetSt, targetGm, priority });
    settleKey('goal');
    changes.push(`${label}: ${targetsText(patch)}`);
  }
  const gm = number(text.match(/margin(?: target)?(?: of| to| at)?\s*(\d+)\s*%?/i));
  const st = number(text.match(/sell[- ]?through(?: target)?(?: of| to| at)?\s*(\d+)\s*%?/i));
  if (gm != null && gm < 100) {
    patch.targetGm = gm;
    settleKey('goal');
    changes.push(`Margin target ${gm}%`);
  }
  if (st != null && st <= 100) {
    patch.targetSt = st;
    settleKey('goal');
    changes.push(`Sell-through target ${st}%`);
  }

  const approval =
    (/every price (change )?(automatic|by itself)|fully automatic|automate everything|all pcds|all price changes/i.test(text) && 'all_pcds') ||
    (/first (pcd|price|markdown)[^.]*(auto|only|itself)|auto[- ]?approve the first/i.test(text) && 'first_pcd') ||
    (/nothing automatic|as (a )?drafts?|draft mode|planner approves|approve everything|review everything|manual approval/i.test(text) && 'none_draft');
  if (approval) {
    patch.approval = approval;
    settleKey('approval');
    changes.push(`Approval: ${APPROVALS[approval].label.toLowerCase()}`);
  }

  const max = number(text.match(/max(?:imum)? discount(?: of| to| at)?\s*(\d+)/i)) ?? number(text.match(/(?:no deeper than|cap(?:ped)?(?: discounts?)? at)\s*(\d+)/i));
  const min = number(text.match(/min(?:imum)? discount(?: of| to| at)?\s*(\d+)/i));
  if (max != null || min != null) {
    const guardrails = { ...(draft?.guardrails ?? DEFAULT_GUARDRAILS) };
    if (max != null) Object.assign(guardrails, { maxDiscount: max, firstMax: Math.min(guardrails.firstMax, max) });
    if (min != null) Object.assign(guardrails, { minDiscount: min, firstMin: Math.max(guardrails.firstMin, min) });
    patch.guardrails = guardrails;
    changes.push(`Discounts from ${guardrails.minDiscount}% to ${guardrails.maxDiscount}%`);
  }

  const name = text.match(/(?:call|name) it\s+[“"']?([^”"'.]+)/i);
  if (name) {
    patch.name = name[1].trim();
    patch.named = true;
    changes.push(`Named ${patch.name}`);
  }
  return { patch, answered, changes };
}

export const testSummary = (caught) =>
  `${caught.map((g) => g.className).join(', ')}: ${formatUnits(caught.reduce((t, g) => t + g.units, 0))} units worth ${formatMoney(
    caught.reduce((t, g) => t + g.value, 0),
    caught[0].currency,
  )}`;

/** The stored setup, without anything that only the conversation needed. */
export function toConfig(draft) {
  const {
    cluster, currency, division, departments, classes, storeNote, productNote, description, groups, targetSt, targetGm,
    priority, weeks, start, end, pcd, approval, productMd, storeMd, guardrails,
  } = draft;
  return {
    name: draft.name.trim(), cluster, currency, division, departments, classes, storeNote, productNote, description, groups,
    targetSt, targetGm, priority, weeks, start, end, pcd, approval, productMd, storeMd, guardrails,
  };
}
