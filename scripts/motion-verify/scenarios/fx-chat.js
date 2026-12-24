'use strict';
// Fixture: chat states that need a slow or failing read, background work, a
// usage change or a copy. The chat is the real one with the stand-in Claude
// CLI; answers of the main process are held back, made to fail or changed, and
// 'clipboard:write' is answered by a stand-in (the owner's clipboard is untouched).
const fx = require('../lib/fixture');
const { park } = require('../lib/steps');
const { startFakeClaude } = require('../lib/chat');
module.exports = {
  name: 'fx-chat', fixture: true,
  rows: ['CHAT-05', 'CHAT-10', 'CHAT-13', 'CHAT-25', 'CHAT-27'],
  async run({ app, page, ws, t, pause }) {
    const id = await ws.activeId();
    await page.waitFor(i => window.__mv.text(i).trim().length > 0, 'prompt', 20000, id);
    const chat = await startFakeClaude({ app, page, ws, terminalId: id, turns: 5 });
    const pane = `#wbCanvas .wb-pane[data-terminal-id="${id}"]`, log = `${pane} .wb-chat-log`;
    await fx.answer(app, 'clipboard:write', { ok: true });
    await park(page);
    await page.click(`[data-chat-terminal="${id}"]`);
    await page.waitFor(s => document.querySelectorAll(s + ' .wb-chat-turn').length >= 4, 'the conversation', 15000, log);
    await page.moveTo(900, 4); await pause(1800);

    // CHAT-25: copy.
    const copy = `${log} .wb-chat-turn:last-of-type [data-chat-copy]`;
    if (await page.exists(copy)) {
      let c = await page.observe('chat25-copied', () => page.eval(s => document.querySelector(s).click(), copy), { ms: 500, frames: 4 });
      const marked = await page.eval(s => document.querySelector(s)?.dataset.copied || document.querySelector(s)?.closest('[data-copied]')?.dataset.copied || '', copy);
      t.state('CHAT-25', 'the copy button is marked as copied', marked === 'true', `data-copied ${marked}`, await page.shot('chat25-copied'));
      const cm = (c.started || []).filter(a => a.duration > 0 && /wb-chat-copy|data-chat-copy/.test(a.el));
      t.calm('CHAT-25', 'the mark changes with the button\'s colours only, fast (no entrance)', cm.every(a => a.duration <= 200 && a.props.every(p => /color|opacity|shadow|stroke|fill/i.test(p))), [...new Set(cm.map(a => `${a.props.join('+')} ${a.duration} ms`))].join('; ') || 'at once');
      t.state('CHAT-25', 'the copy went to the stand-in, not to the clipboard', (await fx.calls(app, 'clipboard:write')).length === 1, `${(await fx.calls(app, 'clipboard:write')).length} call(s)`);
      c = await page.observe('chat25-kept', async () => {}, { ms: 800, frames: 0 });
      t.still('CHAT-25', 'a redraw while it is marked replays nothing in the message', c, { on: /wb-chat-(msg|turn|bubble|text)/, allow: /wb-chat-copy/ });
      for (let i = 0; i < 4; i++) { await page.eval(s => document.querySelector(s).click(), copy); await pause(40); }
      await pause(1700);
      t.state('CHAT-25', 'four quick copies end unmarked after 1.2 s', !(await page.eval(s => document.querySelector(s)?.dataset.copied === 'true', copy)), '');
    } else t.info('CHAT-25', 'copy button', 'none in the last turn');

    // CHAT-10: tool detail that comes late.
    const group = `${log} .wb-chat-turn:last-of-type [data-chat-toggle]`;
    const dim = () => page.eval(l => [...document.querySelectorAll(l + ' *')].filter(n => { const o = Number(getComputedStyle(n).opacity); return o > 0 && o < 0.99; }).length, log);
    await page.click(group); await pause(700);
    const dimClosed = await dim();
    // The row of the command (the last one in the group; the first is the thinking row).
    const toolId = await page.eval(s => [...document.querySelectorAll(s + ' .wb-chat-turn:last-of-type [data-chat-toggle^="tool:"]')].pop()?.dataset.chatToggle || '', log);
    const tool = `${log} [data-chat-toggle="${toolId}"]`;
    if (toolId) {
      await fx.hold(app, 'terminals:conversation-detail');
      let d = await page.observe('chat10-loading', async () => { await page.click(tool); await page.waitFor(s => Boolean(document.querySelector(s + ' .wb-chat-detail-status')), 'loading text', 4000, log).catch(() => {}); }, { ms: 900, frames: 4 });
      const loading = await page.eval(s => document.querySelector(s + ' .wb-chat-detail-status')?.textContent.trim() || '', log);
      t.state('CHAT-10', 'the opened tool row shows its command and that the result is loading', (await page.eval(s => document.querySelector(s)?.getAttribute('aria-expanded'), tool)) === 'true' && loading.length > 0, loading, await page.shot('chat10-loading'));
      d = await page.observe('chat10-loaded', async () => { await fx.pass(app, 'terminals:conversation-detail'); await page.waitFor(s => Boolean(document.querySelector(s + ' .wb-chat-tool-detail.is-output')), 'the result', 9000, log); }, { ms: 800, frames: 5 });
      t.state('CHAT-10', 'the result is shown under the command', await page.shown(`${log} .wb-chat-tool-detail.is-output`), (await page.text(`${log} .wb-chat-tool-detail.is-output`)).slice(0, 60), await page.shot('chat10-loaded'));
      t.moves('CHAT-10', 'the late result fades in', d, { on: /is-output|wb-chat-detail-label/ });
      const input = (d.started || []).filter(a => a.duration > 0 && /wb-chat-tool-detail/.test(a.el) && !/is-output/.test(a.el));
      t.calm('CHAT-10', 'the command itself stays still when the result comes', input.length === 0, input.map(a => `${a.props.join('+')} ${a.duration}`).join('; ') || 'nothing moved');
      d = await page.observe('chat10-idle', async () => {}, { ms: 3300, frames: 0 });
      t.still('CHAT-10', 'later redraws replay nothing', d, { on: /wb-chat/ });
      for (let i = 0; i < 5; i++) { await page.click(tool); await pause(40); }
      await pause(700);
      const end = { open: await page.eval(s => document.querySelector(s)?.getAttribute('aria-expanded'), tool), dim: await dim() };
      t.state('CHAT-10', 'five quick clicks end closed with nothing left half faded', end.open === 'false' && end.dim === dimClosed, `${JSON.stringify(end)}; ${dimClosed} elements are dim by design when it is closed`);
    } else t.info('CHAT-10', 'tool row', 'no tool row in the opened group');

    // CHAT-13 / CHAT-27: background work and usage through the sync answer.
    const ago = s => new Date(Date.now() - s * 1000).toISOString();
    const item = n => ({ id: `bg-${n}`, label: `npm run watch-${n}`, state: 'running', kind: 'command', startedAt: ago(40) });
    const card = `${pane} .wb-chat-background`;
    let o = await page.observe('chat13-card', async () => { await fx.work(app, { [id]: { background: { count: 1, items: [item(1)] }, context: { percent: 20 } } }); return page.waitFor(s => Boolean(document.querySelector(s)), 'the card', 8000, card); }, { ms: 900, frames: 5, track: [card] });
    t.state('CHAT-13', 'the background-work card is shown', await page.shown(card), (await page.text(card)).replace(/\s+/g, ' ').slice(0, 80), await page.shot('chat13-card'));
    t.moves('CHAT-13', 'the card fades in', o, { on: /wb-chat-background$/ });
    o = await page.observe('chat13-idle', async () => {}, { ms: 4300, frames: 0 });
    t.still('CHAT-13', 'four seconds of counting replay nothing', o, { on: /wb-chat-background/ });
    const pulses = o.rec.animations.filter(a => a.iterations === 'infinite' && !a.pre && /wb-chat-background/.test(a.el));
    t.calm('CHAT-13', 'the slow pulse keeps its beat (it does not start over)', pulses.filter(a => a.ct < 60).length === 0, `${pulses.length} new pulse animations, ${pulses.filter(a => a.ct < 60).length} from the beginning`);
    const gauge0 = await page.eval(s => [...document.querySelectorAll(s + ' .wb-gauge')].map(n => `${n.dataset.level || ''}:${n.textContent.replace(/\s+/g, ' ').trim()}`).join(' | '), pane);
    await fx.work(app, { [id]: { background: { count: 1, items: [item(1)] }, context: { percent: 93 } } });
    o = await page.observe('chat27-usage', async () => { await page.waitFor((s, v) => [...document.querySelectorAll(s + ' .wb-gauge')].map(n => `${n.dataset.level || ''}:${n.textContent.replace(/\s+/g, ' ').trim()}`).join(' | ') !== v, 'the gauge', 6000, pane, gauge0).catch(() => {}); }, { ms: 900, frames: 3 });
    const gauge1 = await page.eval(s => [...document.querySelectorAll(s + ' .wb-gauge')].map(n => `${n.dataset.level || ''}:${n.textContent.replace(/\s+/g, ' ').trim()}`).join(' | '), pane);
    if (gauge0 || gauge1) {
      t.state('CHAT-27', 'the usage gauge shows the new value', gauge1 !== gauge0, `${gauge0} → ${gauge1}`, await page.shot('chat27-usage'));
      { const g = (o.started || []).filter(a => a.duration > 0 && /wb-gauge|wb-chat-usage/.test(a.target));
        if (t.reduced) t.calm('CHAT-27', 'reduced motion: the bars show the new value at once', g.length === 0, fx.list(o, /wb-gauge|wb-chat-usage/).join('; ') || 'nothing moved');
        else t.checks.push({ row: 'CHAT-27', kind: 'motion', name: 'the bar goes to its new width, slow (240 ms), and the percent changes with a small fade', ok: g.some(a => /width/.test(a.name + a.props.join()) && a.duration >= 200 && a.duration <= 260) && g.every(a => a.duration <= 260), note: [...new Set(g.map(a => `${a.name || a.props.join('+')} ${a.duration} ms on ${a.el}`))].join('; ') || 'no motion', evidence: o.frames });
        const o2 = await page.observe('chat27-same', async () => { await fx.work(app, { [id]: { background: { count: 1, items: [item(1)] }, context: { percent: 93 } } }); await pause(1400); }, { ms: 300, frames: 0 });
        t.still('CHAT-27', 'the same value again: nothing moves', o2, { on: /wb-gauge|wb-chat-usage/ }); }
    } else t.info('CHAT-27', 'usage gauges', 'none drawn for this stand-in');
    o = await page.observe('chat13-gone', async () => { await fx.work(app, { [id]: { background: { count: 0, items: [] }, context: { percent: 93 } } }); return page.waitFor(s => !document.querySelector(s), 'card gone', 8000, card); }, { ms: 500, frames: 3 });
    t.state('CHAT-13', 'the card is gone when the work ends', !(await page.exists(card)), '');
    for (let i = 0; i < 2; i++) { await fx.work(app, { [id]: { background: { count: 1, items: [item(2)] } } }); await pause(1300); await fx.work(app, { [id]: { background: { count: 0, items: [] } } }); await pause(1300); }
    await fx.work(app, { [id]: { background: { count: 1, items: [item(2)] } } });
    await page.waitFor(s => Boolean(document.querySelector(s)), 'the card again', 8000, card).catch(() => {});
    await pause(600);
    t.state('CHAT-13', 'work that comes and goes ends with the card fully drawn', await page.shown(card) && (await page.eval(s => getComputedStyle(document.querySelector(s)).opacity, card)) === '1', '');
    await fx.pass(app, 'terminals:collaboration'); await pause(1500);

    // CHAT-05: the read fails, then the conversation is empty.
    await fx.fail(app, 'terminals:conversation', 'stand-in: could not read the conversation');
    o = await page.observe('chat05-failed', () => page.waitFor(s => Boolean(document.querySelector(s + ' .wb-chat-empty')), 'the failure text', 9000, log), { ms: 900, frames: 5, track: [`${log} .wb-chat-empty`] });
    t.state('CHAT-05', 'a failed read writes its text in place of the conversation', await page.shown(`${log} .wb-chat-empty`), (await page.text(`${log} .wb-chat-empty`)).slice(0, 90), await page.shot('chat05-failed'));
    t.moves('CHAT-05', 'the text fades in when it replaces the conversation', o, { on: /wb-chat-empty/ });
    o = await page.observe('chat05-failed-idle', async () => {}, { ms: 4800, frames: 0 });
    t.still('CHAT-05', 'three more failed reads with the same text replay nothing', o, { on: /wb-chat/ });
    await app.control('ipc', { channel: 'terminals:conversation', mode: 'map', fn: `(r) => ({ ...r, unchanged: false, messages: [], waiting: [], working: false, older: null, revision: 'mv-empty-1' })` });
    o = await page.observe('chat05-empty', () => page.waitFor((s, old) => { const n = document.querySelector(s + ' .wb-chat-empty'); return n && !/stand-in/.test(n.textContent); }, 'the empty text', 9000, log), { ms: 900, frames: 5 });
    const emptyText = await page.text(`${log} .wb-chat-empty`).catch(() => '');
    t.state('CHAT-05', 'an empty conversation says so', emptyText.length > 0 && !/stand-in/.test(emptyText), emptyText.slice(0, 80), await page.shot('chat05-empty'));
    t.moves('CHAT-05', 'the other text fades in when it replaces the first', o, { on: /wb-chat-empty/ });
    await fx.pass(app, 'terminals:conversation');
    chat.user('다시 보이나요'); chat.answer('네, 다시 보입니다.');
    await page.waitFor(s => /다시 보입니다/.test(document.querySelector(s)?.textContent || ''), 'the conversation back', 12000, log).catch(() => {});
    t.state('CHAT-05', 'with a working read the conversation is back', /다시 보입니다/.test(await page.text(log)) && !(await page.exists(`${log} .wb-chat-empty`)), '');
    await app.control('ipcClear');
  },
};
