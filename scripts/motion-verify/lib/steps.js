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

// The "/" list (CHAT-18, PHONE-19): the choice counts in the step of the key, only the
// highlight travels (M.travel, 180 ms), a held arrow key never waits for it, and the
// highlight can really be seen (colour on the window's surface, chosen row against the next one).
async function slashTravel({ app, pg, t, row, list, pause, winUrl, travels = true }) {
  const chosen = () => pg.eval(s => { const rows = [...document.querySelectorAll(s + ' [role="option"], ' + s + ' [aria-selected]')]; const i = rows.findIndex(n => n.getAttribute('aria-selected') === 'true'); return { i, n: rows.length, text: i >= 0 ? rows[i].textContent.trim().slice(0, 24) : '' }; }, list);
  const c0 = await chosen();
  if (c0.n < 3 || c0.i < 0) { t.info(row, 'the "/" list: travelling highlight', `not looked at: ${JSON.stringify(c0)}`); return; }
  // What a person sees: the chosen row is tinted, the next one is not.
  const win = travels ? (await app.control('windows')).find(w => winUrl.test(w.url || '')) : null; // the emulated phone screen is not captured at its own scale
  if (!win) t.info(row, 'the chosen row of the "/" list (screenshot)', 'see the picture', await pg.shot(`${row.toLowerCase()}-slash-mark`));
  const spots = await pg.eval(s => { const rows = [...document.querySelectorAll(s + ' [aria-selected]')]; const i = rows.findIndex(n => n.getAttribute('aria-selected') === 'true'); const at = n => { const r = n.getBoundingClientRect(); return { x: Math.round(r.left + 5), y: Math.round(r.top + r.height / 2) }; }; return [at(rows[i]), at(rows[i + 1] || rows[i - 1])]; }, list);
  if (win) { const px = (await app.control('pixels', { id: win.id, points: spots }))[0].px; const d = Math.max(...px[0].map((v, k) => Math.abs(v - px[1][k]))); t.state(row, 'the chosen row of the "/" list is visibly marked (its colour differs from the next row)', d >= 4, `chosen ${JSON.stringify(px[0])}, next ${JSON.stringify(px[1])}`, await pg.shot(`${row.toLowerCase()}-slash-mark`)); }
  const o = await pg.observe(`${row.toLowerCase()}-slash-travel`, async () => { await pg.key('ArrowDown'); return chosen(); }, { ms: 500, frames: 4 });
  const c1 = o.actResult || await chosen();
  t.state(row, 'arrow down: the next row is chosen in the step of the key', c1.i === (c0.i + 1) % c0.n, `${c0.i} "${c0.text}" → ${c1.i} "${c1.text}"`);
  const marks = (o.started || []).filter(a => a.duration > 0 && /inset/.test(a.name + a.props.join()));
  if (t.reduced) t.calm(row, 'reduced motion: the highlight is simply on the new row', marks.length === 0, `${marks.length} motions`);
  else if (!travels) t.info(row, 'the highlight on this page (the row does not promise that it travels)', marks.length ? marks.map(a => `${a.props.join('+')} ${a.duration} ms`).join('; ') : 'changes at once');
  else t.checks.push({ row, kind: 'motion', name: 'the highlight travels to the new row (180 ms), once', ok: marks.length === 1 && Math.abs(marks[0].duration - 180) <= 10, note: marks.map(a => `${a.props.join('+')} ${a.duration} ms on ${a.el}`).join('; ') || 'no travelling highlight', evidence: o.frames });
  // Held key: eight presses 30 ms apart, each one counts at once.
  const seen = [];
  for (let k = 0; k < 8; k++) { await pg.key('ArrowDown'); seen.push((await chosen()).i); await pause(30); }
  const want = Array.from({ length: 8 }, (_, k) => (c1.i + 1 + k) % c0.n);
  t.state(row, 'the arrow key held (8 presses, 30 ms apart): every press moves the choice, none waits for the highlight', seen.join() === want.join(), `chosen after each press: ${seen.join(', ')} (of ${c0.n})`);
  await pause(700);
  const running = await pg.eval(() => document.getAnimations().filter(a => a.playState === 'running' && a.effect && a.effect.getTiming().iterations !== Infinity).length);
  t.calm(row, 'after the held key nothing is still running', running === 0, `${running} running`);
}
module.exports = { slashTravel, distinct, sizes, park, refresh, order, open, clickThrough };
