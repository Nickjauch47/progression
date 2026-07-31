// Procedural "Sticker Alpine" mountain — seeded per goal, identical forever.
// Geometry is pure math (no DOM measuring): the trail is a polyline with monotone y,
// so any altitude fraction maps to exactly one on-trail point via pointAtAltitude().

import { fnv1a, mulberry32 } from './prng.mjs';
import { svgEl } from './ui.mjs';

const INK = '#26324B';
const ZONES = { forestTop: 0.25, cliffTop: 0.65, snowTop: 0.88 };

export function generateMountain({ seed, vbw = 1000, vbh = 1400 }) {
  const rand = mulberry32(typeof seed === 'string' ? fnv1a(seed) : seed);
  const baseY = vbh - 60;
  const peakY = 120;
  const leftX = Math.round(vbw * 0.06);
  const rightX = Math.round(vbw * 0.94);
  const peakX = Math.round(vbw * (0.42 + rand() * 0.16));

  // midpoint-displacement ridge, both faces; displacement decays and is clamped near
  // the peak so the summit always reads as a single point
  function face(x0, y0, x1, y1, iterations) {
    let pts = [[x0, y0], [x1, y1]];
    let amp = vbh * 0.055;
    for (let it = 0; it < iterations; it++) {
      const next = [pts[0]];
      const peakCalm = vbw * 0.2; // damp displacement near the peak (scaled to width so
      for (let i = 1; i < pts.length; i++) { // narrow phone mountains keep their character)
        const [ax, ay] = pts[i - 1];
        const [bx, by] = pts[i];
        const mx = (ax + bx) / 2;
        let my = (ay + by) / 2 + (rand() * 2 - 1) * amp;
        const nearPeak = Math.min(Math.abs(mx - peakX), peakCalm) / peakCalm;
        my = (ay + by) / 2 + (my - (ay + by) / 2) * (0.25 + 0.75 * nearPeak);
        my = Math.min(baseY - 8, Math.max(peakY + 26, my));
        next.push([mx, my], [bx, by]);
      }
      pts = next;
      amp *= 0.55;
    }
    return pts;
  }

  const leftFace = face(leftX, baseY, peakX, peakY, 5);
  const rightFace = face(peakX, peakY, rightX, baseY, 5);
  const ridge = [...leftFace, ...rightFace.slice(1)];

  const bodyPath = `M ${ridge.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L ')} Z`;

  // altitude fraction (0 at trailhead, 1 at summit) -> y in scene space.
  // The trailhead starts a tenth up the slope so a just-started Pip (and his confetti)
  // never hides behind the bottom HUD.
  const climbTop = peakY + 24; // Pip's feet at the summit stand just below the tip
  const climbBottom = baseY - Math.round(vbh * 0.1);
  const yOfAltitude = (a) => climbBottom - a * (climbBottom - climbTop);

  // keep any prop inside the silhouette: approximate half-width at height, linear
  // from the base to a narrow summit
  const halfBase = (rightX - leftX) / 2;
  function clampX(x, y) {
    const t = Math.max(0, Math.min(1, (baseY - y) / (baseY - peakY)));
    const half = Math.max(26, (halfBase * (1 - t) + 30 * t) * 0.88);
    return Math.max(peakX - half, Math.min(peakX + half, x));
  }

  // switchback trail: monotone-decreasing y, alternating direction, amplitude
  // narrowing with height (the mountain narrows)
  const legs = 7;
  const trail = [[clampX(peakX - vbw * 0.18, climbBottom), climbBottom]];
  for (let i = 1; i <= legs; i++) {
    const a = i / legs;
    const dir = i % 2 === 1 ? 1 : -1;
    const amp = vbw * 0.24 * (1 - a * 0.85) * (0.8 + rand() * 0.4);
    const y = yOfAltitude(a) - 0.001;
    trail.push([clampX(peakX + dir * amp, y), y]);
  }
  trail[legs] = [peakX, climbTop];

  // y -> point on the trail polyline (y strictly decreases along it)
  function pointAtAltitude(a) {
    const y = yOfAltitude(Math.max(0, Math.min(1, a)));
    for (let i = 1; i < trail.length; i++) {
      const [x0, y0] = trail[i - 1];
      const [x1, y1] = trail[i];
      if (y <= y0 && y >= y1) {
        const t = y0 === y1 ? 0 : (y0 - y) / (y0 - y1);
        return { x: x0 + (x1 - x0) * t, y, dx: Math.sign(x1 - x0) || 1 };
      }
    }
    const [x, ty] = trail[trail.length - 1];
    return { x, y: ty, dx: 1 };
  }

  return { seed, rand, vbw, vbh, baseY, peakY, peakX, leftX, rightX, ridge, bodyPath, trail, yOfAltitude, pointAtAltitude, clampX, climbTop, climbBottom };
}

