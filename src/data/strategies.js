// Markdown strategies, one record per strategy PCD (price change date). This is the
// source for the Strategies table, the Approval Alerts counts, the KPI Overview chart
// and the strategy KPI cards, so all of them agree with each other.

import { shortDate } from './autoClearance/engine';

/** Dashboard "today": alert windows and till-date values are measured from here. */
export const AS_OF = '2026-12-21';
const FISCAL_PERIOD_START = '2026-11-01'; // FW44 2026
const DAY_MS = 86400000;

export const APPROVAL_STAGES = [
  { id: 'initial', label: 'Pending Initial Approval', unit: 'Strategies', color: '#a0a6b8' },
  { id: 'final', label: 'Pending Final Approval', unit: 'Combinations', color: '#4f6bed' },
  { id: 'approved', label: 'Approved / Pending Execution', unit: 'Combinations', color: '#1fa865' },
  { id: 'executed', label: 'Executed', unit: 'Combinations', color: '#7b4fd6' },
];

export const CRITICALITY_OPTIONS = ['High', 'Medium', 'Low'].map((label) => ({ label, value: label }));
export const APPROVAL_STAGE_OPTIONS = APPROVAL_STAGES.map(({ id, label }) => ({ label, value: id }));
export const STRATEGY_VIEW_OPTIONS = [
  { label: 'PCD', value: 'pcd' },
  { label: 'Strategy', value: 'strategy' },
];

// Period totals of every strategy's finalized plan and IA recommendation.
const TOTALS = {
  gm: { finalized: 3623390, recommended: 3998949 },
  revenue: { finalized: 9099796, recommended: 9044478 },
  units: { finalized: 55147, recommended: 51649 },
  markdown: { finalized: 3879932, recommended: 3014830 },
};

const combos = (stage, count) => ({ initial: 0, final: 0, approved: 0, executed: 0, [stage]: count });

const PCDS = [
  {
    strategy: 'granular-level-uc-1', pcd: 3, start: '2026-12-20', end: '2026-12-26',
    createdBy: 'Sidhartha C', approvedBy: null, criticality: 'High',
    products: 8, stores: 12, combos: combos('final', 96), share: 0.17, iaShare: 0.16, bopCover: 3.3,
  },
  {
    strategy: 'granular-level-uc-1', pcd: 4, start: '2026-12-27', end: '2027-01-02',
    createdBy: 'Sidhartha C', approvedBy: null, criticality: 'High',
    products: 8, stores: 12, combos: combos('final', 96), share: 0.15, iaShare: 0.16, bopCover: 3.1,
  },
  {
    strategy: 'winter-outerwear-md', pcd: 1, start: '2026-12-22', end: '2026-12-28',
    createdBy: 'Priya Nair', approvedBy: null, criticality: 'High',
    products: 6, stores: 10, combos: combos('initial', 60), share: 0.1, iaShare: 0.11, bopCover: 3.6,
  },
  {
    strategy: 'consumables-eol-wk51', pcd: 2, start: '2026-12-23', end: '2026-12-29',
    createdBy: 'Arjun Mehta', approvedBy: null, criticality: 'Medium', automated: true,
    products: 6, stores: 8, combos: combos('final', 48), share: 0.14, iaShare: 0.13, bopCover: 2.9,
  },
  {
    strategy: 'kids-footwear-clearance', pcd: 1, start: '2026-12-27', end: '2027-01-02',
    createdBy: 'Fatima Al Hashimi', approvedBy: null, criticality: 'Medium',
    products: 5, stores: 8, combos: combos('initial', 40), share: 0.08, iaShare: 0.08, bopCover: 3.8,
  },
  {
    strategy: 'home-decor-yearend', pcd: 2, start: '2026-12-29', end: '2027-01-04',
    createdBy: 'Rahul Verma', approvedBy: null, criticality: 'Low', smart: true,
    products: 7, stores: 6, combos: combos('initial', 42), share: 0.09, iaShare: 0.1, bopCover: 3.4,
  },
  {
    strategy: 'accessories-fast-exit', pcd: 3, start: '2026-12-30', end: '2027-01-05',
    createdBy: 'Sidhartha C', approvedBy: null, criticality: 'Low',
    products: 4, stores: 9, combos: combos('initial', 36), share: 0.07, iaShare: 0.07, bopCover: 3.2,
  },
  {
    strategy: 'spring-transition-apparel', pcd: 1, start: '2027-01-10', end: '2027-01-23',
    createdBy: 'Priya Nair', approvedBy: 'Omar Khalid', criticality: 'Medium', automated: true,
    products: 10, stores: 12, combos: combos('approved', 120), share: 0.09, iaShare: 0.09, bopCover: 3.5,
  },
  {
    strategy: 'spring-transition-apparel', pcd: 2, start: '2027-01-24', end: '2027-02-06',
    createdBy: 'Priya Nair', approvedBy: 'Omar Khalid', criticality: 'Medium', automated: true,
    products: 10, stores: 12, combos: combos('approved', 120), share: 0.07, iaShare: 0.06, bopCover: 3.0,
  },
  {
    strategy: 'electronics-q1-markdown', pcd: 2, start: '2027-02-07', end: '2027-02-20',
    createdBy: 'Arjun Mehta', approvedBy: 'Omar Khalid', criticality: 'Low',
    products: 6, stores: 14, combos: combos('approved', 84), share: 0.04, iaShare: 0.04, bopCover: 3.7,
  },
];

