import { useEffect, useRef, useState } from 'react';
import moment from 'moment';
import { Alert } from 'impact-ui/Alert';
import { Button } from 'impact-ui/Button';
import { Card } from 'impact-ui/Card';
import { Checkbox } from 'impact-ui/Checkbox';
import { Chips } from 'impact-ui/Chips';
import { DatePicker } from 'impact-ui/DatePicker';
import { Input } from 'impact-ui/Input';
import { Select } from 'impact-ui/Select';
import {
  ACTIVE_PERIODS,
  APPROVAL_STATUSES,
  blastRadius,
  CALCULATIONS,
  CHECK_AT,
  conditionText,
  getStrategies,
  HORIZONS,
  LOOK_AT,
  METRICS,
  NOTIFY_CHANNELS,
  NOTIFY_ON,
  OPERATORS,
  RECIPIENTS,
  RUN_TIMINGS,
  SEVERITY_LEVELS,
  STRATEGY_STATUSES,
  formatThreshold,
  thresholdUnit,
  validateDateRange,
} from '../../data/alertCopilot';
import { CHANNELS, countriesFor, CURRENCY, DIVISIONS, REGIONS, summarise } from '../../data/hierarchy';
import useSelectState from '../../hooks/useSelectState';
import { CheckCircleIcon } from '../../icons';
import { useCopilot } from './conversation';

const options = (values) => values.map((v) => ({ label: v, value: v }));
const optionFor = (value) => (value ? { label: value, value } : null);
const CREATORS = [...new Set(getStrategies().flatMap((s) => s.createdBy.split(', ')))];

// ---------- Form controls ----------

/**
 * Impact's Select menu opens inside the conversation. Once it is open, scroll the thread so
 * the whole list is in view instead of running behind the message box.
 */
function useMenuInView(isOpen) {
  const ref = useRef(null);
  useEffect(() => {
    if (!isOpen) return undefined;
    const timer = setTimeout(
      () => ref.current?.querySelector('.ia-select-container-v3-styled-menu')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }),
      120,
    );
    return () => clearTimeout(timer);
  }, [isOpen]);
  return ref;
}

export function SingleSelect({ label, values, value, onChange, disabled, isRequired = false }) {
  const select = useSelectState(options(values), optionFor(value));
  const { setCurrentOptions, setSelectedOptions } = select;
  const key = values.join('|');
  const ref = useMenuInView(select.isOpen);
  useEffect(() => {
    setCurrentOptions(options(key ? key.split('|') : []));
    setSelectedOptions(optionFor(value));
  }, [key, value, setCurrentOptions, setSelectedOptions]);
  return (
    <div ref={ref}>
      <Select
        {...select}
        label={label}
        isRequired={isRequired}
        placeholder="Select.."
        isDisabled={disabled}
        width="220px"
        minWidth="220px"
        dropdownPosition="bottom"
        handleChange={(option) => {
          select.setSelectedOptions(option);
          onChange(option?.value ?? null);
        }}
      />
    </div>
  );
}

export function MultiSelect({ label, values, value, onChange, disabled, isRequired = false, placeholder = 'All', width = '220px' }) {
  const select = useSelectState(options(values), options(value));
  const { selectedOptions } = select;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const selectedKey = (Array.isArray(selectedOptions) ? selectedOptions : []).map((o) => o.value).join('|');
  useEffect(() => {
    onChangeRef.current(selectedKey ? selectedKey.split('|') : []);
  }, [selectedKey]);
  const ref = useMenuInView(select.isOpen);
  return (
    <div ref={ref}>
      <Select
        {...select}
        isMulti
        isWithSearch={values.length > 6}
        toggleSelectAll
        isSelectAll={Array.isArray(selectedOptions) && selectedOptions.length === values.length}
        label={label}
        isRequired={isRequired}
        placeholder={placeholder}
        isDisabled={disabled}
        width={width}
        minWidth={width}
        dropdownPosition="bottom"
        selectionLabels={value.length > 1 ? { selected: `${value[0]}, …` } : undefined}
      />
    </div>
  );
}

