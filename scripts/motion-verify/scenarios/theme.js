'use strict';
// Light ↔ dark spreading over the window (SET-15, WS-19, rule 13), judged from
// the window's own surface: colours at fixed points, captured in a row while
// the change runs. Real app, real presses.
const { park, open } = require('../lib/steps');
const look = require('../lib/look');
const fx = require('../lib/fixture');
module.exports = {
  name: 'theme',
  rows: ['SET-15', 'WS-19', 'SET-04'],
  timeoutSec: 200,
  async run({ app, page, ws, t, pause, variant }) {
    const first = await ws.activeId();
    await page.waitFor(i => window.__mv.text(i).trim().length > 0, 'prompt', 20000, first);
    const second = await ws.newShell();
    await page.waitFor(i => window.__mv.text(i).trim().length > 0, 'prompt', 20000, second);
    await park(page); await pause(800);
    const win = await look.mainWindow(app);
    const size = await page.eval(() => ({ w: innerWidth, h: innerHeight }));
    const toggle = await page.eval(() => window.__mv.rect('[data-theme-toggle]'));
    // Points on plain backgrounds: near the control, the middle, far away.
    const P = { near: { x: toggle.cx - 120, y: toggle.cy + 22 }, mid: { x: Math.round(size.w / 2), y: Math.round(size.h * 0.62) }, side: { x: 120, y: Math.round(size.h * 0.62) }, far: { x: 60, y: size.h - 70 } };
    const points = [P.near, P.mid, P.side, P.far], names = ['near', 'mid', 'side', 'far'];
    let now = variant.theme === 'light' ? 'L' : 'D';
    const other = () => (now === 'D' ? 'L' : 'D');
    const themeIs = () => page.eval(() => ({ page: document.documentElement.dataset.theme, chosen: window.WhiteboxTheme.getTheme(), pressed: document.querySelector('[data-theme-toggle]').getAttribute('aria-pressed') }));
    const want = c => (c === 'L' ? 'light' : 'dark');
    const rest = async (row, name) => { await pause(1100); const left = await look.leftovers(page); t.calm(row, `${name}: nothing is left after 1 s of rest`, look.clean(left), JSON.stringify(left)); };
    // The pointer already rests on the control, so its own hover colour is not part of what is judged.
    await page.hover('[data-theme-toggle]'); await pause(400);
    const press = () => page.mouseClick('[data-theme-toggle]');
    const base = await app.control('pixels', { id: win.id, points });
    t.state('SET-15', 'before: every sampled point shows the starting look', base[0].px.map(look.kind).join('') === now.repeat(4), `${base[0].px.map(look.kind).join('')} ${JSON.stringify(base[0].px)}`, await page.shot('theme-0-before'));

    // ---- 1. Pointer: the look spreads from the press.
    let resizeBefore = (await fx.calls(app, 'terminals:resize')).length;
    let w = await look.watch(app, win.id, points, press);
    let j = look.judge(w.rows, now, other());
    await pause(300);
    const afterPress = await themeIs();
    if (t.reduced) {
      t.state('SET-15', 'reduced motion: the whole window has the new look at the first picture after the press', j.done && j.monotone && new Set(j.points.map(p => p.first)).size === 1, j.text);
    } else {
      t.state('SET-15', 'pointer: every point ends in the new look and none goes back to the old one (no flash)', j.done && j.monotone, j.text, await page.shot('theme-1-after'));
      t.checks.push({ row: 'SET-15', kind: 'motion', name: 'pointer: the look spreads from the control (near it first, far away last)', ok: j.points[0].first !== null && j.points[3].first !== null && j.points[0].first < j.points[3].first && j.points[3].first - j.points[0].first >= 80 && j.points[3].first <= 700, note: names.map((n, i) => `${n} ${j.points[i].first} ms`).join(', '), evidence: [] });
    }
    t.state('SET-15', 'the choice counts at once: page, control and stored choice agree', afterPress.page === want(other()) && afterPress.chosen === want(other()), JSON.stringify(afterPress));
    now = other();
    await rest('SET-15', 'pointer');
    t.state('WS-19', 'the change resized no terminal', (await fx.calls(app, 'terminals:resize')).length === resizeBefore, `${(await fx.calls(app, 'terminals:resize')).length - resizeBefore} resize calls`);

    // ---- 2. What plays: one spread of 440 ms, and no colour fades of buttons under it.
    let o = await page.observe('theme-2-spread', press, { ms: 800, frames: 8 });
    const all = (o.rec.animations || []).filter(a => a.duration > 0 && a.iterations !== 'infinite');
    const hole = all.filter(a => /clip/i.test(a.props.join()));
    // The pressed control is under the pointer: its hover fill coming back (120 ms) is its own feedback, reported apart.
    const ownHover = a => /wb-theme-button/.test(a.el.split(' > ').slice(-1)[0]) && a.props.join() === 'backgroundColor';
    const colours = all.filter(a => a.props.some(p => /color|background|border|shadow|fill|stroke/i.test(p)) && !/clip/i.test(a.props.join()) && !ownHover(a));
    if (all.some(ownHover)) t.info('WS-19', 'the pressed control fades its own hover fill back in', all.filter(ownHover).map(a => `${a.props.join('+')} ${a.duration} ms`).join('; '));
    if (t.reduced) t.calm('SET-15', 'reduced motion: nothing plays', all.length === 0, all.map(a => `${a.props.join('+')} ${a.duration}`).join('; ') || 'nothing moved');
    else {
      t.checks.push({ row: 'SET-15', kind: 'motion', name: 'one circle opens, 440 ms', ok: hole.length === 1 && Math.abs(hole[0].duration - 440) <= 5, note: hole.map(a => `${a.props.join('+')} ${a.duration} ms on ${a.el}`).join('; ') || 'no clip-path motion', evidence: o.frames });
      t.calm('WS-19', 'buttons, page and terminals change in one step: no colour fades run under the circle', colours.length === 0, [...new Set(colours.map(a => `${a.props.join('+')} ${a.duration} ms on ${a.el.split(' > ').slice(-1)[0]}`))].slice(0, 5).join('; ') || 'no colour transition');
      t.metric?.('theme.spread.2terminals', { longestFrame: o.rec.frames.max, over34: o.rec.frames.over34, over50: o.rec.frames.over50, frames: o.rec.frames.count });
      t.info('SET-15', 'frames during the spread (2 terminals)', `longest ${o.rec.frames.max} ms, ${o.rec.frames.over34} over 34 ms, ${o.rec.frames.over50} over 50 ms, ${o.rec.frames.count} frames`);
    }
    now = other();
    await rest('SET-15', 'second press');

    // ---- 3. Typing and clicking while it spreads.
    await page.eval(i => window.WhiteboxTerminal.focusTerminal(i), second); await pause(200);
    const rowOfFirst = await page.eval(i => window.__mv.rect(`[data-instance="${i}"]`), first);
    await press();
    await pause(70);
    await page.eval(i => window.WhiteboxTerminal.focusTerminal(i), second);
    await page.type('echo mv-$((40+2))'); await page.key('Enter');
    const tClick = Date.now();
    await page.mouseClick(`[data-instance="${first}"]`);
    const selectedAfter = Date.now() - tClick, activeNow = await ws.activeId();
    const mid = await look.leftovers(page);
    t.state('SET-15', 'a click during the spread lands on the real page: the other terminal is selected at once', activeNow === first, `selected ${selectedAfter} ms after the click; spread still running: ${mid.transitionOpen || mid.running.length > 0}`);
    await pause(900);
    t.state('SET-15', 'typing during the spread reached the terminal', /mv-42/.test(await ws.terminalText(second)), (await ws.terminalText(second)).trim().split('\n').slice(-2).join(' / ').slice(0, 80));
    now = other();
    void rowOfFirst;
    await rest('SET-15', 'typing and clicking');

    // ---- 4. Keyboard: from the control.
    await page.eval(() => document.querySelector('[data-theme-toggle]').focus());
    w = await look.watch(app, win.id, points, () => page.key(' '));
    j = look.judge(w.rows, now, other());
    if (t.reduced) t.state('SET-15', 'keyboard, reduced motion: at once', j.done && j.monotone, j.text);
    else {
      t.state('SET-15', 'keyboard: ends in the new look with no flash', j.done && j.monotone, j.text);
      t.checks.push({ row: 'SET-15', kind: 'motion', name: 'keyboard: it spreads from the control that has the focus', ok: j.points[0].first !== null && j.points[3].first !== null && j.points[0].first < j.points[3].first, note: names.map((n, i) => `${n} ${j.points[i].first} ms`).join(', '), evidence: [] });
    }
    t.state('SET-15', 'keyboard: the focus stays on the control', await page.eval(() => document.activeElement === document.querySelector('[data-theme-toggle]')), '');
    now = other();
    await rest('SET-15', 'keyboard');

    // ---- 5. Settings open: the choice there, Escape during the spread.
    await page.click('[data-action="settings"]'); await pause(600);
    await page.eval(() => document.querySelector('#wbSettingsTheme')?.scrollIntoView({ block: 'center' })); await pause(300);
    const dialog = await page.eval(() => window.__mv.rect('#wbSettings'));
    const dPoints = [{ x: dialog.x + 40, y: dialog.y + dialog.h - 30 }, P.side, P.far]; // the dialog's own foot, left of its button
    const radio = index => page.eval(i => { const n = document.querySelectorAll('#wbSettingsTheme [role="radio"]')[i]; n.setAttribute('data-mv-radio', String(i)); return true; }, index);
    const choose = async c => { const i = c === 'L' ? 0 : c === 'D' ? 1 : 2; await radio(i); return page.mouseClick(`[data-mv-radio="${i}"]`); };
    w = await look.watch(app, win.id, dPoints, () => choose(other()));
    j = look.judge(look.relative(w.rows), 'O', 'N'); // the page behind is dimmed by the dialog's backdrop, so it is judged against its own first picture
    const dialogEnd = look.kind(w.rows[w.rows.length - 1].px[0]);
    t.state('SET-15', 'with Settings open: the dialog and the page behind it both change once and never go back (no flash)', j.done && j.monotone && dialogEnd === other(), `dialog ends ${dialogEnd}; ${j.text}`, await page.shot('theme-5-settings'));
    const pillMoves = await page.eval(() => document.querySelector('#wbSettingsTheme [role="radio"][aria-checked="true"]')?.textContent.trim());
    t.state('SET-04', 'the chosen option is marked at once', (now === 'D' ? /라이트|Light/ : /다크|Dark/).test(pillMoves || ''), pillMoves);
    now = other();
    await rest('SET-15', 'Settings open');
    await choose(other());
    await pause(90);
    await page.key('Escape');
    await pause(120);
    const closedMid = !(await open(page, '#wbSettings')), stillSpreading = (await look.leftovers(page));
    t.state('SET-15', 'Escape during the spread closes Settings at once', closedMid, `spread still running: ${stillSpreading.transitionOpen || stillSpreading.running.length > 0}`);
    now = other();
    await pause(700);
    const p5 = await app.control('pixels', { id: win.id, points });
    t.state('SET-15', 'after Escape the whole window has the new look', p5[0].px.map(look.kind).join('') === now.repeat(4), p5[0].px.map(look.kind).join(''));
    await rest('SET-15', 'Escape');

    // ---- 6. Pressed again at different moments: it turns round and ends right.
    for (const gap of [40, 120, 220, 330, 430]) {
      const start = now;
      await press(); await pause(gap); await press();
      await pause(900);
      const state = await themeIs(), px = (await app.control('pixels', { id: win.id, points }))[0].px.map(look.kind).join(''), left = await look.leftovers(page);
      t.state('SET-15', `pressed again after ${gap} ms: back to the look it had, page and surface agree, nothing left`, state.page === want(start) && state.chosen === want(start) && px === start.repeat(4) && look.clean(left), `${JSON.stringify(state)} surface ${px} ${look.clean(left) ? '' : JSON.stringify(left)}`);
    }
    // A reversal watched on the surface: no point may show a third state.
    if (!t.reduced) {
      w = await look.watch(app, win.id, points, async () => { await press(); await pause(170); await press(); }, { count: 60 });
      const seqs = names.map((n, i) => `${n} ${w.rows.map(r => r.looks[i]).join('')}`);
      const runs = i => w.rows.map(r => r.looks[i]).join('').replace(/\?/g, '').replace(/(.)\1+/g, '$1');
      t.state('SET-15', 'turned round at 170 ms: each point changes at most once each way and ends in the look it had', [0, 1, 2, 3].every(i => runs(i).length <= 3 && runs(i).endsWith(now)), seqs.join(' | '));
      await pause(700);
    }
    // 20 quick presses.
    const start20 = now;
    o = await page.observe('theme-6-twenty', async () => { for (let i = 0; i < 20; i++) { await press(); await pause(22); } }, { ms: 1500, frames: 6 });
    const s20 = await themeIs(), px20 = (await app.control('pixels', { id: win.id, points }))[0].px.map(look.kind).join('');
    t.state('SET-15', '20 quick presses end on the look it had (an even number), page and surface agree', s20.page === want(start20) && s20.chosen === want(start20) && px20 === start20.repeat(4), `${JSON.stringify(s20)} surface ${px20}; longest frame ${o.rec.frames.max} ms`, await page.shot('theme-6-twenty'));
    await rest('SET-15', '20 quick presses');
    // An odd number, to end on the other look.
    for (let i = 0; i < 7; i++) { await press(); await pause(35); }
    await pause(1000);
    now = other();
    const s7 = await themeIs(), px7 = (await app.control('pixels', { id: win.id, points }))[0].px.map(look.kind).join('');
    t.state('SET-15', '7 quick presses end on the other look', s7.page === want(now) && px7 === now.repeat(4), `${JSON.stringify(s7)} surface ${px7}`);
    await rest('SET-15', '7 quick presses');

    // ---- 7. Changed by the system: "시스템" is chosen, then the system's look changes.
    await page.click('[data-action="settings"]'); await pause(500);
    await page.eval(() => document.querySelector('#wbSettingsTheme')?.scrollIntoView({ block: 'center' })); await pause(200);
    const scheme = c => page.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: t.reduced ? 'reduce' : 'no-preference' }, { name: 'prefers-color-scheme', value: want(c) }] });
    await scheme(now); await pause(300);
    await choose('S'); await pause(700);
    await page.key('Escape'); await pause(400);
    const sys0 = await themeIs();
    w = await look.watch(app, win.id, [P.mid, P.far, P.near], () => scheme(other()));
    j = look.judge(w.rows, now, other());
    if ((await themeIs()).page === want(other())) {
      if (t.reduced) t.state('SET-15', 'system change, reduced motion: at once', j.done && j.monotone, j.text);
      else {
        t.state('SET-15', 'system change: ends in the new look with no flash', j.done && j.monotone, j.text, await page.shot('theme-7-system'));
        t.checks.push({ row: 'SET-15', kind: 'motion', name: 'system change: it spreads from the middle of the window', ok: j.points[0].first !== null && j.points[1].first !== null && j.points[0].first < j.points[1].first, note: `middle ${j.points[0].first} ms, corner ${j.points[1].first} ms, near the control ${j.points[2].first} ms`, evidence: [] });
      }
      now = other();
    } else t.info('SET-15', 'system change', `the page did not follow the emulated system look: before ${JSON.stringify(sys0)}, after ${JSON.stringify(await themeIs())}`);
    await rest('SET-15', 'system change');
  },
};
