// UC18 Strategy Health, stage 5: the planner acts on a recovery clone — Review (patch diff +
// guarded approve) or Compare (side-by-side matrix); Copy settings happens in the Canvas. Then the
// hand-off Outcome states what's done, what's next and the audit line. Approval is always behind
// an explicit confirm dialog; nothing touches the live strategy without it.

import { useMemo, useState } from 'react';
import { Button } from 'impact-ui/Button';
import { Card } from 'impact-ui/Card';
import { Modal } from 'impact-ui/Modal';
import { OBJECTIVE, RANKING_RULES, STRATEGY } from '../../data/strategyHealth/seed';
import {
  cloneName,
  decisionSummary,
  listNames,
  money,
  otherClones,
  pct,
  recommendedScenario,
  scenarioById,
  scenariosByRank,
  toneForGm,
  toneForScenario,
  unitMoney,
} from '../../data/strategyHealth/engine';
import { getHealthState, useHealthStore } from '../../data/strategyHealth/store';
import { useCanvas } from '../../data/strategyHealth/canvasStore';
import { Bullets, Heading, Reveal, Say } from '../alertCopilot/conversation';
import { DualView, ObjectiveBadge, Pill, Tiles } from './parts';
import { PanelEditIcon } from '../../icons';
import { useStrategyHealth } from './context';

/** Why Approve and Copy are switched off once the planner has decided. */
export function DecisionLock() {
  const { decision } = useHealthStore();
  if (!decision) return null;
  return (
    <span className="copilot-footnote sh-lock-note">
      {decisionSummary(decision)} at {decision.at}, so approve and copy are closed for {STRATEGY.code}.
    </span>
  );
}

