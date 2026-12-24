'use strict';
// Resting looks of the rows whose CSS changed in round 2, to be compared
// between two commits with looks-diff.js: selected / hovered / disabled rows,
// groups (also the one a split just made, SIDE-07), counts, badges, the
// Settings menu, the "/" list, popup options, phone question buttons.
// Writes <run dir>/looks.json. Nothing is judged here except SIDE-07.
const fs = require('fs');
const path = require('path');
const fx = require('../lib/fixture');
const { capture } = require('../lib/looks');
const { startFakeClaude } = require('../lib/chat');
const { startStandIn } = require('../lib/phone-standin');
module.exports = {
  name: 'looks',
  rows: ['SIDE-07'],
  timeoutSec: 280,
  async run({ app, page, ws, t, pause }) {
    const states = [], notes = [];
    const main = (await app.control('windows')).find(w => /index\.html/.test(w.url));
    const snap = async (name, roots, opts) => { try { states.push(await capture(app, page, main.id, name, roots, opts)); } catch (error) { notes.push(`${name}: ${String(error.message || error).slice(0, 160)}`); } };
    const step = async (name, fn) => { try { await fn(); } catch (error) { notes.push(`${name}: ${String(error.message || error).slice(0, 200)}`); } };
    const SIDE = ['#wbSpaces', '#wbGroups', '.wb-sidebar'];
    const a = await ws.activeId();
    await page.waitFor(i => window.__mv.text(i).trim().length > 0, 'prompt', 20000, a);
    const b = await ws.newShell(), c = await ws.newShell();
    await page.eval(i => window.WhiteboxWorkspace.selectPane(i), a).catch(() => {});
    await page.moveTo(900, 4); await pause(900);
    await snap('sidebar-rest', SIDE);
    await snap('top-and-panes', ['#terminalWorkspace'], { skip: '.xterm, .wb-terminal-mount, .wb-chat-log, .wb-sidebar, #wbSpaces, #wbGroups' });
    const rect = sel => page.eval(s => window.__mv.rect(s), sel);
    await step('hover row', async () => { await page.hover(`#wbSpaces [data-instance="${b}"]`); await snap('sidebar-row-hovered', SIDE, { settle: 700 }); });
    await step('hover project', async () => { await page.hover('#wbSpaces .wb-space, #wbSpaces [data-toggle-project]'); await snap('sidebar-project-hovered', SIDE, { settle: 900 }); });
    await page.moveTo(900, 4);
    await step('pressed row', async () => { const r = await rect(`#wbSpaces [data-instance="${c}"]`); await page.moveTo(r.cx, r.cy); await pause(200); await page.press(r.cx, r.cy); await snap('sidebar-row-pressed', SIDE, { settle: 350 }); await page.release(r.cx, r.cy); await pause(400); await page.eval(i => window.WhiteboxWorkspace.selectPane(i), a); });
    await page.moveTo(900, 4);
    // Counts and badges: work pushed through the stubbed sync.
    await step('work', async () => {
      const ago = s => new Date(Date.now() - s * 1000).toISOString();
      await fx.work(app, { [b]: { state: 'working', background: { count: 2, items: [{ id: 'j1', label: 'npm run a', state: 'running', kind: 'command', startedAt: ago(65) }, { id: 'j2', label: 'watch', state: 'running', kind: 'monitor', startedAt: ago(65) }] } }, [c]: { state: 'idle', completed: true, unreadCompletionId: 'done-1' } });
      await pause(2600);
      await snap('sidebar-work-badges', SIDE);
      await fx.work(app, { [b]: { state: 'idle' }, [c]: { state: 'idle' } }); await pause(2200);
    });
    await app.control('ipcClear').catch(() => {}); await pause(1500); // the real answers again, or no chat and no new panel would come
    // Project closed (its count), search with a result.
    await step('closed', async () => { await page.click('#wbSpaces [data-toggle-project]'); await page.moveTo(900, 4); await snap('sidebar-project-closed', SIDE, { settle: 900 }); await page.click('#wbSpaces [data-toggle-project]'); await pause(700); });
    // A group made by a split (SIDE-07): another panel's terminal dragged beside the first.
    await step('born group', async () => {
      await page.click('[data-action="new-independent"]');
      await page.waitFor(n => window.WhiteboxWorkspace.getState().sessions.length > n && document.querySelectorAll('#wbSpaces [data-drag-terminal], .wb-sidebar [data-drag-terminal]').length > n, 'the other panel', 30000, 3);
      await pause(1500);
      const d = await ws.activeId();
      await page.click(`[data-instance="${a}"]`); await page.waitFor(i => Boolean(document.querySelector(`#wbCanvas .wb-pane[data-terminal-id="${i}"]`)), 'the first panel on screen', 8000, a); await pause(800);
      const pane = await rect(`#wbCanvas .wb-pane[data-terminal-id="${a}"]`);
      const dragging = () => page.eval(() => document.querySelector('#terminalWorkspace').classList.contains('is-dragging-terminal'));
      let row;
      for (let attempt = 0; attempt < 4; attempt++) {
        row = await rect(`[data-drag-terminal="${d}"]`);
        await page.moveTo(row.cx, row.cy); await pause(60); await page.press(row.cx, row.cy);
        for (let i = 1; i <= 6; i++) { await page.drag(row.cx + i * 12, row.cy - i * 6); await pause(30); }
        if (await dragging()) break;
        await page.release(row.cx + 72, row.cy - 36); await pause(300);
      }
      const tx = pane.x + pane.w * 0.85, ty = pane.y + pane.h * 0.5;
      for (let i = 0; i < 8; i++) { await page.drag(tx - 8 + i, ty); await pause(40); }
      await page.release(tx, ty);
      await page.waitFor(() => { const g = document.querySelector('#wbGroups'); return g && !g.hidden && document.querySelector('#wbGroups .wb-group-row'); }, 'the group', 8000);
      await page.moveTo(900, 4);
      await pause(350);
      const born = () => page.eval(() => { const row = document.querySelector('#wbGroups .wb-group-row'); if (!row) return null; const s = getComputedStyle(row), small = row.querySelector('.wb-group-copy small'), before = getComputedStyle(row, '::before'); const r = row.getBoundingClientRect(); return { born: row.classList.contains('is-born'), active: row.classList.contains('active'), animation: s.animationName, background: s.backgroundColor, before: before.content !== 'none' ? before.backgroundColor : 'none', count: small ? getComputedStyle(small).display : 'no element', countText: small ? small.textContent.trim() : '', text: row.textContent.replace(/\s+/g, ' ').trim().slice(0, 60), editing: Boolean(row.querySelector('input')), at: { x: Math.round(r.left + 4), y: Math.round(r.top + r.height / 2) }, beside: { x: Math.round(r.left + 4), y: Math.round(r.bottom + 14) } }; });
      const b1 = await born();
      const px = b1 ? (await app.control('pixels', { id: main.id, points: [b1.at, b1.beside] }))[0].px : null;
      const shot = await page.shot('side07-born');
      t.metric('side07.born', { ...b1, pixelRow: px && px[0], pixelBeside: px && px[1] });
      t.state('SIDE-07', 'a split made a group and its row is marked as new', Boolean(b1 && b1.born), JSON.stringify(b1), shot);
      if (b1) {
        const tinted = px && Math.max(...px[0].map((v, k) => Math.abs(v - px[1][k]))) >= 4;
        if (t.reduced) t.state('SIDE-07', 'reduced motion: the new group has its still highlight (its row is tinted against the sidebar beside it) and nothing animates', b1.animation === 'none' && tinted, `animation ${b1.animation}; row colour ${JSON.stringify(px && px[0])}, sidebar beside ${JSON.stringify(px && px[1])}; background ${b1.background}, ::before ${b1.before}`, shot);
        else t.checks.push({ row: 'SIDE-07', kind: 'motion', name: 'the new group shows its longer highlight', ok: b1.animation === 'wb-group-born', note: `animation ${b1.animation}; row colour now ${JSON.stringify(px && px[0])}, beside ${JSON.stringify(px && px[1])}`, evidence: [shot] });
        t.state('SIDE-07', 'while it is new, its count is not shown beside "그룹이 생겼어요"', b1.count === 'none' || b1.count === 'no element', `count display: ${b1.count} ("${b1.countText}"); row: ${b1.text}`);
      }
      await snap('group-just-made', ['#wbGroups'], { settle: 0 });
      await page.key('Escape').catch(() => {});
      await pause(3000);
      const b2 = await born();
      t.metric('side07.after', b2);
      t.state('SIDE-07', 'afterwards the group is an ordinary row again and shows its count', Boolean(b2) && !b2.born && b2.count !== 'none', JSON.stringify(b2), await page.shot('side07-after'));
      await snap('group-selected', ['#wbGroups'], { settle: 300 });
      await page.hover('#wbGroups .wb-group-row'); await snap('group-hovered', ['#wbGroups'], { settle: 700 });
      await page.moveTo(900, 4);
      await snap('sidebar-with-group', SIDE, { settle: 500 });
    });
    // Disabled rows and the foot of the sidebar are in sidebar-rest. Settings menu.
    await step('settings', async () => {
      await page.click('[data-action="settings"]'); await pause(900);
      await page.moveTo(4, 4);
      await snap('settings-first-section', ['#wbSettings']);
      const nav = await page.eval(() => { const list = [...document.querySelectorAll('#wbSettings nav button, #wbSettings [role="tab"]')].filter(n => n.getClientRects().length); list.forEach((n, i) => n.setAttribute('data-mv-nav', String(i))); return list.length; });
      if (nav > 1) { await page.hover('[data-mv-nav="1"]'); await snap('settings-menu-hovered', ['#wbSettings'], { settle: 700 }); await page.click('[data-mv-nav="1"]'); await page.moveTo(4, 4); await snap('settings-second-section', ['#wbSettings'], { settle: 900 }); await page.click('[data-mv-nav="0"]'); await pause(500); }
      await page.key('Escape'); await pause(600);
    });
    await step('trash', async () => { await page.click('[data-action="trash"]'); await page.moveTo(4, 4); await snap('trash-empty', ['#wbTrash, dialog[open]'], { settle: 900 }); await page.key('Escape'); await pause(600); });
    // The "/" list of the chat.
    await step('slash', async () => {
      await page.click(`[data-instance="${b}"]`); await page.waitFor(i => Boolean(document.querySelector(`#wbCanvas .wb-pane[data-terminal-id="${i}"]`)), 'its pane on screen', 8000, b); await pause(600);
      await startFakeClaude({ app, page, ws, terminalId: b, turns: 3 });
      const pane = `#wbCanvas .wb-pane[data-terminal-id="${b}"]`;
      await page.waitFor(i => { const n = document.querySelector(`[data-chat-terminal="${i}"]`); return n && !n.disabled; }, 'the chat switch', 15000, b).catch(() => {});
      await page.click(`[data-chat-terminal="${b}"]`);
      try { await page.waitFor(s => document.querySelectorAll(s + ' .wb-chat-turn').length >= 2, 'the conversation', 15000, pane); }
      catch (error) { throw new Error('no conversation: ' + JSON.stringify(await page.eval((i, p) => ({ panes: [...document.querySelectorAll('#wbCanvas .wb-pane')].map(n => n.dataset.terminalId === i ? 'b' : 'other'), buttons: [...document.querySelectorAll(`[data-chat-terminal="${i}"]`)].map(n => ({ disabled: n.disabled, pressed: n.getAttribute('aria-pressed'), shown: n.getClientRects().length > 0 })), chat: Boolean(document.querySelector(p + ' .wb-chat')), chatText: (document.querySelector(p + ' .wb-chat')?.textContent || '').slice(0, 80), term: window.__mv.text(i).slice(-120) }), b, pane))); }
      await page.moveTo(900, 4); await pause(900);
      await snap('chat-composer-rest', [`${pane} .wb-chat-composer`, `${pane} .wb-chat-usage`, `${pane} .wb-pane-head, ${pane} header`], { skip: '.xterm' });
      await page.eval(s => document.querySelector(s + ' .wb-chat-composer textarea').focus(), pane);
      await page.type('/'); await pause(700);
      await snap('chat-slash-list', [`${pane} .wb-chat-slash`], { skip: '.xterm' });
      await page.key('ArrowDown'); await snap('chat-slash-second-chosen', [`${pane} .wb-chat-slash`], { skip: '.xterm', settle: 600 });
      await page.key('Escape'); await pause(300);
    });
    // Popup options.
    await step('popup', async () => {
      const rt = JSON.parse(fs.readFileSync(path.join(app.userData, 'attention-hook-runtime.json'), 'utf8'));
      fetch(rt.url, { method: 'POST', headers: { 'content-type': 'application/json', 'X-Whitebox-Provider': 'claude' }, body: JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'AskUserQuestion', session_id: 'session-looks', tool_use_id: 'tool-looks', cwd: app.home, tool_input: { questions: [{ header: '과일', question: '어떤 과일을 좋아하세요?', multiSelect: false, options: [{ label: '사과', description: '빨간 과일' }, { label: '바나나', description: '노란 과일' }] }, { header: '색', question: '어떤 색이 좋아요?', multiSelect: true, options: [{ label: '파랑', description: '하늘 색' }, { label: '초록', description: '숲 색' }] }] } }) }).catch(() => {});
      const pop = await app.attach(url => /attention-popup/.test(url), 'the popup', 'popup');
      await pause(1200);
      const win = (await app.control('windows')).find(w => /attention-popup/.test(w.url));
      const psnap = async (name, settle = 500) => { try { await pop.moveTo(2, 2); states.push(await capture(app, pop, win.id, name, ['body'], { skip: '', settle })); } catch (error) { notes.push(`${name}: ${String(error.message || error).slice(0, 160)}`); } };
      await psnap('popup-rest');
      await pop.mouseClick('.popup-question:not([hidden]) .popup-option:nth-child(2)'); await psnap('popup-one-picked', 700);
      await pop.hover('.popup-question:not([hidden]) .popup-option:nth-child(1)'); await pause(500);
      try { states.push(await capture(app, pop, win.id, 'popup-option-hovered', ['body'], { skip: '', settle: 300 })); } catch (error) { notes.push(String(error.message)); }
      await pop.click('.question-next'); await psnap('popup-second-page', 800);
      await pop.mouseClick('.popup-question:not([hidden]) .popup-option:nth-child(1)'); await pop.mouseClick('.popup-question:not([hidden]) .popup-option:nth-child(2)'); await psnap('popup-several-picked', 700);
      await pop.click('.question-deny').catch(() => {}); await pause(600);
    });
    // Phone question buttons (the emulated phone screen is not captured: computed values only).
    await step('phone', async () => {
      const pc = await startStandIn(app.checkout);
      try {
        pc.state.panels = [{ id: 'p1', projectId: 'pr1', project: 'My project', panel: '패널 1', terminals: [{ id: 's1', title: 'claude', provider: 'claude', state: 'idle' }, { id: 's2', title: 'codex', provider: 'codex', state: 'working' }] }];
        const m = pc.message;
        pc.state.chat = { ...pc.state.chat, messages: [m('u1', 'user', '파일을 정리해 주세요'), m('a1', 'assistant', '정리했습니다.')] };
        await app.control('openPage', { url: pc.url + '/', width: 390, height: 844 });
        const phone = await app.attach(url => url.startsWith(pc.url), 'the phone page', 'phone', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
        await phone.waitFor(() => Boolean(document.querySelector('#panels [data-surface]')), 'the list', 30000);
        const hsnap = async (name, roots, settle = 600) => { try { states.push(await capture(app, phone, null, name, roots, { skip: '', pixels: false, settle })); } catch (error) { notes.push(`${name}: ${String(error.message || error).slice(0, 160)}`); } };
        await pause(900);
        await hsnap('phone-list', ['body']);
        await phone.click('#panels [data-surface="s1"]');
        await phone.waitFor(() => document.querySelectorAll('#log .wb-chat-turn').length >= 1, 'the conversation', 15000);
        await pause(1800);
        await hsnap('phone-chat-rest', ['body']);
        pc.bump({ state: 'waiting', question: '파일 3개를 지울까요?', prompt: { fingerprint: 'a|b', multi: false, choices: [{ id: '1', label: '예' }, { id: '2', label: '아니오' }] } });
        await phone.waitFor(() => !document.querySelector('#question').hidden, 'the question', 7000);
        await hsnap('phone-question-choices', ['#question'], 900);
        pc.bump({ state: 'waiting', question: '', prompt: null, held: { key: 'held-looks', questions: [{ question: '어떤 과일을 좋아하세요?', header: '과일', multiSelect: false, options: [{ label: '사과', description: '빨간' }, { label: '바나나', description: '노란' }] }, { question: '어떤 색이 좋아요?', header: '색', multiSelect: true, options: [{ label: '파랑', description: '' }, { label: '초록', description: '' }] }] } });
        await phone.waitFor(() => document.querySelectorAll('#question .held [data-held-q]').length >= 4, 'the held question', 7000);
        await hsnap('phone-held-rest', ['#question'], 900);
        await phone.click('#question .held [data-held-q="0"][data-held-label="바나나"]'); await phone.click('#question .held [data-held-q="1"][data-held-label="파랑"]');
        await hsnap('phone-held-picked', ['#question'], 900);
        await phone.eval(() => { const n = document.querySelector('#text'); n.focus(); });
        pc.bump({ state: 'idle', held: null }); await pause(2200);
        await phone.type('/'); await hsnap('phone-slash-list', ['#slash'], 900);
      } finally { await pc.close().catch(() => {}); }
    });
    const file = path.join(path.dirname(app.home), 'looks.json');
    fs.writeFileSync(file, JSON.stringify({ sha: app.sha, states, notes }));
    t.info('SIDE-07', 'resting looks written', `${states.length} states, ${states.reduce((n, s) => n + s.items.length, 0)} elements; ${notes.length} steps not reached: ${notes.join(' | ').slice(0, 500)}`, file);
  },
};
