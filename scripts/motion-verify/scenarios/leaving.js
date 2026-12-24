'use strict';
// Rule 5 in the real app: what is removed is gone at once and may leave a
// picture. The picture never takes a click, is never there twice, is gone
// when its fade ends, and after 1 s of rest nothing is left running.
const { park } = require('../lib/steps');
const look = require('../lib/look');
module.exports = {
  name: 'leaving',
  rows: ['SIDE-14', 'SIDE-10', 'SIDE-01', 'DLG-01'],
  timeoutSec: 200,
  async run({ app, page, ws, t, pause }) {
    await ws.activeId();
    const b = await ws.newShell(), c = await ws.newShell();
    await park(page); await pause(600);
    const step = async (row, name, fn, { wait = 1100, expect = true, maxMs = 400, max = 1, gone = null } = {}) => {
      await look.picturesStart(page);
      await fn();
      const goneAtOnce = gone ? await gone() : null;
      await pause(wait);
      const seen = await look.picturesSeen(page), left = await look.leftovers(page);
      if (t.reduced) t.calm(row, `${name}, reduced motion: no picture, the thing is simply gone`, seen.list.length === 0, look.picturesText(seen));
      else {
        if (expect) t.checks.push({ row, kind: 'motion', name: `${name}: a picture of what left fades out`, ok: seen.list.length >= 1, note: look.picturesText(seen), evidence: [] });
        t.calm(row, `${name}: the picture takes no click, is not there twice and is gone within ${maxMs} ms`, look.picturesOk(seen, { maxMs, max }), `${look.picturesText(seen)}; most at once ${seen.most}`);
      }
      if (gone) t.state(row, `${name}: the real thing is gone in the step of the press`, goneAtOnce === true, String(goneAtOnce));
      t.calm(row, `${name}: nothing is left after 1 s of rest`, look.clean(left), JSON.stringify(left));
      return seen;
    };
    const rows = () => page.eval(() => [...document.querySelectorAll('.wb-instance-row')].filter(n => n.getClientRects().length).length);
    // Project closed: its rows leave.
    await step('SIDE-10', 'project closed', () => page.click('[data-toggle-project]'), { gone: async () => (await rows()) === 0 });
    await step('SIDE-10', 'project opened again', () => page.click('[data-toggle-project]'), { expect: false });
    // Pressed six times quickly: an even number, so it ends open, with no picture left over the rows.
    await step('SIDE-10', 'closed and opened six times quickly', async () => { for (let i = 0; i < 6; i++) { await page.click('[data-toggle-project]'); await pause(35); } }, { expect: false, max: 6, wait: 1300 });
    t.state('SIDE-10', 'after six quick presses the project is open and its rows are shown, fully drawn', (await rows()) === 3 && await page.eval(() => [...document.querySelectorAll('.wb-instance-row')].every(n => getComputedStyle(n).opacity === '1')), `${await rows()} rows`, await page.shot('leaving-six'));
    // Closed and opened again midway (90 ms later): the rows are back, whole, with nothing of the leaving picture over them.
    for (const gap of [40, 90, 150]) {
      const seen = await step('SIDE-01', `project closed and opened again ${gap} ms later`, async () => { await page.click('[data-toggle-project]'); await pause(gap); await page.click('[data-toggle-project]'); }, { expect: false, max: 2, wait: 1200 });
      const whole = await page.eval(() => [...document.querySelectorAll('.wb-instance-row')].filter(n => n.getClientRects().length).map(n => `${getComputedStyle(n).opacity}/${getComputedStyle(n).translate}`));
      t.state('SIDE-01', `closed and opened again ${gap} ms later: all rows are back in place, fully drawn`, whole.length === 3 && whole.every(x => x === '1/none'), `${whole.join(' ')}; pictures: ${look.picturesText(seen)}`);
    }
    // The place of a picture is the real page: a click there during the fade reaches a real row.
    await look.picturesStart(page);
    await page.click('[data-toggle-project]'); await pause(40);
    const during = await page.eval(() => { const pics = [...document.body.children].filter(n => n.shadowRoot && n.inert); if (!pics.length) return { pics: 0 }; const inner = [...pics[0].shadowRoot.children].find(x => x.tagName !== 'STYLE') || pics[0]; const r = inner.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { pics: pics.length, hitIsPicture: pics.includes(hit), hit: hit ? hit.tagName + '.' + String(hit.className).split(' ')[0] : '' }; });
    if (!t.reduced) t.state('SIDE-10', 'while the picture fades, what is under the pointer there is the real page', during.pics >= 1 && !during.hitIsPicture, JSON.stringify(during));
    await pause(900); await page.click('[data-toggle-project]'); await pause(900);
    // A terminal put in the trash: its row and its pane.
    await step('SIDE-14', 'terminal row removed', () => page.click(`[data-trash-terminal="${c}"]`), { wait: 1500, max: 3, gone: async () => { await pause(120); return !(await page.exists(`.wb-instance-row [data-instance="${c}"], [data-instance="${c}"]`)); } });
    // Sidebar hidden and shown, also quickly.
    await step('SIDE-01', 'sidebar hidden', () => page.click('[data-action="toggle-sidebar"]'), { max: 2 });
    await step('SIDE-01', 'sidebar shown', () => page.click('[data-action="toggle-sidebar"]'), { expect: false, max: 2 });
    await step('SIDE-01', 'sidebar hidden and shown five times quickly', async () => { for (let i = 0; i < 5; i++) { await page.click('[data-action="toggle-sidebar"]'); await pause(40); } }, { expect: false, max: 6, wait: 1300 });
    await page.click('[data-action="toggle-sidebar"]'); await pause(800);
    t.state('SIDE-01', 'the sidebar is back, fully drawn', await page.shown('#wbSpaces'), '', await page.shot('leaving-sidebar'));
    // Dialogs open and close without leaving anything.
    await step('DLG-01', 'Settings opened and closed with Escape', async () => { await page.click('[data-action="settings"]'); await pause(500); await page.key('Escape'); }, { expect: false, max: 2 });
    await step('SIDE-14', 'second terminal removed', () => page.click(`[data-trash-terminal="${b}"]`), { wait: 1500, max: 3 });
  },
};
