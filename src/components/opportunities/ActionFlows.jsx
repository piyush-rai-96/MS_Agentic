import { useState } from 'react';
import { Alert } from 'impact-ui/Alert';
import { Badge } from 'impact-ui/Badge';
import { Button } from 'impact-ui/Button';
import { Card } from 'impact-ui/Card';
import { Stepper } from 'impact-ui/Stepper';
import {
  findOpportunity,
  formatMoney,
  formatUnits,
  rulePrefill,
  storePrefill,
  strategyLabel,
  DISMISS_REASONS,
} from '../../data/opportunityScan/engine';
import { CHANNEL, COUNTRY } from '../../data/opportunityScan/seed';
import { getStrategyOverview } from '../../data/strategies';
import { useOpportunityStore } from '../../data/opportunityScan/store';
import { useClearanceStore } from '../../data/autoClearance/store';
import { groupText } from '../../data/autoClearance/engine';
import { Heading, Reveal, Say } from '../alertCopilot/conversation';
import { ChoiceChips } from '../alertCopilot/FollowUps';
import { CheckCircleIcon, ClearanceIcon } from '../../icons';
import { pct } from './answers';
import { useOpportunity } from './context';

const capitalise = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Holds the opportunity as it was when the review opened, so the bubble keeps its content even
 * after confirming resolves or covers the opportunity (e.g. extending a rule removes the gap).
 */
const useFrozenOpp = (oppId) => {
  const live = findOpportunity(useOpportunityStore(), useClearanceStore(), oppId);
  const [opp] = useState(() => live);
  return opp;
};

