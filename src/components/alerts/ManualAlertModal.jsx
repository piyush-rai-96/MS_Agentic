import { useState } from 'react';
import { Checkbox } from 'impact-ui/Checkbox';
import { Input } from 'impact-ui/Input';
import { Modal } from 'impact-ui/Modal';
import { Select } from 'impact-ui/Select';
import { getCurrentUser } from '../../auth';
import { CADENCES, CATEGORIES } from '../../data/alertCopilot';
import { SEVERITIES } from '../../data/alerts';
import useSelectState from '../../hooks/useSelectState';

const toOptions = (values) => values.map((v) => ({ label: v, value: v }));
const CATEGORY_OPTIONS = toOptions(CATEGORIES.map((c) => c.label));
const SEVERITY_OPTIONS = toOptions(SEVERITIES);
const SCOPE_OPTIONS = toOptions(['Strategy', 'Global']);
const RUN_TIMING_OPTIONS = toOptions([...Object.values(CADENCES), '2 days before PCD starts']);

const pick = (options, value) => options.find((o) => o.value === value) ?? (value ? { label: value, value } : null);

function FormSelect({ state, label }) {
  return <Select {...state} label={label} isRequired placeholder="Select.." width="240px" minWidth="240px" />;
}

/** Manual alert form; Iris hands drafts over here via "Edit in Full Wizard". */
export default function ManualAlertModal({ prefill, onClose, onCreate }) {
  const canBlockApproval = Boolean(getCurrentUser()?.permissions?.includes('EXECUTE_APPROVAL_BLOCK'));
  const [name, setName] = useState(prefill.name ?? '');
  const [rule, setRule] = useState(prefill.rule ?? '');
  const [blocksApproval, setBlocksApproval] = useState(Boolean(prefill.blocksApproval) && canBlockApproval);
  const category = useSelectState(CATEGORY_OPTIONS, pick(CATEGORY_OPTIONS, prefill.category));
  const severity = useSelectState(SEVERITY_OPTIONS, pick(SEVERITY_OPTIONS, prefill.severity ?? 'Medium'));
  const scope = useSelectState(SCOPE_OPTIONS, pick(SCOPE_OPTIONS, prefill.scope ?? 'Strategy'));
  const runTiming = useSelectState(RUN_TIMING_OPTIONS, pick(RUN_TIMING_OPTIONS, prefill.runTiming ?? CADENCES.pcdClose));
  const complete = name.trim() && rule.trim() && category.selectedOptions;

  return (
    <Modal
      open
      onClose={onClose}
      title="Create Alert"
      size="medium"
      primaryButtonLabel="Create Alert"
      secondaryButtonLabel="Cancel"
      primaryButtonProps={{ disabled: !complete }}
      onSecondaryButtonClick={onClose}
      onPrimaryButtonClick={() =>
        onCreate({
          name: name.trim(),
          rule: rule.trim(),
          category: category.selectedOptions.value,
          severity: severity.selectedOptions.value,
          scope: scope.selectedOptions.value,
          runTiming: runTiming.selectedOptions.value,
          blocksApproval,
          source: prefill.source ?? 'Manual',
        })
      }
    >
      <div className="manual-alert-form">
        <Input label="Alert name" isRequired value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. PCD Revenue Guardrail" />
        <div className="manual-alert-grid">
          <FormSelect state={category} label="Category" />
          <FormSelect state={severity} label="Severity" />
          <FormSelect state={scope} label="Scope" />
          <FormSelect state={runTiming} label="Run timing" />
        </div>
        <Input
          label="Rule"
          isRequired
          value={rule}
          onChange={(e) => setRule(e.target.value)}
          placeholder="e.g. Actual Revenue is below 90% of Finalised (This PCD)"
        />
        <Checkbox
          label={
            canBlockApproval
              ? 'Block approval while this alert is open'
              : 'Block approval while this alert is open (requires Executive Governance permission)'
          }
          checked={blocksApproval}
          disabled={!canBlockApproval}
          onChange={(e) => setBlocksApproval(e.target.checked)}
        />
      </div>
    </Modal>
  );
}
