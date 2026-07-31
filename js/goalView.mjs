// The tall single-goal scene: mountain + Pip + HUD (target card, timer, log, streak/XP,
// recovery). Celebrations fire from server events after each log.

import { el, clearNode, dur, REDUCED_MOTION } from './ui.mjs';
import { store } from './store.mjs';
import { clock } from './clock.mjs';
import { generateMountain, renderMountainSvg } from './mountain.mjs';
import { makeClimber } from './climber.mjs';
import { skyFurniture } from './sky.mjs';
import { celebrate } from './celebrate.mjs';
import { sfx } from './sfx.mjs';
import { fmtDuration, fmtIncrement, fmtClock } from '../shared/format.mjs';
import { prettyDate } from '../shared/dates.mjs';

let current = null; // { goalId, pip, geo, timerInterval, tweenRaf }

function teardown() {
  if (!current) return;
  current.pip?.destroy();
  clearInterval(current.timerInterval);
  cancelAnimationFrame(current.tweenRaf);
  window.__pipTweening = false;
  current = null;
}

// Any failed action falls back to truth: refetch and re-render.
async function resync(goalId) {
  try {
    await store.refresh();
  } catch { /* server unreachable: keep the current view */ }
  if (location.hash.startsWith(`#/goal/${goalId}`)) {
    renderGoal(document.getElementById('app'), goalId);
  }
}

function screenPointOf(svg, geo, altitude) {
  const p = geo.pointAtAltitude(altitude);
  const rect = svg.getBoundingClientRect();
  const scale = rect.width / geo.vbw;
  // svg uses xMidYMax meet: content is bottom-anchored, horizontally centered
  const contentH = geo.vbh * scale;
  return {
    x: rect.left + p.x * scale,
    y: rect.top + rect.height - contentH + p.y * scale,
  };
}

function placePip(pipNode, geo, fraction, scale) {
  const p = geo.pointAtAltitude(fraction);
  pipNode.setAttribute('transform', `translate(${p.x}, ${p.y}) scale(${scale * (p.dx < 0 ? -1 : 1)}, ${scale})`);
}

function tweenPip(view, fromF, toF, done) {
  const { pip, geo } = view;
  if (fromF === toF) { done?.(); return; }
  const ms = dur(Math.min(2200, 700 * Math.max(1, (toF - fromF) * 12)), 120);
  const t0 = performance.now();
  pip.setWalking(true);
  window.__pipTweening = true; // store-push renders hold off until the walk lands
  const step = (ts) => {
    const t = Math.min(1, (ts - t0) / ms);
    const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; // easeInOutQuad
    placePip(pip.node, geo, fromF + (toF - fromF) * e, view.pipScale);
    if (t < 1) {
      view.tweenRaf = requestAnimationFrame(step);
    } else {
      window.__pipTweening = false;
      pip.setWalking(false);
      pip.hop();
      done?.();
    }
  };
  view.tweenRaf = requestAnimationFrame(step);
}

function timerOverlay(goal) {
  const readout = el('div', { class: 'timer-readout num', id: 'timer-readout', text: '0:00' });
  const overlay = el('div', { class: 'timer-overlay', id: 'timer-overlay' },
    el('div', { class: 'panel timer-face' },
      el('div', { class: 'timer-goalname', text: `${goal.emoji ? goal.emoji + ' ' : ''}${goal.name}` }),
      readout,
      el('div', { class: 'timer-target num', text: `target ${fmtDuration(goal.derived.currentTargetSec)}` }),
      el('div', { class: 'timer-actions' },
        el('button', { class: 'btn btn-go', id: 'btn-timer-stop', text: 'Done' }),
        el('button', { class: 'btn btn-ghost btn-small', id: 'btn-timer-cancel', text: 'Discard' }),
      ),
    ),
  );

  const update = () => {
    const t = store.state?.activeTimer;
    if (!t) return;
    const secs = Math.max(0, (clock.now() - t.startedAtMs) / 1000);
    readout.textContent = fmtClock(secs);
    const hitTarget = secs >= goal.derived.currentTargetSec;
    readout.style.color = hitTarget ? 'var(--forest-dark)' : 'var(--ink)';
  };
  update();
  current.timerInterval = setInterval(update, 250);

  const stopBtn = overlay.querySelector('#btn-timer-stop');
  stopBtn.addEventListener('click', async () => {
    if (stopBtn.disabled) return;
    stopBtn.disabled = true; // double-tap must not log two sessions
    sfx.timerDone();
    try {
      const res = await store.logSession(goal.id, { source: 'timer' });
      handleLogResult(goal.id, res);
    } catch {
      await resync(goal.id); // e.g. the other device already stopped it
    }
  });
  overlay.querySelector('#btn-timer-cancel').addEventListener('click', async () => {
    sfx.tap();
    try {
      await store.timerCancel();
      renderGoal(document.getElementById('app'), goal.id);
    } catch {
      await resync(goal.id);
    }
  });
  return overlay;
}

