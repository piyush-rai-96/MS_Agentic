import { useMemo, useState } from 'react';
import { Badge } from 'impact-ui/Badge';
import { Button } from 'impact-ui/Button';
import { Card } from 'impact-ui/Card';
import { Chart } from 'impact-ui/Chart';
import { Chips } from 'impact-ui/Chips';
import { TableV36 } from 'impact-ui/TableV36';
import { useAlertStore } from '../../data/alertStore';
import { CATEGORIES, getStrategies } from '../../data/alertCopilot';
import { categoryAnalysis, formatChartValue, opportunitiesIn, topOpportunities } from '../../data/opportunities';
import { AS_OF } from '../../data/strategies';
import { getCurrentUser } from '../../auth';
import {
  AnalyticsIcon,
  BellOutlineIcon,
  CheckCircleIcon,
  HistoryIcon,
  LockOutlineIcon,
  ShieldOutlineIcon,
  TagIcon,
  WorkbenchIcon,
} from '../../icons';
import { Bullets, Heading, Reveal, Say, SeverityBadge, useCopilot } from './conversation';
import { StrategyTable } from './StrategyTable';

const integer = new Intl.NumberFormat('en-US');
const DATA_AS_OF = `Markdown · data as of ${AS_OF.slice(5)}-${AS_OF.slice(0, 4)}`;

export const EXAMPLE_PROMPTS = [
  { label: 'Show my paused Critical alerts and help me decide which to switch back on', Icon: HistoryIcon },
  { label: 'Which live strategies have no revenue or sell-through guardrail yet?', Icon: ShieldOutlineIcon },
  { label: 'Which alerts are holding a strategy approval right now?', Icon: LockOutlineIcon },
  { label: 'Which alerts have triggered today and need my attention?', Icon: BellOutlineIcon },
];

const CATEGORY_ICONS = {
  performance: AnalyticsIcon,
  pricing: TagIcon,
  inventory: WorkbenchIcon,
  governance: ShieldOutlineIcon,
};

export function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  return hour < 17 ? 'Good afternoon' : 'Good evening';
}

const capitalise = (text) => text.charAt(0).toUpperCase() + text.slice(1);

// ---------- Categories ----------

/** The first step of every new alert: which part of the business Iris should analyse. */
export function CategoryPicker({ suggested }) {
  const { actions } = useCopilot();
  const { alerts } = useAlertStore();
  return (
    <div className="copilot-categories">
      {CATEGORIES.map(({ id, label, focus }) => {
        const Icon = CATEGORY_ICONS[id];
        const items = opportunitiesIn(id, alerts);
        const left = items.filter((o) => !o.existing).length;
        let status = `${left} ${left === 1 ? 'recommendation' : 'recommendations'}`;
        if (!left) status = 'All set up';
        else if (left < items.length) status = `${left} of ${items.length} left`;
        return (
          <Card
            key={id}
            className={`copilot-category${left ? '' : ' is-done'}`}
            padding="16px"
            minHeight="auto"
            clickable={left > 0}
            onClick={left ? () => actions.expandCategory(id) : undefined}
          >
            <span className="copilot-opportunity-icon">
              <Icon width={16} height={16} />
            </span>
            <span className="copilot-category-text">
              <span className="copilot-category-title">
                {label}
                {id === suggested && left > 0 && <Badge label="Suggested" color="info" variant="subtle" size="small" />}
              </span>
              <span className="copilot-hint">{capitalise(focus)}</span>
              <span className="copilot-category-signal">{categoryAnalysis(id, alerts).signal}</span>
              <span className="copilot-category-status">
                {!left && <CheckCircleIcon width={14} height={14} />}
                {status}
                {left > 0 && <span aria-hidden="true">→</span>}
              </span>
            </span>
          </Card>
        );
      })}
    </div>
  );
}

function SavedSetups() {
  const { actions, savedSetups } = useCopilot();
  if (!savedSetups.length) return null;
  return (
    <div className="copilot-chip-row">
      <span className="copilot-eyebrow">Your saved setups</span>
      <div className="copilot-chips">
        {savedSetups.map((setup) => (
          <Chips key={setup.name} label={setup.name} onClick={() => actions.useSavedSetup(setup)} />
        ))}
      </div>
    </div>
  );
}

