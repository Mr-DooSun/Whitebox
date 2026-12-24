'use strict';
// Dragging a terminal with the real pointer: ghost, drop places, cancel, drop, groups.
const { park } = require('../lib/steps');
const paneSel = id => `#wbCanvas .wb-pane[data-terminal-id="${id}"]`;
module.exports = {
  name: 'drag',
  rows: ['DRAG-01', 'DRAG-02', 'DRAG-03', 'DRAG-04', 'DRAG-05', 'DRAG-06', 'WS-05', 'SIDE-07', 'SIDE-09', 'SIDE-11', 'SIDE-23'],
  async run({ page, ws, t, pause }) {
    const a = await ws.activeId();
    const b = await ws.newShell();
    await park(page);
    const rect = sel => page.eval(s => window.__mv.rect(s), sel);
    const dragging = () => page.eval(() => document.querySelector('#terminalWorkspace').classList.contains('is-dragging-terminal'));
    // A synthetic press now and then does not become a drag (seen on the base commit too): try again, and say so.
    let retries = 0;
    const start = async id => {
      let row;
      for (let attempt = 0; attempt < 4; attempt++) {
        await pause(150);
        row = await rect(`#wbSpaces [data-drag-terminal="${id}"]`);
        await page.moveTo(row.cx, row.cy); await pause(40); await page.press(row.cx, row.cy);
        for (let i = 1; i <= 6; i++) { await page.drag(row.cx + i * 12, row.cy + i * 6); await pause(30); }
        if (await dragging()) return row;
        retries++;
        await page.release(row.cx + 72, row.cy + 36); await pause(250);
      }
      return row;
    };
    const layout = async () => JSON.stringify((await ws.state()).spaces[0].tabs.map(tab => tab.layout));

    // WS-05: two panes of the same size change places: they slide (a pane whose size changes is simply there).
    {
      const ra0 = await rect(paneSel(a)), rb0 = await rect(paneSel(b));
      await start(b);
      let marked = '';
      for (let i = 0; i < 25 && marked !== 'left'; i++) { await page.drag(ra0.x + ra0.w * 0.12 + (i % 4), ra0.cy + (i % 4)); await pause(40); marked = await page.eval(s => document.querySelector(s)?.dataset.dropDirection || '', paneSel(a)); }
      const swap = await page.observe('ws05-swap', () => page.release(ra0.x + ra0.w * 0.12 + 2, ra0.cy + 2), { ms: 700, frames: 6, track: [paneSel(a), paneSel(b)] });
      await pause(300);
      const ra1 = await rect(paneSel(a)), rb1 = await rect(paneSel(b));
      const swapped = rb1.cx < ra1.cx && ra0.cx < rb0.cx, sameSize = Math.abs(ra1.w - ra0.w) < 2 && Math.abs(rb1.w - rb0.w) < 2;
      t.state('WS-05', 'two side-by-side panes changed places by a drop', swapped, `before a ${Math.round(ra0.cx)}, b ${Math.round(rb0.cx)}; after a ${Math.round(ra1.cx)}, b ${Math.round(rb1.cx)}; same size ${sameSize}`);
      if (swapped && sameSize) {
        t.moves('WS-05', 'same-size panes slide to their new place', swap, { on: /section#wbPane|wb-pane\b/, also: found => t.calm('WS-05', 'the slide uses translate, not size', found.every(x => !/width|height|flex|inset|grid/.test(x.name + x.props.join())), found.map(x => x.name || x.props.join('+')).join('; ')) });
        const seen = [0, 1].map(i => new Set(swap.rec.track[i].samples.filter(x => !x.gone && x.vis).map(x => `${x.w}x${x.h}`)).size);
        t.calm('WS-05', 'neither terminal changes size during the slide', seen.every(n => n <= 1), `sizes seen: ${seen.join(', ')}`);
      } else t.info('WS-05', 'slide', 'not judged: the panes did not swap at the same size');
      await ws.typeInto(b, 'echo after-swap-$((5+5))\r');
      await page.waitFor(i => window.__mv.text(i).includes('after-swap-10'), 'typing after the swap', 8000, b);
      t.state('WS-05', 'the moved terminal takes typing right after the move', true, '');
    }
    const c = await ws.newShell();
    await park(page);

    // DRAG-02: the ghost.
    const before = await layout();
    let row;
    let o = await page.observe('drag02-ghost', async () => { row = await start(c); }, { ms: 620, track: ['.wb-drag-ghost'] });
    t.state('DRAG-02', 'a drag starts and the small copy follows the pointer', await dragging() && await page.shown('.wb-drag-ghost'), '');
    t.moves('DRAG-02', 'the copy fades in', o, { on: /wb-drag-ghost/ });
    {
      // SIDE-23: the drop rows are there at once and do not travel under the pointer.
      const rowsShown = await page.eval(() => [...document.querySelectorAll('.wb-group-new, .wb-new-panel-drop')].map(n => window.__mv.shown(n)));
      const travel = (o.started || []).filter(x => x.duration > 0 && /wb-group-new|wb-new-panel-drop/.test(x.el) && /translate|transform|height|width/.test(x.name + x.props.join()));
      t.state('SIDE-23', '"새 그룹" and "새 패널" rows are offered while dragging', rowsShown.length >= 2 && rowsShown.every(Boolean), JSON.stringify(rowsShown));
      t.calm('SIDE-23', 'the drop rows do not slide or grow (they are targets)', travel.length === 0, travel.map(x => `${x.name || x.props.join('+')} on ${x.el}`).join('; ') || 'no travel');
    }

    // DRAG-03: half of a pane is marked; moving inside the same half must not start it over.
    const pane = await rect(paneSel(a));
    o = await page.observe('drag03-drop-place', async () => { for (let i = 0; i < 12; i++) { await page.drag(pane.x + pane.w * 0.12 + i * 2, pane.cy + i * 2); await pause(30); } }, { ms: 700, frames: 4 });
    const label = await page.eval(s => document.querySelector(s)?.dataset.dropLabel || '', paneSel(a));
    t.state('DRAG-03', 'the left half of the pane is marked as the drop place', /왼쪽/.test(label), label);
    const starts = (o.started || []).filter(x => x.duration > 0 && /wbPane|wb-pane/.test(x.target));
    if (t.reduced) t.calm('DRAG-03', 'reduced motion: the mark appears at once', starts.length === 0, `${starts.length} motions`);
    else {
      t.checks.push({ row: 'DRAG-03', kind: 'motion', name: 'the mark fades in', ok: starts.length > 0, note: starts.length ? `${starts[0].duration} ms` : 'no motion', evidence: o.frames });
      const perProp = {}; for (const s of starts) { const k = `${s.name}${s.pseudo}`; perProp[k] = (perProp[k] || 0) + 1; }
      t.calm('DRAG-03', 'twelve pointer moves inside the same half start the mark once, not per move', Object.values(perProp).every(n => n <= 2), JSON.stringify(perProp));
    }
    // Follows without easing.
    o = await page.observe('drag02-follow', async () => { for (let i = 0; i < 8; i++) { await page.drag(pane.cx + i * 20, pane.cy); await pause(25); } }, { ms: 420, frames: 0, track: ['.wb-drag-ghost'] });
    t.still('DRAG-02', 'the copy follows the pointer without easing', o, { on: /wb-drag-ghost/, allow: /opacity/ });

    // DRAG-06: Escape cancels at once.
    await page.key('Escape'); await pause(80);
    t.state('DRAG-06', 'Escape ends the drag at once: no copy, no marks', !(await dragging()) && !(await page.exists('.wb-drag-ghost')) && !(await page.exists('[data-drop-label]')), '');
    await page.release(pane.cx, pane.cy); await pause(400);
    t.state('DRAG-06', 'a cancelled drag leaves the layout as it was', (await layout()) === before, '', await page.shot('drag06-cancelled'));
    await park(page); await pause(200);

    // DRAG-05 / WS-05: drop on the left half: the terminal lands left of the target, panes slide.
    await start(c);
    const p2 = await rect(paneSel(a));
    let marked = '';
    for (let i = 0; i < 25 && marked !== 'left'; i++) { await page.drag(p2.x + p2.w * 0.12 + (i % 4), p2.cy + (i % 4)); await pause(40); marked = await page.eval(s => document.querySelector(s)?.dataset.dropDirection || '', paneSel(a)); }
    t.state('DRAG-03', 'before the drop, the target pane is marked "left"', marked === 'left', marked);
    o = await page.observe('ws05-drop', () => page.release(p2.x + p2.w * 0.12 + 3, p2.cy + 3), { ms: 700, track: [paneSel(c), paneSel(a), paneSel(b)] });
    await pause(300);
    const ra = await rect(paneSel(a)), rc = await rect(paneSel(c));
    t.state('DRAG-05', 'the dropped terminal is left of the target pane', rc && ra && rc.cx < ra.cx, `dropped centre ${Math.round(rc?.cx)}, target ${Math.round(ra?.cx)}`);
    t.state('DRAG-05', 'the drag is over: no copy, no marks', !(await dragging()) && !(await page.exists('.wb-drag-ghost')) && !(await page.exists('[data-drop-label]')), '');
    t.info('WS-05', 'drop that changes pane sizes (panes are simply there)', (o.started || []).filter(x => x.duration > 0 && /wbPane|wb-pane/.test(x.el)).map(x => `${x.name || x.props.join('+')} ${x.duration}ms`).join('; ') || 'no pane motion');
    const widths = [0, 1, 2].map(i => new Set(o.rec.track[i].samples.filter(s => !s.gone && s.vis).map(s => s.w)).size);
    t.calm('WS-05', 'every terminal takes its final size once during the move', widths.every(n => n <= 2), `sizes seen per pane: ${widths.join(', ')}`);

    // Interrupted drag: the pointer is let go over nothing useful.
    const mid = await layout();
    await start(b);
    await page.drag(5, 5); await pause(60);
    await page.release(5, 5); await pause(500);
    t.state('DRAG-06', 'a drag let go over the sidebar edge leaves a valid screen', !(await dragging()) && !(await page.exists('.wb-drag-ghost')) && (await page.eval(() => document.querySelectorAll('#wbCanvas .wb-pane').length)) >= 1, (await layout()) === mid ? 'layout unchanged' : 'layout changed', await page.shot('drag-interrupted'));

    // SIDE-09 / SIDE-07 / DRAG-04: drop on "새 그룹".
    await park(page); await pause(200);
    await start(b);
    const g = await rect('.wb-group-new');
    if (!g || !g.w) { t.state('DRAG-04', 'the "새 그룹" row is offered while dragging', false, 'not shown'); await page.key('Escape'); await page.release(10, 10); return; }
    o = await page.observe('drag04-over-new-group', async () => { for (let i = 0; i < 6; i++) { await page.drag(g.cx + i, g.cy); await pause(30); } }, { ms: 420, frames: 3 });
    // The row may still be settling into place when the drag starts: aim at where it is now.
    for (let i = 0; i < 20 && !(await page.eval(() => document.querySelector('.wb-group-new')?.dataset.dropLabel || '')); i++) { const now = await rect('.wb-group-new'); if (now?.w) { g.cx = now.cx; g.cy = now.cy; } await page.drag(g.cx + (i % 5), g.cy + (i % 2)); await pause(40); }
    t.state('DRAG-04', 'the "새 그룹" row is marked as the drop place', (await page.eval(() => document.querySelector('.wb-group-new')?.dataset.dropLabel || '')).length > 0, '');
    t.moves('DRAG-04', 'the drop row changes colour', o, { on: /wb-group-new/, min: 60 });
    o = await page.observe('side07-group-born', () => page.release(g.cx + 5, g.cy), { ms: 900, track: ['#wbGroups .wb-group-row'] });
    await pause(300);
    const groupRow = await page.exists('#wbGroups .wb-group-row');
    t.state('SIDE-09', 'the group section shows the new group', groupRow && await page.shown('#wbGroups'), await page.eval(() => document.querySelector('#wbGroups .wb-group-row')?.textContent.replace(/\s+/g, ' ').slice(0, 60) || ''), await page.shot('side09-group'));
    if (!groupRow) return;
    t.moves('SIDE-09', 'the group section arrives with its first group', o, { on: /wbGroups|wb-group/, max: 1200, ignore: /born/, wide: true });
    t.info('SIDE-07', 'born highlight', JSON.stringify(await page.eval(() => ({ born: Boolean(document.querySelector('.wb-group-row.is-born')), text: document.querySelector('.wb-group-row')?.textContent.replace(/\s+/g, ' ').slice(0, 60) }))));
    // SIDE-07: the "그룹이 생겼어요" highlight goes on through a redraw instead of starting over.
    {
      const o2 = await page.observe('side07-redraw', async () => { await ws.typeInto(a, 'echo born-$((3+4))\r'); await page.waitFor(i => window.__mv.text(i).includes('born-7'), 'output', 8000, a); }, { ms: 1500, frames: 3 });
      const again = (o2.rec.animations || []).filter(x => !x.pre && /wb-group/.test(x.target) && x.ct < 60 && x.duration > 0);
      t.calm('SIDE-07', 'a redraw during the highlight does not start it over', again.length === 0, again.length ? again.map(x => `${x.name || x.props.join('+')} ${x.duration}ms`).join('; ') : 'not restarted');
      t.state('SIDE-07', 'the "그룹이 생겼어요" label is shown for the new group', /그룹이 생겼어요/.test(await page.eval(() => document.querySelector('#wbGroups')?.textContent || '')) || !(await page.exists('.wb-group-row.is-born')), '');
    }
    await pause(1400);
    o = await page.observe('side11-menu', () => page.click('[data-group-menu]'), { ms: 480 });
    t.state('SIDE-11', 'the group menu is open', await page.shown('.wb-group-menu'), '');
    t.moves('SIDE-11', 'group menu arrives', o, { on: /wb-group-menu/ });
    o = await page.observe('side11-idle', async () => {}, { ms: 1300, frames: 0 });
    t.still('SIDE-11', 'the open menu does not replay on redraws', o, { on: /wb-group/ });
    // SIDE-10: the name field opens with the cursor in it; typing starts at once.
    if (await page.exists('[data-group-rename]')) {
      o = await page.observe('side10-rename', () => page.click('[data-group-rename]'), { ms: 420, frames: 3 });
      await page.type('Z');
      const field = await page.eval(() => { const el = document.activeElement; return { tag: el?.tagName, value: el?.value || '', inGroups: Boolean(el?.closest('#wbGroups')) }; });
      t.state('SIDE-10', 'the name field has the cursor and takes typing at once', field.tag === 'INPUT' && field.inGroups && /Z/.test(field.value), JSON.stringify(field), o.frames);
      t.still('SIDE-10', 'the name field appears without motion', o, { on: /wb-group/, allow: /color|background|border|shadow/ });
      await page.key('Escape'); await pause(200);
      t.state('SIDE-10', 'Escape leaves the name as it was', !(await page.eval(() => document.activeElement?.tagName === 'INPUT' && Boolean(document.activeElement.closest('#wbGroups')))), await page.eval(() => document.querySelector('#wbGroups .wb-group-row')?.textContent.replace(/\s+/g, ' ').slice(0, 40) || ''));
      if (!(await page.exists('.wb-group-menu'))) { await page.click('[data-group-menu]'); await pause(200); }
    }
    await page.eval(() => document.querySelector('#wbCanvas').dispatchEvent(new MouseEvent('click', { bubbles: true })));
    await page.mouseClick('.wb-topbar .wb-breadcrumbs');
    t.info('DRAG-02', 'presses that did not become a drag and were repeated by the harness', String(retries));
    await pause(150);
    t.state('SIDE-11', 'a click elsewhere closes the menu at once', !(await page.exists('.wb-group-menu')), '');
    // SIDE-08: the group is deleted: gone at once.
    await page.click('[data-group-menu]'); await pause(200);
    const del = await page.eval(() => { const b = [...document.querySelectorAll('.wb-group-menu button')].find(x => !x.dataset.groupRename); if (!b) return ''; b.setAttribute('data-mv-delete', ''); return b.textContent.trim(); });
    if (del) {
      o = await page.observe('side08-group-removed', () => page.click('[data-mv-delete]'), { ms: 700, frames: 4, track: ['#wbGroups .wb-group-row'] });
      await pause(300);
      if (await page.eval(() => Boolean(document.querySelector('dialog[open]')))) t.info('SIDE-08', 'removing asks first', await page.eval(() => document.querySelector('dialog[open]').id));
      const half = o.rec.track[0].samples.filter(x => !x.gone && x.vis && x.o > 0 && x.o < 1).length;
      t.state('SIDE-08', `"${del}" removes the group from the list`, !(await page.exists('#wbGroups .wb-group-row')), '', await page.shot('side08-removed'));
      t.calm('SIDE-08', 'the removed group is not kept on screen to fade out', half === 0, `${half} half-visible frames`);
      t.state('SIDE-09', 'the group section leaves with its last group', !(await page.shown('#wbGroups .wb-group-list .wb-group-row')), '');
    } else t.info('SIDE-08', 'delete entry', 'not found in the group menu');
  },
};
