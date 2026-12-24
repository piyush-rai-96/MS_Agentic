import { useMemo, useState } from 'react';
import { Button } from 'impact-ui/Button';
import { Card } from 'impact-ui/Card';
import { Chart } from 'impact-ui/Chart';
import { Input } from 'impact-ui/Input';
import {
  formatUnits,
  formatWeeks,
  limitText,
  METRICS,
  metricText,
  shortDate,
  sumMoney,
  sumUnits,
  thresholdError,
  thresholdOptions,
} from '../../data/autoClearance/engine';
import { useClearanceStore } from '../../data/autoClearance/store';
import { AnalyticsIcon, CheckCircleIcon } from '../../icons';
import { Heading, Reveal, Say } from '../alertCopilot/conversation';
import { GuidedQuestions } from '../alertCopilot/SetupQuestions';
import { Suggestions } from './ClassRows';
import { useClearance } from './context';
import { blockerText, nextAsk, nextStep, setupAsks, timingText } from './insights';

/** The user's own limit, for when none of the suggested ones fits. */
function OwnLimit({ item, onChoose }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState(null);
  const submit = () => {
    const problem = thresholdError(item, Number(value));
    if (problem) setError(problem);
    else onChoose({ value: Number(value) });
  };
  return (
    <div className="copilot-own" onKeyDown={(e) => e.key === 'Enter' && e.target.tagName === 'INPUT' && submit()}>
      <div className="copilot-own-row">
        <Input
          label="Or enter your own"
          type="number"
          size="small"
          value={value}
          onChange={(e) => {
            setError(null);
            setValue(e.target.value);
          }}
        />
        <Button variant="secondary" size="small" disabled={value === ''} onClick={submit}>
          Replay this
        </Button>
      </div>
      {error && <span className="copilot-error">{error}</span>}
    </div>
  );
}

/** Iris names the one condition to move and what each value would do. */
export function TuneReply({ tuneId }) {
  const { tunes, actions } = useClearance();
  const { item, value, status } = tunes[tuneId];
  const store = useClearanceStore();
  const { condition } = item.blocking;
  const { label } = METRICS[condition.metric];
  const question = {
    title: `${label} limit`,
    prompt: `How far should I move the ${label.toLowerCase()} limit?`,
    note: "it is the smallest change that catches it in tomorrow's run",
    answer: value == null ? '' : limitText(condition, value),
    options: thresholdOptions(item).map((o) => ({
      id: String(o.value),
      label: `${limitText(condition, o.value).replace(/^./, (c) => c.toUpperCase())}`,
      hint: `starts ${shortDate(o.after.startsOn)}, ${o.fits ? `full ${item.config.weeks} weeks` : `${formatWeeks(o.after.runway)} of ${item.config.weeks}`}`,
      recommended: o.recommended,
      selected: o.value === value,
      patch: { value: o.value },
    })),
  };
  return (
    <Reveal>
      <Say className="copilot-bubble">
        One condition holds {item.className} back: {blockerText(item)}. {timingText(item)}
        {!item.deficit && ' I would leave it, but here is what a change would do.'}
      </Say>
      <GuidedQuestions
        title="One question"
        keys={['value']}
        questions={[question]}
        index={value == null ? 0 : 1}
        closed={status !== 'open'}
        onChoose={(_, patch) => actions.tryValue(tuneId, patch.value)}
        renderExtra={(_, onChoose) => <OwnLimit item={item} onChoose={onChoose} />}
      />
      <Suggestions asks={(asked) => setupAsks(store, item.config.id, asked, 'tune')} />
    </Reveal>
  );
}

// ---------- Replay ----------

const LINE = { reading: '#4259ee', now: '#b4bac7', proposed: '#3bb273' };

