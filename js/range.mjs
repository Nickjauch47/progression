// Home: the mountain range panorama. One mountain per goal, mini Pip at altitude,
// wooden plaques, and the "+ new mountain" ghost plot (which IS the empty first-run state).

import { el, svgEl, clearNode } from './ui.mjs';
import { store } from './store.mjs';
import { generateMountain, renderMountainSvg } from './mountain.mjs';
import { makeClimber } from './climber.mjs';
import { skyFurniture } from './sky.mjs';
import { sfx } from './sfx.mjs';
import { openDataPanel } from './dataPanel.mjs';
import { fmtDuration } from '../shared/format.mjs';

const INK = '#26324B';

function ghostSlot() {
  const svg = svgEl('svg', { viewBox: '0 0 600 700', preserveAspectRatio: 'xMidYMax meet', class: 'ghost-wrap' });
  // ground plane so the plot (and its grass) stands on something
  svg.append(svgEl('rect', { x: -20, y: 642, width: 640, height: 80, fill: '#23A557' }));
  svg.append(svgEl('line', { x1: -20, y1: 642, x2: 620, y2: 642, stroke: INK, 'stroke-width': 5, 'stroke-linecap': 'round' }));
  svg.append(
    svgEl('path', {
      d: 'M 60 640 L 210 300 L 300 380 L 420 160 L 540 640 Z',
      fill: 'rgba(255,248,236,0.25)', stroke: INK, 'stroke-width': 5,
      'stroke-dasharray': '14 12', 'stroke-linejoin': 'round', opacity: 0.6,
    }),
  );
  // signpost
  const post = svgEl('g', { class: 'signpost-sway' });
  post.append(
    svgEl('rect', { x: 292, y: 520, width: 12, height: 110, fill: '#8B5A2B', stroke: INK, 'stroke-width': 4 }),
    svgEl('rect', { x: 200, y: 470, width: 200, height: 62, rx: 10, fill: '#8B5A2B', stroke: INK, 'stroke-width': 4 }),
    svgEl('text', { x: 300, y: 496, 'text-anchor': 'middle', fill: '#FFF8EC', 'font-size': 22, 'font-weight': 800, 'font-family': 'inherit', text: 'Raise a new' }),
    svgEl('text', { x: 300, y: 520, 'text-anchor': 'middle', fill: '#FFF8EC', 'font-size': 22, 'font-weight': 800, 'font-family': 'inherit', text: 'mountain  +' }),
  );
  svg.append(post);
  // grass tufts on the ground
  for (let i = 0; i < 8; i++) {
    svg.append(svgEl('path', {
      d: `M ${80 + i * 62} ${656 + (i % 3) * 9} q 6 -16 12 0`,
      fill: 'none', stroke: '#38CC73', 'stroke-width': 4, 'stroke-linecap': 'round',
    }));
  }

  const slot = el('div', { class: 'mountain-slot slot-ghost', id: 'new-mountain', role: 'button', 'aria-label': 'Create a new goal' });
  slot.append(svg);
  slot.addEventListener('click', () => {
    sfx.tap();
    location.hash = '#/create';
  });
  return slot;
}

function goalSlot(goal) {
  const d = goal.derived;
  const geo = generateMountain({ seed: goal.seed || goal.id, vbw: 600, vbh: 700 });
  const svg = renderMountainSvg(geo, {
    color: goal.color,
    name: goal.name,
    markers: [],
    camps: d.camps.filter((c) => c.conqueredAtMs != null),
    summited: d.complete,
  }, 'panorama');

  // mini Pip
  const pip = makeClimber(goal.color, 0.62);
  const p = geo.pointAtAltitude(d.climbFraction);
  pip.node.setAttribute('transform', `translate(${p.x}, ${p.y}) scale(0.62)`);
  svg.querySelector('.climber-anchor').append(pip.node);

  const streakTxt = d.streak.current > 0 ? `\u{1F525} ${d.streak.current}` : '\u{1F525} 0';
  const plaque = el('div', { class: 'plaque' },
    el('div', { class: 'plaque-name', text: `${goal.emoji ? goal.emoji + ' ' : ''}${goal.name}` }),
    el('div', { class: 'plaque-sub' },
      el('span', { class: `flame ${d.streak.atRisk ? 'hot' : ''}`, text: streakTxt }),
      el('span', { class: 'num', text: `Lv ${d.xp.level}` }),
      el('span', { class: 'num', text: d.complete ? 'SUMMITED' : fmtDuration(d.currentTargetSec) }),
    ),
  );

  const slot = el('div', { class: 'mountain-slot', 'data-goal-id': goal.id, role: 'button', 'aria-label': `Open ${goal.name}` });
  slot.append(svg, plaque);
  slot.addEventListener('click', () => {
    sfx.whoosh();
    location.hash = `#/goal/${goal.id}`;
  });
  return slot;
}

export function renderRange(root) {
  clearNode(root);
  const state = store.state;
  const goals = state.goals.filter((g) => !g.archivedAt);

  const view = el('div', { class: 'range-view' });
  view.append(skyFurniture({ fog: goals.length === 0 })); // sun + clouds; fog wisps on first run
  view.append(el('div', { class: 'valley-floor' })); // the whole range stands on one valley
  view.append(
    el('div', { class: 'range-header' },
      el('h1', { class: 'range-title sticker-text', text: goals.length ? 'PROGRESSION' : 'CLIMB YOUR FIRST MOUNTAIN' })),
  );

  const soundOn = state.settings?.soundOn !== false;
  const soundBtn = el('button', {
    class: 'chip sound-toggle', id: 'sound-toggle',
    'aria-label': soundOn ? 'Mute sounds' : 'Unmute sounds',
    text: soundOn ? '\u{1F50A}' : '\u{1F507}',
  });
  soundBtn.addEventListener('click', async () => {
    await store.setSound(!soundOn);
    sfx.tap();
  });
  view.append(soundBtn);

  const dataBtn = el('button', {
    class: 'chip data-toggle', id: 'data-toggle',
    'aria-label': 'Backup and transfer your data',
    text: '\u{1F4BE}',
  });
  dataBtn.addEventListener('click', () => {
    sfx.tap();
    openDataPanel();
  });
  view.append(dataBtn);

  const scroll = el('div', { class: 'range-scroll' });
  for (const goal of goals) scroll.append(goalSlot(goal));
  scroll.append(ghostSlot());
  view.append(scroll);

  // page dots (phone)
  const dots = el('div', { class: 'page-dots' });
  const slotCount = goals.length + 1;
  for (let i = 0; i < slotCount; i++) dots.append(el('div', { class: `dot ${i === 0 ? 'active' : ''}` }));
  view.append(dots);
  scroll.addEventListener('scroll', () => {
    const idx = Math.round(scroll.scrollLeft / scroll.clientWidth);
    dots.querySelectorAll('.dot').forEach((dot, i) => dot.classList.toggle('active', i === idx));
  }, { passive: true });

  // wheel maps vertical -> horizontal on desktop
  scroll.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      scroll.scrollLeft += e.deltaY;
      e.preventDefault();
    }
  }, { passive: false });

  root.append(view);
}
