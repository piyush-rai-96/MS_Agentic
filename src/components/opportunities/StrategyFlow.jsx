// Agentic strategy creation (UC7) inside Ask IRIS. The Agent groups the related opportunities,
// recommends one markdown strategy, asks only the essential questions, then creates a Draft on a
// single confirmation. Nothing here runs the optimizer or submits for approval: the chat stops at
// a Draft Strategy. Prices are optimized later, in the Markdown Workbench.

import { useState } from 'react';
import { Badge } from 'impact-ui/Badge';
import { Button } from 'impact-ui/Button';
import { Card } from 'impact-ui/Card';
import { Input } from 'impact-ui/Input';
import { Stepper } from 'impact-ui/Stepper';
import { Switch } from 'impact-ui/Switch';
import { TableV36 } from 'impact-ui/TableV36';
import {
  clusterNames,
  CUTOFF_LABEL,
  exitBucket,
  exitWindowMeta,
  findOpportunity,
  formatMoney,
  formatUnits,
  GAP_TYPES,
  PRICES_LIVE_LABEL,
  strategyMembers,
} from '../../data/opportunityScan/engine';
import { CHANNEL, COUNTRY } from '../../data/opportunityScan/seed';
import {
  dateLabel,
  defaultGroupPlan,
  GOALS,
  hasMap,
  MAP_MAX_DISCOUNT,
  optimiseGroup,
  simulateGroupResults,
} from '../../data/opportunityScan/strategyPlan';
import { getOpportunityState, useOpportunityStore } from '../../data/opportunityScan/store';
import { getClearanceState, useClearanceStore } from '../../data/autoClearance/store';
import { ChoiceChips } from '../alertCopilot/FollowUps';
import { Heading, Reveal, Say } from '../alertCopilot/conversation';
import { CheckCircleIcon, TargetIcon } from '../../icons';
import { pct } from './answers';
import { GAP_ICONS, OppSuggestions, useScan } from './Messages';
import { useOpportunity } from './context';