// wavy horizontal edge as path points, seeded phase
function waveEdge(geo, y, amp, wl) {
  const pts = [];
  const phase = geo.rand() * Math.PI * 2;
  for (let x = -20; x <= geo.vbw + 20; x += wl / 3) {
    pts.push(`${x.toFixed(0)} ${(y + Math.sin(phase + x / wl * Math.PI * 2) * amp).toFixed(1)}`);
  }
  return pts;
}

// a zone = wavy bottom boundary, filled upward to the sky; painted bottom-zone-first
function zoneUpPath(geo, y, amp, wl) {
  return `M ${waveEdge(geo, y, amp, wl).join(' L ')} L ${geo.vbw + 20} -40 L -20 -40 Z`;
}

function tinyPine(x, y, s, dark) {
  const g = svgEl('g', { class: 'pine' });
  g.append(
    svgEl('rect', { x: x - s * 0.08, y: y - s * 0.16, width: s * 0.16, height: s * 0.2, fill: '#6B4420', stroke: INK, 'stroke-width': 2 }),
    svgEl('path', {
      d: `M ${x} ${y - s} L ${x + s * 0.42} ${y - s * 0.28} L ${x - s * 0.42} ${y - s * 0.28} Z`,
      fill: dark ? '#23A557' : '#38CC73', stroke: INK, 'stroke-width': 3, 'stroke-linejoin': 'round',
    }),
    svgEl('path', {
      d: `M ${x} ${y - s * 1.45} L ${x + s * 0.3} ${y - s * 0.75} L ${x - s * 0.3} ${y - s * 0.75} Z`,
      fill: dark ? '#23A557' : '#38CC73', stroke: INK, 'stroke-width': 3, 'stroke-linejoin': 'round',
    }),
  );
  return g;
}

function cairn(x, y, s) {
  const g = svgEl('g', { class: 'cairn pop-in' });
  const stone = (cx, cy, rx, ry) =>
    svgEl('ellipse', { cx, cy, rx, ry, fill: '#B3A996', stroke: INK, 'stroke-width': 3 });
  g.append(stone(x, y - s * 0.2, s * 0.55, s * 0.28), stone(x, y - s * 0.62, s * 0.4, s * 0.24), stone(x, y - s * 0.95, s * 0.26, s * 0.18));
  return g;
}

function tent(x, y, s, color, conquered) {
  const g = svgEl('g', { class: 'tent' });
  g.append(
    svgEl('path', {
      d: `M ${x - s * 0.7} ${y} L ${x} ${y - s} L ${x + s * 0.7} ${y} Z`,
      fill: conquered ? color : '#9AA3B5', stroke: INK, 'stroke-width': 4, 'stroke-linejoin': 'round',
    }),
    svgEl('path', {
      d: `M ${x - s * 0.16} ${y} L ${x} ${y - s * 0.42} L ${x + s * 0.16} ${y} Z`,
      fill: '#FFF8EC', stroke: INK, 'stroke-width': 3, 'stroke-linejoin': 'round',
    }),
  );
  return g;
}

function flag(x, y, s, color, big = false) {
  const g = svgEl('g', { class: 'flag' });
  const h = s * (big ? 2.2 : 1.6);
  g.append(svgEl('line', { x1: x, y1: y, x2: x, y2: y - h, stroke: INK, 'stroke-width': big ? 6 : 4, 'stroke-linecap': 'round' }));
  const cloth = svgEl('path', {
    class: 'flag-wave',
    d: `M ${x} ${y - h} L ${x + s * (big ? 1.15 : 0.85)} ${y - h + s * 0.3} L ${x} ${y - h + s * 0.6} Z`,
    fill: color, stroke: INK, 'stroke-width': 3, 'stroke-linejoin': 'round',
  });
  g.append(cloth, svgEl('circle', { cx: x, cy: y - h, r: big ? 7 : 5, fill: '#F5B833', stroke: INK, 'stroke-width': 3 }));
  return g;
}