export function ChoiceChips({ values, selected, onSelect, disabled, format = (v) => v, multi = false }) {
  const isActive = (v) => (multi ? selected.includes(v) : selected === v);
  const toggle = (v) => {
    if (!multi) return onSelect(v);
    return onSelect(selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v]);
  };
  return (
    <div className="copilot-chips">
      {values.map((v) => (
        <Chips
          key={String(v)}
          type={multi ? 'multi' : 'single'}
          label={format(v)}
          isActive={isActive(v)}
          disabled={disabled}
          onClick={() => toggle(v)}
        />
      ))}
    </div>
  );
}

export function Field({ label, children }) {
  return (
    <div className="copilot-field">
      <span className="copilot-field-label">{label}</span>
      {children}
    </div>
  );
}

const DATE_FORMAT = 'MM-DD-YYYY';

function DateField({ label, value, onChange, disabled }) {
  const selected = value ? moment(value, DATE_FORMAT, true) : null;
  return (
    <Field label={label}>
      <DatePicker
        placeholder="Any date"
        isDisabled={disabled}
        isClearable
        closeOnDateSelect
        withPortal
        displayFormat={DATE_FORMAT}
        selectedDate={selected?.isValid() ? selected : null}
        setSelectedDate={(date) => onChange(date?.isValid() ? date.format(DATE_FORMAT) : null)}
      />
    </Field>
  );
}

// ---------- Follow-up questions ----------

const metricName = (rule) =>
  METRICS[rule.metric]?.label ?? (rule.metric === 'priceSpread' ? 'Price spread' : 'Days without edits');

/** Strategies the alert can cover for the chosen statuses, before any owner or date narrowing. */
const matching = (draft, { approvalStatuses, strategyStatuses } = draft) =>
  blastRadius({
    ...draft,
    approvalStatuses,
    strategyStatuses,
    strategyNames: [],
    createdBy: [],
    dateFrom: null,
    dateTo: null,
  }).eligible.map((s) => s.strategy);

const scopeSummary = ({ divisions, regions, countries, channels }) =>
  [
    summarise(divisions, 'All divisions'),
    summarise(regions, 'All regions'),
    countries.length ? summarise(countries, '') : null,
    channels.length && channels.length < CHANNELS.length ? channels.join(', ') : 'BnM and Ecom',
  ]
    .filter(Boolean)
    .join(' · ');

const WHOLE_BUSINESS = { mode: 'all', divisions: [], regions: [], countries: [], channels: [] };

function BusinessForm({ value, update, disabled, draft }) {
  const global = draft.scope === 'Global';
  const countries = countriesFor(value.regions);
  const unlisted = value.regions.filter((region) => !countriesFor([region]).length);
  return (
    <>
      <ChoiceChips
        values={global ? ['selected', 'all'] : ['all', 'selected']}
        selected={value.mode}
        disabled={disabled}
        format={(v) => {
          if (global) return v === 'all' ? `All ${DIVISIONS.length} divisions` : 'Choose divisions';
          return v === 'all' ? 'Entire business' : 'Choose divisions or markets';
        }}
        onSelect={(mode) => update({ mode })}
      />
      {(value.mode === 'selected' || (global && value.mode === 'all')) && (
        <div className="copilot-scope">
          {value.mode === 'selected' && (
            <div className="copilot-scope-group">
              <span className="copilot-eyebrow">Merchandise</span>
              <div className="copilot-form-grid">
                <MultiSelect
                  label="Division"
                  isRequired={global}
                  placeholder={global ? 'Select..' : 'All divisions'}
                  values={DIVISIONS}
                  value={value.divisions}
                  disabled={disabled}
                  onChange={(divisions) => update({ divisions })}
                />
              </div>
            </div>
          )}
          <div className="copilot-scope-group">
            <span className="copilot-eyebrow">Market</span>
            <div className="copilot-form-grid">
              <MultiSelect
                label="Region"
                placeholder="All regions"
                values={REGIONS}
                value={value.regions}
                disabled={disabled}
                onChange={(regions) =>
                  update({ regions, countries: value.countries.filter((c) => countriesFor(regions).includes(c)) })
                }
              />
              {countries.length > 0 && (
                <MultiSelect
                  key={value.regions.join('|') || 'all-regions'}
                  label="Country"
                  placeholder="All countries"
                  values={countries}
                  value={value.countries}
                  disabled={disabled}
                  onChange={(next) => update({ countries: next })}
                />
              )}
            </div>
            {unlisted.length > 0 && (
              <span className="copilot-hint">
                I don&apos;t have a country list for {unlisted.join(' or ')}, so every country there is included.
              </span>
            )}
            <Field label="Channel">
              <ChoiceChips
                multi
                values={CHANNELS}
                selected={value.channels.length ? value.channels : CHANNELS}
                disabled={disabled}
                onSelect={(channels) => update({ channels: channels.length === CHANNELS.length ? [] : channels })}
              />
            </Field>
            <span className="copilot-hint">
              I watch both channels unless you turn one off. Amounts are shown in {CURRENCY}.
            </span>
          </div>
        </div>
      )}
    </>
  );
}

