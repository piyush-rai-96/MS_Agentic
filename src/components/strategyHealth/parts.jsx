// Small presentational pieces shared across the Strategy Health replies: labelled tiles, a
// dual-view (optimizer vs. corrected) KPI pair, status pills and the follow-up chip row.

import { Badge } from 'impact-ui/Badge';
import { Chips } from 'impact-ui/Chips';
import { ChevronRightIcon } from '../../icons';
import { OBJECTIVE } from '../../data/strategyHealth/seed';
import { pct, pts, toneForScenario } from '../../data/strategyHealth/engine';
import { useStrategyHealth } from './context';

const TONE_COLOR = { good: 'success', warn: 'warning', bad: 'error', neutral: 'info', info: 'info' };

/** A row of label/value tiles (right-aligned, tabular numbers). */
export function Tiles({ rows, columns }) {
  return (
    <dl className="sh-tiles" style={columns ? { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` } : undefined}>
      {rows.filter(Boolean).map(([label, value, note]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
          {note && <span className="sh-tile-note">{note}</span>}
        </div>
      ))}
    </dl>
  );
}

/** A soft-tinted Impact badge, so every status reads as the same kind of pill. */
export function Pill({ tone = 'neutral', label }) {
  return <Badge className={`sh-pill is-${tone}`} label={label} color={TONE_COLOR[tone]} variant="subtle" size="small" />;
}

/** Optimizer vs. corrected-demand GM/ST, the metric-parity pair every scenario shows. */
export function DualView({ scenario }) {
  const { opt, corr } = scenario;
  return (
    <div className="sh-dual">
      <div className="sh-dual-col">
        <span className="sh-dual-head">Optimizer</span>
        <span className="sh-dual-pair">
          <strong>{pct(opt.gm)}</strong> GM · <strong>{pct(opt.st)}</strong> ST
        </span>
      </div>
      <div className="sh-dual-col is-corrected">
        <span className="sh-dual-head">Corrected demand</span>
        <span className="sh-dual-pair">
          <strong className={`is-${toneForScenario(scenario)}`}>{pct(corr.gm)}</strong> GM · <strong>{pct(corr.st)}</strong> ST
        </span>
      </div>
    </div>
  );
}

/** How a scenario reads against objective, e.g. "-3 pts vs 22% GM". */
export function ObjectiveBadge({ scenario }) {
  const gap = OBJECTIVE.gm - scenario.corr.gm;
  const label = gap <= 0 ? `Meets ${OBJECTIVE.gm}% GM` : `${pts(-gap)} vs ${OBJECTIVE.gm}% GM`;
  // The recommended clone reads green so it never looks like a warning next to its green border.
  return <Pill tone={toneForScenario(scenario)} label={label} />;
}

export function Pointers({ items }) {
  return (
    <ul className="sh-pointers">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

/** The follow-up question chips, wired to the conversation's ask handler. */
export function SuggestChips({ list }) {
  const { actions } = useStrategyHealth();
  if (!list?.length) return null;
  return (
    <div className="copilot-prompts sh-suggestions">
      {list.map((q) => (
        <Chips
          key={q.id}
          className="copilot-prompt"
          label={q.label}
          icon={<ChevronRightIcon width={16} height={16} />}
          onClick={() => actions.ask(q)}
        />
      ))}
    </div>
  );
}
