import { useState } from 'react';
import { Badge } from 'impact-ui/Badge';
import { Button } from 'impact-ui/Button';
import { Card } from 'impact-ui/Card';
import { Chips } from 'impact-ui/Chips';
import { ProgressBar } from 'impact-ui/ProgressBar';
import {
  clusterNames,
  exitBucket,
  exitWindowMeta,
  formatMoney,
  formatUnits,
  GAP_TYPES,
  listOpportunities,
  recommendedAction,
  resolutionLabel,
  shortReason,
  strategyLabel,
} from '../../data/opportunityScan/engine';
import { dateLabel, impactOf, MAP_MAX_DISCOUNT } from '../../data/opportunityScan/strategyPlan';
import { useOpportunityStore } from '../../data/opportunityScan/store';
import { useClearanceStore } from '../../data/autoClearance/store';
import { Bullets, Reveal, Say } from '../alertCopilot/conversation';
import { ChevronRightIcon, ClearanceIcon, DashboardIcon, ShieldOutlineIcon } from '../../icons';
import { answerFor, followUps, nextSteps, pathText, pct } from './answers';
import { useOpportunity } from './context';

export const GAP_ICONS = { uncovered: ShieldOutlineIcon, rule: ClearanceIcon, store: DashboardIcon };

export const useScan = () => listOpportunities(useOpportunityStore(), useClearanceStore());

export function GapBadges({ opp }) {
  const gap = GAP_TYPES[opp.gapType];
  return (
    <span className="opp-badges">
      <Badge label={gap.label} color={gap.color} variant="subtle" size="small" />
      <Badge label={opp.urgency.label} color={opp.urgency.color} variant="stroke" size="small" />
      {opp.map && <Badge label="MAP" color="info" variant="stroke" size="small" />}
    </span>
  );
}

