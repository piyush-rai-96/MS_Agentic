import { Children, cloneElement, createContext, isValidElement, useContext, useEffect, useRef, useState } from 'react';
import { Badge } from 'impact-ui/Badge';
import { Skeleton } from 'impact-ui/Skeleton';

export const CopilotContext = createContext(null);
export const useCopilot = () => useContext(CopilotContext);

const SECTION_DELAY_MS = 600;
const WORD_MS = 22;

/**
 * Shows its children one after another, so a reply builds up section by section the way
 * Iris writes it instead of appearing all at once.
 */
export function Reveal({ children, className = '' }) {
  const sections = Children.toArray(children).filter(Boolean);
  const [shown, setShown] = useState(1);
  const root = useRef(null);
  const latest = useRef(null);

  // The next section waits until the words of the current one have finished appearing.
  useEffect(() => {
    if (shown >= sections.length) return undefined;
    const words = latest.current?.querySelectorAll('.copilot-word').length ?? 0;
    const timer = setTimeout(() => setShown((n) => n + 1), Math.max(SECTION_DELAY_MS, words * WORD_MS + 200));
    return () => clearTimeout(timer);
  }, [shown, sections.length]);

  // The newest reply is read from the top, with the user's message kept in view above it.
  useEffect(() => {
    const row = root.current?.closest('.iris-conversation-assistant-row');
    const rows = document.querySelectorAll('.iris-conversation-user-row, .iris-conversation-assistant-row');
    if (!row || row !== rows[rows.length - 1]) return;
    const asked = row.previousElementSibling;
    const top = asked?.classList.contains('iris-conversation-user-row') ? asked : row;
    top.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [shown]);

  return (
    <div ref={root} className={`copilot ${className}`.trim()}>
      {sections.slice(0, shown).map((section, i) => (
        <div key={section.key ?? i} ref={i === shown - 1 ? latest : undefined} className="copilot-section">
          {section}
        </div>
      ))}
      {shown < sections.length && (
        <div className="copilot-writing" role="status" aria-label="Iris is writing">
          <Skeleton variant="text" width={280} height={10} />
          <Skeleton variant="text" width={180} height={10} />
        </div>
      )}
    </div>
  );
}

/** Wraps each word in a span with a staggered fade, keeping inline markup such as <strong>. */
function toWords(node, counter) {
  return Children.map(node, (child) => {
    if (typeof child === 'string' || typeof child === 'number') {
      return String(child)
        .split(/(\s+)/)
        .map((part) => {
          if (!part.trim()) return part;
          const i = counter.n++;
          return (
            <span key={i} className="copilot-word" style={{ animationDelay: `${i * WORD_MS}ms` }}>
              {part}
            </span>
          );
        });
    }
    if (isValidElement(child) && typeof child.type !== 'function' && child.props.children !== undefined) {
      return cloneElement(child, undefined, toWords(child.props.children, counter));
    }
    return child;
  });
}

/** A paragraph in Iris's voice, written out word by word. */
export function Say({ children, className }) {
  return <p className={className}>{toWords(children, { n: 0 })}</p>;
}

export function Heading({ children }) {
  return <h4 className="copilot-heading">{children}</h4>;
}

export function Bullets({ items }) {
  return (
    <ul className="copilot-bullets">
      {items.filter(Boolean).map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}

const SEVERITY_COLORS = { Critical: 'error', High: 'warning', Medium: 'info', Low: 'success' };

export function SeverityBadge({ severity, suffix = '' }) {
  return <Badge label={`${severity}${suffix}`} color={SEVERITY_COLORS[severity]} variant="subtle" size="small" />;
}
