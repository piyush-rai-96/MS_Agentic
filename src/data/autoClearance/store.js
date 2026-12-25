// Auto Clearance setups shared by the landing page and Iris, so each always shows the other's changes.

import { useSyncExternalStore } from 'react';
import { conditionText, findItem, withThreshold } from './engine';
import { CLUSTERS, CONFIGS, CURRENCIES, EVAL_DATE, RECORDS, SLOW_CLASSES } from './seed';

// About 5s at full highlight, then the row's CSS animation fades it out.
const HIGHLIGHT_MS = 6500;
let highlightTimer = null;
// A setup created or changed in Iris that the user has not yet seen on the page.
let unseenId = null;

let state = {
  configs: CONFIGS,
  records: RECORDS,
  slowClasses: SLOW_CLASSES,
  currencies: CURRENCIES,
  proposals: [],
  filters: { clusters: [...CLUSTERS], divisions: [] },
  selectedId: CONFIGS[0].id,
  highlightId: null,
  focusRequest: null,
  dataHealthy: true,
};
const listeners = new Set();

function emit(patch) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const getClearanceState = () => state;
export const useClearanceStore = () => useSyncExternalStore(subscribe, getClearanceState);

const patchConfig = (id, update) => emit({ configs: state.configs.map((c) => (c.id === id ? update(c) : c)) });
const patchProposal = (id, patch) => emit({ proposals: state.proposals.map((p) => (p.id === id ? { ...p, ...patch } : p)) });

/** Every rule change is a new version on top; the one it replaces is kept and never edited. */
function publishVersion(configId, groups, { user, summary }) {
  patchConfig(configId, (c) => ({
    ...c,
    groups,
    version: c.version + 1,
    summary,
    modifiedBy: user.name,
    modifiedOn: EVAL_DATE,
    versions: [{ version: c.version, groups: c.groups, summary: c.summary ?? null, savedBy: c.modifiedBy, savedOn: c.modifiedOn }, ...c.versions],
  }));
  unseenId = configId;
  return state.configs.find((c) => c.id === configId).version;
}

const isAdmin = (user) => user?.role === 'Administrator';
const nextId = (prefix, taken) => `${prefix}-${Math.max(...taken.map((id) => Number(id.split('-')[1])), 0) + 1}`;

export const clearanceActions = {
  setFilters: (filters) => emit({ filters }),
  select: (selectedId) => emit({ selectedId }),
  setDataHealthy: (dataHealthy) => emit({ dataHealthy }),

  createConfig(fields, user) {
    const config = {
      ...fields,
      id: nextId('AC', state.configs.map((c) => c.id)),
      version: 1,
      versions: [],
      createdBy: user.name,
      createdOn: EVAL_DATE,
      modifiedBy: null,
      modifiedOn: null,
    };
    emit({ configs: [config, ...state.configs] });
    unseenId = config.id;
    return config;
  },

  deleteConfig(id) {
    const configs = state.configs.filter((c) => c.id !== id);
    emit({ configs, selectedId: state.selectedId === id ? configs[0].id : state.selectedId });
    if (unseenId === id) unseenId = null;
  },

  /**
   * Applies a replayed change. An admin publishes it as the next version; anyone else queues it
   * for one. Returns null when it may not go ahead (no replay, or a data issue is open).
   */
  proposeChange({ item, replay }, user) {
    if (!replay || !state.dataHealthy) return null;
    const { condition } = item.blocking;
    const proposal = {
      id: nextId('CH', state.proposals.map((p) => p.id)),
      configId: item.config.id,
      baseVersion: item.config.version,
      itemId: item.id,
      target: item.blocking,
      value: replay.value,
      replay,
      summary: `${conditionText(condition)} → ${conditionText({ ...condition, min: replay.value }).split(' is ')[1]}`,
      proposedBy: user.name,
      status: 'pending',
    };
    emit({ proposals: [...state.proposals, proposal] });
    return isAdmin(user) ? clearanceActions.approve(proposal.id, user) : proposal;
  },

  approve(id, user) {
    const proposal = state.proposals.find((p) => p.id === id);
    const config = state.configs.find((c) => c.id === proposal?.configId);
    if (!isAdmin(user) || !state.dataHealthy || proposal?.status !== 'pending' || !config) return null;
    // The replay was run against one version of the rule, so it can't vouch for another.
    if (config.version !== proposal.baseVersion) {
      patchProposal(id, { status: 'outdated' });
      return null;
    }
    const version = publishVersion(config.id, withThreshold(config, proposal.target, proposal.value).groups, { user, summary: proposal.summary });
    patchProposal(id, { status: 'applied', version });
    return state.proposals.find((p) => p.id === id);
  },

  reject: (id) => patchProposal(id, { status: 'rejected' }),

  /** Brings an earlier rule back as a new version, so the history stays complete. */
  restore(configId, version, user) {
    const config = state.configs.find((c) => c.id === configId);
    const target = config?.versions.find((v) => v.version === version);
    if (!target || !isAdmin(user)) return null;
    return publishVersion(configId, target.groups, { user, summary: `Restored from v${version}` });
  },

  /**
   * Widens a rule to watch one more class, as a new version (used by UC16 Extend Clearance Rule
   * for an excluded class). Once covered, the opportunity scan stops flagging the class.
   */
  extendRuleClass(configId, className, user) {
    const config = state.configs.find((c) => c.id === configId);
    if (!config || config.classes.includes(className)) return config ?? null;
    patchConfig(configId, (c) => ({
      ...c,
      classes: [...c.classes, className],
      version: c.version + 1,
      summary: `Added ${className} to the watched classes`,
      modifiedBy: user?.name ?? c.modifiedBy,
      modifiedOn: EVAL_DATE,
      versions: [{ version: c.version, groups: c.groups, summary: c.summary ?? null, savedBy: c.modifiedBy, savedOn: c.modifiedOn }, ...c.versions],
    }));
    unseenId = configId;
    return state.configs.find((c) => c.id === configId);
  },

  /** Shows a setup on the landing page, selected and highlighted, widening the filters if they hide it. */
  focusConfig(id) {
    const config = state.configs.find((c) => c.id === id);
    if (!config) return;
    unseenId = null;
    const { clusters, divisions } = state.filters;
    const include = (values, value) => (!values.length || values.includes(value) ? values : [...values, value]);
    clearTimeout(highlightTimer);
    emit({
      filters: { clusters: include(clusters, config.cluster), divisions: include(divisions, config.division) },
      selectedId: id,
      highlightId: id,
      focusRequest: { id, at: Date.now() },
    });
    highlightTimer = setTimeout(() => emit({ highlightId: null }), HIGHLIGHT_MS);
  },

  revealUnseen: () => unseenId && clearanceActions.focusConfig(unseenId),
};

export const pendingProposals = (s = state) => s.proposals.filter((p) => p.status === 'pending');
export const itemNow = (id) => findItem(state, id);