/** A compact way to move on to another category. */
export function CategoryChips({ current }) {
  const { actions } = useCopilot();
  return (
    <>
      <div className="copilot-chip-row">
        <span className="copilot-eyebrow">{current ? 'Explore another category' : 'Explore a category'}</span>
        <div className="copilot-chips">
          {CATEGORIES.filter((c) => c.id !== current).map((c) => (
            <Chips key={c.id} label={c.label} onClick={() => actions.expandCategory(c.id)} />
          ))}
          {current && <Chips label="Describe my own alert" onClick={() => actions.customInCategory(current)} />}
        </div>
      </div>
      <SavedSetups />
    </>
  );
}

// ---------- Recommendations ----------

/** One agent recommendation: the finding and what is at stake, with the reasoning on request. */
export function OpportunityCard({ opportunity, startHere = false }) {
  const { actions } = useCopilot();
  const { categoryId, title, severity, issue, why, action, stake, outcome } = opportunity;
  const { alerts } = useAlertStore();
  // Read live, so a card higher up the thread never offers to create the same alert twice.
  const existing = alerts.find((a) => a.scenarioId === opportunity.id);
  const [open, setOpen] = useState(false);
  const Icon = CATEGORY_ICONS[categoryId];
  return (
    <Card className="copilot-opportunity" padding="0" minHeight="auto">
      <div className="copilot-opportunity-head">
        <span className="copilot-opportunity-icon">
          <Icon width={16} height={16} />
        </span>
        <span className="copilot-opportunity-title">{title}</span>
        {startHere && <Badge label="Start here" color="info" variant="stroke" size="small" />}
        <SeverityBadge severity={severity} suffix=" priority" />
      </div>
      <div className="copilot-opportunity-main">
        <div className="copilot-opportunity-impact">
          <span className="copilot-stake">{stake.value}</span>
          <span className="copilot-muted">{stake.label}</span>
        </div>
      </div>
      {open && (
        <div className="copilot-opportunity-details">
          {[
            ['What I found', issue],
            ['Recommended alert', action],
            ['Why it matters', why],
            ['Expected outcome', outcome],
          ].map(([label, text]) => (
            <div key={label}>
              <span className="copilot-eyebrow">{label}</span>
              <p>{text}</p>
            </div>
          ))}
        </div>
      )}
      <div className="copilot-opportunity-foot">
        <Button variant="url" size="small" onClick={() => setOpen((v) => !v)}>
          {open ? 'Hide details' : 'View details'}
        </Button>
        <div className="copilot-actions">
          {existing ? (
            <>
              <span className="copilot-hint">Already watching as {existing.id}</span>
              <Button variant="secondary" size="small" onClick={() => actions.viewOnLandingPage(existing.id)}>
                View alert
              </Button>
            </>
          ) : (
            <>
              <span className="copilot-hint">3 quick questions</span>
              <Button variant={startHere ? 'primary' : 'secondary'} size="small" onClick={() => actions.pickScenario(opportunity.id)}>
                Create Alert
              </Button>
            </>
          )}
        </div>
      </div>
    </Card>
  );
}

