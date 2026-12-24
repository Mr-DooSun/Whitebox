'use strict';
// One very large project (60 terminals in it): the cost of closing and opening
// it. The leaving picture is limited to 300 elements (rule 5), so the press
// must not get slower without end. Run alone (--only perf3 --jobs 1).
const os = require('os');
const look = require('../lib/look');
const q = (list, p) => { const s = list.slice().sort((a, b) => a - b); return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))] * 10) / 10 : null; };
module.exports = {
  name: 'perf3',
  variants: ['dark'],
  timeoutSec: 400,
  rows: [],
  async run({ app, page, ws, t, pause }) {
    const first = await ws.activeId();
    await page.waitFor(i => window.__mv.text(i).trim().length > 0, 'prompt', 20000, first);
    for (let k = 1; k < Number(process.env.MV_TERMINALS || 60); k++) { await page.eval('window.WhiteboxWorkspace.createTerminal().then(() => true)'); await pause(k % 10 ? 200 : 900); }
    await pause(5000);
    const count = (await ws.state()).sessions.length;
    const inside = await page.eval(() => { const b = document.querySelector('#wbSpaces [data-toggle-project]'); const box = b.closest('.wb-space') || b.parentElement.parentElement; return { rows: document.querySelectorAll('#wbSpaces .wb-instance-row').length, elements: box.querySelectorAll('*').length }; });
    t.metric('big.terminals', count); t.metric('big.sidebar', inside); t.metric('load.start', os.loadavg().map(n => +n.toFixed(2)));
    await page.moveTo(900, 4);
    await look.picturesStart(page);
    const got = await page.eval(async () => {
      const out = { close: { sync: [], first: [], longest: [] }, open: { sync: [], first: [], longest: [] } };
      for (let i = 0; i < 12; i++) {
        const b = document.querySelector('#wbSpaces [data-toggle-project]'), which = b.getAttribute('aria-expanded') === 'true' ? 'close' : 'open';
        const t0 = performance.now(); b.click(); const sync = performance.now() - t0;
        const frames = [];
        await new Promise(done => { let prev = t0; const tick = now => { frames.push(now - prev); prev = now; if (now - t0 < 500) requestAnimationFrame(tick); else done(); }; requestAnimationFrame(tick); });
        out[which].sync.push(sync); out[which].first.push(frames[0]); out[which].longest.push(Math.max(...frames));
        await new Promise(r => setTimeout(r, 500));
      }
      return out;
    });
    const pics = await look.picturesSeen(page);
    for (const which of ['close', 'open']) {
      const m = { n: got[which].sync.length, syncMedian: q(got[which].sync, 0.5), syncMax: q(got[which].sync, 1), firstFrameMedian: q(got[which].first, 0.5), firstFrameMax: q(got[which].first, 1), longestFrameMedian: q(got[which].longest, 0.5), longestFrameMax: q(got[which].longest, 1) };
      t.metric(`big.${which}`, m);
      t.info('PERF', `project with ${count} terminals: ${which}`, JSON.stringify(m));
    }
    t.info('PERF', 'pictures while closing', `${pics.list.length}: ${look.picturesText(pics).slice(0, 300)}`);
    t.metric('big.pictures', pics.list.length);
    t.metric('load.end', os.loadavg().map(n => +n.toFixed(2)));
  },
};
