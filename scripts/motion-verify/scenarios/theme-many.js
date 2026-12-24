'use strict';
// Light ↔ dark with 1, 4 and 6 terminals whose output is running (SET-15,
// WS-19), and with a real pulled-out window beside the main one (DET-04).
// Judged from the windows' own surfaces; nothing is stubbed.
const { park } = require('../lib/steps');
const look = require('../lib/look');
const fx = require('../lib/fixture');
const LINES = 260;
module.exports = {
  name: 'theme-many',
  rows: ['SET-15', 'WS-19', 'DET-04'],
  timeoutSec: 240,
  // MV_VISIBLE=1 shows the window (not focusable, click-through, never activated) so that the cost of really drawing it is in the frame times.
  launch: () => (process.env.MV_VISIBLE === '1' ? { env: { MV_VISIBLE: '1' } } : {}),
  async run({ app, page, ws, t, pause, variant }) {
    const ids = [await ws.activeId()];
    await page.waitFor(i => window.__mv.text(i).trim().length > 0, 'prompt', 20000, ids[0]);
    const win = await look.mainWindow(app);
    let now = variant.theme === 'light' ? 'L' : 'D';
    const other = () => (now === 'D' ? 'L' : 'D');
    await page.hover('[data-theme-toggle]'); await pause(300);
    const press = () => page.mouseClick('[data-theme-toggle]');
    // Frame times around the press, taken in the page.
    const framesStart = () => page.eval(() => {
      const r = window.__mvf = { at: [], press: null, on: true };
      const tick = now => { r.at.push(now); if (r.on) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
      document.querySelector('[data-theme-toggle]').addEventListener('click', () => { if (r.press === null) r.press = performance.now(); }, { capture: true, once: true });
      return true;
    });
    const framesEnd = () => page.eval(() => {
      const r = window.__mvf; r.on = false;
      const d = []; for (let i = 1; i < r.at.length; i++) if (r.at[i] >= r.press && r.at[i - 1] <= r.press + 600) d.push({ at: Math.round(r.at[i - 1] - r.press), ms: Math.round((r.at[i] - r.at[i - 1]) * 10) / 10 });
      const before = []; for (let i = 1; i < r.at.length; i++) if (r.at[i] < r.press) before.push(r.at[i] - r.at[i - 1]);
      return { first: d[0] || null, longest: d.reduce((a, b) => (b.ms > a.ms ? b : a), { ms: 0 }), over34: d.filter(x => x.ms > 34).length, over50: d.filter(x => x.ms > 50).length, count: d.length, longestBefore: Math.round(Math.max(0, ...before) * 10) / 10 };
    });
    const round = async (count, tag) => {
      // Split, so that every terminal is on screen at the same time.
      while (ids.length < count) {
        const known = new Set(ids);
        await page.key('d', { meta: true });
        await page.waitFor(n => document.querySelectorAll('#wbCanvas .wb-pane[data-terminal-id]').length >= n, 'split pane', 30000, ids.length + 1);
        const id = await page.eval(list => [...document.querySelectorAll('#wbCanvas .wb-pane[data-terminal-id]')].map(n => n.dataset.terminalId).find(i => !list.includes(i)), [...known]);
        await page.waitFor(i => window.__mv.text(i).trim().length > 0, 'prompt', 30000, id); ids.push(id);
      }
      await pause(900);
      await page.hover('[data-theme-toggle]'); await pause(500);
      const sizes = async () => JSON.stringify(await page.eval(() => [...document.querySelectorAll('#wbCanvas .wb-pane[data-terminal-id]')].map(n => { const r = n.getBoundingClientRect(), x = n.querySelector('.xterm-screen'); return [Math.round(r.width), Math.round(r.height), x ? x.clientWidth : 0, x ? x.clientHeight : 0].join('x'); })));
      const sizeBefore = await sizes();
      const resizeBefore = (await fx.calls(app, 'terminals:resize')).length;
      for (const id of ids) await ws.typeInto(id, `clear; for i in $(seq 1 ${LINES}); do echo ${tag}-$i-abcdefgh; sleep 0.012; done; echo END-${tag}\r`);
      await pause(700);
      // One point inside each terminal body, at its right edge, clear of the running text.
      const points = await page.eval(() => [...document.querySelectorAll('#wbCanvas .wb-pane[data-terminal-id]')].map(n => { const r = (n.querySelector('.xterm-screen') || n).getBoundingClientRect(); return { x: Math.round(r.right - 6), y: Math.round(r.top + r.height / 2) }; }));
      await framesStart();
      const w = await look.watch(app, win.id, points, press, { count: 46, gapMs: 6 });
      const f = await framesEnd();
      const j = look.judge(w.rows, now, other());
      now = other();
      if (t.reduced) t.state('SET-15', `${count} terminals with output, reduced motion: every terminal has the new look at once`, j.done && j.monotone, j.text.slice(0, 600));
      else t.state('SET-15', `${count} terminals with output: every terminal ends in the new look, none flashes back`, points.length === count && j.done && j.monotone, `${points.length} points; first seen ${j.points.map(p => p.first).join(', ')} ms`, await page.shot(`many-${count}-mid`));
      t.info('SET-15', `${count} terminals with output: frames in the 600 ms after the press`, `first ${f.first ? f.first.ms : '-'} ms, longest ${f.longest.ms} ms at ${f.longest.at} ms, ${f.over34} over 34 ms, ${f.over50} over 50 ms, ${f.count} frames; longest before the press ${f.longestBefore} ms`);
      t.metric(`theme.frames.${count}`, f);
      // Pressed again while the output still runs.
      await pause(500); await press(); await pause(120); await press(); await pause(700);
      await page.waitFor(list => list.every(i => /END-/.test(window.__mv.text(i).split('\n').filter(l => !/echo END/.test(l)).join('\n'))), 'output finished', 30000, ids).catch(() => {});
      await pause(400);
      const texts = []; for (const id of ids) texts.push(await ws.terminalText(id));
      const lost = texts.map(text => { const seen = new Set((text.match(new RegExp(`^${tag}-(\\d+)-abcdefgh\\s*$`, 'gm')) || []).map(l => Number(l.split('-')[1]))); const nums = [...seen].sort((a, b) => a - b); if (!nums.length) return 'none'; let gaps = 0; for (let i = nums[0]; i <= LINES; i++) if (!seen.has(i)) gaps++; return gaps ? `${gaps} missing from ${nums[0]}` : `ok ${nums[0]}-${LINES}`; });
      t.state('WS-19', `${count} terminals: no output line is lost or broken over three changes`, lost.every(x => x.startsWith('ok')) && texts.every(x => new RegExp(`END-${tag}`).test(x)), lost.join(' | '), await page.shot(`many-${count}-end`));
      t.state('WS-19', `${count} terminals: no terminal is resized by the change`, (await fx.calls(app, 'terminals:resize')).length === resizeBefore && (await sizes()) === sizeBefore, `${(await fx.calls(app, 'terminals:resize')).length - resizeBefore} resize calls; sizes ${sizeBefore === (await sizes()) ? 'same' : 'changed'}`);
      await pause(1100);
      const rested = await look.leftovers(page);
      t.calm('SET-15', `${count} terminals: nothing is left after 1 s of rest`, look.clean(rested), JSON.stringify(rested));
    };
    await park(page);
    await round(1, 'one');
    await round(4, 'four');
    await round(6, 'six');

    // ---- A real pulled-out window beside the main one.
    const out = ids[ids.length - 1];
    await page.eval(i => window.WhiteboxWorkspace.popOut(i), out);
    let det;
    try { det = await app.attach(url => /detached\.html/.test(url), 'the pulled-out window', 'detached'); } catch (error) { t.state('DET-04', 'the pulled-out window can be reached', false, String(error.message || error)); return; }
    await pause(2500);
    const wins = await app.control('windows');
    const detWin = (wins.find ? wins : wins.windows || []).find(x => /detached\.html/.test(x.url || ''));
    const dSize = await det.eval(() => ({ w: innerWidth, h: innerHeight }));
    const dPoints = [{ x: dSize.w - 12, y: dSize.h - 12 }, { x: Math.round(dSize.w / 2), y: dSize.h - 12 }];
    const before = await det.eval(() => document.documentElement.dataset.theme);
    await page.hover('[data-theme-toggle]'); await pause(400);
    if (!detWin) { t.state('DET-04', 'the pulled-out window is listed', false, JSON.stringify(wins).slice(0, 300)); return; }
    const w = await look.watch(app, detWin.id, dPoints, press, { count: 46, gapMs: 6 });
    const j = look.judge(w.rows, now, other());
    now = other();
    const after = await det.eval(() => document.documentElement.dataset.theme);
    t.state('DET-04', 'the pulled-out window follows the change and never flashes back', before !== after && j.done && j.monotone, `${before} -> ${after}; ${j.text.slice(0, 500)}`, await det.shot('many-det-after'));
    t.info('DET-04', 'how the pulled-out window changes (it was not pressed there: from its middle, or at once)', `first seen: corner ${j.points[0].first} ms, bottom middle ${j.points[1].first} ms`);
    await pause(1100);
    const dLeft = await look.leftovers(det), mLeft = await look.leftovers(page);
    t.calm('DET-04', 'nothing is left in either window after 1 s of rest', look.clean(dLeft) && look.clean(mLeft), JSON.stringify({ det: dLeft, main: mLeft }));
    const mainPoint = await app.control('pixels', { id: win.id, points: [{ x: 60, y: 400 }] });
    t.state('DET-04', 'both windows end in the same look', look.kind(mainPoint[0].px[0]) === now && look.kind(w.rows[w.rows.length - 1].px[0]) === now, `main ${look.kind(mainPoint[0].px[0])}, pulled-out ${look.kind(w.rows[w.rows.length - 1].px[0])}`);
  },
};
