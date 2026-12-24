'use strict';
// Sidebar: projects, panels, terminal rows, hover buttons, hiding the sidebar.
const { sizes, park, refresh, order, open } = require('../lib/steps');
module.exports = {
  name: 'sidebar',
  rows: ['SIDE-01', 'SIDE-02', 'SIDE-03', 'SIDE-04', 'SIDE-05', 'SIDE-06', 'SIDE-12', 'SIDE-13', 'SIDE-14', 'SIDE-20', 'SIDE-21', 'SIDE-24', 'DLG-02', 'WS-23'],
  async run({ app, page, ws, t, pause }) {
    const first = await ws.activeId();
    await page.shot('0-start');

    // SIDE-14: a terminal row is added by a real change.
    let o = await page.observe('side14-row-added', () => page.eval('window.WhiteboxWorkspace.createTerminal().then(() => true)'), { ms: 1400 });
    const second = await ws.activeId();
    t.state('SIDE-14', 'the new terminal is in the list and selected', second !== first && await page.exists(`[data-instance="${second}"]`), second);
    t.moves('SIDE-14', 'terminal row added', o, { on: /wb-instance|wb-panel-members/, props: /^inset$/ });
    await page.waitFor(i => window.__mv.text(i).trim().length > 0, 'prompt', 20000, second);

    // A refresh is not a change: terminal output redraws the list, nothing may play.
    await park(page); await pause(500);
    o = await page.observe('refresh-no-replay', () => refresh(page, ws, second), { ms: 2200, frames: 2 });
    t.still('SIDE-14', 'terminal output (a redraw) does not replay the row arrival', o, { on: /nav#wbSpaces|#wbInstances/ });
    t.still('WS-03', 'terminal output does not replay pane motion', o, { on: /section#wbPane|wb-pane/, allow: /wb-pane-state|wb-terminal-state/ });

    // SIDE-01: close and open a project.
    o = await page.observe('side01-close', () => page.click('[data-toggle-project]'), { ms: 420, track: ['.wb-instance-row'] });
    const goneAt = o.rec.track[0].samples.find(s => s.gone || !s.vis || s.h === 0)?.t;
    t.state('SIDE-01', 'closing hides the panels at once (within two frames)', goneAt != null && goneAt < 50, `rows gone ${goneAt} ms after the click`, o.frames);
    o = await page.observe('side01-open', () => page.click('[data-toggle-project]'), { ms: 520 });
    t.state('SIDE-01', 'opened again: rows are back', await page.shown('.wb-instance-row'), '');
    t.moves('SIDE-01', 'project opened: panels arrive', o, { on: /wb-panel-group|wb-project-terminals|wb-instance|wb-project\b/ });
    t.moves('SIDE-01', 'project opened: chevron turns', o, { on: /wb-project-toggle/, wide: true });
    // Rapid repeats end in the right state.
    await page.eval(async () => { const b = () => document.querySelector('[data-toggle-project]'); for (let i = 0; i < 7; i++) { b().click(); await new Promise(r => setTimeout(r, 25)); } });
    await pause(500);
    const expanded = await page.eval(() => document.querySelector('[data-toggle-project]').getAttribute('aria-expanded'));
    t.state('SIDE-01', 'seven quick toggles end closed, with no row left on screen', expanded === 'false' && !(await page.shown('.wb-instance-row')), `aria-expanded ${expanded}`, await page.shot('side01-rapid-end'));
    await page.click('[data-toggle-project]'); await pause(400);
    o = await page.observe('side01-idle', async () => {}, { ms: 1500, frames: 0 });
    t.still('SIDE-01', 'nothing keeps moving after the project is open', o, {});

    // SIDE-02: a project is added (the folder dialog is answered by the harness).
    app.nextFolder('proj-b');
    o = await page.observe('side02-project-added', () => page.click('[data-action="workspace"]'), { ms: 900 });
    await page.waitFor(() => window.WhiteboxWorkspace.getState().spaces.length === 2 && window.WhiteboxWorkspace.getState().spaces[1].tabs.length === 1, 'second project with its terminal', 20000);
    t.state('SIDE-02', 'the project is listed', (await order(page)).includes('proj-b'), (await order(page)).join(', '));
    t.moves('SIDE-02', 'project added', o, { on: /wb-project|nav#wbSpaces/ });
    await pause(1200);

    // SIDE-13: a panel is added to a project.
    const projectB = await page.eval(() => window.WhiteboxWorkspace.getState().spaces[1].id);
    o = await page.observe('side13-panel-added', () => page.click(`[data-new-panel="${projectB}"]`), { ms: 1500, frames: 8, track: ['#wbCanvas .wb-creating', '#wbSpaces [aria-busy="true"]'] });
    {
      // WS-02 / SIDE-13: what is on screen while the panel is being created.
      const creating = o.rec.track[0].samples.filter(x => !x.gone && x.vis), placeholder = o.rec.track[1].samples.filter(x => !x.gone && x.vis);
      t.info('WS-02', '"패널 생성 중…" while the panel was created', creating.length ? `on screen for ${creating.length} frames, opacity ${[...new Set(creating.map(x => x.o))].slice(0, 6).join(' → ')}` : 'never on screen in this run (the panel connected within a frame)');
      t.info('SIDE-13', '"터미널 연결 중…" placeholder row', placeholder.length ? `on screen for ${placeholder.length} frames, opacity ${[...new Set(placeholder.map(x => x.o))].slice(0, 6).join(' → ')}` : 'never on screen in this run');
      if (creating.length) { const starts = (o.started || []).filter(x => x.duration > 0 && /wb-creating|wb-empty/.test(x.el)); t.calm('WS-02', '"패널 생성 중…" fades in at most once', starts.filter(x => /opacity/.test(x.name + x.props.join())).length <= 1, `${starts.length} motions`); }
    }
    await page.waitFor(() => window.WhiteboxWorkspace.getState().spaces[1].tabs.length === 2, 'second panel', 20000);
    t.moves('SIDE-13', 'panel added', o, { on: /wb-panel-group|wb-project-terminals|wb-instance/, props: /^inset$/ });
    await pause(1500);

    // A press right after a project opens must act on what is under the pointer at that moment,
    // never on something the person did not see there.
    {
      const projectA = await page.eval(() => document.querySelector('#wbSpaces [data-project-id]').dataset.projectId);
      const toggle = `#wbSpaces [data-toggle-project="${projectA}"]`;
      if ((await page.eval(s => document.querySelector(s).getAttribute('aria-expanded'), toggle)) === 'true') { await page.click(toggle); await pause(400); }
      // Where the second project's row is while the first is closed: after opening, other rows travel through this point.
      const spot = await page.eval(() => { const r = document.querySelectorAll('#wbSpaces [data-project-id]')[1].querySelector('.wb-space').getBoundingClientRect(); return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; });
      const outcomes = [];
      for (const delay of [20, 70, 130, 200]) {
        await page.click(toggle);
        await pause(delay);
        const seen = await page.eval((x, y) => { const el = document.elementFromPoint(x, y); const hit = el?.closest('[data-instance], [data-space], [data-toggle-project], [data-new-panel], [data-add-panel-terminal], [data-trash-terminal], [data-remove-project], [data-panel-color], button'); return hit ? { what: window.__mv.describe(hit), instance: hit.dataset.instance || '', space: hit.dataset.space || '', harmless: Boolean(hit.dataset.instance || hit.dataset.space) } : { what: 'nothing', harmless: true }; }, spot.cx, spot.cy);
        const before = await page.eval(() => { const s = window.WhiteboxWorkspace.getState(); return { active: s.activeId, space: s.selectedSpace, sessions: s.sessions.length, trash: s.trash.length, spaces: s.spaces.length, dialogs: document.querySelectorAll('dialog[open]').length }; });
        await page.press(spot.cx, spot.cy); await page.release(spot.cx, spot.cy);
        await pause(450);
        const after = await page.eval(() => { const s = window.WhiteboxWorkspace.getState(); return { active: s.activeId, space: s.selectedSpace, sessions: s.sessions.length, trash: s.trash.length, spaces: s.spaces.length, dialogs: document.querySelectorAll('dialog[open]').length }; });
        const matches = seen.instance ? after.active === seen.instance : seen.space ? after.space === seen.space : true;
        const destructive = after.sessions !== before.sessions || after.trash !== before.trash || after.spaces !== before.spaces || after.dialogs !== before.dialogs;
        outcomes.push({ delay, seen: seen.what.slice(0, 60), matches, destructive: destructive && seen.harmless });
        if (after.dialogs) { await page.key('Escape'); await pause(150); }
        if ((await page.eval(s => document.querySelector(s)?.getAttribute('aria-expanded'), toggle)) === 'true') { await page.click(toggle); await pause(400); }
        await park(page);
      }
      t.state('SIDE-01', 'a press 20-200 ms after a project opens acts on what was under the pointer then, and on nothing else', outcomes.every(x => x.matches && !x.destructive), JSON.stringify(outcomes), await page.shot('side01-press-during-open'));
      if ((await page.eval(s => document.querySelector(s).getAttribute('aria-expanded'), toggle)) !== 'true') { await page.click(toggle); await pause(400); }
    }

    // SIDE-04: Alt+ArrowUp moves the project; focus stays on it.
    await page.eval(() => [...document.querySelectorAll('#wbSpaces .wb-space')].pop().focus());
    const before = await order(page);
    o = await page.observe('side04-reorder', () => page.key('ArrowUp', { alt: true }), { ms: 620 });
    const after = await order(page);
    t.state('SIDE-04', 'Alt+ArrowUp moved the project up', after[0] === before[1] && after[1] === before[0], `${before.join(', ')} → ${after.join(', ')}`);
    const focus = await page.eval(() => document.activeElement?.closest('[data-project-id]')?.querySelector('.wb-space strong')?.textContent || '');
    t.state('SIDE-04', 'keyboard focus stays on the moved project', focus === before[1], `focus on "${focus}"`);
    t.moves('SIDE-04', 'projects slide to the new place', o, { on: /wb-project/, also: found => t.calm('SIDE-04', 'the slide uses translate', found.some(a => a.props.includes('translate') || a.props.includes('transform')), found.map(a => a.props.join('+')).join('; ')) });
    // Repeats must end right: four quick moves bring it back where it was twice over.
    for (const key of ['ArrowDown', 'ArrowUp', 'ArrowDown', 'ArrowUp']) { await page.key(key, { alt: true }); await pause(30); }
    await pause(500);
    t.state('SIDE-04', 'four quick Alt+Arrow moves end in the same order', JSON.stringify(await order(page)) === JSON.stringify(after), (await order(page)).join(', '), await page.shot('side04-rapid-end'));

    // SIDE-20 / SIDE-12: hover-only buttons. The 350 ms wait stays, also with reduced motion.
    await park(page); await pause(500);
    o = await page.observe('side20-hover-wait', () => page.hover('#wbSpaces [data-project-id]:last-child .wb-space'), { ms: 800, frames: 3, track: ['#wbSpaces [data-project-id]:last-child .wb-project-add'] });
    const shownAt = o.rec.track[0].samples.find(s => s.vis)?.t;
    t.calm('SIDE-20', 'the "새 패널" button appears only after the 350 ms hover wait', shownAt != null && shownAt >= 300 && shownAt <= 520, `visible ${shownAt} ms after the pointer arrived`, o.frames);
    await park(page); await pause(300);
    const idleRow = '#wbSpaces .wb-instance:not(.active)';
    o = await page.observe('side12-hover-trash', () => page.hover(idleRow), { ms: 420, frames: 3, track: ['#wbSpaces .wb-instance-row:has(.wb-instance:not(.active)) .wb-trash-instance'] });
    const opacities = [...new Set(o.rec.track[0].samples.map(s => s.o))];
    t.state('SIDE-12', 'the trash button is visible on hover', opacities[opacities.length - 1] === 1, `opacity ${opacities.slice(0, 6).join(' → ')}`);
    t.moves('SIDE-12', 'trash button fades in on hover', o, { on: /wb-trash-instance/, min: 60 });
    await park(page);

    // SIDE-06: selecting is immediate.
    const target = await page.eval(s => document.querySelector(s)?.dataset.instance || '', idleRow);
    o = await page.observe('side06-select', () => page.click(idleRow), { ms: 420, frames: 2 });
    t.state('SIDE-06', 'the clicked terminal is selected at once', (await ws.activeId()) === target, target);
    t.still('SIDE-06', 'selecting a row slides or fades nothing in the list', o, { on: /nav#wbSpaces/, allow: /color|background|border|box-shadow/ });

    // SIDE-05: search follows typing, nothing moves.
    await page.eval(() => document.querySelector('#wbProjectSearch').focus());
    o = await page.observe('side05-search', () => page.type('proj'), { ms: 420, frames: 2 });
    t.state('SIDE-05', 'the list is filtered while typing', (await order(page)).join() === 'proj-b', (await order(page)).join(', '));
    t.still('SIDE-05', 'filtering moves nothing', o, { on: /nav#wbSpaces|wb-project/, allow: /color|background|border/ });
    o = await page.observe('side05-clear', () => page.eval(() => { const i = document.querySelector('#wbProjectSearch'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); }), { ms: 420, frames: 0 });
    t.still('SIDE-05', 'clearing the search moves nothing', o, { on: /nav#wbSpaces|wb-project/, allow: /color|background|border/ });
    await park(page);

    // SIDE-21: hide and show the sidebar. Terminals take their final size once.
    o = await page.observe('side21-hide', () => page.click('[data-action="toggle-sidebar"]'), { ms: 520, track: ['#wbCanvas .wb-pane', '.wb-sidebar'] });
    t.state('SIDE-21', 'the sidebar is hidden at once', !(await page.shown('.wb-sidebar')) || (await page.eval(() => document.querySelector('.wb-terminal-workspace, #terminalWorkspace')?.classList.contains('sidebar-hidden'))), '');
    t.calm('SIDE-21', 'hiding: the terminal pane changes size once', sizes(o, 0) <= 2, `${sizes(o, 0)} sizes seen`);
    o = await page.observe('side21-show', () => page.key('k', { meta: true }), { ms: 560, track: ['#wbCanvas .wb-pane', '.wb-sidebar'] });
    t.state('SIDE-21', '⌘K shows the sidebar and puts the cursor in the search field', (await page.focusInfo()).includes('wbProjectSearch') && await page.shown('.wb-sidebar'), await page.focusInfo());
    t.calm('SIDE-21', 'showing: the terminal pane changes size once', sizes(o, 0) <= 2, `${sizes(o, 0)} sizes seen`);
    t.moves('SIDE-21', 'sidebar shown', o, { on: /wb-sidebar/ });
    await page.type('p');
    t.state('SIDE-21', 'typing works at once after ⌘K', (await page.eval(() => document.querySelector('#wbProjectSearch').value)) === 'p', '');
    await page.eval(() => { const i = document.querySelector('#wbProjectSearch'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); });
    await park(page);

    // SIDE-14: a terminal is removed: gone at once.
    const rowsBefore = await page.eval(() => document.querySelectorAll('#wbSpaces .wb-instance').length);
    const victim = await page.eval(() => document.querySelector('#wbSpaces [data-trash-terminal]').dataset.trashTerminal);
    o = await page.observe('side14-row-removed', () => page.click(`[data-trash-terminal="${victim}"]`), { ms: 1600, track: [`[data-instance="${victim}"]`] });
    const removedAt = o.rec.track[0].samples.find(s => s.gone)?.t;
    t.state('SIDE-14', 'the trashed terminal leaves the list', (await page.eval(() => document.querySelectorAll('#wbSpaces .wb-instance').length)) === rowsBefore - 1, `row gone after ${removedAt} ms`);
    const faded = o.rec.track[0].samples.filter(s => !s.gone && s.o < 1).length;
    t.calm('SIDE-14', 'a removed row is not kept on screen to fade out', faded === 0, `${faded} frames with the row half visible`);

    // DLG-02 and SIDE-03: remove a project.
    const name = (await order(page))[0];
    o = await page.observe('dlg02-open', () => page.click('#wbSpaces [data-remove-project]'), { ms: 520, track: ['#wbRemoveProject'] });
    t.state('DLG-02', 'the dialog is open and holds the keyboard focus at once', await open(page, '#wbRemoveProject') && await page.eval(() => document.querySelector('#wbRemoveProject').contains(document.activeElement)), await page.focusInfo());
    t.moves('DLG-02', 'dialog opens', o, { on: /dialog#wbRemoveProject/ });
    o = await page.observe('dlg02-escape', () => page.key('Escape'), { ms: 420, frames: 3 });
    t.state('DLG-02', 'Escape closes it at once and the project is still there', !(await open(page, '#wbRemoveProject')) && (await order(page))[0] === name, '');
    await page.click('#wbSpaces [data-remove-project]'); await pause(120);
    o = await page.observe('side03-project-removed', () => page.click('#wbRemoveProject button[value="remove"]'), { ms: 900, track: ['#wbSpaces [data-project-id]'] });
    await pause(400);
    t.state('SIDE-03', 'the project is gone from the list', !(await order(page)).includes(name), (await order(page)).join(', '), o.frames);
    t.state('SIDE-03', 'the dialog is closed and does not block clicks', !(await open(page, '#wbRemoveProject')) && !(await page.shown('#wbRemoveProject')), '');
    await page.shot('9-end');
  },
};