/** The blocking metric over the replayed weeks, against the current and proposed limits. */
function ReplayChart({ result, condition }) {
  const { label, format } = METRICS[condition.metric];
  const series = useMemo(
    () => [
      { name: label, data: result.weeks.map((w) => w.reading), color: LINE.reading },
      { name: 'Current limit', data: result.weeks.map(() => condition.min), color: LINE.now, dashStyle: 'Dash', marker: { enabled: false } },
      { name: 'Proposed limit', data: result.weeks.map(() => result.value), color: LINE.proposed, dashStyle: 'Dash', marker: { enabled: false } },
    ],
    [result, condition, label],
  );
  const values = [...result.weeks.map((w) => w.reading), condition.min, result.value];
  const pad = (Math.max(...values) - Math.min(...values)) * 0.15 || 1;
  return (
    <div className="copilot-insight-chart">
      <span className="copilot-hint">
        <strong>{metricText(condition)}, replayed week by week.</strong>{' '}
        {result.firstWeek
          ? `With the new limit it would first have triggered in the week of ${shortDate(result.firstWeek)}. With the current one it never did.`
          : 'Neither limit would have triggered it in these 8 weeks.'}
      </span>
      <Chart
        graphType="line"
        showHeader={false}
        cardContainer={false}
        showExpandButton={false}
        showDownloadButton={false}
        height={220}
        chartMarginBottom={78}
        xAxisTitle=""
        yAxisTitle=""
        xAxisCategories={result.weeks.map((w) => shortDate(w.date))}
        seriesData={series}
        yAxisOptions={{
          min: Math.max(0, Math.min(...values) - pad),
          max: Math.max(...values) + pad,
          labels: {
            formatter() {
              return +this.value.toFixed(1);
            },
          },
        }}
        customTooltipFormatter={(ctx) => `${ctx.series.name}: <b>${format(ctx.y)}</b>`}
      />
    </div>
  );
}

function BeforeAfter({ rows }) {
  return (
    <div className="clearance-compare">
      <span />
      <span className="copilot-eyebrow">Today</span>
      <span className="copilot-eyebrow">With the change</span>
      {rows.map(([label, before, after]) => (
        <div key={label} className="clearance-compare-row">
          <span className="copilot-muted">{label}</span>
          <span>{before}</span>
          <strong>{after}</strong>
        </div>
      ))}
    </div>
  );
}

const runwayText = ({ runway, config }) => (runway == null ? 'Not expected' : `${formatWeeks(runway)} (needs ${config.weeks})`);

export function ReplayReply({ tuneId, run, result, item }) {
  const { tunes, actions, isAdmin } = useClearance();
  const store = useClearanceStore();
  const { dataHealthy } = store;
  const tune = tunes[tuneId];
  const live = tune?.status === 'open' && tune.run === run;
  const { condition } = item.blocking;
  const { after, added, outcome } = result;
  const { current, proposed } = outcome;

  let verdict = `This doesn't quite do it. ${item.className} would start on ${after.startsOn ? shortDate(after.startsOn) : 'no known date'}, ${formatWeeks(after.deficit)} short of a full clearance.`;
  if (after.startsOn && !after.deficit) {
    verdict = `This works. ${item.className} would start ${shortDate(after.startsOn)}, ${result.daysEarlier} days sooner, and get its full ${item.config.weeks} weeks.`;
  } else if (!after.startsOn) {
    verdict = `This wouldn't help. ${item.className} still isn't expected to trigger.`;
  }
  const others = added.filter((i) => i.id !== item.id);

  let outcomeLabel = 'Replaced by a newer replay below.';
  if (tune?.run === run && tune.status === 'applied') outcomeLabel = 'Published.';
  else if (tune?.run === run && tune.status === 'pending') outcomeLabel = 'Sent for approval.';
  else if (tune?.status === 'closed') outcomeLabel = 'Closed without changes.';

  return (
    <Reveal>
      <Say className="copilot-bubble">{verdict}</Say>
      <Card className="copilot-review" padding="0" minHeight="auto">
        <header className="copilot-review-head">
          <span className="copilot-review-icon">
            <AnalyticsIcon width={20} height={20} />
          </span>
          <span className="copilot-review-title">
            <strong>
              {METRICS[condition.metric].label}: {limitText(condition)} → {limitText(condition, result.value)}
            </strong>
            <span>
              {item.config.name}, v{item.config.version}. Nothing else in the rule changes.
            </span>
          </span>
        </header>
        <ReplayChart result={result} condition={condition} />
        <BeforeAfter
          rows={[
            ['Starts', item.startsOn ? shortDate(item.startsOn) : 'Not expected', after.startsOn ? shortDate(after.startsOn) : 'Not expected'],
            ['Time to sell', runwayText(item), runwayText(after)],
            ['Too late to finish, in this setup', result.lateBefore, result.lateAfter],
            ...(current && proposed
              ? [
                  ['Sell-through, estimated', `${current.st.toFixed(1)}%`, `${proposed.st.toFixed(1)}%`],
                  ['Margin, estimated', `${current.gm.toFixed(1)}%`, `${proposed.gm.toFixed(1)}%`],
                  ['Units left over, estimated', formatUnits(current.leftover), formatUnits(proposed.leftover)],
                ]
              : []),
          ]}
        />
        <div className="clearance-notes">
          <span className="copilot-hint">
            {added.length
              ? `Tomorrow's run would add ${added.map((i) => i.className).join(', ')}: ${formatUnits(sumUnits(added))} units worth ${sumMoney(added)}.`
              : "Tomorrow's run would not add anything yet."}
            {others.length > 0 && ` ${others.length} of those ${others.length === 1 ? 'is' : 'are'} a side effect of this change.`}
          </span>
          <span className="copilot-hint">
            {proposed
              ? `Estimates come from ${outcome.cohort} completed ${item.department} clearances that ran for a similar time.`
              : `Only ${outcome.cohort} completed ${item.department} ${outcome.cohort === 1 ? 'clearance' : 'clearances'} to compare with, too few to estimate sell-through or margin. The dates above are exact.`}
          </span>
        </div>
        <div className="copilot-review-foot">
          {live ? (
            <>
              <div className="copilot-actions">
                <Button variant="primary" size="small" disabled={!dataHealthy} onClick={() => actions.publish(tuneId)}>
                  {isAdmin ? `Publish as v${item.config.version + 1}` : 'Send for approval'}
                </Button>
                <Button variant="tertiary" size="small" onClick={() => actions.dismissTune(tuneId)}>
                  Keep the current rule
                </Button>
              </div>
              <span className="copilot-hint">
                {dataHealthy
                  ? `${isAdmin ? "Applies from tomorrow's run and can be undone." : 'Nothing changes until an admin publishes it.'} To compare, type another number, such as “${thresholdOptions(item).at(-1).value}”.`
                  : 'A data issue is open, so changes are on hold.'}
              </span>
            </>
          ) : (
            <span className="copilot-outcome">{outcomeLabel}</span>
          )}
        </div>
      </Card>
      <Suggestions asks={(asked) => setupAsks(store, item.config.id, asked, 'replay')} />
    </Reveal>
  );
}

