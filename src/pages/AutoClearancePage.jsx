import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge } from 'impact-ui/Badge';
import { Breadcrumbs } from 'impact-ui/Breadcrumbs';
import { Button } from 'impact-ui/Button';
import { Card } from 'impact-ui/Card';
import { FiltersStrip } from 'impact-ui/FiltersStrip';
import { Input } from 'impact-ui/Input';
import { Panel } from 'impact-ui/Panel';
import { TableV36 } from 'impact-ui/TableV36';
import { Tooltip } from 'impact-ui/Tooltip';
import { MultiSelect } from '../components/alertCopilot/FollowUps';
import { FOCUS, peekFor } from '../components/clearance/insights';
import { useIris } from '../components/irisContext';
import MarkSmartShell from '../components/MarkSmartShell';
import { configsIn, formatDate, formatUnits, scan, sumMoney, sumUnits } from '../data/autoClearance/engine';
import { CLUSTERS, DIVISIONS } from '../data/autoClearance/seed';
import { clearanceActions, useClearanceStore } from '../data/autoClearance/store';
import { AnalyticsIcon, ChevronRightIcon, ClockIcon, ShieldOutlineIcon, SparkleIcon } from '../icons';

const SIGNALS = [
  { kind: 'late', Icon: ClockIcon },
  { kind: 'near', Icon: AnalyticsIcon },
  { kind: 'gaps', Icon: ShieldOutlineIcon },
];
const TONE_BADGES = { late: 'error', near: 'warning', pending: 'info', ok: 'success', idle: 'info' };

const orDash = (p) => p.value ?? '-';
const percent = (p) => (p.value == null ? '-' : `${p.value}%`);

