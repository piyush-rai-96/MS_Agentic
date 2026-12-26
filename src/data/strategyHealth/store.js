// Client-side memory for the UC18 Strategy Health flow: the single decision a planner has made on
// the live strategy (approve a clone, copy settings to a draft, or dismiss) and the audit trail.
// The dashboard IRIS card stays live until a decision is recorded. Nothing is persisted: it resets
// on reload, like the rest of the prototype.

import { useSyncExternalStore } from 'react';

let state = {
  decision: null, // { action: 'approved' | 'copied' | 'dismissed', cloneId, cloneName, selected, at }
  audit: [], // { user, role, action, cloneId, at }
};

const listeners = new Set();
const emit = (patch) => {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
};
const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const getHealthState = () => state;
export const useHealthStore = () => useSyncExternalStore(subscribe, getHealthState);

/** The alert is live until the planner approves, copies or dismisses. */
export const isHealthAlertActive = () => state.decision === null;

const stamp = () => new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

const log = (user, action, cloneId) => ({
  user: user?.name ?? 'Planner',
  role: user?.role ?? 'Merchandise Planner',
  action,
  cloneId,
  at: stamp(),
});

export const healthActions = {
  approve: (scenario, user) => {
    const entry = log(user, `Approved clone ${scenario.cloneId}`, scenario.cloneId);
    emit({
      decision: { action: 'approved', cloneId: scenario.cloneId, cloneName: scenario.name, at: entry.at },
      audit: [...state.audit, entry],
    });
    return entry;
  },

  /** `settings` are the copied inputs with their (possibly edited) values: [{ id, value }]. */
  copy: (scenario, settings, user) => {
    const entry = log(user, `Copied ${settings.length} setting${settings.length === 1 ? '' : 's'} from ${scenario.cloneId} to live draft`, scenario.cloneId);
    emit({
      decision: { action: 'copied', cloneId: scenario.cloneId, cloneName: scenario.name, settings, at: entry.at },
      audit: [...state.audit, entry],
    });
    return entry;
  },

  dismiss: (user) => {
    const entry = log(user, 'Dismissed — archived all agent clones', null);
    emit({ decision: { action: 'dismissed', cloneId: null, at: entry.at }, audit: [...state.audit, entry] });
    return entry;
  },

  reset: () => emit({ decision: null, audit: [] }),
};
