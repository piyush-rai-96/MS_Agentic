import { useMemo, useRef, useState } from 'react';
import { APPROVALS, configsIn, limitText, METRICS, REPLAY_WEEKS, replay, scan, shortDate, sumMoney, thresholdError } from '../../data/autoClearance/engine';
import { clearanceActions, getClearanceState, itemNow, pendingProposals } from '../../data/autoClearance/store';
import {
  applyPatch,
  draftError,
  findConfig,
  findDepartment,
  findEntity,
  gapScope,
  newDraft,
  overlapping,
  parseSetup,
  scopeLabel,
  settle,
  testDraft,
  toConfig,
} from '../../data/autoClearance/setup';
import { CLUSTERS } from '../../data/autoClearance/seed';
import { Bullets, Heading, Reveal, Say } from '../alertCopilot/conversation';
import { CreatedReply, SetupReply, SetupReviewReply } from './CreateFlow';
import { ExplainReply, HistoryReply, PendingReply, ScanReply, Welcome } from './Messages';
import { LimitsReply, MissingReply, RunwayReply, SetupBrief } from './SetupReplies';
import { ChangeResultReply, ReplayReply, TuneReply } from './TuneFlow';
import { gapsNear, itemsOf, nextStep, regionText } from './insights';

const AFFIRMATIVE = /^\s*(yes|yes please|yep|sure|ok|okay|go ahead|do it|sounds good|confirm|publish|publish it|create it|submit)[\s.!]*$/i;
const step = (label, detail) => ({ label, detail });
/** Long enough to follow the steps. With the section-by-section build a reply lands in about 3 seconds. */
const THINK_MS = 1500;
const Note = ({ children }) => (
  <Reveal>
    <Say className="copilot-bubble">{children}</Say>
  </Reveal>
);
const counted = (n, one, many = `${one}es`) => `${n} ${n === 1 ? one : many}`;

// The steps name what the engine reads for this answer, with what it found.

function welcomeSteps() {
  const state = getClearanceState();
  const { items, gaps, late } = scan(state);
  return [
    step("Checking last night's evaluation", `${configsIn(state).length} setups, ${counted(items.length, 'class')}`),
    step('Looking for slow stock nobody is watching', counted(gaps.length, 'class')),
    step('Comparing start dates with the season end', `${late.length} would run out of time`),
  ];
}

function scanSteps(kind) {
  const state = getClearanceState();
  const found = scan(state);
  const read = step("Reading last night's evaluation", counted(found.items.length, 'class'));
  if (kind === 'late') {
    return [read, step('Projecting when each will trigger', 'From its weekly pace'), step('Fitting each into its season', `${found.late.length} will not fit`)];
  }
  if (kind === 'near') {
    return [read, step('Finding what holds each one back', `${found.near.length} are one condition short`), step('Trying smaller limits', `${found.near.filter((i) => i.deficit).length} need a change`)];
  }
  if (kind === 'gaps') {
    return [step('Finding slow or overstocked classes', '14+ weeks of supply, or under 25% sold'), step('Removing what setups watch', `${state.configs.length} setups checked`), step('Sizing what is left', sumMoney(found.gaps) || 'Nothing')];
  }
  return [read, step('Checking what each one is waiting for', counted(found.waiting.length, 'class'))];
}

function explainSteps(item) {
  if (item.isGap) {
    return [step('Looking for a setup that covers it', `None in ${item.division}`), step('Checking how it is selling', `${item.st}% sold in 4 weeks`)];
  }
  const failed = item.blocking ? `${METRICS[item.blocking.condition.metric].label} not met` : 'All conditions met';
  return [
    step('Reading the rule', `${item.config.name}, v${item.config.version}`),
    step("Comparing last night's readings", item.triggered ? 'Rule met' : failed),
    step('Projecting the start date', item.startsOn ? shortDate(item.startsOn) : 'No date at this pace'),
  ];
}