function StrategiesForm({ value, update, disabled, draft }) {
  const [refine, setRefine] = useState(
    Boolean(value.createdBy.length || value.dateFrom || value.dateTo),
  );
  const eligible = matching(draft, value);
  return (
    <>
      <ChoiceChips
        values={['all', 'specific']}
        selected={value.mode}
        disabled={disabled}
        format={(v) => (v === 'all' ? `All matching strategies (${eligible.length})` : 'Choose strategies')}
        onSelect={(mode) => update({ mode })}
      />
      {value.mode === 'specific' && (
        <div className="copilot-form-grid">
          <MultiSelect
            key={eligible.join('|')}
            label="Strategy name"
            isRequired
            placeholder="Select.."
            values={eligible}
            value={value.names.filter((name) => eligible.includes(name))}
            disabled={disabled}
            onChange={(names) => update({ names })}
          />
        </div>
      )}
      <div>
        <Button variant="url" size="small" onClick={() => setRefine((v) => !v)}>
          {refine ? 'Hide extra filters' : 'Refine by approval status, owner or dates'}
        </Button>
      </div>
      {refine && (
        <>
          <div className="copilot-form-grid">
            <MultiSelect
              label="Approval status"
              isRequired
              values={APPROVAL_STATUSES}
              value={value.approvalStatuses}
              disabled={disabled}
              onChange={(approvalStatuses) => update({ approvalStatuses })}
            />
            <MultiSelect
              label="Strategy status"
              placeholder="Any status"
              values={STRATEGY_STATUSES}
              value={value.strategyStatuses}
              disabled={disabled}
              onChange={(strategyStatuses) => update({ strategyStatuses })}
            />
            <MultiSelect
              label="Created by"
              placeholder="Anyone"
              values={CREATORS}
              value={value.createdBy}
              disabled={disabled}
              onChange={(createdBy) => update({ createdBy })}
            />
            <DateField label="Start date" value={value.dateFrom} disabled={disabled} onChange={(dateFrom) => update({ dateFrom })} />
            <DateField label="End date" value={value.dateTo} disabled={disabled} onChange={(dateTo) => update({ dateTo })} />
          </div>
          {value.mode === 'all' && (
            <Checkbox
              label="Include future matching strategies automatically"
              checked={value.autoIncludeFuture}
              disabled={disabled}
              onChange={(e) => update({ autoIncludeFuture: e.target.checked })}
            />
          )}
        </>
      )}
    </>
  );
}

/**
 * Each follow-up: the question Iris asks, why it matters, its form, validation, the draft
 * patch it produces and how the user's answer reads back in the thread.
 */
