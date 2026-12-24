'use strict';
// Small shared steps for the scenarios.
const distinct = (obs, index, key) => [...new Set((obs.rec.track[index]?.samples || []).filter(s => !s.gone).map(s => s[key]))];
// How many different sizes an element had while the action played. A terminal
// must take its final size once: before, after, nothing in between.
const sizes = (obs, index = 0) => new Set((obs.rec.track[index]?.samples || []).filter(s => !s.gone && s.vis).map(s => `${s.w}x${s.h}`)).size;
// Keep the pointer and the keyboard away, so hover and focus styles do not leak into the next step.
async function park(page) {
  await page.moveTo(900, 500);
  await page.eval(() => { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); });
}
// Text output in a terminal makes the sidebar, pane headers and footer redraw: a refresh, not a change.
async function refresh(page, ws, id, word = 'refresh') {
  await ws.typeInto(id, `echo ${word}-$((1+1))\r`);
  await page.waitFor((i, w) => window.__mv.text(i).includes(w + '-2'), 'terminal output', 10000, id, word);
}
const order = page => page.eval(() => [...document.querySelectorAll('#wbSpaces [data-project-id]')].map(n => n.querySelector('.wb-space strong')?.textContent || ''));
const open = (page, sel) => page.eval(s => Boolean(document.querySelector(s)?.open), sel);
// Whether a click at the middle of `sel` would reach something outside it: a closed dialog must not swallow clicks.
const clickThrough = (page, sel) => page.eval(s => { const el = document.querySelector(s); if (!el) return true; const r = el.getBoundingClientRect(); if (!r.width) return true; const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !hit || !el.contains(hit); }, sel);
module.exports = { distinct, sizes, park, refresh, order, open, clickThrough };
