import { getStrategyKpiTotals, getStrategyWeeklyMeasures } from './strategies';

// Mock data for the Decision Dashboard. Weekly measures are the single source of truth:
// chart periods (week/month/quarter) and the KPI card totals are all aggregated from them,
// and ratio KPIs (GM %, AUR, ...) are computed from summed measures so every view agrees.

export const VIEW_BY_OPTIONS = [
  { label: 'Weekly', value: 'week' },
  { label: 'Monthly', value: 'month' },
  { label: 'Quarterly', value: 'quarter' },
];

/** Fiscal weeks starting FW44 2026 (fiscal 2026 has 53 weeks). */
function fiscalWeeks(count) {
  const weeks = [];
  let week = 44;
  let year = 2026;
  for (let i = 0; i < count; i++) {
    weeks.push({ week, year });
    week += 1;
    if (year === 2026 && week > 53) {
      week = 1;
      year = 2027;
    }
  }
  return weeks;
}

function periodLabel({ week, year }, view) {
  if (view === 'total') return 'Total';
  if (view === 'week') return `FW${week} ${year}`;
  if (view === 'month') {
    const month = year === 2026 ? (week <= 47 ? 11 : 12) : week <= 4 ? 1 : week <= 8 ? 2 : 3;
    return `FM${month} ${year}`;
  }
  return year === 2026 ? 'FQ4 2026' : 'FQ1 2027';
}

/** Groups weekly values by period; `avg` ignores zero weeks (no activity). */
function aggregate(weeks, values, view, method) {
  const groups = new Map();
  weeks.forEach((w, i) => {
    const key = periodLabel(w, view);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(values[i]);
  });
  const categories = [...groups.keys()];
  const data = [...groups.values()].map((vals) => {
    if (method === 'sum') return vals.reduce((a, b) => a + b, 0);
    const active = vals.filter((v) => v !== 0);
    return active.length ? active.reduce((a, b) => a + b, 0) / active.length : 0;
  });
  return { categories, data };
}

/** A KPI is either a measure (summed or averaged) or a ratio of two summed measures. */
function kpiSeries(measures, kpi, seriesKey, weeks, view) {
  if (kpi.ratio) {
    const [num, den, factor] = kpi.ratio;
    const n = aggregate(weeks, measures[num][seriesKey], view, 'sum');
    const d = aggregate(weeks, measures[den][seriesKey], view, 'sum');
    return { categories: n.categories, data: n.data.map((v, i) => (d.data[i] ? (v / d.data[i]) * factor : 0)) };
  }
  return aggregate(weeks, measures[kpi.measure][seriesKey], view, kpi.agg ?? 'sum');
}

const kpiTotal = (measures, kpi, seriesKey, weeks) => kpiSeries(measures, kpi, seriesKey, weeks, 'total').data[0];

/** Small deterministic wobble so flat lines look like real data. */
const wobble = (i, seed) => 1 + 0.012 * Math.sin(i * 1.7 + seed);

const usdCompact = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
});
const numberCompact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

export const FORMATTERS = {
  currency: (v) => usdCompact.format(v),
  number: (v) => numberCompact.format(v),
  percent: (v) => `${v.toFixed(1)}%`,
};

// ---------- KPI Overview (strategy outcomes) ----------

const KPI_WEEKS = fiscalWeeks(16); // FW44 2026 – FW6 2027

const KPI_MEASURES = getStrategyWeeklyMeasures(KPI_WEEKS.length);

const KPI_OVERVIEW_KPIS = {
  gm: { label: 'GM $', format: 'currency', measure: 'gm' },
  revenue: { label: 'Revenue', format: 'currency', measure: 'revenue' },
  units: { label: 'Sales Unit', format: 'number', measure: 'units' },
  gmPct: { label: 'GM %', format: 'percent', ratio: ['gm', 'revenue', 100] },
  aum: { label: 'AUM $', format: 'currency', ratio: ['markdown', 'units', 1] },
};

// ---------- Total Business Report ----------

const TBR_WEEKS = fiscalWeeks(23); // FW44 2026 – FW13 2027
const lastTbr = TBR_WEEKS.length - 1;
const tbrShape = (first, mid, last, seed) =>
  TBR_WEEKS.map((_, i) => (i === 0 ? first : i === lastTbr ? last : mid * wobble(i, seed)));

// FW44–FW50 have closed as of AS_OF; actuals exist only for those weeks.
const CLOSED_WEEKS = 7;
const actualsFrom = (forecast, ratio, seed) =>
  forecast.map((v, i) => (i < CLOSED_WEEKS ? v * ratio * wobble(i, seed) : 0));

const TBR_FORECAST_MARGIN = tbrShape(2.3e9, 17.0e9, 7.2e9, 1);
const TBR_FORECAST_AUM = tbrShape(17.2, 18.6, 18.0, 7);

