// UC18 Strategy Health conversation, stages 2-4: the greeting card, the full-screen triage and
// deep diagnosis, and the ranked clone-based recovery options. Read/clone-only; the planner acts
// from the decision replies in Decisions.jsx.

import { useState } from 'react';
import { Alert } from 'impact-ui/Alert';
import { Button } from 'impact-ui/Button';
import { Card } from 'impact-ui/Card';
import { Chart } from 'impact-ui/Chart';
import { Checkbox } from 'impact-ui/Checkbox';
import { getCurrentUser } from '../../auth';
import {
  DATA_CHECKS,
  ELASTICITY_CURVE,
  KPIS,
  LAG_NOTICE,
  MIX_BANDS,
  MIX_INSIGHT,
  OBJECTIVE,
  PRICE_RESPONSE,
  SCENARIOS,
  STRATEGY,
} from '../../data/strategyHealth/seed';
import { decisionSummary, money, unitMoney, pct, pts, scenariosByRank, toneForScenario } from '../../data/strategyHealth/engine';
import { useHealthStore } from '../../data/strategyHealth/store';
import { useCanvas } from '../../data/strategyHealth/canvasStore';
import { PALETTE, TONE_FILL } from '../../data/strategyHealth/palette';
import { DecisionLock } from './Decisions';
import { Heading, Reveal, Say } from '../alertCopilot/conversation';
import { DualView, ObjectiveBadge, Pill, Pointers, SuggestChips, Tiles } from './parts';
import { DIAGNOSIS_FOLLOWUPS, OPTIONS_FOLLOWUPS } from './answers';
import { CheckCircleIcon, ErrorCircleIcon, PanelEditIcon, SparkleIcon, TargetIcon } from '../../icons';
import { useStrategyHealth } from './context';

const PERCENT_LABELS = { enabled: true, format: '{y}%', inside: false, crop: false, overflow: 'allow', style: { fontSize: '11px', fontWeight: '600', color: PALETTE.ink, textOutline: 'none' } };
// Same labels, but on a white pill and nudged up, so a plot line never cuts through the number.
const GM_LABELS = { ...PERCENT_LABELS, y: -2, backgroundColor: '#ffffff', borderColor: PALETTE.axis, borderWidth: 1, borderRadius: 4, padding: 3 };
// Shared look and feel for every chart in this flow.
const BASE_CHART = { showHeader: false, cardContainer: false, showExpandButton: false, showDownloadButton: false, xAxisTitle: '', yAxisTitle: '' };
const greetingName = () => `Hi ${getCurrentUser()?.name.split(' ')[0] ?? 'there'}`;

/** Stage 2: the compact greeting with one strategy card that starts the flow. */
export function GreetingReply() {
  const { actions } = useStrategyHealth();
  const { decision } = useHealthStore();
  const corrected = KPIS.find((k) => k.id === 'corrected');
  return (
    <Reveal>
      <Heading>{greetingName()}</Heading>
      <Say className="copilot-bubble sh-say">
        One live strategy needs your attention. Its PCD 1 actuals just loaded and it has drifted off plan. Here&apos;s the quick
        read; start when you&apos;re ready and I&apos;ll walk you through what happened and how to recover.
      </Say>
      <Card className="sh-greet-card" padding="0" minHeight="auto" clickable onClick={() => actions.diagnose()} aria-label={`Run the margin diagnosis for ${STRATEGY.name}`}>
        <div className="sh-greet-head">
          <span className="sh-greet-icon">
            <ErrorCircleIcon width={22} height={22} />
          </span>
          <div className="sh-greet-title">
            <strong>
              {STRATEGY.name} <span className="sh-muted">({STRATEGY.code})</span>
            </strong>
            <span className="sh-badges">
              <Pill tone="bad" label="Off plan · Confirmed" />
              <Pill tone="neutral" label="Re-opt sufficient: No" />
              <Pill tone="good" label="Data flags: Clear" />
            </span>
          </div>
        </div>
        <p className="sh-greet-summary">{STRATEGY.summary}</p>
        <div className="sh-greet-metrics">
          <div className="is-bad">
            <span>Re-optimized GM</span>
            <strong>{pct(corrected.gm)}</strong>
            <span>vs {pct(OBJECTIVE.gm)} objective</span>
          </div>
          <div>
            <span>Sell-through</span>
            <strong>{pct(corrected.st)}</strong>
            <span>vs {pct(OBJECTIVE.st)} goal</span>
          </div>
          <div>
            <span>Units on 50%+ off</span>
            <strong>{STRATEGY.forecastMultiple}x</strong>
            <span>of forecast</span>
          </div>
        </div>
        <div className="sh-greet-foot">
          <Button variant="tertiary" size="small" disabled={!!decision} onClick={(e) => { e.stopPropagation(); actions.dismiss(); }}>
            Dismiss
          </Button>
          <Button variant="primary" size="small" icon={<SparkleIcon width={14} height={14} />} onClick={(e) => { e.stopPropagation(); actions.diagnose(); }}>
            Run Margin Diagnosis
          </Button>
        </div>
      </Card>
    </Reveal>
  );
}