const STEPS = {
  strategies: {
    short: 'Strategies',
    title: 'Which strategies should I watch?',
    help: (d) => {
      const count = matching(d).length;
      return `${count} ${d.approvalStatuses.join(' or ')} strategies match today. Watching all of them also protects new ones as they are added, or pick only the ones you own.`;
    },
    init: (d) => ({
      mode: d.strategyNames.length ? 'specific' : 'all',
      names: d.strategyNames,
      approvalStatuses: d.approvalStatuses,
      strategyStatuses: d.strategyStatuses,
      createdBy: d.createdBy,
      dateFrom: d.dateFrom,
      dateTo: d.dateTo,
      autoIncludeFuture: d.autoIncludeFuture,
    }),
    Form: StrategiesForm,
    validate: (v, d) => {
      if (v.mode === 'specific' && !v.names.some((name) => matching(d, v).includes(name))) return 'Pick at least one strategy, or watch all matching strategies.';
      if (!v.approvalStatuses.length) return 'Choose at least one approval status.';
      return validateDateRange(v.dateFrom, v.dateTo);
    },
    patch: (v, d) => ({
      strategyNames: v.mode === 'all' ? [] : v.names.filter((name) => matching(d, v).includes(name)),
      approvalStatuses: v.approvalStatuses,
      strategyStatuses: v.strategyStatuses,
      createdBy: v.createdBy,
      dateFrom: v.dateFrom,
      dateTo: v.dateTo,
      autoIncludeFuture: v.mode === 'all' && v.autoIncludeFuture,
    }),
    answer: (v) => {
      const who =
        v.mode === 'all'
          ? `Watch all matching strategies${v.autoIncludeFuture ? ', including new ones' : ''}`
          : `Watch only ${summarise(v.names, '', 3)}`;
      const when = v.dateFrom || v.dateTo ? ` · ${v.dateFrom || 'Any start'} – ${v.dateTo || 'Any end'}` : '';
      const owner = v.createdBy.length ? ` · created by ${v.createdBy.join(', ')}` : '';
      return `${who}${when}${owner}`;
    },
  },

  business: {
    short: 'Business scope',
    title: (d) => (d.scope === 'Global' ? 'Which divisions should I keep an eye on?' : 'Which part of the business should this cover?'),
    help: (d) =>
      d.scope === 'Global'
        ? 'Stock is checked product by product, so choose the divisions you manage, or all of them.'
        : 'Narrowing it keeps notifications with the team that can act on them. Keep the entire business if you manage everything.',
    init: (d) => ({ ...d.business }),
    Form: BusinessForm,
    validate: (v, d) => {
      if (d.scope === 'Global') {
        if (!v.mode) return 'Choose your divisions, or all of them.';
        return v.mode === 'selected' && !v.divisions.length ? 'Pick at least one division.' : null;
      }
      const narrowed = v.divisions.length || v.regions.length || v.countries.length || v.channels.length;
      return v.mode === 'selected' && !narrowed ? 'Pick at least one division or market, or keep the entire business.' : null;
    },
    patch: (v, d) => {
      if (v.mode === 'all' && d.scope !== 'Global') return { business: WHOLE_BUSINESS };
      return { business: { ...v, divisions: v.mode === 'all' ? [] : v.divisions } };
    },
    answer: (v, d) => {
      if (v.mode === 'all' && d.scope !== 'Global') return 'Cover the entire business';
      if (v.mode === 'all' && !v.regions.length && !v.countries.length && !v.channels.length) return 'Cover all divisions';
      return `Cover ${scopeSummary({ ...v, divisions: v.mode === 'all' ? [] : v.divisions })}`;
    },
  },

  enforcement: {
    short: 'Approval hold',
    title: "Should an open alert hold the strategy's approval?",
    help: () => 'Holding approval stops a stalled strategy from moving forward unreviewed. Choose notify only if nobody should be blocked.',
    init: (d) => ({ block: d.blocksApproval }),
    Form: ({ value, update, disabled, canBlockApproval }) => (
      <>
        <ChoiceChips
          values={[true, false]}
          selected={value.block}
          disabled={disabled}
          format={(v) => (v ? 'Hold approval' : 'Notify only')}
          onSelect={(block) => update({ block: block && canBlockApproval })}
        />
        {!canBlockApproval && (
          <Alert
            severity="info"
            subtleBackground
            description="Holding approval needs Executive Governance permission, so this alert will notify only."
          />
        )}
      </>
    ),
    patch: (v) => ({ blocksApproval: v.block }),
    answer: (v) => (v.block ? 'Hold approval while it is open' : 'Notify only'),
  },

  rule: {
    short: 'Rule',
    title: 'How should I evaluate this?',
    help: () => 'Change what I compare, how it is calculated and when it counts.',
    init: (d) => ({ ...d.rule }),
    Form: ({ value, update, disabled, draft }) => (
      <div className="copilot-form-grid">
        {draft.rule.metric !== 'untouched' && (
          <SingleSelect label="Look at" values={LOOK_AT} value={value.lookAt} disabled={disabled} onChange={(lookAt) => update({ lookAt })} />
        )}
        <SingleSelect
          label="Calculation"
          values={CALCULATIONS}
          value={value.calculation}
          disabled={disabled}
          onChange={(calculation) => update({ calculation })}
        />
        <SingleSelect
          label="For"
          values={[...new Set([...HORIZONS, draft.rule.horizon])]}
          value={value.horizon}
          disabled={disabled}
          onChange={(horizon) => update({ horizon })}
        />
        <SingleSelect
          label="Trigger when it"
          values={Object.values(OPERATORS)}
          value={OPERATORS[value.operator]}
          disabled={disabled}
          onChange={(label) => update({ operator: Object.keys(OPERATORS).find((k) => OPERATORS[k] === label) })}
        />
        <Input
          label={`Threshold (${thresholdUnit(draft.rule).trim() || 'value'})`}
          type="number"
          size="small"
          value={value.threshold ?? ''}
          disabled={disabled}
          onChange={(e) => update({ threshold: e.target.value === '' ? null : Number(e.target.value) })}
        />
        <SingleSelect label="Check at" values={CHECK_AT} value={value.checkAt} disabled={disabled} onChange={(checkAt) => update({ checkAt })} />
      </div>
    ),
    validate: (v) => (v.threshold == null || Number.isNaN(v.threshold) ? 'Enter a threshold.' : null),
    patch: (v) => ({ rule: v }),
    answer: (v) => `${metricName(v)}: flag when ${conditionText(v)}`,
  },

  severity: {
    short: 'Priority',
    title: 'How urgent is this for you?',
    help: () => 'Critical and High alerts stand out in All Alerts and in the dashboard counts.',
    init: (d) => ({ severity: d.severity }),
    Form: ({ value, update, disabled }) => (
      <ChoiceChips values={SEVERITY_LEVELS} selected={value.severity} disabled={disabled} onSelect={(severity) => update({ severity })} />
    ),
    patch: (v) => ({ severity: v.severity }),
    answer: (v) => `Make it ${v.severity}`,
  },

  schedule: {
    short: 'Schedule',
    title: 'When should I check, and for how long?',
    help: () => 'Choose when the rule is evaluated and whether it should stop at the end of the season.',
    init: (d) => ({ runTiming: d.runTiming, activePeriod: d.activePeriod }),
    Form: ({ value, update, disabled }) => (
      <>
        <div className="copilot-form-grid">
          <SingleSelect
            label="Run timing"
            isRequired
            values={[...new Set([...RUN_TIMINGS, value.runTiming])]}
            value={value.runTiming}
            disabled={disabled}
            onChange={(runTiming) => update({ runTiming })}
          />
        </div>
        <Field label="Active period">
          <ChoiceChips values={ACTIVE_PERIODS} selected={value.activePeriod} disabled={disabled} onSelect={(activePeriod) => update({ activePeriod })} />
        </Field>
      </>
    ),
    validate: (v) => (v.runTiming ? null : 'Choose a run timing.'),
    patch: (v) => v,
    answer: (v) => `Check at ${v.runTiming}, ${v.activePeriod.toLowerCase()}`,
  },

  notifications: {
    short: 'Notifications',
    title: 'Who should hear about it, and how?',
    help: () => 'The strategy owner is worked out for each strategy when the alert fires.',
    init: (d) => ({ channels: d.channels, recipients: d.recipients, notifyOn: d.notifyOn }),
    Form: ({ value, update, disabled }) => (
      <>
        <Field label="Notify via">
          <ChoiceChips multi values={NOTIFY_CHANNELS} selected={value.channels} disabled={disabled} onSelect={(channels) => update({ channels })} />
        </Field>
        <Field label="Recipients">
          <ChoiceChips multi values={RECIPIENTS} selected={value.recipients} disabled={disabled} onSelect={(recipients) => update({ recipients })} />
        </Field>
        <Field label="Notify on">
          <ChoiceChips multi values={NOTIFY_ON} selected={value.notifyOn} disabled={disabled} onSelect={(notifyOn) => update({ notifyOn })} />
        </Field>
      </>
    ),
    validate: (v) => {
      if (!v.channels.length) return 'Choose at least one channel.';
      if (!v.recipients.length) return 'Choose at least one recipient.';
      return v.notifyOn.length ? null : 'Choose when to notify.';
    },
    patch: (v) => v,
    answer: (v) => `Send ${v.channels.join(' & ')} to ${v.recipients.join(' and ')}, on ${v.notifyOn.join(' and ').toLowerCase()}`,
  },
};