// Share of season-to-date sales in each closed week, FW44–FW50 (sales build toward the holidays).
const CLOSED_WEEK_WEIGHTS = [0.11, 0.12, 0.13, 0.14, 0.15, 0.17, 0.18];
const LAST_WEEK_SHARE = CLOSED_WEEK_WEIGHTS.at(-1);

const SERIES = ['finalized', 'recommended'];
const FLOW_MEASURES = ['gm', 'revenue', 'units', 'markdown'];
const STOCK_MEASURES = ['bopUnits', 'bopCost', 'bopRetail', 'eopUnits', 'eopCost', 'eopRetail'];
export const MEASURES = [...FLOW_MEASURES, ...STOCK_MEASURES];

/** Splits an integer total by weights; rounding drift goes to the largest share. */
function allocate(total, weights) {
  const sum = weights.reduce((a, b) => a + b, 0);
  const parts = weights.map((w) => Math.round((total * w) / sum));
  const drift = total - parts.reduce((a, b) => a + b, 0);
  parts[weights.indexOf(Math.max(...weights))] += drift;
  return parts;
}

// Each measure leans slightly differently per PCD so ratios (GM %, AUR, ...) vary by row.
const tilt = (rowIndex, measureIndex) => 1 + 0.08 * Math.sin(rowIndex * 2.3 + measureIndex * 1.7);

function buildRows() {
  const flows = Object.fromEntries(
    SERIES.map((series) => [
      series,
      Object.fromEntries(
        FLOW_MEASURES.map((measure, mi) => [
          measure,
          allocate(
            TOTALS[measure][series],
            PCDS.map((p, ri) => (series === 'finalized' ? p.share : p.iaShare) * tilt(ri, mi)),
          ),
        ]),
      ),
    ]),
  );

  // A strategy's PCDs sell the same stock one after another, so each plan opens where the last closed.
  const carried = new Map();

  return PCDS.map((pcd, i) => {
    const flow = (series) => Object.fromEntries(FLOW_MEASURES.map((m) => [m, flows[series][m][i]]));
    const finalized = flow('finalized');
    // Unit economics come from the finalized plan; inventory on hand is the same for both plans.
    const unitCost = (finalized.revenue - finalized.gm) / finalized.units;
    const fullPrice = (finalized.revenue + finalized.markdown) / finalized.units;
    const earlier = carried.get(pcd.strategy);
    const onHand = earlier?.onHand ?? Math.round(finalized.units * pcd.bopCover);
    // Stock keeps the value it was first booked at across the strategy's PCDs.
    const price = earlier?.price ?? { cost: unitCost, retail: fullPrice };

    const withStock = (values, openingUnits) => {
      const eopUnits = openingUnits - values.units;
      return {
        ...values,
        bopUnits: openingUnits,
        bopCost: Math.round(openingUnits * price.cost),
        bopRetail: Math.round(openingUnits * price.retail),
        eopUnits,
        eopCost: Math.round(eopUnits * price.cost),
        eopRetail: Math.round(eopUnits * price.retail),
      };
    };

    // Closed weeks before the first PCD sold at regular price less light promotions.
    const closedWeeksFlow = (units, discount) => {
      const atFullPrice = Math.round(units * fullPrice);
      const revenue = Math.round(atFullPrice * (1 - discount));
      return { units, revenue, markdown: atFullPrice - revenue, gm: revenue - Math.round(units * unitCost) };
    };
    const promoDiscount = 0.1 * tilt(i, 6);
    const seasonUnits = Math.round(finalized.units * 0.62 * tilt(i, 5));
    const lastWeekUnits = Math.round(seasonUnits * LAST_WEEK_SHARE);
    // Opening stock of the season is what's on hand now plus everything sold so far.
    const seasonToDate = (unitFactor, discountFactor) =>
      withStock(
        closedWeeksFlow(Math.round(seasonUnits * unitFactor), promoDiscount * discountFactor),
        onHand + Math.round(seasonUnits * unitFactor),
      );

    const plan = {
      finalized: withStock(finalized, earlier?.finalized ?? onHand),
      recommended: withStock(flow('recommended'), earlier?.recommended ?? onHand),
    };
    carried.set(pcd.strategy, {
      onHand,
      price,
      finalized: plan.finalized.eopUnits,
      recommended: plan.recommended.eopUnits,
    });

    return {
      ...pcd,
      id: `${pcd.strategy}-pcd${pcd.pcd}`,
      values: {
        ...plan,
        actual: seasonToDate(1, 1),
        lastWeek: withStock(closedWeeksFlow(lastWeekUnits, promoDiscount), onHand + lastWeekUnits),
        // Plans for the same closed weeks, so till-date plan vs actual can be compared.
        recommendedTillDate: seasonToDate(1 + 0.05 * Math.sin(i * 1.3), 1 + 0.12 * Math.cos(i * 0.9)),
        finalizedTillDate: seasonToDate(1 + 0.03 * Math.cos(i * 1.1), 1 + 0.08 * Math.sin(i * 1.7)),
      },
    };
  });
}

