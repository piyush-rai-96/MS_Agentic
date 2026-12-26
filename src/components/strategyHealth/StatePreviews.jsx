// The two other states of UC18, shown from sample data: an early signal stops after diagnosis
// with clones suppressed, and a data flag overrides the status and holds recommendations.

import { Alert } from 'impact-ui/Alert';
import { Button } from 'impact-ui/Button';
import { Card } from 'impact-ui/Card';
import { AMBER_SAMPLE, DATA_CHECKS, HOLD_SAMPLE, STRATEGY } from '../../data/strategyHealth/seed';
import { pct } from '../../data/strategyHealth/engine';
import { Bullets, Reveal, Say } from '../alertCopilot/conversation';
import { Pill, Tiles } from './parts';
import { useStrategyHealth } from './context';

function Header({ sample, children }) {
  return (
    <Card className="sh-clone-card" padding="0" minHeight="auto">
      <div className="sh-clone-head">
        <strong>
          {sample.name} <span className="sh-muted">({sample.code})</span>
        </strong>
        <div className="sh-badges">{children}</div>
      </div>
      <span className="copilot-hint">Sample strategy, to show this state.</span>
    </Card>
  );
}

function BackToAlert() {
  const { actions } = useStrategyHealth();
  return (
    <div className="copilot-actions">
      <Button variant="secondary" size="small" onClick={() => actions.diagnose()}>
        Back to {STRATEGY.code}
      </Button>
    </div>
  );
}

export function AmberReply() {
  const s = AMBER_SAMPLE;
  return (
    <Reveal>
      <Say className="copilot-bubble sh-say">This is how an early signal looks. I diagnose it, but I don&apos;t prepare recovery clones yet.</Say>
      <Header sample={s}>
        <Pill tone="warn" label="Early signal" />
      </Header>
      <div className="sh-section">
        <span className="copilot-eyebrow">{s.signal}</span>
        <Tiles
          columns={2}
          rows={[
            ['Original target', `${pct(s.target.st)} ST · ${pct(s.target.gm)} GM`],
            ['Live run-rate', `${pct(s.live.st)} ST · ${pct(s.live.gm)} GM`],
          ]}
        />
        <p className="sh-insight">{s.summary}</p>
        <Bullets items={s.causes} />
      </div>
      <Alert severity="info" className="sh-alert is-info" subtleBackground title="Recovery clones suppressed" description={s.nextCheck} />
      <BackToAlert />
    </Reveal>
  );
}

export function HoldReply({ flag }) {
  const { actions } = useStrategyHealth();
  const s = HOLD_SAMPLE;
  const active = s.flags[flag] ?? s.flags.inventory_gap;
  return (
    <Reveal>
      <Say className="copilot-bubble sh-say">
        This strategy would read {s.wouldRead}, but a data flag overrides the status. I hold every recommendation until the data is
        clean.
      </Say>
      <Header sample={s}>
        <Pill tone="neutral" label={`HELD · ${active.label}`} />
      </Header>
      <Alert severity="warning" className="sh-alert is-caution" subtleBackground title="Data integrity: On hold" description={`${active.finding}. ${active.fix}`} />
      <ul className="sh-checks">
        {DATA_CHECKS.map((check, i) => (
          <li key={check}>
            <span>{check}</span>
            <Pill tone={i === active.failed ? 'bad' : 'good'} label={i === active.failed ? 'Failed' : 'Passed'} />
          </li>
        ))}
      </ul>
      <Alert severity="info" className="sh-alert is-info" subtleBackground title="Recovery recommendations held" description="No clones, comparisons or approvals are offered while a flag is open." />
      <div className="sh-preview">
        <span className="copilot-hint">Other flags:</span>
        {Object.entries(s.flags)
          .filter(([id]) => id !== flag)
          .map(([id, f]) => (
            <Button key={id} variant="tertiary" size="small" onClick={() => actions.hold(id)}>
              {f.label}
            </Button>
          ))}
      </div>
      <BackToAlert />
    </Reveal>
  );
}
