// The create-a-goal wizard: name -> scheme -> live three-way solver -> camps -> raise.
// Never a form: fog thins as you name it, scheme cards carry ridge profiles, the solver
// morphs a live mountain, camps are pitched by tapping the trail.

import { el, svgEl, clearNode } from './ui.mjs';
import { store } from './store.mjs';
import { clock } from './clock.mjs';
import { skyFurniture } from './sky.mjs';
import { sfx } from './sfx.mjs';
import { generateMountain, renderMountainSvg } from './mountain.mjs';
import { makeClimber } from './climber.mjs';
import {
  stepsTotal, effectiveTarget, solveDate, solveIncrement, solveGoal, daysToSummit,
} from '../shared/solver.mjs';
import { fmtDuration, fmtIncrement } from '../shared/format.mjs';
import { prettyDate, ymdFromIndex } from '../shared/dates.mjs';
import { GOAL_COLORS } from '../shared/schema.mjs';

const EMOJI = ['\u{1F9E0}', '\u{1F989}', '\u{1F4DA}', '\u{1F4AA}', '\u{1F3C3}', '✍️', '\u{1F9D8}', '\u{1F3AF}'];

const INK = '#26324B';

function defaultState() {
  const today = clock.todayIdx();
  return {
    step: 0,
    name: '',
    emoji: EMOJI[0],
    color: GOAL_COLORS[0],
    schemeType: 'perSession',
    n: 3,
    plateauEvery: 0,
    spw: 5,
    baselineMin: 30,
    goalSec: 120 * 60,
    incSec: 5 * 60,
    dateIdx: today + 60,
    pinned: 'goal',
    lastDragged: 'date',
    camps: [],
    seed: `m${Date.now().toString(36)}`,
    today,
  };
}

let W = null;

const schemeOf = (s) =>
  s.schemeType === 'everyN' ? { type: 'everyN', n: s.n }
  : s.schemeType === 'weekly' ? { type: 'weekly', plateauEvery: s.plateauEvery }
  : { type: 'perSession' };

// the third variable = neither pinned nor lastDragged
function solvedVar(s) {
  return ['goal', 'date', 'inc'].find((v) => v !== s.pinned && v !== s.lastDragged);
}

// Re-solve the third variable from the two fixed ones. Returns {infeasible}
function resolve(s) {
  const B = s.baselineMin * 60;
  const scheme = schemeOf(s);
  const target = solvedVar(s);
  let infeasible = false;
  if (target === 'inc') {
    const r = solveIncrement(B, s.goalSec, s.dateIdx, scheme, s.spw, s.today);
    if (r.X != null) s.incSec = r.X;
    if (!r.feasible) {
      infeasible = true;
      s.dateIdx = r.earliest; // snap the date to the earliest achievable
    }
  } else if (target === 'date') {
    s.dateIdx = solveDate(B, s.goalSec, s.incSec, scheme, s.spw, s.today);
  } else {
    s.goalSec = solveGoal(B, s.incSec, s.dateIdx, scheme, s.spw, s.today);
    if (s.goalSec <= B) {
      s.goalSec = B + s.incSec; // nudge to the first real bump
      s.dateIdx = solveDate(B, s.goalSec, s.incSec, scheme, s.spw, s.today);
      infeasible = true;
    }
  }
  return { infeasible };
}

function stepDots(step) {
  const dots = el('div', { class: 'wiz-steps' });
  for (let i = 0; i < 5; i++) {
    dots.append(el('div', { class: `footprint ${i < step ? 'done' : i === step ? 'now' : ''}` }));
  }
  return dots;
}

function navRow({ backLabel = 'Back', nextLabel = 'Next', canNext = true, onBack, onNext }) {
  return el('div', { class: 'wiz-nav' },
    el('button', { class: 'btn btn-ghost', id: 'wiz-back', text: backLabel, onclick: () => { sfx.tap(); onBack(); } }),
    el('button', {
      class: 'btn btn-primary', id: 'wiz-next', text: nextLabel,
      disabled: canNext ? null : '',
      onclick: () => { sfx.tap(); onNext(); },
    }),
  );
}