const ROWS = buildRows();

// ---------- Aggregation ----------

const PLAN_SERIES = new Set(SERIES);
const total = (rows, read) => rows.reduce((sum, r) => sum + read(r), 0);

/**
 * Sales and margin add up across PCDs; stock does not. Each strategy counts its stock once:
 * plans run from the first PCD's opening to the last PCD's closing, and to-date figures from
 * today's stock on hand plus everything sold.
 */
function sumValues(rows, series) {
  const strategies = new Map();
  rows.forEach((r) => strategies.set(r.strategy, [...(strategies.get(r.strategy) ?? []), r]));
  const stock = [...strategies.values()].map((pcds) => {
    const first = pcds[0].values[series];
    const last = pcds.at(-1).values[series];
    return Object.fromEntries(
      ['Units', 'Cost', 'Retail'].flatMap((kind) => {
        const [bop, eop] = [`bop${kind}`, `eop${kind}`];
        if (PLAN_SERIES.has(series)) return [[bop, first[bop]], [eop, last[eop]]];
        const sold = total(pcds, (r) => r.values[series][bop] - r.values[series][eop]);
        return [[bop, first[eop] + sold], [eop, first[eop]]];
      }),
    );
  });
  return Object.fromEntries([
    ...FLOW_MEASURES.map((m) => [m, total(rows, (r) => r.values[series][m])]),
    ...STOCK_MEASURES.map((m) => [m, total(stock, (v) => v[m])]),
  ]);
}

const ratio = (num, den, factor = 1) => (den ? (num / den) * factor : 0);

/** Ratio KPIs, always computed from summed measures (never averaged). */
export function deriveKpis(v) {
  return {
    ...v,
    gmPct: ratio(v.gm, v.revenue, 100),
    aur: ratio(v.revenue, v.units),
    aum: ratio(v.markdown, v.units),
    markdownPct: ratio(v.markdown, v.revenue, 100),
    avgDiscount: ratio(v.markdown, v.revenue + v.markdown, 100),
    sellThrough: ratio(v.units, v.bopUnits, 100),
  };
}

/** Totals per series for the strategy KPI cards. */
export function getStrategyKpiTotals() {
  return {
    finalized: deriveKpis(sumValues(ROWS, 'finalized')),
    recommended: deriveKpis(sumValues(ROWS, 'recommended')),
    actual: deriveKpis(sumValues(ROWS, 'actual')),
  };
}

const toTime = (iso) => Date.parse(`${iso}T00:00:00Z`);
const daysFromAsOf = (iso) => Math.round((toTime(iso) - toTime(AS_OF)) / DAY_MS);

// Which row series feeds each chart line in the closed weeks (FW44–FW50).
const CLOSED_WEEK_SERIES = { finalized: 'finalizedTillDate', recommended: 'recommendedTillDate', actual: 'actual' };

