// Answers scoped to one setup: the brief Iris opens with from a table row, and its follow-ups.

import { useState } from 'react';
import { Badge } from 'impact-ui/Badge';
import { Button } from 'impact-ui/Button';
import { Card } from 'impact-ui/Card';
import { addDays, APPROVALS, groupText, shortDate, sumMoney } from '../../data/autoClearance/engine';
import { NEXT_RUN } from '../../data/autoClearance/seed';
import { useClearanceStore } from '../../data/autoClearance/store';
import { scopeLabel } from '../../data/autoClearance/setup';
import { Reveal, Say } from '../alertCopilot/conversation';
import { ClassRow, Suggestions } from './ClassRows';
import { useClearance } from './context';
import { gapsNear, headlineFor, itemsOf, levelText, nameList, setupAsks } from './insights';

const capitalise = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/** Only the first fix on screen gets the filled button. */
const firstFixable = (items) => items.find((i) => i.nearMiss && i.deficit > 0);

const useConfig = (configId) => {
  const store = useClearanceStore();
  return { store, config: store.configs.find((c) => c.id === configId) };
};

const Asks = ({ configId, after }) => {
  const store = useClearanceStore();
  return <Suggestions asks={(asked) => setupAsks(store, configId, asked, after)} />;
};

export function CardHead({ title, meta, children }) {
  return (
    <div className="copilot-summary-head">
      <span className="clearance-head-side">
        <span className="copilot-summary-title">{title}</span>
        {children}
      </span>
      {meta && <span className="copilot-summary-subtitle">{meta}</span>}
    </div>
  );
}

function Columns({ items }) {
  return (
    <ol className={`clearance-plan${items.length === 3 ? '' : ' is-even'}`}>
      {items.map(([title, main, note]) => (
        <li key={title}>
          <span className="copilot-eyebrow">{title}</span>
          <strong>{main}</strong>
          <span className="copilot-hint">{note}</span>
        </li>
      ))}
    </ol>
  );
}

export function SetupBrief({ configId }) {
  const { store, config } = useConfig(configId);
  const { actions } = useClearance();
  // Held from when it was asked, so an earlier answer doesn't change under the reader.
  const [brief] = useState(() => config && { items: itemsOf(store, configId), headline: headlineFor(store, config), config });
  if (!config) return null;
  const { items, headline, config: asked } = brief;
  const g = asked.guardrails;
  const value = sumMoney(items);
  return (
    <Reveal>
      <Say className="copilot-bubble">{headline}</Say>
      <Card className="copilot-summary" padding="0" minHeight="auto">
        <CardHead
          title={asked.name}
          meta={[scopeLabel(asked), value].filter(Boolean).join(' · ')}
        >
          <Badge label={`v${asked.version}`} color="info" variant="stroke" size="small" />
        </CardHead>
        <Columns
          items={[
            ['Starts when', asked.groups.map((group) => capitalise(groupText(group))).join(', or '), `Checked nightly by ${levelText(asked.groups[0])}`],
            ['Marks down', `${g.firstMin}% to ${g.firstMax}% first cut`, `Over ${asked.weeks} weeks, aiming for ${asked.targetSt}% sell-through`],
            ['Sign-off', APPROVALS[asked.approval].short, APPROVALS[asked.approval].detail],
          ]}
        />
        {items.map((item) => (
          <ClassRow key={item.id} item={item} primary={item === firstFixable(items)} />
        ))}
        <div className="clearance-card-foot">
          <Button variant="url" size="small" onClick={() => actions.viewOnPage(configId)}>
            View on Auto Clearance page
          </Button>
        </div>
      </Card>
      <Asks configId={configId} after="brief" />
    </Reveal>
  );
}

export function RunwayReply({ configId }) {
  const { store, config } = useConfig(configId);
  if (!config) return null;
  const items = itemsOf(store, configId);
  const dated = items.filter((i) => i.runway != null);
  const short = dated.filter((i) => i.deficit > 0);
  const lastStart = addDays(config.end, -7 * config.weeks);
  let verdict = 'Nothing it watches has a start date yet.';
  if (short.length) verdict = `As things stand, ${nameList(short)} won't get the full run.`;
  else if (dated.length) verdict = 'Yes. Everything with a start date gets the full run.';
  return (
    <Reveal>
      <Say className="copilot-bubble">
        <strong>{verdict}</strong> A full {config.weeks}-week clearance {lastStart < NEXT_RUN ? 'had' : 'has'} to start by{' '}
        {shortDate(lastStart)} to finish before the season ends on {shortDate(config.end)}.
      </Say>
      {items.length > 0 && (
        <Card className="copilot-summary" padding="0" minHeight="auto">
          <CardHead title="Season fit" meta={config.name} />
          {items.map((item) => (
            <ClassRow
              key={item.id}
              item={item}
              primary={item === firstFixable(items)}
              detail={item.startsOn ? `${item.triggered ? 'Starts' : 'Expected to start'} ${shortDate(item.startsOn)}` : item.triggered ? 'Already running' : 'No start date yet'}
            />
          ))}
        </Card>
      )}
      <Asks configId={configId} after="runway" />
    </Reveal>
  );
}

export function LimitsReply({ configId }) {
  const { config } = useConfig(configId);
  if (!config) return null;
  const { guardrails: g } = config;
  const aims = config.priority.map((p) => (p === 'st' ? `${config.targetSt}% sell-through` : `${config.targetGm}% margin`));
  return (
    <Reveal>
      <Say className="copilot-bubble">
        Never deeper than <strong>{g.maxDiscount}%</strong>. It protects {aims[0]} first, then {aims[1]}.
      </Say>
      <Card className="copilot-summary" padding="0" minHeight="auto">
        <CardHead title="Markdown limits" meta={`Price dates: ${config.pcd ?? 'not set'}`} />
        <Columns
          items={[
            ['First markdown', `${g.firstMin}% to ${g.firstMax}%`, config.approval === 'none_draft' ? 'Planner approves' : 'Goes live automatically'],
            ['Each further step', `${g.minStep}% to ${g.maxStep}% deeper`, config.approval === 'all_pcds' ? 'Goes live automatically' : 'Planner approves'],
            ['Ceiling', `${g.maxDiscount}% off`, `Floor ${g.minDiscount}% off`],
          ]}
        />
      </Card>
      <Asks configId={configId} after="limits" />
    </Reveal>
  );
}

export function MissingReply({ configId }) {
  const { store, config } = useConfig(configId);
  // Held from when it was asked, so a row stays put after its setup is created.
  const [ids] = useState(() => (config ? gapsNear(store, config).map((g) => g.id) : []));
  if (!config) return null;
  const gaps = gapsNear(store, config).filter((g) => ids.includes(g.id));
  return (
    <Reveal>
      <Say className="copilot-bubble">
        {gaps.length
          ? `${sumMoney(gaps)} of slow stock in ${config.division} sits outside every setup.`
          : `Every slow class in ${config.division} is watched by a setup now.`}
      </Say>
      {gaps.length > 0 && (
        <Card className="copilot-summary" padding="0" minHeight="auto">
          <CardHead title="Not covered" meta={config.division} />
          {gaps.map((item, i) => (
            <ClassRow key={item.id} item={item} primary={i === 0} />
          ))}
        </Card>
      )}
      <Asks configId={configId} after="missing" />
    </Reveal>
  );
}