// ---------- step 1: name it ----------
function stepName(body, rerender) {
  const s = W;
  const fog = el('div', { class: 'fog', style: `opacity:${s.name ? 0.15 : 0.85};` });

  const pipHolder = el('div', { style: 'display:flex; justify-content:center; height:120px;' });
  const pipSvg = svgEl('svg', { viewBox: '-60 -110 120 120', style: 'height:120px;' });
  const pip = makeClimber(s.color, 1);
  pipSvg.append(pip.node);
  pipHolder.append(pipSvg);

  const input = el('input', {
    class: 'name-input', id: 'wiz-name', placeholder: 'What are you climbing?',
    value: s.name, maxlength: 40, autocomplete: 'off',
  });
  input.addEventListener('input', () => {
    s.name = input.value;
    fog.style.opacity = s.name.trim() ? '0.15' : '0.85';
    next.disabled = !s.name.trim();
  });

  const emojiRow = el('div', { class: 'emoji-row' });
  for (const e of EMOJI) {
    const b = el('button', { class: `emoji-pick ${s.emoji === e ? 'selected' : ''}`, 'data-emoji': e, text: e });
    b.addEventListener('click', () => {
      sfx.tap();
      s.emoji = e;
      emojiRow.querySelectorAll('.emoji-pick').forEach((x) => x.classList.toggle('selected', x.dataset.emoji === e));
    });
    emojiRow.append(b);
  }

  const swatchRow = el('div', { class: 'swatch-row' });
  for (const c of GOAL_COLORS) {
    const b = el('button', { class: `swatch ${s.color === c ? 'selected' : ''}`, 'data-color': c, style: `background:${c};`, 'aria-label': `color ${c}` });
    b.addEventListener('click', () => {
      sfx.tap();
      s.color = c;
      swatchRow.querySelectorAll('.swatch').forEach((x) => x.classList.toggle('selected', x.dataset.color === c));
      // recolor the live Pip's beanie
      pip.destroy();
      pipSvg.replaceChildren();
      const p2 = makeClimber(c, 1);
      pipSvg.append(p2.node);
    });
    swatchRow.append(b);
  }

  const stepEl = el('div', { class: 'wiz-step' },
    el('h2', { class: 'wiz-title sticker-text', text: 'Name your mountain' }),
    el('div', { class: 'wiz-sub', text: 'naming it clears the air' }),
    pipHolder,
    input,
    emojiRow,
    swatchRow,
  );
  body.append(fog, stepEl);

  const next = navRow({
    backLabel: 'Cancel',
    canNext: !!s.name.trim(),
    onBack: () => { resetWizard(); location.hash = '#/range'; }, // Cancel means cancel
    onNext: () => { s.step = 1; rerender(); },
  }).querySelector('#wiz-next');
  body.parentElement.append(next.closest('.wiz-nav'));
  setTimeout(() => input.focus(), 50);
}