function logModal(goal, onClose) {
  const startMins = Math.max(5, Math.round(goal.derived.currentTargetSec / 60));
  let mins = startMins;
  const value = el('div', { class: 'stepper-value num', id: 'log-minutes', text: String(mins) });
  const setMins = (m) => {
    mins = Math.max(1, Math.min(24 * 60, m));
    value.textContent = String(mins);
  };
  const stepBtn = (label, delta, testid) => el('button', {
    class: 'btn btn-small', 'data-testid': testid, text: label,
    onclick: () => { sfx.tap(); setMins(mins + delta); },
  });

  const scrim = el('div', { class: 'modal-scrim', id: 'log-modal' },
    el('div', { class: 'panel modal' },
      el('h3', { text: 'Log a session' }),
      el('div', { class: 'muted center', text: `target ${fmtDuration(goal.derived.currentTargetSec)}` }),
      el('div', { class: 'row' },
        stepBtn('−5', -5, 'log-minus'),
        el('div', { class: 'stepper' },
          el('div', {}, value, el('span', { class: 'stepper-unit center', text: 'minutes' })),
        ),
        stepBtn('+5', 5, 'log-plus'),
      ),
      el('div', { class: 'row' },
        el('button', { class: 'btn btn-ghost', id: 'log-cancel', text: 'Never mind' }),
        el('button', { class: 'btn btn-go', id: 'log-save', text: 'Log it' }),
      ),
    ),
  );
  scrim.querySelector('#log-cancel').addEventListener('click', () => { sfx.tap(); scrim.remove(); });
  scrim.addEventListener('click', (e) => { if (e.target === scrim) scrim.remove(); });
  const saveBtn = scrim.querySelector('#log-save');
  saveBtn.addEventListener('click', async () => {
    if (saveBtn.disabled) return;
    saveBtn.disabled = true; // double-tap guard
    sfx.tap();
    try {
      const res = await store.logSession(goal.id, { source: 'manual', seconds: mins * 60 });
      scrim.remove();
      onClose?.();
      handleLogResult(goal.id, res);
    } catch {
      scrim.remove();
      await resync(goal.id);
    }
  });
  return scrim;
}

// After a session is logged: re-render the scene at the OLD fraction, tween Pip up,
// then fire celebrations from the server's events.
function handleLogResult(goalId, res) {
  // the user may have navigated away while the request was in flight
  if (!location.hash.startsWith(`#/goal/${goalId}`)) return;
  const root = document.getElementById('app');
  const oldFraction = current?.lastFraction ?? 0;
  renderGoal(root, goalId, { pipAt: oldFraction });
  const goal = store.goal(goalId);
  if (!goal || !current) return;
  const d = goal.derived;
  const events = res.events ?? [];
  const view = current;

  const celebrateAll = () => {
    const at = view.pip
      ? centerOf(view.pip.node)
      : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    const hit = events.find((e) => e.type === 'hit');
    const camp = events.find((e) => e.type === 'camp');
    const summit = events.find((e) => e.type === 'summit');
    const xpLevel = events.find((e) => e.type === 'xp-level');
    if (summit) celebrate.summit(at, goal.name);
    else if (camp) celebrate.camp(at, camp.name);
    else if (hit) celebrate.micro(at, sessionXp(res));
    if (xpLevel && !summit) setTimeout(() => celebrate.xpLevel(at, xpLevel.level), dur(1100, 200));
  };

  if (d.climbFraction > oldFraction) {
    tweenPip(view, oldFraction, d.climbFraction, celebrateAll);
    view.lastFraction = d.climbFraction;
  } else {
    if (res.discarded) return;
    celebrateAll();
  }
}

