// Read-only helpers over the UC18 sample data: scenario lookups, clone names, gaps to objective
// and the formatting used across the Strategy Health conversation. Nothing here changes state.

import { CLONE_DATE, OBJECTIVE, SCENARIOS, STEP2_SETTINGS, STRATEGY } from './seed';

const currency = { style: 'currency', currency: STRATEGY.currency };
const compact = new Intl.NumberFormat('en-US', { ...currency, notation: 'compact', maximumFractionDigits: 2 });
const whole = new Intl.NumberFormat('en-US', { ...currency, maximumFractionDigits: 0 });

/** Compact money in the strategy's currency: $1.12M, $245K. */
export const money = (v) => (v == null ? '—' : compact.format(v));
/** Whole per-unit money (AUR, AUM) in the strategy's currency. */
export const unitMoney = (v) => (v == null ? '—' : whole.format(v));

export const pct = (v) => (v == null ? '—' : `${Math.round(v)}%`);
/** A signed point delta, e.g. "+9 pts" or "-8 pts". */
export const pts = (v) => `${v > 0 ? '+' : ''}${Math.round(v)} ${Math.abs(Math.round(v)) === 1 ? 'pt' : 'pts'}`;

export const scenariosByRank = () => [...SCENARIOS].sort((a, b) => a.rank - b.rank);

export const scenarioById = (cloneId) => SCENARIOS.find((s) => s.cloneId === cloneId) ?? null;

export const recommendedScenario = () => SCENARIOS.find((s) => s.recommended) ?? scenariosByRank()[0];

/** The other agent clones that get archived when one is approved. */
export const otherClones = (cloneId) => scenariosByRank().filter((s) => s.cloneId !== cloneId).map((s) => s.short);

/** One line on the decision recorded for the live strategy. */
export const decisionSummary = (decision) => {
  if (decision?.action === 'approved') return `${decision.cloneName} clone approved`;
  if (decision?.action === 'copied') return `${decision.cloneName} settings copied to a live draft`;
  if (decision?.action === 'dismissed') return 'Alert dismissed and agent clones archived';
  return 'Resolved';
};

/** Sandboxed clone name per the UC18 convention. */
export const cloneName = (scenario) => `${STRATEGY.name} · AGENT · ${scenario.short} · ${CLONE_DATE}`;

/** Points short of each objective on corrected demand (positive = still short). */
export const gapToObjective = (scenario) => ({
  gm: OBJECTIVE.gm - scenario.corr.gm,
  st: OBJECTIVE.st - scenario.corr.st,
});

/** Tone for a GM figure against objective: met, close or short (mint, lavender, rose). */
export const toneForGm = (gm) => {
  if (gm >= OBJECTIVE.gm) return 'good';
  if (gm >= OBJECTIVE.gm - 3) return 'warn';
  return 'bad';
};

/** The recommended clone reads as on target so it never looks like a warning; the rest read on the gap. */
export const toneForScenario = (scenario) => (scenario.recommended ? 'good' : toneForGm(scenario.corr.gm));

/**
 * The Step 2 inputs offered when copying a scenario, each with the scenario's value. Structure
 * settings only appear for a scenario that changes them.
 */
export const settingsFor = (scenario) =>
  STEP2_SETTINGS.filter((s) => s.group !== 'Strategy structure' || s.id in scenario.settings).map((s) => ({
    ...s,
    value: scenario.settings[s.id] ?? s.live,
    changed: s.id in scenario.settings,
  }));

/** A setting value as the planner reads it: "45%", "4", "Regional". */
export const formatSetting = (setting, value) => {
  if (setting.kind === 'toggle') return setting.options[value ? 1 : 0];
  return setting.kind === 'percent' ? `${value}%` : `${value}`;
};

/** "A, B and C" */
export const listNames = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : (names[0] ?? ''));
