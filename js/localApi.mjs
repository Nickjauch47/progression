// Standalone transport: the same 8 operations the server API offers, executed right here
// against localStorage. Runs shared/engine.mjs — the identical rules module the server
// runs — so offline mode can never disagree with LAN mode.

import * as engine from '../shared/engine.mjs';
import { todayIndex } from '../shared/dates.mjs';
import { STANDALONE_TEST } from './mode.mjs';

const KEY = 'progression.state.v1';
const BACKUP_PREFIX = 'progression.backup.'; // + YYYY-MM-DD, latest write of that day
const BACKUP_KEEP = 10;

// e2e-only deterministic clock (the deployed build has STANDALONE_TEST=false, so this
// entire hook is dead code in prod — mirrors the server's PROGRESSION_TEST gate).
let testNowMs = null;
if (STANDALONE_TEST && typeof window !== 'undefined') {
  window.__progressionSetNow = (ms) => { testNowMs = ms; };
}
const nowMs = () => (STANDALONE_TEST && testNowMs != null ? testNowMs : Date.now());

// Storage-truth law (same as the server's file law): MISSING key means fresh empty
// state; an unparseable or wrong-shape value throws a FATAL error and refuses to boot —
// never silently start empty over the player's mountains. The raw value rides on the
// error so the boot screen can offer it for rescue.
let state = null;

function load() {
  if (state) return state;
  const raw = localStorage.getItem(KEY);
  if (raw == null) {
    state = engine.emptyState();
    return state;
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }
  if (!engine.isStateShape(parsed)) {
    throw Object.assign(new Error('saved data exists but is not readable'), { fatal: true, raw });
  }
  state = parsed;
  return state;
}

function save() {
  const serialized = engine.stringifyState(state);
  const ymd = new Date(nowMs()).toISOString().slice(0, 10);
  try {
    // daily rolling backup BEFORE the main write: a bad day never eats older days
    localStorage.setItem(BACKUP_PREFIX + ymd, serialized);
    const backups = Object.keys(localStorage).filter((k) => k.startsWith(BACKUP_PREFIX)).sort();
    for (const k of backups.slice(0, Math.max(0, backups.length - BACKUP_KEEP))) {
      localStorage.removeItem(k);
    }
    localStorage.setItem(KEY, serialized);
  } catch (err) {
    // quota/private-mode failure: the op already applied in memory — surface loudly
    throw Object.assign(new Error('could not save to this device’s storage'), { status: 507, cause: err });
  }
}

const envelope = (payload) => ({
  ...payload,
  serverNow: nowMs(),
  todayIdx: todayIndex(nowMs()),
});

// Engine errors carry .statusCode; net.mjs callers expect .status (HTTP parity).
function run(op) {
  const s = load();
  let result;
  try {
    result = op(s, nowMs());
  } catch (err) {
    if (Number.isInteger(err?.statusCode)) {
      throw Object.assign(new Error(err.message), { status: err.statusCode });
    }
    throw err;
  }
  save();
  return envelope({ state: engine.viewState(s, nowMs()), ...result });
}

export const localApi = {
  async getState() {
    return envelope({ state: engine.viewState(load(), nowMs()) });
  },
  async createGoal(payload) { return run((s, now) => engine.createGoal(s, payload, now)); },
  async patchGoal(goalId, patch) { return run((s, now) => engine.patchGoal(s, goalId, patch, now)); },
  async logSession(goalId, body) { return run((s, now) => engine.logSession(s, goalId, body, now)); },
  async replan(goalId, body) { return run((s, now) => engine.replan(s, goalId, body, now)); },
  async timerStart(goalId) { return run((s, now) => engine.timerStart(s, goalId, now)); },
  async timerCancel() { return run((s) => engine.timerCancel(s)); },
  async setSettings(body) { return run((s) => engine.setSettings(s, body)); },

  // Import: full replace with a pasted facts file. Validates before touching anything,
  // and whatever was stored before — even an unreadable value — survives verbatim under
  // the pre-import key. Works from the corrupt-data rescue screen too (never load()s).
  async importState(text) {
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw Object.assign(new Error('that is not valid JSON'), { status: 400 });
    }
    if (!engine.isStateShape(parsed)) {
      throw Object.assign(new Error('that JSON is not a Progression backup (missing goals/sessions/settings)'), { status: 400 });
    }
    const previous = localStorage.getItem(KEY);
    state = parsed;
    try {
      if (previous != null) localStorage.setItem(`${BACKUP_PREFIX}pre-import`, previous);
      localStorage.setItem(KEY, engine.stringifyState(state));
    } catch (err) {
      throw Object.assign(new Error('could not save to this device’s storage'), { status: 507, cause: err });
    }
    return envelope({ state: engine.viewState(state, nowMs()) });
  },
};