/** Shown instead of the alert once a decision is already on record. */
export function ResolvedReply() {
  const { actions } = useStrategyHealth();
  const { decision } = useHealthStore();
  return (
    <Reveal>
      <Heading>{greetingName()}</Heading>
      <Say className="copilot-bubble sh-say">
        {STRATEGY.name} ({STRATEGY.code}) is already handled, so there&apos;s nothing waiting on you.
      </Say>
      <p className="sh-resolved">
        <CheckCircleIcon width={18} height={18} />
        <span>
          {decisionSummary(decision)}
          {decision?.at ? ` · ${decision.at}` : ''}
        </span>
      </p>
      <div className="copilot-actions">
        <Button variant="secondary" size="small" onClick={() => actions.diagnose()}>
          Revisit the diagnosis
        </Button>
      </div>
    </Reveal>
  );
}

const KPI_TONE = { good: 'is-good', warn: 'is-warn', bad: 'is-bad', neutral: 'is-neutral' };

function KpiCards() {
  return (
    <div className="sh-kpi-grid">
      {KPIS.map((k) => (
        <div key={k.id} className={`sh-kpi ${KPI_TONE[k.tone]}`}>
          <span className="sh-kpi-label">{k.label}</span>
          <div className="sh-kpi-pair">
            <span>
              {/* ST stays neutral ink; only GM takes the rose tint when it misses the objective. */}
              <strong>{pct(k.st)}</strong> ST
            </span>
            <span>
              <strong className={k.gm < OBJECTIVE.gm ? 'is-bad' : ''}>{pct(k.gm)}</strong> GM
            </span>
          </div>
          <span className="sh-kpi-note">{k.note}</span>
        </div>
      ))}
    </div>
  );
}

/** Healthy bands (below 50% off) read periwinkle; the 50%+ bleed bands read rose. */
const isBleedBand = (b) => b.actual >= 0 && (b.band === '50–59%' || b.band === '60%+');

function MixTable() {
  const rows = [
    ['Band GM %', (b) => pct(b.gm), (b) => (b.gm < 0 ? 'is-bad' : ''), null],
    ['Forecast mix %', (b) => pct(b.forecast), () => 'is-muted', '100%'],
    ['Actual mix %', (b) => pct(b.actual), (b) => (isBleedBand(b) ? 'is-bad' : ''), '100%'],
  ];
  return (
    <div className="sh-mix-table" style={{ gridTemplateColumns: `150px repeat(${MIX_BANDS.length}, minmax(0, 1fr)) 64px` }}>
      <span className="sh-mix-corner">Discount band</span>
      {MIX_BANDS.map((b) => (
        <span key={b.band} className="sh-mix-band">
          {b.band}
        </span>
      ))}
      <span className="sh-mix-band sh-mix-total">Total</span>
      {rows.map(([label, read, cls, total]) => (
        <div key={label} className="sh-mix-row" style={{ display: 'contents' }}>
          <span className="sh-mix-rowhead">{label}</span>
          {MIX_BANDS.map((b) => (
            <span key={b.band} className={`sh-mix-cell ${cls(b)}`}>
              {read(b)}
            </span>
          ))}
          <span className="sh-mix-cell sh-mix-total">{total ?? '—'}</span>
        </div>
      ))}
    </div>
  );
}