/**
 * Weekly flow measures from FW44 2026: closed weeks carry season-to-date plans and actuals,
 * later weeks carry each PCD's plan spread over the days it is live. Actuals stop at AS_OF.
 */
export function getStrategyWeeklyMeasures(weekCount) {
  const periodStart = toTime(FISCAL_PERIOD_START);
  const result = Object.fromEntries(
    FLOW_MEASURES.map((m) => [
      m,
      Object.fromEntries(Object.keys(CLOSED_WEEK_SERIES).map((s) => [s, Array(weekCount).fill(0)])),
    ]),
  );

  ROWS.forEach((row) => {
    CLOSED_WEEK_WEIGHTS.forEach((weight, week) => {
      if (week >= weekCount) return;
      FLOW_MEASURES.forEach((m) =>
        Object.entries(CLOSED_WEEK_SERIES).forEach(([s, source]) => {
          result[m][s][week] += row.values[source][m] * weight;
        }),
      );
    });

    const startDay = (toTime(row.start) - periodStart) / DAY_MS;
    const endDay = (toTime(row.end) - periodStart) / DAY_MS;
    const days = endDay - startDay + 1;
    for (let day = startDay; day <= endDay; day++) {
      const week = Math.floor(day / 7);
      if (week < 0 || week >= weekCount) continue;
      FLOW_MEASURES.forEach((m) =>
        SERIES.forEach((s) => {
          result[m][s][week] += row.values[s][m] / days;
        }),
      );
    }
  });
  return result;
}

// ---------- Approval alerts ----------

const stageOf = (comboCounts) => APPROVAL_STAGES.find((s) => comboCounts[s.id] > 0)?.id ?? 'executed';

function alertCounts(rows) {
  const strategiesPendingInitial = new Set(rows.filter((r) => r.combos.initial > 0).map((r) => r.strategy));
  const sum = (key) => rows.reduce((total, r) => total + r.combos[key], 0);
  return {
    initial: strategiesPendingInitial.size,
    final: sum('final'),
    approved: sum('approved'),
    executed: sum('executed'),
  };
}

/** PCDs that are live or go live within the next `days` days. */
const dueWithin = (days) => (r) => daysFromAsOf(r.start) <= days && daysFromAsOf(r.end) >= 0;

export function getApprovalAlertTabs() {
  const smartStrategies = new Set(ROWS.filter((r) => r.smart).map((r) => r.strategy));
  return [
    { value: '7days', label: '7 Days', severity: 'error', counts: alertCounts(ROWS.filter(dueWithin(7))) },
    { value: 'automated', label: 'Automated Strategies', counts: alertCounts(ROWS.filter((r) => r.automated)) },
    { value: '14days', label: '14 Days', severity: 'warning', counts: alertCounts(ROWS.filter(dueWithin(14))) },
    {
      value: 'smart',
      label: 'Smart Alerts',
      smart: true,
      badge: smartStrategies.size,
      counts: alertCounts(ROWS.filter((r) => r.smart)),
    },
    { value: 'total', label: 'Total', counts: alertCounts(ROWS) },
  ];
}

// ---------- Strategies table ----------

const formatDate = (iso) => {
  const [y, m, d] = iso.split('-');
  return `${m}-${d}-${y}`;
};

const sumCombos = (rows) =>
  Object.fromEntries(APPROVAL_STAGES.map(({ id }) => [id, rows.reduce((sum, r) => sum + r.combos[id], 0)]));

/** Flattens grouped PCDs into one table row. */
function toTableRow(id, rows, { pcdLabel, products, stores }) {
  const starts = rows.map((r) => r.start).sort();
  const ends = rows.map((r) => r.end).sort();
  const approvers = [...new Set(rows.map((r) => r.approvedBy).filter(Boolean))];
  const comboCounts = sumCombos(rows);
  return {
    id,
    strategy: rows[0].strategy,
    pcd: pcdLabel,
    dateRange: `${formatDate(starts[0])} - ${formatDate(ends.at(-1))}`,
    createdBy: [...new Set(rows.map((r) => r.createdBy))].join(', '),
    approvedBy: approvers.length ? approvers.join(', ') : '-',
    criticality: rows[0].criticality,
    stage: stageOf(comboCounts),
    combos: comboCounts,
    products,
    stores,
    ia: deriveKpis(sumValues(rows, 'recommended')),
    fa: deriveKpis(sumValues(rows, 'finalized')),
    actual: deriveKpis(sumValues(rows, 'actual')),
    lw: deriveKpis(sumValues(rows, 'lastWeek')),
    iaTd: deriveKpis(sumValues(rows, 'recommendedTillDate')),
    faTd: deriveKpis(sumValues(rows, 'finalizedTillDate')),
  };
}

