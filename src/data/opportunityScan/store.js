// Client-side memory for the Opportunity scan: which opportunities a planner has dismissed, and
// the drafts, store additions and rule extensions started from them. Shared by the Decision
// Dashboard Alerts tab and Iris so each reflects the other without a reload. Nothing here is
// persisted: the scan, drafts and dismissals reset on reload.

import { useSyncExternalStore } from 'react';

let counter = 0;
const nextId = (prefix) => `${prefix}-${++counter}`;

let state = {
  dismissed: {}, // oppId -> { reason, value }
  drafts: {}, // oppId -> { id, ...prefill, status: 'draft' }
  storeAdds: {}, // oppId -> { id, strategy, version: 'V2', storeGroups, owner }
  extensions: {}, // oppId -> { configId, mode }
  flows: {}, // oppId -> guided strategy creation { stage, rev, opp, plan, draftId }
  notificationsRead: false,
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

export const getOpportunityState = () => state;
export const useOpportunityStore = () => useSyncExternalStore(subscribe, getOpportunityState);

export const opportunityActions = {
  markNotificationsRead: () => {
    if (!state.notificationsRead) emit({ notificationsRead: true });
  },

  /** Hides an opportunity from future scans until its retail $ at risk grows past the threshold. */
  dismiss: (oppId, reason, value, name) => emit({ dismissed: { ...state.dismissed, [oppId]: { reason, value, name } } }),
  restore: (oppId) => {
    const { [oppId]: _removed, ...rest } = state.dismissed;
    emit({ dismissed: rest });
  },

  /** Records a Strategy submitted from an uncovered or rule-gap opportunity. */
  saveDraft: (oppId, fields) => {
    const draft = { status: 'draft', ...fields, id: fields.id ?? nextId('DS') };
    emit({ drafts: { ...state.drafts, [oppId]: draft } });
    return draft;
  },

  nextDraftId: () => nextId('DS'),
  setFlow: (oppId, flow) => emit({ flows: { ...state.flows, [oppId]: flow } }),
  /** Merges changes into a running strategy flow; `plan` changes merge into its plan. */
  patchFlow: (oppId, { plan, ...patch }) => {
    const flow = state.flows[oppId];
    if (!flow) return;
    emit({ flows: { ...state.flows, [oppId]: { ...flow, ...patch, plan: { ...flow.plan, ...plan } } } });
  },

  /** Records a V2 Draft that adds the missing store groups to a live strategy. */
  saveStoreAdd: (oppId, fields) => {
    const add = { id: nextId('SV'), version: 'V2', ...fields };
    emit({ storeAdds: { ...state.storeAdds, [oppId]: add } });
    return add;
  },

  /** Records that an opportunity's rule was extended or stood up in Auto Clearance. */
  saveExtension: (oppId, fields) => emit({ extensions: { ...state.extensions, [oppId]: fields } }),
};
