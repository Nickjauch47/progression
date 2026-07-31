// The game-rules engine: every state mutation the app can perform, as pure-ish ops on a
// facts state object (mutated in place; the CALLER persists). Isomorphic — the server API
// (server/api.mjs) and the standalone phone build (public/js/localApi.mjs) both run THIS
// file, so LAN mode and offline mode can never disagree on the rules.
//
// Ops throw Error objects tagged with .statusCode (400/404/409) BEFORE mutating anything;
// a caught engine error never leaves a half-applied state.

import { replay } from './progress.mjs';
import { todayIndex, ymdFromIndex, dayIndex } from './dates.mjs';
import {
  SCHEMA_VERSION, emptyState, validateGoalPayload, validateSessionPayload, validateScheme,
  BOUNDS, GOAL_COLORS,
} from './schema.mjs';

const err = (statusCode, message) => Object.assign(new Error(message), { statusCode });

const id = (prefix) => `${prefix}_${globalThis.crypto.randomUUID().slice(0, 8)}`;

const findGoal = (state, goalId) => state.goals.find((g) => g.id === goalId);

const mustFindGoal = (state, goalId) => {
  const goal = findGoal(state, goalId);
  if (!goal) throw err(404, 'no such goal');
  return goal;
};

export function viewState(state, now) {
  return {
    settings: state.settings,
    activeTimer: state.activeTimer,
    sessions: state.sessions,
    goals: state.goals.map((g) => ({ ...g, derived: replay(g, state.sessions, now) })),
  };
}

// Diff two replays of the same goal into celebration events for the just-logged session.
function eventsFor(before, after) {
  const events = [];
  const outcome = after.outcomes[after.outcomes.length - 1];
  if (outcome.hit) events.push({ type: 'hit', targetSec: outcome.targetSec });
  if (after.step > before.step && !outcome.summit) {
    events.push({ type: 'step-up', step: after.step, newTargetSec: after.currentTargetSec });
  }
  for (const campId of outcome.newCamps) {
    const camp = after.camps.find((c) => c.id === campId);
    events.push({ type: 'camp', campId, name: camp?.name ?? 'Camp', seconds: camp?.seconds });
  }
  if (outcome.summit) events.push({ type: 'summit' });
  if (after.xp.level > before.xp.level) events.push({ type: 'xp-level', level: after.xp.level });
  if (after.streak.current > before.streak.current) {
    events.push({ type: 'streak', count: after.streak.current });
  }
  return events;
}

export function createGoal(state, body, now) {
  const errors = validateGoalPayload(body);
  if (errors.length) throw err(400, errors.join('; '));
  const goal = {
    id: id('g'),
    name: body.name.trim(),
    emoji: typeof body.emoji === 'string' ? body.emoji.slice(0, 8) : '',
    seed: typeof body.seed === 'string' && body.seed ? body.seed.slice(0, 40) : undefined,
    color: body.color,
    createdAtMs: now,
    archivedAt: null,
    camps: (body.camps ?? []).map((c) => ({
      id: id('c'),
      name: typeof c.name === 'string' && c.name.trim() ? c.name.trim().slice(0, 30) : 'Camp',
      seconds: c.seconds,
    })),
    revisions: [{
      id: id('p'),
      createdAtMs: now,
      reason: 'initial',
      startYmd: body.startYmd,
      goalYmd: body.plan.goalYmd,
      baseline: body.plan.baseline,
      goalAmount: body.plan.goalAmount,
      increment: body.plan.increment ?? 0,
      scheme: body.plan.scheme,
      spw: body.spw,
    }],
  };
  state.goals.push(goal);
  return { goalId: goal.id };
}

export function patchGoal(state, goalId, body, now) {
  const goal = mustFindGoal(state, goalId);
  if (typeof body.color === 'string' && !GOAL_COLORS.includes(body.color)) {
    throw err(400, 'color must be one of the brand colors');
  }
  if (typeof body.name === 'string' && body.name.trim()) goal.name = body.name.trim().slice(0, 40);
  if (typeof body.emoji === 'string') goal.emoji = body.emoji.slice(0, 8);
  if (typeof body.color === 'string') goal.color = body.color;
  if (body.archived === true) goal.archivedAt = now;
  if (body.archived === false) goal.archivedAt = null;
  return {};
}

export function logSession(state, goalId, body, now) {
  const goal = mustFindGoal(state, goalId);
  const errors = validateSessionPayload(body);
  if (errors.length) throw err(400, errors.join('; '));

  let seconds;
  if (body.source === 'timer') {
    const t = state.activeTimer;
    if (!t || t.goalId !== goal.id) throw err(409, 'no running timer for this goal');
    // clamp: never negative (clock moved), never more than a day (forgotten timer)
    seconds = Math.min(24 * 3600, Math.max(0, Math.round((now - t.startedAtMs) / 1000)));
    state.activeTimer = null;
    if (seconds < 60) {
      // an accidental start/stop: discard rather than log a zero-minute session
      return { discarded: true, events: [] };
    }
  } else {
    seconds = Math.round(body.seconds);
  }

  const before = replay(goal, state.sessions, now);
  const session = {
    id: id('s'),
    goalId: goal.id,
    ymd: ymdFromIndex(todayIndex(now)),
    seconds,
    source: body.source,
    loggedAtMs: now,
  };
  state.sessions.push(session);
  const after = replay(goal, state.sessions, now);
  return { session, events: eventsFor(before, after) };
}