function sessionXp(res) {
  const s = res.session;
  if (!s) return 0;
  const hit = (res.events ?? []).some((e) => e.type === 'hit');
  return Math.floor(s.seconds / 60) + (hit ? 25 : 0);
}

function centerOf(node) {
  const r = node.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

function recoveryCard(goal) {
  const b = goal.derived.behind;
  const plan = goal.derived.plan;
  const keepDateLabel = b.keepDate.feasible
    ? el('span', {},
        `⚡ Keep ${prettyDate(plan.goalIdx)}`,
        el('span', { class: 'opt-big num', text: `steps become ${fmtIncrement(b.keepDate.X)}` }))
    : el('span', {},
        `⚡ Keep ${prettyDate(plan.goalIdx)}`,
        el('span', { class: 'opt-big', text: `not reachable — earliest ${prettyDate(b.keepDate.earliest)}` }));

  const card = el('div', { class: 'panel recovery-card', id: 'recovery-card' },
    el('div', { class: 'rec-title' }, `⛺ Life happened — you're ${b.pastDue ? 'past the goal date' : `${b.deficitSteps} step${b.deficitSteps === 1 ? '' : 's'} behind`}. Pick your path:`),
    el('div', { class: 'recovery-options' },
      el('button', {
        class: 'btn', id: 'btn-keep-date', disabled: b.keepDate.feasible ? null : '',
      }, keepDateLabel),
      el('button', { class: 'btn', id: 'btn-keep-increment' },
        el('span', {},
          `🗓 Keep ${fmtIncrement(plan.X)}`,
          el('span', { class: 'opt-big num', text: `peak moves to ${prettyDate(b.keepIncrementDateIdx)}` })),
      ),
    ),
  );
  let choosing = false;
  const choose = async (choice) => {
    if (choosing) return;
    choosing = true;
    sfx.tap();
    try {
      await store.replan(goal.id, { choice });
      renderGoal(document.getElementById('app'), goal.id);
      sfx.levelUp();
    } catch {
      await resync(goal.id);
    }
  };
  card.querySelector('#btn-keep-date').addEventListener('click', () => b.keepDate.feasible && choose('keep-date'));
  card.querySelector('#btn-keep-increment').addEventListener('click', () => choose('keep-increment'));
  return card;
}

export function renderGoal(root, goalId, opts = {}) {
  teardown();
  clearNode(root);
  const goal = store.goal(goalId);
  if (!goal) {
    location.hash = '#/range';
    return;
  }
  const d = goal.derived;
  const isPhone = window.innerWidth < 700;
  const geo = generateMountain({
    seed: goal.seed || goal.id,
    vbw: isPhone ? 660 : 1000,
    vbh: isPhone ? 1850 : 1400, // phone: a genuinely tall scene you scroll up through
  });

  const svg = renderMountainSvg(geo, {
    color: goal.color,
    name: goal.name,
    markers: d.markers,
    camps: d.camps,
    summited: d.complete,
    labelSize: isPhone ? 30 : 24,
  }, 'full');

  const scene = el('div', { class: 'scene' });
  scene.append(svg);
  const scroll = el('div', { class: 'goal-scroll' });
  scroll.append(scene);

  const sky = el('div', { class: 'sky-fixed' });
  sky.append(skyFurniture());
  const view = el('div', { class: 'goal-view' });
  view.append(sky, scroll);

  // ---- Pip ----
  const pipScale = isPhone ? 0.85 : 1;
  const pip = makeClimber(goal.color, pipScale);
  svg.querySelector('.climber-anchor').append(pip.node);
  const startFraction = opts.pipAt ?? d.climbFraction;
  placePip(pip.node, geo, startFraction, pipScale);

  current = { goalId, pip, geo, svg, pipScale, lastFraction: d.climbFraction, timerInterval: null, tweenRaf: 0 };

  // ---- HUD top ----
  const streak = d.streak;
  view.append(el('div', { class: 'hud-top' },
    el('button', { class: 'btn btn-small', id: 'btn-home', text: '← Range', onclick: () => { sfx.whoosh(); location.hash = '#/range'; } }),
    el('div', { style: 'display:flex; gap:8px; flex-wrap:wrap; justify-content:flex-end;' },
      el('div', { class: 'chip', id: 'streak-chip', title: streak.atRisk ? 'Streak at risk — log today!' : '' },
        el('span', { class: 'flame', text: '\u{1F525}' }),
        el('span', { class: 'num', id: 'streak-count', text: String(streak.current) }),
        streak.atRisk ? el('span', { text: '!' }) : null,
      ),
      el('div', { class: 'chip num', id: 'level-chip', text: `Lv ${d.xp.level}` }),
    ),
  ));

  // ---- HUD bottom ----
  const hud = el('div', { class: 'hud-bottom' });

  if (d.behind && !d.complete) hud.append(recoveryCard(goal));

  const xpFrac = Math.min(1, d.xp.intoLevel / d.xp.forNext);
  const targetCard = el('div', { class: 'panel target-card', id: 'target-card' },
    el('div', {},
      el('div', { class: 'target-label', text: d.complete ? `${goal.emoji ? goal.emoji + ' ' : ''}${goal.name}` : `TODAY'S TARGET · ${goal.emoji ? goal.emoji + ' ' : ''}${goal.name}` }),
      el('div', { class: 'target-value num', id: 'target-value', text: d.complete ? 'SUMMITED ⛰' : fmtDuration(d.currentTargetSec) }),
      el('div', { class: 'target-label num', id: 'peak-eta', text: d.complete ? 'goal complete — legend' : `peak ${fmtDuration(d.peakSec)} · ${prettyDate(d.plan.goalIdx)}` }),
    ),
    el('div', { class: 'actions' },
      el('button', { class: 'btn btn-go', id: 'btn-timer-start', text: '▶ Start' }),
      el('button', { class: 'btn', id: 'btn-log', text: 'Log' }),
    ),
  );
  hud.append(targetCard);

  const xpBar = el('div', { class: 'xp-bar', title: `${d.xp.intoLevel} / ${d.xp.forNext} XP` });
  xpBar.append(el('div', { class: 'xp-fill', id: 'xp-fill', style: `transform: scaleX(${xpFrac});` }));
  hud.append(el('div', { style: 'max-width:560px; margin:0 auto; width:100%;' }, xpBar));

  view.append(hud);
  root.append(view);

  // camera: start with Pip ~62% down the viewport
  requestAnimationFrame(() => {
    const p = screenPointOf(svg, geo, startFraction);
    scroll.scrollTop += p.y - window.innerHeight * 0.62;
  });

  // ---- actions ----
  targetCard.querySelector('#btn-timer-start').addEventListener('click', async () => {
    sfx.tap();
    try {
      // client-side single-timer guard: one timer across the whole app
      if (!store.state.activeTimer) await store.timerStart(goal.id);
    } catch (err) {
      if (err.status !== 409) { await resync(goalId); return; }
      await store.refresh().catch(() => {});
    }
    const t = store.state.activeTimer;
    if (t && t.goalId !== goal.id) {
      // another mountain owns the timer — take the user to it instead of doing nothing
      location.hash = `#/goal/${t.goalId}`;
      return;
    }
    renderGoal(root, goalId);
  });
  targetCard.querySelector('#btn-log').addEventListener('click', () => {
    sfx.tap();
    view.append(logModal(goal));
  });

  // ---- timer overlay if running for this goal ----
  const t = store.state.activeTimer;
  if (t && t.goalId === goal.id) view.append(timerOverlay(goal));

  // ---- reveal moment (arriving from the wizard) ----
  if (opts.reveal) {
    scene.style.transition = 'none';
    scene.style.transform = 'translateY(12%)';
    scene.style.opacity = '0.0';
    sfx.whoosh();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      scene.style.transition = `transform ${dur(900, 150)}ms cubic-bezier(.34,1.56,.64,1), opacity ${dur(500, 100)}ms ease`;
      scene.style.transform = 'translateY(0)';
      scene.style.opacity = '1';
      setTimeout(() => {
        if (!pip.node.isConnected) return; // navigated away before the reveal landed
        pip.wave();
        celebrate.micro(centerOf(pip.node), 0);
      }, dur(950, 180));
    }));
  }
}

export function teardownGoalView() {
  teardown();
}
