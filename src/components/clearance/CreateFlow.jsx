import { useEffect, useRef, useState } from 'react';
import { Alert } from 'impact-ui/Alert';
import { Button } from 'impact-ui/Button';
import { Card } from 'impact-ui/Card';
import { Input } from 'impact-ui/Input';
import { APPROVALS, formatDate, formatMoney, groupText, shortDate } from '../../data/autoClearance/engine';
import { draftError, lastSafeStart, overlapping, SCOPE_CHOICES, scopeLabel, setupQuestion, testDraft, testSummary } from '../../data/autoClearance/setup';
import { useClearanceStore } from '../../data/autoClearance/store';
import { CheckCircleIcon, ClearanceIcon } from '../../icons';
import { DetailList } from '../alertCopilot/ConfigFlow';
import { Heading, Reveal, Say } from '../alertCopilot/conversation';
import { SingleSelect } from '../alertCopilot/FollowUps';
import { GuidedQuestions } from '../alertCopilot/SetupQuestions';
import { Suggestions } from './ClassRows';
import { useClearance } from './context';
import { levelText, nextAsk, nextStep } from './insights';

const ALL_DEPARTMENTS = 'All departments';
const capitalise = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/** Any other part of the catalogue, opened only when asked for. */
function ScopePicker({ onChoose }) {
  const [open, setOpen] = useState(false);
  const [cluster] = SCOPE_CHOICES.clusters;
  const [division, setDivision] = useState(null);
  const [department, setDepartment] = useState(ALL_DEPARTMENTS);
  if (!open) {
    return (
      <div>
        <Button variant="url" size="small" onClick={() => setOpen(true)}>
          Choose something else
        </Button>
      </div>
    );
  }
  return (
    <div className="copilot-own-row">
      <SingleSelect
        label="Division"
        values={SCOPE_CHOICES.divisions}
        value={division}
        onChange={(value) => {
          setDivision(value);
          setDepartment(ALL_DEPARTMENTS);
        }}
      />
      <SingleSelect
        label="Department"
        values={[ALL_DEPARTMENTS, ...SCOPE_CHOICES.departmentsIn(division)]}
        value={department}
        disabled={!division}
        onChange={setDepartment}
      />
      <Button
        variant="secondary"
        size="small"
        disabled={!division}
        onClick={() =>
          onChoose({ scope: { cluster, division, departments: !department || department === ALL_DEPARTMENTS ? [] : [department], classes: [] } })
        }
      >
        Use this
      </Button>
    </div>
  );
}

/** What Iris is working out while it moves from one answer to the next. */
const WORKING = {
  cover: "Checking how that stock is selling",
  trigger: "Testing that rule on last night's numbers",
  goal: 'Setting the targets',
  duration: 'Checking it against the season end',
};
const WORKING_MS = 1200;

function DraftQuestions({ draftId }) {
  const store = useClearanceStore();
  const { drafts, actions } = useClearance();
  const draft = drafts[draftId];
  const [busy, setBusy] = useState(null);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const choose = (index, patch) => {
    if (busy) return;
    // The last answer goes straight to the review, which shows its own work.
    if (index === draft.queue.length - 1) return actions.choose(draftId, index, patch);
    setBusy(WORKING[draft.queue[index]]);
    timer.current = setTimeout(() => {
      setBusy(null);
      actions.choose(draftId, index, patch);
    }, WORKING_MS);
  };
  return (
    <GuidedQuestions
      keys={draft.queue}
      questions={draft.queue.slice(0, draft.queueIndex + 1).map((key) => setupQuestion(draft, key, store))}
      index={draft.queueIndex}
      closed={draft.status !== 'draft'}
      busy={busy}
      onChoose={choose}
      renderExtra={(question, onChoose) => question.extra === 'scope' && <ScopePicker onChoose={onChoose} />}
    />
  );
}

