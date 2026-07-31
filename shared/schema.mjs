// State shape, creation-payload validation, and bounds (docs/design-solver.md §1).
// Facts only — see shared/progress.mjs for everything derived.

export const SCHEMA_VERSION = 1;

export const BOUNDS = {
  minBaselineSec: 60,
  minIncrementSec: 30,
  maxSteps: 5000,
  maxCamps: 8,
  maxNameLen: 40,
  spw: [1, 7],
  everyN: [2, 30],
  plateauEvery: [0, 8],
};

export const GOAL_COLORS = ['#7B2BF6', '#0118AC', '#38CC73', '#F5B833', '#F60019'];

export function emptyState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    settings: { soundOn: true },
    activeTimer: null,
    goals: [],
    sessions: [],
  };
}

function isYmd(v) {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
}

export function validateScheme(scheme, errors) {
  if (!scheme || typeof scheme !== 'object') return errors.push('scheme required');
  if (scheme.type === 'perSession') return;
  if (scheme.type === 'everyN') {
    if (!Number.isInteger(scheme.n) || scheme.n < BOUNDS.everyN[0] || scheme.n > BOUNDS.everyN[1]) {
      errors.push(`everyN n must be an integer in [${BOUNDS.everyN}]`);
    }
    return;
  }
  if (scheme.type === 'weekly') {
    const k = scheme.plateauEvery ?? 0;
    if (!Number.isInteger(k) || k < BOUNDS.plateauEvery[0] || k > BOUNDS.plateauEvery[1]) {
      errors.push(`weekly plateauEvery must be an integer in [${BOUNDS.plateauEvery}]`);
    }
    return;
  }
  errors.push(`unknown scheme type: ${scheme?.type}`);
}

// Validates a goal-creation payload:
// { name, color, emoji?, spw, startYmd, plan: {baseline, goalAmount, increment, goalYmd, scheme},
//   camps: [{name?, seconds}] }
export function validateGoalPayload(p) {
  const errors = [];
  if (!p || typeof p !== 'object') return ['payload required'];
  if (typeof p.name !== 'string' || !p.name.trim()) errors.push('name required');
  else if (p.name.length > BOUNDS.maxNameLen) errors.push('name too long');
  if (!GOAL_COLORS.includes(p.color)) errors.push('color must be one of the brand colors');
  if (!Number.isInteger(p.spw) || p.spw < BOUNDS.spw[0] || p.spw > BOUNDS.spw[1]) {
    errors.push('sessionsPerWeek must be an integer 1..7');
  }
  if (!isYmd(p.startYmd)) errors.push('startYmd must be YYYY-MM-DD');

  const plan = p.plan;
  if (!plan || typeof plan !== 'object') {
    errors.push('plan required');
    return errors;
  }
  const { baseline, goalAmount, increment } = plan;
  if (!Number.isFinite(baseline) || baseline < BOUNDS.minBaselineSec) {
    errors.push('baseline must be at least 1 minute');
  }
  if (!Number.isFinite(goalAmount) || goalAmount < baseline) {
    errors.push('goal amount must be at least the baseline');
  }
  if (goalAmount > 24 * 3600) errors.push('goal amount over 24 hours');
  if (goalAmount > baseline) {
    if (!Number.isFinite(increment) || increment <= 0) errors.push('increment required');
    else if ((goalAmount - baseline) / increment > BOUNDS.maxSteps) errors.push('increment too tiny (too many steps)');
  }
  if (!isYmd(plan.goalYmd)) errors.push('goalYmd must be YYYY-MM-DD');
  validateScheme(plan.scheme, errors);

  const camps = p.camps ?? [];
  if (!Array.isArray(camps) || camps.length > BOUNDS.maxCamps) {
    errors.push(`at most ${BOUNDS.maxCamps} camps`);
  } else {
    const seen = new Set();
    for (const c of camps) {
      if (!Number.isFinite(c?.seconds) || c.seconds <= baseline || c.seconds >= goalAmount) {
        errors.push('each camp must sit strictly between baseline and goal');
        break;
      }
      if (seen.has(c.seconds)) {
        errors.push('camp altitudes must be unique');
        break;
      }
      seen.add(c.seconds);
    }
  }
  return errors;
}

export function validateSessionPayload(p) {
  const errors = [];
  if (!p || typeof p !== 'object') return ['payload required'];
  if (p.source !== 'timer' && p.source !== 'manual') errors.push("source must be 'timer' or 'manual'");
  if (p.source === 'manual') {
    if (!Number.isFinite(p.seconds) || p.seconds < 60 || p.seconds > 24 * 3600) {
      errors.push('seconds must be between 1 minute and 24 hours');
    }
  }
  return errors;
}