/** Root cause A: Actual unit response vs. the ADA elasticity model, by discount depth. */
function ElasticityChart() {
  const { depths, ada, actual, bleedFrom } = ELASTICITY_CURVE;
  const series = [
    { name: 'ADA elasticity model', type: 'line', data: ada, color: PALETTE.slateLine, dashStyle: 'Dash', lineWidth: 2, marker: { enabled: false } },
    { name: 'Actual unit response', type: 'line', data: actual, color: PALETTE.roseLine, lineWidth: 2.5, marker: { enabled: true, radius: 3 } },
  ];
  return (
    <Chart
      {...BASE_CHART}
      graphType="line"
      height={220}
      chartMarginBottom={48}
      xAxisCategories={depths}
      seriesData={series}
      xAxisOptions={{
        lineColor: PALETTE.axis,
        plotBands: [{ from: bleedFrom - 0.5, to: depths.length - 0.5, color: 'rgba(238, 169, 194, 0.16)', label: { text: '50%+ off · bleed zone', style: { color: '#a3466c', fontSize: '10px' }, align: 'center' } }],
      }}
      yAxisOptions={{ min: 0, gridLineColor: PALETTE.grid, title: { text: 'Units sold (indexed)' }, labels: { style: { color: PALETTE.muted } } }}
      legendOptions={{ enabled: true, align: 'left', verticalAlign: 'top' }}
      customTooltipFormatter={(ctx) => `${ctx.series.name} at ${ctx.x}: <b>${ctx.y}</b>`}
    />
  );
}

function MixChart() {
  // Actual bars: periwinkle in the healthy bands, rose once the band is a 50%+ bleed band.
  const actual = MIX_BANDS.map((b) => ({ y: b.actual, color: isBleedBand(b) ? PALETTE.rose : PALETTE.periwinkle }));
  const series = [
    { name: 'Forecast mix %', data: MIX_BANDS.map((b) => b.forecast), color: PALETTE.slate, dataLabels: PERCENT_LABELS },
    { name: 'Actual mix %', color: PALETTE.periwinkle, data: actual, dataLabels: PERCENT_LABELS },
    // Band GM % overlaid as a line on a right axis, tying the 42% volume spike to the -14% margin.
    {
      name: 'Band GM %',
      type: 'line',
      yAxis: 1,
      data: MIX_BANDS.map((b) => b.gm),
      color: PALETTE.muted,
      lineWidth: 2,
      marker: { enabled: true, radius: 3 },
      dataLabels: { enabled: false },
    },
  ];
  return (
    <Chart
      {...BASE_CHART}
      graphType="column"
      height={250}
      chartMarginBottom={54}
      xAxisCategories={MIX_BANDS.map((b) => b.band)}
      seriesData={series}
      xAxisOptions={{ lineColor: PALETTE.axis }}
      yAxisOptions={{ min: 0, max: 50, tickPositions: [0, 25, 50], gridLineColor: PALETTE.grid, labels: { format: '{value}%' } }}
      yAxisRightOptions={{ min: -20, max: 50, tickPositions: [-20, 0, 25, 50], gridLineWidth: 0, labels: { format: '{value}%', style: { color: PALETTE.muted } }, plotLines: [{ value: 0, color: PALETTE.slate, width: 1 }] }}
      yAxisTitleRight=""
      legendOptions={{ enabled: true, align: 'left', verticalAlign: 'top' }}
      customTooltipFormatter={(ctx) => `${ctx.series.name}: <b>${ctx.y}%</b>`}
    />
  );
}