export function SetupReply({ draftId }) {
  const store = useClearanceStore();
  const { drafts } = useClearance();
  const [intro] = useState(() => {
    const draft = drafts[draftId];
    const rest = 'The rest follows the setups you already run.';
    if (!draft.cluster) return `A few choices are yours. ${rest}`;
    const [stock] = testDraft(draft, store).watched;
    const lead = stock
      ? `${stock.className}: ${formatMoney(stock.value, stock.currency)} in stock, ${stock.wos} weeks of supply, ${stock.st}% sold in 4 weeks.`
      : `Setting up ${scopeLabel(draft)}.`;
    return `${lead} ${rest}`;
  });
  return (
    <Reveal>
      <Say className="copilot-bubble">{intro}</Say>
      <DraftQuestions draftId={draftId} />
    </Reveal>
  );
}

// ---------- Review ----------

const range = (min, max, unit = '%') => (min == null && max == null ? 'No limit' : `${min ?? 'any'}${unit} to ${max ?? 'any'}${unit}`);

export function setupSections(c) {
  const g = c.guardrails;
  const [first, second] = c.priority.map((p) => (p === 'st' ? `sell-through ${c.targetSt}%` : `margin ${c.targetGm}%`));
  return [
    {
      title: 'Watches',
      rows: [
        ['Country', `${c.cluster} · USD`],
        ['Stores', c.storeNote ?? 'All stores'],
        ['Division', c.division],
        ['Department', c.departments.join(', ') || 'All departments'],
        ['Class', c.productNote ?? (c.classes.join(', ') || 'All classes')],
      ],
    },
    {
      title: 'Starts when',
      rows: c.groups.flatMap((group) => [
        [c.groups.length > 1 ? `Rule ${group.id}` : 'Rule', capitalise(groupText(group))],
        ['Checked by', capitalise(levelText(group))],
      ]),
    },
    {
      title: 'Clearance',
      rows: [
        ['Runs for', `${c.weeks} weeks`],
        ['Window', `${c.start ? formatDate(c.start) : 'Any date'} to ${formatDate(c.end)}`],
        ['Price change dates', c.pcd ?? 'Not set'],
        ['Prices set by', `${c.productMd} and ${c.storeMd.toLowerCase()}`],
        ['Aims for', `${capitalise(first)} first, then ${second}`],
        ['Approval', APPROVALS[c.approval].detail],
      ],
    },
    {
      title: 'Discount limits',
      rows: [
        ['Overall discount', range(g.minDiscount, g.maxDiscount)],
        ['First markdown', range(g.firstMin, g.firstMax)],
        ['Each further step', range(g.minStep, g.maxStep)],
        ['Number of markdowns', range(g.minMarkdowns, g.maxMarkdowns, '')],
      ],
    },
  ];
}

function ReviewCard({ draft, children }) {
  const store = useClearanceStore();
  const [showAll, setShowAll] = useState(false);
  const { watched, caught } = testDraft(draft, store);
  const tiles = [
    ['Watches', `${scopeLabel(draft)} in ${draft.cluster}`],
    ['Runs for', `${draft.weeks} weeks, starting any time up to ${shortDate(lastSafeStart(draft))}`],
    ['Aims for', `${draft.targetSt}% sell-through, ${draft.targetGm}% margin`],
    ['Approval', APPROVALS[draft.approval].short],
  ];
  return (
    <Card className="copilot-review" padding="0" minHeight="auto">
      <header className="copilot-review-head">
        <span className="copilot-review-icon">
          <ClearanceIcon width={20} height={20} />
        </span>
        <span className="copilot-review-title">
          <strong>{draft.name?.trim() || 'Untitled setup'}</strong>
          <span>
            {draft.division} · {draft.cluster} · USD
          </span>
        </span>
      </header>
      <div className="copilot-review-rule">
        <span className="copilot-eyebrow">Clearance starts when</span>
        <p>{capitalise(groupText(draft.groups[0]))}</p>
        <span className="copilot-coverage">
          {caught.length ? (
            <span>
              On last night&apos;s numbers it would start tomorrow for <strong>{testSummary(caught)}</strong>.
            </span>
          ) : (
            <span>
              {watched.length
                ? `On last night's numbers ${watched.map((g) => g.className).join(', ')} would keep waiting. It starts once the stock slows further.`
                : 'Nothing it covers is slow enough today. It will keep watching and start when that changes.'}
            </span>
          )}
        </span>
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
        setupSections(draft).map((section) => (
          <section key={section.title} className="copilot-config-section">
            <span className="copilot-config-title">{section.title}</span>
            <DetailList rows={section.rows} />
          </section>
        ))}
      <div className="copilot-review-foot">{children}</div>
    </Card>
  );
}

