import { useMemo, useRef, useState } from 'react';
import { alertActions, getAlertState } from '../../data/alertStore';
import {
  blastRadius,
  classify,
  conditionText,
  configQuestions,
  customAlertName,
  draftFromScenario,
  getStrategies,
  ruleText,
  formatThreshold,
  timingPhrase,
  toAlertFields,
  unguardedStrategies,
} from '../../data/alertCopilot';
import { SEVERITIES } from '../../data/alerts';
import { DIVISIONS, REGIONS, summarise } from '../../data/hierarchy';
import { categoryAnalysis, opportunitiesIn, topOpportunities } from '../../data/opportunities';
import {
  AlertListReply,
  CategoryChoiceReply,
  CategoryReply,
  ChannelReply,
  CopilotWelcome,
  CoverageReply,
  TextReply,
} from './CopilotMessages';
import { QuestionReply, ReviewReply, ScenarioReply, SuccessReply } from './ConfigFlow';
import { Bullets, Heading, Say } from './conversation';

const LIST_LIMIT = 6;
const WELCOME_DURATION_MS = 5000;
const AFFIRMATIVE = /^\s*(yes|yes please|yep|sure|ok|okay|go ahead|do it|sounds good|confirm|create it)[\s.!]*$/i;

const CUSTOM_EXAMPLES = {
  performance: 'Flag strategies if revenue falls below 92% of plan at PCD close',
  pricing: 'Alert me when markdown % goes above 45% this PCD',
  inventory: 'Flag when inventory drops below 30 units daily',
  governance: 'Remind me when a draft strategy is untouched 2 days before PCD starts',
};

const capitalise = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const step = (label, detail) => ({ label, detail });

// ---------- What Iris is doing, step by step ----------

function welcomeSteps() {
  const { alerts } = getAlertState();
  const paused = alerts.filter((a) => !a.active).length;
  return [
    step('Reading your live markdown strategies', `${getStrategies().length} strategies for this season`),
    step('Checking which risks are already covered', `${alerts.length} alerts, ${paused} of them paused`),
    step('Looking for revenue, margin and approval gaps', 'Comparing actuals with your finalised plan'),
    step('Prioritising the alerts worth creating', 'Most urgent first'),
  ];
}

function setupSteps(draft) {
  const condition = step('Identifying the business conditions to watch', capitalise(conditionText(draft.rule)));
  const scope =
    draft.scope === 'Global'
      ? step('Evaluating the merchandise hierarchy', `${DIVISIONS.length} divisions across ${REGIONS.length} regions`)
      : step('Finding the strategies it applies to', `${blastRadius(draft).eligible.length} strategies match today`);
  return [
    step('Understanding your alerting goal', draft.name),
    condition,
    scope,
    step('Configuring the recommended alert criteria', `${draft.severity} priority, checked ${timingPhrase(draft.runTiming)}`),
  ];
}

function reviewSteps(draft) {
  const { alerts } = getAlertState();
  const radius = blastRadius(draft);
  return [
    step('Reviewing the alert configuration', 'Required details, hierarchy and schedule'),
    step('Checking for overlapping alerts', `Comparing with ${alerts.filter((a) => a.active).length} active alerts`),
    ...(radius.measurable
      ? [step('Testing it against current performance', `${radius.breaching.length || 'No'} strategies would trigger today`)]
      : []),
  ];
}

const createSteps = (draft) => [
  step('Creating your alert', draft.name),
  step('Switching on monitoring', `Checked ${timingPhrase(draft.runTiming)}`),
  step('Setting up notifications', `${draft.channels.join(' and ')} to ${draft.recipients.join(' and ')}`),
];

