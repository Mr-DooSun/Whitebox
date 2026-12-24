'use strict';
// Second-round numbers, six split terminals: selecting a terminal, closing a
// project, hiding and showing the sidebar, and light ↔ dark (idle and with
// output running). For each press: the time to the first frame after it and
// the longest frame in the 600 ms after it. Run alone (--only perf2 --jobs 1),
// base and result one after the other. MV_VISIBLE=1 draws the window for real.
const os = require('os');
const q = (list, p) => { const s = list.slice().sort((a, b) => a - b); return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))] * 10) / 10 : null; };
module.exports = {
  name: 'perf2',
  variants: ['dark'],
  timeoutSec: 300,
  rows: [],
  launch: () => (process.env.MV_VISIBLE === '1' ? { env: { MV_VISIBLE: '1' } } : {}),
  async run({ app, page, ws, t, pause }) {
    t.metric('load.start', os.loadavg().map(n => +n.toFixed(2)));
    const ids = [await ws.activeId()];
    await page.waitFor(i => window.__mv.text(i).trim().length > 0, 'prompt', 20000, ids[0]);
    while (ids.length < 6) {
      await page.key('d', { meta: true });
      await page.waitFor(n => document.querySelectorAll('#wbCanvas .wb-pane[data-terminal-id]').length >= n, 'split pane', 30000, ids.length + 1);
      const id = await page.eval(list => [...document.querySelectorAll('#wbCanvas .wb-pane[data-terminal-id]')].map(n => n.dataset.terminalId).find(i => !list.includes(i)), ids);
      await page.waitFor(i => window.__mv.text(i).trim().length > 0, 'prompt', 30000, id); ids.push(id);
    }
    await pause(2500);
    // One press, measured in the page: frames from the click on.
    const press = async sel => {
      await page.eval(() => { const r = window.__mvP = { at: [], press: null, on: true }; const tick = now => { r.at.push(now); if (r.on) requestAnimationFrame(tick); }; requestAnimationFrame(tick); document.addEventListener('click', () => { if (r.press === null) r.press = performance.now(); }, { capture: true, once: true }); return true; });
      await pause(120);
      await page.mouseClick(sel);
      await pause(750);
      return page.eval(() => { const r = window.__mvP; r.on = false; if (r.press === null) return null; const after = r.at.filter(x => x > r.press); const d = []; let prev = r.at.filter(x => x <= r.press).pop() ?? r.press; for (const x of after) { if (prev <= r.press + 600) d.push(x - prev); prev = x; } return { first: Math.round((after[0] - r.press) * 10) / 10, longest: Math.round(Math.max(...d) * 10) / 10, over34: d.filter(x => x > 34).length, over50: d.filter(x => x > 50).length }; });
    };
    const many = async (name, sels, times) => {
      const got = [];
      for (let i = 0; i < times; i++) { const r = await press(sels[i % sels.length]); if (r) got.push(r); await pause(250); }
      const m = { n: got.length, firstMedian: q(got.map(x => x.first), 0.5), firstMax: q(got.map(x => x.first), 1), longestMedian: q(got.map(x => x.longest), 0.5), longestMax: q(got.map(x => x.longest), 1), over34: got.reduce((a, x) => a + x.over34, 0), over50: got.reduce((a, x) => a + x.over50, 0) };
      t.metric(name, m);
      t.info('PERF', name, JSON.stringify(m));
    };
    await page.moveTo(900, 4);
    const rowSel = i => `.wb-instance-row [data-instance="${ids[i]}"], [data-instance="${ids[i]}"]`;
    await many('select.terminalRow', [rowSel(0), rowSel(3), rowSel(1), rowSel(5)], 8);
    await many('project.closeAndOpen', ['[data-toggle-project]'], 8);
    await many('sidebar.hideAndShow', ['[data-action="toggle-sidebar"]'], 8);
    await many('theme.idle', ['[data-theme-toggle]'], 6);
    for (const id of ids) await ws.typeInto(id, `clear; for i in $(seq 1 900); do echo out-$i-abcdefgh; sleep 0.012; done\r`);
    await pause(900);
    await many('theme.withOutput', ['[data-theme-toggle]'], 6);
    await many('sidebar.hideAndShow.withOutput', ['[data-action="toggle-sidebar"]'], 4);
    t.metric('load.end', os.loadavg().map(n => +n.toFixed(2)));
  },
};
