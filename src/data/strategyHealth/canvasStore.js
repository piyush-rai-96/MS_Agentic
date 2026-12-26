// State for the right-side Canvas that opens over Ask IRIS (bulk-edit price grid, clone results,
// copy settings) and the success toast shown when it saves. Opening it from a button never adds a
// chat message, and closing it puts the conversation back exactly where the planner left it.

import { useSyncExternalStore } from 'react';

let state = {
  canvas: null, // { type: 'bulk' | 'clone' | 'copy', filter?, cloneId?, key }
  draft: null, // { rows: { [classId]: number[] }, count, at } once a bulk edit is saved
  toast: null, // { id, message }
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

export const getCanvas = () => state;
export const useCanvas = () => useSyncExternalStore(subscribe, getCanvas);

const thread = () => document.querySelector('.chatbot-component-container .iris-conversation-messages');
let savedScroll = null;
let sequence = 0;

/** `keepScroll` is off for typed requests, where the planner wants to see IRIS's reply. */
const open = (canvas, { keepScroll = true } = {}) => {
  savedScroll = keepScroll ? (thread()?.scrollTop ?? null) : null;
  sequence += 1;
  emit({ canvas: { ...canvas, key: sequence }, toast: null });
};

export const canvasActions = {
  openBulk: (filter = '50', options) => open({ type: 'bulk', filter }, options),
  openClone: (cloneId, options) => open({ type: 'clone', cloneId }, options),
  openCopy: (cloneId, options) => open({ type: 'copy', cloneId }, options),
  close: () => {
    if (!state.canvas) return;
    const top = savedScroll;
    savedScroll = null;
    emit({ canvas: null });
    // Restore after the drawer's exit transition too, so nothing nudges the thread.
    if (top !== null) [0, 80, 320].forEach((ms) => setTimeout(() => thread()?.scrollTo({ top, behavior: 'instant' }), ms));
  },
  saveDraft: ({ rows, count }) => emit({ draft: { rows, count, at: new Date().toISOString() } }),
  clearDraft: () => emit({ draft: null }),
  toast: (message) => {
    sequence += 1;
    emit({ toast: { id: sequence, message } });
  },
  hideToast: () => emit({ toast: null }),
};