/** Merges a follow-up answer into the draft; `rule` is merged, not replaced. */
function applyPatch(draft, patch) {
  const next = { ...draft, ...patch, rule: { ...draft.rule, ...patch.rule } };
  if (next.scope === 'Global' && patch.business) {
    const base = draft.scenarioId ? draftFromScenario(draft.scenarioId).name : draft.name.split(' · ')[0];
    next.name = next.business.divisions.length ? `${base} · ${summarise(next.business.divisions, '', 1)}` : base;
  } else if (!draft.scenarioId && patch.rule) {
    next.name = customAlertName(next.rule, next.runTiming);
  }
  return next;
}

/**
 * Alert Copilot conversation logic. `respond(userText, render, options)` posts the user's
 * turn (when given) and then the assistant reply returned by `render`.
 */
export default function useAlertCopilot({ respond, user, closeIris, generalReply }) {
  const [drafts, setDrafts] = useState({});
  const [savedSetups, setSavedSetups] = useState([]);
  const draftsRef = useRef(drafts);
  const openDraftId = useRef(null);
  // The recommendation "go ahead" refers to.
  const suggestion = useRef(null);
  const counter = useRef(0);
  const canBlockApproval = Boolean(user?.permissions?.includes('EXECUTE_APPROVAL_BLOCK'));

  const actions = useMemo(() => {
    const getDraft = (id) => draftsRef.current[id];
    const commit = (id, draft) => {
      draftsRef.current = { ...draftsRef.current, [id]: draft };
      setDrafts(draftsRef.current);
    };
    const nextAskId = () => `ask-${++counter.current}`;

    /** Sets up a recommendation (or a typed rule), then asks its questions or goes to review. */
    const beginConfig = (fields, userText, { intro, saved = false } = {}) => {
      const id = `draft-${++counter.current}`;
      const draft = {
        ...fields,
        id,
        status: 'draft',
        phase: 'gathering',
        // A saved setup already holds the answers.
        queue: saved ? [] : configQuestions(fields),
        queueIndex: 0,
        answered: [],
        reviewVersion: 0,
      };
      draft.baseline = draft;
      commit(id, draft);
      openDraftId.current = id;
      suggestion.current = null;
      if (saved) {
        showReview(id, userText, { steps: [...setupSteps(draft), ...reviewSteps(draft).slice(1)], delay: 2600 });
        return;
      }
      respond(userText, () => <ScenarioReply draftId={id} intro={intro} />, { steps: setupSteps(draft), delay: 2000 });
    };

    /** The final review, the one checkpoint before anything is created. */
    const showReview = (id, userText, { preface, steps, delay = 2200 } = {}) => {
      const draft = getDraft(id);
      const version = draft.reviewVersion + 1;
      commit(id, { ...draft, phase: 'review', reviewVersion: version });
      openDraftId.current = id;
      const activity = steps === undefined ? reviewSteps(draft) : steps;
      respond(
        userText,
        () => (
          <>
            {preface}
            <ReviewReply draftId={id} version={version} snapshot={getDraft(id)} />
          </>
        ),
        { steps: activity, delay: activity ? delay : undefined },
      );
    };

    const describeChanges = (before, after) => {
      const changes = [];
      if (after.rule.threshold !== before.rule.threshold) {
        const from = before.rule.threshold == null ? '—' : formatThreshold(before.rule.threshold, before.rule);
        changes.push(`threshold ${from} → ${formatThreshold(after.rule.threshold, after.rule)}`);
      }
      if (after.rule.calculation !== before.rule.calculation) changes.push(`calculation → ${after.rule.calculation}`);
      if (after.severity !== before.severity) changes.push(`severity ${before.severity} → ${after.severity}`);
      if (after.runTiming !== before.runTiming) changes.push(`run timing → ${after.runTiming}`);
      if (after.blocksApproval !== before.blocksApproval) changes.push(after.blocksApproval ? 'approval lock on' : 'notify only');
      if (after.channels.join() !== before.channels.join()) changes.push(`notify via ${after.channels.join(' & ')}`);
      if (after.recipients.join() !== before.recipients.join()) changes.push(`recipients → ${after.recipients.join(', ')}`);
      if (after.notifyOn.join() !== before.notifyOn.join()) changes.push(`notify on ${after.notifyOn.join(' & ').toLowerCase()}`);
      return changes;
    };

    const applyMutation = (draft, patch, text) => {
      let blocked = false;
      const { threshold, calculation, blocksApproval, ...rest } = patch;
      const update = { ...rest, rule: {} };
      if (threshold != null) update.rule.threshold = threshold;
      if (calculation) update.rule.calculation = calculation;
      if (blocksApproval !== undefined) {
        if (blocksApproval && !canBlockApproval) blocked = true;
        else update.blocksApproval = blocksApproval;
      }
      const next = applyPatch(draft, update);
      const changes = describeChanges(draft, next);
      const notes = [
        ...changes.map((c) => c.charAt(0).toUpperCase() + c.slice(1)),
        blocked && 'Approval blocking requires Executive Governance permission, so this alert stays notify-only',
      ];
      const preface = (
        <>
          <Heading>{changes.length ? 'Updated as requested' : 'Nothing to change'}</Heading>
          {changes.length || blocked ? (
            <Bullets items={notes} />
          ) : (
            <p>That already matches the current configuration.</p>
          )}
        </>
      );
      // A typed answer to the question on screen counts as answering it.
      const asking = draft.phase === 'gathering' ? draft.queue[draft.queueIndex] : null;
      const answers =
        (asking === 'level' && threshold != null) || (asking === 'notify' && Boolean(patch.channels || patch.recipients));
      if (answers) next.queueIndex = draft.queueIndex + 1;
      commit(draft.id, next);
      if (answers && next.queueIndex === next.queue.length) {
        showReview(draft.id, text);
        return;
      }
      if (changes.length && draft.phase === 'review') {
        showReview(draft.id, text, { preface: <div className="copilot">{preface}</div>, steps: null });
        return;
      }
      respond(text, () => (
        <TextReply>
          {preface}
          {draft.phase === 'gathering' && changes.length > 0 && <Say>Noted. Let&apos;s carry on with the question above.</Say>}
        </TextReply>
      ));
    };

    const listAlerts = ({ status, severity, blocking, triggered }, text) => {
      const { alerts } = getAlertState();
      const statusMatch = (a) => status == null || (status === 'paused' ? !a.active : a.active);
      const bySeverity = (a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity);
      const words = [status, severity].filter(Boolean).join(' ');
      let matches = alerts
        .filter(
          (a) =>
            statusMatch(a) &&
            (!severity || a.severity === severity) &&
            (!blocking || (a.active && a.blocksApproval)) &&
            (!triggered || a.triggered),
        )
        .sort(bySeverity);
      let title = `Your ${words ? `${words} ` : ''}alerts`;
      let intro = `You have ${matches.length} ${words} alerts. Pause or resume them here and the All Alerts table updates instantly.`;
      if (blocking) {
        title = 'Alerts holding strategy approvals';
        intro = matches.length
          ? `${matches.length} active alerts can hold a strategy approval. While any of them is open, the linked strategy cannot move forward until it is resolved or the alert is paused.`
          : 'No active alert is holding a strategy approval right now, so every strategy can move through approval freely.';
      } else if (triggered) {
        title = 'Triggered alerts';
        intro = matches.length
          ? `${matches.length} alerts have triggered and need your attention. Review the underlying strategies, or pause an alert if the breach is expected.`
          : 'Nothing has triggered right now. All your active alerts are within their thresholds.';
      } else if (!matches.length && severity && status) {
        const total = alerts.filter((a) => a.severity === severity).length;
        matches = alerts.filter(statusMatch).sort(bySeverity);
        intro = `None of your ${total} ${severity} alerts are ${status}; all of them are ${
          status === 'paused' ? 'on' : 'off'
        }. Here are your ${status} alerts by severity instead:`;
      } else if (!matches.length) {
        intro = `You have no ${words} alerts right now.`;
      }
      respond(text, () => (
        <AlertListReply
          title={title}
          intro={intro}
          ids={matches.slice(0, LIST_LIMIT).map((a) => a.id)}
          moreCount={Math.max(0, matches.length - LIST_LIMIT)}
        />
      ));
    };

    const self = {
      /** Opens a brand-new session: no drafts or answers carry over from earlier chats. */
      start: () => {
        draftsRef.current = {};
        setDrafts({});
        openDraftId.current = null;
        suggestion.current = null;
        respond(null, () => <CopilotWelcome />, { steps: welcomeSteps(), delay: WELCOME_DURATION_MS });
      },

      /** Iris analyses the chosen category, then recommends alerts for it alone. */
      expandCategory: (categoryId, userText) => {
        suggestion.current = opportunitiesIn(categoryId, getAlertState().alerts).find((o) => !o.existing)?.id ?? null;
        respond(userText, () => <CategoryReply categoryId={categoryId} />, {
          steps: categoryAnalysis(categoryId, getAlertState().alerts).steps,
          delay: 3600,
        });
      },

      chooseCategory: (userText) =>
        respond(userText, () => <CategoryChoiceReply />, {
          steps: [step('Refreshing the signals in each category', 'Latest strategies and alerts')],
          delay: 1200,
        }),

      pickScenario: (scenarioId, userText) => beginConfig(draftFromScenario(scenarioId), userText),

      customInCategory: (categoryId) => {
        respond(null, () => (
          <TextReply>
            <Heading>Tell me what worries you</Heading>
            <Say>
              Describe the measure, the level that concerns you and when to check, in your own words. For example:{' '}
              <em>“{CUSTOM_EXAMPLES[categoryId]}”</em>. I&apos;ll ask about anything I can&apos;t work out.
            </Say>
          </TextReply>
        ));
      },

      useSavedSetup: (setup) =>
        beginConfig({ ...setup.draft, saveForReuse: false }, null, { saved: true }),

      updateDraft: (id, patch) => commit(id, { ...getDraft(id), ...patch }),

      /** An answer to a setup question: moves on to the next one, or revises an earlier one. */
      choose: (id, index, patch) => {
        const draft = getDraft(id);
        if (draft.status !== 'draft') return;
        const next = applyPatch(draft, patch);
        const isCurrent = draft.phase === 'gathering' && index === draft.queueIndex;
        if (isCurrent) next.queueIndex = index + 1;
        commit(id, next);
        if (isCurrent && next.queueIndex === next.queue.length) showReview(id, null);
      },

      /** A setting changed from the review's "Adjust something". */
      answer: (id, patch, askId) => {
        const draft = getDraft(id);
        if (draft.answered.includes(askId) || draft.status !== 'draft') return;
        commit(id, { ...applyPatch(draft, patch), answered: [...draft.answered, askId] });
        showReview(id, null);
      },

      editStep: (id, editing) => {
        const askId = nextAskId();
        respond(null, () => <QuestionReply draftId={id} step={editing} askId={askId} />);
      },

      confirm: (id, userText = null) => {
        const draft = getDraft(id);
        if (draft.status !== 'draft') return;
        if (!draft.name?.trim()) {
          respond(null, () => (
            <TextReply>
              <Say>Please give this alert a name so your team can recognise it, then confirm again.</Say>
            </TextReply>
          ));
          return;
        }
        const alert = alertActions.createAlert(toAlertFields({ ...draft, name: draft.name.trim() }));
        const savedSetupName = draft.saveForReuse ? draft.name.trim() : null;
        if (savedSetupName) {
          setSavedSetups((prev) => [...prev.filter((t) => t.name !== savedSetupName), { name: savedSetupName, draft }]);
        }
        commit(id, { ...draft, status: 'created', alertId: alert.id, savedSetupName });
        openDraftId.current = null;
        suggestion.current = topOpportunities(getAlertState().alerts)[0]?.id ?? null;
        respond(userText, () => <SuccessReply draftId={id} alertId={alert.id} />, {
          steps: createSteps(draft),
          delay: 2000,
        });
      },

      cancel: (id) => {
        commit(id, { ...getDraft(id), status: 'cancelled' });
        openDraftId.current = null;
        respond(null, () => (
          <TextReply withCategories>
            <Say>No problem, nothing was created. Explore another category below, or tell me what you want to watch.</Say>
          </TextReply>
        ));
      },

      editInWizard: (id) => {
        const draft = getDraft(id);
        commit(id, { ...draft, status: 'wizard' });
        openDraftId.current = null;
        alertActions.openWizard({ ...toAlertFields(draft), rule: ruleText(draft.rule) });
        closeIris();
      },

      openManualWizard: () => {
        alertActions.openWizard({});
        closeIris();
      },

      setAlertActive: (alertId, active) => alertActions.setActive(alertId, active),

      undo: (id, alertId) => {
        alertActions.deleteAlerts([alertId]);
        commit(id, { ...getDraft(id), status: 'draft', alertId: null });
        showReview(id, null, {
          steps: null,
          preface: (
            <div className="copilot">
              <p>I removed {alertId} and restored the dashboard counts. Your configuration is back for review.</p>
            </div>
          ),
        });
      },

      /** Step 6: back to the Alerts page with the new alert highlighted. */
      viewOnLandingPage: (alertId) => {
        alertActions.focusAlert(alertId);
        closeIris();
      },

      useDefaultChannels: () => {
        const draft = getDraft(openDraftId.current);
        if (draft) commit(draft.id, { ...draft, channels: ['In-App', 'Email'] });
      },

      send: (text) => {
        const open = getDraft(openDraftId.current);
        if (AFFIRMATIVE.test(text)) {
          if (open?.status === 'draft') {
            if (open.phase === 'review') return self.confirm(open.id, text);
            return respond(text, () => (
              <TextReply>
                <Say>Answer the question above and I&apos;ll take it straight to your review.</Say>
              </TextReply>
            ));
          }
          if (suggestion.current) return self.pickScenario(suggestion.current, text);
        }
        const intent = classify(text, { hasOpenDraft: open?.status === 'draft' });
        switch (intent.kind) {
          case 'mutation':
            return applyMutation(open, intent.patch, text);
          case 'create': {
            const { draft } = intent;
            const intro = `You want to know when ${conditionText(draft.rule)}. That sits under ${draft.category}, and I'll check it ${timingPhrase(draft.runTiming)}.`;
            return beginConfig(draft, text, { intro });
          }
          case 'list':
            return listAlerts(intent, text);
          case 'coverage':
            return respond(text, () => (
              <CoverageReply strategyIds={unguardedStrategies(getAlertState().alerts).map((s) => s.id)} />
            ));
          case 'unsupported-channel':
            return respond(text, () => <ChannelReply channel={intent.channel} />);
          case 'opportunities':
            return self.chooseCategory(text);
          case 'category':
            return self.expandCategory(intent.categoryId, text);
          default:
            return respond(
              text,
              () =>
                generalReply(text) ?? (
                  <TextReply withCategories withPrompts>
                    <Say>
                      I&apos;d rather not guess. Tell me the measure and the level that worries you, for example{' '}
                      <em>“{CUSTOM_EXAMPLES.performance}”</em>, or explore a category below.
                    </Say>
                  </TextReply>
                ),
            );
        }
      },
    };
    return self;
  }, [respond, canBlockApproval, closeIris, generalReply]);

  const context = useMemo(
    () => ({ drafts, savedSetups, actions, canBlockApproval }),
    [drafts, savedSetups, actions, canBlockApproval],
  );

  return { actions, context };
}
