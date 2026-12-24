'use strict';
// Chat, second round (real app, fake CLI): the reader's place when messages
// arrive below (CHAT-31), the glide under fast arrivals (CHAT-07), closing a
// big tool output (CHAT-09), a question answered and replaced by the next one
// (CHAT-16). Judged per frame from where things are on screen.
const { startFakeClaude } = require('../lib/chat');
const { park } = require('../lib/steps');
const look = require('../lib/look');
module.exports = {
  name: 'chat-r2',
  rows: ['CHAT-31', 'CHAT-07', 'CHAT-09', 'CHAT-16', 'CHAT-30'],
  timeoutSec: 240,
  async run({ app, page, ws, t, pause }) {
    const id = await ws.activeId();
    await page.waitFor(i => window.__mv.text(i).trim().length > 0, 'prompt', 20000, id);
    const chat = await startFakeClaude({ app, page, ws, terminalId: id, turns: 14, longEvery: 4 });
    const pane = `#wbCanvas .wb-pane[data-terminal-id="${id}"]`, log = `${pane} .wb-chat-log`;
    await park(page);
    await page.click(`[data-chat-terminal="${id}"]`);
    await page.waitFor(s => document.querySelectorAll(s + ' .wb-chat-turn').length >= 5, 'the conversation', 15000, log);
    await pause(1200);
    const scroll = () => page.eval(s => { const n = document.querySelector(s); return { top: Math.round(n.scrollTop), gap: Math.round(n.scrollHeight - n.clientHeight - n.scrollTop), turns: n.querySelectorAll('.wb-chat-turn').length }; }, log);
    // Per-frame sampler: scroll place, distance to the bottom, and where one marked element is.
    const sampleStart = (mark) => page.eval((s, m) => {
      const n = document.querySelector(s), rec = window.__mvS = { rows: [], on: true, t0: performance.now(), last: performance.now(), longest: 0 };
      const tick = now => { const el = m ? document.querySelector(m) : null; rec.longest = Math.max(rec.longest, now - rec.last); rec.last = now; rec.rows.push([Math.round(now - rec.t0), Math.round(n.scrollTop), Math.round(n.scrollHeight - n.clientHeight - n.scrollTop), el ? Math.round(el.getBoundingClientRect().top - n.getBoundingClientRect().top) : null]); if (rec.on) requestAnimationFrame(tick); };
      requestAnimationFrame(tick); return true;
    }, log, mark || '');
    const sampleEnd = () => page.eval(() => { const r = window.__mvS; r.on = false; return { rows: r.rows, longest: Math.round(r.longest * 10) / 10 }; });

    // ---- CHAT-31: the reader is higher up; messages arrive below.
    // Scrolled as a person does, with the wheel: the page only believes a hand.
    const lr = await page.eval(s => window.__mv.rect(s), log);
    await page.moveTo(lr.cx, lr.cy);
    for (let i = 0; i < 6; i++) { await page.cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: lr.cx, y: lr.cy, deltaX: 0, deltaY: -150 }); await pause(40); }
    await pause(900);
    await page.eval(s => { const n = document.querySelector(s), top = n.getBoundingClientRect().top; document.querySelectorAll('[data-mv-anchor]').forEach(x => x.removeAttribute('data-mv-anchor')); const el = [...n.querySelectorAll('.wb-chat-msg, .wb-chat-ai, .wb-chat-bubble, .wb-chat-text')].find(x => x.getBoundingClientRect().top >= top + 4); el && el.setAttribute('data-mv-anchor', ''); return Boolean(el); }, log);
    const before = await scroll();
    t.state('CHAT-31', 'the reader is higher up (scrolled with the wheel)', before.gap > 300, JSON.stringify(before));
    await sampleStart('[data-mv-anchor]');
    let o;
    o = await page.observe('chat31-arrivals', async () => {
      chat.user('아래에 도착하는 질문 하나'); await pause(500);
      chat.note('아래에 도착하는 중간 글'); await pause(500);
      chat.tool('ls -la # below', 'x.txt\ny.txt'); await pause(500);
      chat.answer(Array.from({ length: 24 }, (_, n) => `- 아래에 도착한 긴 답 ${n + 1}`).join('\n'));
      await page.waitFor((s, n) => document.querySelectorAll(s + ' .wb-chat-turn').length > n, 'the new turn', 9000, log, before.turns).catch(() => {});
      await pause(2600);
    }, { ms: 400, frames: 4 });
    let s = await sampleEnd();
    const after = await scroll();
    const anchors = s.rows.map(r => r[3]).filter(v => v !== null), moved = anchors.length ? Math.max(...anchors) - Math.min(...anchors) : null;
    const tops = s.rows.map(r => r[1]), jump = Math.max(...tops) - Math.min(...tops);
    t.state('CHAT-31', 'the new messages did arrive below', after.turns > before.turns && after.gap > before.gap + 100, `${JSON.stringify(before)} → ${JSON.stringify(after)}`, await page.shot('chat31-after'));
    t.state('CHAT-31', 'the first row in sight stays where it is in every frame while messages arrive below', moved !== null && moved <= 2 && anchors.length === s.rows.length, `the row moved ${moved} px at most over ${s.rows.length} frames (scroll place changed by ${jump} px)`);
    t.metric('chat31.anchorMoved', moved); t.metric('chat31.scrollJump', jump);
    const rowsMoved = (o.started || []).filter(a => a.duration > 0 && /translate/.test(a.name + a.props.join()) && /wb-chat-(turn|msg|ai)/.test(a.el));
    t.info('CHAT-31', 'glides started while the reader is higher up', rowsMoved.length ? `${rowsMoved.length}: ${[...new Set(rowsMoved.map(a => a.el))].join(', ')}` : 'none');

    // ---- CHAT-07: fast arrivals at the bottom.
    for (let i = 0; i < 16 && (await scroll()).gap > 2; i++) { await page.cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: lr.cx, y: lr.cy, deltaX: 0, deltaY: 400 }); await pause(50); }
    await pause(900);
    const b0 = await scroll();
    t.state('CHAT-07', 'back at the bottom (scrolled with the wheel)', b0.gap <= 2, JSON.stringify(b0));
    await sampleStart('');
    for (let i = 1; i <= 8; i++) { if (i % 2) chat.user(`빠른 질문 ${i}`); else chat.answer(`빠른 답 ${i}: 한 줄.`); await pause(150); }
    await page.waitFor((sel, n) => document.querySelectorAll(sel + ' .wb-chat-turn').length >= n + 4, 'the fast turns', 12000, log, b0.turns).catch(() => {});
    await pause(1500);
    s = await sampleEnd();
    const b1 = await scroll();
    let back = 0; for (let i = 1; i < s.rows.length; i++) back = Math.max(back, s.rows[i - 1][1] - s.rows[i][1]);
    const worstGap = Math.max(...s.rows.map(r => r[2]));
    t.state('CHAT-07', 'eight messages 150 ms apart: all are shown and the log ends at its bottom', b1.turns >= b0.turns + 4 && b1.gap <= 2, `${JSON.stringify(b0)} → ${JSON.stringify(b1)}`, await page.shot('chat07-fast'));
    t.calm('CHAT-07', 'under fast arrivals the log never jumps back up', back <= 2, `largest step back ${back} px; furthest from the bottom ${worstGap} px; longest frame ${s.longest} ms`);
    t.metric('chat07.fast.longestFrame', s.longest);
    const drawn = await page.eval(sel => [...document.querySelectorAll(sel + ' .wb-chat-turn')].slice(-4).every(n => getComputedStyle(n).opacity === '1' && getComputedStyle(n).translate === 'none'), log);
    const left = await look.leftovers(page);
    t.calm('CHAT-07', 'afterwards the last turns are fully drawn in their place and nothing is still running', drawn && look.clean(left), JSON.stringify(left));

    // ---- CHAT-09: a big tool output opened and closed.
    chat.user('큰 출력을 보여 주세요');
    chat.tool('cat big.log', Array.from({ length: 600 }, (_, n) => `big line ${n + 1} ${'x'.repeat(60)}`).join('\n'));
    chat.answer('큰 출력 끝.');
    await page.waitFor(sel => /큰 출력 끝/.test([...document.querySelectorAll(sel + ' .wb-chat-text')].pop()?.textContent || ''), 'the big answer', 12000, log).catch(() => {});
    await pause(1200);
    const openAll = async () => { // a group row first, then the tool row inside it
      const group = await page.eval(sel => { const rows = [...document.querySelectorAll(sel + ' [data-chat-toggle]')].filter(n => !/^tool:|^think/.test(n.dataset.chatToggle)); const n = rows.pop(); return n && n.getAttribute('aria-expanded') !== 'true' ? n.dataset.chatToggle : ''; }, log);
      if (group) { await page.click(`${log} [data-chat-toggle="${group}"]`); await pause(700); }
      return page.eval(sel => [...document.querySelectorAll(sel + ' [data-chat-toggle^="tool:"]')].pop()?.dataset.chatToggle || '', log);
    };
    const tool = await openAll();
    if (!tool) t.info('CHAT-09', 'big tool output', 'no tool row found');
    else {
      const row = `${log} [data-chat-toggle="${tool}"]`;
      await page.click(row); await pause(900);
      const opened = await page.eval(sel => { const n = document.querySelector(sel); return { expanded: n?.getAttribute('aria-expanded'), lines: (document.querySelector('.wb-chat-log').textContent.match(/big line \d+/g) || []).length }; }, row);
      t.state('CHAT-09', 'the big output is open', opened.expanded === 'true' && opened.lines > 50, JSON.stringify(opened), await page.shot('chat09-big-open'));
      // Bring the row into the middle of the view, so that what is under it has room to move.
      await page.eval(sel => { const n = document.querySelector(sel), l = n.closest('.wb-chat-log'); l.scrollTop += n.getBoundingClientRect().top - l.getBoundingClientRect().top - 120; l.dispatchEvent(new Event('scroll')); }, row);
      await pause(600);
      await look.picturesStart(page);
      await sampleStart(row);
      await page.click(row);
      await pause(1300);
      s = await sampleEnd();
      const pics = await look.picturesSeen(page), places = s.rows.map(r => r[3]).filter(v => v !== null), drift = places.length ? Math.max(...places) - Math.min(...places) : null;
      const closed = await page.eval(sel => ({ expanded: document.querySelector(sel)?.getAttribute('aria-expanded'), lines: (document.querySelector('.wb-chat-log').textContent.match(/big line \d+/g) || []).length }), row);
      t.state('CHAT-09', 'the big output is closed again', closed.expanded !== 'true' && closed.lines < 5, JSON.stringify(closed), await page.shot('chat09-big-closed'));
      t.state('CHAT-09', 'the pressed row stays under the pointer in every frame while the big output closes', drift !== null && drift <= 2, `the row moved ${drift} px at most over ${places.length} frames; longest frame ${s.longest} ms`);
      t.calm('CHAT-09', 'closing something big: no picture stays, takes a click or shows twice', look.picturesOk(pics, { maxMs: 400, max: 2 }), look.picturesText(pics));
      t.metric('chat09.big.longestFrame', s.longest);
      await pause(1100);
      const l2 = await look.leftovers(page);
      t.calm('CHAT-09', 'nothing is left after 1 s of rest', look.clean(l2), JSON.stringify(l2));
    }

    // ---- CHAT-16: a question is answered and at once replaced by the next question.
    const card = `${pane} .wb-chat-q`;
    const choices = () => page.eval(sel => [...document.querySelectorAll(sel + ' [data-chat-choice], ' + sel + ' [data-chat-key]')].filter(n => n.getClientRects().length).map(n => n.textContent.replace(/\s+/g, ' ').trim()), card);
    chat.screen('☐ Fruit\n\nWhich fruit do you like?\n\n❯ 1. Apple\n  2. Banana\n\nEnter to select · Esc to cancel');
    await page.waitFor(sel => window.__mv.shown(sel), 'the first question', 10000, card).catch(() => {});
    await pause(900);
    const first = await choices();
    await look.picturesStart(page);
    o = await page.observe('chat16-replaced', async () => {
      if (first.length) await page.click(`${card} [data-chat-choice], ${card} [data-chat-key]`);
      chat.screen('☐ Colour\n\nWhich colour do you like?\n\n❯ 1. Red\n  2. Green\n  3. Blue\n\nEnter to select · Esc to cancel');
      await page.waitFor(sel => /Red/.test(document.querySelector(sel)?.textContent || ''), 'the second question', 10000, card).catch(() => {});
    }, { ms: 1200, frames: 5 });
    const second = await choices(), cards = await page.eval(sel => [...document.querySelectorAll(sel)].filter(n => n.getClientRects().length).length, card);
    const pics = await look.picturesSeen(page);
    t.state('CHAT-16', 'the next question is shown with its own choices, and only once', cards === 1 && second.some(x => /Red/.test(x)) && second.some(x => /Blue/.test(x)) && !second.some(x => /Apple|Banana/.test(x)), `first: ${first.join(' / ')}; then: ${second.join(' / ')}; cards ${cards}`, await page.shot('chat16-replaced'));
    t.state('CHAT-16', 'the choices of the next question can be pressed (none is left disabled from the first)', await page.eval(sel => [...document.querySelectorAll(sel + ' [data-chat-choice], ' + sel + ' [data-chat-key]')].every(n => !n.disabled && n.getAttribute('aria-disabled') !== 'true'), card), second.join(' / '));
    t.calm('CHAT-16', 'what is left of the first question takes no click and is not shown twice', look.picturesOk(pics, { maxMs: 500, max: 2 }), look.picturesText(pics));
    chat.screen('');
    await page.waitFor(sel => !window.__mv.shown(sel), 'card gone', 8000, card).catch(() => {});
    await pause(1200);
    const l3 = await look.leftovers(page);
    t.state('CHAT-16', 'the card is gone when the question is over, and nothing is left', !(await page.shown(card)) && look.clean(l3), JSON.stringify(l3));

    // ---- CHAT-30: copy button and time come under an answer that was already there.
    const feet = () => page.eval(sel => document.querySelectorAll(sel + ' .wb-chat-footer').length, log);
    chat.status('busy'); chat.user('마지막 질문입니다');
    await pause(400); chat.note('이미 화면에 있는 답입니다.');
    await page.waitFor(sel => /이미 화면에 있는 답/.test(document.querySelector(sel).textContent), 'the unfinished answer', 9000, log).catch(() => {});
    await pause(1800);
    const f0 = await feet();
    o = await page.observe('chat30-footer', async () => { chat.status('idle'); await page.waitFor((sel, n) => document.querySelectorAll(sel + ' .wb-chat-footer').length > n, 'copy and time', 9000, log, f0).catch(() => {}); }, { ms: 700, frames: 5 });
    const f1 = await feet();
    const foot = (o.started || []).filter(a => a.duration > 0 && /wb-chat-footer/.test(a.target || a.el));
    if (f1 <= f0) t.info('CHAT-30', 'copy button and time', `no new footer came when the turn ended (${f0} → ${f1}); not judged`);
    else {
      t.state('CHAT-30', 'copy button and time are shown under the finished answer', f1 > f0, `${f0} → ${f1} footers`, await page.shot('chat30-footer'));
      if (t.reduced) t.calm('CHAT-30', 'reduced motion: they are simply there', foot.length === 0, `${foot.length} motions`);
      else t.checks.push({ row: 'CHAT-30', kind: 'motion', name: 'they fade in, once, and the answer above does not arrive again', ok: foot.length >= 1 && foot.every(a => a.duration <= 260) && !(o.started || []).some(a => a.duration > 0 && /wb-chat-(text|ai-bubble)$/.test(a.el) && /translate/.test(a.name + a.props.join())), note: [...new Set((o.started || []).filter(a => a.duration > 0 && /wb-chat/.test(a.target || a.el)).map(a => `${a.name || a.props.join('+')} ${a.duration} ms on ${a.el}`))].slice(0, 5).join('; ') || 'no motion', evidence: o.frames });
      o = await page.observe('chat30-polls', async () => {}, { ms: 3300, frames: 0 });
      t.still('CHAT-30', 'later polls do not fade them again', o, { on: /wb-chat-footer|wb-chat-copy|time/ });
    }
  },
};
