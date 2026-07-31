// The replay fold: state stores FACTS ONLY (revisions + sessions); every derived number —
// asked step, streak, XP, camps, behind/recovery — is recomputed here from scratch.
// Pure and deterministic: same (goal, sessions, nowMs) -> same result, on server and browser.

import { dayIndex, todayIndex, weekOf } from './dates.mjs';
import {
  stepsTotal, effectiveTarget, stepsByWeek, schemeN,
  solveDate, solveIncrement, expectedStep, daysToSummit,
} from './solver.mjs';

export function planOf(rev) {
  return {
    startIdx: dayIndex(rev.startYmd),
    goalIdx: dayIndex(rev.goalYmd),
    B: rev.baseline,
    G: rev.goalAmount,
    X: rev.increment,
    scheme: rev.scheme,
    spw: rev.spw,
    S: stepsTotal(rev.baseline, rev.goalAmount, rev.increment),
  };
}

// The step currently being asked. Weekly gate `min(j_sched, a+1, S)`: the calendar unlocks
// at most one new step per week, but the ramp never advances past an unconquered step —
// a missed week's bump WAITS for the hit (pressure surfaces via the behind card only).
function askedStep(plan, rt, tIdx) {
  if (plan.scheme.type === 'weekly') {
    const sched = stepsByWeek(weekOf(tIdx, plan.startIdx), plan.scheme.plateauEvery || 0);
    return Math.min(sched, rt.a + 1, plan.S);
  }
  return Math.min(plan.S, Math.floor(rt.h / schemeN(plan.scheme)));
}

const XP_PER_HIT = 25;
const XP_PER_CAMP = 150;
const XP_SUMMIT = 500;

// Cumulative XP needed to hold level L.
export function xpThreshold(L) {
  return 50 * L * (L + 1);
}

export function levelForXp(xp) {
  let level = Math.max(0, Math.floor((-1 + Math.sqrt(1 + xp / 12.5)) / 2));
  while (xpThreshold(level + 1) <= xp) level++;
  while (level > 0 && xpThreshold(level) > xp) level--;
  return level;
}

export function allowedGapDays(spw) {
  return Math.ceil(7 / spw);
}

