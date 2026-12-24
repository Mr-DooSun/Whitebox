'use strict';
// Dialogs, popovers, settings and the trash.
const { park, open, clickThrough } = require('../lib/steps');
module.exports = {
  name: 'dialogs',
  rows: ['DLG-01', 'DLG-04', 'DLG-09', 'DLG-10', 'SET-01', 'SET-02', 'SET-03', 'SET-05', 'SET-06', 'SET-07', 'TRASH-01', 'TRASH-02', 'TRASH-04', 'TRASH-05', 'BTN-01', 'BTN-02', 'BTN-03', 'BTN-04'],
  async run({ page, ws, t, pause }) {
    const first = await ws.activeId();
    const second = await ws.newShell();
    await park(page);

    // BTN-01: hover colour on a workspace button.
    {
      const h = await page.observe('btn01-hover', () => page.hover('.wb-sidebar-bottom [data-action="trash"]'), { ms: 360, frames: 2 });
      t.moves('BTN-01', 'button colour on hover', h, { on: /data-action=trash/, min: 60 });
      await park(page); await pause(200);
    }

    // SET-01: settings open and close.
    let o = await page.observe('set01-open', () => page.click('[data-action="settings"]'), { ms: 560, track: ['#wbSettings'] });
    t.state('SET-01', 'settings are open with the keyboard focus inside at once', await open(page, '#wbSettings') && await page.eval(() => document.querySelector('#wbSettings').contains(document.activeElement)), await page.focusInfo());
    t.moves('SET-01', 'settings open', o, { on: /dialog#wbSettings/ });
    const backdrop = (o.started || []).filter(a => a.pseudo === '::backdrop' && a.duration > 0);
    if (!t.reduced) t.checks.push({ row: 'SET-01', kind: 'motion', name: 'the backdrop fades', ok: backdrop.length > 0, note: backdrop.length ? `${backdrop[0].duration} ms` : 'no backdrop motion', evidence: [] });
    t.smooth('SET-01', 'opening settings', o);

    // SET-02: another section; the old one goes at once.
    o = await page.observe('set02-section', () => page.click('[data-settings-section="terminal"]'), { ms: 480, track: ['[data-settings-page="general"]'] });
    const oldGone = o.rec.track[0].samples.find(s => !s.vis)?.t;
    t.state('SET-02', 'the terminal section is shown and the old one is gone within two frames', await page.shown('[data-settings-page="terminal"]') && oldGone != null && oldGone < 50, `old section gone after ${oldGone} ms`);
    t.moves('SET-02', 'the parts of the new section come one after the other', o, { on: /wbSettings/, wide: true, ignore: /ui-buttonc|ui-segc|color/, max: 420 });
    { const parts = (o.started || []).filter(a => a.duration > 0 && /wbSettings/.test(a.target) && /opacity/.test(a.name + a.props.join()) && !/ui-/.test(a.el)); const delays = [...new Set(parts.map(a => a.delay))].sort((a, b) => a - b); if (!t.reduced) t.checks.push({ row: 'SET-02', kind: 'motion', name: 'one after the other: at least two different starts, the last within 240 ms', ok: delays.length >= 2 && delays[delays.length - 1] <= 240, note: `starts after ${delays.join(', ')} ms (${parts.length} parts)`, evidence: o.frames }); }
    for (const s of ['connections', 'remote', 'shortcuts', 'general', 'terminal']) { await page.click(`[data-settings-section="${s}"]`); await pause(25); }
    await pause(450);
    const visible = await page.eval(() => [...document.querySelectorAll('[data-settings-page]')].filter(n => window.__mv.shown(n)).map(n => n.dataset.settingsPage));
    t.state('SET-02', 'five quick section changes end on the last one only', visible.join() === 'terminal', visible.join(', '), await page.shot('set02-rapid-end'));

    // SET-06: font size is judged, not animated. BTN-03: the step button at the limit.
    o = await page.observe('set06-font', () => page.eval(() => { const i = document.querySelector('#wbFont'); i.value = '11'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); }), { ms: 420, frames: 2 });
    t.still('SET-06', 'the font preview changes size at once', o, { on: /wbFontPreview/ });
    t.info('BTN-03', 'step button at the lower limit', JSON.stringify(await page.eval(() => [...document.querySelectorAll('#wbFontDecrease button, #wbFontIncrease button')].map(b => b.disabled))));
    await page.eval(() => { const i = document.querySelector('#wbFont'); i.value = '14'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); });

    // SET-05 and SET-07: a switch, and the "applied" note.
    await page.click('[data-settings-section="general"]'); await pause(300);
    const was = await page.eval(() => document.querySelector('#wbAttentionEnabled').checked);
    o = await page.observe('set05-switch', () => page.click('#wbAttentionEnabled'), { ms: 520, frames: 4 });
    await page.waitFor(w => document.querySelector('#wbAttentionEnabled').checked !== w, 'the switch changed', 5000, was).catch(() => {});
    t.state('SET-05', 'the switch changed', (await page.eval(() => document.querySelector('#wbAttentionEnabled').checked)) !== was, '');
    t.moves('SET-05', 'the knob slides', o, { on: /wb-setting-switch|wbAttentionEnabled/, min: 60, wide: true });
    t.state('SET-07', '"설정이 적용되었습니다." is shown after the change', (await page.text('#wbSettingsSaved')).length > 0, await page.text('#wbSettingsSaved'));
    t.moves('SET-07', 'the note fades in', o, { on: /wbSettingsSaved/ });
    o = await page.observe('set05-switch-back', () => page.click('#wbAttentionEnabled'), { ms: 520, frames: 0 });
    await pause(300);

    // SET-03 / BTN-01: hover colour on a section button. BTN-04: focus ring is immediate.
    o = await page.observe('set03-hover', () => page.hover('[data-settings-section="shortcuts"]'), { ms: 360, frames: 2 });
    t.moves('SET-03', 'hovered section colour', o, { on: /data-settings-section|wb-settings-nav/, min: 60, wide: true });
    await park(page);
    o = await page.observe('btn04-tab', () => page.key('Tab'), { ms: 360, frames: 2 });
    t.still('BTN-04', 'the keyboard focus ring appears at once', o, { allow: /color|background/ });

    // BTN-02: a dialog button pressed.
    const done = await page.eval(() => window.__mv.rect('#wbSettingsDone button'));
    await page.moveTo(done.cx, done.cy); await pause(250);
    o = await page.observe('btn02-pressed', () => page.press(done.cx, done.cy), { ms: 360, frames: 3 });
    t.moves('BTN-02', 'a dialog button sinks when pressed', o, { on: /wbSettingsDone/, min: 60, wide: true, also: found => t.calm('BTN-02', 'pressed uses scale or transform', found.some(a => /scale|transform/.test(a.name + a.props.join())), found.map(a => a.name || a.props.join('+')).join('; ')) });
    await page.moveTo(900, 40); await page.release(900, 40); await pause(200);

    // Escape closes at once; clicks pass through at once; rapid open/close ends closed.
    o = await page.observe('set01-escape', () => page.key('Escape'), { ms: 60, frames: 0, settle: 0 });
    t.state('SET-01', 'Escape closes settings at once', !(await open(page, '#wbSettings')), '');
    t.state('SET-01', 'a closed dialog lets clicks through at once', await clickThrough(page, '#wbSettings'), '');
    await pause(400);
    t.state('SET-01', 'the closed dialog is no longer drawn', !(await page.shown('#wbSettings')), '');
    for (let i = 0; i < 4; i++) { await page.click('[data-action="settings"]'); await pause(40); await page.key('Escape'); await pause(40); }
    await pause(500);
    t.state('SET-01', 'four quick open/close rounds end closed and not drawn', !(await open(page, '#wbSettings')) && !(await page.shown('#wbSettings')), '', await page.shot('set01-rapid-end'));
    await page.click('[data-action="settings"]'); await pause(60);
    await page.key('Tab');
    t.state('SET-01', 'Tab moves the focus inside the dialog while it opens', await page.eval(() => document.querySelector('#wbSettings').contains(document.activeElement)), await page.focusInfo());
    await page.key('Escape'); await pause(300);

    // DLG-01: split / arrange dialog.
    o = await page.observe('dlg01-open', () => page.click(`[data-arrange-instance="${first}"]`), { ms: 520, track: ['#wbArrange'] });
    t.state('DLG-01', 'the dialog is open', await open(page, '#wbArrange'), '');
    t.moves('DLG-01', 'dialog opens', o, { on: /dialog#wbArrange/ });
    await page.key('Escape');
    t.state('DLG-01', 'Escape closes it at once', !(await open(page, '#wbArrange')), '');
    await pause(300);

    // DLG-09 / DLG-10: panel colour.
    const picker = ':has(> .wb-color-swatches)';
    o = await page.observe('dlg09-open', () => page.click('[data-panel-color]'), { ms: 480 });
    t.state('DLG-09', 'the colour picker is shown', await page.shown(picker), '');
    t.moves('DLG-09', 'colour picker opens', o, { on: /wb-color|color-picker|wb-panel-color-pop/ });
    const place = await page.eval(s => { const p = document.querySelector(s).getBoundingClientRect(), b = document.querySelector('[data-panel-color]').getBoundingClientRect(); return { dx: Math.round(p.left - b.left), dy: Math.round(p.top - b.bottom), inside: p.left >= 0 && p.top >= 0 && p.right <= innerWidth && p.bottom <= innerHeight }; }, picker);
    t.state('DLG-09', 'it sits by its button, inside the window', place.inside && Math.abs(place.dy) < 40, JSON.stringify(place));
    o = await page.observe('dlg10-colour', () => page.click('[data-pick-color]:not([aria-pressed="true"])'), { ms: 480 });
    t.moves('DLG-10', 'pane border and header take the new colour', o, { on: /section#wbPane|wb-pane\b/, min: 60 });
    if (await page.shown(picker)) await page.key('Escape');
    await pause(200);
    t.state('DLG-09', 'the picker closes', !(await page.shown(picker)), '');
    for (let i = 0; i < 5; i++) { await page.click('[data-panel-color]'); await pause(30); }
    await pause(400);
    t.state('DLG-09', 'five quick presses end with the picker open', await page.shown(picker), '', await page.shot('dlg09-rapid-end'));
    await page.key('Escape'); await pause(250);
    t.state('DLG-09', 'Escape closes the picker', !(await page.shown(picker)), await page.focusInfo());

    // Trash.
    await page.click(`[data-trash-terminal="${second}"]`);
    await page.waitFor(() => window.WhiteboxWorkspace.getState().trash.length === 1, 'one in the trash', 15000);
    const third = await ws.newShell();
    await page.click(`[data-trash-terminal="${third}"]`);
    await page.waitFor(() => window.WhiteboxWorkspace.getState().trash.length === 2, 'two in the trash', 15000);
    await park(page);
    o = await page.observe('trash01-open', () => page.click('[data-action="trash"]'), { ms: 560, track: ['#wbTrash'] });
    t.state('TRASH-01', 'the trash is open and lists two', await open(page, '#wbTrash') && (await page.eval(() => document.querySelectorAll('#wbTrashList .wb-trash-row').length)) === 2, '');
    t.moves('TRASH-01', 'trash opens', o, { on: /dialog#wbTrash/ });
    o = await page.observe('trash-idle', async () => {}, { ms: 1500, frames: 0 });
    t.still('TRASH-02', 'the open trash does not replay anything while it is redrawn', o, { on: /wbTrash/ });
    // TRASH-06: archived text opened by the person.
    if (await page.exists('#wbTrashList details > summary')) {
      o = await page.observe('trash06-details', () => page.mouseClick('#wbTrashList details > summary'), { ms: 520, frames: 4 });
      t.state('TRASH-06', 'the archived part is open', await page.eval(() => Boolean(document.querySelector('#wbTrashList details')?.open)), '');
      t.moves('TRASH-06', 'opened content fades in', o, { on: /wbTrash|wb-trash|details|pre|wb-archive/, props: /^(height|minHeight|min-height|overflow|overflowY|marginBottom|margin-bottom)$/ });
    } else t.info('TRASH-06', 'archived text', 'no <details> in the trash rows of a plain shell');
    const noticeBefore = await page.text('#wbTrashNotice');
    o = await page.observe('trash02-purge-one', async () => { await page.click('#wbTrashList [data-purge-instance]'); await new Promise(r => setTimeout(r, 150)); if (await page.eval(() => Boolean(document.querySelector('#wbClose')?.open))) { await page.click('#wbClose button[value="close"]'); } }, { ms: 1500 });
    await page.waitFor(() => document.querySelectorAll('#wbTrashList .wb-trash-row').length === 1, 'one left', 15000).catch(() => {});
    t.state('TRASH-02', 'one row is removed, the trash stays open', (await page.eval(() => document.querySelectorAll('#wbTrashList .wb-trash-row').length)) === 1 && await open(page, '#wbTrash'), await page.text('#wbTrashNotice'));
    // DLG-04: confirmation over the trash.
    o = await page.observe('dlg04-open', () => page.click('[data-action="trash-empty"]'), { ms: 520, track: ['#wbEmptyTrash'] });
    t.state('DLG-04', 'the confirmation is open over the trash', await open(page, '#wbEmptyTrash') && await open(page, '#wbTrash'), '');
    t.moves('DLG-04', 'confirmation opens', o, { on: /dialog#wbEmptyTrash/ });
    await page.key('Escape'); await pause(100);
    t.state('DLG-04', 'Escape closes only the confirmation', !(await open(page, '#wbEmptyTrash')) && await open(page, '#wbTrash'), '');
    await page.click('[data-action="trash-empty"]'); await pause(150);
    o = await page.observe('trash05-emptied', () => page.click('#wbEmptyTrash button[value="empty"]'), { ms: 1600, track: ['[data-action="trash-empty"]'] });
    await page.waitFor(() => Boolean(document.querySelector('#wbTrashList .wb-trash-empty')), 'empty trash', 15000).catch(() => {});
    t.state('TRASH-05', '"휴지통이 비어 있습니다." is shown', await page.shown('#wbTrashList .wb-trash-empty'), await page.text('#wbTrashNotice'));
    t.moves('TRASH-05', 'the empty note fades in', o, { on: /wb-trash-empty|wbTrashList/ });
    t.state('TRASH-04', 'the result is written after emptying', /영구 삭제/.test(await page.text('#wbTrashNotice')), await page.text('#wbTrashNotice'));
    if (!noticeBefore) { t.moves('TRASH-04', 'the notice fades in when it appears', o, { on: /wbTrashNotice/ }); const n = (o.started || []).filter(a => a.duration > 0 && /wbTrashNotice/.test(a.el)); t.calm('TRASH-04', 'progress and result replace each other without a second fade', n.length <= 1, `${n.length} fade(s)`); }
    t.state('BTN-03', 'the "전체 삭제" button is disabled once the trash is empty', await page.eval(() => document.querySelector('[data-action="trash-empty"]').disabled), '');
    await page.key('Escape'); await pause(100);
    t.state('TRASH-01', 'Escape closes the trash at once', !(await open(page, '#wbTrash')), '');
    await pause(300);
    t.state('TRASH-01', 'the closed trash is not drawn and lets clicks through', !(await page.shown('#wbTrash')) && await clickThrough(page, '#wbTrash'), '');
  },
};