/** After publishing or submitting: what changed, how to undo it, and what comes next. */
export function ChangeResultReply({ proposalId }) {
  const store = useClearanceStore();
  const { actions } = useClearance();
  const proposal = store.proposals.find((p) => p.id === proposalId);
  const config = store.configs.find((c) => c.id === proposal.configId);
  const [next] = useState(() => nextStep(store));
  const applied = proposal.status === 'applied';
  const undone = applied && config.version !== proposal.version;
  return (
    <Reveal>
      <div>
        <div className="copilot-success-head">
          <CheckCircleIcon width={22} height={22} />
          <Heading>{applied ? 'The new rule is saved' : 'Sent for approval'}</Heading>
        </div>
        <Say>
          {applied
            ? `${config.name} is on v${proposal.version} from tomorrow's run. ${proposal.replay.after.className} will ${
                proposal.replay.after.triggered ? 'be picked up then' : `follow on ${shortDate(proposal.replay.after.startsOn)}`
              }.`
            : `An admin can now publish this change to ${config.name}. Until then v${config.version} stays in force.`}
        </Say>
      </div>
      <Card className="copilot-config" padding="0" minHeight="auto">
        <div className="copilot-success-keys clearance-keys">
          {[
            ['Setup', config.name],
            ['Version', applied ? `v${proposal.baseVersion} → v${proposal.version}` : `v${proposal.baseVersion}, change pending`],
            ['Change', proposal.summary],
          ].map(([label, value]) => (
            <div key={label}>
              <span>{label}</span>
              <strong>{value}</strong>
            </div>
          ))}
        </div>
      </Card>
      <div>
        <div className="copilot-actions">
          <Button variant="primary" size="small" onClick={() => actions.viewOnPage(config.id)}>
            View on Auto Clearance page
          </Button>
          {applied && !undone && (
            <Button variant="tertiary" size="small" onClick={() => actions.restore(config.id, proposal.baseVersion)}>
              Undo change
            </Button>
          )}
        </div>
        <Suggestions asks={() => nextAsk(next)} />
      </div>
    </Reveal>
  );
}