const TBR_MARGIN = {
  actual: actualsFrom(TBR_FORECAST_MARGIN, 0.97, 4),
  forecasted: TBR_FORECAST_MARGIN,
  planned: tbrShape(2.5e9, 17.9e9, 7.5e9, 2),
  ly: tbrShape(0.2e9, 0.86e9, 0.35e9, 3),
};

// Revenue per dollar of margin; LY ran at a higher margin rate.
const REVENUE_PER_MARGIN = { actual: 2.113, forecasted: 2.113, planned: 2.113, ly: 1.797 };
const MARGIN_PER_UNIT = 140;

const mapSeries = (fn) => Object.fromEntries(Object.entries(TBR_MARGIN).map(([key, values]) => [key, fn(values, key)]));

const TBR_MEASURES = {
  margin: TBR_MARGIN,
  revenue: mapSeries((values, key) => values.map((v) => v * REVENUE_PER_MARGIN[key])),
  units: mapSeries((values) => values.map((v) => v / MARGIN_PER_UNIT)),
  aum: {
    actual: actualsFrom(TBR_FORECAST_AUM, 1.02, 5),
    forecasted: TBR_FORECAST_AUM,
    planned: tbrShape(17.8, 19.1, 18.4, 8),
    ly: tbrShape(15.9, 16.8, 16.2, 9),
  },
};

const TBR_KPIS = {
  margin: { label: 'Margin $', format: 'currency', measure: 'margin' },
  revenue: { label: 'Revenue', format: 'currency', measure: 'revenue' },
  units: { label: 'Sales Unit', format: 'number', measure: 'units' },
  marginPct: { label: 'Margin %', format: 'percent', ratio: ['margin', 'revenue', 100] },
  aum: { label: 'AUM $', format: 'currency', measure: 'aum', agg: 'avg' },
};

function buildChart(weeks, measures, kpi, seriesDefs, view) {
  let categories = [];
  const series = seriesDefs.map(({ key, name, color }) => {
    const result = kpiSeries(measures, kpi, key, weeks, view);
    categories = result.categories;
    // Periods that haven't happened yet have no actuals: leave a gap rather than plot zero.
    const data = key === 'actual' ? result.data.map((v) => v || null) : result.data;
    return { name, color, data, marker: { symbol: 'circle', radius: 4 } };
  });
  return { categories, series };
}

const toOptions = (kpis) => Object.entries(kpis).map(([value, { label }]) => ({ label, value }));

export const CHART_MODES = {
  kpiOverview: {
    title: 'KPI Overview',
    switchLabel: 'Switch to Total Business Report',
    switchTo: 'businessReport',
    showDownload: false,
    rotateLabels: false,
    kpiOptions: toOptions(KPI_OVERVIEW_KPIS),
    kpis: KPI_OVERVIEW_KPIS,
    getChart: (kpiKey, view) =>
      buildChart(
        KPI_WEEKS,
        KPI_MEASURES,
        KPI_OVERVIEW_KPIS[kpiKey],
        [
          { key: 'finalized', name: 'Finalized', color: '#8f6ddb' },
          { key: 'recommended', name: 'IA Recommended', color: '#6dcbd8' },
          { key: 'actual', name: 'Actual', color: '#2fa3e6' },
        ],
        view,
      ),
  },
  businessReport: {
    title: 'Total Business Report',
    switchLabel: 'Switch to KPI Overview',
    switchTo: 'kpiOverview',
    showDownload: true,
    rotateLabels: true,
    kpiOptions: toOptions(TBR_KPIS),
    kpis: TBR_KPIS,
    getChart: (kpiKey, view) =>
      buildChart(
        TBR_WEEKS,
        TBR_MEASURES,
        TBR_KPIS[kpiKey],
        [
          { key: 'actual', name: 'Actual', color: '#a993e0' },
          { key: 'forecasted', name: 'Forecasted', color: '#5b86c4' },
          { key: 'planned', name: 'Planned', color: '#64c2c8' },
          { key: 'ly', name: 'LY', color: '#f0a25c' },
        ],
        view,
      ),
  },
};

// ---------- KPI cards below the chart ----------

const usdFull = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const numberFull = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const usdCompact2 = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const numberCompact1 = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const CARD_FORMATTERS = {
  // Strategy cards show exact values.
  currencyFull: (v) => usdFull.format(v),
  numberFull: (v) => numberFull.format(v),
  percent0: (v) => `${Math.round(v)}%`,
  // Business cards show period totals in compact form.
  currencyCompact: (v) => (v === 0 ? '$0' : usdCompact2.format(v)),
  numberCompact: (v) => numberCompact1.format(v),
  percent1: (v) => `${v.toFixed(1)}%`,
};

const STRATEGY_METRICS = [
  { label: 'Finalized', key: 'finalized' },
  { label: 'IA', key: 'recommended' },
  { label: 'Actual', key: 'actual' },
];