// goal: { id, camps:[{id,name,seconds}], revisions:[rev...] }
// sessions: the FULL state sessions array (filtered by goalId here)
// -> every derived stat the UI and API need.
export function replay(goal, sessions, nowMs) {
  const revs = [...goal.revisions].sort((x, y) => x.createdAtMs - y.createdAtMs);
  const sess = sessions
    .filter((s) => s.goalId === goal.id)
    .sort((x, y) => x.loggedAtMs - y.loggedAtMs);
  const today = todayIndex(nowMs);

  let ri = 0;
  let rt = { h: 0, a: -1 }; // per-revision runtime: total hits, highest step hit
  let provenTarget = null;  // highest target ever hit — carried ACROSS revisions
  let xp = 0;
  let complete = false;
  let summitAtMs = null;
  const conquered = new Map(); // campId -> loggedAtMs of the conquering session
  const outcomes = [];         // per-session results, in order (API diffs celebrations from these)

  for (const s of sess) {
    while (ri + 1 < revs.length && revs[ri + 1].createdAtMs <= s.loggedAtMs) {
      ri++;
      rt = { h: 0, a: -1 }; // fresh ladder; first ask is the new baseline (confidence re-hit)
      complete = false;     // a post-summit edit re-opens the climb toward its new peak
      summitAtMs = null;
    }
    const plan = planOf(revs[ri]);
    const outcome = { id: s.id, hit: false, step: null, targetSec: null, newCamps: [], summit: false };

    if (!complete) {
      const j = askedStep(plan, rt, dayIndex(s.ymd));
      const target = effectiveTarget(plan.B, plan.G, plan.X, j);
      outcome.step = j;
      outcome.targetSec = target;
      if (s.seconds >= target) {
        outcome.hit = true;
        rt.h += 1;
        rt.a = Math.max(rt.a, j);
        provenTarget = provenTarget == null ? target : Math.max(provenTarget, target);
        for (const c of goal.camps) {
          if (!conquered.has(c.id) && provenTarget >= c.seconds) {
            conquered.set(c.id, s.loggedAtMs);
            outcome.newCamps.push(c.id);
          }
        }
        if (j === plan.S) {
          complete = true;
          summitAtMs = s.loggedAtMs;
          outcome.summit = true;
        }
      }
    }
    xp += Math.floor(s.seconds / 60)
      + (outcome.hit ? XP_PER_HIT : 0)
      + XP_PER_CAMP * outcome.newCamps.length
      + (outcome.summit ? XP_SUMMIT : 0);
    outcomes.push(outcome);
  }

  // Revisions created after the last session still swap the ladder.
  while (ri + 1 < revs.length) {
    ri++;
    rt = { h: 0, a: -1 };
    complete = false;
    summitAtMs = null;
  }

  const plan = planOf(revs[ri]);
  const j = complete ? plan.S : askedStep(plan, rt, today);
  const currentTarget = complete ? plan.G : effectiveTarget(plan.B, plan.G, plan.X, j);

  // Altitude space: the mountain's foot is the ORIGINAL baseline, the peak the CURRENT goal.
  // provenTarget (max across revisions) positions the climber -> re-plans never slide it down.
  const foot = planOf(revs[0]).B;
  const peak = plan.G;
  const denom = Math.max(1, peak - foot);
  const altitudeOf = (sec) => Math.max(0, Math.min(1, (sec - foot) / denom));
  const climbFraction = complete ? 1 : provenTarget == null ? 0 : altitudeOf(provenTarget);

  // Streak: chain of session-days; a day extends the chain iff the gap since the previous
  // session-day is within the allowance derived from cadence. Any session protects it.
  const gap = allowedGapDays(plan.spw);
  const days = [...new Set(sess.map((s) => dayIndex(s.ymd)))].sort((x, y) => x - y);
  let chain = 0;
  let best = 0;
  let prevDay = null;
  for (const d of days) {
    chain = prevDay == null || d - prevDay <= gap ? chain + 1 : 1;
    best = Math.max(best, chain);
    prevDay = d;
  }
  const lastDay = prevDay;
  const streakCurrent = lastDay != null && today - lastDay <= gap ? chain : 0;
  const streak = {
    current: streakCurrent,
    best,
    lastDayIdx: lastDay,
    allowedGapDays: gap,
    atRisk: streakCurrent > 0 && today - lastDay === gap,
    todayDone: lastDay === today,
  };

  const level = levelForXp(xp);
  const xpStats = {
    total: xp,
    level,
    intoLevel: xp - xpThreshold(level),
    forNext: xpThreshold(level + 1) - xpThreshold(level),
  };

  // Behind-schedule detection + the two recovery options (same solver, re-anchored at today
  // with the highest PROVEN target as the new baseline).
  let behind = null;
  if (!complete) {
    const exp = expectedStep(plan, today);
    if (j < exp || today > plan.goalIdx) {
      const Bp = provenTarget == null ? plan.B : provenTarget;
      behind = {
        deficitSteps: Math.max(0, exp - j),
        pastDue: today > plan.goalIdx,
        baselineSec: Bp,
        keepDate: solveIncrement(Bp, plan.G, plan.goalIdx, plan.scheme, plan.spw, today),
        keepIncrementDateIdx: solveDate(Bp, plan.G, plan.X, plan.scheme, plan.spw, today),
      };
    }
  }

  // Trail markers: one per ladder step of the current revision, placed in altitude space.
  const markers = [];
  for (let k = 0; k <= plan.S; k++) {
    const sec = effectiveTarget(plan.B, plan.G, plan.X, k);
    markers.push({
      step: k,
      seconds: sec,
      altitude: altitudeOf(sec),
      proven: complete || (provenTarget != null && provenTarget >= sec),
    });
  }

  const camps = goal.camps
    .slice()
    .sort((x, y) => x.seconds - y.seconds)
    .map((c) => ({
      ...c,
      altitude: altitudeOf(c.seconds),
      conqueredAtMs: conquered.get(c.id) ?? null,
    }));

  return {
    revision: revs[ri],
    revisionIndex: ri,
    plan,
    S: plan.S,
    step: j,
    achievedStep: rt.a,
    hits: rt.h,
    complete,
    summitAtMs,
    currentTargetSec: currentTarget,
    provenTargetSec: provenTarget,
    footSec: foot,
    peakSec: peak,
    climbFraction,
    markers,
    camps,
    streak,
    xp: xpStats,
    behind,
    projectedFinishIdx: complete ? null : plan.startIdx + daysToSummit(plan.S, plan.scheme, plan.spw),
    sessionCount: sess.length,
    totalMinutes: sess.reduce((acc, s) => acc + Math.floor(s.seconds / 60), 0),
    outcomes,
    todayIdx: today,
  };
}
