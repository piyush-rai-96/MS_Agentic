import { useNavigate } from 'react-router-dom';
import { Select } from 'impact-ui/Select';
import AppShell from './AppShell';
import useSelectState from '../hooks/useSelectState';
import { listOpportunities } from '../data/opportunityScan/engine';
import { opportunityActions, useOpportunityStore } from '../data/opportunityScan/store';
import { useClearanceStore } from '../data/autoClearance/store';
import { isHealthAlertActive, useHealthStore } from '../data/strategyHealth/store';
import { AlertIcon, AnalyticsIcon, ClearanceIcon, DashboardIcon, SettingsIcon, TagIcon, WorkbenchIcon } from '../icons';

export const MARKSMART_ROUTES = [
  { value: 'decision-dashboard', label: 'Decision Dashboard', icon: <DashboardIcon />, path: '/marksmart/decision-dashboard' },
  { value: 'workbench', label: 'Workbench', icon: <WorkbenchIcon /> },
  { value: 'configuration', label: 'Configuration', icon: <SettingsIcon /> },
  { value: 'auto-clearance', label: 'Auto Clearance', icon: <ClearanceIcon />, path: '/marksmart/auto-clearance' },
  { value: 'markdown-strategy', label: 'Markdown Strategy', icon: <TagIcon /> },
  { value: 'reports', label: 'Reports', icon: <AnalyticsIcon /> },
  { value: 'alerts', label: 'Alerts', icon: <AlertIcon />, path: '/marksmart/alerts' },
];

const PRODUCT_OPTIONS = [
  { label: 'Markdown (MarkSmart)', value: 'marksmart' },
  { label: 'Pricing(Life-Cycle Pricing)', value: 'pricesmart' },
];

function ProductSwitcher() {
  const navigate = useNavigate();
  const select = useSelectState(PRODUCT_OPTIONS, PRODUCT_OPTIONS[0]);

  return (
    <Select
      {...select}
      width="210px"
      minWidth="210px"
      handleChange={(option) => {
        select.setSelectedOptions(option);
        if (option?.value !== 'marksmart') navigate('/home');
      }}
    />
  );
}

/** The scan notification behind the header bell: a dot until the planner opens it. */
function useOpportunityNotification() {
  const open = listOpportunities(useOpportunityStore(), useClearanceStore()).open;
  const read = useOpportunityStore().notificationsRead;
  return {
    mode: 'opportunities',
    intent: { type: 'overview' },
    indicator: !read && open.length > 0,
    onOpen: opportunityActions.markNotificationsRead,
  };
}

/** The red "1" on the Ask IRIS icon: one live strategy needs attention until the planner decides. */
function useStrategyHealthAlert() {
  useHealthStore();
  return { active: isHealthAlertActive(), count: 1, mode: 'health', intent: { type: 'start' } };
}

/** Sidebar, header and Iris shared by every MarkSmart page. */
export default function MarkSmartShell({ activeRoute, irisMode, children }) {
  const irisNotification = useOpportunityNotification();
  const irisAlert = useStrategyHealthAlert();
  return (
    <AppShell
      routes={MARKSMART_ROUTES}
      activeRoute={activeRoute}
      headerProps={{
        title: <ProductSwitcher />,
        showKeyboardShortcuts: true,
        showHelpIcon: true,
        showLanguageIcon: true,
        enabledLocales: ['en-US'],
      }}
      irisProduct="marksmart"
      irisMode={irisMode}
      irisNotification={irisNotification}
      irisAlert={irisAlert}
    >
      {children}
    </AppShell>
  );
}