// `field` is a key of deriveKpis() output in strategies.js.
const STRATEGY_CARDS = [
  { id: 'gm', label: 'GM $', icon: '💰', field: 'gm', format: 'currencyFull' },
  { id: 'revenue', label: 'Revenue', icon: '💵', field: 'revenue', format: 'currencyFull' },
  { id: 'units', label: 'Sales Units', icon: '📊', field: 'units', format: 'numberFull' },
  { id: 'gmPct', label: 'GM %', icon: '💹', field: 'gmPct', format: 'percent0' },
  { id: 'aur', label: 'AUR', icon: '🧾', field: 'aur', format: 'currencyFull' },
  { id: 'markdown', label: 'Markdown $', icon: '🏷️', field: 'markdown', format: 'currencyFull' },
  { id: 'avgDiscount', label: 'Avg. Discount', icon: '🔻', field: 'avgDiscount', format: 'percent0' },
  { id: 'bopUnits', label: 'BOP Inventory Units', icon: '📦', field: 'bopUnits', format: 'numberFull' },
  { id: 'bopCost', label: 'BOP Inventory At Cost', icon: '🪙', field: 'bopCost', format: 'currencyFull' },
  { id: 'bopRetail', label: 'BOP Inventory At Retail', icon: '🏬', field: 'bopRetail', format: 'currencyFull' },
  { id: 'eopUnits', label: 'EOP Inventory Units', icon: '📦', field: 'eopUnits', format: 'numberFull' },
  { id: 'eopCost', label: 'EOP Inventory At Cost', icon: '🪙', field: 'eopCost', format: 'currencyFull' },
  { id: 'eopRetail', label: 'EOP Inventory At Retail', icon: '🏬', field: 'eopRetail', format: 'currencyFull' },
];

const BUSINESS_METRICS = [
  { label: 'Forecasted', key: 'forecasted' },
  { label: 'Actual', key: 'actual' },
  { label: 'Last year', key: 'ly' },
  { label: 'Plan', key: 'planned' },
];

const BUSINESS_CARDS = [
  { id: 'units', label: 'Sales Units', icon: '📊', kpi: TBR_KPIS.units, format: 'numberCompact' },
  { id: 'revenue', label: 'Revenue', icon: '💵', kpi: TBR_KPIS.revenue, format: 'currencyCompact' },
  { id: 'margin', label: 'Margin $', icon: '💰', kpi: TBR_KPIS.margin, format: 'currencyCompact' },
  { id: 'marginPct', label: 'Margin %', icon: '💹', kpi: TBR_KPIS.marginPct, format: 'percent1' },
  { id: 'aum', label: 'AUM $', icon: '🏷️', kpi: TBR_KPIS.aum, format: 'currencyCompact' },
];

const withTotals = (cards, metrics, measures, weeks) =>
  cards.map(({ kpi, format, ...card }) => ({
    ...card,
    metrics: metrics.map(({ label, key }) => ({
      label,
      value: CARD_FORMATTERS[format](kpiTotal(measures, kpi, key, weeks)),
    })),
  }));

/** Period-total KPI cards matching the chart mode currently shown. */
export function getKpiCards(mode) {
  if (mode === 'businessReport') {
    return withTotals(BUSINESS_CARDS, BUSINESS_METRICS, TBR_MEASURES, TBR_WEEKS);
  }
  const totals = getStrategyKpiTotals();
  return STRATEGY_CARDS.map(({ field, format, ...card }) => ({
    ...card,
    metrics: STRATEGY_METRICS.map(({ label, key }) => ({
      label,
      value: CARD_FORMATTERS[format](totals[key][field]),
    })),
  }));
}

// ---------- Level Filters (download) ----------

export const LEVEL_GROUPS = [
  { id: 'product', label: 'Product Hierarchy', options: ['Brand', 'Division', 'Department', 'Category', 'CPID'] },
  { id: 'store', label: 'Store Hierarchy', options: ['Country', 'Channel'] },
  { id: 'time', label: 'Time Hierarchy', options: ['Week', 'Month', 'Quarter'], single: true },
];

export const DEFAULT_LEVELS = { product: ['Brand', 'Division'], store: ['Country'], time: ['Week'] };

const TIME_TO_VIEW = { Week: 'week', Month: 'month', Quarter: 'quarter' };

/** CSV of the Total Business Report for the chosen KPI, aggregated to the chosen levels. */
export function buildBusinessReportCsv(kpiKey, levels) {
  const view = TIME_TO_VIEW[levels.time[0]];
  const { categories, series } = CHART_MODES.businessReport.getChart(kpiKey, view);
  const levelColumns = [...levels.product, ...levels.store];
  const header = [...levelColumns, levels.time[0], ...series.map((s) => s.name)];
  const rows = categories.map((period, i) => [
    ...levelColumns.map(() => 'All'),
    period,
    ...series.map((s) => Math.round(s.data[i] * 100) / 100),
  ]);
  return [header, ...rows].map((row) => row.map((cell) => `"${cell}"`).join(',')).join('\n');
}
