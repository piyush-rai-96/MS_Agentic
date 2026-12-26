// "Copy settings to a live draft" in the Canvas. Every Step 2 input is editable before it's copied:
// what the scenario changes is listed and pre-ticked; the rest sits behind "unchanged settings".
// Editing a row ticks it and offers a reset back to the scenario's value.

import { useState } from 'react';
import { Accordion } from 'impact-ui/Accordion';
import { Button } from 'impact-ui/Button';
import { Checkbox } from 'impact-ui/Checkbox';
import { Input } from 'impact-ui/Input';
import { Switch } from 'impact-ui/Switch';
import { getCurrentUser } from '../../../auth';
import { canvasActions } from '../../../data/strategyHealth/canvasStore';
import { formatSetting, listNames, scenarioById, settingsFor } from '../../../data/strategyHealth/engine';
import { COPY_EXCLUDED, STRATEGY } from '../../../data/strategyHealth/seed';
import { healthActions } from '../../../data/strategyHealth/store';
import { Pill } from '../parts';
import CanvasShell, { IrisNote } from './CanvasShell';

const isNumber = (s) => s.kind !== 'toggle';
/** Typed values are strings; compare and store them in the setting's own type. */
const parse = (s, raw) => (isNumber(s) ? Number(raw) : Boolean(raw));
const isValid = (s, raw) => !isNumber(s) || (String(raw).trim() !== '' && Number.isInteger(Number(raw)) && Number(raw) >= s.min && Number(raw) <= s.max);
const isEdited = (s, raw) => String(raw) !== String(s.value);

function SettingRow({ setting, raw, checked, scenarioName, onToggle, onChange, onReset }) {
  const edited = isEdited(setting, raw);
  const valid = isValid(setting, raw);
  return (
    <div className={`sh-setting${checked ? ' is-checked' : ''}`}>
      <Checkbox checked={checked} onChange={onToggle} inputProps={{ 'aria-label': `Copy ${setting.label}` }} />
      <div className="sh-setting-text">
        <span className="sh-setting-label">
          <strong>{setting.label}</strong>
          {edited && <Pill tone="warn" label="Edited" />}
        </span>
        <span className="sh-muted">
          Live: {formatSetting(setting, setting.live)} · {scenarioName}:{' '}
          {setting.changed ? formatSetting(setting, setting.value) : 'unchanged'}
          {!valid && <span className="sh-setting-error"> · Enter a whole number from {setting.min} to {setting.max}</span>}
        </span>
        {edited && (
          <Button variant="url" size="small" onClick={onReset}>
            Reset to {scenarioName}
          </Button>
        )}
      </div>
      <div className="sh-setting-control">
        {isNumber(setting) ? (
          <Input
            id={`setting-${setting.id}`}
            type="number"
            size="small"
            value={raw}
            onChange={(e) => onChange(e.target.value)}
            isError={!valid}
            rightIcon={setting.kind === 'percent' ? <span className="sh-suffix">%</span> : undefined}
            inputProps={{ min: setting.min, max: setting.max, 'aria-label': setting.label }}
          />
        ) : (
          <Switch value={raw} leftLabel={setting.options[0]} rightLabel={setting.options[1]} onChange={(e) => onChange(e.target.checked)} />
        )}
      </div>
    </div>
  );
}

export default function CopySettingsCanvas({ open, cloneId }) {
  const scenario = scenarioById(cloneId);
  const [settings] = useState(() => settingsFor(scenario));
  const [values, setValues] = useState(() => Object.fromEntries(settings.map((s) => [s.id, isNumber(s) ? String(s.value) : s.value])));
  const [checked, setChecked] = useState(() => settings.filter((s) => s.changed).map((s) => s.id));

  const changed = settings.filter((s) => s.changed);
  const unchanged = settings.filter((s) => !s.changed);

  const tick = (id, on) => setChecked((prev) => (on ? (prev.includes(id) ? prev : [...prev, id]) : prev.filter((x) => x !== id)));
  const setValue = (setting, value) => {
    setValues((prev) => ({ ...prev, [setting.id]: value }));
    // Editing ticks the row; typing the original value back restores its default tick.
    tick(setting.id, isEdited(setting, value) ? true : setting.changed);
  };
  const reset = (setting) => setValue(setting, isNumber(setting) ? String(setting.value) : setting.value);

  const picked = settings.filter((s) => checked.includes(s.id));
  const canCopy = picked.length > 0 && picked.every((s) => isValid(s, values[s.id]));

  const copy = () => {
    healthActions.copy(scenario, picked.map((s) => ({ id: s.id, value: parse(s, values[s.id]) })), getCurrentUser());
    canvasActions.close();
    canvasActions.toast(
      `Copied ${picked.length} setting${picked.length === 1 ? '' : 's'} from ${scenario.short} to a new live draft on ${STRATEGY.code}.`,
    );
  };

  const row = (s) => (
    <SettingRow
      key={s.id}
      setting={s}
      raw={values[s.id]}
      checked={checked.includes(s.id)}
      scenarioName={scenario.short}
      onToggle={() => tick(s.id, !checked.includes(s.id))}
      onChange={(v) => setValue(s, v)}
      onReset={() => reset(s)}
    />
  );

  return (
    <CanvasShell open={open} title={`Copy ${scenario.short} settings to a live draft`} saveLabel="Copy to Live Draft" saveDisabled={!canCopy} onSave={copy}>
      <div className="sh-canvas-head">
        <strong>
          {STRATEGY.name} <span className="sh-muted">({STRATEGY.code})</span>
        </strong>
        <Pill tone="info" label="New draft · not live until approved" />
      </div>
      <IrisNote>
        {changed.length
          ? `I pre-filled what ${scenario.short} changes. Edit any value before it goes into the draft; edited rows are ticked for you.`
          : `${scenario.short} changes no settings. Tick or edit anything you want in the draft.`}
      </IrisNote>

      {changed.length > 0 && (
        <div className="sh-settings">
          <span className="sh-field-label">Changed by {scenario.short}</span>
          {changed.map(row)}
        </div>
      )}

      <Accordion
        className="sh-unchanged"
        isSingleItem
        expanded={changed.length ? '' : 'unchanged'}
        singleData={{
          value: 'unchanged',
          header: (
            <span className="sh-unchanged-head">
              <strong>{unchanged.length} unchanged settings</strong>
              <span className="sh-muted">{listNames(unchanged.map((s) => s.label))}</span>
            </span>
          ),
          content: <div className="sh-settings">{unchanged.map(row)}</div>,
        }}
      />

      <div className="sh-draft-summary">
        <span className="sh-field-label">Goes into the draft</span>
        {picked.length ? (
          <ul>
            {picked.map((s) => (
              <li key={s.id}>
                {s.label}: {formatSetting(s, s.live)} → <strong>{isValid(s, values[s.id]) ? formatSetting(s, parse(s, values[s.id])) : '—'}</strong>
              </li>
            ))}
          </ul>
        ) : (
          <p className="sh-muted">Nothing ticked yet.</p>
        )}
        <p className="sh-muted">Outputs and system values ({COPY_EXCLUDED.join(', ')}) are never copied; the optimizer recalculates them.</p>
      </div>
    </CanvasShell>
  );
}
