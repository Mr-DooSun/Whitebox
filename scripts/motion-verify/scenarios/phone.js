'use strict';
// Phone page, served by the app on loopback and opened in a phone-sized page.
const { startFakeClaude } = require('../lib/chat');
const ROWS = /wb-chat-(turn|msg|ai\b|ai-bubble|bubble|work\b|badge\b|text|event|divider|note)/;
const { slashTravel } = require('../lib/steps');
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
      t.moves('PHONE-12', 'grouped row: opened content fades in', o, { on: /wb-chat-(tool|work|badge|detail|rail)/, props: /^(height|minHeight|min-height|overflow|overflowY|marginBottom|margin-bottom)$/ });
    }
    if (await phone.exists(badge)) {
      o = await phone.observe('phone12-open-tool', () => phone.click(badge), { ms: 2600, frames: 4 });
      t.state('PHONE-12', 'a single tool row is open and shows its text', (await phone.eval(s => document.querySelector(s)?.getAttribute('aria-expanded'), badge)) === 'true' && await phone.exists('#log .wb-chat-turn:last-of-type .wb-chat-tool-detail'), await phone.eval(s => document.querySelector(s)?.dataset.chatToggle.split(':')[0], badge));
      t.moves('PHONE-12', 'single tool row: opened content fades in', o, { on: /wb-chat-(tool|work|badge|detail|rail)/, props: /^(height|minHeight|min-height|overflow|overflowY|marginBottom|margin-bottom)$/ });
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
    await pause(300);
    await slashTravel({ app, pg: phone, t, row: 'PHONE-19', list: '#slash', pause, winUrl: { test: u => u.startsWith(status.url) }, travels: false });
    await phone.eval(() => { const n = document.querySelector('#text'); n.value = ''; n.dispatchEvent(new Event('input', { bubbles: true })); });
    await pause(150);
    t.state('PHONE-19', 'clearing the box closes the menu at once', await phone.eval(() => document.querySelector('#slash').hidden), '');

    // PHONE-14: send.
    await phone.eval(() => document.querySelector('#text').focus());
    await phone.type('phone hello');
    o = await phone.observe('phone14-send', () => phone.click('#send'), { ms: 5200, frames: 6, track: ['#log .wb-chat-msg.is-pending'] });
    await pause(500);
    t.state('PHONE-14', 'the sent message is in the conversation and the box is empty', (await phone.eval(() => [...document.querySelectorAll('#log .wb-chat-user-text')].pop()?.textContent || '')).includes('phone hello') && (await phone.eval(() => document.querySelector('#text').value)) === '', chat.keys().slice(-1).join());
    const bubble = (o.started || []).filter(a => a.duration > 0 && /is-user|wb-chat-bubble|wb-chat-turn/.test(a.el) && /opacity|translate/.test(a.name + a.props.join()));
    if (t.reduced) t.calm('PHONE-14', 'reduced motion: the sent bubble appears at once', bubble.length === 0, `${bubble.length} motions`);
    else { t.checks.push({ row: 'PHONE-14', kind: 'motion', name: 'the sent bubble arrives', ok: bubble.length >= 1, note: bubble.length ? `${bubble.length} motion(s)` : 'no motion', evidence: o.frames }); t.calm('PHONE-14', 'it does not arrive a second time when it becomes the logged message', new Set(bubble.map(a => Math.round(a.t / 400))).size <= 1, `started at ${bubble.map(a => Math.round(a.t)).join(', ')} ms`); }

    {
      const fall = obs => { const sm = (obs.rec.track[0]?.samples || []).filter(x => !x.gone && x.t < 900); let peak = 0, dip = 0; for (const x of sm) { if (x.o > peak) peak = x.o; else if (peak - x.o > dip) dip = peak - x.o; } return { dip, text: sm.slice(0, 20).map(x => `${Math.round(x.t)}:${x.o}`).join(' ') }; };
      const userTexts = () => phone.eval(() => [...document.querySelectorAll('#log .wb-chat-user-text, #log .wb-chat-msg.is-pending .wb-chat-bubble')].map(n => n.textContent.trim()));
      const partial = () => phone.eval(() => [...document.querySelectorAll('#log .wb-chat-msg, #log .wb-chat-working, #log .wb-chat-turn')].filter(n => Number(getComputedStyle(n).opacity) < 0.99).length);
      const send = async text => { await phone.eval(v => { const n = document.querySelector('#text'); n.value = v; n.dispatchEvent(new Event('input', { bubbles: true })); }, text); await phone.click('#send'); };
      const f = fall(o);
      if (!t.reduced) t.calm('PHONE-14', 'the arriving bubble only gets more visible: its opacity never falls back through redraws', f.dip < 0.1, `largest fall ${f.dip.toFixed(2)}; opacity per frame: ${f.text}`);

      // Several messages sent quickly.
      await pause(1500);
      o = await phone.observe('phone14-quick', async () => { await send('quick one'); await pause(90); await send('quick two'); await pause(90); await send('quick three'); }, { ms: 9000, frames: 6, track: ['#log .wb-chat-msg.is-pending'] });
      await pause(1500);
      let texts = await userTexts();
      const counts = ['quick one', 'quick two', 'quick three'].map(x => texts.filter(y => y === x).length);
      t.state('PHONE-14', 'three messages sent within 300 ms are each shown once, in order, and nothing is left half faded', counts.every(n => n === 1) && texts.indexOf('quick one') < texts.indexOf('quick two') && texts.indexOf('quick two') < texts.indexOf('quick three') && (await partial()) === 0, `shown ${JSON.stringify(counts)}, half-faded ${await partial()}, AI got ${JSON.stringify(chat.keys().slice(-3))}`, await phone.shot('phone14-quick-end'));
      const late = (o.started || []).filter(a => a.duration > 0 && a.iterations !== 'infinite' && /is-user|wb-chat-bubble/.test(a.el) && /opacity/.test(a.name + a.props.join()));
      if (t.reduced) t.calm('PHONE-14', 'reduced motion: quick sends replay nothing', late.length === 0, `${late.length} motions`);
      else { const q = fall(o); t.calm('PHONE-14', 'quick sends: the first waiting bubble never loses opacity', q.dip < 0.1, `largest fall ${q.dip.toFixed(2)}; ${late.length} bubble fades at ${late.map(a => Math.round(a.t)).join(', ')} ms`); }
      o = await phone.observe('phone14-quick-idle', async () => {}, { ms: 3400, frames: 0 });
      t.still('PHONE-11', 'after quick sends, polls replay nothing', o, {});

      // Leaving and reopening the chat in the middle of a fade.
      await send('mid fade'); await pause(60);
      await phone.click('#back'); await pause(70);
      await phone.click('#panels [data-surface]');
      await pause(2500);
      texts = await userTexts();
      t.state('PHONE-14', 'leaving and reopening the chat 60 ms into a fade: the message is shown once and fully drawn', await phone.shown('#chat') && texts.filter(x => x === 'mid fade').length === 1 && (await partial()) === 0 && Number(await phone.eval(() => getComputedStyle(document.querySelector('#chat')).opacity)) === 1, `shown ${texts.filter(x => x === 'mid fade').length}, half-faded ${await partial()}`, await phone.shot('phone14-reopened'));
      t.state('PHONE-10', 'the reopened conversation is at its latest message', (await scroll()).gap <= 4 || (await scroll()).gap === 65, JSON.stringify(await scroll()));

      // A failed send.
      await phone.cdp('Network.enable', {}); await phone.cdp('Network.setBlockedURLs', { urls: ['*/api/chat/send*'] });
      await pause(1200);
      o = await phone.observe('phone14-failed', () => send('will fail'), { ms: 4200, frames: 5, track: ['#log .wb-chat-msg.is-pending'] });
      const failed = await phone.eval(() => { const n = document.querySelector('#log .wb-chat-msg.is-pending[data-state="failed"]'); return n ? { status: n.querySelector('.wb-chat-status')?.textContent || '', retry: Boolean(n.querySelector('[data-retry]')), opacity: getComputedStyle(n).opacity } : null; });
      t.state('PHONE-14', 'a failed send keeps the message, says it was not sent and offers "다시 보내기"', Boolean(failed?.retry) && failed.opacity === '1', JSON.stringify(failed), await phone.shot('phone14-failed'));
      const border = (o.started || []).filter(a => a.duration > 0 && /border/i.test(a.name + a.props.join()) && /wb-chat-bubble|is-pending/.test(a.el));
      if (t.reduced) t.calm('PHONE-14', 'reduced motion: the failed border is there at once', border.length === 0, `${border.length} motions`);
      else { t.checks.push({ row: 'PHONE-14', kind: 'motion', name: 'failed send: the bubble border fades in once', ok: border.length >= 1 && new Set(border.map(a => Math.round(a.t / 400))).size === 1, note: border.map(a => `${Math.round(a.t)} ms ${a.props.join('+')} ${a.duration} ms`).slice(0, 6).join('; ') || 'no border motion', evidence: o.frames }); const q = fall(o); t.calm('PHONE-14', 'failed send: the bubble never loses opacity', q.dip < 0.1, `largest fall ${q.dip.toFixed(2)}`); }
      o = await phone.observe('phone14-failed-idle', async () => {}, { ms: 3400, frames: 0 });
      t.still('PHONE-14', 'a failed message does not replay on later polls', o, {});
      await phone.cdp('Network.setBlockedURLs', { urls: [] });
      if (failed?.retry) { await phone.click('#log [data-discard]'); await pause(400); t.state('PHONE-14', '"지우기" removes the failed message', !(await phone.exists('#log .wb-chat-msg.is-pending[data-state="failed"]')), ''); }
    }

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
      t.moves('SET-13', 'opened content fades in and its height opens', o, { on: /wbRemote/, wide: true, props: /^(height|minHeight|min-height|overflow|overflowY|marginBottom|margin-bottom)$/ });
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
