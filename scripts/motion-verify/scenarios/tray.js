'use strict';
// Menu-bar popover. The harness's launcher replaces the menu-bar icon with an
// object that draws nothing; a click on it opens the app's real popover window.
module.exports = {
  name: 'tray',
  rows: ['TRAY-01', 'TRAY-02', 'TRAY-03', 'TRAY-04', 'TRAY-05', 'TRAY-06', 'TRAY-07', 'TRAY-08'],
  async run({ app, page, ws, t, pause }) {
    const first = await ws.activeId();
    await page.waitFor(i => window.__mv.text(i).trim().length > 0, 'prompt', 20000, first);
    const main = (await app.control('windows')).find(w => /index\.html/.test(w.url));
    // Closing the main window with a terminal running leaves the app in the menu bar.
    await app.control('closeWindow', { id: main.id });
    for (let i = 0; i < 40 && !(await app.control('trays')).length; i++) await pause(100);
    t.state('TRAY-01', 'closing the window with a terminal running leaves a menu-bar icon', (await app.control('trays')).length === 1, '');
    const win = async () => (await app.control('windows')).find(w => /tray-popover/.test(w.url));
    await app.control('tray', { event: 'click' });
    for (let i = 0; i < 60 && !(await win())?.visible; i++) await pause(50);
    const w0 = await win();
    if (!w0) { t.state('TRAY-01', 'a click opens the popover', false, 'no popover window'); return; }
    const tray = await app.windowPage(w0.id, 'tray');
    const born = await tray.sinceCreated().catch(() => null);
    await pause(600);
    const fits = async () => { const b = (await win()).bounds; const m = await tray.eval(() => { const c = document.querySelector('#card'); return { card: c.offsetHeight, rect: Math.round(c.getBoundingClientRect().height), scroll: document.documentElement.scrollHeight, inner: innerHeight, opacity: getComputedStyle(c).opacity }; }); return { window: b.height, ...m }; };
    let size = await fits();
    t.state('TRAY-01', 'the popover is open, fully drawn, and its window is as tall as the card', size.opacity === '1' && size.scroll <= size.inner + 1, JSON.stringify(size), await tray.shot('tray01-open'));
    t.info('TRAY-01', 'first opening, recorded by the window itself', (born?.animations || []).filter(a => a.iterations !== 'infinite').map(a => `${a.name || a.props.join('+')} ${a.duration}ms on ${a.el}`).join('; ') || 'none');

    // TRAY-02: close is at once. TRAY-01: opening again.
    await app.control('tray', { event: 'click' });
    await pause(120);
    t.state('TRAY-02', 'a second click hides the popover at once', !(await win())?.visible, '');
    let o = await tray.observe('tray01-reopen', async () => { await app.control('tray', { event: 'click' }); }, { ms: 700, frames: 4, track: ['#card'] });
    t.state('TRAY-01', 'it opens again', (await win())?.visible === true, '');
    t.moves('TRAY-01', 'popover opens', o, { on: /main#card/, max: 280 });
    const scaled = (o.started || []).filter(a => /scale|transform/.test(a.name + a.props.join()));
    t.info('TRAY-01', 'does the opening scale the card (its height is measured meanwhile)', scaled.length ? scaled.map(a => `${a.name || a.props.join('+')}`).join('; ') : 'no scale');
    size = await fits();
    t.state('TRAY-01', 'after opening, the window is as tall as its content (nothing cut off)', size.scroll <= size.inner + 1, JSON.stringify(size));
    for (let i = 0; i < 5; i++) { await app.control('tray', { event: 'click' }); await pause(40); }
    await pause(600);
    t.state('TRAY-01', 'five quick clicks end hidden', !(await win())?.visible, '');
    await app.control('tray', { event: 'click' }); await pause(700);
    t.state('TRAY-01', 'and one more opens it fully drawn', (await win())?.visible === true && (await fits()).opacity === '1', JSON.stringify(await fits()), await tray.shot('tray01-rapid-end'));

    // TRAY-07: the live dot repeats while something runs.
    o = await tray.observe('tray07-dot', async () => {}, { ms: 1500, frames: 0 });
    const dot = o.rec.animations.filter(a => a.iterations === 'infinite');
    t.info('TRAY-07', 'repeats while one terminal runs', dot.map(a => `${a.name} ${a.duration}ms on ${a.el}`).join('; ') || 'none');
    if (t.reduced) t.calm('TRAY-07', 'reduced motion: the live dot does not repeat and is still drawn', dot.length === 0 && await tray.shown('.dot'), `${dot.length} repeats`);
    else t.calm('TRAY-07', 'while a terminal runs, the only repeat in the popover is the live dot', dot.length <= 1 && dot.every(a => /dot/i.test(a.el)), dot.map(a => `${a.name} on ${a.el}`).join('; ') || 'none');
    t.still('TRAY-03', 'the open popover replays nothing while it refreshes', o, {});

    // TRAY-08: hover. TRAY-06: quit confirmation (the "끝내기" button is never pressed).
    o = await tray.observe('tray08-hover', () => tray.hover('#list .row'), { ms: 360, frames: 2 });
    t.moves('TRAY-08', 'row colour on hover', o, { on: /button\.row|\.row/, min: 60 });
    await tray.moveTo(5, 5);
    o = await tray.observe('tray06-confirm', () => tray.click('#quit'), { ms: 620, frames: 4, track: ['#confirm'] });
    await pause(300);
    size = await fits();
    t.state('TRAY-06', 'the confirmation is shown and the window follows its height', await tray.shown('#confirm') && size.scroll <= size.inner + 1, JSON.stringify(size), await tray.shot('tray06-confirm'));
    t.moves('TRAY-06', 'confirmation fades in', o, { on: /section#confirm|confirm/ });
    const heights = new Set(o.rec.track[0].samples.filter(s => s.vis && !s.gone).map(s => s.h));
    t.calm('TRAY-06', 'the confirmation appears at its final height (no growing box)', heights.size <= 1, `heights seen: ${[...heights].join(', ')}`);
    await tray.key('Escape'); await pause(150);
    const afterEscape = { confirm: await tray.shown('#confirm'), visible: (await win())?.visible };
    t.info('TRAY-06', 'Escape while confirming', JSON.stringify(afterEscape));
    if (!afterEscape.visible) { await app.control('tray', { event: 'click' }); await pause(600); }
    if (await tray.shown('#confirm')) { await tray.click('#cancelQuit'); await pause(120); }
    t.state('TRAY-06', 'cancel closes the confirmation at once and the actions are back', !(await tray.shown('#confirm')) && await tray.shown('#openMain'), '');
    for (let i = 0; i < 3; i++) { await tray.click('#quit'); await pause(30); await tray.click('#cancelQuit'); await pause(30); }
    await pause(500);
    size = await fits();
    t.state('TRAY-06', 'three quick open/cancel rounds end without the confirmation, window fitting', !(await tray.shown('#confirm')) && size.scroll <= size.inner + 1, JSON.stringify(size), await tray.shot('tray06-rapid-end'));

    // TRAY-03: a new terminal while the popover is open: its row arrives; nothing else replays.
    const rows = () => tray.eval(() => document.querySelectorAll('#list .row').length);
    const before = await rows();
    o = await tray.observe('tray03-row-added', async () => { await page.eval('window.WhiteboxWorkspace.createTerminal().then(() => true)'); }, { ms: 3200, frames: 5 });
    for (let i = 0; i < 40 && (await rows()) === before; i++) await pause(100);
    await pause(400);
    t.state('TRAY-03', 'the new terminal is listed while the popover is open', (await rows()) === before + 1, `${before} → ${await rows()} rows; count ${await tray.text('#terminalsCount')}`, await tray.shot('tray03-added'));
    if (!((await rows()) === before + 1)) t.info('TRAY-03', 'row motion', 'not judged: the list did not change while open');
    else t.moves('TRAY-03', 'the new row arrives', o, { on: /button\.row|#list|\.row/ });
    size = await fits();
    t.state('TRAY-03', 'the window fits the longer list', size.scroll <= size.inner + 1, JSON.stringify(size));
    o = await tray.observe('tray03-idle', async () => {}, { ms: 2200, frames: 0 });
    t.still('TRAY-03', 'later refreshes replay nothing', o, {});
    // TRAY-07 / TRAY-05: every terminal ends while the popover is open.
    for (const s of (await ws.state()).sessions) await page.eval(i => window.WhiteboxWorkspace.trashInstance(i), s.id).catch(() => {});
    await pause(3500);
    if ((await win())?.visible) {
      o = await tray.observe('tray07-nothing-running', async () => {}, { ms: 1500, frames: 0 });
      const left = o.rec.animations.filter(a => a.iterations === 'infinite');
      const count = await tray.text('#terminalsCount');
      if (count === '0') t.calm('TRAY-07', 'with nothing running the live dot does not repeat', left.length === 0, left.map(a => `${a.name} on ${a.el}`).join('; ') || 'no repeat', await tray.shot('tray07-nothing-running'));
      else t.info('TRAY-07', 'nothing running', `not reached: the popover still counts ${count}`);
      t.info('TRAY-05', 'recent section with nothing running', JSON.stringify({ shown: await tray.shown('#recent'), rows: await rows() }));
    } else t.info('TRAY-07', 'nothing running', 'not reached: the popover closed when the last terminal ended');
    if ((await win())?.visible) { await app.control('tray', { event: 'click' }); await pause(200); }
    t.state('TRAY-02', 'closed at the end', !(await win())?.visible, '');
  },
};
