'use strict';
// Chat view of a pane, played with fixtures/fake-claude.js (no AI): opening,
// arrivals, redraws, the working line, tool rows, sending, menus, typing and
// Korean input while things arrive, the reader's place, and a pulled-out window.
const { startFakeClaude } = require('../lib/chat');
const { sizes, park, slashTravel } = require('../lib/steps');
const ROWS = /wb-chat-(turn|msg|ai\b|ai-bubble|bubble|work\b|badge\b|text|event|divider|note)/;
module.exports = {
  name: 'chat',
  timeoutSec: 240,
  rows: ['CHAT-01', 'CHAT-02', 'CHAT-04', 'CHAT-06', 'CHAT-07', 'CHAT-08', 'CHAT-09', 'CHAT-11', 'CHAT-12', 'CHAT-14', 'CHAT-15', 'CHAT-16', 'CHAT-17', 'CHAT-18', 'CHAT-20', 'CHAT-22', 'CHAT-23', 'CHAT-24', 'CHAT-26', 'SIDE-15', 'WS-10', 'DET-07', 'DET-04', 'DET-05'],
  async run({ app, page, ws, t, pause }) {
    const id = await ws.activeId();
    await page.waitFor(i => window.__mv.text(i).trim().length > 0, 'prompt', 20000, id);
    const chat = await startFakeClaude({ app, page, ws, terminalId: id, turns: 14, longEvery: 4 });
    const pane = `#wbCanvas .wb-pane[data-terminal-id="${id}"]`;
    const log = `${pane} .wb-chat-log`, box = `${pane} .wb-chat-composer textarea`;
    const scroll = () => page.eval(s => { const n = document.querySelector(s); return n ? { top: Math.round(n.scrollTop), gap: Math.round(n.scrollHeight - n.clientHeight - n.scrollTop), turns: n.querySelectorAll('.wb-chat-turn').length } : null; }, log);
    const lastText = () => page.eval(s => [...document.querySelectorAll(s + ' .wb-chat-text')].pop()?.textContent || '', log);
    await park(page);

    // CHAT-01 / CHAT-04: terminal → chat. The old conversation is drawn finished.
    await page.moveTo(900, 4); await pause(150); // not over a message: a hover would show its time row (CHAT-26)
    let o = await page.observe('chat01-open', () => page.click(`[data-chat-terminal="${id}"]`), { ms: 2600, frames: 6, track: [`${pane} .wb-terminal-mount`] });
    await page.waitFor(s => document.querySelectorAll(s + ' .wb-chat-turn').length >= 5, 'the conversation', 15000, log);
    t.state('CHAT-01', 'the chat is shown with the earlier conversation', (await scroll()).turns >= 5, JSON.stringify(await scroll()));
    t.moves('CHAT-01', 'chat fades in over the terminal', o, { on: /^div\.wb-chat$/ });
    t.still('CHAT-04', 'opening an old conversation animates none of its past messages', o, { on: ROWS, allow: /color|background|box-shadow/ });
    t.state('CHAT-04', 'an opened conversation starts at its latest message', (await scroll()).gap <= 2, JSON.stringify(await scroll()));
    await pause(600);

    // Redraw without a change: the 1.5 s poll.
    o = await page.observe('chat-idle', async () => {}, { ms: 3300, frames: 0 });
    t.still('CHAT-06', 'polling an unchanged conversation plays nothing', o, { on: /wb-chat/ });

    // CHAT-12: working line. It appears once, the spinner keeps its beat while the seconds count.
    chat.status('busy'); chat.user('긴 작업을 시작해 주세요');
    o = await page.observe('chat12-working', async () => { await page.waitFor(s => Boolean(document.querySelector(s + ' .wb-chat-working')), 'the working line', 8000, pane); }, { ms: 5200, frames: 5 });
    t.state('CHAT-12', 'the working line is shown', await page.exists(`${pane} .wb-chat-working`), await page.eval(s => document.querySelector(s + ' .wb-chat-working')?.textContent.replace(/\s+/g, ' ') || '', pane));
    t.moves('CHAT-12', 'working line fades in', o, { on: /wb-chat-working|wb-chat-status/ });
    t.moves('CHAT-06', 'a new message arrives', o, { on: ROWS });
    const spins = o.rec.animations.filter(a => a.iterations === 'infinite' && /chat/.test(a.name));
    const restarts = spins.filter(a => !a.pre && a.ct < 60).length;
    t.calm('CHAT-12', 'the chat spinner keeps its beat: it does not start over with each redraw', restarts <= 1, `${spins.length} spinner animations seen in 5 s, ${restarts} started from the beginning`);
    const side = o.rec.animations.filter(a => a.iterations === 'infinite' && /terminal-working|tv-spin/.test(a.name));
    t.calm('SIDE-15', 'sidebar and pane-header spinners do not start over with each redraw', side.filter(a => !a.pre && a.ct < 60).length <= 3, `${side.length} seen, ${side.filter(a => !a.pre && a.ct < 60).length} from the beginning`);
    o = await page.observe('chat12-working-later', async () => {}, { ms: 3200, frames: 0 });
    t.still('CHAT-12', 'the counting seconds replay nothing', o, { on: /wb-chat/ });

    // CHAT-08 / CHAT-07: tool rows and text come in; each arrives once.
    o = await page.observe('chat08-stream', async () => { chat.thinking('Looking at the folder.'); await pause(700); chat.tool('ls -la', 'one.txt\ntwo.txt'); await pause(700); chat.note('먼저 파일 목록을 확인했습니다.'); await pause(700); chat.tool('cat one.txt', 'hello'); }, { ms: 5200, frames: 6 });
    const perTarget = {};
    for (const a of (o.started || []).filter(a => a.duration > 0 && ROWS.test(a.target))) perTarget[a.el + a.name] = (perTarget[a.el + a.name] || 0) + 1;
    t.info('CHAT-08', 'motion while four rows streamed in', JSON.stringify(perTarget).slice(0, 300));
    t.state('CHAT-08', 'the tool rows are shown', (await page.eval(s => [...document.querySelectorAll(s + ' .wb-chat-badge-label')].pop()?.textContent || '', log)).length > 0, await page.eval(s => [...document.querySelectorAll(s + ' .wb-chat-badge-label')].pop()?.textContent || '', log));
    t.state('CHAT-06', 'the log stays at its bottom while rows arrive', (await scroll()).gap <= 2, JSON.stringify(await scroll()));

    // Typing and Korean input in the chat box while a message arrives.
    await page.eval(s => document.querySelector(s).focus(), box);
    await page.imeCompose('ㅇ'); await page.imeCompose('아'); await page.imeCompose('안');
    chat.note('입력하는 동안 도착한 메시지입니다.');
    o = await page.observe('chat-ime-during-arrival', async () => { await pause(900); await page.imeCompose('안녀'); await page.imeCompose('안녕'); await pause(900); await page.imeCommit('안녕'); await page.type(' ok'); }, { ms: 2600, frames: 3 });
    const typed = await page.eval(s => document.querySelector(s).value, box);
    t.state('CHAT-23', 'Korean composed while a message arrived is in the box once, followed by typed text', typed === '안녕 ok', JSON.stringify(typed), await page.shot('chat-ime'));
    t.state('CHAT-06', 'the message that arrived during the composition is shown', (await lastText()).includes('입력하는 동안'), (await lastText()).slice(0, 40));
    t.state('CHAT-22', 'the chat box kept the keyboard focus', (await page.focusInfo()).startsWith('textarea'), await page.focusInfo());

    // The answer ends the turn: working line gone at once.
    chat.answer('작업이 끝났습니다. **완료**'); chat.status('idle');
    const inboxBefore = Number(await page.text('#wbInboxCount'));
    o = await page.observe('chat06-answer', async () => { await page.waitFor(s => !document.querySelector(s + ' .wb-chat-working'), 'working line gone', 8000, pane); await page.waitFor(() => Number(document.querySelector('#wbInboxCount')?.textContent || 0) > 0, 'an answer to check', 9000).catch(() => {}); }, { ms: 3600, frames: 5 });
    if (inboxBefore === 0 && Number(await page.text('#wbInboxCount')) > 0) t.moves('SIDE-18', '"확인할 답" row changes colour when it gets its first answer', o, { on: /wbReviewInbox|wbInboxCount/, wide: true, min: 60 });
    t.state('CHAT-12', 'the working line goes when the answer is in', !(await page.exists(`${pane} .wb-chat-working`)) && (await lastText()).includes('작업이 끝났습니다'), '');
    t.moves('CHAT-06', 'the answer arrives', o, { on: ROWS });
    t.state('CHAT-23', 'the draft survived the redraws', (await page.eval(s => document.querySelector(s).value, box)) === '안녕 ok', '');

    // DLG-05 / DLG-06 / SIDE-18: the finished answer is listed under "확인할 답".
    {
      await page.waitFor(() => Number(document.querySelector('#wbInboxCount')?.textContent || 0) > 0, 'an answer to check', 12000).catch(() => {});
      const count = Number(await page.text('#wbInboxCount'));
      t.info('SIDE-18', '"확인할 답" count after the AI answered', String(count));
      if (count > 0) {
        let d = await page.observe('dlg05-open', () => page.click('#wbReviewInbox'), { ms: 700, frames: 4 });
        const opened = await page.eval(() => Boolean(document.querySelector('#wbReviewList')?.open));
        t.state('DLG-05', 'the "확인할 답" list is open', opened, await page.eval(() => document.querySelector('#wbReviewItems')?.textContent.replace(/\s+/g, ' ').slice(0, 80) || ''), d.end);
        if (opened) {
          t.moves('DLG-05', 'the list opens', d, { on: /dialog#wbReviewList/ });
          d = await page.observe('dlg06-idle', async () => {}, { ms: 3300, frames: 0 });
          t.still('DLG-06', 'the open list replays nothing while it is refreshed every second', d, { on: /wbReviewList|wbReviewItems/ });
          await page.key('Escape'); await pause(80);
          const closed = !(await page.eval(() => Boolean(document.querySelector('#wbReviewList')?.open)));
          if (!closed) await page.eval(() => document.querySelector('#wbReviewList').close());
          t.info('DLG-05', 'Escape on the open list', closed ? 'closes it' : 'does not close it (closed by the harness)');
        }
        await page.eval(s => document.querySelector(s).focus(), box);
      }
    }

    // CHAT-14 / CHAT-15: send. The bubble arrives once and becomes the logged message without arriving again.
    const turnsBefore = (await scroll()).turns;
    o = await page.observe('chat14-send', () => page.key('Enter'), { ms: 5000, frames: 6, track: [`${log} .wb-chat-msg.is-pending`] });
    await page.waitFor(n => document.querySelectorAll('.wb-chat-turn').length > n || document.querySelector('.wb-chat-msg.is-pending'), 'the sent message', 8000, turnsBefore).catch(() => {});
    await pause(800);
    t.state('CHAT-14', 'the sent message is in the conversation and the box is empty', (await page.eval(s => [...document.querySelectorAll(s + ' .wb-chat-user-text')].pop()?.textContent || '', log)).includes('안녕 ok') && (await page.eval(s => document.querySelector(s).value, box)) === '', chat.keys().slice(-1).join());
    const bubble = (o.started || []).filter(a => a.duration > 0 && /is-user|wb-chat-bubble|wb-chat-turn/.test(a.el) && /opacity|translate/.test(a.name + a.props.join()));
    if (t.reduced) t.calm('CHAT-14', 'reduced motion: the sent bubble appears at once', bubble.length === 0, `${bubble.length} motions`);
    else { t.checks.push({ row: 'CHAT-14', kind: 'motion', name: 'the sent bubble arrives', ok: bubble.length >= 1, note: bubble.length ? `${bubble.length} motion(s), first ${bubble[0].duration} ms` : 'no motion', evidence: o.frames }); const ts = bubble.map(a => a.t).sort((a, b) => a - b); const again = bubble.filter(a => a.t - ts[0] > 120 && /is-user|wb-chat-bubble/.test(a.el) && /translate/.test(a.name + a.props.join())); /* later it may only become solid (opacity) */ const sm = (o.rec.track[0]?.samples || []).filter(x => !x.gone && x.t < 700); let peak = 0, dip = 0; for (const x of sm) { if (x.o > peak) peak = x.o; else if (peak - x.o > dip) dip = peak - x.o; }
      t.calm('CHAT-15', 'the arriving bubble only gets more visible: its opacity never falls back', dip < 0.1, `largest fall ${dip.toFixed(2)}; opacity per frame: ${sm.slice(0, 22).map(x => `${Math.round(x.t)}:${x.o}`).join(' ')}`);
      t.calm('CHAT-15', 'the bubble does not arrive a second time when it becomes the logged message: it stays in place and only becomes solid', again.length === 0, bubble.map(a => `${Math.round(a.t)} ms ${a.name || a.props.join('+')} ${a.duration} ms on ${a.el.split(' > ').slice(-2).join(' > ')}`).join('; ')); }

    // CHAT-26: time and copy row on hover.
    {
      await page.moveTo(900, 40); await pause(200);
      const h = await page.observe('chat26-hover', () => page.hover(`${log} .wb-chat-turn:last-of-type .wb-chat-msg.is-user .wb-chat-bubble`), { ms: 420, frames: 3 });
      t.moves('CHAT-26', 'time and copy row fades in on hover', h, { on: /wb-chat-trailing|wb-chat-copy/, min: 60 });
      await page.moveTo(900, 40);
    }

    // CHAT-09: a tool row opened by the person.
    const badge = `${log} .wb-chat-turn:nth-last-of-type(2) [data-chat-toggle]`;
    const place = await page.eval(s => Math.round(document.querySelector(s)?.getBoundingClientRect().top || -1), badge);
    o = await page.observe('chat09-open-tool', () => page.click(badge), { ms: 900, frames: 4 });
    t.state('CHAT-09', 'the row is open and stays where it was pressed', (await page.eval(s => document.querySelector(s)?.getAttribute('aria-expanded'), badge)) === 'true' && Math.abs((await page.eval(s => Math.round(document.querySelector(s).getBoundingClientRect().top), badge)) - place) <= 2, `top ${place} → ${await page.eval(s => Math.round(document.querySelector(s).getBoundingClientRect().top), badge)}`);
    t.moves('CHAT-09', 'opened content fades in', o, { on: /wb-chat-(tool|work|badge|detail|rail)/, props: /^(height|minHeight|min-height|overflow|overflowY|marginBottom|margin-bottom)$/ });
    o = await page.observe('chat09-open-idle', async () => {}, { ms: 3200, frames: 0 });
    t.still('CHAT-09', 'an open row does not replay on later redraws', o, { on: /wb-chat/ });
    {
      // A single tool row (not a group) opened by the person.
      const single = `${log} .wb-chat-turn [data-chat-toggle^="tool:"]`;
      if (await page.exists(single)) { const s1 = await page.observe('chat09-open-single', () => page.click(single), { ms: 900, frames: 4 }); t.moves('CHAT-09', 'single tool row: opened content fades in', s1, { on: /wb-chat-(tool|work|badge|detail|rail)/, props: /^(height|minHeight|min-height|overflow|overflowY|marginBottom|margin-bottom)$/ }); }
    }
    for (let i = 0; i < 5; i++) { await page.click(badge); await pause(30); }
    await pause(400);
    t.state('CHAT-09', 'five quick presses end closed', (await page.eval(s => document.querySelector(s)?.getAttribute('aria-expanded'), badge)) === 'false', '', await page.shot('chat09-rapid-end'));

    // CHAT-11: the reader's place. Scroll up, a message arrives, the place holds.
    await page.eval(s => { const n = document.querySelector(s); n.scrollTop = Math.max(0, n.scrollTop - 900); n.dispatchEvent(new Event('scroll')); }, log);
    await pause(300);
    const held = await scroll();
    chat.status('busy'); chat.user('읽는 동안 온 질문'); chat.note('읽는 동안 온 메모');
    o = await page.observe('chat11-held-place', async () => {}, { ms: 3400, frames: 3 });
    const now = await scroll();
    t.state('CHAT-11', 'a message arriving while reading older rows does not move the reader', Math.abs(now.top - held.top) <= 2, `scrollTop ${held.top} → ${now.top}`, await page.shot('chat11-held'));
    chat.answer('끝'); chat.status('idle');
    await pause(2200);
    await page.eval(s => { const n = document.querySelector(s); n.scrollTop = n.scrollHeight; n.dispatchEvent(new Event('scroll')); }, log);

    // CHAT-18: slash menu.
    await page.eval(s => document.querySelector(s).focus(), box);
    o = await page.observe('chat18-slash', () => page.type('/'), { ms: 700, frames: 4 });
    t.state('CHAT-18', 'the slash menu is open and the box keeps the focus', await page.shown(`${pane} .wb-chat-slash`) && (await page.focusInfo()).startsWith('textarea'), '');
    t.moves('CHAT-18', 'slash menu opens', o, { on: /wb-chat-slash/ });
    await pause(300);
    await slashTravel({ app, pg: page, t, row: 'CHAT-18', list: `${pane} .wb-chat-slash`, pause, winUrl: /index\.html/ });
    o = await page.observe('chat18-typing', () => page.type('mo'), { ms: 500, frames: 0 });
    t.still('CHAT-18', 'typing in the menu moves nothing', o, { on: /wb-chat-slash/, allow: /color|background/ });
    t.state('CHAT-18', 'typing went into the box', (await page.eval(s => document.querySelector(s).value, box)) === '/mo', '');
    await page.key('Escape'); await pause(60);
    t.state('CHAT-18', 'Escape closes the menu at once, the box keeps the focus', (await page.eval(s => document.querySelector(s + ' .wb-chat-slash').hidden, pane)) && (await page.focusInfo()).startsWith('textarea'), await page.focusInfo());
    await page.eval(s => { const n = document.querySelector(s); n.value = ''; n.dispatchEvent(new Event('input', { bubbles: true })); }, box);

    // CHAT-20: attachments.
    const attach = n => page.eval((s, count) => { const input = document.querySelector(s + ' [data-chat-file-input]'); const data = new DataTransfer(); for (let i = 0; i < count; i++) data.items.add(new File([`file ${i}`], `note-${Date.now()}-${i}.txt`, { type: 'text/plain' })); input.files = data.files; input.dispatchEvent(new Event('change', { bubbles: true })); }, pane, n);
    o = await page.observe('chat20-attach', () => attach(1), { ms: 800, frames: 4 });
    t.state('CHAT-20', 'the attachment is listed', (await page.eval(s => document.querySelectorAll(s + ' .wb-chat-file').length, pane)) === 1, '');
    t.moves('CHAT-20', 'attachment arrives', o, { on: /wb-chat-file/ });
    await attach(1); await pause(500);
    o = await page.observe('chat20-remove', () => page.click(`${pane} [data-chat-unattach]`), { ms: 500, frames: 3 });
    t.state('CHAT-20', 'a removed attachment is gone at once', (await page.eval(s => document.querySelectorAll(s + ' .wb-chat-file').length, pane)) === 1, '');
    await page.click(`${pane} [data-chat-unattach]`); await pause(200);

    // CHAT-21: a file dragged over the chat.
    {
      const over = type => page.eval((s, kind) => { const data = new DataTransfer(); data.items.add(new File(['x'], 'drop.txt', { type: 'text/plain' })); const target = document.querySelector(s + ' .wb-chat'); target.dispatchEvent(new DragEvent(kind, { bubbles: true, cancelable: true, dataTransfer: data })); }, pane, type);
      o = await page.observe('chat21-drag-over', async () => { await over('dragenter'); await over('dragover'); }, { ms: 520, frames: 4 });
      const shown = await page.shown(`${pane} .wb-chat-drop`);
      t.info('CHAT-21', 'drop note while a file is dragged over', shown ? 'shown' : 'not shown by a scripted drag event');
      if (shown) { t.moves('CHAT-21', 'drop note fades in', o, { on: /wb-chat-drop/ }); await over('dragleave'); await page.eval(s => { const d = document.querySelector(s + ' .wb-chat-drop'); if (d && !d.hidden) document.querySelector(s + ' .wb-chat').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: new DataTransfer() })); }, pane); await pause(200); t.state('CHAT-21', 'the note goes when the drag ends', !(await page.shown(`${pane} .wb-chat-drop`)) || (await page.eval(s => getComputedStyle(document.querySelector(s + ' .wb-chat-drop')).pointerEvents, pane)) === 'none', ''); }
    }

    // CHAT-16: a question card (the fake CLI shows a menu on its screen).
    chat.screen('☐ Fruit\n\nWhich fruit do you like?\n\n❯ 1. Apple\n  2. Banana\n\nEnter to select · Esc to cancel');
    o = await page.observe('chat16-question', async () => { await page.waitFor(s => window.__mv.shown(s + ' .wb-chat-q'), 'the question card', 10000, pane); }, { ms: 4200, frames: 5 });
    const card = await page.shown(`${pane} .wb-chat-q`);
    t.state('CHAT-16', 'the question card is shown', card, await page.eval(s => document.querySelector(s + ' .wb-chat-q')?.textContent.replace(/\s+/g, ' ').slice(0, 80) || '', pane), await page.shot('chat16-card'));
    if (card) {
      t.moves('CHAT-16', 'question card arrives', o, { on: /wb-chat-(q|notice)/ });
      o = await page.observe('chat16-idle', async () => {}, { ms: 3200, frames: 0 });
      t.still('CHAT-16', 'the open card does not replay on redraws', o, { on: /wb-chat-q/ });
      // CHAT-17: a choice is pressed: immediate, nothing moves, the key reaches the CLI.
      const choice = `${pane} .wb-chat-q [data-chat-choice], ${pane} .wb-chat-q [data-chat-key]`;
      if (await page.exists(choice)) {
        const keysBefore = chat.keys().length;
        o = await page.observe('chat17-choice', () => page.click(choice), { ms: 600, frames: 3 });
        t.still('CHAT-17', 'pressing a choice slides or fades nothing', o, { on: /wb-chat-q/, allow: /color|background|border|shadow/ });
        t.info('CHAT-17', 'after the press', JSON.stringify({ keysSeenByCli: chat.keys().length - keysBefore, cardShown: await page.shown(`${pane} .wb-chat-q`) }));
      }
      chat.screen('');
      o = await page.observe('chat16-answered', async () => { await page.waitFor(s => !window.__mv.shown(s + ' .wb-chat-q'), 'card gone', 8000, pane); }, { ms: 3000, frames: 3, track: [`${pane} .wb-chat-q`] });
      const fading = o.rec.track[0].samples.filter(s => !s.gone && s.vis && s.o > 0 && s.o < 1).length;
      t.state('CHAT-16', 'the card leaves when the question is over', !(await page.shown(`${pane} .wb-chat-q`)), `${fading} half-visible frames`);
    }

    // Shown again after another terminal was selected: rows and place are as they were.
    await page.eval(s => { const n = document.querySelector(s); n.scrollTop = Math.max(0, n.scrollHeight - n.clientHeight - 700); n.dispatchEvent(new Event('scroll')); }, log);
    await pause(400);
    const mark = await scroll();
    const other = await ws.newShell();
    await pause(600);
    o = await page.observe('chat-shown-again', () => page.eval(i => window.WhiteboxWorkspace.selectPane(i), id), { ms: 2600, frames: 4 });
    const back = await scroll();
    t.state('CHAT-11', 'after another terminal was added and the chat pane selected again, rows and scroll place are unchanged', back && back.turns === mark.turns && Math.abs(back.top - mark.top) <= 2, `${JSON.stringify(mark)} → ${JSON.stringify(back)}`, await page.shot('chat-shown-again'));
    t.still('CHAT-04', 'showing the chat again animates none of its past messages', o, { on: ROWS, allow: /color|background|box-shadow/ });

    // CHAT-01 back: terminal at once; the terminal was never resized by the switch.
    o = await page.observe('chat01-back', () => page.click(`[data-chat-terminal="${id}"]`), { ms: 600, frames: 4, track: [`${pane} .wb-chat`, `${pane} .wb-terminal-mount`] });
    const chatGone = o.rec.track[0].samples.find(s => s.gone || !s.vis)?.t;
    t.state('CHAT-01', 'back: the fading chat is gone within 200 ms', t.reduced ? chatGone != null && chatGone < 50 : chatGone != null && chatGone <= 200, `chat gone after ${chatGone} ms`);
    {
      // The same again, looking in the step of the click: what is under the middle of the pane, and where the focus is.
      await page.click(`[data-chat-terminal="${id}"]`); await pause(700);
      await page.eval((p, i) => { window.__mvBack = null; document.querySelector(`[data-chat-terminal="${i}"]`).addEventListener('click', () => requestAnimationFrame(() => requestAnimationFrame(() => { const r = document.querySelector(p).getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2), c = document.querySelector(p + ' .wb-chat'); window.__mvBack = { hit: hit ? hit.tagName + '.' + String(hit.className).split(' ')[0] : '', inChat: Boolean(hit && hit.closest('.wb-chat')), focus: document.activeElement ? String(document.activeElement.className).split(' ')[0] : '', chatOpacity: c ? Number(getComputedStyle(c).opacity) : null }; })), { once: true }); return true; }, pane, id);
      await page.click(`[data-chat-terminal="${id}"]`); await pause(500);
      const b = await page.eval(() => window.__mvBack);
      t.state('CHAT-01', 'back: by the second frame a click already lands on the terminal and the focus is in it, while the chat still fades above', Boolean(b) && !b.inChat && /xterm|ghostty|terminal/i.test(b.hit) && /xterm|ghostty|terminal/i.test(b.focus), JSON.stringify(b));
    }
    t.calm('CHAT-01', 'the terminal is not resized by the switch', sizes(o, 1) <= 1, `${sizes(o, 1)} sizes seen`);
    for (let i = 0; i < 5; i++) { await page.click(`[data-chat-terminal="${id}"]`); await pause(40); }
    await pause(600);
    t.state('CHAT-01', 'five quick switches end in the chat, drawn fully', await page.shown(`${pane} .wb-chat`) && (await page.eval(s => getComputedStyle(document.querySelector(s + ' .wb-chat')).opacity, pane)) === '1', '', await page.shot('chat01-rapid-end'));

    // DET-07: the same chat in a pulled-out window.
    await page.eval(i => window.WhiteboxWorkspace.popOut(i), id);
    let det;
    try { det = await app.attach(url => /detached\.html/.test(url) && url.includes(encodeURIComponent(id).slice(0, 12)) || /detached\.html/.test(url), 'the pulled-out window', 'detached'); } catch (error) { t.state('DET-07', 'the pulled-out window can be reached', false, String(error.message)); return; }
    await pause(2500);
    await det.shot('det-open');
    t.info('DET-04', 'pulled-out window', JSON.stringify(await det.eval(() => ({ title: document.title, chat: Boolean(document.querySelector('.wb-chat')), chatShown: window.__mv.shown('.wb-chat'), buttons: [...document.querySelectorAll('button')].map(b => (b.getAttribute('aria-label') || b.textContent || '').trim().slice(0, 16)).slice(0, 8), hidden: document.hidden }))));
    const chatButton = await det.eval(() => { const b = [...document.querySelectorAll('button')].find(b => /채팅|chat/i.test((b.getAttribute('aria-label') || '') + (b.title || '') + b.id + b.className)); if (!b) return ''; b.setAttribute('data-mv-chat', ''); return window.__mv.describe(b); });
    if (!(await det.eval(() => window.__mv.shown('.wb-chat'))) && chatButton) {
      o = await det.observe('det07-chat-open', () => det.click('[data-mv-chat]'), { ms: 2600, frames: 5 });
      t.moves('DET-07', 'chat fades in in the pulled-out window', o, { on: /^div\.wb-chat$/ });
      t.still('DET-07', 'opening it there animates none of the past messages', o, { on: ROWS, allow: /color|background|box-shadow/ });
    }
    const detChat = await det.eval(() => window.__mv.shown('.wb-chat') && document.querySelectorAll('.wb-chat-turn').length);
    t.state('DET-07', 'the pulled-out window shows the conversation', detChat > 3, `${detChat} turns`, await det.shot('det07-chat'));
    {
      // DET-05: this page has its own button rule: hover colour on the pin button.
      await det.moveTo(300, 300); await pause(200);
      const pin = await det.eval(() => { const b = [...document.querySelectorAll('button')].find(x => /고정|pin/i.test((x.getAttribute('aria-label') || '') + (x.title || ''))); if (!b) return false; b.setAttribute('data-mv-pin', ''); return true; });
      if (pin) { const h = await det.observe('det05-hover', () => det.hover('[data-mv-pin]'), { ms: 420, frames: 3 }); t.moves('DET-05', 'pin button colour on hover', h, { on: /button/, min: 60 }); await det.moveTo(300, 300); }
      t.state('DET-04', 'the pulled-out window carries the terminal\'s title', (await det.eval(() => document.title)).length > 0, await det.eval(() => document.title));
    }
    if (detChat) {
      chat.status('busy'); chat.user('분리 창에서 받은 질문'); chat.answer('분리 창에서 받은 답'); chat.status('idle');
      o = await det.observe('det07-arrival', async () => { await det.waitFor(() => [...document.querySelectorAll('.wb-chat-text')].pop()?.textContent.includes('분리 창에서 받은 답'), 'the answer in the pulled-out window', 9000); }, { ms: 4200, frames: 5 });
      t.state('DET-07', 'a new answer is shown in the pulled-out window', true, '');
      t.moves('DET-07', 'a new message arrives in the pulled-out window', o, { on: ROWS });
      o = await det.observe('det07-idle', async () => {}, { ms: 3300, frames: 0 });
      t.still('DET-07', 'polling there replays nothing', o, { on: /wb-chat/ });
      await det.eval(() => document.querySelector('.wb-chat-composer textarea')?.focus());
      await det.imeCompose('ㅎ'); await det.imeCompose('하'); await det.imeCommit('하'); await det.type('!');
      t.state('DET-07', 'typing and Korean input work in its chat box', (await det.eval(() => document.querySelector('.wb-chat-composer textarea')?.value)) === '하!', await det.eval(() => document.querySelector('.wb-chat-composer textarea')?.value || ''));
    }
    void other;
  },
};
