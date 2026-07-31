// Celebration tiers: micro (target bump) / camp / summit.
// Canvas particle engine + screen shake + flare + wooden banner.
// Playwright asserts DOM state, never canvas pixels:
//   body[data-celebrating] while running, body[data-last-celebration] sticky after.

import { el, REDUCED_MOTION, dur } from './ui.mjs';
import { sfx } from './sfx.mjs';

const COLORS = ['#F5B833', '#4DC4F7', '#38CC73', '#7B2BF6', '#FFF8EC', '#F60019'];
const MAX_PARTICLES = 250;

const canvas = () => document.getElementById('fx');
let particles = [];
let rafId = null;
let lastTs = 0;

function tick(ts) {
  const c = canvas();
  const g = c.getContext('2d');
  const dt = Math.min(0.05, (ts - lastTs) / 1000 || 0.016);
  lastTs = ts;
  g.clearRect(0, 0, c.width, c.height);
  particles = particles.filter((p) => (p.life -= dt) > 0);
  for (const p of particles) {
    p.vy += 900 * dt;
    p.vx *= 0.99;
    p.vy *= 0.995;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rot += p.vr * dt;
    g.save();
    g.translate(p.x, p.y);
    g.rotate(p.rot);
    g.globalAlpha = Math.min(1, p.life * 2);
    g.fillStyle = p.color;
    if (p.shape === 'circle') {
      g.beginPath();
      g.arc(0, 0, p.size / 2, 0, Math.PI * 2);
      g.fill();
    } else if (p.shape === 'tri') {
      g.beginPath();
      g.moveTo(0, -p.size / 2);
      g.lineTo(p.size / 2, p.size / 2);
      g.lineTo(-p.size / 2, p.size / 2);
      g.closePath();
      g.fill();
    } else {
      g.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
    }
    g.restore();
  }
  if (particles.length > 0) {
    rafId = requestAnimationFrame(tick);
  } else {
    rafId = null; // rAF loop fully stops when idle
    g.clearRect(0, 0, c.width, c.height);
  }
}

function ensureLoop() {
  if (rafId == null) {
    lastTs = 0;
    rafId = requestAnimationFrame(tick);
  }
}

export function sizeFxCanvas() {
  const c = canvas();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  c.width = Math.round(window.innerWidth * dpr);
  c.height = Math.round(window.innerHeight * dpr);
  c.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
}

function burst({ x, y, count, speed = 420, spread = Math.PI * 2, angle = -Math.PI / 2, sizeMin = 6, sizeMax = 12 }) {
  if (REDUCED_MOTION) count = Math.min(count, 12);
  const room = MAX_PARTICLES - particles.length;
  count = Math.max(0, Math.min(count, room));
  for (let i = 0; i < count; i++) {
    const a = angle + (Math.random() - 0.5) * spread;
    const v = speed * (0.5 + Math.random() * 0.8);
    particles.push({
      x, y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 120,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 12,
      size: sizeMin + Math.random() * (sizeMax - sizeMin),
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
      shape: ['rect', 'circle', 'tri'][Math.floor(Math.random() * 3)],
      life: 1.2 + Math.random() * 0.9,
    });
  }
  if (count > 0) ensureLoop();
}

function shake(container) {
  const target = container ?? document.querySelector('.goal-view, .range-view, .wizard');
  if (!target || REDUCED_MOTION) return;
  target.classList.remove('shake');
  void target.offsetWidth; // restart the animation
  target.classList.add('shake');
  target.addEventListener('animationend', () => target.classList.remove('shake'), { once: true });
}

function flareAt(x, y) {
  const f = el('div', { class: 'flare', style: `left:${x}px; top:${y}px;` });
  document.body.append(f);
  f.addEventListener('animationend', () => f.remove(), { once: true });
}

function banner(title, sub, holdMs) {
  const root = document.getElementById('banner-root');
  const node = el('div', { class: 'banner' }, title, sub ? el('span', { class: 'banner-sub', text: sub }) : null);
  root.append(node);
  setTimeout(() => node.remove(), holdMs);
}

export function xpChip(x, y, amount) {
  const chip = el('div', { class: 'xp-chip num', text: `+${amount} XP`, style: `left:${x - 24}px; top:${y - 10}px;` });
  document.body.append(chip);
  chip.addEventListener('animationend', () => chip.remove(), { once: true });
}

let celebrationTimer = null;
function markCelebrating(kind, ms) {
  document.body.dataset.celebrating = kind;
  document.body.dataset.lastCelebration = kind;
  clearTimeout(celebrationTimer);
  celebrationTimer = setTimeout(() => {
    delete document.body.dataset.celebrating;
    document.dispatchEvent(new CustomEvent('celebration:end', { detail: { kind } }));
  }, ms);
  document.dispatchEvent(new CustomEvent('celebration:start', { detail: { kind } }));
}

// at: {x, y} in viewport px (where the win visually happened)
export const celebrate = {
  micro(at, xpAmount) {
    markCelebrating('micro', dur(900, 250));
    burst({ x: at.x, y: at.y, count: 14, speed: 300, sizeMin: 4, sizeMax: 8 });
    if (xpAmount) xpChip(at.x, at.y - 24, xpAmount);
    sfx.tickUp();
  },
  camp(at, campName) {
    markCelebrating('camp', dur(2500, 400));
    burst({ x: at.x, y: at.y, count: 80, speed: 520, spread: Math.PI * 1.2 });
    flareAt(at.x, at.y);
    shake();
    banner(`${campName.toUpperCase()} CONQUERED`, 'camp secured — flag planted', dur(2200, 380));
    sfx.campFanfare();
  },
  summit(at, goalName) {
    markCelebrating('summit', dur(5000, 600));
    burst({ x: at.x, y: at.y, count: 120, speed: 620, spread: Math.PI * 2 });
    setTimeout(() => burst({ x: at.x * 0.7, y: at.y * 0.8, count: 60, speed: 500 }), dur(400, 60));
    setTimeout(() => burst({ x: Math.min(window.innerWidth - 20, at.x * 1.3), y: at.y * 0.7, count: 60, speed: 500 }), dur(800, 90));
    flareAt(at.x, at.y);
    setTimeout(() => flareAt(at.x, at.y), dur(350, 50));
    shake();
    banner('SUMMIT!', `${goalName} — goal complete`, dur(4200, 500));
    sfx.summitFanfare();
  },
  xpLevel(at, level) {
    banner(`LEVEL ${level}`, 'keep climbing', dur(1600, 300));
    burst({ x: at.x, y: at.y, count: 30, speed: 380 });
    sfx.levelUp();
  },
};