/** The finding behind the recommendations: what it says, a picture of it and the key figures. */
function InsightCard({ label, analysis }) {
  const { title, note, unit, rows, data } = analysis.chart;
  const series = useMemo(() => [{ name: title, data }], [title, data]);
  const [open, setOpen] = useState(false);
  return (
    <Card className="copilot-summary copilot-insight" padding="0" minHeight="auto">
      <div className="copilot-summary-head">
        <span className="copilot-summary-title">{label}: the picture today</span>
        <span className="copilot-summary-subtitle">{DATA_AS_OF}</span>
      </div>
      {open && (
        <div className="copilot-insight-chart">
          <p>{analysis.summary}</p>
          {rows.length > 0 && (
            <span className="copilot-hint">
              <strong>{title}.</strong> {note}
            </span>
          )}
          {rows.length > 0 && <Chart
            graphType="bar"
            showHeader={false}
            cardContainer={false}
            showExpandButton={false}
            showDownloadButton={false}
            height={rows.length * 26 + 24}
            chartMarginBottom={8}
            xAxisTitle=""
            yAxisTitle=""
            xAxisCategories={rows.map((s) => s.strategy)}
            seriesData={series}
            xAxisOptions={{ lineColor: '#d9dde7', labels: { style: { whiteSpace: 'nowrap' } } }}
            yAxisOptions={{ labels: { enabled: false }, gridLineWidth: 0, lineWidth: 0 }}
            legendOptions={{ enabled: false }}
            plotOptionsOptions={{
              bar: {
                stacking: null,
                pointWidth: 14,
                borderRadius: 3,
                borderWidth: 0,
                dataLabels: {
                  enabled: true,
                  style: { color: '#1f2b4d', fontWeight: '600', textOutline: 'none' },
                  formatter() {
                    return formatChartValue(this.y, unit);
                  },
                },
              },
            }}
            customTooltipFormatter={(ctx) => `${ctx.point.category}: <b>${formatChartValue(ctx.point.y, unit)}</b>`}
          />}
        </div>
      )}
      <div className="copilot-summary-stats">
        {analysis.figures.map(({ label: name, value }) => (
          <div key={name} className="copilot-stat">
            <span className="copilot-stat-value">{typeof value === 'number' ? integer.format(value) : value}</span>
            <span className="copilot-stat-label">{name}</span>
          </div>
        ))}
      </div>
      <div className="copilot-insight-foot">
        <Button variant="url" size="small" onClick={() => setOpen((v) => !v)}>
          {open ? 'Hide breakdown' : 'View breakdown by strategy'}
        </Button>
      </div>
    </Card>
  );
}

// ---------- Welcome ----------