export function replan(state, goalId, body, now) {
  const goal = mustFindGoal(state, goalId);
  const r = replay(goal, state.sessions, now);
  const rev = r.revision;
  const today = todayIndex(now);
  let next;

  if (body.choice === 'keep-date' || body.choice === 'keep-increment') {
    if (!r.behind) throw err(409, 'not behind schedule');
    const Bp = r.behind.baselineSec;
    if (body.choice === 'keep-date') {
      if (!r.behind.keepDate.feasible) throw err(409, 'goal date no longer reachable');
      next = {
        baseline: Bp,
        goalAmount: r.plan.G,
        increment: r.behind.keepDate.X,
        goalYmd: rev.goalYmd,
        reason: 'recovery-keep-date',
      };
    } else {
      next = {
        baseline: Bp,
        goalAmount: r.plan.G,
        increment: rev.increment,
        goalYmd: ymdFromIndex(r.behind.keepIncrementDateIdx),
        reason: 'recovery-keep-increment',
      };
    }
    next.scheme = rev.scheme;
    next.spw = rev.spw;
  } else if (body.plan && typeof body.plan === 'object') {
    // manual re-edit from the sliders: baseline stays at the proven level
    const p = body.plan;
    const scheme = p.scheme ?? rev.scheme;
    const schemeErrors = [];
    validateScheme(scheme, schemeErrors);
    const Bp = r.provenTargetSec ?? rev.baseline;
    if (schemeErrors.length) throw err(400, schemeErrors.join('; '));
    if (!Number.isFinite(p.goalAmount) || p.goalAmount < Bp) {
      throw err(400, 'goal amount must be at least the proven baseline');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.goalYmd ?? '')) throw err(400, 'goalYmd required');
    if (p.goalAmount > Bp && (!Number.isFinite(p.increment) || p.increment <= 0)) {
      throw err(400, 'increment required');
    }
    // same bounds as creation — an unvalidated edit could persist a plan with
    // millions of steps and wedge every replay after it
    if (p.goalAmount > 24 * 3600) throw err(400, 'goal amount over 24 hours');
    if (p.goalAmount > Bp) {
      if (p.increment < BOUNDS.minIncrementSec) throw err(400, 'increment too small');
      if ((p.goalAmount - Bp) / p.increment > BOUNDS.maxSteps) throw err(400, 'increment too tiny (too many steps)');
    }
    if (dayIndex(p.goalYmd) - today > 3660) throw err(400, 'goal date too far out');
    next = {
      baseline: Bp,
      goalAmount: p.goalAmount,
      increment: p.increment ?? 0,
      goalYmd: p.goalYmd,
      scheme,
      spw: Number.isInteger(p.spw) && p.spw >= 1 && p.spw <= 7 ? p.spw : rev.spw,
      reason: 'edit',
    };
  } else {
    throw err(400, 'choice or plan required');
  }

  goal.revisions.push({
    id: id('p'),
    createdAtMs: now,
    startYmd: ymdFromIndex(today),
    ...next,
  });
  return {};
}

export function timerStart(state, goalId, now) {
  const goal = mustFindGoal(state, goalId);
  if (state.activeTimer) throw err(409, 'a timer is already running');
  state.activeTimer = { goalId: goal.id, startedAtMs: now };
  return {};
}

export function timerCancel(state) {
  state.activeTimer = null;
  return {};
}

export function setSettings(state, body) {
  if (typeof body.soundOn === 'boolean') state.settings.soundOn = body.soundOn;
  return {};
}

// ---- persistence-shape helpers (shared by server store, standalone storage, export UI) ----

// The minimal "is this a Progression facts file" gate. Deliberately loose beyond the
// spine: replay tolerates unknown extra keys, and refusing valid-but-newer files would
// hurt more than it protects.
export function isStateShape(s) {
  return !!s && typeof s === 'object' && Array.isArray(s.goals) && Array.isArray(s.sessions)
    && !!s.settings && typeof s.settings === 'object';
}

// Sorted keys + 2-space indent + trailing newline: stays legible in git/hand edits.
export function stringifyState(state) {
  const sortKeys = (_k, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.keys(v).sort().map((key) => [key, v[key]]))
      : v;
  return `${JSON.stringify(state, sortKeys, 2)}\n`;
}

// A facts object from a viewState (drops per-goal derived) — what Export writes.
export function factsFromView(view) {
  return {
    schemaVersion: SCHEMA_VERSION,
    settings: view.settings,
    activeTimer: view.activeTimer,
    goals: view.goals.map(({ derived, ...g }) => g),
    sessions: view.sessions,
  };
}

export { emptyState };
