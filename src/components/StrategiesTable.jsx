import { useMemo, useRef, useState } from 'react';
import { Badge } from 'impact-ui/Badge';
import { Button } from 'impact-ui/Button';
import { Input } from 'impact-ui/Input';
import { Select } from 'impact-ui/Select';
import { TableV36 } from 'impact-ui/TableV36';
import useSelectState from '../hooks/useSelectState';
import {
  APPROVAL_STAGE_OPTIONS,
  APPROVAL_STAGES,
  CRITICALITY_OPTIONS,
  getStrategyTable,
  STRATEGY_PERIOD_LABEL,
  STRATEGY_VIEW_OPTIONS,
} from '../data/strategies';
import { CheckCircleIcon, CloseFullscreenIcon, HistoryIcon, OpenInFullIcon, OpenInNewIcon } from '../icons';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const integer = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

const FORMAT = {
  currency: (v) => usd.format(v),
  number: (v) => integer.format(v),
  percent: (v) => `${Math.round(v)}%`,
};

const valueAt = (data, path) => path.split('.').reduce((obj, key) => obj?.[key], data);

/**
 * A metric leaf column. Paths read from the row's KPI objects: `ia` / `fa` (finally approved)
 * plans for the markdown period, and `lw`, `actual`, `iaTd`, `faTd` for the closed weeks
 * of the season so far.
 */
const metric = (headerName, path, format, { tillDate = false } = {}) => ({
  headerName,
  colId: `${path}${tillDate ? '-td' : ''}-${headerName}`,
  valueGetter: (p) => valueAt(p.data, path),
  valueFormatter: (p) => FORMAT[format](p.value ?? 0),
  type: 'rightAligned',
  filter: 'agNumberColumnFilter',
  minWidth: 130,
  tillDate,
});

const tillDatePair = (field, format) => [
  metric('IA Reco Till Date', `iaTd.${field}`, format, { tillDate: true }),
  metric('Finally Approved Till Date', `faTd.${field}`, format, { tillDate: true }),
];

const planPair = (field, format, finalLabel = 'Finally Approved') => [
  metric('IA Reco', `ia.${field}`, format),
  metric(finalLabel, `fa.${field}`, format),
];

const fullGroup = (headerName, field, format) => ({
  headerName,
  children: [
    metric('LW', `lw.${field}`, format, { tillDate: true }),
    metric('Actual', `actual.${field}`, format, { tillDate: true }),
    ...planPair(field, format),
    ...tillDatePair(field, format),
  ],
});

const stockGroup = (headerName, field, format) => ({
  headerName,
  children: planPair(field, format, 'Finalized'),
});

function LinkCell({ value, data }) {
  if (data?.isTotal && typeof value === 'string') return <strong>{value}</strong>;
  return (
    <Button variant="url" size="small" className="strategy-link">
      {value}
    </Button>
  );
}

function AlertsCell({ data }) {
  if (data?.isTotal) return null;
  return (
    <span className="strategy-alerts">
      {APPROVAL_STAGES.filter((stage) => data.combos[stage.id] > 0).map((stage) => (
        <Badge
          key={stage.id}
          variant="stroke"
          size="small"
          isIcon
          icon={<CheckCircleIcon width={14} height={14} style={{ color: stage.color }} />}
          label={integer.format(data.combos[stage.id])}
          title={`${stage.label}: ${data.combos[stage.id]} ${stage.unit}`}
          onDelete={() => {}}
          deleteIcon={<OpenInNewIcon width={12} height={12} aria-label={`Open ${stage.label}`} />}
        />
      ))}
    </span>
  );
}

function buildColumns(showTillDate) {
  const columns = [
    { headerName: 'Strategy Name', field: 'strategy', minWidth: 230, cellRenderer: LinkCell, filter: 'agTextColumnFilter' },
    { headerName: 'PCD Number', field: 'pcd', minWidth: 130, filter: 'agTextColumnFilter' },
    { headerName: 'Alerts', colId: 'alerts', minWidth: 180, cellRenderer: AlertsCell, sortable: false },
    { headerName: 'Date Range', field: 'dateRange', minWidth: 230 },
    { headerName: 'Created By', field: 'createdBy', minWidth: 150, filter: 'agTextColumnFilter' },
    { headerName: 'Approved By', field: 'approvedBy', minWidth: 150, filter: 'agTextColumnFilter' },
    { headerName: 'Product Count', field: 'products', minWidth: 140, type: 'rightAligned', cellRenderer: LinkCell },
    { headerName: 'Store Count', field: 'stores', minWidth: 130, type: 'rightAligned', cellRenderer: LinkCell },
    { headerName: 'Clearance Discount %', children: tillDatePair('avgDiscount', 'percent') },
    { headerName: 'Gross Margin', children: tillDatePair('gm', 'currency') },
    { headerName: 'Sales Units', children: tillDatePair('units', 'number') },
    fullGroup('Net Sales', 'revenue', 'currency'),
    {
      headerName: 'Sell Through %',
      children: [...planPair('sellThrough', 'percent'), ...tillDatePair('sellThrough', 'percent')],
    },
    {
      headerName: 'Markdown %',
      children: [...planPair('markdownPct', 'percent'), ...tillDatePair('markdownPct', 'percent')],
    },
    {
      headerName: 'Inventory',
      // LW is stock at the start of last week; Actual is on hand now.
      children: [
        metric('LW', 'lw.bopUnits', 'number', { tillDate: true }),
        metric('Actual', 'actual.eopUnits', 'number', { tillDate: true }),
        ...planPair('eopUnits', 'number'),
      ],
    },
    fullGroup('AUM $', 'aum', 'currency'),
    fullGroup('AUR $', 'aur', 'currency'),
    stockGroup('BOP Inventory Units', 'bopUnits', 'number'),
    stockGroup('BOP Inventory At Cost', 'bopCost', 'currency'),
    stockGroup('BOP Inventory At Retail', 'bopRetail', 'currency'),
    stockGroup('EOP Inventory Units', 'eopUnits', 'number'),
    stockGroup('EOP Inventory At Cost', 'eopCost', 'currency'),
    stockGroup('EOP Inventory At Retail', 'eopRetail', 'currency'),
  ];

  if (showTillDate) return columns;
  return columns
    .map((col) => (col.children ? { ...col, children: col.children.filter((c) => !c.tillDate) } : col))
    .filter((col) => !col.children || col.children.length > 0);
}