/**
 * Table rows for the current toolbar selections plus a matching total row.
 * `criticality` and `stages` are arrays of selected values (empty = all).
 */
export function getStrategyTable({ viewBy, criticality, stages }) {
  const filtered = ROWS.filter(
    (r) =>
      (!criticality.length || criticality.includes(r.criticality)) &&
      (!stages.length || stages.includes(stageOf(r.combos))),
  );

  let rows;
  if (viewBy === 'strategy') {
    const groups = new Map();
    filtered.forEach((r) => groups.set(r.strategy, [...(groups.get(r.strategy) ?? []), r]));
    rows = [...groups].map(([strategy, group]) =>
      toTableRow(strategy, group, {
        pcdLabel: group.map((r) => `PCD ${r.pcd}`).join(', '),
        products: Math.max(...group.map((r) => r.products)),
        stores: Math.max(...group.map((r) => r.stores)),
      }),
    );
  } else {
    rows = filtered.map((r) =>
      toTableRow(r.id, [r], { pcdLabel: `PCD ${r.pcd}`, products: r.products, stores: r.stores }),
    );
  }

  // A strategy's PCDs share its products, and stores are shared across strategies.
  const productsByStrategy = new Map();
  filtered.forEach((r) => productsByStrategy.set(r.strategy, Math.max(productsByStrategy.get(r.strategy) ?? 0, r.products)));

  const total = filtered.length
    ? {
        ...toTableRow('total', filtered, {
          pcdLabel: '',
          products: [...productsByStrategy.values()].reduce((a, b) => a + b, 0),
          stores: Math.max(...filtered.map((r) => r.stores)),
        }),
        strategy: 'Total',
        createdBy: '',
        approvedBy: '',
        isTotal: true,
      }
    : null;

  return { rows, total };
}

/**
 * A plain-language snapshot of one live strategy, for the "strategy you're adding to" overview in
 * the agentic Add-Stores flow: who owns it, where it is in approval, its current scope and the
 * finalized plan's headline numbers. Reads the same ROWS as the Strategies table, so they agree.
 */
export function getStrategyOverview(strategy) {
  const rows = ROWS.filter((r) => r.strategy === strategy);
  if (!rows.length) return null;
  const starts = rows.map((r) => r.start).sort();
  const ends = rows.map((r) => r.end).sort();
  const comboCounts = sumCombos(rows);
  const stage = APPROVAL_STAGES.find((s) => s.id === stageOf(comboCounts));
  const next = getNextPcdStart(strategy);
  return {
    strategy,
    createdBy: [...new Set(rows.map((r) => r.createdBy))].join(', '),
    criticality: rows[0].criticality,
    stage: stage?.label ?? '—',
    stageId: stage?.id ?? null,
    products: Math.max(...rows.map((r) => r.products)),
    stores: Math.max(...rows.map((r) => r.stores)),
    pcds: rows.length,
    dateRange: `${shortDate(starts[0])} \u2013 ${shortDate(ends.at(-1))}`,
    nextPcd: next ? shortDate(next) : null,
    fa: deriveKpis(sumValues(rows, 'finalized')),
  };
}

/** Start date of a live strategy's next price change after AS_OF, or null. */
export function getNextPcdStart(strategy) {
  return PCDS.filter((p) => p.strategy === strategy && daysFromAsOf(p.start) > 0)
    .map((p) => p.start)
    .sort()[0] ?? null;
}

/** PCDs whose price change goes live within `days` days of AS_OF, soonest first. */
export function getUpcomingPcds(days) {
  return ROWS.filter((r) => daysFromAsOf(r.start) >= 0 && daysFromAsOf(r.start) <= days)
    .sort((a, b) => a.start.localeCompare(b.start))
    .map((r) => {
      const stage = APPROVAL_STAGES.find((s) => s.id === stageOf(r.combos));
      return { id: r.id, strategy: r.strategy, pcd: r.pcd, start: formatDate(r.start), stage, combos: r.combos[stage.id] };
    });
}

export const STRATEGY_PERIOD_LABEL = '11-01-2026 - 03-31-2027';
