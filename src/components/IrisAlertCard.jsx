// The single IRIS alert card on the Decision Dashboard. Two pills at the top switch between the
// two things IRIS is watching: the one live strategy that drifted off plan (UC18) and this week's
// markdown opportunities (UC16). Each pill's CTA opens Ask IRIS straight into that flow, so the
// dashboard stays uncluttered and the planner never loses context.

import { useState } from 'react';
import { Badge } from 'impact-ui/Badge';
import { Button } from 'impact-ui/Button';
import { Card } from 'impact-ui/Card';
import { useIris } from './irisContext';
import { getCurrentUser } from '../auth';
import { CUTOFF_LABEL, formatMoney, GAP_TYPES, listOpportunities, SCAN_LABEL } from '../data/opportunityScan/engine';
import { useOpportunityStore } from '../data/opportunityScan/store';
import { useClearanceStore } from '../data/autoClearance/store';
import { getHealthState, healthActions, isHealthAlertActive, useHealthStore } from '../data/strategyHealth/store';
import { KPIS, OBJECTIVE, STRATEGY } from '../data/strategyHealth/seed';
import { decisionSummary, pct } from '../data/strategyHealth/engine';
import { CheckCircleIcon, ErrorCircleIcon, SparkleIcon } from '../icons';

/** The UC18 strategy-health tab: live alert, or the resolved status once a decision is recorded. */
function HealthPanel({ openIris }) {
  const corrected = KPIS.find((k) => k.id === 'corrected');
  const active = isHealthAlertActive();
  const dismiss = () => healthActions.dismiss(getCurrentUser());

  if (!active) {
    const { decision } = getHealthState();
    return (
      <div className="iris-card-body is-resolved">
        <div className="iris-card-main">
          <span className="iris-card-icon is-done">
            <CheckCircleIcon width={22} height={22} />
          </span>
          <div className="iris-card-copy">
            <span className="iris-card-eyebrow">Strategy health · resolved</span>
            <h3 className="iris-card-title">
              {STRATEGY.name} <span className="iris-muted">({STRATEGY.code})</span>
            </h3>
            <p className="iris-card-text">
              {decisionSummary(decision)}. Recorded in the audit trail{decision?.at ? ` at ${decision.at}` : ''}.
            </p>
          </div>
        </div>
        <div className="iris-card-aside">
          <span className="iris-card-cta">
            <Button variant="secondary" size="medium" icon={<SparkleIcon width={14} height={14} />} onClick={() => openIris('health', { type: 'start' })}>
              View in Ask IRIS
            </Button>
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="iris-card-body is-health">
      <div className="iris-card-main">
        <span className="iris-card-icon is-off">
          <ErrorCircleIcon width={22} height={22} />
        </span>
        <div className="iris-card-copy">
          <span className="iris-card-eyebrow">Strategy health · PCD 1 actuals just loaded</span>
          <h3 className="iris-card-title">
            {STRATEGY.name} <span className="iris-muted">({STRATEGY.code})</span> has drifted off plan
          </h3>
          <p className="iris-card-text">{STRATEGY.summary}</p>
          <span className="iris-card-meta">
            <Badge className="sh-pill is-bad" label="Off plan · Confirmed" color="error" variant="subtle" size="small" />
            <Badge className="sh-pill is-good" label="Data flags: Clear" color="success" variant="subtle" size="small" />
          </span>
        </div>
      </div>
      <div className="iris-card-aside">
        <div className="iris-card-metrics">
          <div>
            <strong className="is-bad">{pct(corrected.gm)}</strong>
            <span>Re-opt GM vs {OBJECTIVE.gm}%</span>
          </div>
          <div>
            <strong>{pct(corrected.st)}</strong>
            <span>ST vs {OBJECTIVE.st}% goal</span>
          </div>
          <div>
            <strong>{STRATEGY.forecastMultiple}x</strong>
            <span>Units on 50%+ off</span>
          </div>
        </div>
        <span className="iris-card-cta">
          <Button variant="tertiary" size="medium" onClick={dismiss}>
            Dismiss
          </Button>
          <Button variant="primary" size="medium" icon={<SparkleIcon width={14} height={14} />} onClick={() => openIris('health', { type: 'diagnose' })}>
            Run Margin Diagnosis
          </Button>
        </span>
      </div>
    </div>
  );
}

/** The UC16 opportunities tab: this week's markdown scan rolled into one line. */
function OpportunityPanel({ openIris, data }) {
  const { open, resolved, totalValue, byType } = data;
  const count = open.length;
  const urgent = open.filter((o) => o.urgency.id === 'high').length;
  return (
    <div className="iris-card-body is-opp">
      <div className="iris-card-main">
        <span className="iris-card-icon is-iris">
          <SparkleIcon width={22} height={22} />
        </span>
        <div className="iris-card-copy">
          <span className="iris-card-eyebrow">
            Opportunity scan · {SCAN_LABEL}
            {urgent > 0 && <Badge label={`${urgent} urgent`} color="error" variant="subtle" size="small" />}
          </span>
          <h3 className="iris-card-title">
            {count
              ? `I found ${count} markdown ${count === 1 ? 'opportunity' : 'opportunities'} for you to explore`
              : "You're all caught up on this week's opportunities"}
          </h3>
          <p className="iris-card-text">
            {count
              ? `${open[0].productGroup} is the one I'd start with. Approve by ${CUTOFF_LABEL} to change prices this week — I'll group what exits together and build the strategy with you.`
              : `${resolved.length} actioned this session. I'll alert you when new stock slips through.`}
          </p>
          {count > 0 && (
            <span className="iris-card-meta">
              {Object.entries(byType)
                .filter(([, n]) => n > 0)
                .map(([type, n]) => (
                  <Badge key={type} label={`${GAP_TYPES[type].label} · ${n}`} color={GAP_TYPES[type].color} variant="subtle" size="small" />
                ))}
              {resolved.length > 0 && <Badge label={`Actioned · ${resolved.length}`} color="success" variant="subtle" size="small" />}
            </span>
          )}
        </div>
      </div>
      <div className="iris-card-aside">
        {count > 0 && (
          <div className="iris-card-metrics">
            <div>
              <strong>{count}</strong>
              <span>Opportunities</span>
            </div>
            <div>
              <strong>{formatMoney(totalValue)}</strong>
              <span>Retail $ at risk</span>
            </div>
            {urgent > 0 && (
              <div>
                <strong>{urgent}</strong>
                <span>Exit within 4 weeks</span>
              </div>
            )}
          </div>
        )}
        <span className="iris-card-cta">
          <Button variant="primary" size="medium" icon={<SparkleIcon width={14} height={14} />} onClick={() => openIris('opportunities', { type: 'overview' })}>
            {count ? 'Review opportunities' : 'Open IRIS'}
          </Button>
        </span>
      </div>
    </div>
  );
}

export default function IrisAlertCard() {
  const { openIris } = useIris();
  useHealthStore(); // re-render when the health decision changes
  const opp = listOpportunities(useOpportunityStore(), useClearanceStore());
  const healthActive = isHealthAlertActive();
  const oppCount = opp.open.length;
  const hasOpp = oppCount > 0 || opp.resolved.length > 0;
  const [tab, setTab] = useState(healthActive || !hasOpp ? 'health' : 'opportunities');
  const activeTab = tab === 'opportunities' && !hasOpp ? 'health' : tab;

  return (
    <Card className="iris-card" padding="0" minHeight="auto">
      <div className="iris-card-tabs" role="tablist" aria-label="IRIS alerts">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'health'}
          className={`iris-pill${activeTab === 'health' ? ' is-active' : ''}`}
          onClick={() => setTab('health')}
        >
          <SparkleIcon width={15} height={15} />
          Strategy health
          {healthActive ? (
            <span className="iris-pill-count is-alert">1</span>
          ) : (
            <CheckCircleIcon width={15} height={15} className="iris-pill-done" />
          )}
        </button>
        {hasOpp && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'opportunities'}
            className={`iris-pill${activeTab === 'opportunities' ? ' is-active' : ''}`}
            onClick={() => setTab('opportunities')}
          >
            Opportunities
            {oppCount > 0 && <span className="iris-pill-count">{oppCount}</span>}
          </button>
        )}
      </div>
      {activeTab === 'health' ? <HealthPanel openIris={openIris} /> : <OpportunityPanel openIris={openIris} data={opp} />}
    </Card>
  );
}
