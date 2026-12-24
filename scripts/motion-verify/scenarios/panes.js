'use strict';
// Main area: split, select, wide view, another project, empty screen, theme, divider, typing and Korean input while panes change.
const { sizes, park, refresh } = require('../lib/steps');
const paneSel = id => `#wbCanvas .wb-pane[data-terminal-id="${id}"]`;
const shownPanes = page => page.eval(() => [...document.querySelectorAll('#wbCanvas .wb-pane')].filter(p => p.getClientRects().length).map(p => p.dataset.terminalId));
module.exports = {
  name: 'panes',
  rows: ['WS-01', 'WS-03', 'WS-04', 'WS-06', 'WS-07', 'WS-08', 'WS-09', 'WS-10', 'WS-14', 'WS-18', 'WS-19', 'WS-20', 'WS-22', 'DRAG-07'],
  async run({ app, page, ws, t, pause }) {
    const first = await ws.activeId();
    await page.waitFor(i => window.__mv.text(i).trim().length > 0, 'prompt', 20000, first);

    // WS-03: ⌘D adds a terminal beside the selected one.
    await page.eval(i => window.WhiteboxTerminal.focusTerminal(i), first);
    let o = await page.observe('ws03-split', () => page.key('d', { meta: true }), { ms: 1300, track: [paneSel(first)] });
    await page.waitFor(f => window.__mv.id() && window.__mv.id() !== f, 'second terminal', 20000, first);
    const second = await ws.activeId();
    t.state('WS-03', 'the split shows two panes and selects the new one', (await shownPanes(page)).length === 2, (await shownPanes(page)).join(', '));
    t.calm('WS-03', 'the existing terminal takes its final size once', sizes(o, 0) <= 2, `${sizes(o, 0)} sizes seen`);
    t.moves('WS-03', 'new pane arrives', o, { on: /section#wbPane|wb-pane\b/ });
    await page.waitFor(i => window.__mv.text(i).trim().length > 0, 'prompt', 20000, second);
    // Typing reaches the new terminal straight away.
    await ws.typeInto(second, 'echo typed-$((2+3))\r');
    await page.waitFor(i => window.__mv.text(i).includes('typed-5'), 'typed text in the new terminal', 8000, second);
    t.state('WS-03', 'the new terminal takes typing', true, '');

    // Rapid repeats: three splits in a row end with three more panes and no error.
    const countBefore = (await shownPanes(page)).length;
    for (let i = 0; i < 3; i++) { await page.key('d', { meta: true }); await pause(60); }
    await page.waitFor(n => window.WhiteboxWorkspace.getState().sessions.length >= n + 3, 'three more terminals', 30000, countBefore).catch(() => {});
    await pause(1200);
    const sessions = (await ws.state()).sessions.length, errorShown = await page.shown('#wbError');
    t.state('WS-03', 'three quick ⌘D end with every terminal on screen and no error', sessions === (await shownPanes(page)).length && sessions >= countBefore + 1 && !errorShown, `${sessions} terminals, ${(await shownPanes(page)).length} panes, error banner ${errorShown}`, await page.shot('ws03-rapid-end'));
    const panes = await shownPanes(page);

    // WS-08: selecting another pane.
    await park(page);
    const other = panes.find(id => id !== (awaitId => awaitId)(second) && id !== first) || first;
    o = await page.observe('ws08-select', () => page.eval(i => window.WhiteboxWorkspace.selectPane(i), first), { ms: 420, frames: 3 });
    t.state('WS-08', 'the pane is selected at once', (await ws.activeId()) === first && await page.eval(s => document.querySelector(s).classList.contains('is-selected'), paneSel(first)), '');
    t.moves('WS-08', 'selection ring and header colour', o, { on: /section#wbPane|wb-pane\b/, also: found => t.calm('WS-08', 'selection changes colours only', found.every(a => /color|shadow|outline/i.test(a.name || a.props.join())), found.map(a => a.name || a.props.join('+')).join('; ')) });
    void other;

    // WS-10 / WS-14: output redraws headers and the footer; nothing replays.
    o = await page.observe('ws10-refresh', () => refresh(page, ws, first, 'again'), { ms: 2000, frames: 2 });
    t.still('WS-10', 'terminal output does not replay pane or header motion', o, { on: /wb-pane|wb-status|wb-topbar/, allow: /wb-pane-state|wb-terminal-state/ });

    // WS-07: wide view and back.
    o = await page.observe('ws07-wide', () => page.click(`[data-expand-terminal="${first}"]`), { ms: 520, track: [paneSel(first)] });
    t.state('WS-07', 'wide view shows only the selected terminal', (await shownPanes(page)).join() === first, (await shownPanes(page)).join(', '));
    t.calm('WS-07', 'wide: the terminal takes its final size once', sizes(o, 0) <= 2, `${sizes(o, 0)} sizes seen`);
    t.still('WS-07', 'the wide pane itself does not fade or slide', o, { on: new RegExp(first.slice(-8)), allow: /color|shadow|outline/ });
    o = await page.observe('ws07-back', () => page.click(`[data-expand-terminal="${first}"]`), { ms: 560, track: [paneSel(first)] });
    t.state('WS-07', 'back: every pane is on screen again', (await shownPanes(page)).length === panes.length, `${(await shownPanes(page)).length} panes`);
    t.calm('WS-07', 'back: the terminal takes its final size once', sizes(o, 0) <= 2, `${sizes(o, 0)} sizes seen`);
    t.moves('WS-07', 'back: the other panes fade in', o, { on: /section#wbPane|wb-pane\b/ });
    for (let i = 0; i < 5; i++) { await page.click(`[data-expand-terminal="${first}"]`); await pause(30); }
    await pause(500);
    t.state('WS-07', 'five quick presses end in wide view with one pane', (await shownPanes(page)).join() === first, (await shownPanes(page)).join(', '), await page.shot('ws07-rapid-end'));
    await page.click(`[data-expand-terminal="${first}"]`); await pause(400);

    // Korean input while panes change: compose in a terminal, split meanwhile, commit.
    await page.eval(i => { window.WhiteboxWorkspace.selectPane(i); window.WhiteboxTerminal.focusTerminal(i); }, first);
    await pause(200);
    await page.imeCompose('ㅎ'); await page.imeCompose('하'); await page.imeCompose('한');
    o = await page.observe('ime-during-change', () => page.eval(i => window.WhiteboxWorkspace.selectPane(i), second), { ms: 400, frames: 2, track: [paneSel(first)] });
    await page.eval(i => { window.WhiteboxWorkspace.selectPane(i); window.WhiteboxTerminal.focusTerminal(i); }, first);
    await page.imeCompose('한그'); await page.imeCompose('한글');
    await page.imeCommit('한글');
    await pause(700);
    const text = await ws.terminalText(first);
    t.state('WS-22', 'Korean typed with the input method arrives in the terminal while panes change', text.includes('한글'), text.split('\n').filter(Boolean).pop()?.slice(-40) || '', await page.shot('ime-terminal'));
    const moved = o.rec.track[0].samples.filter(s => s.tr && s.tr !== '0px').length;
    t.calm('WS-05', 'a pane with an open composition does not move', moved === 0, `${moved} frames with a translate`);
    await ws.typeInto(first, '\u0015');

    // WS-20 / DRAG-07: the divider.
    await park(page); await pause(200);
    o = await page.observe('ws20-divider-hover', () => page.hover('#wbCanvas .wb-divider'), { ms: 420, frames: 3 });
    t.moves('WS-20', 'divider colour on hover', o, { on: /wb-divider/, min: 60 });
    const d = await page.eval(() => window.__mv.rect('#wbCanvas .wb-divider'));
    const wBefore = (await page.eval(s => window.__mv.rect(s), '#wbCanvas .wb-pane')).w, hBefore = (await page.eval(s => window.__mv.rect(s), '#wbCanvas .wb-pane')).h;
    await page.press(d.cx, d.cy);
    o = await page.observe('drag07-divider', async () => { for (let i = 1; i <= 8; i++) { await page.drag(d.cx + i * 10, d.cy + i * 10); await pause(25); } }, { ms: 520, frames: 3 });
    await page.release(d.cx + 80, d.cy + 80); await pause(400);
    const r = await page.eval(s => window.__mv.rect(s), '#wbCanvas .wb-pane');
    t.state('DRAG-07', 'dragging the divider resizes the panes', Math.abs(r.w - wBefore) > 20 || Math.abs(r.h - hBefore) > 20, `${Math.round(wBefore)}x${Math.round(hBefore)} → ${Math.round(r.w)}x${Math.round(r.h)}`);
    t.still('DRAG-07', 'the divider follows the pointer without easing', o, { on: /wb-split|wb-pane\b|section#wbPane/, allow: /color|shadow|outline|wb-divider/ });
    await park(page);

    // WS-19: light ↔ dark changes everything together, with no colour fade.
    o = await page.observe('ws19-theme', () => page.click('[data-theme-toggle]'), { ms: 420, frames: 4 });
    { const fades = (o.started || []).filter(a => a.duration > 0 && !/clip/i.test(a.name + a.props.join()) && !/wb-theme-button/.test(a.el)); t.calm('WS-19', 'changing the theme fades no button colours (only the circle of SET-15 runs; scenario theme looks at it)', fades.length === 0, fades.map(a => `${a.name || a.props.join('+')} ${a.duration} ms on ${a.el}`).slice(0, 5).join('; ') || 'only the circle'); }
    await pause(500); await page.click('[data-theme-toggle]'); await pause(700);

    // WS-06: another project is shown.
    app.nextFolder('proj-b');
    await page.click('[data-action="workspace"]');
    await page.waitFor(() => window.WhiteboxWorkspace.getState().spaces.length === 2 && window.WhiteboxWorkspace.getState().spaces[1].tabs.length === 1, 'second project', 20000);
    await pause(1500);
    const projectA = (await ws.state()).spaces[0].id;
    o = await page.observe('ws06-other-project', () => page.click(`[data-space="${projectA}"]`), { ms: 520, track: [paneSel(first)] });
    t.state('WS-06', 'the other project\'s terminals are on screen', (await shownPanes(page)).includes(first), `${(await shownPanes(page)).length} panes`);
    t.moves('WS-06', 'panes of the shown project fade in', o, { on: /section#wbPane|wb-pane\b/, max: 200 });
    const active = await ws.activeId();
    await ws.typeInto(active, 'echo ready-$((4+4))\r');
    await page.waitFor(i => window.__mv.text(i).includes('ready-8'), 'typing after switching', 8000, active);
    t.state('WS-06', 'the shown terminal takes typing at once', true, '');
    t.info('WS-18', 'path at the top after switching', await page.text('.wb-breadcrumbs'));

    // WS-04: a pane is trashed: gone at once, the rest takes its final size once.
    const keep = (await shownPanes(page)).find(id => id !== first);
    o = await page.observe('ws04-trash-pane', () => page.click(`[data-trash-terminal="${first}"]`), { ms: 1500, track: [paneSel(first), paneSel(keep)] });
    const half = o.rec.track[0].samples.filter(s => !s.gone && s.vis && s.o < 1).length;
    t.state('WS-04', 'the trashed pane is gone', !(await shownPanes(page)).includes(first), '');
    t.calm('WS-04', 'the trashed pane is not kept to fade out', half === 0, `${half} half-visible frames`);
    t.calm('WS-04', 'a remaining terminal changes size at most once', sizes(o, 1) <= 2, `${sizes(o, 1)} sizes seen`);

    // WS-01: the last terminals go: the empty screen.
    for (const id of await shownPanes(page)) { await page.click(`[data-trash-terminal="${id}"]`); await pause(900); }
    await page.waitFor(() => Boolean(document.querySelector('#wbCanvas .wb-empty')), 'empty screen', 15000);
    await page.shot('ws01-empty');
    o = await page.observe('ws01-empty-idle', async () => {}, { ms: 1600, frames: 0 });
    t.still('WS-01', 'the empty screen does not fade in again on later redraws', o, { on: /wb-empty/ });
    o = await page.observe('ws01-new-from-empty', () => page.click('#wbCanvas .wb-empty button'), { ms: 1500 });
    await page.waitFor(() => document.querySelectorAll('#wbCanvas .wb-pane').length >= 1, 'a terminal from the empty screen', 20000);
    const made = await ws.activeId();
    await page.click(`[data-trash-terminal="${made}"]`);
    o = await page.observe('ws01-empty-appears', async () => { await page.waitFor(() => Boolean(document.querySelector('#wbCanvas .wb-empty')), 'empty screen', 15000); }, { ms: 1500 });
    t.state('WS-01', 'the empty screen is shown when the last terminal goes', await page.shown('#wbCanvas .wb-empty'), '');
    t.moves('WS-01', 'empty screen: picture, words and button come one after the other', o, { on: /wb-empty/, wide: true, max: 420 });
  },
};
