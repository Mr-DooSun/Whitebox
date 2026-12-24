'use strict';
// Fixture, second round: the popup's travelling pick, page direction and a
// revision while answering (POP-03/04/05); the menu-bar popover opened by a
// click on the stand-in icon: parts in turn, a row that leaves (TRAY-10/11).
// The popup is opened by the app's own hook server; states are pushed through
// the stubbed channels only.
const fs = require('fs');
const path = require('path');
const fx = require('../lib/fixture');
const look = require('../lib/look');
const ask = (app, id, questions) => {
  const rt = JSON.parse(fs.readFileSync(path.join(app.userData, 'attention-hook-runtime.json'), 'utf8'));
  const state = { done: false, reply: null };
  fetch(rt.url, { method: 'POST', headers: { 'content-type': 'application/json', 'X-Whitebox-Provider': 'claude' }, body: JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'AskUserQuestion', session_id: `session-${id}`, tool_use_id: `tool-${id}`, cwd: app.home, tool_input: { questions } }) })
    .then(r => r.text()).then(text => { state.done = true; state.reply = text; }).catch(error => { state.done = true; state.reply = String(error); });
  return state;
};
const two = [
  { header: '과일', question: '어떤 과일을 좋아하세요?', multiSelect: false, options: [{ label: '사과' }, { label: '바나나', description: '노란 과일' }, { label: '포도' }] }, // short rows: the window must stay under its largest height, or the free-text field opens out of sight
  { header: '색', question: '어떤 색이 좋아요?', multiSelect: false, options: [{ label: '파랑', description: '하늘 색' }, { label: '초록', description: '숲 색' }] },
];
module.exports = {
  name: 'fx-companion2',
  fixture: true,
  rows: ['POP-03', 'POP-04', 'POP-05', 'TRAY-04', 'TRAY-10', 'TRAY-11'],
  timeoutSec: 200,
  async run({ app, page, ws, t, pause }) {
    const first = await ws.activeId();
    await page.waitFor(i => window.__mv.text(i).trim().length > 0, 'prompt', 20000, first);
    await app.control('ipc', { channel: 'attention-popup:ready', mode: 'watch' });
    const popups = async () => (await app.control('windows')).filter(w => /attention-popup/.test(w.url));
    const held = ask(app, 'r2', two);
    const pop = await app.attach(url => /attention-popup/.test(url), 'the popup', 'popup');
    await pause(900);
    const popWin = (await popups())[0];
    const opt = n => `.popup-question:not([hidden]) .popup-option:nth-child(${n})`;
    const picked = () => pop.eval(() => [...document.querySelectorAll('.popup-question:not([hidden]) .popup-option')].map(n => (n.querySelector('input').checked ? 'x' : '-') + (n.classList.contains('is-picked') ? 'P' : '')).join(' '));
    const insets = o => (o.started || []).filter(a => a.duration > 0 && /inset/.test(a.name + a.props.join()));

    // ---- POP-05: the pick travels from the choice before.
    await pop.mouseClick(opt(1)); await pause(450);
    let o = await pop.observe('pop05-travel', async () => { await pop.mouseClick(opt(2)); return picked(); }, { ms: 500, frames: 5 });
    t.state('POP-05', 'the second choice is picked in the step of the press', /^- xP/.test(o.actResult || await picked()), o.actResult);
    if (t.reduced) t.calm('POP-05', 'reduced motion: the highlight is simply on the new choice', insets(o).length === 0, `${insets(o).length} motions`);
    else t.checks.push({ row: 'POP-05', kind: 'motion', name: 'single choice: the picked highlight travels from the choice before (180 ms), once', ok: insets(o).length === 1 && Math.abs(insets(o)[0].duration - 180) <= 10, note: insets(o).map(a => `${a.props.join('+')} ${a.duration} ms on ${a.el}`).join('; ') || 'no travelling highlight', evidence: o.frames });
    for (const n of [1, 3, 1, 2, 3, 1]) { await pop.mouseClick(opt(n)); await pause(40); }
    await pause(600);
    t.state('POP-05', 'six quick picks end with the last one picked, and only one highlight', /^xP - -/.test(await picked()), await picked(), await pop.shot('pop05-quick-picks'));
    // "기타": its field leaves as a picture when another choice is taken.
    const other = await pop.eval(() => [...document.querySelectorAll('.popup-question:not([hidden]) .popup-option')].length);
    await pop.mouseClick(opt(other)); await pause(500);
    const fieldShown = await pop.shown('.popup-question:not([hidden]) .popup-other-text');
    if (fieldShown) {
      await look.picturesStart(pop);
      await pop.mouseClick(opt(1));
      const goneAtOnce = !(await pop.shown('.popup-question:not([hidden]) .popup-other-text'));
      await pause(700);
      const pics = await look.picturesSeen(pop);
      t.state('POP-05', 'the "기타" field is gone in the step of the press', goneAtOnce, '');
      if (t.reduced) t.calm('POP-05', 'reduced motion: the field leaves no picture', pics.list.length === 0, look.picturesText(pics));
      else { t.checks.push({ row: 'POP-05', kind: 'motion', name: 'the "기타" field leaves a fading picture', ok: pics.list.length === 1, note: look.picturesText(pics), evidence: [] }); t.calm('POP-05', 'the picture takes no click and is gone when its fade ends', look.picturesOk(pics, { maxMs: 400 }), look.picturesText(pics)); }
      const s = await pop.eval(() => ({ inner: innerHeight, scroll: document.documentElement.scrollHeight }));
      t.state('POP-05', 'the window fits again after the field left (nothing clipped)', s.scroll <= s.inner + 1, JSON.stringify(s));
    } else t.info('POP-05', '"기타" field', 'this question has no free-text choice');

    // ---- POP-04: the next page comes from the right, the one before from the left.
    const side = async (button, id) => {
      await pop.eval(i => { const rec = window.__mvSide = { xs: [], on: true }; const tick = () => { const n = document.querySelector(`.popup-question[data-question-id="${i}"]`); if (n && !n.hidden) { const tr = getComputedStyle(n).translate; rec.xs.push(tr === 'none' ? 0 : parseFloat(tr)); } if (rec.on) requestAnimationFrame(tick); }; requestAnimationFrame(tick); return true; }, id);
      await pop.click(button); await pause(450);
      return pop.eval(() => { const r = window.__mvSide; r.on = false; return r.xs; });
    };
    const nextXs = await side('.question-next', 'question-2');
    const prevXs = await side('.question-previous', 'question-1');
    const firstMove = xs => xs.find(x => Math.abs(x) > 0.2) || 0;
    if (t.reduced) t.calm('POP-04', 'reduced motion: the pages are simply shown', nextXs.every(x => x === 0) && prevXs.every(x => x === 0), `next ${nextXs.slice(0, 5).join(',')}; previous ${prevXs.slice(0, 5).join(',')}`);
    else t.checks.push({ row: 'POP-04', kind: 'motion', name: 'next comes from the right and previous from the left, both end in place', ok: firstMove(nextXs) > 0 && firstMove(prevXs) < 0 && nextXs[nextXs.length - 1] === 0 && prevXs[prevXs.length - 1] === 0, note: `next x per frame: ${nextXs.slice(0, 9).map(x => Math.round(x * 10) / 10).join(', ')}; previous: ${prevXs.slice(0, 9).map(x => Math.round(x * 10) / 10).join(', ')}`, evidence: [await pop.shot('pop04-direction')] });
    t.state('POP-04', 'back on the first question, the pick made there is still shown', /^xP/.test(await picked()), await picked());

    // ---- POP-03: a revision while answering.
    const request = await app.control('ipcLast', { channel: 'attention-popup:ready' });
    const req = request && (request.request || request);
    if (!req || !req.id) t.info('POP-03', 'revision', `the request was not captured: ${JSON.stringify(request).slice(0, 160)}`);
    else {
      await pop.moveTo(2, 2); await pause(300);
      const PARTS = /popup-(eyebrow|title|request-context|body|detail|command|option|button|question)|question-description|legend/;
      o = await pop.observe('pop03-same-words', () => fx.push(app, 'attention-popup:request', { ...req, mvNote: 'same words' }, popWin.id), { ms: 600, frames: 0 });
      t.still('POP-03', 'a new revision that reads the same plays nothing', o, { on: PARTS, allow: /inset/ });
      const changed = JSON.parse(JSON.stringify(req).replace('노란 과일', '아주 노란 과일'));
      o = await pop.observe('pop03-new-words', async () => { await fx.push(app, 'attention-popup:request', changed, popWin.id); await pop.waitFor(() => /아주 노란 과일/.test(document.body.textContent), 'the new words', 4000).catch(() => {}); }, { ms: 600, frames: 4 });
      const faded = (o.started || []).filter(a => a.duration > 0 && /opacity/.test(a.name + a.props.join()) && PARTS.test(a.el));
      t.state('POP-03', 'the new words are shown', await pop.eval(() => /아주 노란 과일/.test(document.body.textContent)), '', await pop.shot('pop03-revision'));
      if (t.reduced) t.calm('POP-03', 'reduced motion: the new words are simply there', faded.length === 0, `${faded.length} motions`);
      else t.checks.push({ row: 'POP-03', kind: 'motion', name: 'only what reads differently fades in (one part, not the whole card)', ok: faded.length >= 1 && new Set(faded.map(a => a.el)).size <= 2, note: [...new Set(faded.map(a => `${a.props.join('+')} ${a.duration} ms on ${a.el}`))].join('; ') || 'no motion', evidence: o.frames });
      t.info('POP-03', 'the pick made before the revision', `after it: ${await picked()}`);
      const s = await pop.eval(() => ({ inner: innerHeight, scroll: document.documentElement.scrollHeight }));
      t.state('POP-03', 'the window fits the revised request', s.scroll <= s.inner + 1, JSON.stringify(s));
    }
    await pop.click('.question-deny').catch(() => {});
    for (let i = 0; i < 60 && (await popups()).length; i++) await pause(50);
    t.state('POP-08', 'the popup is gone after it was refused', (await popups()).length === 0, `reply seen: ${held.done}`);

    // ---- The menu-bar popover, opened by a click on the stand-in icon.
    await app.control('ipc', { channel: 'tray-popover:ready', mode: 'watch' });
    const main = (await app.control('windows')).find(w => /index\.html/.test(w.url));
    await app.control('closeWindow', { id: main.id });
    for (let i = 0; i < 40 && !(await app.control('trays')).length; i++) await pause(100);
    const win = async () => (await app.control('windows')).find(w => /tray-popover/.test(w.url));
    await app.control('tray', { event: 'click' });
    for (let i = 0; i < 60 && !(await win())?.visible; i++) await pause(50);
    const w0 = await win();
    if (!w0) { t.info('TRAY-10', 'popover', 'no popover window'); return; }
    const tray = await app.windowPage(w0.id, 'tray');
    await pause(900);
    const base = await app.control('ipcLast', { channel: 'tray-popover:ready' });
    if (!base || !base.copy) { t.info('TRAY-10', 'popover state', 'the first state was not captured'); return; }
    const send = state => fx.push(app, 'tray-popover:state', state, w0.id);
    const item = n => ({ id: `fixture-${n}`, kind: 'terminal', provider: '', title: `zsh ${n}`, meta: 'whitebox-workspace · 방금', updatedAt: new Date().toISOString() });
    await send({ ...base, items: [item(1), item(2), item(3)], more: 0 }); await pause(700);
    // TRAY-10: closed and opened again by the person: the parts come in turn, once.
    await app.control('tray', { event: 'click' }); await pause(300);
    o = await tray.observe('tray10-open', async () => { await app.control('tray', { event: 'click' }); for (let i = 0; i < 40 && !(await win())?.visible; i++) await pause(25); }, { ms: 900, frames: 6 });
    const parts = (o.started || []).filter(a => a.duration > 0 && /opacity/.test(a.name + a.props.join()) && !/main#card$/.test(a.el));
    const delays = [...new Set(parts.map(a => a.delay))].sort((a, b) => a - b);
    if (t.reduced) t.calm('TRAY-10', 'reduced motion: the popover is simply there', parts.length === 0, `${parts.length} motions`);
    else t.checks.push({ row: 'TRAY-10', kind: 'motion', name: 'opened by the person: sections and rows come one after the other (small stagger)', ok: parts.length >= 3 && delays.length >= 3 && delays[delays.length - 1] <= 300, note: `${parts.length} parts, starts after ${delays.join(', ')} ms`, evidence: o.frames });
    const perPart = {}; for (const a of parts) perPart[a.el] = (perPart[a.el] || 0) + 1;
    t.info('TRAY-10', 'parts', Object.entries(perPart).map(([k, n]) => `${k.split(' > ').slice(-1)[0]}×${n}`).join(', ').slice(0, 300));
    await pause(500);
    const same = { ...base, items: [item(1), item(2), item(3)], more: 0 };
    await send(same); await pause(700); // opening again brought the app's own state back; the stand-in rows first
    o = await tray.observe('tray10-refresh', () => send(same), { ms: 700, frames: 0 });
    t.still('TRAY-10', 'a refresh of the open popover plays nothing', o, {});
    const drawn = await tray.eval(() => [...document.querySelectorAll('#card .head, #card .stat, #card .section-label, #list > *, #card .actions')].every(n => getComputedStyle(n).opacity === '1' && getComputedStyle(n).translate === 'none'));
    t.state('TRAY-10', 'afterwards every part is fully drawn in its place', drawn, '', await tray.shot('tray10-open'));
    // TRAY-11: a recent row leaves; then the last ones, which take the section along.
    await look.picturesStart(tray);
    o = await tray.observe('tray11-row-leaves', async () => { await send({ ...base, items: [item(1), item(3)], more: 0 }); await tray.waitFor(() => document.querySelectorAll('#list .row').length === 2, 'two rows', 3000).catch(() => {}); }, { ms: 600, frames: 5 });
    let pics = await look.picturesSeen(tray);
    t.state('TRAY-11', 'the row is gone and the two others are left', (await tray.eval(() => [...document.querySelectorAll('#list .row')].map(n => n.dataset.id).join())) === 'fixture-1,fixture-3', '');
    if (t.reduced) t.calm('TRAY-11', 'reduced motion: no picture, the rows are simply two', pics.list.length === 0 && (o.started || []).filter(a => a.duration > 0).length === 0, look.picturesText(pics));
    else { t.checks.push({ row: 'TRAY-11', kind: 'motion', name: 'the leaving row fades as a picture while the rest closes up', ok: pics.list.length === 1 && (o.started || []).some(a => a.duration > 0 && /translate/.test(a.name + a.props.join())), note: `${look.picturesText(pics)}; ${fx.list(o, /row|more/).slice(0, 3).join('; ')}`, evidence: o.frames }); t.calm('TRAY-11', 'the picture takes no click and is gone when its fade ends', look.picturesOk(pics, { maxMs: 400 }), look.picturesText(pics)); }
    await look.picturesStart(tray);
    await send({ ...base, items: [], more: 0 }); await pause(800);
    pics = await look.picturesSeen(tray);
    const fit = async () => { const b = (await win()).bounds; const m = await tray.eval(() => ({ card: document.querySelector('#card').offsetHeight, scroll: document.documentElement.scrollHeight, inner: innerHeight })); return { ...m, window: b.height }; };
    const f = await fit();
    t.state('TRAY-11', 'the last rows take their section along and the window is as tall as its content', !(await tray.shown('#recent')) && f.scroll <= f.inner + 1, JSON.stringify(f), await tray.shot('tray11-empty'));
    if (!t.reduced) t.calm('TRAY-11', 'the section leaves as one picture at most, which does not stay', look.picturesOk(pics, { maxMs: 400, max: 2 }), look.picturesText(pics));
    const left = await look.leftovers(tray);
    t.calm('TRAY-11', 'nothing is left in the popover after the rest', look.clean(left), JSON.stringify(left));
  },
};
