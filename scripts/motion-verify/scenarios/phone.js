'use strict';
// Phone page, served by the app on loopback and opened in a phone-sized page.
const { startFakeClaude } = require('../lib/chat');
const ROWS = /wb-chat-(turn|msg|ai\b|ai-bubble|bubble|work\b|badge\b|text|event|divider|note)/;
module.exports = {
  name: 'phone',
  timeoutSec: 200,
  rows: ['PHONE-01', 'PHONE-02', 'PHONE-03', 'PHONE-04', 'PHONE-05', 'PHONE-10', 'PHONE-11', 'PHONE-12', 'PHONE-14', 'PHONE-19', 'PHONE-20', 'PHONE-21', 'PHONE-22', 'SET-11'],
  async run({ app, page, ws, t, pause }) {
    const id = await ws.activeId();
    await page.waitFor(i => window.__mv.text(i).trim().length > 0, 'prompt', 20000, id);
    const chat = await startFakeClaude({ app, page, ws, terminalId: id, turns: 12, longEvery: 5 });
    const status = await page.eval(() => window.whitebox.setPhoneEnabled(true));
    if (!status?.url || !/^http:\/\/127\.0\.0\.1:/.test(status.url)) { t.state('PHONE-02', 'the phone page is served on loopback', false, JSON.stringify(status).slice(0, 200)); return; }
    await app.control('openPage', { url: status.url + '/', width: 390, height: 844 });
    const phone = await app.attach(url => url.startsWith(status.url), 'the phone page', 'phone', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await phone.waitFor(() => Boolean(document.querySelector('#panels [data-surface]')), 'the terminal in the phone list', 40000);
    await pause(600);
    t.state('PHONE-02', 'the list shows the running AI terminal', true, await phone.text('#summary'), await phone.shot('phone02-list'));
    t.info('PHONE-02', 'page', JSON.stringify(await phone.eval(() => ({ motion: Boolean(window.WhiteboxMotion), width: innerWidth, hidden: document.hidden }))));

    // PHONE-03: the list is rewritten every 3 s; nothing may replay.
    let o = await phone.observe('phone03-idle', async () => {}, { ms: 6500, frames: 0 });
    t.still('PHONE-03', 'two list refreshes replay nothing', o, {});

    // PHONE-20: pressed row. PHONE-01: list → chat.
    const r = await phone.eval(() => window.__mv.rect('#panels [data-surface]'));
    o = await phone.observe('phone01-to-chat', async () => { await phone.cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r.cx, y: r.cy }] }); await pause(60); await phone.cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await pause(80); if (await phone.eval(() => document.querySelector('#chat').hidden)) await phone.click('#panels [data-surface]'); }, { ms: 900, frames: 6, track: ['#list', '#chat'] });
    const listGone = o.rec.track[0].samples.find(s => !s.vis)?.t;
    t.state('PHONE-01', 'the chat screen is shown and the list is gone', await phone.shown('#chat') && !(await phone.shown('#list')), `list gone ${listGone} ms after the tap`);
    t.moves('PHONE-01', 'the chat screen arrives', o, { on: /section#chat/, max: 300 });
    // Typing works at once during the screen change.
    await phone.eval(() => document.querySelector('#text').focus());
    await phone.imeCompose('ㅎ'); await phone.imeCompose('하'); await phone.imeCommit('하'); await phone.type('i');
    t.state('PHONE-01', 'typing and Korean input work at once on the new screen', (await phone.eval(() => document.querySelector('#text').value)) === '하i', await phone.eval(() => document.querySelector('#text').value));
    await phone.waitFor(() => document.querySelectorAll('#log .wb-chat-turn').length >= 4, 'the conversation on the phone', 20000);
    await pause(500);
    const scroll = () => phone.eval(() => { const n = document.querySelector('#log'); return { top: Math.round(n.scrollTop), gap: Math.round(n.scrollHeight - n.clientHeight - n.scrollTop), turns: n.querySelectorAll('.wb-chat-turn').length }; });
    t.state('PHONE-10', 'the opened conversation is drawn at its latest message', (await scroll()).gap <= 4, JSON.stringify(await scroll()), await phone.shot('phone10-chat'));
    const overflow = await phone.eval(() => document.documentElement.scrollWidth > innerWidth + 1);
    t.state('PHONE-10', 'nothing is wider than the phone screen', !overflow, '');

    // PHONE-10 / PHONE-11: polls every 1.5 s replay nothing.
    o = await phone.observe('phone11-idle', async () => {}, { ms: 4800, frames: 0 });
    t.still('PHONE-11', 'three polls of an unchanged conversation replay nothing', o, {});

    // PHONE-11: working line and new rows.
    chat.status('busy'); chat.user('휴대폰에서 본 질문');
    o = await phone.observe('phone11-arrival', async () => { await phone.waitFor(() => [...document.querySelectorAll('#log .wb-chat-user-text')].pop()?.textContent.includes('휴대폰에서 본 질문'), 'the new message on the phone', 9000); }, { ms: 5200, frames: 6 });
    await pause(1800);
    t.state('PHONE-11', 'the new message is shown and the log is at its bottom', (await scroll()).gap <= 4, JSON.stringify(await scroll()));
    t.moves('PHONE-11', 'a new message arrives', o, { on: ROWS });
    const spins = o.rec.animations.filter(a => a.iterations === 'infinite');
    t.calm('PHONE-11', 'the working spinner keeps its beat between polls', spins.filter(a => !a.pre && a.ct < 60).length <= 1, `${spins.length} seen, ${spins.filter(a => !a.pre && a.ct < 60).length} from the beginning`);
    t.state('PHONE-22', 'the stop button is offered while the AI works', await phone.shown('#stop'), '');
    chat.tool('ls', 'x.txt'); chat.answer('휴대폰에서 본 답'); chat.status('idle');
    await phone.waitFor(() => [...document.querySelectorAll('#log .wb-chat-text')].pop()?.textContent.includes('휴대폰에서 본 답'), 'the answer on the phone', 9000);
    await pause(1800);
    o = await phone.observe('phone11-after', async () => {}, { ms: 3400, frames: 0 });
    t.still('PHONE-11', 'after the answer, polls replay nothing', o, {});
    t.state('PHONE-01', 'the draft survived the redraws', (await phone.eval(() => document.querySelector('#text').value)) === '하i', '');

    // PHONE-12: a tool row opened by a tap.
    const badge = '#log .wb-chat-turn:last-of-type [data-chat-toggle]';
    const group = '#log .wb-chat-turn:nth-last-of-type(2) [data-chat-toggle^="group:"]';
    if (await phone.exists(group)) {
      o = await phone.observe('phone12-open-group', () => phone.click(group), { ms: 1200, frames: 4 });
      t.state('PHONE-12', 'a grouped row ("명령 1개 실행 · 생각 1번") is open', (await phone.eval(s => document.querySelector(s)?.getAttribute('aria-expanded'), group)) === 'true', '');
      t.moves('PHONE-12', 'grouped row: opened content fades in', o, { on: /wb-chat-(tool|work|badge|detail|rail)/ });
    }
    if (await phone.exists(badge)) {
      o = await phone.observe('phone12-open-tool', () => phone.click(badge), { ms: 2600, frames: 4 });
      t.state('PHONE-12', 'a single tool row is open and shows its text', (await phone.eval(s => document.querySelector(s)?.getAttribute('aria-expanded'), badge)) === 'true' && await phone.exists('#log .wb-chat-turn:last-of-type .wb-chat-tool-detail'), await phone.eval(s => document.querySelector(s)?.dataset.chatToggle.split(':')[0], badge));
      t.moves('PHONE-12', 'single tool row: opened content fades in', o, { on: /wb-chat-(tool|work|badge|detail|rail)/ });
      o = await phone.observe('phone12-idle', async () => {}, { ms: 3400, frames: 0 });
      t.still('PHONE-12', 'the open row does not replay on later polls', o, {});
    } else t.info('PHONE-12', 'tool row', 'no tool row in the last turn');

    // PHONE-13: the reader's place.
    await phone.eval(() => { const n = document.querySelector('#log'); n.scrollTop = Math.max(0, n.scrollTop - 700); n.dispatchEvent(new Event('scroll')); });
    await pause(300);
    const held = await scroll();
    chat.status('busy'); chat.user('읽는 중에 온 질문'); chat.answer('읽는 중에 온 답'); chat.status('idle');
    await pause(3600);
    t.state('PHONE-13', 'a message arriving while reading older rows does not move the reader', Math.abs((await scroll()).top - held.top) <= 2, `scrollTop ${held.top} → ${(await scroll()).top}`, await phone.shot('phone13-held'));

    // PHONE-19: slash menu.
    await phone.eval(() => { const n = document.querySelector('#text'); n.value = ''; n.dispatchEvent(new Event('input', { bubbles: true })); n.focus(); });
    o = await phone.observe('phone19-slash', () => phone.type('/'), { ms: 900, frames: 4 });
    t.state('PHONE-19', 'the slash menu is open', await phone.shown('#slash'), '');
    t.moves('PHONE-19', 'slash menu opens', o, { on: /div#slash|wb-chat-slash/ });
    await phone.eval(() => { const n = document.querySelector('#text'); n.value = ''; n.dispatchEvent(new Event('input', { bubbles: true })); });
    await pause(150);
    t.state('PHONE-19', 'clearing the box closes the menu at once', await phone.eval(() => document.querySelector('#slash').hidden), '');

    // PHONE-14: send.
    await phone.eval(() => document.querySelector('#text').focus());
    await phone.type('phone hello');
    o = await phone.observe('phone14-send', () => phone.click('#send'), { ms: 5200, frames: 6 });
    await pause(500);
    t.state('PHONE-14', 'the sent message is in the conversation and the box is empty', (await phone.eval(() => [...document.querySelectorAll('#log .wb-chat-user-text')].pop()?.textContent || '')).includes('phone hello') && (await phone.eval(() => document.querySelector('#text').value)) === '', chat.keys().slice(-1).join());
    const bubble = (o.started || []).filter(a => a.duration > 0 && /is-user|wb-chat-bubble|wb-chat-turn/.test(a.el) && /opacity|translate/.test(a.name + a.props.join()));
    if (t.reduced) t.calm('PHONE-14', 'reduced motion: the sent bubble appears at once', bubble.length === 0, `${bubble.length} motions`);
    else { t.checks.push({ row: 'PHONE-14', kind: 'motion', name: 'the sent bubble arrives', ok: bubble.length >= 1, note: bubble.length ? `${bubble.length} motion(s)` : 'no motion', evidence: o.frames }); t.calm('PHONE-14', 'it does not arrive a second time when it becomes the logged message', new Set(bubble.map(a => Math.round(a.t / 400))).size <= 1, `started at ${bubble.map(a => Math.round(a.t)).join(', ')} ms`); }

    // PHONE-01: back to the list; rapid back and forth ends right.
    o = await phone.observe('phone01-back', () => phone.click('#back'), { ms: 800, frames: 5, track: ['#chat'] });
    t.state('PHONE-01', 'Back shows the list and hides the chat', await phone.shown('#list') && !(await phone.shown('#chat')), '');
    t.moves('PHONE-01', 'the list arrives', o, { on: /main#list/, max: 300 });
    for (let i = 0; i < 3; i++) { await phone.click('#panels [data-surface]'); await pause(40); await phone.click('#back'); await pause(40); }
    await pause(700);
    const end = await phone.eval(() => ({ list: window.__mv.shown('#list'), chat: window.__mv.shown('#chat'), opacity: getComputedStyle(document.querySelector('#list')).opacity }));
    t.state('PHONE-01', 'three quick open/back rounds end on the list, fully drawn', end.list && !end.chat && end.opacity === '1', JSON.stringify(end), await phone.shot('phone01-rapid-end'));
    // PHONE-03: a new terminal appears in the list.
    o = await phone.observe('phone03-idle-2', async () => {}, { ms: 3600, frames: 0 });
    t.still('PHONE-03', 'back on the list, refreshes replay nothing', o, {});

    // SET-11: the settings page for the phone is redrawn every 5 s; an opened "SSH" part must stay open.
    await page.click('[data-action="settings"]'); await pause(300);
    await page.click('[data-settings-section="remote"]'); await pause(800);
    await page.shot('set11-remote');
    let opened = await page.exists('#wbRemote details > summary') ? true : null;
    if (opened) {
      // SET-13: opened by the person: its content fades in once.
      o = await page.observe('set13-ssh-open', () => page.mouseClick('#wbRemote details > summary'), { ms: 600, frames: 4 });
      t.state('SET-13', '"SSH로 연결하기" is open', await page.eval(() => Boolean(document.querySelector('#wbRemote details')?.open)), '');
      t.moves('SET-13', 'opened content fades in', o, { on: /wbRemote/, wide: true });
      await pause(400);
    }
    if (opened === null) t.info('SET-11', '"SSH" part', 'no details element on the phone settings page');
    else {
      o = await page.observe('set11-redraws', async () => {}, { ms: 6500, frames: 0 });
      t.state('SET-11', 'an opened "SSH로 연결하기" stays open across the 5 s redraw', await page.eval(() => Boolean(document.querySelector('#wbRemote details')?.open)), '', await page.shot('set11-after-redraw'));
      t.still('SET-11', 'the phone settings page replays nothing when it is redrawn', o, { on: /wbRemote/ });
    }
    await page.key('Escape');
  },
};
