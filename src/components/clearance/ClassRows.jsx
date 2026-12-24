import { useState } from 'react';
import { Badge } from 'impact-ui/Badge';
import { Button } from 'impact-ui/Button';
import { Chips } from 'impact-ui/Chips';
import { ProgressBar } from 'impact-ui/ProgressBar';
import { limitText, METRICS, shortDate } from '../../data/autoClearance/engine';
import { ChevronRightIcon } from '../../icons';
import { useClearance } from './context';
import { badgeFor, fixFor, runwayLabel, stakeOf } from './insights';

/** How much of the planned clearance still fits before the season ends. */
export function Runway({ item }) {
  const { runway, config, late, deficit } = item;
  if (runway == null) return null;
  let status = 'completed';
  if (deficit) status = late ? 'failed' : 'remaining';
  const label = runwayLabel(item);
  return (
    <ProgressBar
      value={Math.min(100, (runway / config.weeks) * 100)}
      status={status}
      customLabel={label}
      aria-label={label}
    />
  );
}

/** The single fact that explains where a class stands. */
function factFor(item) {
  if (item.isGap) return `${item.st}% sold in 4 weeks · ${item.wos} weeks of supply`;
  if (item.nearMiss) {
    const { condition } = item.blocking;
    const { label, format } = METRICS[condition.metric];
    return `${label} ${format(condition.observed)}, needs ${limitText(condition)}`;
  }
  if (!item.startsOn) {
    if (item.status === 'watching') return 'Not slow enough to start yet';
    return item.status.startsWith('auto_approved') ? 'Clearance under way' : 'Rule met';
  }
  return `${item.status === 'next_run' ? 'Starts' : 'Rule met'} ${shortDate(item.startsOn)}`;
}

function actionFor(item, actions) {
  if (item.isGap) return { label: 'Create setup', run: () => actions.createFor(item.id) };
  if (item.nearMiss && item.deficit) return { label: 'Bring it forward', run: () => actions.tune(item.id) };
  return null;
}

/** One line per class: what it is, why it is here, what would fix it, what is at stake. */
export function ClassRow({ item, primary = false, detail }) {
  const { actions } = useClearance();
  const stake = stakeOf(item);
  const badge = badgeFor(item);
  const action = actionFor(item, actions);
  const [fix] = useState(() => fixFor(item));
  return (
    <div className="clearance-class">
      <div className="clearance-class-name">
        <Button variant="url" size="small" onClick={() => actions.explain(item.id)}>
          {item.className}
        </Button>
        {!item.isGap && <Badge label={badge.label} color={badge.color} variant="subtle" size="small" />}
      </div>
      <div className="clearance-class-fact">
        <span>{detail ?? factFor(item)}</span>
        {!item.isGap && <Runway item={item} />}
        {fix && (
          <span className="clearance-class-fix">
            Fix: {fix.limit} gives {fix.result}
          </span>
        )}
      </div>
      <div className="clearance-class-stake">
        {stake && (
          <>
            <strong>{stake.value}</strong>
            <span>{stake.note}</span>
          </>
        )}
      </div>
      <div className="clearance-class-action">
        {action && (
          <Button variant={primary ? 'primary' : 'secondary'} size="small" onClick={action.run}>
            {action.label}
          </Button>
        )}
      </div>
    </div>
  );
}

/** The next questions worth asking. Only the newest reply shows them. */
export function Suggestions({ asks }) {
  const { actions } = useClearance();
  const [list] = useState(() => asks(actions.asked()));
  if (!list.length) return null;
  return (
    <div className="copilot-prompts clearance-suggestions">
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
