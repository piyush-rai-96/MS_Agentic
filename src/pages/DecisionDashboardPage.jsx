import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Breadcrumbs } from 'impact-ui/Breadcrumbs';
import { Button } from 'impact-ui/Button';
import { EmptyState } from 'impact-ui/EmptyState';
import { FiltersStrip } from 'impact-ui/FiltersStrip';
import { Select } from 'impact-ui/Select';
import ApprovalAlerts from '../components/ApprovalAlerts';
import MarkSmartShell from '../components/MarkSmartShell';
import OpportunityAlertCard from '../components/OpportunityAlerts';
import StrategiesTable from '../components/StrategiesTable';
import KpiSummaryCards from '../components/KpiSummaryCards';
import TrendChartCard from '../components/TrendChartCard';
import useSelectState from '../hooks/useSelectState';
import emptyStateImage from '../assets/download_dog.webp';

const SAVED_VIEW_OPTIONS = [{ label: 'Default view', value: 'default' }];

const NO_FILTER = 'Not Selected';

const SAVED_FILTER_BADGES = [{ label: 'All' }, { label: 'Global' }, { label: 'Personal' }];

const SAVED_FILTER_LISTS = [{ label: 'All', value: 'all' }];

const toValues = (labels) => labels.map((label) => ({ label }));

const DIVISIONS = [
  '10000_Consumables',
  '1000_Apparel',
  ...Array.from({ length: 49 }, (_, i) => `${2000 + i * 100}_Division ${i + 1}`),
];

// Filter tags shown in the strip once a saved filter is applied.
const SAVED_FILTER_TAGS = {
  All: [
    { id: 'division', label: 'Division', required: true, values: toValues(DIVISIONS) },
    {
      id: 'cluster',
      label: 'Cluster',
      required: true,
      values: toValues(['Africa', 'Asia', 'Europe', 'North America', 'South America', 'Oceania']),
    },
    { id: 'currency', label: 'Display Currency', required: true, values: toValues(['USD']) },
    { id: 'period', label: 'Time Period', required: true, values: toValues(['11-01-2026 - 03-31-2027']) },
  ],
};

export default function DecisionDashboardPage() {
  const navigate = useNavigate();
  const [showFilters, setShowFilters] = useState(true);
  const savedView = useSelectState(SAVED_VIEW_OPTIONS, SAVED_VIEW_OPTIONS[0]);
  // FiltersStrip reports list clicks immediately; only commit them on Apply.
  const [appliedFilter, setAppliedFilter] = useState(NO_FILTER);
  const [pendingFilter, setPendingFilter] = useState(NO_FILTER);
  const hasFilters = appliedFilter !== NO_FILTER;
  const [chartMode, setChartMode] = useState('kpiOverview');

  return (
    <MarkSmartShell activeRoute="decision-dashboard">
      <div className="dd-page">
        <div className="dd-toolbar">
          <Breadcrumbs
            list={[{ label: 'Home', onClick: () => navigate('/home') }, { label: 'Decision Dashboard' }]}
          />
          <div className="dd-toolbar-actions">
            <Select
              {...savedView}
              label="Saved views"
              labelOrientation="left"
              width="140px"
              minWidth="140px"
              handleChange={(option) => savedView.setSelectedOptions(option)}
            />
            <Button variant="secondary" size="medium">
              Edit Dashboard
            </Button>
            <Button variant="tertiary" size="medium" onClick={() => setShowFilters((v) => !v)}>
              {showFilters ? 'Hide Filters' : 'Show Filters'}
            </Button>
          </div>
        </div>

        {showFilters && (
          <div className="dd-filters">
            <FiltersStrip
              filterDropDownLabel="Filters Applied"
              filterButtonLabel="All Filters"
              selectedFilter={appliedFilter}
              setSelectedFilter={setPendingFilter}
              savedFiltersBadge={SAVED_FILTER_BADGES}
              savedFilterSelectedBadge="All"
              savedFilterLists={SAVED_FILTER_LISTS}
              handleApplyFilter={() => setAppliedFilter(pendingFilter)}
              handleCancelFilter={() => setPendingFilter(appliedFilter)}
              filterTags={SAVED_FILTER_TAGS[appliedFilter] ?? []}
            />
          </div>
        )}

        {hasFilters ? (
          <div className="dd-sections">
            <OpportunityAlertCard />
            <TrendChartCard mode={chartMode} onModeChange={setChartMode} />
            <KpiSummaryCards mode={chartMode} />
            <ApprovalAlerts />
            <StrategiesTable />
          </div>
        ) : (
          <div className="dd-content">
            <EmptyState
              heading=""
              description="Please select the filters to view the strategies"
              emptyStateIcon={<img src={emptyStateImage} alt="" width="225" height="150" />}
              primaryButtonLabel="Create New Strategy"
              primaryButtonProps={{ size: 'medium' }}
            />
          </div>
        )}
      </div>
    </MarkSmartShell>
  );
}
