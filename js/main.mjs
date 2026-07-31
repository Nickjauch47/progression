import { store, hookFocusRefresh } from './store.mjs';
import { renderRange } from './range.mjs';
import { renderGoal, teardownGoalView } from './goalView.mjs';
import { renderWizard } from './wizard.mjs';
import { renderRescue } from './rescue.mjs';
import { sizeFxCanvas } from './celebrate.mjs';
import { unlockOnFirstGesture, setSoundEnabled } from './sfx.mjs';
import { STANDALONE } from './mode.mjs';

const root = () => document.getElementById('app');

let currentRoute = { kind: 'boot' };

function parseHash() {
  const h = location.hash || '#/range';
  const [path, query] = h.slice(1).split('?');
  const parts = path.split('/').filter(Boolean);
  if (parts[0] === 'create') return { kind: 'create' };
  if (parts[0] === 'goal' && parts[1]) {
    return { kind: 'goal', goalId: parts[1], reveal: new URLSearchParams(query ?? '').has('reveal') };
  }
  return { kind: 'range' };
}

function render() {
  if (!store.state) return; // pre-boot events (webkit fires resize during load) must not render
  const route = parseHash();
  currentRoute = route;
  teardownGoalView();
  setSoundEnabled(store.state?.settings?.soundOn !== false);
  if (route.kind === 'create') {
    renderWizard(root());
  } else if (route.kind === 'goal') {
    renderGoal(root(), route.goalId, { reveal: route.reveal });
    if (route.reveal) {
      // one-shot: strip the query so refreshes don't replay the reveal
      history.replaceState(null, '', `#/goal/${route.goalId}`);
    }
  } else {
    renderRange(root());
  }
}

window.addEventListener('hashchange', render);

// Re-render on resize ONLY when the phone/desktop breakpoint flips — iOS fires resize
// for browser-chrome changes, and a blind re-render would destroy open modals and tweens.
let lastIsPhone = window.innerWidth < 700;
window.addEventListener('resize', () => {
  sizeFxCanvas();
  const isPhone = window.innerWidth < 700;
  if (isPhone !== lastIsPhone && currentRoute.kind !== 'create') {
    lastIsPhone = isPhone;
    render();
  }
});

// State pushed from another device / focus refresh: re-render passive views. The goal
// view refreshes too (a timer stopped on the other device must not leave a stale
// overlay) — but never mid-interaction (open modal or a Pip tween in flight).
store.subscribe(() => {
  if (currentRoute.kind === 'range' && !document.getElementById('data-modal')) render();
  if (currentRoute.kind === 'goal' && !document.getElementById('log-modal') && !window.__pipTweening) {
    render();
  }
});

async function boot() {
  sizeFxCanvas();
  unlockOnFirstGesture();
  hookFocusRefresh();
  // keep retrying the first load — a laptop waking before its server does must self-heal.
  // A FATAL error (standalone storage unreadable) stops retrying: rescue screen instead.
  for (let attempt = 0; ; attempt++) {
    try {
      await store.refresh();
      break;
    } catch (err) {
      if (err?.fatal) {
        renderRescue(root(), err);
        return;
      }
      if (attempt === 0) root().textContent = 'waking the mountains…';
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  // a running timer pulls you straight back into that mountain
  const t = store.state.activeTimer;
  if (t && !location.hash.startsWith('#/goal/')) {
    location.hash = `#/goal/${t.goalId}`;
  }
  render();

  // Standalone only: cache the whole app for offline (sw.js sits at the site root, one
  // level above /js/, so its scope covers everything). Registration failure is fine —
  // the app still works online; it just will not survive going offline yet. Once a
  // worker controls the page we never re-register: the browser's own navigation
  // update check picks up new deploys, and skipping register() keeps offline launches
  // free of a doomed sw.js refetch.
  if (STANDALONE && 'serviceWorker' in navigator && !navigator.serviceWorker.controller) {
    navigator.serviceWorker.register(new URL('../sw.js', import.meta.url)).catch(() => {});
  }
}

boot();
