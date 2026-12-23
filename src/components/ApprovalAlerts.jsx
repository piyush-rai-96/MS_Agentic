import { Fragment, useMemo, useState } from 'react';
import { Badge } from 'impact-ui/Badge';
import { Card } from 'impact-ui/Card';
import { Tabs } from 'impact-ui/Tabs';
import { APPROVAL_STAGES, getApprovalAlertTabs } from '../data/strategies';
import { CheckCircleIcon, ChevronRightIcon, ErrorCircleIcon, SparkleIcon } from '../icons';

const SEVERITY_COLORS = { error: '#e5484d', warning: '#f5c518' };

function tabIcon(tab) {
  if (tab.severity) return <ErrorCircleIcon width={20} height={20} style={{ color: SEVERITY_COLORS[tab.severity] }} />;
  if (tab.smart) return <SparkleIcon width={16} height={16} className="approval-tab-sparkle" />;
  return undefined;
}

function tabLabel(tab) {
  if (!tab.badge) return tab.label;
  return (
    <span className="approval-tab-label">
      {tab.label}
      <Badge label={String(tab.badge)} variant="subtle" size="small" />
    </span>
  );
}

function StageRow({ counts }) {
  return (
    <div className="approval-stages">
      {APPROVAL_STAGES.map((stage, i) => {
        const count = counts[stage.id];
        return (
          <Fragment key={stage.id}>
            {i > 0 && <span className="approval-stage-divider" aria-hidden="true" />}
            <Card
              className={`approval-stage${count ? '' : ' approval-stage--empty'}`}
              padding="5px 8px"
              minHeight="auto"
              clickable={count > 0}
            >
              <CheckCircleIcon width={16} height={16} style={{ color: stage.color }} />
              <span className="approval-stage-label">{stage.label}</span>
              <span className="approval-stage-count">{count}</span>
              <span className="approval-stage-unit">{stage.unit}</span>
              <ChevronRightIcon className="approval-stage-chevron" width={16} height={16} />
            </Card>
          </Fragment>
        );
      })}
    </div>
  );
}

export default function ApprovalAlerts() {
  const tabs = useMemo(getApprovalAlertTabs, []);
  const [tab, setTab] = useState('14days');

  return (
    <section className="approval-alerts" aria-label="Approval Alerts">
      <h3 className="approval-alerts-title">Approval Alerts</h3>
      <Tabs
        className="approval-tabs"
        value={tab}
        onChange={(_, value) => setTab(value)}
        tabNames={tabs.map((t) => ({
          value: t.value,
          label: tabLabel(t),
          icon: tabIcon(t),
          iconPosition: 'start',
        }))}
        tabPanels={tabs.map((t) => (
          <StageRow key={t.value} counts={t.counts} />
        ))}
      />
    </section>
  );
}
