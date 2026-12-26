import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChatBotComponent } from 'impact-ui/Chatbot';
import { getCurrentUser } from '../auth';
import { CopilotContext } from './alertCopilot/conversation';
import useAlertCopilot from './alertCopilot/useAlertCopilot';
import { ClearanceContext } from './clearance/context';
import useClearanceCopilot from './clearance/useClearanceCopilot';
import { OpportunityContext } from './opportunities/context';
import useOpportunityCopilot from './opportunities/useOpportunityCopilot';
import { StrategyHealthContext } from './strategyHealth/context';
import useStrategyHealthCopilot from './strategyHealth/useStrategyHealthCopilot';
import StrategyCanvas from './strategyHealth/canvas/StrategyCanvas';
import { canvasActions } from '../data/strategyHealth/canvasStore';
import { alertActions } from '../data/alertStore';
import { clearanceActions } from '../data/autoClearance/store';
import { getStrategyKpiTotals, getStrategyTable, getUpcomingPcds, STRATEGY_PERIOD_LABEL } from '../data/strategies';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const integer = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const pct = (v) => `${v.toFixed(1)}%`;

const MODEL_OPTIONS = [
  { label: 'Fast', value: 'fast' },
  { label: 'Thinking', value: 'thinking' },
];

/** Suggested prompts and answers per product; Iris only knows the product it is opened from. */
const PRODUCT_PROMPTS = {
  marksmart: [
    { id: 'opportunities', label: 'What markdown opportunities did you find this week?' },
    { id: 'upcoming', label: 'List the strategies going live in the next 7 days' },
    { id: 'gm', label: 'Compare finalized vs IA recommended GM $ for this period' },
    { id: 'markdown', label: 'Which strategies carry the deepest markdown %?' },
    { id: 'mine', label: 'Show the strategies created by me' },
  ],
};

const allStrategies = () => getStrategyTable({ viewBy: 'strategy', criticality: [], stages: [] }).rows;

function UpcomingReply() {
  const pcds = getUpcomingPcds(7);
  return (
    <div className="iris-reply">
      <p>
        <strong>{pcds.length} PCDs</strong> go live in the next 7 days:
      </p>
      <ul>
        {pcds.map((p) => (
          <li key={p.id}>
            <strong>{p.strategy}</strong> PCD {p.pcd} on {p.start}: {p.stage.label.toLowerCase()} ({p.combos}{' '}
            {p.stage.unit.toLowerCase()})
          </li>
        ))}
      </ul>
      <p>Approving the pending ones today keeps every price change on schedule.</p>
    </div>
  );
}

function GmReply() {
  const { finalized: fa, recommended: ia, actual } = getStrategyKpiTotals();
  const diff = fa.gm - ia.gm;
  return (
    <div className="iris-reply">
      <p>For {STRATEGY_PERIOD_LABEL}, across all strategies:</p>
      <ul>
        <li>
          Finalized gross margin <strong>{usd.format(fa.gm)}</strong> at {pct(fa.gmPct)} GM
        </li>
        <li>
          IA recommended gross margin <strong>{usd.format(ia.gm)}</strong> at {pct(ia.gmPct)} GM
        </li>
        <li>
          Season to date actual gross margin <strong>{usd.format(actual.gm)}</strong> at {pct(actual.gmPct)} GM
        </li>
      </ul>
      <p>
        The finalized plan is <strong>{usd.format(Math.abs(diff))}</strong> {diff < 0 ? 'below' : 'above'} IA's
        recommendation, mainly from deeper discounts ({pct(fa.avgDiscount)} vs {pct(ia.avgDiscount)}).
      </p>
    </div>
  );
}

function MarkdownReply() {
  const top = [...allStrategies()].sort((a, b) => b.fa.markdownPct - a.fa.markdownPct).slice(0, 3);
  return (
    <div className="iris-reply">
      <p>Deepest finalized markdowns, as a % of net sales:</p>
      <ul>
        {top.map((r) => (
          <li key={r.id}>
            <strong>{r.strategy}</strong>: {pct(r.fa.markdownPct)} (IA {pct(r.ia.markdownPct)}),{' '}
            {usd.format(r.fa.markdown)} markdown
          </li>
        ))}
      </ul>
    </div>
  );
}

