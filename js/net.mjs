import { clock } from './clock.mjs';
import { STANDALONE } from './mode.mjs';
import { localApi } from './localApi.mjs';

async function request(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json();
  clock.sync(json);
  if (!res.ok) {
    const err = new Error(json.error ?? `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return json;
}

// In standalone mode every call runs the in-page engine instead of HTTP — same envelope
// (serverNow/todayIdx for clock.sync), same thrown-error shape (.status).
async function local(op) {
  const json = await op();
  clock.sync(json);
  return json;
}

export const net = STANDALONE
  ? {
      getState: () => local(() => localApi.getState()),
      createGoal: (payload) => local(() => localApi.createGoal(payload)),
      patchGoal: (goalId, patch) => local(() => localApi.patchGoal(goalId, patch)),
      logSession: (goalId, body) => local(() => localApi.logSession(goalId, body)),
      replan: (goalId, body) => local(() => localApi.replan(goalId, body)),
      timerStart: (goalId) => local(() => localApi.timerStart(goalId)),
      timerCancel: () => local(() => localApi.timerCancel()),
      setSettings: (body) => local(() => localApi.setSettings(body)),
      importState: (text) => local(() => localApi.importState(text)),
    }
  : {
      getState: () => request('/api/state'),
      createGoal: (payload) => request('/api/goals', { method: 'POST', body: payload }),
      patchGoal: (goalId, patch) => request(`/api/goals/${goalId}`, { method: 'PATCH', body: patch }),
      logSession: (goalId, body) => request(`/api/goals/${goalId}/sessions`, { method: 'POST', body }),
      replan: (goalId, body) => request(`/api/goals/${goalId}/replan`, { method: 'POST', body }),
      timerStart: (goalId) => request('/api/timer/start', { method: 'POST', body: { goalId } }),
      timerCancel: () => request('/api/timer/cancel', { method: 'POST', body: {} }),
      setSettings: (body) => request('/api/settings', { method: 'POST', body }),
      // no import over the wire: the LAN server owns its state.json
      importState: async () => { throw Object.assign(new Error('import is standalone-only'), { status: 501 }); },
    };