/** The guarded approve, shared by Review and Compare. */
function ApproveDialog({ scenario, open, onClose }) {
  const { actions } = useStrategyHealth();
  const { draft } = useCanvas();
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Approve ${scenario.name}?`}
      size="small"
      primaryButtonLabel="Approve clone"
      secondaryButtonLabel="Cancel"
      onSecondaryButtonClick={onClose}
      onPrimaryButtonClick={() => {
        onClose();
        actions.approve(scenario.cloneId);
      }}
    >
      <p className="sh-confirm">
        Approving <strong>{cloneName(scenario)}</strong> will flag the live {STRATEGY.code} to pause, archive the other agent
        clones, and send this clone through the approval cut-off and export checks. Prices only change in stores after those checks
        pass.
      </p>
      {draft && (
        <p className="sh-confirm sh-confirm-note">
          Your bulk-edit draft ({draft.count} discount{draft.count === 1 ? '' : 's'}) will be set aside — this clone takes over.
        </p>
      )}
    </Modal>
  );
}

/** Stage 5a: deep review of one clone with the full patch diff and a guarded approve. */
export function ReviewReply({ cloneId }) {
  const { actions } = useStrategyHealth();
  const scenario = scenarioById(cloneId);
  const { decision } = useHealthStore();
  const [confirm, setConfirm] = useState(false);
  if (!scenario) return null;
  return (
    <Reveal>
      <Say className="copilot-bubble sh-say">
        Reviewing the {scenario.name} scenario. It&apos;s a sandboxed clone, {cloneName(scenario)}, so nothing changes on the live
        strategy until you approve it.
      </Say>

      <Card className="sh-clone-card" padding="0" minHeight="auto">
        <div className="sh-clone-head">
          <strong>{cloneName(scenario)}</strong>
          {scenario.recommended ? <Pill tone="good" label="Recommended" /> : <ObjectiveBadge scenario={scenario} />}
        </div>
        <DualView scenario={scenario} />
        <Tiles
          rows={[
            ['Net sales', money(scenario.netSales)],
            ['Markdown', money(scenario.markdown)],
            ['AUR', unitMoney(scenario.aur)],
            ['AUM', unitMoney(scenario.aum)],
          ]}
        />
        <div className="copilot-actions">
          <Button variant="secondary" size="small" icon={<PanelEditIcon width={14} height={14} />} onClick={() => actions.openWorkspace(cloneId)}>
            Open Clone Workspace
          </Button>
        </div>
      </Card>

      <div className="sh-section">
        <Heading>What this clone changes</Heading>
        <div className="sh-diff">
          {scenario.patch.map((p) => (
            <div key={p.label} className="sh-diff-row">
              <span className="sh-diff-field">{p.label}</span>
              <span className="sh-diff-move">
                <span className="sh-diff-from">{p.from}</span>
                <span className="sh-diff-arrow">→</span>
                <span className="sh-diff-to">{p.to}</span>
              </span>
              <span className="sh-diff-note">{p.note}</span>
            </div>
          ))}
        </div>
        <span className="copilot-footnote">
          Everything else stays exactly as the live strategy. {scenario.verdict} on corrected demand.
        </span>
      </div>

      <div className="sh-section">
        <div className="copilot-actions">
          <Button variant="primary" size="small" disabled={!!decision} onClick={() => setConfirm(true)}>
            Approve {scenario.short}
          </Button>
          <Button variant="secondary" size="small" disabled={!!decision} onClick={() => actions.copy(cloneId)}>
            Copy settings instead
          </Button>
          <Button variant="tertiary" size="small" onClick={() => actions.compare(null)}>
            Compare all four
          </Button>
        </div>
        <DecisionLock />
      </div>

      <ApproveDialog scenario={scenario} open={confirm} onClose={() => setConfirm(false)} />
    </Reveal>
  );
}

/** The five ranking gates in the order they're applied, then the supporting metrics. */
const MATRIX_ROWS = [
  { label: '1 · Data flag gate', target: 'Must pass', read: () => 'Pass', tone: () => 'good' },
  // Target reads "22% objective" and the best clone is tagged, so 21% green never looks like a math error.
  { label: '2 · Corrected GM', target: `${OBJECTIVE.gm}% objective`, read: (s) => (s.recommended ? `${pct(s.corr.gm)} · best` : pct(s.corr.gm)), tone: toneForScenario },
  { label: '3 · Corrected ST', target: `${OBJECTIVE.st}% goal`, read: (s) => pct(s.corr.st) },
  { label: '4 · Rule feasibility', target: 'Strategy-level', read: () => 'Feasible' },
  { label: '5 · Size of change', target: 'Smallest wins ties', read: (s) => s.changeSize },
  { label: 'Optimizer GM', target: `${OBJECTIVE.gm}%`, read: (s) => pct(s.opt.gm), tone: (s) => toneForGm(s.opt.gm) },
  { label: 'Optimizer ST', target: `${OBJECTIVE.st}%`, read: (s) => pct(s.opt.st) },
  { label: 'Net sales', read: (s) => money(s.netSales) },
  { label: 'Markdown', read: (s) => money(s.markdown) },
  { label: 'AUR', read: (s) => unitMoney(s.aur) },
  { label: 'AUM', read: (s) => unitMoney(s.aum) },
  { label: 'Key change', read: (s) => s.keyChange },
  { label: 'Verdict', read: (s) => s.verdict },
];

/** Stage 5b: the deterministic side-by-side comparison matrix. */
export function CompareReply({ cloneIds }) {
  const { actions } = useStrategyHealth();
  const list = useMemo(() => {
    const ranked = scenariosByRank();
    if (!cloneIds?.length) return ranked;
    return ranked.filter((s) => cloneIds.includes(s.cloneId));
  }, [cloneIds]);
  const recommended = recommendedScenario();
  const { decision } = useHealthStore();
  const [confirm, setConfirm] = useState(false);
  return (
    <Reveal>
      <Say className="copilot-bubble sh-say">
        Side by side, in ranked order. They&apos;re scored the same way every time: data flag gate, then {pct(OBJECTIVE.gm)} GM on
        corrected demand, then the {pct(OBJECTIVE.st)} ST goal, then rule feasibility, with the smallest change winning ties.
      </Say>

      <div className="sh-matrix-wrap">
        <div className="sh-matrix" style={{ gridTemplateColumns: `minmax(130px, 1.2fr) minmax(96px, 1fr) repeat(${list.length}, minmax(84px, 1fr))` }}>
          <span className="sh-matrix-corner">Metric</span>
          <span className="sh-matrix-head is-target">
            <strong>Target / rule</strong>
          </span>
          {list.map((s) => (
            <span key={s.cloneId} className={`sh-matrix-head${s.recommended ? ' is-recommended' : ''}`}>
              <strong>{s.short}</strong>
              <span className="sh-muted">#{s.rank}</span>
            </span>
          ))}
          {MATRIX_ROWS.map((row) => (
            <div key={row.label} style={{ display: 'contents' }}>
              <span className="sh-matrix-rowhead">{row.label}</span>
              <span className="sh-matrix-cell is-target">{row.target ?? '—'}</span>
              {list.map((s) => (
                <span key={s.cloneId} className={`sh-matrix-cell${s.recommended ? ' is-recommended' : ''} ${row.tone ? `is-${row.tone(s)}` : ''}`}>
                  {row.read(s)}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      <span className="copilot-footnote">Ranking rules, in order: {RANKING_RULES.join(' → ')}.</span>

      {/* Pinned so Approve / Copy stay in view under the long matrix. */}
      <div className="sh-sticky-bar">
        <Button variant="primary" size="small" disabled={!!decision} onClick={() => setConfirm(true)}>
          Approve Recommended {recommended.short}
        </Button>
        <Button variant="secondary" size="small" disabled={!!decision} onClick={() => actions.copy(recommended.cloneId)}>
          Copy Settings to Live Draft
        </Button>
        <Button variant="tertiary" size="small" onClick={() => actions.options()}>
          Back to options
        </Button>
        <DecisionLock />
      </div>

      <ApproveDialog scenario={recommended} open={confirm} onClose={() => setConfirm(false)} />
    </Reveal>
  );
}

/** Stage 6: the hand-off after approval, in plain text — completed, next, audit record. */
export function OutcomeReply({ cloneId }) {
  const scenario = scenarioById(cloneId);
  const [entry] = useState(() => getHealthState().audit.at(-1));
  if (!scenario) return null;
  return (
    <Reveal>
      <Say className="copilot-bubble sh-say">
        The {scenario.name} is approved. Nothing reaches stores until the two checks below pass.
      </Say>
      <div className="sh-outcome">
        <Heading>Completed</Heading>
        <Bullets
          items={[
            <>
              Clone approved: <strong>{cloneName(scenario)}</strong> ({scenario.cloneId})
            </>,
            `Live ${STRATEGY.code} flagged to pause, so the two never overlap on the same SKU-stores`,
            `Other clones archived: ${listNames(otherClones(cloneId))}`,
          ]}
        />
      </div>
      <div className="sh-outcome">
        <Heading>What happens next</Heading>
        <Bullets
          items={[
            'Approval cut-off triage runs at the next cut-off window.',
            'A pre-export integrity check runs before anything is exported to stores.',
          ]}
        />
      </div>
      <p className="sh-audit-line">
        Audit record · Approved by {entry?.user} ({entry?.role}) · {entry?.cloneId} · {entry?.at}
      </p>
    </Reveal>
  );
}
