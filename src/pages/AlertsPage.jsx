import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge } from 'impact-ui/Badge';
import { Breadcrumbs } from 'impact-ui/Breadcrumbs';
import { Button } from 'impact-ui/Button';
import { Card } from 'impact-ui/Card';
import { FiltersStrip } from 'impact-ui/FiltersStrip';
import { Prompt } from 'impact-ui/Prompt';
import { Switch } from 'impact-ui/Switch';
import { TableV36 } from 'impact-ui/TableV36';
import { Tabs } from 'impact-ui/Tabs';
import { Toast } from 'impact-ui/Toast';
import CreateAlertChooser from '../components/alerts/CreateAlertChooser';
import ManualAlertModal from '../components/alerts/ManualAlertModal';
import { useIris } from '../components/irisContext';
import MarkSmartShell from '../components/MarkSmartShell';
import { ALERT_SUMMARIES } from '../data/alerts';
import { alertActions, useAlertStore } from '../data/alertStore';
import {
  BellOutlineIcon,
  CheckCircleOutlineIcon,
  DeleteOutlineIcon,
  ErrorOutlineIcon,
  LockOutlineIcon,
  ShieldOutlineIcon,
} from '../icons';

const SUMMARY_ICONS = {
  all: { Icon: BellOutlineIcon, color: '#4f6bed', background: '#eef1fd' },
  active: { Icon: ShieldOutlineIcon, color: '#e5484d', background: '#fdeeee' },
  paused: { Icon: LockOutlineIcon, color: '#7b4fd6', background: '#f2edfb' },
  blocking: { Icon: CheckCircleOutlineIcon, color: '#1fa865', background: '#e8f6ee' },
  critical: { Icon: ErrorOutlineIcon, color: '#f07c3c', background: '#fdf0e8' },
};

const SEVERITY_COLORS = { Critical: 'error', High: 'warning', Medium: 'info', Low: 'success' };

const TABS = [
  { value: 'all', label: 'All Alerts', match: () => true },
  { value: 'triggered', label: 'Triggered Alerts', match: (a) => a.triggered },
];

function SeverityCell({ value }) {
  return <Badge label={value} color={SEVERITY_COLORS[value]} variant="subtle" size="small" />;
}

function StatusCell({ data }) {
  return (
    <Badge
      label={data.active ? 'On' : 'Off'}
      color={data.active ? 'success' : 'warning'}
      variant="stroke"
      size="small"
    />
  );
}

function ActiveCell({ data, context }) {
  return (
    <Switch
      value={data.active}
      onChange={(e) => context.setActive(data.id, e.target.checked)}
      aria-label={`${data.active ? 'Pause' : 'Activate'} ${data.name}`}
    />
  );
}

const COLUMNS = [
  { headerName: 'Alert ID', field: 'id', flex: 0.8, minWidth: 100 },
  { headerName: 'Alert name', field: 'name', flex: 3, minWidth: 260, tooltipField: 'name' },
  { headerName: 'Category', field: 'category', flex: 1, minWidth: 110 },
  { headerName: 'Severity', field: 'severity', flex: 0.8, minWidth: 90, cellRenderer: SeverityCell },
  { headerName: 'Scope', field: 'scope', flex: 0.7, minWidth: 80 },
  { headerName: 'Run timing', field: 'runTiming', flex: 1.1, minWidth: 130 },
  { headerName: 'Ownership', field: 'ownership', flex: 0.8, minWidth: 95 },
  {
    headerName: 'Status',
    colId: 'status',
    flex: 0.6,
    minWidth: 75,
    cellRenderer: StatusCell,
    valueGetter: (p) => (p.data.active ? 'On' : 'Off'),
  },
  { headerName: 'Active', colId: 'active', flex: 0.6, minWidth: 75, cellRenderer: ActiveCell, sortable: false },
];

function SummaryCard({ summary, count, selected, onSelect }) {
  const { Icon, color, background } = SUMMARY_ICONS[summary.id];
  return (
    <Card
      className={`alert-summary${selected ? ' alert-summary--selected' : ''}`}
      padding="10px 14px"
      minHeight="auto"
      clickable
      onClick={onSelect}
      aria-pressed={selected}
    >
      <span className="alert-summary-icon" style={{ color, background }}>
        <Icon width={14} height={14} />
      </span>
      <span className="alert-summary-label">{summary.label}</span>
      <span className="alert-summary-count">{count}</span>
    </Card>
  );
}

const TABLE_CONTEXT = { setActive: alertActions.setActive };
const ROW_CLASS_RULES = { 'alert-row--new': (p) => Boolean(p.data?.isNew) };

export default function AlertsPage() {
  return (
    <MarkSmartShell activeRoute="alerts">
      <AlertsContent />
    </MarkSmartShell>
  );
}

