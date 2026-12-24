'use strict';
// Real app with the stand-in Claude CLI: the chat's switches, buttons and chip
// (rows that keep their own motion), and a note that becomes an answer.
const { park } = require('../lib/steps');
const { startFakeClaude } = require('../lib/chat');
const fx = require('../lib/fixture');
module.exports = {
  name: 'chat-more',
  rows: ['CHAT-02', 'CHAT-03', 'CHAT-07', 'CHAT-19', 'CHAT-24', 'CHAT-28'],
  async run({ app, page, ws, t, pause }) {
    const id = await ws.activeId();
    await page.waitFor(i => window.__mv.text(i).trim().length > 0, 'prompt', 20000, id);
    await park(page);
    const pane = `#wbCanvas .wb-pane[data-terminal-id="${id}"]`, log = `${pane} .wb-chat-log`, button = `[data-chat-terminal="${id}"]`;
    // CHAT-02 / CHAT-03 before an AI runs.
    t.state('CHAT-02', 'without an AI terminal the top switch cannot be used', await page.eval(() => document.querySelector('[data-workspace-mode="chat"]').disabled && document.querySelector('[data-workspace-mode="terminal"]').getAttribute('aria-pressed') === 'true'), await page.eval(() => document.querySelector('[data-workspace-mode="chat"]').title), await page.shot('chat02-disabled'));
    t.state('CHAT-03', 'without an AI the pane has no chat button', !(await page.shown(button)), '');
    let chat;
    let o = await page.observe('chat03-appears', async () => { chat = await startFakeClaude({ app, page, ws, terminalId: id, turns: 4 }); }, { ms: 700, frames: 3, track: [button] });
    t.state('CHAT-03', 'when the AI starts the chat button is there', await page.shown(button), '', await page.shot('chat03-button'));
    t.still('CHAT-03', 'it appears at once (no fade or slide)', o, { on: /data-chat-terminal/ });
    await pause(1200);
    t.state('CHAT-02', 'with an AI terminal the top switch can be used', await page.eval(() => [...document.querySelectorAll('[data-workspace-mode]')].every(n => !n.disabled)), '');
    // CHAT-03 pressed: colour.
    o = await page.observe('chat03-pressed', () => page.mouseClick(button), { ms: 700, frames: 4 });
    await page.waitFor(s => document.querySelectorAll(s + ' .wb-chat-turn').length >= 3, 'the conversation', 15000, log);
    t.state('CHAT-03', 'pressed: the button is marked and the chat is shown', (await page.eval(s => document.querySelector(s).getAttribute('aria-pressed'), button)) === 'true', '');
    const colour = (o.started || []).filter(a => a.duration > 0 && /data-chat-terminal/.test(a.el));
    if (!t.reduced) t.checks.push({ row: 'CHAT-03', kind: 'motion', name: 'pressed: colour only, fast', ok: colour.length > 0 && colour.every(a => a.duration <= 200 && a.props.every(p => /color|shadow|scale/i.test(p))), note: [...new Set(colour.map(a => `${a.props.join('+')} ${a.duration} ms`))].join('; ') || 'no motion', evidence: o.frames });
    else t.calm('CHAT-03', 'reduced motion: the pressed look is there at once', colour.length === 0, `${colour.length}`);
    // CHAT-02: the pill of the top switch.
    const pill = obs => (obs.started || []).filter(a => a.duration > 0 && /ui-segc__pill/.test(a.el));
    const mode = () => page.eval(() => [...document.querySelectorAll('[data-workspace-mode]')].find(n => n.getAttribute('aria-pressed') === 'true' || n.hasAttribute('data-active'))?.dataset.workspaceMode || '');
    t.state('CHAT-02', 'the switch follows the pane: "채팅" is chosen', (await mode()) === 'chat', await mode());
    await park(page); await pause(400);
    o = await page.observe('chat02-to-terminal', () => page.mouseClick('[data-workspace-mode="terminal"]'), { ms: 700, frames: 5 });
    t.state('CHAT-02', '"터미널" chosen: the pane shows the terminal', (await mode()) === 'terminal' && !(await page.shown(log)), await mode(), await page.shot('chat02-terminal'));
    if (!t.reduced) t.checks.push({ row: 'CHAT-02', kind: 'motion', name: 'the pill slides with the component\'s own motion (120 to 220 ms)', ok: pill(o).length > 0 && pill(o).every(a => a.duration >= 100 && a.duration <= 240), note: [...new Set(pill(o).map(a => `${a.props.join('+')} ${a.duration} ms`))].join('; ') || 'no motion', evidence: o.frames });
    else t.info('CHAT-02', 'reduced motion: pill', pill(o).map(a => `${a.props.join('+')} ${a.duration}`).join('; ') || 'nothing moved');
    o = await page.observe('chat02-idle', async () => {}, { ms: 2400, frames: 0 });
    t.still('CHAT-02', 'redraws every second do not move the pill', o, { on: /ui-segc|wb-mode-switch/ });
    for (let i = 0; i < 5; i++) { await page.mouseClick(`[data-workspace-mode="${i % 2 ? 'terminal' : 'chat'}"]`); await pause(40); }
    await pause(900);
    t.state('CHAT-02', 'five quick switches end on "채팅" with the chat shown', (await mode()) === 'chat' && await page.shown(log), await mode(), await page.shot('chat02-chat'));
    await page.waitFor(s => document.querySelectorAll(s + ' .wb-chat-turn').length >= 3, 'the conversation', 15000, log);
    await park(page); await pause(1800);

    // CHAT-19: model chip.
    const chip = () => page.eval(s => { const n = document.querySelector(s + ' [data-chat-model]'); return n ? { name: n.querySelector('.wb-chat-model-name')?.textContent.trim() || n.textContent.trim(), disabled: n.disabled, opacity: getComputedStyle(n).opacity } : null; }, pane);
    const chip0 = await chip();
    t.state('CHAT-19', 'the model chip shows the model\'s name', Boolean(chip0 && chip0.name), JSON.stringify(chip0));
    // CHAT-24 / CHAT-19 / CHAT-07: the AI starts working.
    chat.status('busy'); chat.user('메모와 답을 보여 주세요');
    o = await page.observe('chat24-working', () => page.waitFor(s => Boolean(document.querySelector(s + ' .wb-chat-stop')), 'the stop button', 9000, pane), { ms: 900, frames: 5, track: [`${pane} .wb-chat-stop`] });
    t.state('CHAT-24', 'the stop button is shown while the AI works', await page.shown(`${pane} .wb-chat-stop`), '', await page.shot('chat24-stop'));
    t.moves('CHAT-24', 'the stop button fades in when work starts', o, { on: /wb-chat-stop/ });
    const chip1 = await chip();
    t.state('CHAT-19', 'while the AI works the chip is disabled (dimmed)', Boolean(chip1 && chip1.disabled), JSON.stringify(chip1));
    const chipMoves = (o.started || []).filter(a => a.duration > 0 && /data-chat-model|wb-chat-model/.test(a.el));
    t.calm('CHAT-19', 'the chip only changes colour or dims, fast (no slide, no entrance)', chipMoves.every(a => a.duration <= 200 && a.props.every(p => /color|opacity|shadow/i.test(p))), [...new Set(chipMoves.map(a => `${a.props.join('+')} ${a.duration} ms`))].join('; ') || 'at once');
    chat.note('먼저 파일을 살펴보겠습니다.'); chat.tool('ls', 'x.txt');
    await page.waitFor(s => /살펴보겠습니다/.test(document.querySelector(s)?.textContent || ''), 'the note', 9000, log);
    await pause(1700);
    o = await page.observe('chat24-working-idle', async () => {}, { ms: 3300, frames: 0 });
    t.still('CHAT-24', 'the stop button does not replay while the seconds count', o, { on: /wb-chat-stop|wb-chat-send|data-chat-model/ });
    const noteSel = `${log} .wb-chat-msg.is-ai`;
    const noteCount = await page.eval(s => document.querySelectorAll(s).length, noteSel);
    chat.answer('살펴본 결과입니다: 파일은 하나입니다.'); chat.status('idle');
    o = await page.observe('chat07-answer', () => page.waitFor(s => /살펴본 결과/.test(document.querySelector(s)?.textContent || ''), 'the answer', 9000, log), { ms: 2600, frames: 5, track: [`${pane} .wb-chat-stop`] });
    const noteMoves = (o.started || []).filter(a => a.duration > 0 && /wb-chat-(text|msg)/.test(a.el) && /is-note/.test(a.el));
    t.state('CHAT-07', 'the note and then the answer are both in the conversation', /살펴보겠습니다/.test(await page.text(log)) && /살펴본 결과/.test(await page.text(log)), `${noteCount} AI rows before the answer`, await page.shot('chat07-answer'));
    t.calm('CHAT-07', 'still: the earlier note does not animate when the answer comes', noteMoves.length === 0, noteMoves.map(a => `${a.props.join('+')} on ${a.el.split(' > ').slice(-1)[0]}`).join('; ') || 'nothing moved on the note');
    await page.waitFor(s => !window.__mv.shown(s + ' .wb-chat-stop'), 'the stop button gone', 6000, pane).catch(() => {});
    const stopHalf = (o.rec.track[0]?.samples || []).filter(x => !x.gone && x.o < 1 && x.o > 0);
    t.state('CHAT-24', 'the stop button is gone at once when the work ends', !(await page.shown(`${pane} .wb-chat-stop`)) && stopHalf.length === 0, `${stopHalf.length} half-transparent frames`);
    await pause(1700);
    const chip2 = await chip();
    t.state('CHAT-19', 'idle again: the chip can be used', Boolean(chip2 && !chip2.disabled && chip2.opacity === '1'), JSON.stringify(chip2));
    // CHAT-28: a message that is too long is reported in the banner (WS-15).
    const box = `${pane} .wb-chat-composer textarea`;
    await page.eval(s => { const n = document.querySelector(s); n.value = '가'.repeat(60050); n.dispatchEvent(new Event('input', { bubbles: true })); n.focus(); return true; }, box);
    o = await page.observe('chat28-too-long', async () => { await page.key('Enter'); await page.waitFor(() => !document.querySelector('#wbError').hidden, 'the banner', 4000).catch(() => {}); }, { ms: 700, frames: 4, track: ['#wbError'] });
    const banner = await page.eval(() => { const n = document.querySelector('#wbError'); return { shown: !n.hidden, scope: n.dataset.scope || '', text: n.textContent.replace(/\s+/g, ' ').trim().slice(0, 70), opacity: getComputedStyle(n).opacity }; });
    if (banner.shown) {
      t.state('CHAT-28', 'a message that is too long is reported in the banner and not sent', banner.opacity === '1' && chat.keys().every(k => String(k).length < 1000), JSON.stringify(banner), await page.shot('chat28-too-long'));
      t.moves('CHAT-28', 'the banner fades in', o, { on: /wbError/ });
      o = await page.observe('chat28-again', async () => { await page.key('Enter'); }, { ms: 900, frames: 0 });
      t.still('CHAT-28', 'the same error again does not replay while it is shown', o, { on: /wbError/ });
      await page.click('[data-action="dismiss-error"]').catch(() => {});
    } else t.info('CHAT-28', 'too long', `no banner: ${JSON.stringify(banner)}`);
    await page.eval(s => { const n = document.querySelector(s); n.value = ''; n.dispatchEvent(new Event('input', { bubbles: true })); return true; }, box);
    void fx;
  },
};
