'use strict';
// Stand-in states for rows the real app cannot be put into safely. The pages
// are the real ones; only answers of the main process are held back, replaced
// or changed, and events are pushed, through the launcher's control port.
const work = (app, byTerminal) => app.control('ipc', { channel: 'terminals:collaboration', mode: 'map', fn: `(result, args) => {
  const inject = ${JSON.stringify(byTerminal)};
  for (const panel of (result && result.panels) || []) for (const member of panel.members || []) {
    const add = inject[member.id];
    if (add) member.activity = { ...(member.activity || {}), creationId: member.creationId, pid: member.pid, ...add };
  }
  return result;
}` });
const hold = (app, channel) => app.control('ipc', { channel, mode: 'hold' });
const answer = (app, channel, value) => app.control('ipc', { channel, mode: 'answer', value });
const fail = (app, channel, message) => app.control('ipc', { channel, mode: 'error', value: message });
const pass = (app, channel) => app.control('ipcRelease', { channel });
const push = (app, channel, payload, id) => app.control('send', { channel, payload, id });
const calls = (app, channel) => app.control('ipcCalls', { channel });
// Finite motions on elements matching `on`, as short text.
const list = (obs, on) => (obs.started || []).filter(a => a.duration > 0 && a.iterations !== 'infinite' && (!on || on.test(a.el))).map(a => `${Math.round(a.t)} ms ${a.name || a.props.join('+')} ${a.duration} ms on ${a.el.split(' > ').slice(-1)[0]}`);
module.exports = { work, hold, answer, fail, pass, push, calls, list };
