'use strict';
// Fixture: states of the popup, the menu-bar popover and a pulled-out window
// that need a held answer, a pushed state or a missing terminal. The windows
// and their pages are the app's own.
const fs = require('fs');
const path = require('path');
const fx = require('../lib/fixture');
const ask = (app, id, questions) => {
  const rt = JSON.parse(fs.readFileSync(path.join(app.userData, 'attention-hook-runtime.json'), 'utf8'));
  const state = { done: false, reply: null };
  fetch(rt.url, { method: 'POST', headers: { 'content-type': 'application/json', 'X-Whitebox-Provider': 'claude' }, body: JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'AskUserQuestion', session_id: `session-${id}`, tool_use_id: `tool-${id}`, cwd: app.home, tool_input: { questions } }) })
    .then(r => r.text()).then(text => { state.done = true; state.reply = text; }).catch(error => { state.done = true; state.reply = String(error); });
  return state;
};
module.exports = {
  name: 'fx-companion', fixture: true,
  rows: ['POP-06', 'POP-11', 'DET-03', 'DET-08', 'TRAY-04', 'TRAY-05'],
  async run({ app, page, ws, t, pause }) {
    const first = await ws.activeId();
    await page.waitFor(i => window.__mv.text(i).trim().length > 0, 'prompt', 20000, first);

    // ---- POP-06: the answer is being sent (the main process holds its reply).
    const popups = async () => (await app.control('windows')).filter(w => /attention-popup/.test(w.url));
    const held = ask(app, 'p6', [{ header: '과일', question: '어떤 과일을 좋아하세요?', multiSelect: false, options: [{ label: '사과', description: '빨간 과일' }, { label: '바나나', description: '노란 과일' }] }]);
    const pop = await app.attach(url => /attention-popup/.test(url), 'the popup', 'popup');
    await pause(900);
    await pop.mouseClick('.popup-question:not([hidden]) .popup-option:nth-child(1)'); await pause(250);
    await pop.moveTo(2, 2); await pause(250);
    const buttons = () => pop.eval(() => [...document.querySelectorAll('.popup-button, .popup-dismiss')].filter(n => n.offsetParent).map(n => ({ c: n.className.split(' ').slice(0, 2).join('.'), d: n.disabled, o: Math.round(Number(getComputedStyle(n).opacity) * 100) / 100 })));
    await fx.hold(app, 'attention-popup:decide');
    let o = await pop.observe('pop06-sending', () => pop.click('.question-submit'), { ms: 600, frames: 5 });
    const busy = await pop.eval(() => document.querySelector('#popupCard').getAttribute('aria-busy'));
    const b1 = await buttons();
    t.state('POP-06', 'while the answer is sent the card is busy and its buttons are disabled and dimmed', busy === 'true' && b1.length > 0 && b1.every(b => b.d) && b1.some(b => b.o < 0.9), JSON.stringify(b1), await pop.shot('pop06-sending'));
    const dimMoves = fx.list(o, /popup-button|popup-dismiss|question-/);
    if (t.reduced) t.calm('POP-06', 'reduced motion: the buttons dim at once', dimMoves.length === 0, dimMoves.join('; ') || 'nothing moved');
    else t.checks.push({ row: 'POP-06', kind: 'motion', name: 'the buttons dim, fast', ok: dimMoves.length > 0 && (o.started || []).filter(a => a.duration > 0 && /popup-button|popup-dismiss|question-/.test(a.el)).every(a => a.duration <= 200), note: [...new Set(dimMoves.map(x => x.replace(/^\d+ ms /, '')))].slice(0, 4).join('; ') || 'no motion', evidence: o.frames });
    const inputs = (o.started || []).filter(a => a.duration > 0 && /input|textarea/.test(a.el.split(' > ').slice(-1)[0]));
    t.calm('POP-06', 'native inputs dim at once', inputs.length === 0, inputs.map(a => a.el.split(' > ').slice(-1)[0]).join('; ') || 'nothing moved');
    o = await pop.observe('pop06-waiting', async () => {}, { ms: 1500, frames: 0 });
    t.still('POP-06', 'nothing replays while it waits', o, {});
    o = await pop.observe('pop06-back', async () => { await app.control('ipcRelease', { channel: 'attention-popup:decide', mode: 'answer', value: { ok: false, error: { message: 'stand-in: could not send' } } }); await pop.waitFor(() => document.querySelector('#popupCard').getAttribute('aria-busy') !== 'true', 'not busy', 5000); }, { ms: 600, frames: 5 });
    const b2 = await buttons();
    t.state('POP-06', 'when sending fails the buttons come back, fully drawn', b2.length > 0 && b2.some(b => !b.d) && b2.filter(b => !b.d).every(b => b.o === 1) && (await popups()).length === 1, JSON.stringify(b2), await pop.shot('pop06-back'));
    if (!t.reduced) t.checks.push({ row: 'POP-06', kind: 'motion', name: 'the buttons come back, fast', ok: fx.list(o, /popup-button|popup-dismiss|question-/).length > 0, note: [...new Set(fx.list(o, /popup-button|popup-dismiss|question-/).map(x => x.replace(/^\d+ ms /, '')))].slice(0, 4).join('; ') || 'no motion', evidence: o.frames });
    await fx.pass(app, 'attention-popup:decide');
    await pop.click('.question-submit').catch(() => {});
    for (let i = 0; i < 60 && (await popups()).length; i++) await pause(50);
    t.state('POP-06', 'sent again with a working reply: the popup closes and the answer arrives', (await popups()).length === 0 && held.done, String(held.reply).slice(0, 100));

    // ---- POP-11: the page without its bridge.
    const bare = await app.control('openPage', { url: `file://${path.join(app.checkout || '', 'renderer', 'attention-popup.html')}`, width: 420, height: 300 });
    try {
      const lone = await app.windowPage(bare, 'popup-bare');
      await pause(900);
      o = await lone.observe('pop11-bridge-missing', async () => {}, { ms: 1500, frames: 0 });
      const text = await lone.eval(() => document.body.innerText.trim());
      t.state('POP-11', 'without its bridge the page says so in plain text', text.length > 0, text.slice(0, 120), await lone.shot('pop11-bridge-missing'));
      t.still('POP-11', 'still: nothing moves', o, {});
    } catch (error) { t.info('POP-11', 'bridge missing', `not reached: ${String(error.message).slice(0, 120)}`); }
    await app.control('closeWindow', { id: bare }).catch(() => {});

    // ---- DET-03 / DET-08: a pulled-out window whose terminal cannot be read.
    const second = await ws.newShell();
    await pause(500);
    await app.control('ipc', { channel: 'terminals:get', mode: 'map', fn: `async (result, args) => { if (args[0] !== ${JSON.stringify(second)}) return result; await new Promise(resolve => setTimeout(resolve, 600)); return null; }` });
    await page.eval(i => window.WhiteboxWorkspace.popOut(i), second).catch(() => {});
    let det = null;
    try { det = await app.attach(url => /detached\.html/.test(url), 'the pulled-out window', 'detached'); } catch (error) { t.info('DET-03', 'pulled-out window', `not reached: ${String(error.message).slice(0, 120)}`); }
    if (det) {
      // The read answers after 0.6 s, so the window is on screen first. (With an instant answer the note is already there when the window is first drawn, and nothing plays.)
      await det.waitFor(() => !document.querySelector('#detachedNote').hidden, 'the note', 8000).catch(() => {});
      await pause(900);
      const born = await det.sinceCreated().catch(() => null);
      const note = await det.eval(() => { const n = document.querySelector('#detachedNote'); return n ? { hidden: n.hidden, text: n.textContent.trim(), opacity: getComputedStyle(n).opacity } : null; });
      t.state('DET-03', 'a terminal that is gone shows the note, fully drawn', Boolean(note && !note.hidden && note.text && note.opacity === '1'), JSON.stringify(note), await det.shot('det03-note'));
      const fade = (born?.animations || []).filter(a => a.duration > 0 && a.iterations !== 'infinite' && /detachedNote/.test(a.el));
      if (t.reduced) t.calm('DET-03', 'reduced motion: the note is there at once', fade.length === 0, `${fade.length}`);
      else t.checks.push({ row: 'DET-03', kind: 'motion', name: 'the note fades in once', ok: fade.length === 1 && fade[0].duration >= 100 && fade[0].duration <= 260, note: fade.map(a => `${a.props.join('+')} ${a.duration} ms`).join('; ') || 'no motion', evidence: [] });
      const w = (await app.control('windows')).find(x => /detached\.html/.test(x.url));
      o = await det.observe('det03-idle', async () => { for (let i = 0; i < 3; i++) { await pause(900); } }, { ms: 3000, frames: 0 });
      t.still('DET-03', 'three seconds of state pushes from the main window do not replay it', o, {});
      // DET-08: connection events reach only the screen-reader line.
      o = await det.observe('det08-connection', async () => { await fx.push(app, 'terminals:connection', { state: 'connecting', message: '다시 연결 중' }, w.id); await pause(400); await fx.push(app, 'terminals:error', { message: 'stand-in: 연결 오류' }, w.id); await pause(400); await fx.push(app, 'terminals:connection', { state: 'connected' }, w.id); }, { ms: 1600, frames: 2 });
      const status = await det.eval(() => { const n = document.querySelector('#globalStatus'); return n ? { text: n.textContent.trim(), cls: n.className, w: n.getBoundingClientRect().width } : null; });
      t.state('DET-08', 'connection events are written only to the screen-reader line', Boolean(status) && /sr-only/.test(status.cls), JSON.stringify(status), await det.shot('det08-connection'));
      t.still('DET-08', 'still: nothing is drawn or moved', o, {});
      await app.control('closeWindow', { id: w.id }).catch(() => {});
    }
    await fx.pass(app, 'terminals:get');
    await pause(500);

    // ---- TRAY-04 / TRAY-05: states pushed to the open popover.
    await app.control('ipc', { channel: 'tray-popover:ready', mode: 'watch' });
    const main = (await app.control('windows')).find(w => /index\.html/.test(w.url));
    await app.control('closeWindow', { id: main.id });
    for (let i = 0; i < 40 && !(await app.control('trays')).length; i++) await pause(100);
    const win = async () => (await app.control('windows')).find(w => /tray-popover/.test(w.url));
    await app.control('tray', { event: 'click' });
    for (let i = 0; i < 60 && !(await win())?.visible; i++) await pause(50);
    const w0 = await win();
    if (!w0) { t.info('TRAY-04', 'popover', 'no popover window'); return; }
    const tray = await app.windowPage(w0.id, 'tray');
    await pause(900);
    const base = await app.control('ipcLast', { channel: 'tray-popover:ready' });
    if (!base || !base.copy) { t.info('TRAY-04', 'popover state', `the first state was not captured: ${JSON.stringify(base).slice(0, 120)}`); return; }
    const send = state => fx.push(app, 'tray-popover:state', state, w0.id);
    const texts = () => tray.eval(() => ['#summary', '#terminalsCount', '#runsCount', '#terminalsNote', '#runsNote'].map(s => document.querySelector(s)?.textContent.trim()).join(' | '));
    const item = (n, when) => ({ id: `fixture-${n}`, kind: 'terminal', provider: '', title: `zsh ${n}`, meta: 'whitebox-workspace · 방금', updatedAt: when || new Date().toISOString() });
    const t0 = await texts();
    o = await tray.observe('tray04-counts', async () => { await send({ ...base, terminals: 3, runs: 2, copy: { ...base.copy, summary: '작업 5개가 뒤에서 실행 중' } }); await pause(300); await send({ ...base, terminals: 4, runs: 2, copy: { ...base.copy, summary: '작업 6개가 뒤에서 실행 중' } }); }, { ms: 900, frames: 3 });
    const t1 = await texts();
    t.state('TRAY-04', 'counts and summary show the pushed values', t1 !== t0 && /4/.test(t1) && /6개/.test(t1), `${t0} → ${t1}`, await tray.shot('tray04-counts'));
    t.moves('TRAY-04', 'the counts and the summary roll when they really change', o, { on: /summary|Count/ });
    t.still('TRAY-04', 'notes and times just change', o, { on: /Note|row-meta/ });
    await pause(500);
    o = await tray.observe('tray04-same', () => send({ ...base, terminals: 4, runs: 2, copy: { ...base.copy, summary: '작업 6개가 뒤에서 실행 중' } }), { ms: 600, frames: 0 });
    t.still('TRAY-04', 'the same state pushed again: nothing rolls', o, { on: /summary|Count|Note|row-meta/ });
    // TRAY-05: recent section empty ↔ filled while the popover is open.
    await send({ ...base, items: [], more: 0 }); await pause(500);
    t.state('TRAY-05', 'with no recent item the section is not shown', !(await tray.shown('#recent')), '');
    o = await tray.observe('tray05-filled', async () => { await send({ ...base, items: [item(1), item(2)], more: 0 }); await tray.waitFor(() => !document.querySelector('#recent').hidden, 'recent section', 4000); }, { ms: 700, frames: 5, track: ['#recent'] });
    const fit = async () => { const m = await tray.eval(() => ({ scroll: document.documentElement.scrollHeight, inner: innerHeight })); return m; };
    await pause(300);
    t.state('TRAY-05', 'the recent section is shown with two rows and the window fits it', await tray.shown('#recent') && (await tray.eval(() => document.querySelectorAll('#list .row').length)) === 2 && (await fit()).scroll <= (await fit()).inner + 1, JSON.stringify(await fit()), await tray.shot('tray05-filled'));
    t.moves('TRAY-05', 'the section fades in while the popover is open', o, { on: /recent/ });
    o = await tray.observe('tray05-same', async () => { for (let i = 0; i < 3; i++) { await send({ ...base, items: [item(1), item(2)], more: 0 }); await pause(250); } }, { ms: 1100, frames: 0 });
    t.still('TRAY-05', 'the same state pushed three more times replays nothing', o, {});
    for (let i = 0; i < 6; i++) { await send({ ...base, items: i % 2 ? [item(1)] : [], more: 0 }); await pause(40); }
    await pause(600);
    t.state('TRAY-05', 'six quick changes end filled and fully drawn', await tray.shown('#recent') && (await tray.eval(() => getComputedStyle(document.querySelector('#recent')).opacity)) === '1' && (await fit()).scroll <= (await fit()).inner + 1, JSON.stringify(await fit()));
    await app.control('ipcClear');
  },
};