function MineReply({ userName }) {
  const mine = allStrategies().filter((r) => r.createdBy.split(', ').includes(userName));
  if (!mine.length) {
    return (
      <div className="iris-reply">
        <p>
          No strategies in {STRATEGY_PERIOD_LABEL} were created by <strong>{userName}</strong>. Use{' '}
          <strong>Create New Strategy</strong> on the dashboard to start one.
        </p>
      </div>
    );
  }
  return (
    <div className="iris-reply">
      <p>You created {mine.length} strategies:</p>
      <ul>
        {mine.map((r) => (
          <li key={r.id}>
            <strong>{r.strategy}</strong> ({r.pcd}): finalized gross margin {usd.format(r.fa.gm)}
          </li>
        ))}
      </ul>
    </div>
  );
}

function InventoryReply() {
  const rows = [...allStrategies()].sort((a, b) => b.fa.eopUnits - a.fa.eopUnits).slice(0, 3);
  return (
    <div className="iris-reply">
      <p>Most stock left after the finalized markdowns (EOP units):</p>
      <ul>
        {rows.map((r) => (
          <li key={r.id}>
            <strong>{r.strategy}</strong>: {integer.format(r.fa.eopUnits)} units, {pct(r.fa.sellThrough)} sell through
          </li>
        ))}
      </ul>
    </div>
  );
}

function FallbackReply() {
  return (
    <div className="iris-reply">
      <p>I can help with your MarkSmart markdown strategies. Try asking about:</p>
      <ul>
        <li>strategies going live soon or pending approval</li>
        <li>GM $, revenue or markdown % (finalized vs IA)</li>
        <li>end-of-period inventory and sell through</li>
        <li>the strategies you created</li>
      </ul>
    </div>
  );
}

const INTENTS = [
  { match: /(7|seven) days|going live|this week|upcoming|approv|pending/, Reply: UpcomingReply },
  { match: /created by me|my strateg|\bmine\b/, Reply: MineReply },
  { match: /markdown|discount|deep/, Reply: MarkdownReply },
  { match: /inventory|eop|stock|sell.?through/, Reply: InventoryReply },
  { match: /\bgm\b|margin|revenue|compare|recommend/, Reply: GmReply },
];

function replyTo(text, userName) {
  const { Reply } = INTENTS.find(({ match }) => match.test(text.toLowerCase())) ?? { Reply: FallbackReply };
  return <Reply userName={userName} />;
}

const THREAD_ID = 'iris';

/** Empty assistant turn: the chatbot renders nothing for it but switches to its conversation view. */
const CONVERSATION_START = { id: 'conversation-start', role: 'assistant', text: null };

const elapsedLabel = (ms) => `Working for 0m:${String(Math.floor(ms / 1000)).padStart(2, '0')}s`;

/** Live "Thinking (n/N)..." state: completed steps plus the one in progress, with an elapsed timer. */
function liveThinking(steps, done, elapsed) {
  return {
    phase: 'steps',
    title: (
      <span className="iris-steps-title">
        <span>{`Working on it (${done}/${steps.length})`}</span>
        <span className="iris-steps-elapsed">{elapsedLabel(elapsed)}</span>
      </span>
    ),
    steps: steps.slice(0, done + 1).map((step, i) => ({
      id: String(i),
      label: step.label,
      status: i < done ? 'complete' : 'active',
      chip: step.detail,
    })),
  };
}

