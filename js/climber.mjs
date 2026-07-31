// Pip — a round, lovable mountaineer. Feet at (0,0), ~100 units tall.
// Beanie wears the goal's accent color (how mountains stay tellable-apart).
// Idle is pure CSS (pip-breathe / pip-bob); walking + position are tweened by the view.

import { svgEl } from './ui.mjs';

const INK = '#26324B';
const SKIN = '#FFD9B3';
const CHEEK = '#FF9E80';
const JACKET = '#FFF8EC';

export function makeClimber(accentColor, scale = 1) {
  const g = svgEl('g', { class: 'pip', transform: `scale(${scale})` });
  const inner = svgEl('g', { class: 'pip-inner pip-breathe' });

  // back arm (waves on demand)
  const armB = svgEl('rect', {
    class: 'armB', x: -26, y: -52, width: 12, height: 30, rx: 6,
    fill: JACKET, stroke: INK, 'stroke-width': 4,
  });

  // legs (walk cycle swaps rotation)
  const legB = svgEl('rect', { class: 'legB', x: 2, y: -16, width: 13, height: 18, rx: 6, fill: '#5E6B85', stroke: INK, 'stroke-width': 4 });
  const legF = svgEl('rect', { class: 'legF', x: -15, y: -16, width: 13, height: 18, rx: 6, fill: '#5E6B85', stroke: INK, 'stroke-width': 4 });

  // backpack + bedroll
  const pack = svgEl('g', { class: 'pack' });
  pack.append(
    svgEl('rect', { x: 8, y: -58, width: 22, height: 32, rx: 8, fill: '#8B5A2B', stroke: INK, 'stroke-width': 4 }),
    svgEl('rect', { x: 6, y: -64, width: 26, height: 10, rx: 5, fill: '#F5B833', stroke: INK, 'stroke-width': 3.5 }),
  );

  // body
  const body = svgEl('rect', { x: -16, y: -50, width: 32, height: 38, rx: 14, fill: JACKET, stroke: INK, 'stroke-width': 4.5 });
  const buttons = svgEl('g', {},
    svgEl('circle', { cx: 0, cy: -38, r: 2.2, fill: INK }),
    svgEl('circle', { cx: 0, cy: -28, r: 2.2, fill: INK }),
  );

  // front arm
  const armF = svgEl('rect', {
    class: 'armF', x: 12, y: -50, width: 12, height: 30, rx: 6,
    fill: JACKET, stroke: INK, 'stroke-width': 4,
  });

  // head
  const head = svgEl('g', { class: 'head' });
  head.append(
    svgEl('circle', { cx: 0, cy: -66, r: 17, fill: SKIN, stroke: INK, 'stroke-width': 4.5 }),
    svgEl('circle', { cx: -8, cy: -63, r: 3, fill: CHEEK, opacity: 0.55 }),
    svgEl('circle', { cx: 8, cy: -63, r: 3, fill: CHEEK, opacity: 0.55 }),
    svgEl('circle', { class: 'eye', cx: -5, cy: -68, r: 2.2, fill: INK }),
    svgEl('circle', { class: 'eye', cx: 5, cy: -68, r: 2.2, fill: INK }),
    svgEl('path', { d: 'M -3 -61.5 Q 0 -59 3 -61.5', fill: 'none', stroke: INK, 'stroke-width': 2.4, 'stroke-linecap': 'round' }),
    // blink lid (opacity flicked by the controller)
    svgEl('rect', { class: 'lids', x: -9, y: -71, width: 18, height: 6, rx: 3, fill: SKIN, opacity: 0 }),
  );

  // beanie in the goal color + pompom
  const beanie = svgEl('g', { class: 'pip-bob' });
  beanie.append(
    svgEl('path', {
      d: 'M -16 -74 Q 0 -94 16 -74 L 16 -70 Q 0 -76 -16 -70 Z',
      fill: accentColor, stroke: INK, 'stroke-width': 4, 'stroke-linejoin': 'round',
    }),
    svgEl('rect', { x: -17, y: -75, width: 34, height: 7, rx: 3.5, fill: accentColor, stroke: INK, 'stroke-width': 3.5 }),
    svgEl('circle', { cx: 0, cy: -90, r: 6, fill: JACKET, stroke: INK, 'stroke-width': 3.5 }),
  );

  inner.append(armB, legB, legF, pack, body, buttons, armF, head, beanie);
  g.append(inner);

  // ---- tiny behavior controller ----
  // Timers self-terminate when the node leaves the DOM: views re-render freely
  // without leaking an immortal blink loop per discarded Pip.
  let blinkTimer = null;
  const armBlink = () => {
    if (!g.isConnected) return; // detached: stop re-arming, the loop dies with the node
    const lids = head.querySelector('.lids');
    lids.setAttribute('opacity', '1');
    setTimeout(() => lids.setAttribute('opacity', '0'), 110);
    blinkTimer = setTimeout(armBlink, 3200 + Math.random() * 3800);
  };
  blinkTimer = setTimeout(armBlink, 2000 + Math.random() * 2000);

  let walkTimer = null;
  const controller = {
    node: g,
    setWalking(on) {
      clearInterval(walkTimer);
      if (on) {
        let phase = 0;
        walkTimer = setInterval(() => {
          if (!g.isConnected) { clearInterval(walkTimer); return; }
          phase = 1 - phase;
          const a = phase ? 20 : -20;
          legF.setAttribute('transform', `rotate(${a} -8 -14)`);
          legB.setAttribute('transform', `rotate(${-a} 8 -14)`);
          armF.setAttribute('transform', `rotate(${-a * 0.8} 18 -46)`);
          armB.setAttribute('transform', `rotate(${a * 0.8} -20 -48)`);
        }, 130); // chunky 2-frame cycle reads more cartoon than smooth
      } else {
        for (const part of [legF, legB, armF, armB]) part.removeAttribute('transform');
      }
    },
    hop() {
      inner.classList.remove('pip-hop');
      void inner.getBoundingClientRect();
      inner.classList.add('pip-hop');
      inner.addEventListener('animationend', () => inner.classList.remove('pip-hop'), { once: true });
    },
    wave() {
      armF.style.transformOrigin = '18px -46px';
      armF.style.transition = 'transform 0.18s ease';
      let n = 0;
      const swing = () => {
        armF.style.transform = `rotate(${n % 2 ? -130 : -100}deg)`;
        if (++n < 6) setTimeout(swing, 180);
        else { armF.style.transform = ''; }
      };
      swing();
    },
    destroy() {
      clearTimeout(blinkTimer);
      clearInterval(walkTimer);
    },
  };
  return controller;
}
