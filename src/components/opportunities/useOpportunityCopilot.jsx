import { useMemo, useRef } from 'react';
import { clearanceActions, getClearanceState } from '../../data/autoClearance/store';
import {
  exitBucket,
  exitWindowMeta,
  findOpportunity,
  GAP_TYPES,
  listOpportunities,
  rulePrefill,
  SCAN_LABEL,
  strategyMembers,
} from '../../data/opportunityScan/engine';
import { defaultGroupPlan, parseGroupRequirements } from '../../data/opportunityScan/strategyPlan';
import { getOpportunityState, opportunityActions } from '../../data/opportunityScan/store';
import { SETTINGS } from '../../data/opportunityScan/seed';
import { Reveal, Say } from '../alertCopilot/conversation';
import { topicOf } from './answers';
import { DismissedNoteReply, DismissReply, RuleResultReply, RuleReviewReply, StoreAddedReply, StoreReviewReply } from './ActionFlows';
import { Overview } from './Briefing';
import { AnswerReply, DismissedReply, ExcludedReply, ExplainReply, FilterReply, OppSuggestions } from './Messages';
import { DraftCreatedReply, RecommendationReply, SimulationResultsReply } from './StrategyFlow';

const step = (label, detail) => ({ label, detail });
/** Long enough to follow the steps; with the section-by-section build a reply lands in about 3s. */
const THINK_MS = 1500;
const Note = ({ children, chips }) => (
  <Reveal>
    <Say className="copilot-bubble">{children}</Say>
    {chips && <OppSuggestions list={chips} />}
  </Reveal>
);

const scanNow = () => listOpportunities(getOpportunityState(), getClearanceState());
const oppNow = (id) => findOpportunity(getOpportunityState(), getClearanceState(), id);
const flowNow = (id) => id && getOpportunityState().flows[id];

/** The opening scan, shown step by step like the other agentic flows. */
const SCAN_STEPS = [
  step('Reading inventory and forecasts', `Refreshed ${SCAN_LABEL}`),
  step('Matching stock to strategies and rules', 'Finding what nothing covers'),
  step('Holding back promotions and new receipts', 'Client exclusions honoured'),
  step('Grouping and ranking opportunities', 'By value and urgency'),
];

const recommendSteps = (opp, count) => [
  step('Grouping stock that exits together', exitWindowMeta(exitBucket(opp)).label),
  step('Pre-filling scope, dates and guardrails', 'Country, Channel and Store Group'),
  step('Shaping the recommended plan', `${count} ${count === 1 ? 'class' : 'classes'}, sized from current sell-down`),
];

function explainSteps(opp) {
  if (!opp) return [step('Looking for the opportunity', 'It may already be dismissed')];
  return [
    step('Reading the bundled stock', `${opp.cpids} styles · ${opp.stores} stores`),
    step('Checking coverage', GAP_TYPES[opp.gapType].hint),
    step('Projecting the impact and next steps', opp.urgency.label),
  ];
}

const CONFIRM = /^\s*(yes|yep|ok(ay)?|sure|confirm|go ahead|proceed|continue|looks? good|sounds good|do it|create( it| the draft| draft| strategy)?)\b/;

/**
 * UC16 Opportunity conversation. Iris detects, groups and ranks the opportunities, then recommends
 * one markdown strategy per exit-window group and drives it to a Draft. It never submits or
 * approves on its own; the planner confirms the create.
 */