/** Steps for the follow-ups about one setup. */
function setupSteps(type, configId) {
  const state = getClearanceState();
  const config = state.configs.find((c) => c.id === configId);
  const items = itemsOf(state, configId);
  const { guardrails: g } = config;
  if (type === 'runway') {
    const short = items.filter((i) => i.deficit > 0).length;
    return [
      step('Reading the season end', shortDate(config.end)),
      step('Projecting start dates', counted(items.length, 'class')),
      step(`Fitting ${config.weeks} weeks into what is left`, short ? `${short} short` : 'All fit'),
    ];
  }
  if (type === 'limits') {
    return [step('Reading the discount limits', `${g.minDiscount}% to ${g.maxDiscount}%`), step('Checking who signs off', APPROVALS[config.approval].short)];
  }
  if (type === 'missing') {
    return [step(`Scanning ${config.division}`, 'Slow and overstocked classes'), step('Comparing with every setup', `${counted(gapsNear(state, config).length, 'class')} not covered`)];
  }
  return [step('Opening the version history', `v${config.version}`)];
}

/**
 * Auto Clearance conversation. Iris explains and proposes; it never starts a clearance or
 * approves a markdown, and a rule only changes after its replay has been shown.
 */
export default function useClearanceCopilot({ respond, user, closeIris, generalReply }) {
  const [drafts, setDrafts] = useState({});
  const [tunes, setTunes] = useState({});
  const draftsRef = useRef(drafts);
  const tunesRef = useRef(tunes);
  const counter = useRef(0);
  // What a typed answer refers to: { type: 'draft' | 'tune', id }, and what "go ahead" would do.
  const focus = useRef(null);
  const suggestion = useRef(null);
  // The setup being talked about, and the follow-ups already used in this session.
  const about = useRef(null);
  const asked = useRef(new Set());
  const isAdmin = user?.role === 'Administrator';

  const actions = useMemo(() => {
    const state = getClearanceState;
    const commitDraft = (id, draft) => {
      draftsRef.current = { ...draftsRef.current, [id]: draft };
      setDrafts(draftsRef.current);
    };
    const commitTune = (id, tune) => {
      tunesRef.current = { ...tunesRef.current, [id]: tune };
      setTunes(tunesRef.current);
    };
    const refocus = (next = null) => {
      focus.current = next;
      suggestion.current = next ? null : nextStep(state());
    };
    const think = (userText, render, steps) => respond(userText, render, { steps, delay: THINK_MS });
    const note = (text, content, activity = step('Reading your message', 'Checking what I can do')) =>
      think(text, () => <Note>{content}</Note>, [activity]);

    const showReview = (id, userText, preface) => {
      const draft = { ...draftsRef.current[id], phase: 'review', reviewVersion: draftsRef.current[id].reviewVersion + 1 };
      commitDraft(id, draft);
      refocus({ type: 'draft', id });
      const { watched } = testDraft(draft, state());
      think(userText, () => <SetupReviewReply draftId={id} version={draft.reviewVersion} snapshot={draft} preface={preface} />, [
        step('Filling in the remaining settings', 'Price levels, discount limits and price change calendar'),
        step('Checking for overlapping setups', `Against ${state().configs.length} active setups`),
        step("Testing it on last night's numbers", watched.length ? watched.map((g) => g.className).join(', ') : `Slow stock in ${scopeLabel(draft)}`),
      ]);
    };

    const self = {
      /** Opens a new session on what the user asked for, or on the overall picture. */
      start: (intent) => {
        draftsRef.current = {};
        tunesRef.current = {};
        setDrafts({});
        setTunes({});
        refocus();
        about.current = null;
        asked.current = new Set();
        switch (intent?.type) {
          case 'scan':
            return self.scan(intent.kind);
          case 'create':
            return self.create({});
          case 'explain':
            return self.explain(intent.itemId);
          case 'config':
            return self.describeConfig(intent.configId);
          case 'history':
            return self.history(intent.configId);
          default:
            return think(null, () => <Welcome />, welcomeSteps());
        }
      },

      // ---------- Understanding what is happening ----------

      scan: (kind, userText = null) => {
        refocus();
        about.current = null;
        const items = scan(state())[kind];
        // "Go ahead" follows the first row on screen.
        const first = items.find((i) => i.isGap || (i.nearMiss && i.deficit > 0));
        if (first) suggestion.current = { kind: first.isGap ? 'create' : 'tune', item: first };
        think(userText, () => <ScanReply kind={kind} items={items} />, scanSteps(kind));
      },

      explain: (itemId, userText = null) => {
        const item = itemNow(itemId);
        refocus();
        about.current = item.config?.id ?? null;
        asked.current.add(`why:${itemId}`);
        if (item.isGap || item.nearMiss) suggestion.current = { kind: item.isGap ? 'create' : 'tune', item };
        think(userText, () => <ExplainReply item={item} />, explainSteps(item));
      },

      /** The brief Iris opens with when asked about one setup. */
      describeConfig: (configId, userText = null) => {
        const config = state().configs.find((c) => c.id === configId);
        const items = itemsOf(state(), configId);
        refocus();
        about.current = configId;
        const first = items.find((i) => i.nearMiss && i.deficit > 0);
        if (first) suggestion.current = { kind: 'tune', item: first };
        think(userText, () => <SetupBrief configId={configId} />, [
          step('Reading the setup', `${config.name}, v${config.version}`),
          step("Checking last night's readings", items.map((i) => i.className).join(', ') || 'Nothing close'),
          step('Fitting the clearance into the season', `${config.weeks} weeks before ${shortDate(config.end)}`),
        ]);
      },

      history: (configId, userText = null) => {
        about.current = configId;
        asked.current.add(`history:${configId}`);
        think(userText, () => <HistoryReply configId={configId} />, setupSteps('history', configId));
      },

      /** Answers a suggested follow-up. */
      ask: (q) => {
        asked.current.add(q.id);
        if (q.type === 'scan') return self.scan(q.kind, q.label);
        if (q.type === 'why') return self.explain(q.itemId, q.label);
        if (q.type === 'tune') return self.tune(q.itemId, q.label);
        if (q.type === 'create') return self.createFor(q.itemId, q.label);
        if (q.type === 'history') return self.history(q.configId, q.label);
        const Reply = { runway: RunwayReply, limits: LimitsReply, missing: MissingReply }[q.type];
        refocus();
        about.current = q.configId;
        return think(q.label, () => <Reply configId={q.configId} />, setupSteps(q.type, q.configId));
      },

      asked: () => asked.current,

      pending: (userText = null) =>
        think(userText, () => <PendingReply />, [step('Checking for rule changes', `${pendingProposals(state()).length} waiting`)]),

      // ---------- Changing a trigger ----------

      tune: (itemId, userText = null) => {
        const item = itemNow(itemId);
        if (!item?.nearMiss) return self.explain(itemId, userText);
        about.current = item.config.id;
        if (!state().dataHealthy) {
          return note(userText, "There is an open data issue, so I can't replay or change a rule until it is cleared. I can still explain what happened last night.");
        }
        if (pendingProposals(state()).some((p) => p.itemId === itemId)) return self.pending(userText);
        const id = `tune-${++counter.current}`;
        commitTune(id, { id, item, value: null, run: 0, replay: null, status: 'open' });
        refocus({ type: 'tune', id });
        return think(userText, () => <TuneReply tuneId={id} />, [
          step('Finding the condition that holds it back', METRICS[item.blocking.condition.metric].label),
          step('Trying nearby limits', 'And the start date each one gives'),
        ]);
      },

      /** Runs the replay for a value. Nothing can be published without one. */
      tryValue: (id, value, userText = null) => {
        const tune = tunesRef.current[id];
        if (tune.status !== 'open') return undefined;
        const problem = thresholdError(tune.item, value);
        if (problem) return note(userText, problem);
        // Another change may have been published since this question was asked.
        const item = itemNow(tune.item.id);
        if (!item.nearMiss) {
          commitTune(id, { ...tune, status: 'closed' });
          return self.explain(item.id, userText);
        }
        const run = tune.run + 1;
        const result = replay(state(), item, value);
        commitTune(id, { ...tune, item, value, run, replay: result });
        refocus({ type: 'tune', id });
        return respond(userText, () => <ReplayReply tuneId={id} run={run} result={result} item={item} />, {
          delay: THINK_MS + 400,
          steps: [
            step(`Replaying the last ${REPLAY_WEEKS} weeks`, `${METRICS[item.blocking.condition.metric].label} ${limitText(item.blocking.condition, value)}`),
            step('Checking every other class in this setup', `${item.config.name}, v${item.config.version}`),
            step('Comparing with past clearances', `Completed ${item.department} clearances`),
          ],
        });
      },

      publish: (id, userText = null) => {
        const tune = tunesRef.current[id];
        if (tune.status !== 'open' || !tune.replay) return undefined;
        const live = itemNow(tune.item.id);
        if (live.config.version !== tune.item.config.version) return self.tryValue(id, tune.value, userText);
        const proposal = clearanceActions.proposeChange({ item: tune.item, replay: tune.replay }, user);
        if (!proposal) return note(userText, "There is an open data issue, so this change can't be saved yet. The replay above stays available.");
        commitTune(id, { ...tune, status: proposal.status, proposalId: proposal.id });
        refocus();
        return respond(userText, () => <ChangeResultReply proposalId={proposal.id} />, {
          delay: THINK_MS,
          steps:
            proposal.status === 'applied'
              ? [step('Saving the new version', `v${proposal.version}`), step('Re-checking every class', 'With the new rule')]
              : [step('Sending it to an admin', 'With the replay attached')],
        });
      },

      dismissTune: (id) => {
        commitTune(id, { ...tunesRef.current[id], status: 'closed' });
        refocus();
        note(null, 'The rule stays as it is.', step('Closing the replay', tunesRef.current[id].item.config.name));
      },

      decide: (proposalId, approve) => {
        if (!approve) {
          clearanceActions.reject(proposalId);
          return note(null, 'Declined. The rule stays as it is.', step('Closing the request', 'No change made'));
        }
        const proposal = clearanceActions.approve(proposalId, user);
        if (!proposal) return note(null, "This can't be published: the rule has changed since the replay, or a data issue is open. Ask me to replay it again.");
        refocus();
        return respond(null, () => <ChangeResultReply proposalId={proposalId} />, {
          delay: THINK_MS,
          steps: [step('Saving the new version', `v${proposal.version}`), step('Re-checking every class', 'With the new rule')],
        });
      },

      restore: (configId, version) => {
        const now = clearanceActions.restore(configId, version, user);
        if (!now) return undefined;
        refocus();
        return note(null, `The rule from v${version} is back, saved as v${now}. It applies from tomorrow's run.`, step(`Restoring v${version}`, `Saved as v${now}`));
      },

      // ---------- Creating a setup ----------

      create: ({ scope, patch, answered }, userText = null) => {
        const id = `setup-${++counter.current}`;
        const draft = { ...newDraft({ scope, patch, answered }, state()), id, status: 'draft', phase: 'gathering', reviewVersion: 0 };
        commitDraft(id, draft);
        refocus({ type: 'draft', id });
        if (draft.queueIndex === draft.queue.length) return showReview(id, userText);
        return respond(userText, () => <SetupReply draftId={id} />, {
          delay: THINK_MS,
          steps: scope
            ? [step('Checking how it is selling', scopeLabel(draft)), step('Borrowing from your existing setups', 'Rules, targets and calendar')]
            : [step('Finding slow stock nobody is watching', regionText(state().filters)), step('Borrowing from your existing setups', 'Rules, targets and calendar')],
        });
      },

      createFor: (gapId, userText = null) => {
        const gap = itemNow(gapId);
        // The gap may have been closed by a setup created further down the conversation.
        if (!gap?.isGap) return note(userText, 'A setup already covers this now, so there is nothing left to do here.');
        return self.create({ scope: gapScope(gap) }, userText);
      },

      choose: (id, index, patch) => {
        const draft = draftsRef.current[id];
        if (draft.status !== 'draft') return;
        const next = applyPatch(draft, patch, state());
        const isCurrent = draft.phase === 'gathering' && index === draft.queueIndex;
        if (isCurrent) next.queueIndex = index + 1;
        commitDraft(id, next);
        if (isCurrent && next.queueIndex === next.queue.length) showReview(id, null);
      },

      updateDraft: (id, patch) => commitDraft(id, { ...draftsRef.current[id], ...patch }),

      confirm: (id, userText = null) => {
        const draft = draftsRef.current[id];
        if (draft.status !== 'draft') return undefined;
        const problem = draftError(draft, state());
        if (problem) return note(userText, problem);
        const { caught } = testDraft(draft, state());
        const config = clearanceActions.createConfig(toConfig(draft), user);
        commitDraft(id, { ...draft, status: 'created', configId: config.id });
        refocus();
        return respond(userText, () => <CreatedReply draftId={id} configId={config.id} caught={caught} />, {
          delay: THINK_MS,
          steps: [step('Saving your setup', config.name), step("Adding it to tomorrow's run", config.pcd)],
        });
      },

      cancel: (id) => {
        commitDraft(id, { ...draftsRef.current[id], status: 'cancelled' });
        refocus();
        note(null, 'Nothing was created.', step('Discarding the draft', scopeLabel(draftsRef.current[id])));
      },

      undoCreate: (id) => {
        const { configId, ...draft } = draftsRef.current[id];
        clearanceActions.deleteConfig(configId);
        commitDraft(id, { ...draft, status: 'draft' });
        showReview(id, null, `I removed ${configId}. Your settings are back here if you want to change something.`);
      },

      viewOnPage: (configId) => {
        clearanceActions.focusConfig(configId);
        closeIris();
      },

      // ---------- Typed messages ----------

      send: (text) => {
        const now = state();
        const { type, id } = focus.current ?? {};
        const draft = type === 'draft' ? draftsRef.current[id] : null;
        const tune = type === 'tune' ? tunesRef.current[id] : null;

        if (AFFIRMATIVE.test(text)) {
          if (draft?.phase === 'review') return self.confirm(id, text);
          if (draft) return note(text, "Answer the question above and I'll take it straight to your review.");
          if (tune?.replay) return self.publish(id, text);
          if (tune) return note(text, 'Pick a value above first. I replay every change before it can go live.');
          const next = suggestion.current;
          if (next) return next.kind === 'create' ? self.createFor(next.item.id, text) : self.tune(next.item.id, text);
        }
        if (/^\s*(thanks|thank you|great|perfect|nice|cool|got it)( iris)?[\s.!]*$/i.test(text)) {
          const next = nextStep(now);
          suggestion.current = next;
          return note(text, next ? `Any time. I'd ${next.text} next.` : 'Any time.', step('Checking what is still open', next?.item.className ?? 'Nothing urgent'));
        }
        if (/^\s*(cancel|stop|never ?mind|forget it)[\s.!]*$/i.test(text)) {
          if (draft) return self.cancel(id);
          if (tune) return self.dismissTune(id);
        }
        const dataIssue = text.match(/\b(flag|raise|clear|resolve)\b.*\bdata (issue|health)/i);
        if (dataIssue) {
          const healthy = /clear|resolve/i.test(dataIssue[1]);
          clearanceActions.setDataHealthy(healthy);
          return note(text, healthy ? 'Data is healthy again, so rule changes are back on.' : 'Data issue flagged. I can still explain results, but rule changes are on hold until it is cleared.');
        }

        const entity = findEntity(text, now);
        const wantsNew = /\b(create|build|new|add|start|set ?up|make)\b/i.test(text) && (/\b(set ?up|clearance|rule|configuration)\b/i.test(text) || entity?.isGap);
        const isQuestion = /^\s*(why|what|which|when|how|show|list|is|are|did)\b/i.test(text);
        const { patch, answered, changes } = parseSetup(text, draft);

        // An answer or a change to the setup being drafted.
        if (draft && changes.length && !wantsNew && !isQuestion) {
          const next = settle(applyPatch(draft, patch, now), answered);
          commitDraft(id, next);
          if (draft.phase === 'review') return showReview(id, text, <Bullets items={changes} />);
          if (next.queueIndex === next.queue.length) return showReview(id, text);
          return think(
            text,
            () => (
              <Reveal>
                <Heading>Updated</Heading>
                <Bullets items={changes} />
              </Reveal>
            ),
            [step('Applying your change', counted(changes.length, 'setting', 'settings'))],
          );
        }
        if (draft && draft.phase === 'gathering' && draft.queue[draft.queueIndex] === 'cover' && entity?.isGap) {
          self.choose(id, draft.queueIndex, { scope: gapScope(entity) });
          return note(text, `${entity.className} in ${entity.cluster} it is. The next question is above.`);
        }
        const typed = text.match(/\d[\d,]*(?:\.\d+)?/);
        if (tune && typed && !entity && !isQuestion) return self.tryValue(id, Number(typed[0].replace(/,/g, '')), text);

        // A question about the setup on screen, in the user's own words.
        if (about.current && !entity && !wantsNew) {
          const type =
            (/\b(finish|runway|in time|season ends?|enough time)\b/i.test(text) && 'runway') ||
            (/\b(deep|discounts?|markdowns?|limits?|guardrails?|approves?|sign(s)? off)\b/i.test(text) && !/\bpending\b/i.test(text) && 'limits') ||
            (/\bmiss(ing)?\b.*\b(stock|class|it)\b|\bit (is )?missing\b/i.test(text) && 'missing');
          if (type) return self.ask({ id: `${type}:${about.current}`, type, configId: about.current, label: text });
          const items = itemsOf(now, about.current);
          const focusItem = items.find((i) => i.nearMiss && i.deficit > 0) ?? items.find((i) => i.nearMiss || i.late) ?? items[0];
          if (focusItem && /\b(fix|what should|recommend|bring it forward)\b/i.test(text)) return self.tune(focusItem.id, text);
          if (focusItem && /\bwhy\b/i.test(text)) return self.explain(focusItem.id, text);
        }

        if (/\b(version|history|roll ?back|restore)\b/i.test(text)) {
          return self.history(findConfig(text, now)?.id ?? entity?.config?.id ?? about.current ?? now.selectedId, text);
        }
        if (wantsNew) {
          if (entity && !entity.isGap) {
            return think(
              text,
              () => (
                <ExplainReply item={entity} intro={`${entity.className} is already watched by ${entity.config.name}. A second setup would mark it down twice.`} />
              ),
              explainSteps(entity),
            );
          }
          const scope = entity ? gapScope(entity) : findDepartment(text, now);
          const [clash] = scope && !entity ? overlapping(scope, now) : [];
          if (clash) return self.describeConfig(clash.id, text);
          return self.create({ scope: scope ?? undefined, patch, answered }, text);
        }
        if (/\b(pending|approvals?|sign ?off)\b/i.test(text) && pendingProposals(now).length) return self.pending(text);
        if (entity) {
          return /\b(tune|simulate|loosen|relax|threshold|replay|bring|earlier|fix)\b/i.test(text) ? self.tune(entity.id, text) : self.explain(entity.id, text);
        }
        const cluster = CLUSTERS.find((c) => new RegExp(`\\b${c}\\b`, 'i').test(text));
        if (cluster) clearanceActions.setFilters({ clusters: [cluster], divisions: [] });
        if (/\blate|too late|runway|run out|season\b/i.test(text)) return self.scan('late', text);
        if (/near|almost|close to|miss/i.test(text)) return self.scan('near', text);
        if (/\bgaps?\b|uncovered|not covered|coverage|nobody|unwatched/i.test(text)) return self.scan('gaps', text);
        if (/waiting|on hold|stuck|blocked|held|draft/i.test(text)) return self.scan('waiting', text);
        const config = findConfig(text, now);
        if (config) return self.describeConfig(config.id, text);
        if (cluster || /overview|summary|attention|start over|how are we doing/i.test(text)) {
          refocus();
          return think(text, () => <Welcome />, welcomeSteps());
        }
        const { late } = scan(now);
        return think(
          text,
          () =>
            generalReply(text) ?? (
              <Note>
                I didn&apos;t catch a product or setup in that. Try “Why haven&apos;t Puffer Jackets started?” or “Set up a clearance for
                Fleece Hoodies for 6 weeks”.
                {late.length > 0 && ` “Show late risks” lists the ${sumMoney(late)} running out of time.`}
              </Note>
            ),
          [step('Matching your question', 'Against your setups and classes')],
        );
      },
    };
    return self;
  }, [respond, user?.name, user?.role, closeIris, generalReply]);

  const context = useMemo(() => ({ drafts, tunes, actions, isAdmin }), [drafts, tunes, actions, isAdmin]);
  return { actions, context };
}
