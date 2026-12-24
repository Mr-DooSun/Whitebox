'use strict';
// What a person sees of the light/dark change: colours on the window's surface
// at fixed points, captured many times in a row by the launcher, and what is
// left in the page afterwards.
const lum = ([r, g, b]) => 0.299 * r + 0.587 * g + 0.114 * b;
const kind = px => { const l = lum(px); return l < 95 ? 'D' : l > 150 ? 'L' : '?'; };
async function mainWindow(app) { return (await app.control('windows')).find(w => /index\.html/.test(w.url)); }
// Starts capturing, runs `act`, and returns one row per capture: { ms since act, looks: 'DDLL…' per point }.
async function watch(app, winId, points, act, { count = 46, gapMs = 6 } = {}) {
  const burst = app.control('pixels', { id: winId, points, count, gapMs });
  await new Promise(resolve => setTimeout(resolve, 90)); // the first captures show the old look
  const t0 = Date.now();
  const result = await act();
  const rows = (await burst).map(row => ({ ms: row.t - t0, looks: row.px.map(kind).join(''), px: row.px }));
  return { t0, rows, result };
}
// For a change from `from` to `to` ('D' or 'L'): per point, when it first showed the new look and whether it ever went back.
function judge(rows, from, to) {
  const n = rows[0].looks.length, points = [];
  for (let i = 0; i < n; i++) {
    const seq = rows.map(r => r.looks[i]);
    const first = seq.indexOf(to), back = first >= 0 && seq.slice(first).some(c => c !== to);
    points.push({ first: first < 0 ? null : rows[first].ms, back, end: seq[seq.length - 1], seq: seq.join('') });
  }
  return { points, monotone: points.every(p => !p.back), done: points.every(p => p.end === to), text: rows.map(r => `${r.ms}:${r.looks}`).join(' ') };
}
// What is still in the page that only a motion should have put there.
const leftovers = page => page.eval(() => ({
  running: document.getAnimations().filter(a => a.playState === 'running' && a.effect && a.effect.getTiming().iterations !== Infinity).map(a => `${a.animationName || a.transitionProperty || Object.keys(a.effect.getKeyframes()[0] || {}).filter(k => !['offset', 'easing', 'composite', 'computedOffset'].includes(k)).join('+')} on ${a.effect.pseudoElement || ''}${a.effect.target ? a.effect.target.tagName.toLowerCase() + (a.effect.target.id ? '#' + a.effect.target.id : '') : ''}`),
  pictures: [...document.body.children].filter(n => n.shadowRoot && n.inert).length,
  spread: 'motionSpread' in document.documentElement.dataset,
  switching: 'themeSwitching' in document.documentElement.dataset,
  transitionOpen: Boolean(document.activeViewTransition),
}));
const clean = left => left.running.length === 0 && left.pictures === 0 && !left.spread && !left.switching && !left.transitionOpen;
// A leaving picture must not take a click: what is under the point is a real element of the page.
const hitReal = (page, x, y) => page.eval((px, py) => { const n = document.elementFromPoint(px, py); return Boolean(n) && !n.shadowRoot && !(n.inert && n.parentElement === document.body); }, x, y);
function relative(rows) {
  const base = rows[0].px.map(lum);
  return rows.map(r => ({ ms: r.ms, px: r.px, looks: r.px.map((p, i) => (Math.abs(lum(p) - base[i]) <= 14 ? 'O' : 'N')).join('') }));
}
module.exports = { relative, lum, kind, mainWindow, watch, judge, leftovers, clean, hitReal };