function campfire(x, y, s) {
  const g = svgEl('g', { class: 'campfire' });
  g.append(
    svgEl('line', { x1: x - s * 0.5, y1: y, x2: x + s * 0.5, y2: y - s * 0.14, stroke: '#6B4420', 'stroke-width': 5, 'stroke-linecap': 'round' }),
    svgEl('line', { x1: x - s * 0.5, y1: y - s * 0.14, x2: x + s * 0.5, y2: y, stroke: '#8B5A2B', 'stroke-width': 5, 'stroke-linecap': 'round' }),
  );
  const fl = svgEl('g', { class: 'fire-flicker' });
  fl.append(
    svgEl('path', { d: `M ${x} ${y - s * 1.15} C ${x + s * 0.42} ${y - s * 0.62} ${x + s * 0.3} ${y - s * 0.1} ${x} ${y - s * 0.05} C ${x - s * 0.3} ${y - s * 0.1} ${x - s * 0.42} ${y - s * 0.62} ${x} ${y - s * 1.15} Z`, fill: '#F5B833', stroke: INK, 'stroke-width': 3 }),
    svgEl('path', { d: `M ${x} ${y - s * 0.72} C ${x + s * 0.2} ${y - s * 0.4} ${x + s * 0.16} ${y - s * 0.12} ${x} ${y - s * 0.08} C ${x - s * 0.16} ${y - s * 0.12} ${x - s * 0.2} ${y - s * 0.4} ${x} ${y - s * 0.72} Z`, fill: '#F60019', opacity: 0.85 }),
  );
  g.append(fl);
  return g;
}

function signpost(x, y, s, label) {
  const g = svgEl('g', { class: 'signpost' });
  g.append(
    svgEl('rect', { x: x - 3, y: y - s * 1.5, width: 6, height: s * 1.5, fill: '#8B5A2B', stroke: INK, 'stroke-width': 3 }),
    svgEl('rect', { x: x - s * 0.9, y: y - s * 1.9, width: s * 1.8, height: s * 0.62, rx: 6, fill: '#8B5A2B', stroke: INK, 'stroke-width': 3 }),
    svgEl('text', {
      x, y: y - s * 1.44, 'text-anchor': 'middle', fill: '#FFF8EC',
      'font-size': s * 0.42, 'font-weight': 800, 'font-family': 'inherit', class: 'num',
      text: label,
    }),
  );
  return g;
}

