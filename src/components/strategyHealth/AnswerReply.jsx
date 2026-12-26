// Renders a plain-language answer to a follow-up question, then offers the other follow-ups and a
// way back into the recovery options.

import { Button } from 'impact-ui/Button';
import { Reveal, Say } from '../alertCopilot/conversation';
import { SuggestChips } from './parts';
import { TOPICS, answerFor } from './answers';
import { useStrategyHealth } from './context';

export function AnswerReply({ topic }) {
  const { actions } = useStrategyHealth();
  const { paragraphs } = answerFor(topic);
  const others = Object.values(TOPICS).filter((t) => t.topic !== topic).slice(0, 3);
  return (
    <Reveal>
      {paragraphs.map((p, i) => (
        <Say key={i} className="copilot-bubble sh-say">
          {p}
        </Say>
      ))}
      <div className="copilot-actions">
        <Button variant="primary" size="small" onClick={() => actions.options()}>
          Show recovery options
        </Button>
      </div>
      <SuggestChips list={others} />
    </Reveal>
  );
}