function Tiles({ rows }) {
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

const Section = ({ title, badge, children }) => (
  <div className="opp-wizard-section">
    <span className="opp-wizard-section-head">
      <span className="copilot-eyebrow">{title}</span>
      {badge}
    </span>
    {children}
  </div>
);

const money = (v) => formatMoney(v);
/** Per-unit dollars (AUR, AUM) read in whole dollars, not the K/M scale the totals use. */
const dollars = (v) => `$${Math.round(v).toLocaleString('en-US')}`;

/** The discount ceiling line, worded for whether MAP items are in the group. */
const ceilingLabel = (plan, mapInGroup) => {
  if (plan.maxDiscount != null) return `${plan.maxDiscount}%`;
  if (mapInGroup) return `MAP ${plan.mapCap ?? MAP_MAX_DISCOUNT}%, others up to 70%`;
  return 'Per class (up to 70%)';
};

// Scope of each opportunity in the draft, defined before any optimizer run.
const MEMBER_COLUMNS = [
  { field: 'name', headerName: 'Opportunity', minWidth: 180, flex: 1.6, tooltipField: 'name' },
  { field: 'gap', headerName: 'Gap', minWidth: 150, flex: 1.1 },
  { field: 'stores', headerName: 'Stores', minWidth: 90, flex: 0.7, valueFormatter: (p) => formatUnits(p.value) },
  { field: 'styles', headerName: 'Styles', minWidth: 90, flex: 0.7, valueFormatter: (p) => formatUnits(p.value) },
  { field: 'units', headerName: 'Units', minWidth: 100, flex: 0.8, valueFormatter: (p) => formatUnits(p.value) },
  { field: 'value', headerName: '$ at risk', minWidth: 100, flex: 0.8, valueFormatter: (p) => money(p.value) },
  {
    field: 'st',
    headerName: 'Sell-through',
    minWidth: 130,
    flex: 1,
    valueFormatter: (p) => (p.value == null ? '—' : `${p.value}%${p.data.planSt != null ? ` vs ${p.data.planSt}% plan` : ''}`),
  },
  { field: 'exit', headerName: 'Weeks to exit', minWidth: 110, flex: 0.8 },
];

const memberRow = (o) => ({
  id: o.id,
  name: o.productGroup,
  gap: GAP_TYPES[o.gapType].label,
  stores: o.stores,
  styles: o.cpids,
  units: o.units,
  value: o.value,
  st: o.st,
  planSt: o.planSt,
  exit: o.weeksToExit == null ? 'No exit date' : o.weeksToExit,
});

/**
 * The Review response: the Agent's recommended strategy for the whole exit-window group, the
 * opportunities it bundles (drop any), the few questions it needs, and one button to create it.
 * The figures here are directional estimates — the optimizer produces the real prices later.
 */
export function RecommendationReply({ oppId, ack = null }) {
  const { actions } = useOpportunity();
  const { open } = useScan();
  const flow = useOpportunityStore().flows[oppId];
  const lead = open.find((o) => o.id === oppId);
  if (!flow || !lead) {
    return (
      <Reveal>
        <Say className="copilot-bubble">That opportunity is no longer open, so there is nothing to build here.</Say>
      </Reveal>
    );
  }
  const plan = flow.plan;
  const members = strategyMembers(lead, open);
  const { members: included, totals } = optimiseGroup(members, plan);
  const includedIds = new Set(included.map((m) => m.opp.id));
  const bucket = exitWindowMeta(exitBucket(lead));
  const urgent = lead.weeksToExit != null && lead.weeksToExit <= 4;
  const clusters = clusterNames(included.map((m) => m.opp));
  const clusterText = clusters.length ? clusters.join(' and ') : `${COUNTRY}`;
  const mapInGroup = hasMap(members.filter((o) => includedIds.has(o.id)));
  const goalKey = plan.goal ?? 'balanced';
  const targetST = GOALS[goalKey].stTarget;
  const invUnits = included.reduce((s, m) => s + m.opp.units, 0);
  const targetUnits = Math.round((invUnits * targetST) / 100);
  const intro =
    ack ??
    (members.length > 1
      ? `I can clear these ${members.length} opportunities with one markdown strategy — they all ${bucket.label.toLowerCase()} and nothing is watching them today. Here's what I'd recommend; switch off anything that doesn't belong, then create the draft.`
      : `Here's the markdown strategy I'd recommend for ${lead.productGroup}. Adjust anything, then create the draft.`);

  return (
    <Reveal>
      <Say className="copilot-bubble">{intro}</Say>
      <Card className="copilot-review opp-strategy" padding="0" minHeight="auto">
        <header className="copilot-review-head">
          <span className="copilot-review-icon">
            <TargetIcon width={20} height={20} />
          </span>
          <span className="copilot-review-title">
            <strong>{plan.name}</strong>
            <span>
              {included.length} {included.length === 1 ? 'class' : 'classes'} · {COUNTRY} · {CHANNEL} · Agent recommendation
            </span>
          </span>
        </header>
        <div className="opp-review-body">
          <Section title="Why these are grouped">
            <p className="opp-group-rule">
              All in {COUNTRY} {CHANNEL}, sharing the {clusterText} store {clusters.length > 1 ? 'clusters' : 'cluster'}, all{' '}
              {bucket.label.toLowerCase()}, and none sit in a live strategy or clearance rule. Stock that shares a store footprint
              and runs out of time together can clear on one price plan, so you set the scope once.
            </p>
          </Section>

          <Section title="Opportunities in this strategy">
            <div className="opp-members">
              {members.map((o) => {
                const on = includedIds.has(o.id);
                const Icon = GAP_ICONS[o.gapType];
                return (
                  <div key={o.id} className={`opp-member${on ? '' : ' is-off'}`}>
                    <Switch value={on} aria-label={`Include ${o.productGroup}`} onChange={() => actions.toggleMember(oppId, o.id)} />
                    <span className="opp-line-icon">
                      <Icon width={16} height={16} />
                    </span>
                    <span className="opp-member-main">
                      <span className="opp-member-title">{o.productGroup}</span>
                      <span className="opp-line-meta">
                        {o.cpids} styles · {formatUnits(o.stores)} stores · {o.weeksToExit ?? '—'} wks left
                      </span>
                    </span>
                    <Badge label={GAP_TYPES[o.gapType].label} color={GAP_TYPES[o.gapType].color} variant="subtle" size="small" />
                    {o.map && <Badge label="MAP" color="info" variant="stroke" size="small" />}
                    <strong className="opp-member-value">{formatMoney(o.value)}</strong>
                  </div>
                );
              })}
            </div>
          </Section>

          <Section title="Expected impact" badge={<Badge label="Estimate" color="info" variant="subtle" size="small" />}>
            <div className="opp-impact">
              <div className="opp-impact-tile is-risk">
                <span>If nothing changes</span>
                <strong>{formatMoney(totals.baselineLeftValue)}</strong>
                <span>still unsold by exit</span>
              </div>
              <div className="opp-impact-tile is-plan">
                <span>Clearance target</span>
                <strong>{pct(targetST)} sell-through</strong>
                <span>
                  aim to clear ~{formatUnits(targetUnits)} of {formatUnits(invUnits)} units
                </span>
              </div>
              <div className="opp-impact-tile">
                <span>Estimated recovery</span>
                <strong>{formatMoney(totals.sales)}</strong>
                <span>vs {formatMoney(totals.baselineSales)} at no markdown</span>
              </div>
            </div>
            <span className="copilot-footnote">
              Directional estimates from current weeks of supply. The Workbench optimizer sets the actual prices and projected
              outcome once you run it.
            </span>
          </Section>

          <Section
            title="What I need from you"
            badge={<Badge label="Everything else is pre-filled" color="info" variant="subtle" size="small" />}
          >
            <span className="copilot-hint">
              Priority
              {urgent
                ? ' — only a few weeks remain, so I recommend prioritising sell-through to clear the stock in time.'
                : ' — there is runway here, so I recommend a balanced path between sell-through and margin.'}
            </span>
            <ChoiceChips
              values={Object.keys(GOALS)}
              selected={plan.goal}
              onSelect={(goal) => actions.setGroupGoal(oppId, goal)}
              format={(g) => GOALS[g].short}
            />
            {mapInGroup && (
              <div className="opp-map-cap">
                <Input
                  type="number"
                  size="small"
                  label="Max discount % (MAP items)"
                  value={plan.mapCap ?? MAP_MAX_DISCOUNT}
                  onChange={(e) => actions.patchGroup(oppId, { mapCap: Math.min(90, Math.max(5, Number(e.target.value) || 0)) })}
                />
                <span className="copilot-hint">Some of these are MAP items, so I cap their discount here. Others can still go deeper. Confirm it against your MAP list.</span>
              </div>
            )}
          </Section>

          <Section title="Strategy setup">
            <Tiles
              rows={[
                ['Priority', GOALS[goalKey].short],
                ['First price change', `Thu ${dateLabel(plan.start)}`],
                ['Review cadence', plan.cadence === 7 ? 'Weekly' : 'Every 2 weeks'],
                ['Discount ceiling', ceilingLabel(plan, mapInGroup)],
                ['Price export', 'Store Group'],
                ['Approve by', `${CUTOFF_LABEL} for ${PRICES_LIVE_LABEL} prices`],
              ]}
            />
          </Section>
        </div>
        <div className="copilot-review-foot">
          <span className="copilot-hint">
            Tell me to change the priority, cap the discount or move the start date, for example &ldquo;protect margin and start Jan 7&rdquo;.
          </span>
          <div className="copilot-actions">
            <Button variant="primary" size="small" disabled={!included.length || !plan.goal} onClick={() => actions.createGroupStrategy(oppId)}>
              Create draft strategy
            </Button>
            <Button variant="tertiary" size="small" onClick={() => actions.dismiss(lead.id)}>
              Dismiss {lead.productGroup}
            </Button>
          </div>
        </div>
      </Card>
    </Reveal>
  );
}

/**
 * The confirmation once the Draft is created: a structured summary of the strategy as it stands —
 * scope, priority and guardrails — plus the honest next step. No optimizer has run and nothing is
 * submitted, so there are no projected prices or outcomes here yet.
 */
export function DraftCreatedReply({ oppId }) {
  const { actions } = useOpportunity();
  const { open } = useScan();
  const [snapshot] = useState(() => {
    const state = getOpportunityState();
    const flow = state.flows[oppId];
    const opps = flow.memberIds
      .map((id) => findOpportunity(state, getClearanceState(), id))
      .filter(Boolean);
    const scope = {
      classes: opps.length,
      stores: opps.reduce((s, o) => s + o.stores, 0),
      styles: opps.reduce((s, o) => s + o.cpids, 0),
      units: opps.reduce((s, o) => s + o.units, 0),
      value: opps.reduce((s, o) => s + o.value, 0),
    };
    return { flow, opps, scope, ruleMember: opps.find((o) => o.gapType === 'rule'), bucket: exitWindowMeta(exitBucket(opps[0])) };
  });
  const { flow, opps, scope, ruleMember, bucket } = snapshot;
  const plan = flow.plan;
  const goal = GOALS[plan.goal ?? 'balanced'];
  const mapInGroup = hasMap(opps);
  const next = open[0];

  const timeline = [
    { label: 'Draft created', description: `${flow.draftId} saved with scope and guardrails` },
    { label: 'Optimize in the Workbench', description: 'Run the optimizer to get recommended prices' },
    { label: 'Submit for approval', description: 'Initial, then final approval' },
    { label: 'Approved', description: `Due ${CUTOFF_LABEL}` },
    { label: 'Live in stores', description: `From ${dateLabel(plan.start)}` },
  ];

  return (
    <Reveal>
      <div className="copilot-success-head">
        <CheckCircleIcon width={22} height={22} />
        <Heading>Draft Strategy Created</Heading>
      </div>
      <Say>
        {plan.name} ({flow.draftId}) is saved as a Draft. It bundles {scope.classes} {scope.classes === 1 ? 'class' : 'classes'} that
        all {bucket.label.toLowerCase()}, covering {formatUnits(scope.stores)} stores and {formatUnits(scope.units)} units worth{' '}
        {formatMoney(scope.value)} at retail.
      </Say>
      <Say>
        From your confirmation I&apos;ve prepared the draft and routed it to the Workbench — I don&apos;t create or approve strategies
        on my own. The priority is set to {goal.short.toLowerCase()}, the first price change to {dateLabel(plan.start)} and reviews
        to {plan.cadence === 7 ? 'weekly' : 'fortnightly'}. No prices have been optimized and nothing has been submitted for approval yet.
      </Say>
      <Card className="copilot-summary opp-detail" padding="0" minHeight="auto">
        <div className="opp-review-body">
          <Tiles
            rows={[
              ['Draft ID', flow.draftId],
              ['Status', 'Draft'],
              ['Priority', goal.short],
              ['First price change', `Thu ${dateLabel(plan.start)}`],
              ['Discount ceiling', ceilingLabel(plan, mapInGroup)],
              ['Approve by', `${CUTOFF_LABEL} for ${PRICES_LIVE_LABEL} prices`],
            ]}
          />
          <div className="opp-kpis">
            {[
              ['Classes', formatUnits(scope.classes), 'grouped by exit window'],
              ['Stores', formatUnits(scope.stores), `${CHANNEL} · ${COUNTRY}`],
              ['Styles', formatUnits(scope.styles), 'CPIDs in scope'],
              ['Units', formatUnits(scope.units), 'on hand to clear'],
              ['$ at risk', money(scope.value), 'retail, if unsold'],
            ].map(([label, value, note]) => (
              <div key={label} className="opp-kpi">
                <span>{label}</span>
                <strong>{value}</strong>
                <span>{note}</span>
              </div>
            ))}
          </div>
          <div className="copilot-table-wrap">
            <TableV36
              tableHeader="Opportunities in this draft"
              columnDefs={MEMBER_COLUMNS}
              defaultColDef={{ sortable: true, resizable: true }}
              rowData={opps.map(memberRow)}
              getRowId={(p) => p.data.id}
              rowHeight="compact"
              domLayout="autoHeight"
              hideTableSetting
              hideTableFormat
              hideTableActions
              hideRowHeightOptionMenu
              emptyStateText="No opportunities"
            />
          </div>
          <div className="opp-stepper">
            <Stepper orientation="vertical" variant="default" activeStep={1} steps={timeline} />
          </div>
        </div>
      </Card>
      <Say className="copilot-bubble">
        You can proceed to the Workbench to run the optimizer, then review and approve the strategy. I can preview those
        simulation results here first.
      </Say>
      <div className="copilot-actions">
        <Button variant="primary" size="small" onClick={() => actions.simulate(oppId)}>
          Preview simulation results
        </Button>
      </div>
      {ruleMember && (
        <>
          <Say className="copilot-bubble">
            This draft clears {ruleMember.productGroup} now. To catch it automatically next season, I can also extend the clearance rule.
          </Say>
          <div className="copilot-actions">
            <Button variant="secondary" size="small" onClick={() => actions.rule(ruleMember.id)}>
              Extend the clearance rule
            </Button>
          </div>
        </>
      )}
      {next ? (
        <>
          <Say className="copilot-bubble">
            {open.length} {open.length === 1 ? 'opportunity is' : 'opportunities are'} still open. Next by value and urgency is {next.productGroup} at {formatMoney(next.value)}.
          </Say>
          <OppSuggestions
            list={[
              { id: 'next', type: 'review', oppId: next.id, label: `Review ${next.productGroup}` },
              { id: 'overview', type: 'overview', label: 'Back to all opportunities' },
            ]}
          />
        </>
      ) : (
        <Button variant="secondary" size="small" onClick={() => actions.overview('Back to all opportunities')}>
          Back to opportunities
        </Button>
      )}
    </Reveal>
  );
}

// The eight headline measures the product's Simulation Results view shows, in the same order.
const SIM_METRICS = [
  ['ST %', (r) => pct(r.st)],
  ['Sales Margin %', (r) => pct(r.gmPct)],
  ['AUR $', (r) => dollars(r.aur)],
  ['AUM $', (r) => dollars(r.aum)],
  ['Net Sales $', (r) => money(r.sales)],
  ['Sales Margin $', (r) => money(r.margin)],
  ['Units', (r) => formatUnits(Math.round(r.units))],
  ['Markdown $', (r) => money(r.markdown)],
];

/**
 * The simulated optimizer run for a drafted strategy, in the product's Simulation Results shape:
 * an IA Recommended row and a Finalized row across the eight headline measures, with a plain read
 * of what the finalized plan does and how it differs from the recommendation.
 */
export function SimulationResultsReply({ oppId }) {
  const { actions } = useOpportunity();
  const { open } = useScan();
  const [snapshot] = useState(() => {
    const state = getOpportunityState();
    const flow = state.flows[oppId];
    const opps = flow.memberIds
      .map((id) => findOpportunity(state, getClearanceState(), id))
      .filter(Boolean);
    return { flow, opps, sim: simulateGroupResults(opps, flow.plan) };
  });
  const { flow, opps, sim } = snapshot;
  const plan = flow.plan;
  const rec = sim.recommended;
  const fin = sim.finalized;
  const stGain = Math.round(fin.st - rec.st);
  const marginPts = Math.round(rec.gmPct - fin.gmPct);
  const unitsMore = Math.round(fin.units - rec.units);

  const timeline = [
    { label: 'Draft created', description: `${flow.draftId} saved with scope and guardrails` },
    { label: 'Optimizer run', description: 'Simulation results below (preview)' },
    { label: 'Submit for approval', description: 'From the Workbench' },
    { label: 'Approved', description: `Due ${CUTOFF_LABEL}` },
    { label: 'Live in stores', description: `From ${dateLabel(plan.start)}` },
  ];

  return (
    <Reveal>
      <div className="copilot-success-head">
        <TargetIcon width={22} height={22} />
        <Heading>Simulation results</Heading>
      </div>
      <Say>
        Here&apos;s the optimizer preview for {plan.name} across {opps.length} {opps.length === 1 ? 'class' : 'classes'}. IA
        Recommended is the optimizer&apos;s path within your guardrails; Finalized is where it lands if you push about 5 points
        deeper to clear more before the exit date — you can keep either in the Workbench.
      </Say>
      <Card className="copilot-summary opp-detail" padding="0" minHeight="auto">
        <div className="opp-review-body">
          <div className="opp-sim">
            {[
              ['IA Recommended', 'is-ia', rec],
              ['Finalized', 'is-fa', fin],
            ].map(([label, cls, row]) => (
              <div key={label} className={`opp-sim-row ${cls}`}>
                <span className="opp-sim-label">{label}</span>
                <div className="opp-sim-metrics">
                  {SIM_METRICS.map(([metric, read]) => (
                    <div key={metric} className="opp-sim-metric">
                      <span>{metric}</span>
                      <strong>{read(row)}</strong>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="opp-detail-section">
            <span className="copilot-eyebrow">What this means</span>
            <p className="opp-group-rule">
              The finalized plan clears {pct(fin.st)} of the stock, recovering {money(fin.sales)} in net sales at a{' '}
              {pct(fin.gmPct)} margin, with {money(fin.markdown)} of markdown. Going about 5 points deeper than the IA
              recommendation clears {stGain <= 0 ? 'a similar share' : `${stGain} more point${stGain === 1 ? '' : 's'} of stock`}
              {' '}and {formatUnits(unitsMore)} more units, for {marginPts <= 0 ? 'a similar' : `${marginPts} point${marginPts === 1 ? '' : 's'} less`}{' '}
              margin.
            </p>
            <span className="copilot-footnote">
              A directional simulation on current weeks of supply. The Workbench runs the full optimizer on live data; submit from
              there to send the strategy for approval by {CUTOFF_LABEL}.
            </span>
          </div>
          <div className="opp-stepper">
            <Stepper orientation="vertical" variant="default" activeStep={2} steps={timeline} />
          </div>
        </div>
      </Card>
      <Say className="copilot-bubble">
        Proceed to the Workbench to adjust the finalized prices if you need to, then submit the strategy for approval.
      </Say>
      {open[0] ? (
        <OppSuggestions
          list={[
            { id: 'next', type: 'review', oppId: open[0].id, label: `Review ${open[0].productGroup}` },
            { id: 'overview', type: 'overview', label: 'Back to all opportunities' },
          ]}
        />
      ) : (
        <Button variant="secondary" size="small" onClick={() => actions.overview('Back to all opportunities')}>
          Back to opportunities
        </Button>
      )}
    </Reveal>
  );
}