export function FigureCard({ title, subtitle, figures }) {
  return (
    <Card className="copilot-summary" padding="0" minHeight="auto">
      <div className="copilot-summary-head">
        <span className="copilot-summary-title">{title}</span>
        <span className="copilot-summary-subtitle">{subtitle}</span>
      </div>
      <div className="copilot-summary-stats">
        {figures.map(({ label, value }) => (
          <div key={label} className="copilot-stat">
            <span className="copilot-stat-value">{typeof value === 'number' ? integer.format(value) : value}</span>
            <span className="copilot-stat-label">{label}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

function WorkspaceSummary() {
  const { alerts } = useAlertStore();
  const active = alerts.filter((a) => a.active);
  return (
    <FigureCard
      title="Alert workspace summary"
      subtitle={DATA_AS_OF}
      figures={[
        { label: 'Total alerts', value: alerts.length },
        { label: 'Active', value: active.length },
        { label: 'Paused', value: alerts.length - active.length },
        { label: 'Critical', value: alerts.filter((a) => a.severity === 'Critical').length },
        { label: 'Blocking approval', value: active.filter((a) => a.blocksApproval).length },
        { label: 'Triggered now', value: alerts.filter((a) => a.triggered).length },
      ]}
    />
  );
}

export function PromptChips() {
  const { actions } = useCopilot();
  return (
    <div className="copilot-chip-row">
      <span className="copilot-eyebrow">You can also ask me</span>
      <div className="copilot-prompts">
        {EXAMPLE_PROMPTS.map(({ label, Icon }) => (
          <Chips
            key={label}
            className="copilot-prompt"
            label={label}
            icon={<Icon width={16} height={16} />}
            onClick={() => actions.send(label)}
          />
        ))}
      </div>
    </div>
  );
}

export function CopilotWelcome() {
  const { actions } = useCopilot();
  const { alerts } = useAlertStore();
  // Held from the moment the session opens, so the suggestion doesn't move under the user.
  const [situation] = useState(() => {
    const strategies = getStrategies();
    const suggested = topOpportunities(alerts)[0]?.categoryId;
    return {
      strategies: strategies.length,
      alerts: alerts.length,
      paused: alerts.filter((a) => !a.active).length,
      initial: strategies.filter((s) => s.stage === 'initial').length,
      final: strategies.filter((s) => s.stage === 'final').length,
      suggested,
      suggestion: suggested && {
        label: CATEGORIES.find((c) => c.id === suggested).label,
        signal: categoryAnalysis(suggested, alerts).signal,
      },
    };
  });
  const firstName = (getCurrentUser()?.name ?? 'there').split(' ')[0];
  return (
    <Reveal className="copilot-welcome">
      <Heading>
        {greeting()}, {firstName}
      </Heading>
      <Say>
        I&apos;ve been through your <strong>{situation.strategies} markdown strategies</strong> and{' '}
        <strong>{situation.alerts} alerts</strong>. {situation.paused} of those alerts are paused
        {situation.initial + situation.final > 0 &&
          `, and ${situation.initial + situation.final} strategies are not fully approved yet (${situation.initial} at initial approval, ${situation.final} at final)`}
        .
      </Say>
      <WorkspaceSummary />
      <>
        <Heading>What should I look into?</Heading>
        <Say>
          Choose a category. I&apos;ll analyse it against your live strategies and alerts, then recommend what is worth
          watching.
          {situation.suggestion && (
            <>
              {' '}
              If you want my view, start with <strong>{situation.suggestion.label}</strong>:{' '}
              {situation.suggestion.signal.charAt(0).toLowerCase() + situation.suggestion.signal.slice(1)}.
            </>
          )}
        </Say>
      </>
      <CategoryPicker suggested={situation.suggested} />
      <SavedSetups />
      <PromptChips />
      <p className="copilot-footnote">
        Have something else in mind? Just describe it in your own words, or{' '}
        <Button variant="url" size="small" onClick={actions.openManualWizard}>
          open the manual wizard
        </Button>
        .
      </p>
    </Reveal>
  );
}

// ---------- Recommendation replies ----------

/** What Iris found in one category, then what it recommends reviewing. */
export function CategoryReply({ categoryId }) {
  const { alerts } = useAlertStore();
  const category = CATEGORIES.find((c) => c.id === categoryId);
  // Held as of opening: what is already created is left off the list.
  const [{ analysis, items, done }] = useState(() => {
    const all = opportunitiesIn(categoryId, alerts);
    const open = all.filter((o) => !o.existing);
    return { analysis: categoryAnalysis(categoryId, alerts), items: open, done: all.length - open.length };
  });
  const found = `${items.length} ${done ? 'more ' : ''}${items.length === 1 ? 'opportunity' : 'opportunities'}`;
  return (
    <Reveal>
      <Say className="copilot-bubble">
        I reviewed <strong>{category.label}</strong> against your live data. {analysis.headline}{' '}
        {items.length ? (
          <>
            I found <strong>{found}</strong> worth your attention
            {done > 0 && `, leaving out the ${done === 1 ? 'one' : done} already set up`}. Here&apos;s what I recommend
            reviewing.
          </>
        ) : (
          'Everything I would recommend here is already set up.'
        )}
      </Say>
      <InsightCard label={category.label} analysis={analysis} />
      {items.map((opportunity, i) => (
        <OpportunityCard key={opportunity.id} opportunity={opportunity} startHere={i === 0} />
      ))}
      {items.length > 0 && <span className="copilot-hint">You can also say “go ahead” to start with the first one.</span>}
      <CategoryChips current={categoryId} />
    </Reveal>
  );
}

export function CategoryChoiceReply() {
  return (
    <Reveal>
      <Heading>Where should I look next?</Heading>
      <Say>Pick a category and I&apos;ll analyse it the same way, using today&apos;s strategies and alerts.</Say>
      <CategoryPicker />
    </Reveal>
  );
}

// ---------- Operational replies ----------

function SeverityCell({ value }) {
  return <SeverityBadge severity={value} />;
}

function StatusCell({ data }) {
  return <Badge label={data.active ? 'On' : 'Off'} color={data.active ? 'success' : 'warning'} variant="stroke" size="small" />;
}

function ToggleCell({ data, context }) {
  return (
    <Button variant="secondary" size="small" onClick={() => context.toggle(data)}>
      {data.active ? 'Pause' : 'Resume'}
    </Button>
  );
}

const ALERT_COLUMNS = [
  { headerName: 'Alert ID', field: 'id', flex: 0.9, minWidth: 110 },
  { headerName: 'Alert name', field: 'name', flex: 2.2, minWidth: 200, tooltipField: 'name' },
  { headerName: 'Severity', field: 'severity', flex: 0.8, minWidth: 100, cellRenderer: SeverityCell },
  { headerName: 'Status', field: 'active', flex: 0.6, minWidth: 80, cellRenderer: StatusCell },
  { headerName: 'Action', colId: 'action', flex: 0.9, minWidth: 128, cellRenderer: ToggleCell, sortable: false },
];

export function AlertListReply({ title, intro, ids, moreCount }) {
  const { actions } = useCopilot();
  const { alerts } = useAlertStore();
  const [lastChange, setLastChange] = useState(null);
  const rows = ids.map((id) => alerts.find((a) => a.id === id)).filter(Boolean);
  const context = useMemo(
    () => ({
      toggle: (alert) => {
        setLastChange({ id: alert.id, wasActive: alert.active });
        actions.setAlertActive(alert.id, !alert.active);
      },
    }),
    [actions],
  );
  return (
    <Reveal>
      <Heading>{title}</Heading>
      <p>{intro}</p>
      {rows.length > 0 && (
        <div className="copilot-table-wrap">
          <TableV36
            columnDefs={ALERT_COLUMNS}
            defaultColDef={{ sortable: true, resizable: true }}
            rowData={rows}
            getRowId={(p) => p.data.id}
            context={context}
            rowHeight="compact"
            domLayout="autoHeight"
            hideTableSetting
            hideTableFormat
            hideTableActions
            hideRowHeightOptionMenu
          />
        </div>
      )}
      {(moreCount > 0 || lastChange) && (
        <span className="copilot-hint">
          {moreCount > 0 && `+${moreCount} more in All Alerts. `}
          {lastChange && (
            <>
              {lastChange.id} {lastChange.wasActive ? 'paused' : 'resumed'}, and the All Alerts table is updated.{' '}
              <Button
                variant="url"
                size="small"
                onClick={() => {
                  actions.setAlertActive(lastChange.id, lastChange.wasActive);
                  setLastChange(null);
                }}
              >
                Undo
              </Button>
            </>
          )}
        </span>
      )}
    </Reveal>
  );
}

export function CoverageReply({ strategyIds }) {
  const { actions } = useCopilot();
  const rows = getStrategies().filter((s) => strategyIds.includes(s.id));
  if (!rows.length) {
    return (
      <Reveal>
        <Heading>Every strategy is covered</Heading>
        <p>
          Each live strategy already has an active revenue or sell-through alert, so an underperforming price change will
          be flagged in time.
        </p>
      </Reveal>
    );
  }
  return (
    <Reveal>
      <Heading>Strategies without a performance alert</Heading>
      <Bullets
        items={[
          <>
            <strong>{rows.length}</strong> live strategies have no revenue or sell-through alert watching them.
          </>,
          'If a price change on any of them underperforms, nobody is told until the PCD has closed.',
        ]}
      />
      <StrategyTable rows={rows} title="Uncovered strategies" />
      <>
        <Heading>What I recommend</Heading>
        <Say>
          One <strong>revenue alert</strong> checked at every PCD close would cover all {rows.length} of them, and new
          strategies would be picked up automatically.
        </Say>
      </>
      <div className="copilot-actions">
        <Button variant="primary" size="small" onClick={() => actions.pickScenario('perf-revenue')}>
          Create Alert
        </Button>
        <Button variant="secondary" size="small" onClick={() => actions.expandCategory('performance')}>
          See Performance recommendations
        </Button>
      </div>
    </Reveal>
  );
}

export function ChannelReply({ channel }) {
  const { actions } = useCopilot();
  const [accepted, setAccepted] = useState(false);
  return (
    <div className="copilot">
      <p>
        {channel} dispatch is currently outside the Markdown module configuration. I can send this alert as an In-App
        notification and by Email to your team instead. Would you like me to set that up?
      </p>
      {accepted ? (
        <span className="copilot-hint">Done. Alerts I create will notify In-App and by Email.</span>
      ) : (
        <div className="copilot-actions">
          <Button
            variant="secondary"
            size="small"
            onClick={() => {
              setAccepted(true);
              actions.useDefaultChannels();
            }}
          >
            Yes, use In-App &amp; Email
          </Button>
        </div>
      )}
    </div>
  );
}

export function TextReply({ children, withCategories, withPrompts }) {
  return (
    <Reveal>
      {children}
      {withCategories && <CategoryChips />}
      {withPrompts && <PromptChips />}
    </Reveal>
  );
}