// ---------- step 2: scheme + cadence ----------
function miniRidge(kind) {
  const svg = svgEl('svg', { viewBox: '0 0 200 64' });
  let d;
  if (kind === 'perSession') d = 'M 8 56 L 32 44 L 56 38 L 80 30 L 104 24 L 128 18 L 152 12 L 176 8';
  else if (kind === 'everyN') d = 'M 8 56 L 40 56 L 48 42 L 80 42 L 88 28 L 120 28 L 128 16 L 176 14';
  else d = 'M 8 56 L 48 56 L 56 42 L 96 42 L 104 42 L 144 40 L 152 24 L 176 22';
  svg.append(svgEl('path', { d, fill: 'none', stroke: INK, 'stroke-width': 5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  svg.append(svgEl('circle', { cx: 176, cy: kind === 'perSession' ? 8 : kind === 'everyN' ? 14 : 22, r: 6, fill: '#F5B833', stroke: INK, 'stroke-width': 3 }));
  return svg;
}

function stepper({ id, label, value, unit, min, max, step = 1, format = String, onChange }) {
  let v = value;
  const val = el('div', { class: 'stepper-value num', id, text: format(v) });
  const set = (nv) => {
    v = Math.max(min, Math.min(max, nv));
    val.textContent = format(v);
    onChange(v);
  };
  return el('div', { class: 'cadence-block' },
    el('div', { class: 'cadence-label', text: label }),
    el('div', { class: 'stepper' },
      el('button', { class: 'btn btn-small', 'data-testid': `${id}-minus`, text: '−', onclick: () => { sfx.tap(); set(v - step); } }),
      el('div', {}, val, unit ? el('span', { class: 'stepper-unit', text: unit }) : null),
      el('button', { class: 'btn btn-small', 'data-testid': `${id}-plus`, text: '+', onclick: () => { sfx.tap(); set(v + step); } }),
    ),
  );
}

function stepScheme(body, rerender) {
  const s = W;
  const cards = el('div', { class: 'scheme-cards' });
  const defs = [
    { type: 'perSession', title: 'Every session', desc: 'each climb a bit higher' },
    { type: 'everyN', title: 'Every N sessions', desc: 'hold, hold, then step up' },
    { type: 'weekly', title: 'Weekly steps', desc: 'one level per week — plateaus welcome' },
  ];
  const cadenceHolder = el('div', { class: 'cadence-row', id: 'cadence-extra' });

  const renderCadenceExtra = () => {
    clearNode(cadenceHolder);
    if (s.schemeType === 'everyN') {
      cadenceHolder.append(stepper({
        id: 'stepper-n', label: 'sessions per step', value: s.n, min: 2, max: 30,
        onChange: (v) => { s.n = v; },
      }));
    }
    if (s.schemeType === 'weekly') {
      cadenceHolder.append(stepper({
        id: 'stepper-plateau', label: 'plateau week after every', value: s.plateauEvery, min: 0, max: 8,
        format: (v) => (v === 0 ? 'off' : `${v} wk`),
        onChange: (v) => { s.plateauEvery = v; },
      }));
    }
  };

  for (const dEntry of defs) {
    const card = el('div', { class: `panel scheme-card ${s.schemeType === dEntry.type ? 'selected' : ''}`, 'data-scheme': dEntry.type },
      miniRidge(dEntry.type),
      el('h3', { text: dEntry.title }),
      el('div', { class: 'scheme-desc', text: dEntry.desc }),
    );
    card.addEventListener('click', () => {
      sfx.tap();
      s.schemeType = dEntry.type;
      cards.querySelectorAll('.scheme-card').forEach((x) => x.classList.toggle('selected', x.dataset.scheme === dEntry.type));
      renderCadenceExtra();
    });
    cards.append(card);
  }
  renderCadenceExtra();

  const stepEl = el('div', { class: 'wiz-step' },
    el('h2', { class: 'wiz-title sticker-text', text: 'Pick your ramp' }),
    el('div', { class: 'wiz-sub', text: 'how the target steps up' }),
    cards,
    el('div', { class: 'cadence-row' },
      stepper({
        id: 'stepper-baseline', label: 'where you are now', value: s.baselineMin, unit: 'minutes',
        min: 1, max: 600, step: 5,
        onChange: (v) => { s.baselineMin = v; },
      }),
      stepper({
        id: 'stepper-spw', label: 'sessions per week', value: s.spw, min: 1, max: 7,
        onChange: (v) => { s.spw = v; },
      }),
    ),
    cadenceHolder,
  );
  body.append(stepEl);
  body.parentElement.append(navRow({
    onBack: () => { s.step = 0; rerender(); },
    onNext: () => {
      if (s.goalSec < s.baselineMin * 60 + 60) s.goalSec = s.baselineMin * 60 * 2;
      s.step = 2;
      rerender();
    },
  }));
}

// ---------- step 3: the live solver ----------
function stepSolver(body, rerender) {
  const s = W;
  const B = () => s.baselineMin * 60;

  const stage = el('div', { class: 'solver-stage' });
  const summary = el('div', { class: 'solver-summary sticker-text', id: 'solver-summary' });
  const note = el('div', { class: 'infeasible-note', id: 'solver-note' });

  const drawPreview = () => {
    clearNode(stage);
    const g = generateMountain({ seed: s.seed, vbw: 1000, vbh: 900 });
    const S = stepsTotal(B(), s.goalSec, s.incSec);
    const markers = [];
    for (let k = 0; k <= Math.min(S, 60); k++) {
      const sec = effectiveTarget(B(), s.goalSec, s.incSec, k);
      markers.push({ step: k, seconds: sec, altitude: S === 0 ? 1 : (sec - B()) / Math.max(1, s.goalSec - B()), proven: false });
    }
    const svg = renderMountainSvg(g, { color: s.color, name: s.name, markers, camps: [] }, 'preview');
    // marker dots along the trail so density responds to the drag
    const props = svg.querySelector('.props');
    for (const m of markers) {
      if (m.step === 0) continue;
      const p = g.pointAtAltitude(m.altitude);
      props.append(svgEl('circle', { cx: p.x, cy: p.y, r: 7, fill: 'none', stroke: '#FFF8EC', 'stroke-width': 4, opacity: 0.9 }));
    }
    stage.append(svg, summary);
  };

  const tiles = el('div', { class: 'tiles' });

  const tileDefs = {
    goal: {
      label: 'GOAL AMOUNT', min: s.baselineMin + 5, max: 8 * 60, step: 5,
      get: () => Math.round(s.goalSec / 60),
      set: (v) => { s.goalSec = v * 60; },
      fmt: () => fmtDuration(s.goalSec),
    },
    date: {
      label: 'GOAL DATE', min: 1, max: 240, step: 1,
      get: () => s.dateIdx - s.today,
      set: (v) => { s.dateIdx = s.today + v; },
      fmt: () => prettyDate(s.dateIdx),
    },
    inc: {
      label: 'INCREMENT', min: 1, max: 60, step: 0.5,
      get: () => Math.round((s.incSec / 60) * 2) / 2,
      set: (v) => { s.incSec = v * 60; },
      fmt: () => fmtIncrement(s.incSec),
    },
  };

  const tileEls = {};

  const refresh = () => {
    const { infeasible } = resolve(s);
    const solved = solvedVar(s);
    for (const [key, def] of Object.entries(tileDefs)) {
      const t = tileEls[key];
      t.root.classList.toggle('pinned', s.pinned === key);
      t.root.classList.toggle('solved-tile', solved === key);
      t.badge.classList.toggle('hidden', solved !== key);
      t.value.textContent = def.fmt();
      // only the pinned slider locks; dragging the "solved" one fluidly swaps roles
      t.slider.disabled = s.pinned === key;
      if (document.activeElement !== t.slider) {
        // clamp into range so the thumb never silently desyncs from the plan
        t.slider.value = String(Math.min(def.max, Math.max(def.min, def.get())));
      }
      t.pin.textContent = s.pinned === key ? '\u{1F512}' : '\u{1F513}';
    }
    const S = stepsTotal(B(), s.goalSec, s.incSec);
    const climbs = s.schemeType === 'weekly'
      ? `${daysToSummit(S, schemeOf(s), s.spw) / 7} weeks`
      : `${(s.schemeType === 'everyN' ? s.n : 1) * S + 1} climbs`;
    summary.textContent = `${fmtDuration(B())} → ${fmtDuration(s.goalSec)} by ${prettyDate(s.dateIdx)} · ${climbs}`;
    note.textContent = infeasible
      ? `That date was too close — snapped to the earliest the ramp allows.`
      : '';
    drawPreview();
  };

  for (const [key, def] of Object.entries(tileDefs)) {
    const slider = el('input', {
      type: 'range', id: `slider-${key}`, min: def.min, max: def.max, step: def.step, value: def.get(),
    });
    slider.addEventListener('input', () => {
      if (s.pinned === key) return; // pinned value cannot be dragged
      def.set(Number(slider.value));
      s.lastDragged = key;
      refresh();
    });
    const pin = el('button', { class: 'pin-btn', id: `pin-${key}`, 'aria-label': `pin ${key}` });
    pin.addEventListener('click', () => {
      sfx.tap();
      if (s.pinned === key) return;
      // the previously pinned var becomes draggable; this one locks
      if (s.lastDragged === key) s.lastDragged = s.pinned;
      s.pinned = key;
      refresh();
    });
    const value = el('div', { class: 'tile-value num', id: `tile-${key}-value` });
    const badge = el('div', { class: 'tile-solved-badge', text: 'SOLVED' });
    const root = el('div', { class: 'panel tile', id: `tile-${key}` },
      pin,
      el('div', {},
        el('div', { class: 'tile-label', text: def.label }),
        value,
      ),
      badge,
      slider,
    );
    tileEls[key] = { root, slider, pin, value, badge };
    tiles.append(root);
  }

  const stepEl = el('div', { class: 'wiz-step' },
    el('h2', { class: 'wiz-title sticker-text', text: 'Shape the climb' }),
    el('div', { class: 'wiz-sub', text: '🔒 pin one · drag another · the third solves itself' }),
    stage,
    note,
    tiles,
  );
  body.append(stepEl);
  refresh();

  body.parentElement.append(navRow({
    onBack: () => { s.step = 1; rerender(); },
    onNext: () => {
      // a re-shaped plan may strand camps outside the climb — drop them here, not at raise
      const B2 = s.baselineMin * 60;
      s.camps = s.camps.filter((c) => c.seconds > B2 && c.seconds < s.goalSec);
      s.step = 3;
      rerender();
    },
  }));
}

// ---------- step 4: pitch camps ----------
function stepCamps(body, rerender) {
  const s = W;
  const B = s.baselineMin * 60;
  const S = stepsTotal(B, s.goalSec, s.incSec);
  const denom = Math.max(1, s.goalSec - B);

  const markerList = [];
  for (let k = 1; k < S; k++) {
    const sec = effectiveTarget(B, s.goalSec, s.incSec, k);
    if (sec > B && sec < s.goalSec) markerList.push({ step: k, seconds: sec, altitude: (sec - B) / denom });
  }

  const stage = el('div', { class: 'camp-stage', id: 'camp-stage' });
  const tags = el('div', { class: 'camp-list', id: 'camp-list' });

  const geo = generateMountain({ seed: s.seed, vbw: 1000, vbh: 1100 });

  const redraw = () => {
    clearNode(stage);
    const svg = renderMountainSvg(geo, {
      color: s.color,
      name: s.name,
      labelSize: 34,
      markers: markerList.map((m) => ({ ...m, proven: false })),
      camps: s.camps.map((c, i) => ({ id: `wiz${i}`, name: c.name, seconds: c.seconds, altitude: (c.seconds - B) / denom, conqueredAtMs: null })),
    }, 'full');
    stage.append(svg);
    svg.addEventListener('click', (e) => {
      const rect = svg.getBoundingClientRect();
      const scale = rect.width / geo.vbw;
      const contentH = geo.vbh * scale;
      const yIn = (e.clientY - rect.top - (rect.height - contentH)) / scale;
      const alt = Math.max(0.02, Math.min(0.98, (geo.climbBottom - yIn) / (geo.climbBottom - geo.climbTop)));
      // snap to the nearest micro-marker
      if (!markerList.length || s.camps.length >= 8) return;
      const nearest = markerList.reduce((a, b) => (Math.abs(b.altitude - alt) < Math.abs(a.altitude - alt) ? b : a));
      if (s.camps.some((c) => c.seconds === nearest.seconds)) return;
      sfx.tickUp();
      s.camps.push({ name: `Camp ${s.camps.length + 1}`, seconds: nearest.seconds });
      s.camps.sort((a, b) => a.seconds - b.seconds);
      s.camps.forEach((c, i) => { if (/^Camp \d+$/.test(c.name)) c.name = `Camp ${i + 1}`; });
      redraw();
      redrawTags();
    });
  };

  const redrawTags = () => {
    clearNode(tags);
    if (!s.camps.length) {
      tags.append(el('div', { class: 'muted', text: 'no camps yet — tap the trail to pitch one' }));
    }
    s.camps.forEach((c, i) => {
      const tag = el('span', { class: 'camp-tag', 'data-camp-index': i },
        `⛺ ${c.name} · ${fmtDuration(c.seconds)}`,
        el('button', { 'aria-label': `remove ${c.name}`, text: '✕', onclick: () => { sfx.tap(); s.camps.splice(i, 1); redraw(); redrawTags(); } }),
      );
      tags.append(tag);
    });
  };

  const autoBtn = el('button', {
    class: 'btn btn-sky btn-small', id: 'auto-camps', text: 'Auto-pitch 3',
    onclick: () => {
      if (!markerList.length) return;
      sfx.tickUp();
      s.camps = [0.25, 0.5, 0.75].map((f, i) => {
        const nearest = markerList.reduce((a, b) => (Math.abs(b.altitude - f) < Math.abs(a.altitude - f) ? b : a));
        return { name: `Camp ${i + 1}`, seconds: nearest.seconds };
      }).filter((c, i, arr) => arr.findIndex((x) => x.seconds === c.seconds) === i);
      redraw();
      redrawTags();
    },
  });

  const stepEl = el('div', { class: 'wiz-step' },
    el('h2', { class: 'wiz-title sticker-text', text: 'Pitch your camps' }),
    el('div', { class: 'wiz-sub', text: 'tap the trail — each camp is a big celebration on the way up' }),
    stage,
    el('div', { class: 'center' }, autoBtn),
    tags,
  );
  body.append(stepEl);
  redraw();
  redrawTags();

  body.parentElement.append(navRow({
    onBack: () => { s.step = 2; rerender(); },
    onNext: () => { s.step = 4; rerender(); },
  }));
}

// ---------- step 5: confirm + raise ----------
function stepConfirm(body, rerender) {
  const s = W;
  const B = s.baselineMin * 60;
  const schemeLabel = s.schemeType === 'perSession'
    ? `${fmtIncrement(s.incSec)} every session`
    : s.schemeType === 'everyN'
      ? `${fmtIncrement(s.incSec)} every ${s.n} sessions`
      : `${fmtIncrement(s.incSec)} weekly${s.plateauEvery ? ` · plateau every ${s.plateauEvery} wk` : ''}`;

  const row = (k, v, id) => el('div', { class: 'row' }, el('span', { class: 'k', text: k }), el('span', { class: 'num', id, text: v }));

  const stepEl = el('div', { class: 'wiz-step' },
    el('h2', { class: 'wiz-title sticker-text', text: 'Ready to raise it?' }),
    el('div', { class: 'panel confirm-plaque' },
      el('h3', { text: `${s.emoji} ${s.name}` }),
      el('div', { class: 'confirm-rows' },
        row('Base', fmtDuration(B), 'confirm-base'),
        row('Peak', fmtDuration(s.goalSec), 'confirm-peak'),
        row('Summit day', prettyDate(s.dateIdx, { withYear: true }), 'confirm-date'),
        row('Ramp', schemeLabel, 'confirm-ramp'),
        row('Cadence', `${s.spw}× / week`, 'confirm-cadence'),
        row('Camps', s.camps.length ? s.camps.map((c) => fmtDuration(c.seconds)).join(' · ') : 'none', 'confirm-camps'),
      ),
      el('button', { class: 'btn btn-go', id: 'btn-raise', text: '⛰ Raise this mountain' }),
    ),
  );
  body.append(stepEl);

  stepEl.querySelector('#btn-raise').addEventListener('click', async () => {
    const btn = stepEl.querySelector('#btn-raise');
    btn.disabled = true;
    sfx.campFanfare();
    try {
      const payload = {
        name: s.name.trim(),
        emoji: s.emoji,
        color: s.color,
        spw: s.spw,
        seed: s.seed,
        startYmd: ymdFromIndex(s.today),
        plan: {
          baseline: B,
          goalAmount: s.goalSec,
          increment: s.goalSec > B ? s.incSec : null,
          goalYmd: ymdFromIndex(s.dateIdx),
          scheme: schemeOf(s),
        },
        camps: s.camps
          .filter((c) => c.seconds > B && c.seconds < s.goalSec)
          .map((c) => ({ name: c.name, seconds: c.seconds })),
      };
      const res = await store.createGoal(payload);
      W = null;
      location.hash = `#/goal/${res.goalId}?reveal=1`;
    } catch (err) {
      btn.disabled = false;
      alert(`Could not create the goal: ${err.message}`);
    }
  });

  body.parentElement.append(el('div', { class: 'wiz-nav' },
    el('button', { class: 'btn btn-ghost', id: 'wiz-back', text: 'Back', onclick: () => { sfx.tap(); s.step = 3; rerender(); } }),
    el('span'),
  ));
}

const STEPS = [stepName, stepScheme, stepSolver, stepCamps, stepConfirm];

export function renderWizard(root) {
  if (!W || W.today !== clock.todayIdx()) W = defaultState();
  clearNode(root);
  const wiz = el('div', { class: 'wizard' });
  const rerender = () => renderWizard(root);
  wiz.append(skyFurniture({ sun: W.step !== 0 })); // step 1 is misty — the fog owns it
  wiz.append(stepDots(W.step));
  const body = el('div', { class: 'wiz-body' });
  wiz.append(body);
  root.append(wiz);
  sfx.whoosh();
  STEPS[W.step](body, rerender);
}

export function resetWizard() {
  W = null;
}