function AlertsContent() {
  const navigate = useNavigate();
  const { openIris } = useIris();
  const { alerts, wizardRequest, focusRequest } = useAlertStore();
  const [showFilters, setShowFilters] = useState(true);
  const [tab, setTab] = useState('all');
  const [summaryId, setSummaryId] = useState('all');
  const [selectedIds, setSelectedIds] = useState([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [chooserOpen, setChooserOpen] = useState(false);
  const [toast, setToast] = useState('');

  const tabAlerts = alerts.filter(TABS.find((t) => t.value === tab).match);
  const summary = ALERT_SUMMARIES.find((s) => s.id === summaryId);
  const rows = tabAlerts.filter(summary.match);
  const tableTitle = summaryId === 'all' ? TABS.find((t) => t.value === tab).label : summary.label;

  useEffect(() => {
    if (!focusRequest) return;
    setTab('all');
    setSummaryId('all');
    setSelectedIds([]);
    const timer = setTimeout(
      () => document.querySelector('.alerts-table')?.scrollIntoView({ block: 'center', behavior: 'smooth' }),
      300,
    );
    return () => clearTimeout(timer);
  }, [focusRequest]);

  const deleteSelected = () => {
    const count = selectedIds.length;
    alertActions.deleteAlerts(selectedIds);
    setSelectedIds([]);
    setConfirmDelete(false);
    setToast(`${count} alert${count === 1 ? '' : 's'} deleted`);
  };

  const chooseCreation = (method) => {
    setChooserOpen(false);
    if (method === 'iris') openIris('alerts');
    else alertActions.openWizard({});
  };

  const createManually = (fields) => {
    const alert = alertActions.createAlert(fields);
    alertActions.closeWizard();
    alertActions.focusAlert(alert.id);
    setToast(`${alert.id} created and activated`);
  };

  return (
    <>
      <div className="dd-page alerts-page">
        <div className="dd-toolbar">
          <Breadcrumbs list={[{ label: 'Home', onClick: () => navigate('/home') }, { label: 'Alerts' }]} />
          <div className="dd-toolbar-actions">
            <Button variant="tertiary" size="medium" onClick={() => setShowFilters((v) => !v)}>
              {showFilters ? 'Hide Filters' : 'Show Filters'}
            </Button>
          </div>
        </div>

        {showFilters && (
          <div className="dd-filters alerts-filters">
            <FiltersStrip filterDropDownLabel="Filters Applied" filterButtonLabel="All Filters" filterTags={[]} />
          </div>
        )}

        <div className="alerts-body">
          <div className="alerts-tabs">
            <Tabs
              value={tab}
              onChange={(_, value) => {
                setTab(value);
                setSummaryId('all');
                setSelectedIds([]);
              }}
              tabNames={TABS.map((t) => ({
                value: t.value,
                label: (
                  <span className="alerts-tab-label">
                    {t.label}
                    <Badge
                      label={String(alerts.filter(t.match).length)}
                      color={t.value === 'triggered' ? 'warning' : 'info'}
                      variant="subtle"
                      size="small"
                    />
                  </span>
                ),
              }))}
              tabPanels={TABS.map((t) => (
                <span key={t.value} />
              ))}
            />
          </div>

          <div className="alert-summaries">
            {ALERT_SUMMARIES.map((s) => (
              <SummaryCard
                key={s.id}
                summary={s}
                count={tabAlerts.filter(s.match).length}
                selected={s.id === summaryId}
                onSelect={() => {
                  setSummaryId(s.id);
                  setSelectedIds([]);
                }}
              />
            ))}
          </div>

          <section className="alerts-table">
            <TableV36
              key={`${tab}-${summaryId}-${alerts[0]?.id}`}
              tableHeader={tableTitle}
              topLeftOptions={<Badge label={String(rows.length)} color="info" variant="stroke" size="small" />}
              topRightOptions={
                <div className="alerts-table-actions">
                  {selectedIds.length > 0 ? (
                    <Button
                      variant="secondary"
                      data-type="table-icon"
                      icon={<DeleteOutlineIcon width={16} height={16} />}
                      aria-label={`Delete ${selectedIds.length} selected alerts`}
                      onClick={() => setConfirmDelete(true)}
                    />
                  ) : (
                    <>
                      <Button variant="secondary" size="medium">
                        Create from Template
                      </Button>
                      <Button variant="primary" size="medium" onClick={() => setChooserOpen(true)}>
                        Create Alert
                      </Button>
                    </>
                  )}
                </div>
              }
              onSelectionChanged={(e) => setSelectedIds(e.api.getSelectedRows().map((r) => r.id))}
              columnDefs={COLUMNS}
              defaultColDef={{ sortable: true, resizable: true }}
              rowData={rows}
              getRowId={(p) => p.data.id}
              context={TABLE_CONTEXT}
              rowClassRules={ROW_CLASS_RULES}
              rowSelection={{ mode: 'multiRow' }}
              rowHeight="compact"
              height="420px"
              emptyStateText="No alerts match this view"
            />
          </section>
        </div>
      </div>

      <Prompt
        variant="error"
        isOpen={confirmDelete}
        title={`Delete ${selectedIds.length} alert${selectedIds.length === 1 ? '' : 's'}?`}
        primaryButtonLabel="Delete"
        secondaryButtonLabel="Cancel"
        onPrimaryButtonClick={deleteSelected}
        onSecondaryButtonClick={() => setConfirmDelete(false)}
        handleClose={() => setConfirmDelete(false)}
      >
        Deleted alerts stop monitoring their strategies and can't be restored.
      </Prompt>

      <Toast
        isOpen={Boolean(toast)}
        variant="success"
        position="top-right"
        message={toast}
        autoHideDuration={3000}
        onClose={() => setToast('')}
      />

      <CreateAlertChooser open={chooserOpen} onClose={() => setChooserOpen(false)} onChoose={chooseCreation} />

      {wizardRequest && (
        <ManualAlertModal
          key={wizardRequest.at}
          prefill={wizardRequest.prefill}
          onClose={alertActions.closeWizard}
          onCreate={createManually}
        />
      )}
    </>
  );
}