/** Stage 3: full-screen triage and deep diagnosis. */
export function DiagnosisReply() {
  const { actions } = useStrategyHealth();
  const { decision } = useHealthStore();
  const { draft } = useCanvas();
  // An approved clone takes over the live strategy, so there's nothing left to bulk edit.
  const bulkLocked = decision?.action === 'approved';
  const draftPill = draft && !bulkLocked && <Pill tone="good" label={`Draft saved · ${draft.count} discount${draft.count === 1 ? '' : 's'}`} />;
  const optimizer = KPIS.find((k) => k.id === 'optimizer');
  const corrected = KPIS.find((k) => k.id === 'corrected');
  return (
    <Reveal>
      <Say className="copilot-bubble sh-say">
        Here&apos;s the full read on {STRATEGY.name} at {STRATEGY.pcd}. I confirmed it really is off plan, checked the data is clean, then
        traced exactly where the margin is going.
      </Say>

      <Alert
        severity="error"
        className="sh-alert is-critical"
        subtleBackground
        title="Re-optimization sufficient: NO"
        description={`Off plan, confirmed. The re-optimized plan projects ${pct(optimizer.gm)} GM in the optimizer but re-scores to ${pct(corrected.gm)} GM on corrected demand, against a ${pct(OBJECTIVE.gm)} GM objective.`}
      />

      <div className="sh-section">
        <span className="copilot-eyebrow">Reconciled KPIs · four-point view</span>
        <KpiCards />
        <span className="copilot-footnote">
          The {pts(optimizer.gm - corrected.gm)} optimizer-to-corrected GM gap is what makes re-optimization insufficient, and it
          sets the target in the Padded GM option.
        </span>
      </div>

      <Alert
        severity="success"
        className="sh-alert is-positive"
        subtleBackground
        title="Data integrity: Clear"
        description={`No data flags: ${DATA_CHECKS.join(', ')}. The recovery options below are safe to generate.`}
      />

      <div className="sh-section">
        <span className="copilot-eyebrow">Root cause A · price responsiveness</span>
        <Alert
          severity="warning"
          className="sh-alert is-caution"
          subtleBackground
          title="Price responsiveness alert"
          description={PRICE_RESPONSE.detail}
        />
        <ElasticityChart />
        <div className="copilot-actions">
          <Button variant="secondary" size="small" disabled={bulkLocked} icon={<PanelEditIcon width={14} height={14} />} onClick={() => actions.bulkEdit('50')}>
            {PRICE_RESPONSE.nextStep}
          </Button>
          {draftPill}
        </div>
      </div>

      <div className="sh-section">
        <span className="copilot-eyebrow">Root cause B · sales mix shift to loss-making bands</span>
        <p className="sh-insight is-lead">{MIX_INSIGHT}</p>
        <MixTable />
        <MixChart />
        <Alert severity="info" className="sh-alert is-info" subtleBackground title="Post-recommendation model lag notice" description={LAG_NOTICE} />
      </div>

      <div className="copilot-actions sh-diagnosis-actions">
        <Button variant="primary" size="small" icon={<TargetIcon width={14} height={14} />} onClick={() => actions.options()}>
          Simulate Recovery Options
        </Button>
        <Button variant="secondary" size="small" disabled={bulkLocked} icon={<PanelEditIcon width={14} height={14} />} onClick={() => actions.bulkEdit('60')}>
          Bulk-edit 60%+ items
        </Button>
        {draftPill}
      </div>
      <SuggestChips list={DIAGNOSIS_FOLLOWUPS} />
    </Reveal>
  );
}

function ScenarioCard({ scenario, selected, onToggle }) {
  const { actions } = useStrategyHealth();
  return (
    <Card className={`sh-scenario${scenario.recommended ? ' is-recommended' : ''}`} padding="0" minHeight="auto">
      <div className="sh-scenario-head">
        <span className={`sh-rank is-${toneForScenario(scenario)}`}>#{scenario.rank}</span>
        <div className="sh-scenario-title">
          <strong>{scenario.name}</strong>
          {/* No subtitle: the bullets below carry the distinct detail, not a restated tagline. */}
        </div>
      </div>
      <div className="sh-badges">
        {scenario.recommended && <Pill tone="good" label="Recommended" />}
        <ObjectiveBadge scenario={scenario} />
      </div>
      <DualView scenario={scenario} />
      <Tiles
        rows={[
          ['Net sales', money(scenario.netSales)],
          ['Markdown', money(scenario.markdown)],
          ['AUR', unitMoney(scenario.aur)],
          ['AUM', unitMoney(scenario.aum)],
        ]}
      />
      <Pointers items={scenario.pointers} />
      <div className="sh-scenario-foot">
        <Checkbox label="Compare" checked={selected} onChange={() => onToggle(scenario.cloneId)} />
        <Button variant={scenario.recommended ? 'primary' : 'secondary'} size="small" onClick={() => actions.review(scenario.cloneId)}>
          {scenario.cta}
        </Button>
      </div>
    </Card>
  );
}

