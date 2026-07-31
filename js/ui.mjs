// Tiny DOM helpers — no framework, no innerHTML string soup for interactive nodes.

export function el(tag, attrs = {}, ...children) {
  const node = tag.includes(':svg')
    ? document.createElementNS('http://www.w3.org/2000/svg', tag.replace(':svg', ''))
    : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null) continue;
    if (k === 'class') node.setAttribute('class', v);
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (k === 'text') node.textContent = v;
    else node.setAttribute(k, String(v));
  }
  for (const child of children.flat()) {
    if (child == null) continue;
    node.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return node;
}

export function svgEl(tag, attrs = {}, ...children) {
  return el(`${tag}:svg`, attrs, ...children);
}

export function clearNode(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

export const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// duration helper: collapses long animations under reduced motion but keeps them observable
export const dur = (ms, reducedMs = Math.min(ms, 150)) => (REDUCED_MOTION ? reducedMs : ms);
