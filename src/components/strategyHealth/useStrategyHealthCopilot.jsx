import { useMemo, useRef } from 'react';
import { decisionSummary, recommendedScenario, scenarioById } from '../../data/strategyHealth/engine';
import { STRATEGY } from '../../data/strategyHealth/seed';
import { getHealthState, healthActions } from '../../data/strategyHealth/store';
import { canvasActions } from '../../data/strategyHealth/canvasStore';
import { Reveal, Say } from '../alertCopilot/conversation';
import { topicOf } from './answers';
import { DiagnosisReply, GreetingReply, OptionsReply, ResolvedReply } from './StrategyHealthFlow';
import { CompareReply, OutcomeReply, ReviewReply } from './Decisions';
import { AnswerReply } from './AnswerReply';
import { AmberReply, HoldReply } from './StatePreviews';

const step = (label, detail) => ({ label, detail });
const THINK_MS = 1500;

const Note = ({ children }) => (
  <Reveal>
    <Say className="copilot-bubble sh-say">{children}</Say>
  </Reveal>
);

const GREET_STEPS = [
  step('Scanning live strategies for drift', 'After PCD 1 actuals loaded'),
  step('Confirming it is off plan', `${STRATEGY.code} ${STRATEGY.name}`),
  step('Reconciling the numbers', 'Live, re-optimized and corrected'),
];

const DIAGNOSE_STEPS = [
  step('Re-checking data integrity', 'Inventory, SKU-store overlap, re-sync'),
  step('Tracing price responsiveness', 'Actuals vs the ADA elasticity model'),
  step('Decomposing the sales mix', 'By discount band, to find the leak'),
];

const OPTIONS_STEPS = [
  step('Cloning the live strategy', 'Sandboxed copies, live untouched'),
  step('Applying each recovery as a patch', 'Discount cap, regional split, padded GM, baseline'),
  step('Re-running the optimizer and re-scoring', 'Ranking on corrected demand'),
];

/** The ways a planner might name each scenario when typing. */
const ALIASES = [
  ['STR-2857-CAP45', /45\s?%\s?(discount\s)?cap|discount cap|\bs2\b/],
  ['STR-2857-SPLIT', /regional|end.?date|\bsplit\b|\bs3\b/],
  ['STR-2857-PADGM', /padded|padding|\bs1\b/],
  ['STR-2857-BASE', /baseline|standard re-?opt|\bcontrol\b|\bctrl\b/],
];

/** Finds the scenario a typed message refers to, or null. */
function matchScenario(text) {
  const hit = ALIASES.find(([, pattern]) => pattern.test(text.toLowerCase()));
  return hit ? scenarioById(hit[0]) : null;
}

/**
 * UC18 Strategy Health conversation. A read/clone-only agent watches the one flagged live strategy,
 * diagnoses what went wrong, then prepares ranked clone scenarios for the planner to review,
 * compare or copy from. It never changes the live strategy without an explicit confirm.
 */
