// Shared sky furniture: the gold sun (top-left, always), drifting ink-outlined clouds,
// and optional fog wisps. Every scene mounts this so the sky is never empty.
import { el, svgEl } from './ui.mjs';

const INK = '#26324B';

function sunSvg() {
  const svg = svgEl('svg', { viewBox: '0 0 120 120', class: 'sun' });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const x1 = 60 + Math.cos(a) * 36;
    const y1 = 60 + Math.sin(a) * 36;
    const x2 = 60 + Math.cos(a) * 52;
    const y2 = 60 + Math.sin(a) * 52;
    svg.append(svgEl('line', {
      x1, y1, x2, y2, stroke: '#F5B833', 'stroke-width': 11, 'stroke-linecap': 'round',
    }));
    svg.append(svgEl('line', {
      x1, y1, x2, y2, stroke: INK, 'stroke-width': 3.5, 'stroke-linecap': 'round', opacity: 0.25,
    }));
  }
  svg.append(svgEl('circle', { cx: 60, cy: 60, r: 27, fill: '#F5B833', stroke: INK, 'stroke-width': 4 }));
  svg.append(svgEl('circle', { cx: 52, cy: 52, r: 7, fill: '#FFD976', opacity: 0.9 }));
  return svg;
}

function cloudSvg() {
  const svg = svgEl('svg', { viewBox: '0 0 160 90' });
  svg.append(svgEl('path', {
    d: 'M 28 66 A 22 22 0 0 1 52 30 A 26 26 0 0 1 102 24 A 20 20 0 0 1 132 66 Z',
    fill: '#FFFFFF', stroke: INK, 'stroke-width': 5, 'stroke-linejoin': 'round',
  }));
  return svg;
}

export function skyFurniture({ fog = false, sun = true } = {}) {
  const wrap = el('div', { class: 'sky-furniture', 'aria-hidden': 'true' });
  if (sun) wrap.append(sunSvg());
  const cloudSpecs = [
    { cls: 'cloud-drift', top: '12%', scale: 1 },
    { cls: 'cloud-drift c2', top: '26%', scale: 0.7 },
    { cls: 'cloud-drift c3', top: '7%', scale: 0.5 },
  ];
  for (const c of cloudSpecs) {
    const node = el('div', { class: `cloud ${c.cls}`, style: `top:${c.top};` });
    node.append(cloudSvg());
    node.style.setProperty('--cloud-scale', c.scale);
    wrap.append(node);
  }
  if (fog) {
    wrap.append(el('div', { class: 'fog', style: 'opacity:0.55;' }));
    wrap.append(el('div', { class: 'fog fog-low', style: 'opacity:0.4;' }));
  }
  return wrap;
}