const csvName = () => `strategies-${STRATEGY_PERIOD_LABEL.replace(/\s+/g, '')}.csv`;

export default function StrategiesTable() {
  const criticality = useSelectState(CRITICALITY_OPTIONS, []);
  const approvalStage = useSelectState(APPROVAL_STAGE_OPTIONS, []);
  const viewBy = useSelectState(STRATEGY_VIEW_OPTIONS);
  const [showTillDate, setShowTillDate] = useState(true);
  const [showFloatingFilters, setShowFloatingFilters] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState(false);
  const gridApi = useRef(null);

  const { rows, total } = useMemo(
    () =>
      getStrategyTable({
        viewBy: viewBy.selectedOptions.value,
        criticality: (criticality.selectedOptions ?? []).map((o) => o.value),
        stages: (approvalStage.selectedOptions ?? []).map((o) => o.value),
      }),
    [viewBy.selectedOptions, criticality.selectedOptions, approvalStage.selectedOptions],
  );

  const columnDefs = useMemo(() => buildColumns(showTillDate), [showTillDate]);
  const defaultColDef = useMemo(
    () => ({ sortable: true, resizable: true, floatingFilter: showFloatingFilters }),
    [showFloatingFilters],
  );

  const topLeftOptions = (
    <div className="strategies-toolbar">
      <Badge variant="subtle" label={STRATEGY_PERIOD_LABEL} />
      <Select
        {...criticality}
        isMulti
        placeholder="Select.."
        label="Criticality"
        labelOrientation="left"
        width="140px"
        minWidth="140px"
      />
      <Select
        {...approvalStage}
        isMulti
        placeholder="Select.."
        label="Approval Stage"
        labelOrientation="left"
        width="140px"
        minWidth="140px"
      />
      <Select {...viewBy} label="View By" labelOrientation="left" width="120px" minWidth="120px" />
    </div>
  );

  const topRightOptions = (
    <div className="strategies-actions">
      {searchOpen && (
        <Input
          id="strategy-search"
          placeholder="Search strategies"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          autoFocus
        />
      )}
      <Button
        variant="secondary"
        data-icon="contentual-filter"
        data-type="table-icon"
        aria-label={showFloatingFilters ? 'Hide column filters' : 'Show column filters'}
        aria-pressed={showFloatingFilters}
        onClick={() => setShowFloatingFilters((v) => !v)}
      />
      <Button
        variant="secondary"
        data-icon="table-search"
        data-type="table-icon"
        aria-label="Search"
        aria-pressed={searchOpen}
        onClick={() => {
          setSearchOpen((open) => !open);
          setSearch('');
        }}
      />
      <Button
        variant="secondary"
        data-icon="download"
        data-type="table-icon"
        aria-label="Download"
        onClick={() => gridApi.current?.exportDataAsCsv({ fileName: csvName() })}
      />
      <Button
        variant={showTillDate ? 'primary' : 'secondary'}
        icon={<HistoryIcon width={18} height={18} />}
        aria-label={showTillDate ? 'Hide till-date columns' : 'Show till-date columns'}
        aria-pressed={showTillDate}
        onClick={() => setShowTillDate((v) => !v)}
      />
      <Button
        variant="secondary"
        icon={expanded ? <CloseFullscreenIcon width={16} height={16} /> : <OpenInFullIcon width={16} height={16} />}
        aria-label={expanded ? 'Collapse table' : 'Expand table'}
        onClick={() => setExpanded((v) => !v)}
      />
    </div>
  );

  return (
    <section className={`strategies-section${expanded ? ' strategies-section--expanded' : ''}`}>
      <TableV36
        tableHeader="Strategies"
        topLeftOptions={topLeftOptions}
        topRightOptions={topRightOptions}
        isChatEnabled
        isCommentFeatureEnabled
        columnDefs={columnDefs}
        defaultColDef={defaultColDef}
        rowData={rows}
        pinnedBottomRowData={total ? [total] : []}
        getRowId={(p) => p.data.id}
        getRowClass={(p) => (p.node.rowPinned ? 'strategies-total-row' : undefined)}
        rowSelection={{ mode: 'multiRow' }}
        quickFilterText={search}
        height={expanded ? 'calc(100vh - 140px)' : '660px'}
        rowHeight="comfort"
        onGridReady={(p) => {
          gridApi.current = p.api;
        }}
      />
    </section>
  );
}