/** Business facts for one setup, shown beside the row, with the way into Iris when there is a decision to make. */
function Peek({ data, peek, onAsk }) {
  return (
    <div className="clearance-peek">
      <header>
        <strong>{data.name}</strong>
        <span>{peek.scope}</span>
        <Badge label={peek.status.text} color={TONE_BADGES[peek.status.tone]} variant="subtle" size="small" />
      </header>
      <dl>
        {peek.facts.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {peek.classes.length > 0 && (
        <ul>
          {peek.classes.map((c) => (
            <li key={c.id}>
              <span>{c.name}</span>
              <span className={c.late ? 'is-late' : undefined}>{c.note}</span>
            </li>
          ))}
        </ul>
      )}
      <p>{peek.headline}</p>
      {peek.needsIris && (
        <Button variant="primary" size="small" icon={<SparkleIcon width={14} height={14} />} onClick={onAsk}>
          Move to Ask IRIS
        </Button>
      )}
    </div>
  );
}

function NameCell({ data, context }) {
  const [open, setOpen] = useState(false);
  const peek = context.peeks[data.id];
  if (!peek) return data.name;
  const ask = () => {
    setOpen(false);
    context.ask(data.id);
  };
  return (
    <Tooltip
      variant="secondary"
      orientation="right-start"
      open={open}
      onOpen={() => setOpen(true)}
      onClose={() => setOpen(false)}
      enterDelay={300}
      enterNextDelay={300}
      leaveDelay={120}
      title={<Peek data={data} peek={peek} onAsk={ask} />}
    >
      <span className="clearance-name">
        <Button variant="url" size="small" onClick={() => setOpen(true)}>
          {data.name}
        </Button>
        <Badge label={`v${data.version}`} color="info" variant="stroke" size="small" />
        {peek.needsIris && (
          <span className="clearance-ask">
            <Button
              variant="tertiary"
              size="small"
              icon={<SparkleIcon width={14} height={14} />}
              aria-label={`Ask Iris about ${data.name}`}
              onClick={ask}
            />
          </span>
        )}
      </span>
    </Tooltip>
  );
}

const col = (headerName, field, minWidth, rest = {}) => ({ headerName, field, minWidth, width: minWidth, ...rest });
const numeric = { type: 'rightAligned', filter: 'agNumberColumnFilter' };
const COLUMNS = [
  col('Auto Clearance Name', 'name', 430, { pinned: 'left', cellRenderer: NameCell }),
  col('Description', 'description', 170, { valueFormatter: (p) => p.value || '-', tooltipField: 'description' }),
  col('Duration (Weeks)', 'weeks', 120, numeric),
  col('PCD Configuration', 'pcd', 160, { valueFormatter: orDash }),
  col('Target Sell-through (ST %)', 'targetSt', 150, { ...numeric, valueFormatter: percent }),
  col('Target Sales Margin %', 'targetGm', 140, { ...numeric, valueFormatter: percent }),
  col('Product Recommendation Level', 'productMd', 200),
  col('Store Recommendation Level', 'storeMd', 200),
  col('Trigger Level : Products', 'triggerProducts', 170, { valueGetter: (p) => p.data.groups[0].productLevels.join(', ') }),
  col('Trigger Level : Stores', 'triggerStores', 160, { valueGetter: (p) => p.data.groups[0].storeLevels.join(', ') }),
  col('Created By', 'createdBy', 120, { valueFormatter: orDash }),
  col('Created On', 'createdOn', 120, { valueFormatter: (p) => formatDate(p.value) }),
  col('Modified By', 'modifiedBy', 120, { valueFormatter: orDash }),
  col('Modified On', 'modifiedOn', 120, { valueFormatter: (p) => formatDate(p.value) }),
  ...[
    ['Min Discount', 'minDiscount', percent],
    ['Max Discount', 'maxDiscount', percent],
    ['Min Step Size', 'minStep', percent],
    ['Max Step Size', 'maxStep', percent],
    ['Min Markdowns', 'minMarkdowns', orDash],
    ['Max Markdowns', 'maxMarkdowns', orDash],
  ].map(([headerName, key, valueFormatter]) =>
    col(headerName, key, 125, { ...numeric, valueGetter: (p) => p.data.guardrails[key], valueFormatter }),
  ),
];

function FiltersPanel({ open, filters, onClose }) {
  const [draft, setDraft] = useState(filters);
  return (
    <Panel
      open={open}
      onClose={onClose}
      title="All Filters"
      size="medium"
      primaryButtonLabel="Apply"
      secondaryButtonLabel="Cancel"
      onPrimaryButtonClick={() => {
        // Everything selected and nothing selected both mean "no restriction".
        const all = (values, options) => (values.length === options.length ? [] : values);
        clearanceActions.setFilters({ clusters: all(draft.clusters, CLUSTERS), divisions: all(draft.divisions, DIVISIONS) });
        onClose();
      }}
      onSecondaryButtonClick={onClose}
      primaryButtonProps={{ disabled: !draft.clusters.length || !draft.divisions.length }}
    >
      <div className="clearance-filters">
        <MultiSelect
          isRequired
          label="Division"
          width="320px"
          placeholder="Select.."
          values={DIVISIONS}
          value={draft.divisions}
          onChange={(divisions) => setDraft((d) => ({ ...d, divisions }))}
        />
        <MultiSelect
          isRequired
          label="Country"
          width="320px"
          placeholder="Select.."
          values={CLUSTERS}
          value={draft.clusters}
          onChange={(clusters) => setDraft((d) => ({ ...d, clusters }))}
        />
      </div>
    </Panel>
  );
}

export default function AutoClearancePage() {
  return (
    <MarkSmartShell activeRoute="auto-clearance" irisMode="clearance">
      <AutoClearanceContent />
    </MarkSmartShell>
  );
}

function AutoClearanceContent() {
  const navigate = useNavigate();
  const { openIris } = useIris();
  const store = useClearanceStore();
  const { filters, highlightId, focusRequest } = store;
  const [showFilters, setShowFilters] = useState(true);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const table = useRef(null);
  const gridApi = useRef(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [columnFilters, setColumnFilters] = useState(false);

  const rows = configsIn(store);
  const found = scan(store);
  const shownFilters = {
    clusters: filters.clusters.length ? filters.clusters : CLUSTERS,
    divisions: filters.divisions.length ? filters.divisions : DIVISIONS,
  };

  const peeks = Object.fromEntries(rows.map((c) => [c.id, peekFor(store, c)]));
  const peekKey = JSON.stringify(peeks);
  const context = useMemo(
    () => ({
      peeks: JSON.parse(peekKey),
      ask: (id) => {
        clearanceActions.select(id);
        openIris('clearance', { type: 'config', configId: id });
      },
    }),
    [peekKey, openIris],
  );
  const defaultColDef = useMemo(
    () => ({
      sortable: true,
      resizable: true,
      wrapHeaderText: true,
      autoHeaderHeight: true,
      filter: 'agTextColumnFilter',
      floatingFilter: columnFilters,
    }),
    [columnFilters],
  );
  const rowClassRules = useMemo(() => ({ 'alert-row--new': (p) => p.data?.id === highlightId }), [highlightId]);

  useEffect(() => {
    if (!focusRequest) return undefined;
    const timer = setTimeout(() => table.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 300);
    return () => clearTimeout(timer);
  }, [focusRequest]);

  return (
    <div className="dd-page clearance-page">
      <div className="dd-toolbar">
        <Breadcrumbs list={[{ label: 'Home', onClick: () => navigate('/home') }, { label: 'Auto-clearance Configuration' }]} />
        <div className="dd-toolbar-actions">
          <Button variant="tertiary" size="medium" onClick={() => setShowFilters((v) => !v)}>
            {showFilters ? 'Hide Filters' : 'Show Filters'}
          </Button>
        </div>
      </div>

      {showFilters && (
        <div className="dd-filters clearance-filter-strip">
          <FiltersStrip
            filterDropDownLabel="Filters Applied"
            filterButtonLabel="All Filters"
            filterButtonClick={() => setFiltersOpen(true)}
            filterTags={[
              { id: 'division', label: 'Division', required: true, values: shownFilters.divisions.map((label) => ({ label })) },
              { id: 'cluster', label: 'Country', required: true, values: shownFilters.clusters.map((label) => ({ label })) },
            ]}
          />
        </div>
      )}

      <div className="alerts-body">
        <div className="alert-summaries clearance-signals">
          {SIGNALS.map(({ kind, Icon }) => {
            const items = found[kind];
            return (
              <Card
                key={kind}
                className="clearance-signal"
                padding="12px 16px"
                minHeight="auto"
                clickable
                onClick={() => openIris('clearance', { type: 'scan', kind })}
              >
                <span className="clearance-signal-icon">
                  <Icon width={18} height={18} />
                </span>
                <span className="clearance-signal-body">
                  <span className="clearance-signal-label">{FOCUS[kind].label}</span>
                  <span className="clearance-signal-meta">
                    {items.length
                      ? `${items.length} ${items.length === 1 ? 'class' : 'classes'} · ${formatUnits(sumUnits(items))} units`
                      : 'Nothing right now'}
                  </span>
                </span>
                {items.length > 0 && <strong className="clearance-signal-value">{sumMoney(items)}</strong>}
                <ChevronRightIcon className="clearance-signal-go" width={18} height={18} />
              </Card>
            );
          })}
        </div>

        <section ref={table} className="alerts-table">
          <TableV36
            key={`${rows.map((r) => `${r.id}.${r.version}`).join()}-${peekKey}-${highlightId}`}
            tableHeader="Auto-clearance Configuration List"
            topLeftOptions={<Badge label={String(rows.length)} color="info" variant="stroke" size="small" />}
            topRightOptions={
              <div className="alerts-table-actions">
                {searchOpen && (
                  <Input
                    id="clearance-search"
                    placeholder="Search setups"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    autoFocus
                  />
                )}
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
                  data-icon="contentual-filter"
                  data-type="table-icon"
                  aria-label={columnFilters ? 'Hide column filters' : 'Show column filters'}
                  aria-pressed={columnFilters}
                  onClick={() => setColumnFilters((v) => !v)}
                />
                <Button
                  variant="secondary"
                  data-icon="download"
                  data-type="table-icon"
                  aria-label="Download"
                  onClick={() => gridApi.current?.exportDataAsCsv({ fileName: 'auto-clearance-setups.csv' })}
                />
                <Button variant="primary" size="medium" onClick={() => openIris('clearance', { type: 'create' })}>
                  Create New Auto Clearance Setup
                </Button>
              </div>
            }
            columnDefs={COLUMNS}
            defaultColDef={defaultColDef}
            quickFilterText={search}
            onGridReady={(p) => {
              gridApi.current = p.api;
            }}
            rowData={rows}
            getRowId={(p) => p.data.id}
            context={context}
            rowClassRules={rowClassRules}
            rowSelection={{ mode: 'multiRow' }}
            selectionColumnDef={{ pinned: 'left' }}
            height="520px"
            emptyStateText="No setups match these filters"
          />
        </section>
      </div>

      {filtersOpen && <FiltersPanel open filters={shownFilters} onClose={() => setFiltersOpen(false)} />}
    </div>
  );
}
