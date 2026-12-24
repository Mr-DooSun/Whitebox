'use strict';
// Fixture: states of the terminal area that need a slow or failing main
// process. The page is the real main window; answers of the main process are
// held back or made to fail, and connection events are pushed.
const fx = require('../lib/fixture');
const { park, sizes } = require('../lib/steps');
module.exports = {
  name: 'fx-panes', fixture: true,
  rows: ['WS-02', 'WS-11', 'WS-12', 'WS-13', 'WS-15', 'SIDE-13'],
  async run({ app, page, ws, t, pause }) {
    const first = await ws.activeId();
    await page.waitFor(i => window.__mv.text(i).trim().length > 0, 'prompt', 20000, first);
    await park(page); await pause(1200);
    const panes = () => page.eval(() => [...document.querySelectorAll('#wbCanvas .wb-pane')].map(n => { const r = n.getBoundingClientRect(); return `${n.dataset.terminalId}@${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)}x${Math.round(r.height)}`; }));
    const op = el => page.eval(s => { const n = document.querySelector(s); return n ? getComputedStyle(n).opacity : null; }, el);

    // WS-02 / SIDE-13: the creation answer is held back, so the placeholder stays.
    await fx.hold(app, 'terminals:create');
    let o = await page.observe('ws02-creating', async () => { await page.click('[data-action="new-independent"]'); await page.waitFor(() => Boolean(document.querySelector('#wbCanvas .wb-creating')), '"패널 생성 중…"', 5000); }, { ms: 900, frames: 5, track: ['#wbCanvas .wb-creating'] });
    t.state('WS-02', '"패널 생성 중…" is on screen while the terminal is being made', await page.shown('#wbCanvas .wb-creating') && Number(await op('#wbCanvas .wb-creating')) === 1, await page.text('#wbCanvas .wb-creating'), await page.shot('ws02-creating'));
    t.moves('WS-02', '"패널 생성 중…": its parts come one after the other', o, { on: /wb-creating/, wide: true, ignore: /pulse|spin/, max: 420 });
    const entrances = (o.started || []).filter(a => a.duration > 0 && a.iterations !== 'infinite' && /wb-creating/.test(a.target) && /opacity/.test(a.name + a.props.join()));
    const perPart = {}; for (const a of entrances) perPart[a.el] = (perPart[a.el] || 0) + 1;
    t.calm('WS-02', 'each part comes once', t.reduced ? entrances.length === 0 : entrances.length >= 2 && Object.values(perPart).every(n => n === 1), Object.entries(perPart).map(([k, n]) => `${k.split(' > ').slice(-1)[0]} ×${n}`).join('; ') || 'none');
    const pulse = await page.eval(() => (document.querySelector('#wbCanvas .wb-creating > span')?.getAnimations() || []).map(a => ({ name: a.animationName || '', duration: a.effect.getTiming().duration, el: 'div.wb-creating > span', state: a.playState })));
    if (t.reduced) t.calm('WS-02', 'reduced motion: no pulse', pulse.length === 0, `${pulse.length}`);
    else t.state('WS-02', 'the status pulse runs (kept: it is a status)', pulse.length >= 1, pulse.map(a => `${a.name} ${a.duration} ms on ${a.el.split(' > ').slice(-1)[0]}`).join('; '));
    t.state('SIDE-13', 'the sidebar shows the panel being made', await page.exists('.wb-panel-pending'), await page.eval(() => document.querySelector('.wb-panel-pending')?.textContent.replace(/\s+/g, ' ').trim() || ''));
    o = await page.observe('ws02-held', async () => {}, { ms: 3200, frames: 2 });
    t.still('WS-02', 'three seconds of redraws while it waits: no second entrance', o, { on: /wb-creating/ });
    t.still('SIDE-13', 'the sidebar placeholder does not replay while it waits', o, { on: /wb-panel-pending/ });
    t.calm('WS-02', 'the pulse keeps its beat (no new pulse animation while waiting)', o.rec.animations.filter(a => a.iterations === 'infinite' && !a.pre && /wb-creating/.test(a.el)).length === 0, '');
    const before = (await panes()).length;
    o = await page.observe('ws02-created', async () => { await fx.pass(app, 'terminals:create'); await page.waitFor(() => !document.querySelector('#wbCanvas .wb-creating'), 'placeholder gone', 15000); }, { ms: 900, frames: 4 });
    const second = await ws.activeId();
    t.state('WS-02', 'when the answer comes the placeholder is gone and the terminal is there', !(await page.exists('#wbCanvas .wb-creating')) && second !== first && (await panes()).length >= 1, `${before} → ${(await panes()).length} panes`, await page.shot('ws02-created'));
    await page.waitFor(i => window.__mv.text(i).trim().length > 0, 'prompt', 20000, second);
    await pause(600);

    // WS-11: "시작 중…" while the first read of a new terminal is held; it uncovers at once.
    await fx.hold(app, 'terminals:get');
    o = await page.observe('ws11-starting', async () => { page.eval('window.WhiteboxWorkspace.createTerminal().then(() => true)').catch(() => {}); await page.waitFor(() => Boolean(document.querySelector('.wb-pane .wb-pane-loading[role="status"]')), '"시작 중…"', 8000); }, { ms: 1200, frames: 3 });
    t.state('WS-11', '"시작 중…" covers the pane while it starts', await page.shown('.wb-pane .wb-pane-loading[role="status"]'), await page.text('.wb-pane .wb-pane-loading[role="status"]'), await page.shot('ws11-starting'));
    t.still('WS-11', 'still: the cover itself does not animate', o, { on: /wb-pane-loading/ });
    o = await page.observe('ws11-uncover', async () => { await fx.pass(app, 'terminals:get'); await page.waitFor(() => !document.querySelector('.wb-pane .wb-pane-loading'), 'cover gone', 15000); }, { ms: 600, frames: 3, track: ['.wb-pane .wb-pane-loading'] });
    const partial = (o.rec.track[0]?.samples || []).filter(x => !x.gone && x.o < 1);
    t.state('WS-11', 'it uncovers the terminal at once: never half transparent', !(await page.exists('.wb-pane .wb-pane-loading')) && partial.length === 0, `${partial.length} half-transparent frames`);
    t.still('WS-11', 'nothing fades when it is removed', o, { on: /wb-pane-loading/ });
    const third = await ws.activeId();
    await page.waitFor(i => window.__mv.text(i).trim().length > 0, 'prompt', 20000, third).catch(() => {});
    await pause(500);

    // WS-12: the first read of a new terminal fails.
    await fx.fail(app, 'terminals:get', 'stand-in: connection failed');
    o = await page.observe('ws12-failed', async () => { page.eval('window.WhiteboxWorkspace.createTerminal().then(() => true, () => false)').catch(() => {}); await page.waitFor(() => Boolean(document.querySelector('.wb-pane-loading[role="alert"]')), 'the failure note', 10000); }, { ms: 900, frames: 5, track: ['.wb-pane-loading[role="alert"]'] });
    const failed = await page.exists('.wb-pane-loading[role="alert"]');
    t.state('WS-12', 'a failed connection shows the note and "다시 연결"', failed && await page.exists('[data-retry-terminal]') && Number(await op('.wb-pane-loading[role="alert"]')) === 1, failed ? (await page.text('.wb-pane-loading[role="alert"]')).replace(/\s+/g, ' ') : 'no note', await page.shot('ws12-failed'));
    if (failed) {
      t.moves('WS-12', 'the failure note fades in', o, { on: /wb-pane-loading/ });
      o = await page.observe('ws12-idle', async () => {}, { ms: 3200, frames: 0 });
      t.still('WS-12', 'three seconds of redraws do not replay it', o, { on: /wb-pane-loading/ });
      for (let i = 0; i < 3; i++) { await page.click('[data-retry-terminal]').catch(() => {}); await pause(120); }
      await pause(700);
      t.state('WS-12', 'three quick retries that fail again end with the note fully drawn', await page.exists('.wb-pane-loading[role="alert"]') && Number(await op('.wb-pane-loading[role="alert"]')) === 1, '');
      await fx.pass(app, 'terminals:get');
      await page.click('[data-retry-terminal]');
      await page.waitFor(() => !document.querySelector('.wb-pane-loading'), 'connected after retry', 15000).catch(() => {});
      t.state('WS-12', '"다시 연결" with a working connection removes the note', !(await page.exists('.wb-pane-loading')), '');
    } else await fx.pass(app, 'terminals:get');
    await page.eval(() => document.querySelector('[data-action="dismiss-error"]')?.click());
    await pause(800);

    // WS-15: the per-second sync fails.
    const banner = () => page.eval(() => { const n = document.querySelector('#wbError'); return { shown: !n.hidden && getComputedStyle(n).display !== 'none', text: n.textContent.replace(/\s+/g, ' ').trim().slice(0, 80), opacity: getComputedStyle(n).opacity }; });
    const sizesBefore = await panes();
    o = await page.observe('ws15-appears', async () => { await fx.fail(app, 'terminals:collaboration', 'stand-in: sync failed A'); return page.waitFor(() => { const n = document.querySelector('#wbError'); return !n.hidden && /sync failed A/.test(n.textContent); }, 'the banner', 6000); }, { ms: 900, frames: 5, track: ['#wbError'] });
    t.state('WS-15', 'a failure shows the banner above the terminals', (await banner()).shown && (await banner()).opacity === '1', JSON.stringify(await banner()), await page.shot('ws15-banner'));
    t.moves('WS-15', 'the banner fades in', o, { on: /wbError/ });
    o = await page.observe('ws15-repeats', async () => {}, { ms: 4200, frames: 0, track: [`#wbPane-${CSS_ESC(first)}`] });
    t.still('WS-15', 'the same failure reported four more times replays nothing', o, { on: /wbError/ });
    o = await page.observe('ws15-other', async () => { await fx.fail(app, 'terminals:collaboration', 'stand-in: sync failed B'); return page.waitFor(() => /sync failed B/.test(document.querySelector('#wbError').textContent), 'the other message', 6000); }, { ms: 900, frames: 4 });
    t.moves('WS-15', 'another message fades in', o, { on: /wbError/ });
    o = await page.observe('ws15-dismiss', () => page.click('[data-action="dismiss-error"]'), { ms: 300, frames: 3, track: ['#wbError'] });
    // The failure goes on, so the banner may come back within the second; "at once" is judged on the frames right after the click.
    const after = (o.rec.track[0]?.samples || []).filter(x => x.t > 40 && x.t < 120);
    const drawn = after.filter(x => !x.gone && x.vis !== false && x.h > 0);
    t.state('WS-15', 'dismissed: it leaves at once (not drawn two frames after the click)', after.length > 0 && drawn.length === 0, `${drawn.length} of ${after.length} frames between 40 and 120 ms still show it`);
    await fx.pass(app, 'terminals:collaboration');
    await page.waitFor(() => document.querySelector('#wbError').hidden, 'banner gone when resolved', 8000).catch(() => {});
    await pause(900);
    o = await page.observe('ws15-resolved', async () => {}, { ms: 1500, frames: 0 });
    t.state('WS-15', 'resolved: the banner is gone and the terminals are back at their size', !(await banner()).shown && (await panes()).join() === sizesBefore.join(), `${sizesBefore.length} panes`);
    t.still('WS-15', 'nothing moves after it is resolved', o, {});
    // Rapid: fail and resolve several times.
    for (let i = 0; i < 4; i++) { await fx.fail(app, 'terminals:collaboration', `stand-in: flap ${i}`); await pause(350); await fx.pass(app, 'terminals:collaboration'); await pause(350); }
    await pause(2500);
    t.state('WS-15', 'a failure that comes and goes four times ends with no banner', !(await banner()).shown, JSON.stringify(await banner()));

    // WS-13: the shell connection is lost and comes back.
    const place = await panes();
    await fx.push(app, 'terminals:connection', { state: 'reconnecting' });
    o = await page.observe('ws13-lost', async () => {}, { ms: 1200, frames: 2 });
    t.state('WS-13', 'the footer says the shell is reconnecting', /연결/.test(await page.text('#wbConnection')), await page.text('#wbConnection'), await page.shot('ws13-lost'));
    t.still('WS-13', 'still: losing the connection moves nothing', o, {});
    t.state('WS-13', 'the panes keep their place while it is lost', (await panes()).join() === place.join(), '');
    await fx.push(app, 'terminals:connection', { state: 'connected' });
    o = await page.observe('ws13-back', async () => {}, { ms: 2500, frames: 3 });
    await page.waitFor(n => document.querySelectorAll('#wbCanvas .wb-pane').length === n, 'panes mounted again', 10000, place.length).catch(() => {});
    t.state('WS-13', 'back: the panes are mounted again in the same place', (await panes()).join() === place.join(), `${(await panes()).length} of ${place.length}`, await page.shot('ws13-back'));
    t.still('WS-13', 'still: mounting the panes again plays no arrival', o, { on: /wb-pane|wbCanvas|wb-split/ });
    await app.control('ipcClear');
  },
};
function CSS_ESC(id) { return String(id).replace(/[^a-zA-Z0-9_-]/g, c => `\\${c}`); }
