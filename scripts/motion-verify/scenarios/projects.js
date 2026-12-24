'use strict';
// Real app: a project dragged in the sidebar (DRAG-01).
const { park, order } = require('../lib/steps');
module.exports = {
  name: 'projects',
  rows: ['DRAG-01'],
  async run({ app, page, ws, t, pause }) {
    const id = await ws.activeId();
    await page.waitFor(i => window.__mv.text(i).trim().length > 0, 'prompt', 20000, id);
    app.nextFolder('proj-b');
    await page.click('[data-action="workspace"]');
    await page.waitFor(() => window.WhiteboxWorkspace.getState().spaces.length === 2 && window.WhiteboxWorkspace.getState().spaces[1].tabs.length === 1, 'second project', 20000);
    await park(page); await pause(1500);
    const rect = sel => page.eval(s => window.__mv.rect(s), sel);
    const heads = await page.eval(() => [...document.querySelectorAll('#wbSpaces [data-space]')].map((n, i) => { n.setAttribute('data-mv-space', String(i)); return n.dataset.space; }));
    const before = await order(page);
    const dragging = () => page.eval(() => document.querySelector('#terminalWorkspace').classList.contains('is-dragging-project'));
    const edge = () => page.eval(() => { const n = document.querySelector('[data-project-drop-edge]'); return n ? `${n.dataset.projectDropEdge}` : ''; });
    const src = await rect('[data-mv-space="1"]'), dst = await rect('[data-mv-space="0"]');
    let started = false, o;
    for (let attempt = 0; attempt < 4 && !started; attempt++) {
      await page.moveTo(src.cx, src.cy); await pause(60);
      o = await page.observe('drag01-start', async () => { await page.press(src.cx, src.cy); for (let i = 1; i <= 5; i++) { await page.drag(src.cx + i * 2, src.cy - i * 4); await pause(30); } }, { ms: 500, frames: 4, track: ['.wb-project.is-project-drag-source'] });
      started = await dragging();
      if (!started) { await page.release(src.cx, src.cy); await pause(300); }
    }
    t.state('DRAG-01', 'pressing and moving a project starts the drag', started, `${heads.length} projects`);
    if (!started) return;
    const dim = await page.eval(() => { const n = document.querySelector('.wb-project.is-project-drag-source'); return n ? getComputedStyle(n).opacity : null; });
    t.state('DRAG-01', 'the dragged project is dimmed', dim !== null && Number(dim) < 0.6, `opacity ${dim}`, await page.shot('drag01-dimmed'));
    t.moves('DRAG-01', 'the source dims, fast', o, { on: /wb-project/, min: 60, max: 200 });
    // The insertion line: it must jump to where the drop will land.
    o = await page.observe('drag01-line', async () => { for (let i = 0; i < 6; i++) { await page.drag(dst.cx + i, dst.y + dst.h * 0.2); await pause(40); } }, { ms: 500, frames: 3 });
    const e1 = await edge();
    const whole = await page.eval(() => { const r = document.querySelector('[data-mv-space="0"]').closest('.wb-project').getBoundingClientRect(); return { bottom: r.bottom }; });
    for (let i = 0; i < 6; i++) { await page.drag(dst.cx + i, whole.bottom - 5); await pause(40); }
    const e2 = await edge();
    t.state('DRAG-01', 'the insertion line is at the upper edge, then at the lower edge of the project under the pointer', e1 === 'before' && e2 === 'after', `${e1} → ${e2}`, await page.shot('drag01-line'));
    const line = (o.started || []).filter(a => a.duration > 0 && /after|before/.test(a.el) && /::/.test(a.el));
    t.calm('DRAG-01', 'the line jumps: it does not slide or fade', line.length === 0, line.map(a => `${a.props.join('+')} ${a.duration}`).join('; ') || 'no motion on the line');
    const idle = await page.observe('drag01-hold', async () => {}, { ms: 1500, frames: 0 });
    t.still('DRAG-01', 'holding still during the drag replays nothing', idle, {});
    // Cancelled with Escape: back in place, full opacity.
    o = await page.observe('drag01-cancel', async () => { await page.key('Escape'); await pause(60); await page.release(dst.cx, dst.y + dst.h * 0.85); }, { ms: 500, frames: 4 });
    await pause(300);
    const after = await order(page);
    const left = await page.eval(() => ({ dragging: document.querySelector('#terminalWorkspace').classList.contains('is-dragging-project'), source: Boolean(document.querySelector('.is-project-drag-source')), edge: Boolean(document.querySelector('[data-project-drop-edge]')), dim: [...document.querySelectorAll('.wb-project')].filter(n => Number(getComputedStyle(n).opacity) < 0.99).length }));
    t.state('DRAG-01', 'after the drag ends nothing stays dimmed and no line is left', !left.dragging && !left.source && !left.edge && left.dim === 0, `${JSON.stringify(left)}; order ${before.join(',')} → ${after.join(',')}`, await page.shot('drag01-end'));
    // A real drop: project 2 above project 1.
    const s2 = await rect('[data-mv-space="1"]'), d2 = await rect('[data-mv-space="0"]');
    await page.moveTo(s2.cx, s2.cy); await pause(60); await page.press(s2.cx, s2.cy);
    for (let i = 1; i <= 5; i++) { await page.drag(s2.cx + i * 2, s2.cy - i * 4); await pause(30); }
    for (let i = 0; i < 6; i++) { await page.drag(d2.cx + i, d2.y + d2.h * 0.2); await pause(40); }
    o = await page.observe('drag01-drop', () => page.release(d2.cx, d2.y + d2.h * 0.2), { ms: 700, frames: 5 });
    const dropped = await order(page);
    const end = await page.eval(() => [...document.querySelectorAll('.wb-project')].filter(n => Number(getComputedStyle(n).opacity) < 0.99).length);
    t.state('DRAG-01', 'dropping above the first project reorders, and nothing stays dimmed', dropped.join() !== after.join() && end === 0, `${after.join(',')} → ${dropped.join(',')}`, await page.shot('drag01-dropped'));
  },
};
