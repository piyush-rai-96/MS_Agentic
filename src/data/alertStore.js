// Client-side alert ledger shared by the Alerts page and the Iris Alert Copilot, so a
// change made in either surface shows up in the other without a reload.

import { useSyncExternalStore } from 'react';
import { ALERTS } from './alerts';

// About 5s at full highlight, then the row's CSS animation fades it out.
const NEW_ROW_HIGHLIGHT_MS = 6500;
const highlightTimers = new Map();
// A newly created alert the user has not yet seen on the Alerts page.
let unseenId = null;

let state = { alerts: ALERTS, wizardRequest: null, focusRequest: null };
const listeners = new Set();

function emit(patch) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const getAlertState = () => state;

export function useAlertStore() {
  return useSyncExternalStore(subscribe, getAlertState);
}

const patchAlerts = (ids, patch) =>
  emit({ alerts: state.alerts.map((a) => (ids.includes(a.id) ? { ...a, ...patch } : a)) });

/** Flags a row as new for NEW_ROW_HIGHLIGHT_MS; re-flagging restarts the highlight. */
function highlight(id) {
  clearTimeout(highlightTimers.get(id));
  patchAlerts([id], { isNew: false });
  highlightTimers.set(
    id,
    setTimeout(() => {
      patchAlerts([id], { isNew: true });
      highlightTimers.set(id, setTimeout(() => patchAlerts([id], { isNew: false }), NEW_ROW_HIGHLIGHT_MS));
    }, 50),
  );
}

function newAlertId() {
  const taken = new Set(state.alerts.map((a) => a.id));
  let id;
  do {
    id = `ALT-${Math.floor(Math.random() * 0xffffff).toString(16).toUpperCase().padStart(6, '0')}`;
  } while (taken.has(id));
  return id;
}

export const alertActions = {
  setActive: (id, active) => patchAlerts([id], { active }),

  deleteAlerts: (ids) => emit({ alerts: state.alerts.filter((a) => !ids.includes(a.id)) }),

  /** Adds an alert at the top of the ledger and returns it. */
  createAlert(fields) {
    const alert = {
      id: newAlertId(),
      ownership: 'Personal',
      active: true,
      blocksApproval: false,
      triggered: false,
      ...fields,
      isNew: false,
    };
    emit({ alerts: [alert, ...state.alerts] });
    unseenId = alert.id;
    return alert;
  },

  /** Asks the Alerts page to open the manual form, optionally pre-filled. */
  openWizard: (prefill = {}) => emit({ wizardRequest: { prefill, at: Date.now() } }),
  closeWizard: () => emit({ wizardRequest: null }),

  /** Asks the Alerts page to show the full ledger with this alert in view and highlighted. */
  focusAlert: (id) => {
    unseenId = null;
    emit({ focusRequest: { id, at: Date.now() } });
    highlight(id);
  },

  /** Highlights the alert just created, however the user got back to the Alerts page. */
  revealCreated: () => {
    if (unseenId && state.alerts.some((a) => a.id === unseenId)) alertActions.focusAlert(unseenId);
  },
};
