import { useState } from 'react';
import { Badge } from 'impact-ui/Badge';
import { Button } from 'impact-ui/Button';
import { Card } from 'impact-ui/Card';
import { getCurrentUser } from '../../auth';
import { formatDate, formatUnits, groupText, limitText, METRICS, metricText, scan, sumMoney, sumUnits } from '../../data/autoClearance/engine';
import { EVAL_DATE } from '../../data/autoClearance/seed';
import { pendingProposals, useClearanceStore } from '../../data/autoClearance/store';
import { AddCircleOutlineIcon, AnalyticsIcon, ClearanceIcon, ClockIcon, HistoryIcon, ShieldOutlineIcon } from '../../icons';
import { greeting } from '../alertCopilot/CopilotMessages';
import { Heading, Reveal, Say } from '../alertCopilot/conversation';
import { ClassRow, Suggestions } from './ClassRows';
import { useClearance } from './context';
import { CardHead } from './SetupReplies';
import { adviceFor, badgeFor, blockerText, FOCUS, gateText, levelText, nextStep, scanAsks, setupAsks, stakeOf, timingText } from './insights';

export const DATA_AS_OF = `Evaluated ${formatDate(EVAL_DATE)}`;
const FOCUS_ICONS = { late: ClockIcon, near: AnalyticsIcon, gaps: ShieldOutlineIcon, waiting: ClockIcon };
const capitalise = (text) => text.charAt(0).toUpperCase() + text.slice(1);

// ---------- Where to look ----------

/** Iris's starting points, in the same card layout as the alert categories. */
export function FocusPicker({ suggested }) {
  const { actions } = useClearance();
  const found = scan(useClearanceStore());
  const cards = ['late', 'near', 'gaps'].map((kind) => ({
    id: kind,
    label: FOCUS[kind].label,
    hint: FOCUS[kind].focus,
    signal: found[kind].length ? `${found[kind].length} ${found[kind].length === 1 ? 'class' : 'classes'}, ${sumMoney(found[kind])}` : 'Nothing right now',
    action: found[kind].length ? 'Review' : null,
    onClick: () => actions.scan(kind),
  }));
  cards.push({
    id: 'new',
    label: 'New setup',
    hint: 'Automate clearance for more stock',
    signal: 'Four quick questions',
    action: 'Start',
    onClick: () => actions.create({}),
  });
  return (
    <div className="copilot-categories">
      {cards.map(({ id, label, hint, signal, action, onClick }) => {
        const Icon = FOCUS_ICONS[id] ?? AddCircleOutlineIcon;
        return (
          <Card
            key={id}
            className={`copilot-category${action ? '' : ' is-done'}`}
            padding="16px"
            minHeight="auto"
            clickable={Boolean(action)}
            onClick={action ? onClick : undefined}
          >
            <span className="copilot-opportunity-icon">
              <Icon width={16} height={16} />
            </span>
            <span className="copilot-category-text">
              <span className="copilot-category-title">
                {label}
                {id === suggested && <Badge label="Suggested" color="info" variant="subtle" size="small" />}
              </span>
              <span className="copilot-hint">{hint}</span>
              <span className="copilot-category-signal">{signal}</span>
              {action && (
                <span className="copilot-category-status">
                  {action} <span aria-hidden="true">→</span>
                </span>
              )}
            </span>
          </Card>
        );
      })}
    </div>
  );
}

export function Welcome() {
  const store = useClearanceStore();
  const { actions, isAdmin } = useClearance();
  // Held from the moment the session opens, so the text doesn't change under the reader.
  const [{ found, next, pending }] = useState(() => ({
    found: scan(store),
    next: nextStep(store),
    pending: pendingProposals(store).length,
  }));
  const firstName = (getCurrentUser()?.name ?? 'there').split(' ')[0];
  const suggested = next && (next.kind === 'create' ? 'gaps' : next.item.late ? 'late' : 'near');
  const risks = [
    found.late.length && `${sumMoney(found.late)} is set to miss a full clearance`,
    found.gaps.length && `${sumMoney(found.gaps)} of slow stock isn't watched`,
  ].filter(Boolean);
  return (
    <Reveal className="copilot-welcome">
      <Heading>
        {greeting()}, {firstName}
      </Heading>
      <Say>
        {risks.length ? `${capitalise(risks.join(' and '))}.` : 'Every clearance in view is on track.'}
        {next && ` I'd ${next.text} first.`}
      </Say>
      <FocusPicker suggested={suggested} />
      {pending > 0 && isAdmin && (
        <div className="copilot-actions">
          <span>
            {pending} rule {pending === 1 ? 'change is' : 'changes are'} waiting for your approval.
          </span>
          <Button variant="secondary" size="small" onClick={() => actions.pending()}>
            Review
          </Button>
        </div>
      )}
    </Reveal>
  );
}

