import { useRef, useState } from 'react';
import { Alert } from 'impact-ui/Alert';
import { Badge } from 'impact-ui/Badge';
import { Button } from 'impact-ui/Button';
import { Card } from 'impact-ui/Card';
import { Checkbox } from 'impact-ui/Checkbox';
import { Input } from 'impact-ui/Input';
import { useAlertStore } from '../../data/alertStore';
import {
  blastRadius,
  combinationsLabel,
  conditionText,
  currentValue,
  dateRangeText,
  findOverlaps,
  listOrAll,
  METRICS,
  productText,
  SCENARIOS,
  storeText,
  strategyText,
  timingPhrase,
} from '../../data/alertCopilot';
import { CURRENCY } from '../../data/hierarchy';
import { topOpportunities } from '../../data/opportunities';
import { BellOutlineIcon, CheckCircleIcon } from '../../icons';
import { Heading, Reveal, Say, SeverityBadge, useCopilot } from './conversation';
import { CategoryPicker } from './CopilotMessages';
import { ChangeMenu, mutationExample, QuestionCard } from './FollowUps';
import { SetupQuestions } from './SetupQuestions';
import { StrategyTable } from './StrategyTable';

const capitalise = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const joinWords = (words) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0]);
const recipientsText = (recipients) => joinWords(recipients.map((r) => (r === 'You' ? 'you' : 'the strategy owner')));
const channelsText = (channels) => joinWords(channels.map((c) => (c === 'Email' ? 'email' : 'in-app notification')));

// ---------- Configuration cards ----------