function ReviewTiles({ rows }) {
  return (
    <dl className="opp-review-tiles">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function ReviewFrame({ title, subtitle, children, foot }) {
  return (
    <Card className="copilot-review opp-review" padding="0" minHeight="auto">
      <header className="copilot-review-head">
        <span className="copilot-review-icon">
          <ClearanceIcon width={20} height={20} />
        </span>
        <span className="copilot-review-title">
          <strong>{title}</strong>
          <span>{subtitle}</span>
        </span>
      </header>
      {children}
      <div className="copilot-review-foot">{foot}</div>
    </Card>
  );
}

// ---------- Add Stores (UC7 Edit) ----------

export function StoreReviewReply({ oppId }) {
  const { actions } = useOpportunity();
  const opp = useFrozenOpp(oppId);
  const [prefill] = useState(() => (opp ? storePrefill(opp) : null));
  const [overview] = useState(() => (opp ? getStrategyOverview(opp.strategy) : null));
  const [groups, setGroups] = useState(() => prefill?.storeGroups ?? []);
  if (!opp) return <Reveal><Say className="copilot-bubble">That opportunity is no longer open.</Say></Reveal>;
  // Scale the added scope to the store groups the planner keeps selected, so the figures and the
  // Draft V2 reflect exactly what's being added rather than every uncovered group.
  const share = groups.length / (prefill.storeGroups.length || 1);
  const scoped = {
    stores: Math.round(prefill.stores * share),
    value: Math.round(prefill.value * share),
    cpids: prefill.cpids,
  };
  const division = opp.division.replace(/^\d+_/, '');
  const totalStores = overview ? overview.stores + scoped.stores : scoped.stores;
  return (
    <Reveal>
      <Say className="copilot-bubble">
        This adds the uncovered store groups to the live {prefill.strategyLabel} strategy as a Draft V2, effective from its next price change on {prefill.effective} once approved. It's routed to the strategy owner, {prefill.owner}.
      </Say>
      <ReviewFrame
        title={`${prefill.strategyLabel} · Draft V2`}
        subtitle={`Owner ${prefill.owner} · effective ${prefill.effective}`}
        foot={
          <div className="copilot-actions">
            <Button variant="primary" size="small" disabled={!groups.length} onClick={() => actions.confirmStores(oppId, { ...prefill, storeGroups: groups, stores: scoped.stores, value: scoped.value, cpids: scoped.cpids })}>
              Create Draft V2
            </Button>
            <Button variant="tertiary" size="small" onClick={() => actions.dismiss(oppId)}>
              Dismiss instead
            </Button>
          </div>
        }
      >
        <div className="opp-review-body">
          {overview && (
            <div className="opp-wizard-section">
              <span className="opp-wizard-section-head">
                <span className="copilot-eyebrow">Strategy you&apos;re adding to</span>
                <Badge label={overview.stage} color={overview.stageId === 'approved' ? 'success' : 'info'} variant="subtle" size="small" />
              </span>
              <ReviewTiles
                rows={[
                  ['Owner', overview.createdBy],
                  ['Criticality', overview.criticality],
                  ['Covers today', `${formatUnits(overview.stores)} stores · ${formatUnits(overview.products)} products`],
                  ['Price changes', `${overview.pcds} · ${overview.dateRange}`],
                  ['Finalized plan', `${pct(overview.fa.sellThrough)} sell-through`],
                  ['Next price change', overview.nextPcd ?? prefill.effective],
                ]}
              />
              <p className="opp-group-rule">
                The {formatUnits(scoped.stores)} stores you&apos;re adding hold the same stock in the same {COUNTRY} · {division} ·{' '}
                {CHANNEL} scope, so they fit this strategy without rebuilding it. They join its existing price path, lifting coverage
                from {formatUnits(overview.stores)} to {formatUnits(totalStores)} stores from the next price change.
              </p>
            </div>
          )}
          <div className="opp-wizard-section">
            <span className="copilot-eyebrow">Store groups to add</span>
            <ChoiceChips multi values={prefill.storeGroups} selected={groups} onSelect={setGroups} />
            <ReviewTiles
              rows={[
                ['Stores added', formatUnits(scoped.stores)],
                ['Styles (CPID)', formatUnits(scoped.cpids)],
                ['Retail $ at risk', formatMoney(scoped.value)],
                ['Effective', `${prefill.effective} (next PCD)`],
              ]}
            />
          </div>
        </div>
      </ReviewFrame>
    </Reveal>
  );
}

export function StoreAddedReply({ add }) {
  const { actions } = useOpportunity();
  const label = strategyLabel(add.strategy);
  const timeline = [
    { label: 'Draft V2 created', description: `${add.id} saved on ${label}` },
    { label: 'Optimize in the Workbench', description: 'Run the optimizer for the added stores' },
    { label: 'Submit for approval', description: `Routed to ${add.owner}` },
    { label: 'Approved', description: 'Initial, then final approval' },
    { label: 'Live in the added stores', description: `From ${add.effective}` },
  ];
  return (
    <Reveal>
      <div className="copilot-success-head">
        <CheckCircleIcon width={22} height={22} />
        <Heading>Draft V2 Created</Heading>
      </div>
      <Say>
        {label} now has a Draft V2 ({add.id}) that extends it to {add.storeGroups.join(', ')}
        {add.stores != null ? ` — ${formatUnits(add.stores)} more stores` : ''}. The added stock picks up the strategy&apos;s
        price path from its next price change on {add.effective}.
      </Say>
      <Say>
        Nothing has been optimized or approved yet. The change is routed to {add.owner}, the strategy owner, for review.
      </Say>
      <Card className="copilot-summary opp-detail" padding="0" minHeight="auto">
        <div className="opp-review-body">
          <ReviewTiles
            rows={[
              ['Draft ID', add.id],
              ['Status', 'Draft V2'],
              ['Base strategy', label],
              ['Owner', add.owner],
              ['Effective', `${add.effective} (next PCD)`],
            ]}
          />
          <div className="opp-kpis">
            {[
              ['Store groups', String(add.storeGroups.length), add.storeGroups.join(', ')],
              add.stores != null && ['Stores added', formatUnits(add.stores), `${CHANNEL} · ${COUNTRY}`],
              add.cpids != null && ['Styles', formatUnits(add.cpids), 'CPIDs in scope'],
              add.value != null && ['$ at risk', formatMoney(add.value), 'retail, in the added stores'],
            ]
              .filter(Boolean)
              .map(([kpiLabel, value, note]) => (
                <div key={kpiLabel} className="opp-kpi">
                  <span>{kpiLabel}</span>
                  <strong>{value}</strong>
                  <span>{note}</span>
                </div>
              ))}
          </div>
          <div className="opp-stepper">
            <Stepper orientation="vertical" variant="default" activeStep={1} steps={timeline} />
          </div>
        </div>
      </Card>
      <Say className="copilot-bubble">
        You can proceed to the Workbench to run the optimizer for the added stores, then review and approve the V2.
      </Say>
      <div className="copilot-actions">
        <Button variant="secondary" size="small" onClick={() => actions.overview()}>
          Back to opportunities
        </Button>
      </div>
    </Reveal>
  );
}

// ---------- Extend Clearance Rule (UC15) ----------

export function RuleReviewReply({ oppId }) {
  const { actions, isAdmin } = useOpportunity();
  const clearance = useClearanceStore();
  const opp = useFrozenOpp(oppId);
  const [prefill] = useState(() => (opp ? rulePrefill(opp, clearance) : null));
  if (!opp) return <Reveal><Say className="copilot-bubble">That opportunity is no longer open.</Say></Reveal>;
  const extend = prefill.mode === 'extend';
  const title = extend ? `${prefill.config.name} · v${prefill.config.version} → v${prefill.config.version + 1}` : prefill.newRule.name;
  return (
    <Reveal>
      <Say className="copilot-bubble">
        {extend
          ? `${prefill.config.name} already watches ${prefill.department}, but the ${prefill.className} class is excluded. Adding it reuses the department's own clearance criteria in a new version — nothing is marked down until the trigger is met.`
          : `${prefill.department.replace(/_/g, ' ')} has no clearance rule yet. With no department criteria to reuse, this stands up a new Auto Clearance setup for ${prefill.className} on the standard clearance template, for your approval.`}
      </Say>
      <ReviewFrame
        title={title}
        subtitle={`${prefill.newRule.cluster} · ${prefill.division}`}
        foot={
          <div className="copilot-actions">
            <Button variant="primary" size="small" onClick={() => actions.confirmRule(oppId)}>
              {extend ? 'Add class to rule' : 'Create rule'}
            </Button>
            <Button variant="secondary" size="small" onClick={() => actions.review(oppId)}>
              Build a strategy instead
            </Button>
            <Button variant="tertiary" size="small" onClick={() => actions.dismiss(oppId)}>
              Dismiss
            </Button>
          </div>
        }
      >
        <div className="opp-review-body">
          <span className="copilot-eyebrow">{extend ? 'Class to add' : 'Starts when'}</span>
          {extend ? (
            <p className="opp-review-rule">{prefill.className}</p>
          ) : (
            <p className="opp-review-rule">{capitalise(groupText(prefill.newRule.groups[0]))}</p>
          )}
          <ReviewTiles
            rows={[
              ['Scope', `${opp.cpids} styles · ${opp.stores} stores · ${formatMoney(opp.value)}`],
              ['Department', prefill.department.replace(/_/g, ' ')],
              extend ? ['Current classes', prefill.config.classes.join(', ')] : ['Runs for', `${prefill.newRule.weeks} weeks`],
            ]}
          />
          {!isAdmin && (
            <Alert severity="info" subtleBackground description="Rule changes are routed to the rule owner for approval; you'll see the pending change on the Auto Clearance screen." />
          )}
        </div>
      </ReviewFrame>
    </Reveal>
  );
}

export function RuleResultReply({ result }) {
  const { actions } = useOpportunity();
  return (
    <Reveal>
      <div className="copilot-success-head">
        <CheckCircleIcon width={22} height={22} />
        <Heading>{result.mode === 'extend' ? 'Rule extended' : 'Rule created'}</Heading>
      </div>
      <Say>
        {result.mode === 'extend'
          ? `${result.name} now watches ${result.className}, saved as v${result.version}. It joins tomorrow's run, so this opportunity moves to Auto Clearance.`
          : `${result.name} is set up to watch ${result.className}, saved as ${result.configId}. It joins tomorrow's run and starts once the trigger is met.`}
      </Say>
      <div className="copilot-actions">
        <Button variant="primary" size="small" onClick={() => actions.viewOnPage(result.configId)}>
          View on Auto Clearance page
        </Button>
        <Button variant="secondary" size="small" onClick={() => actions.overview()}>
          Back to opportunities
        </Button>
      </div>
    </Reveal>
  );
}

// ---------- Dismiss ----------

export function DismissReply({ oppId }) {
  const { actions } = useOpportunity();
  const opp = useFrozenOpp(oppId);
  const [reason, setReason] = useState('');
  if (!opp) return <Reveal><Say className="copilot-bubble">That opportunity is no longer open.</Say></Reveal>;
  return (
    <Reveal>
      <Say className="copilot-bubble">
        Dismissing hides {opp.productGroup} from future scans until its retail $ at risk grows past the re-alert threshold. What's the reason?
      </Say>
      <Card className="copilot-summary opp-dismiss" padding="14px 16px" minHeight="auto">
        <span className="copilot-eyebrow">Reason</span>
        <ChoiceChips values={DISMISS_REASONS} selected={reason} onSelect={setReason} />
        <div className="copilot-actions">
          <Button variant="primary" size="small" disabled={!reason} onClick={() => actions.confirmDismiss(oppId, reason)}>
            Dismiss opportunity
          </Button>
        </div>
      </Card>
    </Reveal>
  );
}

export function DismissedNoteReply({ reason, productGroup }) {
  const { actions } = useOpportunity();
  return (
    <Reveal>
      <Say className="copilot-bubble">
        Dismissed {productGroup}: {reason.toLowerCase()}. It won't appear again unless its value at risk grows past the re-alert threshold.
      </Say>
      <div className="copilot-actions">
        <Button variant="secondary" size="small" onClick={() => actions.overview()}>
          Back to opportunities
        </Button>
      </div>
    </Reveal>
  );
}