// ---------- Portfolio views, opened from the cards above the table ----------

export function ScanReply({ kind, items }) {
  const store = useClearanceStore();
  const { headline, empty, label } = FOCUS[kind];
  const first = items.find((i) => i.isGap || (i.nearMiss && i.deficit > 0));
  const [say] = useState(() => (items.length ? headline(items) : empty));
  return (
    <Reveal>
      <Say className="copilot-bubble">{say}</Say>
      {items.length > 0 && (
        <Card className="copilot-summary" padding="0" minHeight="auto">
          <CardHead title={label} meta={`${items.length} ${items.length === 1 ? 'class' : 'classes'} · ${formatUnits(sumUnits(items))} units · ${sumMoney(items)}`} />
          {items.map((item) => (
            <ClassRow key={item.id} item={item} primary={item === first} />
          ))}
        </Card>
      )}
      {items.length ? <Suggestions asks={() => scanAsks(store, kind)} /> : <FocusPicker />}
    </Reveal>
  );
}

// ---------- Explaining a result ----------

/** Each condition in a rule with last night's reading beside it. */
function RuleChecks({ group }) {
  return (
    <div className="clearance-checks">
      {group.conditions.map((c) => (
        <div key={c.metric} className="clearance-check">
          <span className="clearance-check-name">{metricText(c)}</span>
          <strong>{METRICS[c.metric].format(c.observed)}</strong>
          <span className="copilot-hint">needs {limitText(c)}</span>
          <Badge
            label={c.passed ? 'Passed' : `Off by ${METRICS[c.metric].gap(Math.abs(c.gap))}`}
            color={c.passed ? 'success' : 'warning'}
            variant="subtle"
            size="small"
          />
        </div>
      ))}
    </div>
  );
}

function verdict(item) {
  if (item.isGap) return `${item.className} hasn't triggered because nothing is watching it. ${item.reason}`;
  if (item.nearMiss) return `${item.className} missed by one condition: ${blockerText(item)}. ${timingText(item)}`;
  return `${gateText(item)}${item.late ? ` ${timingText(item)}` : ''}`;
}

export function ExplainReply({ item, intro }) {
  const { actions } = useClearance();
  const store = useClearanceStore();
  const [{ queued, say, advice }] = useState(() => ({
    queued: pendingProposals(store).some((p) => p.itemId === item.id),
    say: verdict(item),
    advice: adviceFor(item),
  }));
  const stake = stakeOf(item);
  // Only a group with every reading on record is shown, so nothing is implied that wasn't measured.
  const measured = item.isGap ? [] : item.groups.filter((g) => g.conditions.every((c) => c.observed != null));
  const group = measured.find((g) => g.id === item.blocking?.groupId) ?? measured.find((g) => g.passed) ?? measured[0];
  const badge = badgeFor(item);
  let action = null;
  if (queued) action = { label: 'See the change', run: () => actions.pending() };
  else if (item.isGap) action = { label: 'Create setup', run: () => actions.createFor(item.id) };
  else if (item.nearMiss && item.deficit) action = { label: 'Bring it forward', run: () => actions.tune(item.id) };
  return (
    <Reveal>
      {intro && <Say className="copilot-bubble">{intro}</Say>}
      <Say className="copilot-bubble">{say}</Say>
      <Card className="copilot-summary" padding="0" minHeight="auto">
        <CardHead
          title={item.className}
          meta={[item.isGap ? item.division : `${item.config.name}, v${item.config.version}`, stake?.value].filter(Boolean).join(' · ')}
        >
          <Badge label={badge.label} color={badge.color} variant="subtle" size="small" />
        </CardHead>
        {group && <RuleChecks group={group} />}
        {item.isGap && (
          <div className="copilot-summary-stats">
            {[
              ['Units in stock', formatUnits(item.units)],
              ['Sold in 4 weeks', `${item.st}%`],
              ['Weeks of supply', item.wos],
            ].map(([label, value]) => (
              <div key={label} className="copilot-stat">
                <span className="copilot-stat-value">{value}</span>
                <span className="copilot-stat-label">{label}</span>
              </div>
            ))}
          </div>
        )}
        {(advice || action) && (
          <div className="clearance-advice">
            <span>{queued ? 'A change for this is already waiting for approval.' : advice}</span>
            {action && (
              <Button variant="primary" size="small" onClick={action.run}>
                {action.label}
              </Button>
            )}
          </div>
        )}
      </Card>
      <Suggestions asks={(asked) => (item.isGap ? scanAsks(store, 'gaps') : setupAsks(store, item.config.id, asked, 'why'))} />
    </Reveal>
  );
}

