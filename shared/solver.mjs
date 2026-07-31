// The three-way solver + ramp ladder. Pure functions; docs/design-solver.md is the oracle.
//
// Unified ladder: S = ceil((G-B)/X) bumps; steps 0..S have targets B, B+X, ..., G.
// Step 0 asks the baseline itself (a confidence hit); the summit completes on a hit at step S.
// Schemes differ only in what advances the asked step:
//   perSession — every hit;  everyN — floor(hits/N);  weekly — calendar-scheduled with
//   optional plateau weeks (hold weeks inserted after every `plateauEvery` bump-weeks).
//
// Float-exactness: all products/sums here are integers < 2^40 (exact in float64);
// (G-B)/S' is IEEE correctly-rounded and round-trips through ceil((G-B)/X) because X is the
// exact stored quotient. Integer ceils use intCeilDiv (pure integer ops), never Math.ceil(a/b).

export function intCeilDiv(p, q) {
  return Math.floor((p + q - 1) / q);
}

export function schemeN(scheme) {
  return scheme.type === 'everyN' ? scheme.n : 1;
}

// Number of bumps from baseline B to goal G at increment X (0 when G <= B).
// The 1e-9 slack absorbs IEEE round-down of solver-produced quotients X = (G-B)/S:
// without it, ceil((G-B)/fl(X)) can land at S+1 and break exact date round-trips.
// A user-chosen X within 1e-9 relative of (G-B)/k semantically IS k steps.
export function stepsTotal(B, G, X) {
  if (G <= B) return 0;
  return Math.max(1, Math.ceil((G - B) / X - 1e-9));
}

// Exact ladder target for step j — computed directly from j (never accumulated += X,
// so no float drift); the final partial bump clamps to exactly G.
export function targetAtStep(B, G, X, j) {
  const S = stepsTotal(B, G, X);
  return j >= S ? G : B + j * X;
}

// The target Nick actually sees and must hit: whole-minute rounded (quantum 60 s),
// summit exactly G. Deviation from the exact ladder is <= quantum/2 and non-accumulating.
export function effectiveTarget(B, G, X, j, quantum = 60) {
  const S = stepsTotal(B, G, X);
  if (j >= S) return G;
  return Math.round((B + j * X) / quantum) * quantum;
}

// ---- weekly plateau math (exact inverses of each other; law tested exhaustively) ----

// Steps scheduled by the start of week w with a plateau after every k bump-weeks.
export function stepsByWeek(w, k) {
  if (w <= 0) return 0;
  if (!k) return w;
  return k * Math.floor(w / (k + 1)) + Math.min(w % (k + 1), k);
}

// First week whose scheduled step count reaches S (the plateau after the final bump
// never delays the summit).
export function weeksToStep(S, k) {
  if (S <= 0) return 0;
  if (!k) return S;
  return S + Math.floor((S - 1) / k);
}

// ---- session-day scheduling (converts session-based ramps to calendar) ----

// Day offset of the s-th session (1-based), uniformly spaced at spw per week. Session 1 = day 0.
export function sessionDay(s, spw) {
  return Math.floor((7 * (s - 1)) / spw);
}

// How many sessions are scheduled in days 0..A inclusive (inverse of sessionDay).
export function sessionsByDay(A, spw) {
  return A < 0 ? 0 : intCeilDiv((A + 1) * spw, 7);
}

// ---- forward map: days from plan start to the summit hit ----

export function daysToSummit(S, scheme, spw) {
  if (S <= 0) return 0;
  if (scheme.type === 'weekly') return 7 * weeksToStep(S, scheme.plateauEvery || 0);
  // Summit is the (N*S + 1)-th hit; assuming every scheduled session hits, that session
  // lands on day floor(7*N*S/spw).
  return Math.floor((7 * schemeN(scheme) * S) / spw);
}

// ---- inverse map, DERIVED from the forward map (naive independent inverses break
// round-trips — see docs/design-solver.md §4.2). Largest S with daysToSummit(S) <= A. ----

export function maxSteps(A, scheme, spw) {
  if (A < 0) return 0;
  if (scheme.type === 'weekly') return stepsByWeek(Math.floor(A / 7), scheme.plateauEvery || 0);
  // floor(7NS/spw) <= A  <=>  S < (A+1)*spw/(7N)
  return Math.max(0, intCeilDiv((A + 1) * spw, 7 * schemeN(scheme)) - 1);
}

// ---- the three solve directions (pin one, drag one, the third solves) ----

// Projected summit day index for a plan.
export function solveDate(B, G, X, scheme, spw, startIdx) {
  return startIdx + daysToSummit(stepsTotal(B, G, X), scheme, spw);
}

// Gentlest increment that still makes date D. Exact float; re-solving the date from the
// returned X reproduces the same day bit-for-bit.
export function solveIncrement(B, G, D, scheme, spw, startIdx) {
  if (G <= B) return { feasible: true, X: null, steps: 0 };
  const S = maxSteps(D - startIdx, scheme, spw);
  if (S <= 0) {
    const X = G - B; // one giant bump — the theoretical fastest ramp
    return { feasible: false, X, steps: 1, earliest: solveDate(B, G, X, scheme, spw, startIdx) };
  }
  return { feasible: true, X: (G - B) / S, steps: S };
}

// Highest goal reachable by day D at increment X (clamped: past/today dates -> G = B).
export function solveGoal(B, X, D, scheme, spw, startIdx) {
  const S = maxSteps(D - startIdx, scheme, spw);
  return Math.max(B, B + S * X);
}

// ---- schedule expectation (drives behind-schedule detection) ----
//
// What step the plan assumed would be conquered by day t. Session schemes count only
// sessions scheduled STRICTLY BEFORE today (deliberate deviation from the oracle's
// first draft: counting today's own session flagged every on-track user as behind
// each morning before they logged). Weekly uses the current week's unlocked step —
// the week itself is the grace window.
export function expectedStep(plan, t) {
  const { startIdx, B, G, X, scheme, spw } = plan;
  const S = stepsTotal(B, G, X);
  if (scheme.type === 'weekly') {
    const w = Math.max(0, Math.floor((t - startIdx) / 7));
    return Math.min(S, stepsByWeek(w, scheme.plateauEvery || 0));
  }
  return Math.min(S, Math.floor(sessionsByDay(t - startIdx - 1, spw) / schemeN(scheme)));
}
