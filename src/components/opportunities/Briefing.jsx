import { useState } from 'react';
import { Button } from 'impact-ui/Button';
import { Card } from 'impact-ui/Card';
import { getCurrentUser } from '../../auth';
import {
  CUTOFF_LABEL,
  formatMoney,
  GAP_TYPES,
  PRICES_LIVE_LABEL,
  resolutionLabel,
  shortReason,
} from '../../data/opportunityScan/engine';
import { greeting } from '../alertCopilot/CopilotMessages';
import { Heading, Reveal, Say } from '../alertCopilot/conversation';
import { ChoiceChips } from '../alertCopilot/FollowUps';
import { GroupedOpps, OppSuggestions, useScan } from './Messages';
import { useOpportunity } from './context';

const FILTERS = ['all', ...Object.keys(GAP_TYPES)];

/** The structured overview of every open opportunity, grouped by exit window and filterable. */
export function Overview() {
  const { actions } = useOpportunity();
  const { open, resolved, totalValue } = useScan();
  const [filter, setFilter] = useState('all');
  const firstName = (getCurrentUser()?.name ?? 'there').split(' ')[0];
  const urgent = open.filter((o) => o.urgency.id === 'high').length;
  const top = open[0];
  const [intro] = useState(() =>
    open.length
      ? `I've identified ${open.length} markdown ${open.length === 1 ? 'opportunity' : 'opportunities'} for you to explore. Each is stock ready for markdown that no live strategy or clearance rule will touch, ${formatMoney(totalValue)} at retail in total.${urgent ? ` ${urgent} of them ${urgent === 1 ? 'runs' : 'run'} out of time within 4 weeks.` : ''}`
      : "You're all caught up: every opportunity from this week's scan is actioned or dismissed.",
  );
  const rows = filter === 'all' ? open : open.filter((o) => o.gapType === filter);
  const count = (f) => (f === 'all' ? open.length : open.filter((o) => o.gapType === f).length);

  return (
    <Reveal>
      <Heading>
        {greeting()}, {firstName}
      </Heading>
      <Say className="copilot-bubble">{intro}</Say>
      {open.length > 0 && (
        <Card className="copilot-summary opp-overview" padding="0" minHeight="auto">
          <div className="copilot-summary-stats">
            {[
              [open.length, 'Opportunities'],
              [formatMoney(totalValue), 'Retail $ at risk'],
              [urgent, 'Exit within 4 weeks'],
              [CUTOFF_LABEL, `Approve by, for ${PRICES_LIVE_LABEL} prices`],
            ].map(([value, label]) => (
              <div key={label} className="copilot-stat">
                <span className="copilot-stat-value">{value}</span>
                <span className="copilot-stat-label">{label}</span>
              </div>
            ))}
          </div>
          <div className="opp-filters">
            <ChoiceChips
              values={FILTERS}
              selected={filter}
              onSelect={setFilter}
              format={(f) => `${f === 'all' ? 'All' : GAP_TYPES[f].label} (${count(f)})`}
            />
          </div>
          <div className="opp-groups">
            <GroupedOpps rows={rows} />
          </div>
        </Card>
      )}
      {open.length > 0 && (
        <span className="copilot-hint">
          This scan runs weekly after the Monday inventory refresh; the cadence is configurable per client (daily for fast-moving
          assortments).
        </span>
      )}
      {resolved.length > 0 && (
        <span className="copilot-hint">
          Actioned this session: {resolved.map((o) => `${o.productGroup} (${resolutionLabel(o.resolution)})`).join(', ')}
        </span>
      )}
      {top && (
        <Say className="copilot-bubble">
          I&apos;d start with <strong>{top.productGroup}</strong>: {shortReason(top).toLowerCase()}, {formatMoney(top.value)} at
          risk and {top.weeksToExit} weeks left. Review it and I&apos;ll build the strategy with you, or select any card to explore it.
        </Say>
      )}
      {top && (
        <div className="copilot-actions">
          <Button variant="primary" size="small" onClick={() => actions.review(top.id)}>
            Review {top.productGroup}
          </Button>
        </div>
      )}
      {open.length > 0 && (
        <OppSuggestions
          list={[
            { id: 'rank', type: 'topic', topic: 'rank', oppId: top.id, label: 'How did you rank these?' },
            { id: 'excluded', type: 'excluded', label: 'What stock did you hold back?' },
          ]}
        />
      )}
    </Reveal>
  );
}