export function SetupReviewReply({ draftId, version, snapshot, preface }) {
  const store = useClearanceStore();
  const { drafts, actions } = useClearance();
  const [adjusting, setAdjusting] = useState(false);
  const draft = drafts[draftId] ?? snapshot;
  const live = draft.status === 'draft' && draft.reviewVersion === version;
  // Once closed, the card keeps the settings it last showed.
  const lastLive = useRef(snapshot);
  if (live) lastLive.current = draft;
  const problem = live ? draftError(draft, store) : null;
  const clashes = live ? overlapping(draft, store) : [];

  let outcome = 'Replaced by a newer review below.';
  if (draft.status === 'created' && draft.reviewVersion === version) outcome = `Confirmed and created as ${draft.configId}.`;
  else if (draft.status === 'cancelled') outcome = 'Cancelled. Nothing was created.';

  return (
    <Reveal>
      {typeof preface === 'string' ? (
        <Say className="copilot-bubble">{preface}</Say>
      ) : preface ? (
        <>
          <Heading>Updated</Heading>
          {preface}
        </>
      ) : (
        <Say className="copilot-bubble">Ready for review. Nothing is created until you confirm.</Say>
      )}
      <ReviewCard draft={lastLive.current}>
        {clashes.length > 0 && (
          <Alert
            severity="warning"
            subtleBackground
            description={`${clashes[0].name} already watches some of this stock. Running both could mark the same products down twice.`}
          />
        )}
        {problem && <Alert severity="error" subtleBackground description={problem} />}
        {live ? (
          <div className="copilot-confirm">
            <div className="copilot-name-input">
              <Input
                label="Setup name"
                isRequired
                size="small"
                value={draft.name ?? ''}
                onChange={(e) => actions.updateDraft(draftId, { name: e.target.value, named: true })}
              />
            </div>
            <div className="copilot-actions">
              <Button variant="primary" size="small" disabled={Boolean(problem)} onClick={() => actions.confirm(draftId)}>
                Confirm
              </Button>
              <Button variant="secondary" size="small" onClick={() => setAdjusting((v) => !v)}>
                {adjusting ? 'Done adjusting' : 'Adjust something'}
              </Button>
              <Button variant="tertiary" size="small" onClick={() => actions.cancel(draftId)}>
                Cancel
              </Button>
            </div>
            {adjusting && (
              <div className="clearance-adjust">
                <DraftQuestions draftId={draftId} />
              </div>
            )}
            <span className="copilot-hint">You can also just tell me, for example “8 weeks, margin 28% and max discount 70”.</span>
          </div>
        ) : (
          <span className="copilot-outcome">{outcome}</span>
        )}
      </ReviewCard>
    </Reveal>
  );
}

export function CreatedReply({ draftId, configId, caught }) {
  const store = useClearanceStore();
  const { actions } = useClearance();
  const [next] = useState(() => nextStep(store));
  const config = store.configs.find((c) => c.id === configId);
  if (!config) {
    return (
      <div className="copilot">
        <Heading>Creation undone</Heading>
        <p>{configId} was removed.</p>
      </div>
    );
  }
  return (
    <Reveal>
      <div>
        <div className="copilot-success-head">
          <CheckCircleIcon width={22} height={22} />
          <Heading>Setup created</Heading>
        </div>
        <Say>
          {caught.length
            ? `It joins tomorrow's run and picks up ${testSummary(caught)}. ${APPROVALS[config.approval].detail}.`
            : `It joins tomorrow's run and starts once something it watches meets the rule. ${APPROVALS[config.approval].detail}.`}
        </Say>
      </div>
      <Card className="copilot-config" padding="0" minHeight="auto">
        <div className="copilot-success-keys clearance-keys">
          {[
            ['Setup name', config.name],
            ['Setup ID', config.id],
            ['Watches', `${scopeLabel(config)} in ${config.cluster}`],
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
          <Button variant="tertiary" size="small" onClick={() => actions.undoCreate(draftId)}>
            Undo creation
          </Button>
        </div>
        <Suggestions asks={() => nextAsk(next)} />
      </div>
    </Reveal>
  );
}
