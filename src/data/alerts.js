// Alert rules configured on the markdown strategies in strategies.js. Which alerts are
// switched on, blocking approval or triggered follows from each strategy's approval state.

import { getStrategyTable, getUpcomingPcds } from './strategies';

export const SEVERITIES = ['Critical', 'High', 'Medium', 'Low'];

const RULES = [
  { id: 'cost-floor', name: 'Price below cost floor', category: 'Pricing', severity: 'Critical', scope: 'Product', runTiming: 'On price change', ownership: 'Global' },
  { id: 'approval', name: 'PCD pending approval within 7 days', category: 'Approval', severity: 'High', scope: 'Strategy', runTiming: 'Daily · 08:00', ownership: 'Global', blocksApproval: true },
  { id: 'eop', name: 'EOP inventory above plan', category: 'Inventory Risk', severity: 'High', scope: 'Strategy', runTiming: 'Daily · 06:00', ownership: 'Personal' },
  { id: 'depth', name: 'Markdown depth above 40%', category: 'Pricing', severity: 'High', scope: 'Strategy', runTiming: 'On price change', ownership: 'Personal' },
  { id: 'sell-through', name: 'Sell-through below IA reco', category: 'Performance', severity: 'Medium', scope: 'Strategy', runTiming: 'Daily · 06:00', ownership: 'Personal' },
  { id: 'gm', name: 'GM % below finalized plan', category: 'Performance', severity: 'Medium', scope: 'Strategy', runTiming: 'Weekly · Mon 07:00', ownership: 'Personal' },
  { id: 'stock-out', name: 'Stock-out risk before PCD', category: 'Inventory Risk', severity: 'Low', scope: 'Store', runTiming: 'Daily · 06:00', ownership: 'Personal' },
];

// Sell-through watches that planners keep switched on.
const WATCHED_SELL_THROUGH = 5;

/** Deterministic 6-hex-digit id so alert ids stay stable between reloads. */
function alertId(text) {
  let hash = 2166136261;
  for (const ch of text) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
  return `ALT-${(hash >>> 0).toString(16).toUpperCase().padStart(8, '0').slice(0, 6)}`;
}

function buildAlerts() {
  const strategies = getStrategyTable({ viewBy: 'strategy', criticality: [], stages: [] }).rows;
  const dueThisWeek = new Set(getUpcomingPcds(7).filter((p) => p.stage.id !== 'approved').map((p) => p.strategy));
  // Approval alerts are watched for strategies with PCDs pending approval, soonest first,
  // except the lowest-criticality one, which its owner paused.
  const pending = strategies.filter((s) => s.stage === 'initial' || s.stage === 'final');
  const pausedApproval = [...pending].reverse().find((s) => s.criticality === 'Low');
  const watchedApproval = new Set(pending.filter((s) => s !== pausedApproval).map((s) => s.strategy));

  const alerts = RULES.flatMap((rule) =>
    strategies.map((strategy, i) => {
      let active = false;
      if (rule.id === 'cost-floor') active = true;
      if (rule.id === 'approval') active = watchedApproval.has(strategy.strategy);
      if (rule.id === 'sell-through') active = i < WATCHED_SELL_THROUGH;
      return {
        id: alertId(`${rule.id}:${strategy.strategy}`),
        name: `${rule.name} · ${strategy.strategy}`,
        strategy: strategy.strategy,
        category: rule.category,
        severity: rule.severity,
        scope: rule.scope,
        runTiming: rule.runTiming,
        ownership: rule.ownership,
        active,
        blocksApproval: Boolean(rule.blocksApproval) && watchedApproval.has(strategy.strategy),
        triggered: rule.id === 'approval' && active && dueThisWeek.has(strategy.strategy),
      };
    }),
  );

  // Stock-out checks only exist for strategies with store-level allocations.
  const storeLevel = new Set(strategies.slice(0, 5).map((s) => s.strategy));
  return alerts
    .filter((a) => a.category !== 'Inventory Risk' || a.scope !== 'Store' || storeLevel.has(a.strategy))
    .sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity));
}

export const ALERTS = buildAlerts();

/** Summary cards; `match` filters the table when a card is selected. */
export const ALERT_SUMMARIES = [
  { id: 'all', label: 'All alerts', match: () => true },
  { id: 'active', label: 'Active', match: (a) => a.active },
  { id: 'paused', label: 'Paused', match: (a) => !a.active },
  { id: 'blocking', label: 'Blocking approval', match: (a) => a.active && a.blocksApproval },
  { id: 'critical', label: 'Critical alerts', match: (a) => a.severity === 'Critical' },
];