export function DetailList({ rows }) {
  return (
    <dl className="copilot-details">
      {rows.map(([label, value]) => (
        <div key={label} className="copilot-detail">
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function configSections(draft) {
  const { rule } = draft;
  const scope =
    draft.scope === 'Global'
      ? [
          ['Evaluated at', 'Product & store level'],
          ['Merchandise', productText(draft)],
          ['Markets', storeText(draft)],
          ['Display currency', CURRENCY],
        ]
      : [
          ['Evaluated at', 'Strategy level'],
          ['Strategies', strategyText(draft)],
          ['Date range', dateRangeText(draft)],
          ['Approval status', listOrAll(draft.approvalStatuses, 'All statuses')],
          ['Strategy status', listOrAll(draft.strategyStatuses, 'Any status')],
          ['Created by', listOrAll(draft.createdBy, 'Anyone')],
          ['Merchandise', productText(draft)],
          ['Markets', storeText(draft)],
          ['Display currency', CURRENCY],
          ['Products & stores', combinationsLabel(draft)],
        ];
  return [
    { title: 'Scope', rows: scope },
    {
      title: 'Rule',
      rows: [
        ['Flags when', capitalise(conditionText(rule))],
        ['Calculation', `${rule.calculation} · for ${rule.horizon}`],
        ['Check at', rule.checkAt],
      ],
    },
    {
      title: 'Schedule & notifications',
      rows: [
        ['Run timing', draft.runTiming],
        ['Active period', draft.activePeriod],
        ['Notify via', draft.channels.join(' & ')],
        ['Recipients', draft.recipients.join(', ')],
        ['Notify on', draft.notifyOn.join(' & ')],
        ['Message', draft.notifyMessage?.trim() ? draft.notifyMessage : 'None'],
      ],
    },
  ];
}

/** The alert at a glance: what trips it, what it watches and what happens then. */
function ReviewCard({ draft, children }) {
  const [showAll, setShowAll] = useState(false);
  const global = draft.scope === 'Global';
  const tiles = [
    global ? ['Divisions', productText(draft)] : ['Strategies', strategyText(draft)],
    ['Coverage', global ? storeText(draft) : `${productText(draft)} · ${storeText(draft)}`],
    ['Checked', capitalise(timingPhrase(draft.runTiming))],
    [
      draft.blocksApproval ? 'Holds approval and tells' : 'Notifies',
      `${capitalise(recipientsText(draft.recipients))}, by ${channelsText(draft.channels)}`,
    ],
  ];
  return (
    <Card className="copilot-review" padding="0" minHeight="auto">
      <header className="copilot-review-head">
        <span className="copilot-review-icon">
          <BellOutlineIcon width={20} height={20} />
        </span>
        <span className="copilot-review-title">
          <strong>{draft.name?.trim() || 'Untitled alert'}</strong>
          <span>
            {draft.category} · {global ? 'Product & store level' : 'Strategy level'}
          </span>
        </span>
        <SeverityBadge severity={draft.severity} suffix=" priority" />
      </header>
      <div className="copilot-review-rule">
        <span className="copilot-eyebrow">Flags when</span>
        <p>{capitalise(conditionText(draft.rule))}</p>
        <CoverageLine draft={draft} />
      </div>
      <dl className="copilot-review-tiles">
        {tiles.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="copilot-review-more">
        <Button variant="url" size="small" onClick={() => setShowAll((v) => !v)}>
          {showAll ? 'Hide all settings' : 'View all settings'}
        </Button>
      </div>
      {showAll &&
        configSections(draft).map((section) => (
          <section key={section.title} className="copilot-config-section">
            <span className="copilot-config-title">{section.title}</span>
            <DetailList rows={section.rows} />
          </section>
        ))}
      <div className="copilot-review-foot">{children}</div>
    </Card>
  );
}

function CoverageLine({ draft }) {
  const [open, setOpen] = useState(false);
  const radius = blastRadius(draft);
  if (radius.kind === 'global') return null;
  const metric = METRICS[draft.rule.metric];
  const current = currentValue(draft.rule);
  const drift = draft.rule.lookAt === 'IA Recommended';
  return (
    <div className="copilot-coverage">
      <span>
        <strong>{radius.eligible.length} strategies</strong> are in scope today
        {radius.measurable && (
          <>
            {' '}
            · <strong>{radius.breaching.length || 'none'}</strong> would trigger right now
          </>
        )}
      </span>
      {radius.eligible.length > 0 && (
        <Button variant="url" size="small" onClick={() => setOpen((v) => !v)}>
          {open ? 'Hide strategies' : 'View strategies'}
        </Button>
      )}
      {open && (
        <StrategyTable
          rows={radius.eligible}
          extra={
            current && {
              headerName: drift ? 'Margin gap (pts)' : `Today (${metric.vsPlan ? '% of plan' : metric.label})`,
              valueGetter: (p) => (drift ? current(p.data).toFixed(1) : `${current(p.data).toFixed(1)}%`),
            }
          }
        />
      )}
    </div>
  );
}

// ---------- Replies ----------

/** Iris explains the chosen recommendation, then asks its questions one at a time. */
export function ScenarioReply({ draftId, intro }) {
  const { drafts } = useCopilot();
  const draft = drafts[draftId];
  const scenario = SCENARIOS.find((s) => s.id === draft.scenarioId);
  return (
    <Reveal>
      <Say className="copilot-bubble">
        {scenario ? (
          <>
            Good choice: <strong>{scenario.title}</strong>. {scenario.approach}
          </>
        ) : (
          `Here's how I understood you. ${intro}`
        )}
      </Say>
      <SetupQuestions draftId={draftId} />
    </Reveal>
  );
}

/** One setting reopened from the review. */
export function QuestionReply({ draftId, step, askId }) {
  return (
    <Reveal>
      <Say className="copilot-bubble">Of course. Change it below and I&apos;ll refresh the review.</Say>
      <QuestionCard draftId={draftId} step={step} askId={askId} />
    </Reveal>
  );
}

/** The single checkpoint before creation: review, adjust if needed, confirm. */
export function ReviewReply({ draftId, version, snapshot }) {
  const { drafts, actions } = useCopilot();
  const { alerts } = useAlertStore();
  const [changing, setChanging] = useState(false);
  const [addingNotes, setAddingNotes] = useState(false);
  const draft = drafts[draftId];
  const live = draft.status === 'draft' && draft.reviewVersion === version;
  // Once closed, the card keeps the settings it last showed, including any changed on it.
  const lastLive = useRef(snapshot);
  if (live) lastLive.current = draft;
  const shown = live ? draft : lastLive.current;
  const overlaps = live ? findOverlaps(snapshot, alerts) : [];

  let outcome = 'Replaced by a newer review below.';
  if (draft.status === 'created' && draft.reviewVersion === version) outcome = `Confirmed and created as ${draft.alertId}.`;
  else if (draft.status === 'cancelled') outcome = 'Cancelled. Nothing was created.';
  else if (draft.status === 'wizard') outcome = 'Moved to the manual form to finish there.';

  return (
    <Reveal>
      <Say className="copilot-bubble">
        All set. Here&apos;s your alert, ready for a last look before it goes live.
      </Say>
      <ReviewCard draft={shown}>
        {shown.blocksApproval && (
          <Alert
            severity="warning"
            subtleBackground
            title="This alert holds approvals"
            description="While it is open, the linked strategy cannot move to the next approval step."
          />
        )}
        {overlaps.length > 0 && (
          <Alert
            severity="info"
            subtleBackground
            description={`You already have ${overlaps.length === 1 ? 'an active alert' : `${overlaps.length} active alerts`} on this measure, such as ${overlaps[0].name} (${overlaps[0].id}). Confirm if you want this one as well.`}
          />
        )}
        {live ? (
          <div className="copilot-confirm">
            <div className="copilot-name-input">
              <Input
                label="Alert name"
                isRequired
                size="small"
                value={draft.name}
                onChange={(e) => actions.updateDraft(draftId, { name: e.target.value })}
              />
            </div>
            {addingNotes ? (
              <div className="copilot-form-grid">
                <Input
                  label="Description"
                  size="small"
                  value={draft.description ?? ''}
                  onChange={(e) => actions.updateDraft(draftId, { description: e.target.value.slice(0, 300) })}
                />
                <Input
                  label="Notification message"
                  size="small"
                  value={draft.notifyMessage ?? ''}
                  onChange={(e) => actions.updateDraft(draftId, { notifyMessage: e.target.value })}
                />
              </div>
            ) : (
              <div>
                <Button variant="url" size="small" onClick={() => setAddingNotes(true)}>
                  Add a description or notification message
                </Button>
              </div>
            )}
            <Checkbox
              label="Save these settings to reuse later"
              checked={draft.saveForReuse}
              onChange={(e) => actions.updateDraft(draftId, { saveForReuse: e.target.checked })}
            />
            <div className="copilot-actions">
              <Button variant="primary" size="small" onClick={() => actions.confirm(draftId)}>
                Confirm
              </Button>
              <Button variant="secondary" size="small" onClick={() => setChanging((v) => !v)}>
                Adjust something
              </Button>
              <Button variant="tertiary" size="small" onClick={() => actions.editInWizard(draftId)}>
                Edit in Full Wizard
              </Button>
              <Button variant="tertiary" size="small" onClick={() => actions.cancel(draftId)}>
                Cancel
              </Button>
            </div>
            {changing && <ChangeMenu draft={draft} />}
            <span className="copilot-hint">You can also just tell me, for example “{mutationExample(draft)}”.</span>
          </div>
        ) : (
          <span className="copilot-outcome">{outcome}</span>
        )}
      </ReviewCard>
    </Reveal>
  );
}

/** Confirmation with the alert's name, ID and category, and the next useful step. */
export function SuccessReply({ draftId, alertId }) {
  const { drafts, actions } = useCopilot();
  const { alerts } = useAlertStore();
  const draft = drafts[draftId];
  const alert = alerts.find((a) => a.id === alertId);

  if (!alert) {
    return (
      <div className="copilot">
        <Heading>Creation undone</Heading>
        <p>{alertId} was removed and the dashboard counts were restored.</p>
      </div>
    );
  }

  const next = topOpportunities(alerts)[0];
  const left = SCENARIOS.filter((s) => !alerts.some((a) => a.scenarioId === s.id)).length;
  return (
    <Reveal>
      <div className="copilot-success-head">
        <CheckCircleIcon width={22} height={22} />
        <Heading>{alert.active ? 'Your alert is live' : 'Your alert is created and paused'}</Heading>
      </div>
      <Say>
        From now on I&apos;ll flag whenever {conditionText(draft.rule)}. You&apos;ll find the alert at the top of All
        Alerts, highlighted so it&apos;s easy to spot.
      </Say>
      <Card className="copilot-config" padding="0" minHeight="auto">
        <div className="copilot-success-keys">
          <div>
            <span>Alert name</span>
            <strong>{alert.name}</strong>
          </div>
          <div>
            <span>Alert ID</span>
            <strong>{alert.id}</strong>
          </div>
          <div>
            <span>Category</span>
            <strong>{alert.category}</strong>
          </div>
        </div>
        <section className="copilot-config-section">
          <DetailList
            rows={[
              ['Priority', <SeverityBadge key="severity" severity={alert.severity} />],
              ['Status', <Badge key="status" label={alert.active ? 'On' : 'Off'} color={alert.active ? 'success' : 'warning'} variant="stroke" size="small" />],
              ['Checked', capitalise(timingPhrase(alert.runTiming))],
              ...(draft.savedSetupName ? [['Saved setup', draft.savedSetupName]] : []),
            ]}
          />
        </section>
      </Card>
      <div className="copilot-actions">
        <Button variant="primary" size="small" onClick={() => actions.viewOnLandingPage(alert.id)}>
          View on Alerts page
        </Button>
        <Button variant="secondary" size="small" onClick={() => actions.setAlertActive(alert.id, !alert.active)}>
          {alert.active ? 'Pause alert' : 'Resume alert'}
        </Button>
        <Button variant="tertiary" size="small" onClick={() => actions.undo(draftId, alert.id)}>
          Undo creation
        </Button>
      </div>
      {next ? (
        <Say className="copilot-bubble">
          Shall we keep going? <strong>{left} {left === 1 ? 'recommendation is' : 'recommendations are'}</strong> left. Pick
          a category, or say “go ahead” for <strong>{next.title}</strong>.
        </Say>
      ) : (
        <Say className="copilot-bubble">
          That&apos;s every recommendation set up. If there&apos;s anything else to watch, just describe it.
        </Say>
      )}
      {next && <CategoryPicker suggested={next.categoryId} />}
    </Reveal>
  );
}