export function ScopeFacts({ opp }) {
  const facts = [
    ['Styles (CPID)', formatUnits(opp.cpids)],
    ['Stores', formatUnits(opp.stores)],
    ['Units', formatUnits(opp.units)],
    ['Retail $ at risk', formatMoney(opp.value)],
    ['Weeks to exit', opp.weeksToExit ?? 'No exit date'],
  ];
  return (
    <dl className="opp-facts">
      {facts.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export const excludedText = (opp) =>
  opp.excluded?.length ? opp.excluded.map((e) => `${formatUnits(e.units)} units skipped: ${e.reason}`).join(' · ') : null;

export function OppSuggestions({ list }) {
  const { actions } = useOpportunity();
  if (!list.length) return null;
  return (
    <div className="copilot-prompts clearance-suggestions">
      {list.map((q) => (
        <Chips
          key={q.id}
          className="copilot-prompt"
          label={q.label}
          icon={<ChevronRightIcon width={16} height={16} />}
          onClick={() => actions.ask(q)}
        />
      ))}
    </div>
  );
}

/** One opportunity as a card. The body opens the detail; Review builds the strategy. Both silent. */
const insightText = (opp) => {
  if (opp.gapType === 'uncovered') return `On hand ${opp.ageWeeks} wks · ${opp.wos} wks of supply, ${opp.weeksToExit} to exit`;
  return shortReason(opp);
};

export function OppCard({ opp }) {
  const { actions } = useOpportunity();
  const resolution = useOpportunityStore().drafts[opp.id] ?? useOpportunityStore().storeAdds[opp.id];
  const Icon = GAP_ICONS[opp.gapType];
  const stLabel = opp.st != null ? `Sell-through ${opp.st}%${opp.planSt != null ? ` vs ${opp.planSt}% plan` : ''}` : null;
  const reviewLabel = opp.gapType === 'store' ? 'Review store coverage' : 'Review & build strategy';
  return (
    <Card
      className={`opp-card is-${opp.urgency.id}`}
      padding="0"
      minHeight="auto"
      clickable
      onClick={() => actions.open(opp.id)}
      aria-label={`Explore ${opp.productGroup}`}
    >
      <div className="opp-card-head">
        <span className="opp-line-icon">
          <Icon width={16} height={16} />
        </span>
        <span className="opp-card-title">{opp.productGroup}</span>
        <span className="opp-card-risk">
          <strong>{formatMoney(opp.value)}</strong>
          <span className="opp-card-risk-label">at risk</span>
          <span className={`opp-row-time is-${opp.urgency.id}`}>
            {opp.weeksToExit == null ? 'No exit date' : `${opp.weeksToExit} wks left`}
          </span>
        </span>
      </div>
      <span className="opp-badges">
        <Badge label={GAP_TYPES[opp.gapType].label} color={GAP_TYPES[opp.gapType].color} variant="subtle" size="small" />
        {opp.map && <Badge label="MAP" color="info" variant="stroke" size="small" />}
        {resolution && <Badge label="In a draft" color="success" variant="stroke" size="small" />}
      </span>
      <p className="opp-card-insight">{insightText(opp)}</p>
      {stLabel && (
        <ProgressBar
          value={Math.min(100, opp.st)}
          customLabel={stLabel}
          showTime={false}
          status={opp.planSt != null && opp.st < opp.planSt ? 'remaining' : 'completed'}
        />
      )}
      <div className="opp-card-metrics">
        <span>{formatUnits(opp.units)} units</span>
        <span>{formatUnits(opp.stores)} stores</span>
        <span>{opp.cpids} styles</span>
      </div>
      <div className="opp-card-foot">
        <Button
          variant="primary"
          size="small"
          icon={<ChevronRightIcon width={14} height={14} />}
          onClick={(e) => {
            e.stopPropagation();
            actions.review(opp.id);
          }}
        >
          {reviewLabel}
        </Button>
      </div>
    </Card>
  );
}

const joinWords = (words) =>
  words.length <= 1 ? words[0] ?? '' : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;

/**
 * A 1–2 line business read on an exit-window bucket: what the shared objective is (driven by how
 * much selling time is left), and why these classes are grouped (same exit window and store
 * footprint, so one strategy can clear them together).
 */
function bucketContext(bucket, items) {
  const clusters = clusterNames(items);
  const where = clusters.length ? ` They share the ${joinWords(clusters)} store ${clusters.length > 1 ? 'clusters' : 'cluster'}, so one strategy can clear them together.` : ' One strategy can clear them together.';
  if (bucket.id === 'none') {
    return `No exit date is set, so these are lower-urgency — worth watching rather than marking down today.${where}`;
  }
  const intent =
    bucket.order <= 4
      ? 'Least selling time left, so the objective is to clear this stock before it strands.'
      : bucket.order <= 8
        ? 'Some runway remains, so the objective is to balance sell-through against margin.'
        : 'Most runway of the open stock, so a measured markdown — or a clearance rule — can recover it.';
  return `${intent}${where}`;
}

/** Opportunities grouped by 2-week exit window, each group headed with its subtotal and context. */
export function GroupedOpps({ rows }) {
  const byId = new Map();
  rows.forEach((o) => {
    const id = exitBucket(o);
    if (!byId.has(id)) byId.set(id, []);
    byId.get(id).push(o);
  });
  const groups = [...byId.entries()]
    .map(([id, items]) => ({ bucket: exitWindowMeta(id), items }))
    .sort((a, b) => a.bucket.order - b.bucket.order);
  if (!groups.length) return <p className="opp-empty">Nothing open in this group.</p>;
  return (
    <>
      {groups.map(({ bucket, items }) => (
        <div key={bucket.id} className="opp-group">
          <div className="opp-group-head">
            <span>{bucket.label}</span>
            <span>
              {items.length} · {formatMoney(items.reduce((s, o) => s + o.value, 0))} at risk
            </span>
          </div>
          <p className="opp-group-context">{bucketContext(bucket, items)}</p>
          <div className="opp-card-grid">
            {items.map((opp) => (
              <OppCard key={opp.id} opp={opp} />
            ))}
          </div>
        </div>
      ))}
    </>
  );
}

export function FilterReply({ gapType }) {
  const { open } = useScan();
  const rows = open.filter((o) => o.gapType === gapType);
  const gap = GAP_TYPES[gapType];
  return (
    <Reveal>
      <Say className="copilot-bubble">
        {rows.length
          ? `${rows.length} ${gap.label.toLowerCase()} ${rows.length === 1 ? 'opportunity' : 'opportunities'}, worth ${formatMoney(rows.reduce((s, o) => s + o.value, 0))}. ${gap.hint}.`
          : `No ${gap.label.toLowerCase()} opportunities are open right now.`}
      </Say>
      {rows.length > 0 && <GroupedOpps rows={rows} />}
    </Reveal>
  );
}

export function ExcludedReply() {
  const { open } = useScan();
  const [rows] = useState(() => open.filter((o) => o.excluded?.length));
  return (
    <Reveal>
      <Say className="copilot-bubble">
        I keep eligible stock out of an opportunity when a promotion, a fresh receipt or a client exclusion covers it. The units stay visible so nothing is lost.
      </Say>
      {rows.length > 0 && (
        <Card className="copilot-summary opp-summary" padding="0" minHeight="auto">
          {rows.map((opp) => (
            <div key={opp.id} className="opp-line">
              <span className="opp-line-body">
                <strong>{opp.productGroup}</strong>
                <span className="opp-line-meta">{excludedText(opp)}</span>
              </span>
            </div>
          ))}
        </Card>
      )}
    </Reveal>
  );
}

export function DismissedReply() {
  const { actions } = useOpportunity();
  const dismissed = Object.entries(useOpportunityStore().dismissed);
  return (
    <Reveal>
      <Say className="copilot-bubble">
        {dismissed.length
          ? `You have dismissed ${dismissed.length} ${dismissed.length === 1 ? 'opportunity' : 'opportunities'}. Each stays hidden until its retail $ at risk grows past the re-alert threshold.`
          : 'Nothing is dismissed. Dismissed opportunities are listed here with their reason.'}
      </Say>
      {dismissed.length > 0 && (
        <Card className="copilot-summary opp-summary" padding="0" minHeight="auto">
          {dismissed.map(([id, d]) => (
            <div key={id} className="opp-line">
              <span className="opp-line-body">
                <strong>{d.name}</strong>
                <span className="opp-line-meta">
                  Reason: {d.reason} · dismissed at {formatMoney(d.value)}
                </span>
              </span>
              <Button variant="secondary" size="small" onClick={() => actions.restore(id)}>
                Restore
              </Button>
            </div>
          ))}
        </Card>
      )}
    </Reveal>
  );
}

function ImpactSection({ opp, impact }) {
  const exit = impact.hasExit ? dateLabel(impact.end) : 'week 8';
  return (
    <div className="opp-detail-section">
      <span className="copilot-eyebrow">Business impact</span>
      <div className="opp-impact">
        <div className="opp-impact-tile is-risk">
          <span>If nothing changes</span>
          <strong>{formatMoney(impact.baseline.leftValue)}</strong>
          <span>
            {formatUnits(impact.baseline.leftUnits)} units still unsold by {exit}
          </span>
        </div>
        <div className="opp-impact-tile is-plan">
          <span>Estimated with markdown</span>
          <strong>{pct(impact.plan.st)} sell-through</strong>
          <span>
            {formatMoney(impact.plan.leftValue)} left · {pathText(impact.discounts)} from {dateLabel(impact.start)}
          </span>
        </div>
        <div className="opp-impact-tile">
          <span>Estimated recovery</span>
          <strong>{formatMoney(impact.plan.sales)}</strong>
          <span>
            vs {formatMoney(impact.baseline.sales)} with no markdown
          </span>
        </div>
      </div>
      <span className="copilot-footnote">
        Directional estimate from current weeks of supply{opp.gapType === 'store' ? ' for the uncovered stores' : ''}. The Workbench optimizer sets the actual prices and projection when you run it.
        {opp.map && ` These are MAP items, capped at ${MAP_MAX_DISCOUNT}%, which limits how much can clear.`}
      </span>
    </div>
  );
}

/** One opportunity in full: why it was flagged, what's at stake, what to do next and the actions. */
export function ExplainReply({ oppId }) {
  const { actions } = useOpportunity();
  const { open, resolved } = useScan();
  const live = open.find((o) => o.id === oppId) ?? resolved.find((o) => o.id === oppId);
  const [first] = useState(() => ({
    opp: live,
    rank: open.findIndex((o) => o.id === oppId) + 1,
    total: open.length,
    impact: live && impactOf(live),
  }));
  const { opp, rank, total, impact } = first;
  if (!opp) {
    return (
      <Reveal>
        <Say className="copilot-bubble">That opportunity has been dismissed, so there is nothing open here.</Say>
      </Reveal>
    );
  }

  const Icon = GAP_ICONS[opp.gapType];
  const done = resolved.find((o) => o.id === oppId)?.resolution;
  const action = recommendedAction(opp);
  const reviewLabel = opp.gapType === 'store' ? 'Review store coverage' : 'Review & build strategy';

  return (
    <Reveal>
      <Say className="copilot-bubble">{opp.summary}</Say>
      <Card className="copilot-summary opp-detail" padding="0" minHeight="auto">
        <div className="opp-detail-head">
          <span className="opp-line-icon">
            <Icon width={18} height={18} />
          </span>
          <span className="opp-detail-title">
            {opp.productGroup}
            {rank > 0 && <span className="copilot-hint">Ranked #{rank} of {total}</span>}
          </span>
          <GapBadges opp={opp} />
        </div>
        <ScopeFacts opp={opp} />
        <div className="opp-detail-section">
          <span className="copilot-eyebrow">Why I flagged it</span>
          <Bullets
            items={[
              ...opp.why,
              opp.gapType === 'rule' && `Not covered by a rule: ${opp.reason}`,
              opp.gapType === 'store' && `Live strategy: ${strategyLabel(opp.strategy)}, owned by ${opp.owner}`,
              excludedText(opp),
            ]}
          />
        </div>
        <ImpactSection opp={opp} impact={impact} />
        <div className="opp-detail-section">
          <span className="copilot-eyebrow">Recommended next steps</span>
          <ol className="opp-steps">
            {nextSteps(opp).map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </div>
        <div className="opp-detail-foot">
          {done ? (
            <span className="opp-badges">
              <Badge label="Actioned" color="success" variant="subtle" size="small" />
              <span className="copilot-hint">{resolutionLabel(done)}</span>
            </span>
          ) : (
            <>
              <span className="copilot-hint">{action.reason}</span>
              <span className="opp-actions">
                <Button variant="primary" size="small" onClick={() => actions.review(opp.id)}>
                  {reviewLabel}
                </Button>
                <Button variant="tertiary" size="small" onClick={() => actions.dismiss(opp.id)}>
                  Dismiss
                </Button>
              </span>
            </>
          )}
        </div>
      </Card>
      {!done && <OppSuggestions list={followUps(opp).filter((q) => q.type === 'topic')} />}
      <span className="copilot-hint">Ask me anything about {opp.productGroup}; I&apos;ll keep it in context.</span>
    </Reveal>
  );
}

/** A follow-up answer about the opportunity in focus. */
export function AnswerReply({ oppId, topic, otherId }) {
  const { open, resolved } = useScan();
  const [answer] = useState(() => {
    const all = [...open, ...resolved];
    const opp = all.find((o) => o.id === oppId);
    if (!opp) return null;
    return {
      opp,
      done: resolved.some((o) => o.id === oppId),
      ...answerFor(topic, opp, { open, other: all.find((o) => o.id === otherId) }),
    };
  });
  if (!answer) {
    return (
      <Reveal>
        <Say className="copilot-bubble">That opportunity has been dismissed, so there is nothing open here.</Say>
      </Reveal>
    );
  }
  const paragraphs = answer.paragraphs ?? (answer.text ? [answer.text] : []);
  return (
    <Reveal>
      <span className="copilot-eyebrow">About {answer.opp.productGroup}</span>
      {paragraphs.map((p, i) => (
        <Say key={i} className="copilot-bubble">
          {p}
        </Say>
      ))}
      {answer.facts?.length > 0 && (
        <dl className="opp-facts">
          {answer.facts.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {answer.points?.length > 0 && <Bullets items={answer.points} />}
      {!answer.done && <OppSuggestions list={followUps(answer.opp, topic)} />}
    </Reveal>
  );
}