export default function useStrategyHealthCopilot({ respond, user, generalReply, navigate, closeIris }) {
  // Set while a sample Amber or data-flag view is showing, so typed requests don't offer recovery for it.
  const preview = useRef(null);

  const actions = useMemo(() => {
    // Any step on the flagged strategy leaves the sample view.
    const think = (userText, render, steps, delay = THINK_MS, extra = undefined) => {
      preview.current = null;
      return respond(userText, render, { steps, delay, ...extra });
    };

    const self = {
      start: (intent) => {
        if (intent?.type === 'review') return self.review(intent.cloneId);
        // Opened from the dashboard "Run Margin Diagnosis" CTA: skip the greeting, go to diagnosis.
        if (intent?.type === 'diagnose') return self.diagnose();
        if (getHealthState().decision) return think(null, () => <ResolvedReply />, GREET_STEPS.slice(0, 1), 900, { keepTrace: false });
        // A proactive alert, so no "How I worked this out" trace is kept above it.
        return think(null, () => <GreetingReply />, GREET_STEPS, 2400, { keepTrace: false });
      },

      // Dismiss from the greeting: records the decision and closes Ask IRIS.
      // The dashboard IRIS card then shows the dismissed status.
      dismiss: () => {
        healthActions.dismiss(user);
        closeIris();
      },

      // Price grids open in the right-side Canvas; a button press adds nothing to the chat.
      openWorkspace: (cloneId) => canvasActions.openClone(cloneId),
      bulkEdit: (filter = '50') => canvasActions.openBulk(filter),

      amber: (userText = null) => {
        const done = think(userText, () => <AmberReply />, [step('Reading the early actuals', 'Diagnosis only, no clones')]);
        preview.current = 'amber';
        return done;
      },

      hold: (flag = 'inventory_gap', userText = null) => {
        const done = think(userText, () => <HoldReply flag={flag} />, [step('Running the data flag gate', 'Inventory, overlap, re-sync')]);
        preview.current = 'hold';
        return done;
      },

      diagnose: (userText = null) => think(userText, () => <DiagnosisReply />, DIAGNOSE_STEPS, 2600),

      options: (userText = null) => think(userText, () => <OptionsReply />, OPTIONS_STEPS, 2600),

      review: (cloneId, userText = null) => {
        const s = scenarioById(cloneId);
        return think(userText, () => <ReviewReply cloneId={cloneId} />, [
          step(`Opening the ${s?.short ?? ''} clone`, s?.keyChange ?? 'Sandboxed recovery clone'),
          step('Building the change diff', 'Against the live strategy'),
        ]);
      },

      compare: (cloneIds, userText = null) =>
        think(userText, () => <CompareReply cloneIds={cloneIds} />, [
          step('Lining up the scenarios', 'In ranked order'),
          step('Scoring against objective', 'GM, then ST, then rule feasibility'),
        ]),

      copy: (cloneId) => {
        if (getHealthState().decision) return self.locked();
        return canvasActions.openCopy(cloneId);
      },

      approve: (cloneId) => {
        if (getHealthState().decision) return self.locked();
        const s = scenarioById(cloneId);
        healthActions.approve(s, user);
        canvasActions.clearDraft(); // any manual bulk-edit draft is set aside by the approval

        return think(null, () => <OutcomeReply cloneId={cloneId} />, [
          step(`Approving the ${s.short} clone`, s.cloneId),
          step('Flagging the live strategy to pause', 'Avoids SKU-store overlap'),
          step('Archiving the other clones', 'Queuing cut-off and export checks'),
        ], 2600);
      },

      locked: (userText = null) => {
        const { decision } = getHealthState();
        return respond(
          userText,
          () => (
            <Note>
              {decisionSummary(decision)} at {decision.at}, so {STRATEGY.code} is closed to further approvals and copies. I can still
              walk you through the diagnosis or the options.
            </Note>
          ),
          { immediate: true },
        );
      },

      // Typed requests get a short reply in the thread, then the Canvas opens beside it.
      openFromText: (userText, message, open) => {
        preview.current = null;
        respond(userText, () => <Note>{message}</Note>, { immediate: true });
        open({ keepScroll: false });
      },

      answer: (topic, userText = null) =>
        think(userText, () => <AnswerReply topic={topic} />, [step('Pulling the explanation', 'From this strategy\u2019s diagnosis')], 900),

      ask: (q) => {
        if (q.type === 'topic') return self.answer(q.topic, q.label);
        return self.diagnose(q.label);
      },

      send: (text) => {
        const t = text.toLowerCase();

        if (/^\s*(thanks|thank you|great|perfect|nice|cool|got it)( iris)?[\s.!]*$/.test(t)) {
          return think(text, () => <Note>Any time. I can show the recovery options, compare them, or explain the diagnosis whenever you&apos;re ready.</Note>, [step('Reading your message', 'Checking what I can do')], 700);
        }

        if (/amber|early signal/.test(t)) return self.amber(text);
        if (/data.?flag|\bheld\b|\bhold\b|inventory.?gap|overlap|re-?sync/.test(t)) {
          return self.hold(/overlap/.test(t) ? 'overlap' : /sync/.test(t) ? 'resync_spike' : 'inventory_gap', text);
        }

        const scenario = matchScenario(text);
        if (preview.current && (scenario || /compare|copy|approve|option|recover|clone/.test(t))) {
          const why = preview.current === 'amber' ? 'clones are suppressed until the early signal is confirmed' : 'recommendations are held while the data flag is open';
          return respond(text, () => <Note>For this sample view, {why}. Ask about {STRATEGY.code} to go back to its recovery options.</Note>, {
            steps: [step('Checking this state', 'What is allowed here')],
            delay: 700,
          });
        }
        if (/bulk|bleeding/.test(t)) {
          if (getHealthState().decision?.action === 'approved') return self.locked(text);
          const filter = /60/.test(t) ? '60' : '50';
          return self.openFromText(text, `Opening the bulk edit for ${filter}%+ discounts beside this chat.`, (o) => canvasActions.openBulk(filter, o));
        }
        if (/workspace|workbench|step 3/.test(t)) {
          const target = scenario ?? recommendedScenario();
          return self.openFromText(text, `Opening the ${target.name} clone results beside this chat.`, (o) => canvasActions.openClone(target.cloneId, o));
        }
        if (/\bwhy\b/.test(t) && topicOf(text)) return self.answer(topicOf(text), text);
        if (/compare|side by side|\bvs\b|versus/.test(t)) return self.compare(null, text);
        if (/copy|settings/.test(t)) {
          if (getHealthState().decision) return self.locked(text);
          const target = scenario ?? recommendedScenario();
          return self.openFromText(text, `Opening the ${target.name} settings beside this chat, ready to edit.`, (o) => canvasActions.openCopy(target.cloneId, o));
        }
        if (scenario) return self.review(scenario.cloneId, text);
        if (/option|recover|recovery|fix|resolve|how do i|what (can|should)/.test(t)) return self.options(text);
        if (/diagnos|what('?s)? (wrong|going|happening)|why|detail|root cause|break ?down/.test(t)) {
          const topic = topicOf(text);
          if (topic) return self.answer(topic, text);
          return self.diagnose(text);
        }

        const topic = topicOf(text);
        if (topic) return self.answer(topic, text);
        return think(text, () => generalReply?.(text) ?? <Note>I&apos;m watching {STRATEGY.code}. Ask me what went wrong, to show the recovery options, or to compare them.</Note>, [
          step('Matching your question', 'Against this strategy\u2019s diagnosis')],
        );
      },
    };
    return self;
  }, [respond, user, generalReply, navigate, closeIris]);

  const context = useMemo(() => ({ actions }), [actions]);
  return { actions, context };
}