// ---------- Versions and approvals ----------

export function HistoryReply({ configId }) {
  const store = useClearanceStore();
  const { configs } = store;
  const { actions, isAdmin } = useClearance();
  const config = configs.find((c) => c.id === configId);
  if (!config) return null;
  const versions = [{ ...config, savedBy: config.modifiedBy ?? config.createdBy, savedOn: config.modifiedOn ?? config.createdOn }, ...config.versions];
  const missing = versions.at(-1).version - 1;
  return (
    <Reveal>
      <Say className="copilot-bubble">
        <strong>{config.name}</strong> is on v{config.version}.{' '}
        {config.versions.length ? 'Bringing back an earlier rule saves it as a new version, so nothing is lost.' : 'Changes made here from now on can be undone from this list.'}
      </Say>
      <Card className="copilot-summary" padding="0" minHeight="auto">
        <div className="copilot-summary-head">
          <span className="copilot-summary-title">Versions</span>
        </div>
        {versions.map((v, i) => (
          <div key={v.version} className="clearance-row">
            <Badge label={`v${v.version}`} color="info" variant="stroke" size="small" />
            <span className="clearance-row-text">
              <strong>{capitalise(v.groups.map(groupText).join(', or '))}</strong>
              <span className="copilot-hint">
                {[v.summary, `Saved by ${v.savedBy}`, v.savedOn && formatDate(v.savedOn)].filter(Boolean).join(' · ')}
              </span>
            </span>
            {i === 0 ? (
              <Badge label="Current" color="success" variant="subtle" size="small" />
            ) : (
              isAdmin && (
                <Button variant="secondary" size="small" onClick={() => actions.restore(configId, v.version)}>
                  Bring back
                </Button>
              )
            )}
          </div>
        ))}
      </Card>
      {missing > 0 && (
        <span className="copilot-hint">
          {missing === 1 ? 'Version 1 was' : `Versions 1 to ${missing} were`} saved before this history began.
        </span>
      )}
      <Suggestions asks={(asked) => setupAsks(store, configId, asked, 'history')} />
    </Reveal>
  );
}

/** Rule changes planners have asked for, for an admin to decide on. */
export function PendingReply() {
  const store = useClearanceStore();
  const { actions, isAdmin } = useClearance();
  const pending = pendingProposals(store);
  if (!pending.length) {
    return (
      <Reveal>
        <Say className="copilot-bubble">No rule changes are waiting for approval.</Say>
      </Reveal>
    );
  }
  return (
    <Reveal>
      <Say className="copilot-bubble">
        {pending.length === 1 ? 'One rule change is' : `${pending.length} rule changes are`} waiting{isAdmin ? ' for you' : ' for an admin'}. The current rules stay in force until then.
      </Say>
      <Card className="copilot-summary" padding="0" minHeight="auto">
        {pending.map((p) => (
          <div key={p.id} className="clearance-row">
            <span className="copilot-opportunity-icon">
              <ClearanceIcon width={16} height={16} />
            </span>
            <span className="clearance-row-text">
              <strong>{capitalise(p.summary)}</strong>
              <span className="copilot-hint">
                {store.configs.find((c) => c.id === p.configId)?.name} · asked by {p.proposedBy} · replayed on 8 weeks, adds {p.replay.added.map((i) => i.className).join(', ') || 'no classes'}
              </span>
            </span>
            {isAdmin ? (
              <span className="copilot-actions">
                <Button variant="primary" size="small" onClick={() => actions.decide(p.id, true)}>
                  Publish
                </Button>
                <Button variant="tertiary" size="small" onClick={() => actions.decide(p.id, false)}>
                  Decline
                </Button>
              </span>
            ) : (
              <Badge label="Waiting" icon={<HistoryIcon width={12} height={12} />} color="warning" variant="subtle" size="small" />
            )}
          </div>
        ))}
      </Card>
    </Reveal>
  );
}