function completedThinking(steps, elapsed) {
  return {
    phase: 'complete',
    stepsLabel: `How I worked this out · ${steps.length} ${steps.length === 1 ? 'step' : 'steps'} · ${Math.round(elapsed / 1000)}s`,
    steps: steps.map((step, i) => ({ id: String(i), label: step.label, status: 'complete' })),
  };
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(find, timeoutMs = 2000) {
  const started = performance.now();
  while (performance.now() - started < timeoutMs) {
    const found = find();
    if (found) return found;
    await wait(40);
  }
  return null;
}

/**
 * Switches the Iris window layout ('Full Screen' or 'Sidebar') through its own layout menu;
 * the chatbot keeps layout as internal state and has no prop for it.
 */
async function setIrisLayout(target) {
  const container = await waitFor(() => document.querySelector('.chatbot-component-container'));
  if (!container || container.classList.contains('is-full-screen') === (target === 'Full Screen')) return;
  const toggle = container.querySelector('.chatbot-greeting-header-window');
  if (!toggle) return;
  document.body.classList.add('iris-layout-switching');
  toggle.click();
  const item = await waitFor(() =>
    [...document.querySelectorAll('.chatbot-greeting-window-menu-paper [role="menuitem"]')].find(
      (el) => el.textContent.trim() === target,
    ),
  );
  item?.click();
  await wait(60);
  document.body.classList.remove('iris-layout-switching');
}

/** Iris for the current product, greeting the signed-in user. */
export default function IrisChat({ open, onOpenChange, product, request, onNavigate }) {
  const user = getCurrentUser();
  const fullName = user?.name ?? 'there';
  const [messages, setMessages] = useState([]);
  const [isThinking, setIsThinking] = useState(false);
  const [thinking, setThinking] = useState(undefined);
  const [model, setModel] = useState(MODEL_OPTIONS[0].value);
  const [mode, setMode] = useState('general');
  const [session, setSession] = useState(0);
  const pending = useRef([]);
  // Delivers the reply still being worked on, so a second request never overlaps it.
  const deliver = useRef(null);
  const modelRef = useRef(model);
  modelRef.current = model;

  const conversation = useMemo(() => ({ conversations: { [THREAD_ID]: { messages } } }), [messages]);

  /**
   * Posts the user's turn (when given), then the assistant reply from `render` after a thinking
   * pause. With `steps`, the pause shows Iris's step-by-step progress spread across `delay`.
   */
  const respond = useCallback((userText, render, { immediate = false, delay, steps, keepTrace = true } = {}) => {
    deliver.current?.();
    const stamp = Date.now();
    if (userText) {
      setMessages((prev) => [
        ...prev,
        { id: `${stamp}-user`, role: 'user', text: userText, timestamp: new Date().toISOString() },
      ]);
    }
    const reply = (extra) =>
      setMessages((prev) => [
        ...prev,
        {
          id: `${stamp}-reply-${prev.length}`,
          role: 'assistant',
          type: 'jsx',
          text: render(),
          timestamp: new Date().toISOString(),
          actions: ['copy', 'like', 'dislike'],
          ...extra,
        },
      ]);
    if (immediate) {
      reply();
      return;
    }
    const duration = delay ?? (modelRef.current === 'fast' ? 600 : 1400);
    setIsThinking(true);
    let ticker = null;
    if (steps?.length) {
      const perStep = duration / steps.length;
      const tick = () => {
        const elapsed = Date.now() - stamp;
        setThinking(liveThinking(steps, Math.min(steps.length - 1, Math.floor(elapsed / perStep)), elapsed));
      };
      tick();
      ticker = setInterval(tick, 250);
      pending.current.push(ticker);
    }
    let timer = null;
    const finish = () => {
      deliver.current = null;
      clearTimeout(timer);
      clearInterval(ticker);
      reply(steps?.length && keepTrace ? { thinking: completedThinking(steps, Date.now() - stamp) } : undefined);
      setThinking(undefined);
      setIsThinking(false);
    };
    timer = setTimeout(finish, duration);
    pending.current.push(timer);
    deliver.current = finish;
  }, []);

  const generalReply = useCallback(
    (text) => {
      const intent = INTENTS.find(({ match }) => match.test(text.toLowerCase()));
      return intent ? <intent.Reply userName={fullName} /> : null;
    },
    [fullName],
  );

  const closeIris = useCallback(() => onOpenChange(false), [onOpenChange]);
  const copilot = useAlertCopilot({ respond, user, closeIris, generalReply });
  const clearance = useClearanceCopilot({ respond, user, closeIris, generalReply });
  const opportunities = useOpportunityCopilot({ respond, user, closeIris, generalReply, navigate: onNavigate });
  const health = useStrategyHealthCopilot({ respond, user, generalReply, navigate: onNavigate, closeIris });
  // The guided workflows Iris can run; any other mode is a general question.
  const workflows = {
    alerts: copilot.actions,
    clearance: clearance.actions,
    opportunities: opportunities.actions,
    health: health.actions,
  };
  const workflowsRef = useRef(workflows);
  workflowsRef.current = workflows;

  // Every workflow request starts a fresh session: the chatbot is remounted so none of its
  // own state (draft input, expanded steps, scroll) survives from the previous conversation.
  const startWorkflow = useCallback((nextMode, intent) => {
    setMode(nextMode);
    setSession((n) => n + 1);
    pending.current.forEach(clearTimeout);
    pending.current = [];
    deliver.current = null;
    setIsThinking(false);
    setThinking(undefined);
    setMessages([CONVERSATION_START]);
    canvasActions.close();
    workflowsRef.current[nextMode].start(intent);
  }, []);

  useEffect(() => {
    if (workflowsRef.current[request?.mode]) startWorkflow(request.mode, request.intent);
  }, [request, startWorkflow]);

  // Iris always opens in full screen; the user can still switch layout from its menu.
  useEffect(() => {
    if (open) setIrisLayout('Full Screen');
  }, [open, session]);

  useEffect(() => {
    if (open) return;
    canvasActions.close();
    alertActions.revealCreated();
    clearanceActions.revealUnseen();
  }, [open]);

  // Follow Iris while it works, so the progress steps are never below the fold.
  const stepCount = thinking?.steps?.length ?? 0;
  useEffect(() => {
    if (!isThinking) return undefined;
    const timer = setTimeout(() => {
      const thread = document.querySelector('.chatbot-component-container .iris-conversation-messages');
      thread?.scrollTo({ top: thread.scrollHeight, behavior: 'smooth' });
    }, 60);
    return () => clearTimeout(timer);
  }, [isThinking, stepCount]);

  const send = (message) => {
    const text = String(message.text);
    if (workflows[mode]) {
      workflows[mode].send(text);
      return;
    }
    if (/opportunit|coverage gap|store gap|uncovered/i.test(text)) {
      setMode('opportunities');
      workflows.opportunities.send(text);
      return;
    }
    respond(text, () => replyTo(text, fullName));
  };

  const stop = () => {
    pending.current.forEach(clearTimeout);
    pending.current = [];
    deliver.current = null;
    setIsThinking(false);
    setThinking(undefined);
  };

  const reset = () => {
    stop();
    canvasActions.close();
    if (mode === 'clearance') {
      startWorkflow(mode);
      return;
    }
    setMode('general');
    setMessages([]);
  };

  return (
    <CopilotContext.Provider value={copilot.context}>
      <ClearanceContext.Provider value={clearance.context}>
       <OpportunityContext.Provider value={opportunities.context}>
        <StrategyHealthContext.Provider value={health.context}>
        <ChatBotComponent
          key={session}
          isChatBotOpen={open}
          setIsChatBotOpen={onOpenChange}
          onClose={closeIris}
          userName={fullName.split(' ')[0]}
          conversation={conversation}
          onSendIconClick={send}
          isAssistantThinking={isThinking}
          thinking={thinking}
          isStopIcon={isThinking}
          onStopIconClick={stop}
          handleNewChatClick={reset}
          suggestedPrompts={PRODUCT_PROMPTS[product] ?? []}
          modelOptions={MODEL_OPTIONS}
          selectedModel={model}
          onModelChange={setModel}
          footerText="AI-generated responses may contain errors—please verify important information"
        />
        <StrategyCanvas chatOpen={open} />
        </StrategyHealthContext.Provider>
       </OpportunityContext.Provider>
      </ClearanceContext.Provider>
    </CopilotContext.Provider>
  );
}