// Renders the full scene svg for a goal.
// variant: 'full' (goal view) | 'panorama' (home slot) | 'preview' (wizard, no props)
// info: { derived?, color, name, markers?, camps?, climbFraction?, summited? }
export function renderMountainSvg(geo, info, variant = 'full') {
  const { vbw, vbh, baseY } = geo;
  const svg = svgEl('svg', {
    viewBox: `0 0 ${vbw} ${vbh}`,
    preserveAspectRatio: 'xMidYMax meet',
    style: `aspect-ratio: ${vbw} / ${vbh};`,
    class: `mountain-svg variant-${variant}`,
  });

  const clipId = `clip-${String(geo.seed).replace(/[^a-zA-Z0-9]/g, '')}-${variant}`;
  const defs = svgEl('defs');
  const clip = svgEl('clipPath', { id: clipId });
  clip.append(svgEl('path', { d: geo.bodyPath }));
  defs.append(clip);
  svg.append(defs);

  // ---- far ridges (depth) + valley ground ----
  if (variant !== 'preview') {
    // soft multi-peak silhouettes, solid fills — depth, not glass shards
    const far = (h, fill, dxs) => {
      const pts = [[-30, baseY]];
      const bumps = [[0.06, 0.55], [0.2, 1], [0.34, 0.62], [0.5, 0.88], [0.66, 0.5], [0.82, 0.78], [0.95, 0.4]];
      for (const [fx, fh] of bumps) pts.push([vbw * (fx + dxs), baseY - h * fh]);
      pts.push([vbw + 30, baseY]);
      return svgEl('path', {
        d: `M ${pts.map(([x, y]) => `${x.toFixed(0)} ${y.toFixed(0)}`).join(' L ')} Z`,
        fill,
      });
    };
    svg.append(far(vbh * 0.42, '#7FB8E8', 0.04), far(vbh * 0.3, '#5E93CF', -0.06));
    // ground plane the whole scene stands on
    svg.append(svgEl('rect', { x: -20, y: baseY, width: vbw + 40, height: vbh - baseY + 20, fill: '#23A557' }));
    svg.append(svgEl('line', { x1: -20, y1: baseY, x2: vbw + 20, y2: baseY, stroke: INK, 'stroke-width': 5, 'stroke-linecap': 'round' }));
    for (let i = 0; i < 9; i++) {
      const gx = 30 + geo.rand() * (vbw - 60);
      svg.append(svgEl('path', {
        d: `M ${gx} ${baseY + 16 + geo.rand() * 24} q 6 -16 12 0`,
        fill: 'none', stroke: '#38CC73', 'stroke-width': 4, 'stroke-linecap': 'round',
      }));
    }
  }

  // ---- the mountain body: zones painted bottom-first, all clipped to the silhouette ----
  const body = svgEl('g', { 'clip-path': `url(#${clipId})` });
  body.append(svgEl('path', { d: geo.bodyPath, fill: '#38CC73' })); // forest base coat
  // long-wavelength waves: soft cartoon rolls, not sawtooths
  body.append(svgEl('path', { d: zoneUpPath(geo, geo.yOfAltitude(ZONES.forestTop), 11, 170), fill: '#8E8577' }));
  body.append(svgEl('path', { d: zoneUpPath(geo, geo.yOfAltitude(ZONES.cliffTop), 14, 150), fill: '#FFFFFF' }));
  body.append(svgEl('path', { d: zoneUpPath(geo, geo.yOfAltitude(ZONES.snowTop), 8, 130), fill: '#141B4D' }));

  // lit-left / shaded-right facets
  body.append(svgEl('path', {
    d: `M ${geo.peakX} ${geo.peakY} L ${geo.rightX} ${baseY} L ${geo.peakX} ${baseY} Z`,
    fill: INK, opacity: 0.12,
  }));

  // forest texture: seeded pines spread across the whole visible forest band
  if (variant !== 'preview') {
    const pineCount = variant === 'full' ? 14 : 7;
    const forestTopY = geo.yOfAltitude(ZONES.forestTop * 0.9);
    for (let i = 0; i < pineCount; i++) {
      const y = baseY - 8 - geo.rand() * (baseY - forestTopY - 20);
      const x = geo.clampX(geo.leftX + 40 + geo.rand() * (geo.rightX - geo.leftX - 80), y);
      body.append(tinyPine(x, y, 24 + geo.rand() * 20, geo.rand() > 0.5));
    }
    // cliff cracks
    for (let i = 0; i < 4; i++) {
      const y = geo.yOfAltitude(ZONES.forestTop + 0.08 + geo.rand() * (ZONES.cliffTop - ZONES.forestTop - 0.16));
      const x = geo.peakX + (geo.rand() - 0.5) * vbw * 0.3;
      body.append(svgEl('path', {
        d: `M ${x} ${y} l ${18 + geo.rand() * 26} ${6 + geo.rand() * 8}`,
        stroke: INK, 'stroke-width': 4, 'stroke-linecap': 'round', opacity: 0.35, fill: 'none',
      }));
    }
    // stars in the near-space band
    const starTopY = geo.peakY - 40;
    const starBottomY = geo.yOfAltitude(ZONES.snowTop);
    for (let i = 0; i < 12; i++) {
      const sx = geo.peakX + (geo.rand() - 0.5) * vbw * 0.36;
      const sy = starTopY + geo.rand() * (starBottomY - starTopY);
      body.append(svgEl('circle', {
        cx: sx, cy: sy, r: 1.6 + geo.rand() * 1.4, fill: '#FFFFFF',
        class: i % 5 === 0 ? 'twinkle' : i % 5 === 1 ? 'twinkle t2' : null,
      }));
    }
  }
  svg.append(body);

  // ridge ink outline
  svg.append(svgEl('path', {
    d: `M ${geo.ridge.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L ')}`,
    fill: 'none', stroke: INK, 'stroke-width': variant === 'panorama' ? 5 : 6,
    'stroke-linejoin': 'round', 'stroke-linecap': 'round',
  }));

  // summit glow (permanent once summited)
  if (info.summited) {
    const glowId = `glow-${clipId}`;
    const grad = svgEl('radialGradient', { id: glowId });
    grad.append(
      svgEl('stop', { offset: '0%', 'stop-color': 'rgba(245,184,51,0.9)' }),
      svgEl('stop', { offset: '100%', 'stop-color': 'rgba(245,184,51,0)' }),
    );
    defs.append(grad);
    svg.append(svgEl('circle', {
      cx: geo.peakX, cy: geo.peakY, r: variant === 'panorama' ? 44 : 64,
      fill: `url(#${glowId})`, class: 'peak-glow',
    }));
  }

  // ---- trail + markers + camps (not in panorama unless conquered flags) ----
  if (variant !== 'panorama') {
    svg.append(svgEl('path', {
      class: 'trail',
      d: `M ${geo.trail.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L ')}`,
      fill: 'none', stroke: '#FFF8EC', 'stroke-width': 7,
      'stroke-dasharray': '2 16', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
      opacity: 0.95,
    }));
  }

  const props = svgEl('g', { class: 'props' });
  svg.append(props);

  if (variant !== 'preview') {
    const markers = info.markers ?? [];
    const maxDots = 36;
    const stride = Math.max(1, Math.ceil(markers.length / maxDots));
    if (variant === 'full') {
      markers.forEach((m, i) => {
        // decluttered: strided markers only, but proven signpost steps always survive
        const keep = m.step !== 0 && (i % stride === 0 || (m.proven && m.step % 5 === 0));
        if (!keep) return;
        const p = geo.pointAtAltitude(m.altitude);
        if (m.proven) {
          // signposts stand beside the trail so Pip and cairns never cover the label
          if (m.step % 5 === 0) props.append(signpost(geo.clampX(p.x - 54, p.y), p.y, 30, labelOf(m.seconds)));
          else props.append(cairn(p.x, p.y, 20));
        } else {
          props.append(svgEl('circle', {
            cx: p.x, cy: p.y, r: 6, fill: 'none', stroke: '#FFF8EC', 'stroke-width': 4,
            class: 'marker', 'data-step': m.step,
          }));
        }
      });
    }
    for (const c of info.camps ?? []) {
      const p = geo.pointAtAltitude(c.altitude);
      const conquered = c.conqueredAtMs != null;
      const g = svgEl('g', { class: `camp ${conquered ? 'conquered' : ''}`, 'data-camp-id': c.id });
      const s = variant === 'panorama' ? 20 : 34;
      // every prop clamped inside the silhouette — nothing floats in the sky
      g.append(tent(geo.clampX(p.x - s * 0.9, p.y), p.y, s, info.color, conquered));
      if (conquered) {
        g.append(flag(geo.clampX(p.x + s * 0.7, p.y), p.y, s, info.color));
        if (variant === 'full') g.append(campfire(geo.clampX(p.x + s * 1.7, p.y), p.y, s * 0.7));
      }
      if (variant === 'full') {
        g.append(svgEl('text', {
          x: geo.clampX(p.x, p.y), y: p.y + 36, 'text-anchor': 'middle', fill: INK,
          'font-size': info.labelSize ?? 22, 'font-weight': 800, 'font-family': 'inherit',
          stroke: '#FFF8EC', 'stroke-width': 5, 'paint-order': 'stroke', 'stroke-linejoin': 'round',
          text: c.name,
        }));
      }
      props.append(g);
    }
    // summit flag once complete (offset so Pip can stand at the tip beside it)
    if (info.summited) {
      props.append(flag(geo.clampX(geo.peakX + 34, geo.peakY + 30), geo.peakY + 30, variant === 'panorama' ? 24 : 40, info.color, true));
    }
  }

  // anchor group for Pip (positioned by the view)
  svg.append(svgEl('g', { class: 'climber-anchor' }));

  return svg;
}

function labelOf(seconds) {
  const mins = Math.round(seconds / 60);
  return mins < 60 ? `${mins}m` : `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')}`;
}
