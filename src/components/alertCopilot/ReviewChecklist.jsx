import { useEffect, useRef, useState } from 'react';
import { Badge } from 'impact-ui/Badge';
import { Card } from 'impact-ui/Card';
import { Loader } from 'impact-ui/Loader';
import { ProgressBar } from 'impact-ui/ProgressBar';
import { CheckCircleIcon } from '../../icons';

const CHECK_MS = 1100;

/**
 * Iris's review of one category, shown as it happens: what it is loading, then what each check
 * found. It stays in the thread as the evidence behind the recommendations that follow.
 */
export function ReviewChecklist({ label, scope, checks, completed, onDone }) {
  const [finished, setFinished] = useState(completed ? checks.length : 0);
  const root = useRef(null);
  const done = finished >= checks.length;
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    if (done) {
      doneRef.current();
      return undefined;
    }
    const timer = setTimeout(() => setFinished((n) => n + 1), CHECK_MS);
    return () => clearTimeout(timer);
  }, [finished, done]);

  // Runs after the thread's own scroll to the bottom, so the review starts in view.
  useEffect(() => {
    if (completed) return undefined;
    const timer = setTimeout(
      () => root.current?.closest('.iris-conversation-assistant-row')?.scrollIntoView({ block: 'start', behavior: 'smooth' }),
      80,
    );
    return () => clearTimeout(timer);
  }, [completed]);

  return (
    <div ref={root}>
      <Card className="copilot-review" padding="0" minHeight="auto">
        <div className="copilot-review-head" role="status">
          <span className="copilot-summary-title">{done ? `${label} reviewed` : `Reviewing ${label}…`}</span>
          <span className="copilot-summary-subtitle">
            {done ? `${checks.length} checks · ${scope}` : `${finished} of ${checks.length} checks · ${scope}`}
          </span>
        </div>
        {!done && (
          <div className="copilot-review-progress">
            <ProgressBar value={Math.round(((finished + 0.5) / checks.length) * 100)} showTime={false} />
          </div>
        )}
        <ul className="copilot-checks">
          {checks.map((item, i) => {
            const state = i < finished ? 'done' : i === finished ? 'active' : 'waiting';
            return (
              <li key={item.label} className={`copilot-check is-${state}`}>
                <span className="copilot-check-marker">
                  {state === 'done' && <CheckCircleIcon width={18} height={18} />}
                  {state === 'active' && <Loader size="small" text="" />}
                  {state === 'waiting' && <span className="copilot-check-dot" />}
                </span>
                <span className="copilot-check-label">{item.label}</span>
                <span className="copilot-check-detail">
                  {state === 'done' ? item.finding : state === 'active' ? `${item.loading}…` : 'Up next'}
                </span>
                {state === 'done' && item.risk && <Badge label="Attention" color="warning" variant="subtle" size="small" />}
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}
