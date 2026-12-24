'use strict';
// Fixture: AI work state, background work and its popover. The page is the real
// main window; the per-second sync answer of the main process gets a stand-in
// "activity" for the real terminal, as a working AI would produce.
const fx = require('../lib/fixture');
const { park } = require('../lib/steps');
module.exports = {
  name: 'fx-work', fixture: true,
  rows: ['SIDE-16', 'SIDE-17', 'SIDE-18', 'DLG-07', 'DLG-08', 'WS-14'],
  async run({ app, page, ws, t, pause }) {
    const id = await ws.activeId();
    await page.waitFor(i => window.__mv.text(i).trim().length > 0, 'prompt', 20000, id);
    await park(page); await pause(1500);
    const ago = s => new Date(Date.now() - s * 1000).toISOString();
    const job = (n, kind = 'command') => ({ id: `job-${n}`, label: `npm run job-${n}`, state: 'running', kind, startedAt: ago(65) });
    const set = act => fx.work(app, { [id]: act });
    const meta = () => page.eval(() => { const n = document.querySelector('.wb-space-meta'); return n ? { spin: Boolean(n.querySelector('.wb-meta-spin')), dot: Boolean(n.querySelector('.wb-meta-dot')), text: n.textContent.trim() } : null; });
    const badges = () => page.eval(() => [...document.querySelectorAll('.wb-background-badge')].map(n => `${n.dataset.backgroundKind}:${n.textContent.trim()}`));

    // SIDE-16 / WS-14: the terminal starts working.
    let o = await page.observe('side16-working', async () => { await set({ state: 'working' }); return page.waitFor(() => Boolean(document.querySelector('.wb-space-meta .wb-meta-spin')), 'the spinner', 6000); }, { ms: 900, frames: 4 });
    t.state('SIDE-16', 'a working terminal gives its project the spinner', (await meta())?.spin, JSON.stringify(await meta()), await page.shot('side16-working'));
    t.moves('SIDE-16', 'the end mark fades in when it changes kind', o, { on: /wb-space-meta/ });
    t.state('WS-14', 'the footer shows the working state', await page.exists('#wbTerminalStatus .wb-terminal-state'), await page.eval(() => document.querySelector('#wbTerminalStatus')?.textContent.replace(/\s+/g, ' ').trim()));
    o = await page.observe('side16-working-idle', async () => {}, { ms: 4200, frames: 0 });
    const spins = o.rec.animations.filter(a => a.iterations === 'infinite' && !a.pre);
    t.still('SIDE-16', 'four syncs of the same state replay nothing', o, {});
    t.calm('SIDE-16', 'the project spinner keeps its beat through redraws', spins.filter(a => /wb-meta-spin/.test(a.el) && a.ct < 60).length === 0, `${spins.filter(a => /wb-meta-spin/.test(a.el)).length} new spinner animations, ${spins.filter(a => /wb-meta-spin/.test(a.el) && a.ct < 60).length} from the beginning`);
    t.calm('WS-14', 'the footer spinner keeps its beat through redraws', spins.filter(a => /wbTerminalStatus|wb-terminal-working/.test(a.el) && a.ct < 60).length === 0, `${spins.filter(a => /wbTerminalStatus|wb-terminal-working/.test(a.el)).length} new`);

    // SIDE-17: badges appear, count, go.
    o = await page.observe('side17-badge', async () => { await set({ state: 'working', background: { count: 1, items: [job(1)] } }); return page.waitFor(() => Boolean(document.querySelector('.wb-work-badge')), 'the badge', 6000); }, { ms: 900, frames: 4 });
    t.state('SIDE-17', 'background work shows its badge with the count', (await badges()).join() === 'work:1', (await badges()).join(), await page.shot('side17-badge'));
    t.moves('SIDE-17', 'the badge fades in', o, { on: /wb-work-badge/ });
    o = await page.observe('side17-count', async () => { await set({ state: 'working', background: { count: 3, items: [job(1), job(2), job(3, 'monitor')] } }); return page.waitFor(() => Boolean(document.querySelector('.wb-monitor-badge')), 'the monitor badge', 6000); }, { ms: 1200, frames: 3 });
    t.state('SIDE-17', 'two works and one monitor: both badges, counted', (await badges()).sort().join() === 'monitor:1,work:2', (await badges()).join());
    t.moves('SIDE-17', 'the monitor badge fades in', o, { on: /wb-monitor-badge/ });
    { const again = (o.started || []).filter(a => a.duration > 0 && /wb-work-badge$/.test(a.el.split(' > ').slice(-1)[0]) ); t.calm('SIDE-17', 'the work badge does not arrive again when only its number changes (1 → 2)', again.length === 0, fx.list(o, /wb-work-badge/).join('; ') || 'nothing on the badge'); if (!t.reduced) t.checks.push({ row: 'SIDE-17', kind: 'motion', name: 'its number rolls', ok: (o.started || []).some(a => a.duration > 0 && /wb-work-badge/.test(a.target) && /opacity/.test(a.name + a.props.join()) && /translate/.test(a.name + a.props.join())), note: fx.list(o, /wb-work-badge/).join('; ') || 'no motion', evidence: o.frames }); }
    o = await page.observe('side17-idle', async () => {}, { ms: 3200, frames: 0 });
    t.still('SIDE-17', 'three syncs of the same work replay nothing', o, {});

    // DLG-07 / DLG-08: the popover and its rows.
    o = await page.observe('dlg07-open', () => page.mouseClick('.wb-work-badge'), { ms: 520, frames: 4, track: ['#wbBackgroundPopover'] });
    const shown = () => page.shown('#wbBackgroundPopover');
    const rows = () => page.eval(() => [...document.querySelectorAll('#wbBackgroundJobs [data-job]')].map(n => n.textContent.replace(/\s+/g, ' ').trim()));
    t.state('DLG-07', 'a click on the badge opens the work list', await shown() && (await rows()).length >= 2, JSON.stringify(await rows()).slice(0, 200), await page.shot('dlg07-open'));
    t.moves('DLG-07', 'the popover opens', o, { on: /wbBackgroundPopover/ });
    const first = await rows();
    o = await page.observe('dlg08-ticks', async () => {}, { ms: 3200, frames: 0 });
    const later = await rows();
    t.state('DLG-08', 'the elapsed time goes on while it is open', first.join() !== later.join(), `${first[0]} → ${later[0]}`);
    t.still('DLG-08', 'the list is rewritten every second and replays nothing', o, { on: /wbBackground|(^| )li$/ }); // the pointer rests on the terminal row, whose hover button is SIDE-21
    o = await page.observe('dlg08-added', async () => { await set({ state: 'working', background: { count: 4, items: [job(4), job(1), job(2), job(3, 'monitor')] } }); return page.waitFor(() => [...document.querySelectorAll('#wbBackgroundJobs [data-job]')].some(n => /job-4/.test(n.textContent)), 'the added work', 6000); }, { ms: 900, frames: 4 });
    t.state('DLG-08', 'the added work is in the list', (await rows()).some(r => /job-4/.test(r)), JSON.stringify(await rows()).slice(0, 240), await page.shot('dlg08-added'));
    t.moves('DLG-08', 'the added row arrives and the others make room', o, { on: /(^| )li$/, max: 300 });
    o = await page.observe('dlg08-ended', async () => { await set({ state: 'working', background: { count: 3, items: [job(4), job(2), job(3, 'monitor')] } }); return page.waitFor(() => ![...document.querySelectorAll('#wbBackgroundJobs [data-job]')].some(n => /job-1\b/.test(n.textContent)), 'the ended work gone', 6000); }, { ms: 900, frames: 4 });
    t.state('DLG-08', 'the ended work is gone and the popover stays open', !(await rows()).some(r => /job-1\b/.test(r)) && await shown(), JSON.stringify(await rows()).slice(0, 240));
    const fades = fx.list(o, /data-job/).filter(x => /opacity/.test(x));
    t.calm('DLG-08', 'no row fades in when one ends (the rest only closes up)', fades.length === 0, fx.list(o, /data-job|wbBackgroundJobs/).join('; ') || 'nothing moved');
    // Escape closes at once; rapid repeats end right.
    o = await page.observe('dlg07-close', () => page.key('Escape'), { ms: 420, frames: 3 });
    t.state('DLG-07', 'Escape closes it and clicks reach what is under it', !(await shown()), '');
    for (let i = 0; i < 5; i++) { await page.mouseClick('.wb-work-badge'); await pause(30); }
    await pause(600);
    t.state('DLG-07', 'five quick clicks on the badge end open and fully drawn', await shown() && Number(await page.eval(() => getComputedStyle(document.querySelector('#wbBackgroundPopover')).opacity)) === 1, '');
    // The work ends while the popover is open.
    o = await page.observe('side17-gone', async () => { await set({ state: 'idle', completed: true, unreadCompletionId: 'answer-1' }); return page.waitFor(() => !document.querySelector('.wb-background-badge'), 'badges gone', 6000); }, { ms: 900, frames: 4, track: ['.wb-work-badge'] });
    t.state('SIDE-17', 'when the work ends the badges and the popover are gone', (await badges()).length === 0 && !(await shown()), (await badges()).join());
    t.still('SIDE-17', 'the badges leave at once (nothing fades out)', o, { on: /wb-background-badge/ });

    // SIDE-16 dot / SIDE-18: an answer to check, then read.
    await page.waitFor(() => Boolean(document.querySelector('.wb-space-meta .wb-meta-dot')) || Number(document.querySelector('#wbInboxCount')?.textContent) > 0, 'the answer mark', 6000).catch(() => {});
    await pause(400);
    t.state('SIDE-16', 'a finished answer gives the project its dot', (await meta())?.dot, JSON.stringify(await meta()), await page.shot('side16-dot'));
    t.state('SIDE-18', 'the "확인할 답" row counts the answer', Number(await page.text('#wbInboxCount')) === 1 && !(await page.eval(() => document.querySelector('#wbReviewInbox').classList.contains('is-empty'))), await page.text('#wbInboxCount'));
    o = await page.observe('side18-empty-again', async () => { await set({ state: 'idle' }); return page.waitFor(() => document.querySelector('#wbReviewInbox').classList.contains('is-empty'), 'empty again', 6000); }, { ms: 700, frames: 4 });
    t.state('SIDE-18', 'with the answer read the row is empty again', await page.eval(() => document.querySelector('#wbReviewInbox').classList.contains('is-empty')), await page.text('#wbInboxCount'));
    // The app itself may mark the answer as read a moment earlier (the pane is in use), so the colour change is
    // judged on a whole cycle recorded in one go: a second answer arrives, then it is read.
    o = await page.observe('side18-cycle', async () => {
      await set({ state: 'idle', completed: true, unreadCompletionId: 'answer-2' });
      await page.waitFor(() => !document.querySelector('#wbReviewInbox').classList.contains('is-empty'), 'the second answer', 6000);
      await new Promise(resolve => setTimeout(resolve, 500));
      await set({ state: 'idle' });
      return page.waitFor(() => document.querySelector('#wbReviewInbox').classList.contains('is-empty'), 'empty again', 6000);
    }, { ms: 700, frames: 4 });
    const inbox = (o.started || []).filter(a => a.duration > 0 && /wbReviewInbox|wbInboxCount/.test(a.el));
    const times = inbox.map(a => a.t).sort((a, b) => a - b), groups = times.filter((x, i) => !i || x - times[i - 1] > 150).length;
    if (t.reduced) t.calm('SIDE-18', 'reduced motion: filled and empty again change at once', inbox.length === 0, `${inbox.length}`);
    else t.checks.push({ row: 'SIDE-18', kind: 'motion', name: 'filled, then empty again: colour, fast, once each way; only the number rolls', ok: groups === 2 && inbox.every(a => a.duration <= 200 && (a.props.every(p => /color/i.test(p)) || /wbInboxCount/.test(a.el))), note: `${groups} colour changes at ${times.filter((x, i) => !i || x - times[i - 1] > 150).map(x => Math.round(x)).join(', ')} ms; ${[...new Set(inbox.map(a => `${a.props.join('+')} ${a.duration} ms`))].join('; ')}`, evidence: o.frames });
    t.state('SIDE-16', 'idle again: the mark is the terminal count', !(await meta())?.spin && !(await meta())?.dot, JSON.stringify(await meta()));
    o = await page.observe('side16-end-idle', async () => {}, { ms: 2200, frames: 0 });
    t.still('SIDE-16', 'idle redraws replay nothing', o, {});
    await app.control('ipcClear');
  },
};
