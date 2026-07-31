import { net } from './net.mjs';

// Single client-side cache of the server view-state + a tiny pub/sub.
// Refetches whenever the app regains focus (the other device may have logged).

let viewState = null;
const listeners = new Set();

function notify() {
  for (const fn of listeners) fn(viewState);
}

export const store = {
  get state() { return viewState; },
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  async refresh() {
    const res = await net.getState();
    viewState = res.state;
    notify();
    return viewState;
  },
  adopt(res) {
    // every mutating endpoint returns the fresh state — adopt it without a second fetch
    if (res?.state) {
      viewState = res.state;
      notify();
    }
    return res;
  },
  goal(goalId) {
    return viewState?.goals.find((g) => g.id === goalId) ?? null;
  },

  async importState(text) { return this.adopt(await net.importState(text)); },
  async createGoal(payload) { return this.adopt(await net.createGoal(payload)); },
  async patchGoal(goalId, patch) { return this.adopt(await net.patchGoal(goalId, patch)); },
  async logSession(goalId, body) { return this.adopt(await net.logSession(goalId, body)); },
  async replan(goalId, body) { return this.adopt(await net.replan(goalId, body)); },
  async timerStart(goalId) { return this.adopt(await net.timerStart(goalId)); },
  async timerCancel() { return this.adopt(await net.timerCancel()); },
  async setSound(soundOn) { return this.adopt(await net.setSettings({ soundOn })); },
};

let focusHooked = false;
export function hookFocusRefresh() {
  if (focusHooked) return;
  focusHooked = true;
  const refetch = () => { store.refresh().catch(() => {}); };
  window.addEventListener('focus', refetch);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refetch();
  });
}
