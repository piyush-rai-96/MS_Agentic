import { useEffect, useRef, useState } from 'react';
import { Accordion } from 'impact-ui/Accordion';
import { Badge } from 'impact-ui/Badge';
import { Button } from 'impact-ui/Button';
import { Card } from 'impact-ui/Card';
import { Input } from 'impact-ui/Input';
import { levelError, levelParam, pickerValues, setupQuestion } from '../../data/alertCopilot';
import { CheckCircleIcon } from '../../icons';
import { useCopilot } from './conversation';
import { MultiSelect } from './FollowUps';

/** The user's own trigger level, for when none of the suggested ones fits. */
function CustomLevel({ draft, onChoose }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState(null);
  const { suffix } = levelParam(draft);
  const submit = () => {
    const problem = levelError(draft, value);
    if (problem) setError(problem);
    else onChoose({ rule: { threshold: Number(value) } });
  };
  return (
    <div className="copilot-own" onKeyDown={(e) => e.key === 'Enter' && e.target.tagName === 'INPUT' && submit()}>
      <div className="copilot-own-row">
        <Input
          label={`Or enter your own (${suffix.trim()})`}
          type="number"
          size="small"
          value={value}
          onChange={(e) => {
            setError(null);
            setValue(e.target.value);
          }}
        />
        <Button variant="secondary" size="small" disabled={value === ''} onClick={submit}>
          Use this
        </Button>
      </div>
      {error && <span className="copilot-error">{error}</span>}
    </div>
  );
}

/** Narrowing to particular strategies or divisions, opened only when asked for. */
function CustomPicker({ draft, kind, onChoose }) {
  const divisions = kind === 'divisions';
  const current = divisions ? draft.business.divisions : draft.strategyNames;
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState(current);
  const noun = divisions ? 'divisions' : 'strategies';

  if (!open) {
    return (
      <div>
        <Button variant="url" size="small" onClick={() => setOpen(true)}>
          Choose specific {noun}
        </Button>
      </div>
    );
  }
  const values = pickerValues(draft);
  return (
    <div className="copilot-own-row">
      <MultiSelect
        label={divisions ? 'Division' : 'Strategy name'}
        placeholder="Select.."
        width="320px"
        values={values.options}
        value={picked}
        onChange={setPicked}
      />
      <Button variant="secondary" size="small" disabled={!picked.length} onClick={() => onChoose(values.patch(picked))}>
        {picked.length ? `Use ${picked.length} selected` : 'Use selected'}
      </Button>
    </div>
  );
}

function Choices({ draft, question, onChoose, revisit }) {
  return (
    <div className="copilot-choices">
      {question.options.map((option, i) => (
        <Card
          key={option.id}
          className={`copilot-choice${revisit && option.selected ? ' is-selected' : ''}`}
          padding="9px 12px"
          minHeight="auto"
          clickable
          onClick={() => onChoose(option.patch)}
        >
          <span className="copilot-choice-key">{i + 1}</span>
          <span className="copilot-choice-label">{option.label}</span>
          {option.hint && <span className="copilot-hint">{option.hint}</span>}
          {option.recommended && <Badge label="Recommended" color="info" variant="subtle" size="small" />}
        </Card>
      ))}
      {question.custom && <CustomLevel draft={draft} onChoose={onChoose} />}
      {question.picker && <CustomPicker draft={draft} kind={question.picker} onChoose={onChoose} />}
    </div>
  );
}

/**
 * Iris's follow-up questions, asked one at a time. Each answer folds into a single line that
 * can be opened again to change it, right up until the alert is created.
 */
export function SetupQuestions({ draftId }) {
  const { drafts, actions } = useCopilot();
  const draft = drafts[draftId];
  const [openKey, setOpenKey] = useState('');
  const active = useRef(null);
  const firstIndex = useRef(draft.queueIndex);
  const total = draft.queue.length;
  const index = draft.queueIndex;
  const closed = draft.status !== 'draft';

  // Keep the next question on screen as the earlier ones fold away.
  useEffect(() => {
    if (index === firstIndex.current) return undefined;
    const timer = setTimeout(() => active.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 120);
    return () => clearTimeout(timer);
  }, [index]);

  const answered = draft.queue.slice(0, index).map((key, i) => {
    const question = setupQuestion(draft, key);
    return {
      value: key,
      disabled: closed,
      header: (
        <span className="copilot-answer">
          <CheckCircleIcon width={16} height={16} />
          <span className="copilot-answer-title">{question.title}</span>
          <span className="copilot-answer-value">{question.answer}</span>
          {!closed && <span className="copilot-answer-change">{openKey === key ? 'Close' : 'Change'}</span>}
        </span>
      ),
      content:
        openKey === key && !closed ? (
          <Choices
            revisit
            draft={draft}
            question={question}
            onChoose={(patch) => {
              actions.choose(draftId, i, patch);
              setOpenKey('');
            }}
          />
        ) : null,
    };
  });

  const current = index < total && !closed ? setupQuestion(draft, draft.queue[index]) : null;

  return (
    <Card className="copilot-card copilot-setup" padding="0" minHeight="auto">
      <div className="copilot-setup-head">
        <span className="copilot-card-title">{index < total ? 'A few quick questions' : 'Your answers'}</span>
        <span className="copilot-setup-steps" aria-hidden="true">
          {draft.queue.map((key, i) => (
            <span key={key} className={i < index ? 'is-done' : i === index ? 'is-current' : undefined} />
          ))}
        </span>
        <span className="copilot-hint">{index < total ? `${index + 1} of ${total}` : `${total} of ${total} answered`}</span>
      </div>
      {answered.length > 0 && <Accordion className="copilot-answers" data={answered} expanded={openKey} setExpanded={setOpenKey} />}
      {current && (
        <div key={draft.queue[index]} ref={active} className="copilot-question">
          <span className="copilot-question-prompt">{current.prompt}</span>
          {current.note && <span className="copilot-hint">Why I recommend it: {current.note}</span>}
          <Choices draft={draft} question={current} onChoose={(patch) => actions.choose(draftId, index, patch)} />
        </div>
      )}
    </Card>
  );
}
