// Client clock, slaved to the server: every API envelope carries serverNow + todayIdx.
// Domain logic NEVER trusts raw Date.now(); rAF time is for animation only.

let offsetMs = 0;
let serverTodayIdx = null;

export const clock = {
  sync(envelope) {
    if (typeof envelope?.serverNow === 'number') {
      offsetMs = envelope.serverNow - Date.now();
    }
    if (typeof envelope?.todayIdx === 'number') {
      serverTodayIdx = envelope.todayIdx;
    }
  },
  now() {
    return Date.now() + offsetMs;
  },
  todayIdx() {
    return serverTodayIdx;
  },
};