function CorrectedGmChart({ ranked }) {
  const series = [
    {
      name: 'Corrected GM %',
      color: PALETTE.mint,
      data: ranked.map((s) => ({ y: s.corr.gm, color: TONE_FILL[toneForScenario(s)] })),
      dataLabels: GM_LABELS,
    },
  ];
  return (
    <Chart
      {...BASE_CHART}
      graphType="column"
      height={220}
      chartMarginBottom={40}
      xAxisCategories={ranked.map((s) => s.short)}
      seriesData={series}
      xAxisOptions={{ lineColor: PALETTE.axis }}
      yAxisOptions={{
        min: 0,
        max: 30,
        tickPositions: [0, 10, 20, 30],
        gridLineColor: PALETTE.grid,
        labels: { format: '{value}%' },
        plotLines: [
          { value: OBJECTIVE.gm, color: PALETTE.primary, width: 1.5, dashStyle: 'Dash', zIndex: 3, label: { text: `${OBJECTIVE.gm}% GM objective`, align: 'right', style: { color: PALETTE.primary, fontSize: '10px' } } },
        ],
      }}
      legendOptions={{ enabled: false }}
      customTooltipFormatter={(ctx) => `Corrected GM: <b>${ctx.y}%</b>`}
    />
  );
}

/** Stage 4: the ranked clone-based recovery scenarios, with a sticky bar for compare and copy. */
export function OptionsReply() {
  const { actions } = useStrategyHealth();
  const { decision } = useHealthStore();
  const ranked = scenariosByRank();
  const [selected, setSelected] = useState(() => SCENARIOS.filter((s) => s.rank <= 2).map((s) => s.cloneId));
  const toggle = (cloneId) => setSelected((prev) => (prev.includes(cloneId) ? prev.filter((x) => x !== cloneId) : [...prev, cloneId]));
  const recommended = ranked[0];
  // Settings are copied from the best-ranked ticked clone, or the recommended one.
  const copySource = ranked.find((s) => selected.includes(s.cloneId)) ?? recommended;
  return (
    <Reveal>
      <Say className="copilot-bubble sh-say">
        I cloned {STRATEGY.code}, applied each recovery as a strategy-level patch, re-ran the optimizer and re-scored on corrected
        demand. Here are four options, ranked on how close they land to your {pct(OBJECTIVE.gm)} GM and {pct(OBJECTIVE.st)} ST
        goals. The {recommended.name} is my pick.
      </Say>
      <div className="sh-section">
        <span className="copilot-eyebrow">Corrected GM vs. objective</span>
        <CorrectedGmChart ranked={ranked} />
      </div>
      {/* One block, so the action bar stays pinned while any card is on screen. */}
      <div className="sh-scenarios">
        <div className="sh-scenario-grid">
          {ranked.map((s) => (
            <ScenarioCard key={s.cloneId} scenario={s} selected={selected.includes(s.cloneId)} onToggle={toggle} />
          ))}
        </div>
        <div className="sh-sticky-bar">
          <Button variant="primary" size="small" disabled={selected.length < 2} onClick={() => actions.compare(selected)}>
            Compare Selected ({selected.length})
          </Button>
          <Button variant="secondary" size="small" disabled={!!decision} onClick={() => actions.copy(copySource.cloneId)}>
            Copy {copySource.short} Settings to Live Draft
          </Button>
          {selected.length < 2 && <span className="copilot-hint">Tick two or more to compare.</span>}
          <DecisionLock />
        </div>
      </div>
      <SuggestChips list={OPTIONS_FOLLOWUPS} />
    </Reveal>
  );
}