export default function useOpportunityCopilot({ respond, user, closeIris, generalReply, navigate }) {
  const isAdmin = user?.role === 'Administrator';
  const focus = useRef(null);

  const actions = useMemo(() => {
    const think = (userText, render, steps, delay = THINK_MS) => respond(userText, render, { steps, delay });
    const note = (text, content, chips) =>
      think(text, () => <Note chips={chips}>{content}</Note>, [step('Reading your message', 'Checking what I can do')], 700);

    const self = {
      start: (intent) => {
        focus.current = null;
        switch (intent?.type) {
          case 'open':
            return self.open(intent.oppId);
          case 'review':
            return self.review(intent.oppId);
          case 'filter':
            return self.filter(intent.gapType);
          default:
            return think(null, () => <Overview />, SCAN_STEPS, 2600);
        }
      },

      overview: (userText = null) => {
        focus.current = null;
        return think(userText, () => <Overview />, [step('Refreshing this week\u2019s opportunities', 'Ranked by value and urgency')]);
      },

      open: (oppId, userText = null) => {
        focus.current = oppId;
        return think(userText, () => <ExplainReply oppId={oppId} />, explainSteps(oppNow(oppId)));
      },

      filter: (gapType, userText = null) => {
        focus.current = null;
        const n = scanNow().open.filter((o) => o.gapType === gapType).length;
        return think(userText, () => <FilterReply gapType={gapType} />, [
          step(`Filtering to ${GAP_TYPES[gapType].label.toLowerCase()}`, `${n} ${n === 1 ? 'opportunity' : 'opportunities'}`),
        ]);
      },

      excluded: (userText = null) =>
        think(userText, () => <ExcludedReply />, [step('Listing held-back stock', 'Promotions, fresh receipts and exclusions')]),

      dismissedList: (userText = null) =>
        think(userText, () => <DismissedReply />, [step('Opening your dismissals', `${Object.keys(getOpportunityState().dismissed).length} recorded`)]),

      answer: (oppId, topic, userText = null, otherId) => {
        focus.current = oppId;
        const opp = oppNow(oppId);
        return think(userText, () => <AnswerReply oppId={oppId} topic={topic} otherId={otherId} />, [
          step(`Looking at ${opp?.productGroup ?? 'the opportunity'}`, 'Inventory, sales rate and coverage'),
        ], 900);
      },

      ask: (q) => {
        if (q.type === 'topic') return self.answer(q.oppId, q.topic, q.label);
        if (q.type === 'action') return self[q.action](q.oppId, q.label);
        if (q.type === 'review') return self.review(q.oppId, q.label);
        if (q.type === 'filter') return self.filter(q.gapType, q.label);
        if (q.type === 'excluded') return self.excluded(q.label);
        if (q.type === 'open') return self.open(q.oppId, q.label);
        return self.overview(q.label);
      },

      // ---------- Agentic strategy creation (UC7) ----------

      /** Review: the single entry point from a card. Store gaps fold into their live strategy. */
      review: (oppId, userText = null) => {
        const opp = oppNow(oppId);
        if (!opp) return self.open(oppId, userText);
        if (opp.gapType === 'store') return self.stores(oppId, userText);
        return self.recommend(oppId, { userText });
      },

      recommend: (oppId, { userText = null, ack = null } = {}) => {
        focus.current = oppId;
        const opp = oppNow(oppId);
        if (!opp) return self.open(oppId, userText);
        const members = strategyMembers(opp, scanNow().open);
        const flow = flowNow(oppId);
        if (!flow?.plan || flow.draftId) {
          opportunityActions.setFlow(oppId, { lead: oppId, plan: defaultGroupPlan(members) });
        }
        return think(userText, () => <RecommendationReply oppId={oppId} ack={ack} />, recommendSteps(opp, members.length), ack ? THINK_MS : 2400);
      },

      patchGroup: (oppId, patch) => opportunityActions.patchFlow(oppId, { plan: patch }),
      setGroupGoal: (oppId, goal) => opportunityActions.patchFlow(oppId, { plan: { goal } }),
      toggleMember: (oppId, memberId) => {
        const { plan } = flowNow(oppId);
        const dropped = plan.dropped.includes(memberId) ? plan.dropped.filter((x) => x !== memberId) : [...plan.dropped, memberId];
        opportunityActions.patchFlow(oppId, { plan: { dropped } });
      },

      createGroupStrategy: (oppId, userText = null) => {
        const flow = flowNow(oppId);
        const members = strategyMembers(oppNow(oppId), scanNow().open).filter((o) => !flow.plan.dropped.includes(o.id));
        const draftId = opportunityActions.nextDraftId();
        members.forEach((o) => opportunityActions.saveDraft(o.id, { id: draftId, name: flow.plan.name, status: 'Draft' }));
        opportunityActions.patchFlow(oppId, { draftId, memberIds: members.map((o) => o.id) });
        return think(userText, () => <DraftCreatedReply oppId={oppId} />, [
          step('Creating the draft strategy', flow.plan.name),
          step('Saving the scope and guardrails', `${members.length} ${members.length === 1 ? 'class' : 'classes'}, ready for the Workbench`),
        ], 2600);
      },

      /** Simulates the Workbench optimizer run on a created draft and shows the results preview. */
      simulate: (oppId, userText = null) => {
        focus.current = oppId;
        const flow = flowNow(oppId);
        return think(userText, () => <SimulationResultsReply oppId={oppId} />, [
          step('Running the optimizer', flow?.plan?.name ?? 'Recommended price path'),
          step('Simulating sell-through and margin', 'IA Recommended and Finalized plans'),
        ], 2600);
      },

      // ---------- Add Stores (store gaps) ----------

      stores: (oppId, userText = null) => {
        focus.current = oppId;
        return think(userText, () => <StoreReviewReply oppId={oppId} />, [
          step('Finding the uncovered stores', 'In the same Country, Division and Channel'),
          step('Preparing a V2 Draft', 'Effective from the next price change date'),
        ]);
      },

      confirmStores: (oppId, fields) => {
        const add = opportunityActions.saveStoreAdd(oppId, {
          strategy: fields.strategy,
          owner: fields.owner,
          storeGroups: fields.storeGroups,
          effective: fields.effective,
          stores: fields.stores,
          cpids: fields.cpids,
          value: fields.value,
        });
        return think(null, () => <StoreAddedReply add={add} />, [
          step('Creating Draft V2', add.id),
          step(`Routing it to ${fields.owner}`, `Effective ${fields.effective} once approved`),
        ]);
      },

      // ---------- Extend Clearance Rule (offered after a draft includes a rule gap) ----------

      rule: (oppId, userText = null) => {
        focus.current = oppId;
        const prefill = rulePrefill(oppNow(oppId), getClearanceState());
        return think(userText, () => <RuleReviewReply oppId={oppId} />, [
          step(prefill.mode === 'extend' ? 'Reading the existing rule' : 'Checking for a department rule', prefill.mode === 'extend' ? `${prefill.config.name}, v${prefill.config.version}` : 'None configured'),
          step('Preparing the change', prefill.mode === 'extend' ? 'Adding the excluded class' : 'A new setup from the fallback trigger'),
        ]);
      },

      confirmRule: (oppId) => {
        const opp = oppNow(oppId);
        const prefill = rulePrefill(opp, getClearanceState());
        const cfg =
          prefill.mode === 'extend'
            ? clearanceActions.extendRuleClass(prefill.config.id, opp.className, user)
            : clearanceActions.createConfig(prefill.newRule, user);
        const result = { mode: prefill.mode, configId: cfg.id, name: cfg.name, version: cfg.version, className: opp.className };
        opportunityActions.saveExtension(oppId, { configId: result.configId, mode: result.mode });
        return think(null, () => <RuleResultReply result={result} />, [
          step(result.mode === 'extend' ? 'Saving the new rule version' : 'Saving the new setup', `v${result.version}`),
          step("Adding it to tomorrow's run", result.className),
        ]);
      },

      viewOnPage: (configId) => {
        navigate?.('/marksmart/auto-clearance');
        clearanceActions.focusConfig(configId);
        closeIris();
      },

      // ---------- Dismiss ----------

      dismiss: (oppId, userText = null) => {
        focus.current = oppId;
        return think(userText, () => <DismissReply oppId={oppId} />, [step('Opening the dismissal', 'A short reason keeps the audit trail')], 700);
      },

      confirmDismiss: (oppId, reason) => {
        const opp = oppNow(oppId);
        const name = opp?.productGroup ?? 'the opportunity';
        opportunityActions.dismiss(oppId, reason, opp?.value ?? 0, name);
        focus.current = null;
        return think(null, () => <DismissedNoteReply reason={reason} productGroup={name} />, [
          step('Recording your reason', reason),
          step('Setting the re-alert threshold', `+${SETTINGS.realertGrowthPct}% value at risk`),
        ]);
      },

      restore: (oppId) => {
        const name = getOpportunityState().dismissed[oppId]?.name;
        opportunityActions.restore(oppId);
        return self.open(oppId, `Restore ${name}`);
      },

      // ---------- Typed messages ----------

      send: (text) => {
        const t = text.toLowerCase();
        const { open, resolved } = scanNow();
        const current = focus.current && oppNow(focus.current);

        if (/^\s*(thanks|thank you|great|perfect|nice|cool|got it)( iris)?[\s.!]*$/.test(t)) {
          return note(text, 'Any time. Ask me about any opportunity, or say “show all opportunities” to see the list.');
        }
        if (/all (the )?opportunit|overview|back to|show (me )?(the )?(list|everything)|what (did you|have you) (find|found)/.test(t)) {
          return self.overview(text);
        }

        // Naming another opportunity switches focus to it, or compares it with the current one.
        const named = [...open, ...resolved].find(
          (o) => t.includes(o.productGroup.toLowerCase()) || (o.className && t.includes(o.className.toLowerCase())),
        );
        if (named && current && named.id !== current.id && /compare|\bvs\b|versus|or the/.test(t)) {
          return self.answer(current.id, 'compare', text, named.id);
        }
        if (named && named.id !== current?.id) return self.open(named.id, text);

        // An active recommendation (no draft yet): typed requirements, confirm or cancel.
        const flow = flowNow(focus.current);
        if (flow?.plan && !flow.draftId && current) {
          const members = strategyMembers(current, open);
          const { patch, notes } = parseGroupRequirements(text, members, flow.plan);
          if (notes.length) {
            opportunityActions.patchFlow(focus.current, { plan: patch });
            return self.recommend(focus.current, { userText: text, ack: `Got it: ${notes.join(', ')}. Here's the updated strategy.` });
          }
          if (CONFIRM.test(t)) return self.createGroupStrategy(focus.current, text);
          if (/cancel|stop|never ?mind/.test(t)) return self.overview(text);
        }

        if (/uncovered/.test(t) && !current) return self.filter('uncovered', text);
        if (/store gaps|rule gaps|coverage gaps/.test(t)) return self.filter(/store/.test(t) ? 'store' : 'rule', text);
        if (/dismissed|\b(what|which|show|list)\b.*\bdismiss/.test(t)) return self.dismissedList(text);

        if (current) {
          const done = resolved.some((o) => o.id === current.id);
          if (!done) {
            if (/dismiss|ignore|not interested|skip this/.test(t)) return self.dismiss(current.id, text);
            if (/add (the )?stores/.test(t) && current.gapType === 'store') return self.stores(current.id, text);
            if (/(extend|update) (the )?(clearance )?rule/.test(t) && current.gapType === 'rule') return self.rule(current.id, text);
            if (/review|create|build|start|set ?up|make|strateg|build it|let'?s (do it|start|go)|fix (it|this)|go ahead|proceed/.test(t) || CONFIRM.test(t)) {
              return self.review(current.id, text);
            }
          }
          const topic = topicOf(text);
          if (topic) return self.answer(current.id, topic, text);
          return self.answer(current.id, 'help', text);
        }

        if (/held back|skipped|excluded|exclusion/.test(t)) return self.excluded(text);
        if (/rule/.test(t)) return self.filter('rule', text);
        if (/store/.test(t)) return self.filter('store', text);
        if (open.length && /first|start|priorit|urgent|should i|recommend|biggest|top/.test(t)) return self.open(open[0].id, text);
        if (open.length && /rank|how did you/.test(t)) return self.answer(open[0].id, 'rank', text);
        if (/summary|everything|opportun|scan/.test(t)) return self.overview(text);
        return think(text, () => generalReply(text) ?? <Note>Pick an opportunity and I can explain why it was flagged, what it&apos;s worth and build the strategy with you. Try &ldquo;review the knit tops&rdquo; or &ldquo;which should I tackle first?&rdquo;.</Note>, [
          step('Matching your question', 'Against this week\u2019s opportunities'),
        ]);
      },
    };
    return self;
  }, [respond, user, closeIris, generalReply, navigate]);

  const context = useMemo(() => ({ actions, isAdmin }), [actions, isAdmin]);
  return { actions, context };
}