const resolve = (value, draft) => (typeof value === 'function' ? value(draft) : value);


/** Settings that can be changed from the final review, by evaluation level. */
export const editableSteps = (draft) =>
  draft.scope === 'Global'
    ? ['business', 'rule', 'severity', 'schedule', 'notifications']
    : ['strategies', 'business', 'rule', 'severity', 'schedule', 'notifications', 'enforcement'];

export function QuestionCard({ draftId, step, askId }) {
  const { drafts, actions, canBlockApproval } = useCopilot();
  const draft = drafts[draftId];
  const config = STEPS[step];
  const [value, setValue] = useState(() => config.init(draft));
  const [error, setError] = useState(null);
  const answered = draft.answered.includes(askId);

  if (answered) {
    return (
      <Card className="copilot-answered" padding="10px 14px" minHeight="auto">
        <CheckCircleIcon width={16} height={16} />
        <span>
          <span className="copilot-answered-label">{resolve(config.title, draft)}</span>
          {config.answer(value, draft)}
        </span>
      </Card>
    );
  }

  const closed = draft.status !== 'draft';
  const update = (patch) => {
    setError(null);
    setValue((prev) => ({ ...prev, ...patch }));
  };
  const submit = () => {
    const problem = config.validate?.(value, draft);
    if (problem) setError(problem);
    else actions.answer(draftId, config.patch(value, draft), askId);
  };

  return (
    <Card className="copilot-card copilot-ask" padding="16px" minHeight="auto">
      <span className="copilot-card-title">{resolve(config.title, draft)}</span>
      <p className="copilot-muted">{config.help(draft)}</p>
      <config.Form value={value} update={update} draft={draft} disabled={closed} canBlockApproval={canBlockApproval} />
      {error && <Alert severity="error" subtleBackground description={error} />}
      {!closed && (
        <div className="copilot-actions">
          <Button variant="primary" size="small" onClick={submit}>
            Update
          </Button>
        </div>
      )}
    </Card>
  );
}

export function ChangeMenu({ draft }) {
  const { actions } = useCopilot();
  return (
    <Card className="copilot-change" padding="12px 14px" minHeight="auto">
      <span className="copilot-field-label">What would you like to adjust?</span>
      <div className="copilot-chips">
        {editableSteps(draft).map((step) => (
          <Chips key={step} label={STEPS[step].short} onClick={() => actions.editStep(draft.id, step)} />
        ))}
      </div>
    </Card>
  );
}

export function mutationExample(draft) {
  const unit = thresholdUnit(draft.rule);
  const level = (value) => formatThreshold(value, draft.rule);
  const severity = draft.severity === 'Critical' ? 'High' : 'Critical';
  if (draft.blocksApproval) return `Make it ${level(draft.rule.threshold + 2)} and notify only`;
  if (unit === '%') return `Make it 85% and ${severity}, email only`;
  return `Make it ${level(draft.rule.threshold * 2)} and ${severity}`;
}
