'use strict';
// Numbers to compare between the base commit and the result: idle animation
// work, long frames, terminal output, typing response, sidebar redraw cost with
// many terminals, and a long conversation that is redrawn every second.
// Run it alone (--only perf --jobs 1) on a quiet machine, base and result one
// after the other; the load average is stored with the result.
const os = require('os');
const { startFakeClaude } = require('../lib/chat');
const stat = list => { const s = list.slice().sort((a, b) => a - b); const q = p => s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))] * 10) / 10 : null; return { n: s.length, median: q(0.5), p95: q(0.95), max: s.length ? Math.round(s[s.length - 1] * 10) / 10 : null }; };
module.exports = {
  name: 'perf',
  variants: ['dark'],
  timeoutSec: 420,
  rows: [],
  async run({ app, page, ws, t, pause }) {
    t.metric('load.start', os.loadavg().map(n => +n.toFixed(2)));
    const perf = async () => Object.fromEntries((await page.cdp('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
    await page.cdp('Performance.enable');
    const delta = (a, b) => ({ layouts: b.LayoutCount - a.LayoutCount, styleRecalcs: b.RecalcStyleCount - a.RecalcStyleCount, scriptMs: Math.round((b.ScriptDuration - a.ScriptDuration) * 1000), layoutMs: Math.round((b.LayoutDuration - a.LayoutDuration) * 1000), styleMs: Math.round((b.RecalcStyleDuration - a.RecalcStyleDuration) * 1000), taskMs: Math.round((b.TaskDuration - a.TaskDuration) * 1000) });
    const frames = rec => ({ ...rec.frames, runningAnimationsMax: rec.runningMax, runningAnimationsEnd: rec.runningEnd });
    const quiet = async (name, ms) => { const a = await perf(); const o = await page.observe(name, async () => {}, { ms, frames: 0, settle: 0 }); const b = await perf(); return { seconds: ms / 1000, ...delta(a, b), frames: frames(o.rec), finiteMotionsStarted: o.started.filter(x => x.duration > 0).length }; };

    // 1. Idle with two shells.
    const first = await ws.activeId();
    await page.waitFor(i => window.__mv.text(i).trim().length > 0, 'prompt', 20000, first);
    const second = await ws.newShell();
    await pause(2500);
    t.metric('idle.twoShells.5s', await quiet('idle', 5000));

    // 2. Typing response: one character at a time, time until it is on the terminal's screen.
    const typing = await page.eval(async id => {
      const out = [];
      for (let i = 0; i < 40; i++) {
        const ch = 'abcdefghij'[i % 10], want = (window.__mv.text(id).match(/[a-j]+$/m) || [''])[0].length + 1;
        const t0 = performance.now();
        await window.__mv.write(id, ch);
        await new Promise(resolve => { const tick = () => { const now = (window.__mv.text(id).trimEnd().match(/[a-j]+$/) || [''])[0].length; if (now >= want || performance.now() - t0 > 1000) resolve(); else requestAnimationFrame(tick); }; tick(); });
        out.push(performance.now() - t0);
        await new Promise(r => setTimeout(r, 40));
      }
      return out;
    }, second);
    t.metric('typing.echoMs', stat(typing));
    await ws.typeInto(second, '\u0015');

    // 3. Terminal output: 20 000 lines.
    {
      const a = await perf();
      const o = await page.observe('output', async () => { await ws.typeInto(second, 'seq 1 20000; echo done-$((40+2))\r'); await page.waitFor(i => window.__mv.text(i).includes('done-42'), 'output end', 30000, second); }, { ms: 300, frames: 0, settle: 0 });
      const b = await perf();
      t.metric('output.seq20000', { tookMs: o.tookMs, ...delta(a, b), frames: frames(o.rec) });
    }

    // 4. Sidebar redraw cost with many terminals: 6 projects, 24 terminals.
    for (let p = 0; p < 5; p++) {
      app.nextFolder(`proj-${p}`);
      await page.click('[data-action="workspace"]');
      await page.waitFor(n => window.WhiteboxWorkspace.getState().spaces.length === n && window.WhiteboxWorkspace.getState().spaces[n - 1].tabs.length === 1, 'project', 30000, p + 2);
      for (let k = 0; k < 3; k++) { await page.eval('window.WhiteboxWorkspace.createTerminal().then(() => true)'); await pause(350); }
    }
    await page.waitFor(() => window.WhiteboxWorkspace.getState().sessions.length >= 22, 'many terminals', 60000).catch(() => {});
    await pause(3000);
    t.metric('sidebar.terminals', (await ws.state()).sessions.length);
    const toggles = await page.eval(async () => {
      const sync = [], frame = [];
      for (let i = 0; i < 20; i++) {
        const b = document.querySelectorAll('#wbSpaces [data-toggle-project]')[i % 3];
        const t0 = performance.now(); b.click(); sync.push(performance.now() - t0);
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => { frame.push(performance.now() - t0); r(); })));
        await new Promise(r => setTimeout(r, 300));
      }
      return { sync, frame };
    });
    t.metric('sidebar.toggleProject.syncMs', stat(toggles.sync));
    t.metric('sidebar.toggleProject.toSecondFrameMs', stat(toggles.frame));
    await page.eval(() => document.querySelector('#wbProjectSearch').focus());
    {
      const a = await perf();
      const o = await page.observe('search-typing', async () => { for (const ch of 'proj-3') { await page.type(ch); await pause(60); } }, { ms: 900, frames: 0, settle: 0 });
      t.metric('sidebar.searchTyping', { ...delta(a, await perf()), frames: frames(o.rec) });
      await page.eval(() => { const i = document.querySelector('#wbProjectSearch'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); });
    }
    t.metric('idle.manyTerminals.5s', await quiet('idle-many', 5000));

    // 5. A long conversation: 150 turns, redrawn every second while "working", then rows streaming in.
    const chatId = (await ws.state()).spaces[0].tabs[0].activePane || first;
    await page.eval(i => window.WhiteboxWorkspace.selectPane(i), first);
    await page.click(`#wbSpaces [data-space="${(await ws.state()).spaces[0].id}"]`).catch(() => {});
    await pause(800);
    const chat = await startFakeClaude({ app, page, ws, terminalId: first, turns: 150, longEvery: 5 });
    const pane = `#wbCanvas .wb-pane[data-terminal-id="${first}"]`;
    {
      const o = await page.observe('chat-open-long', async () => { await page.click(`[data-chat-terminal="${first}"]`); await page.waitFor(s => document.querySelectorAll(s + ' .wb-chat-turn').length > 10, 'long conversation', 20000, pane); }, { ms: 2500, frames: 0, settle: 0 });
      t.metric('chat.openLong', { turnsShown: await page.eval(s => document.querySelectorAll(s + ' .wb-chat-turn').length, pane), tookMs: o.tookMs, frames: frames(o.rec) });
    }
    await pause(1500);
    chat.status('busy'); chat.user('긴 대화에서 작업 시작');
    await page.waitFor(s => Boolean(document.querySelector(s + ' .wb-chat-working')), 'working line', 10000, pane);
    { const a = await perf(); const o = await page.observe('chat-working-long', async () => {}, { ms: 8000, frames: 0, settle: 0 }); t.metric('chat.long.working.8s', { ...delta(a, await perf()), frames: frames(o.rec), finiteMotionsStarted: o.started.filter(x => x.duration > 0).length }); }
    {
      const a = await perf();
      const o = await page.observe('chat-stream-long', async () => { for (let i = 0; i < 16; i++) { if (i % 4 === 3) chat.tool(`echo ${i}`, `out ${i}`); else chat.note(`스트리밍 메모 ${i}: ${'가나다라마바사 '.repeat(12)}`); await pause(450); } }, { ms: 9000, frames: 0, settle: 0 });
      t.metric('chat.long.streaming.9s', { ...delta(a, await perf()), frames: frames(o.rec), finiteMotionsStarted: o.started.filter(x => x.duration > 0).length });
    }
    // Typing in the chat box while rows stream in: time from a key to the box showing it.
    await page.eval(s => document.querySelector(s + ' .wb-chat-composer textarea').focus(), pane);
    const keyTimes = [];
    const stream = (async () => { for (let i = 0; i < 8; i++) { chat.note(`입력 중 스트리밍 ${i}: ${'가나다라 '.repeat(20)}`); await pause(400); } })();
    for (let i = 0; i < 30; i++) {
      const t0 = Date.now();
      await page.type('k');
      await page.eval((s, n) => new Promise(resolve => { const tick = () => document.querySelector(s + ' .wb-chat-composer textarea').value.length >= n ? requestAnimationFrame(() => resolve()) : requestAnimationFrame(tick); tick(); }), pane, i + 1);
      keyTimes.push(Date.now() - t0);
      await pause(70);
    }
    await stream;
    t.metric('chat.long.typingWhileStreaming.keyToPaintMs', stat(keyTimes));
    chat.answer('끝'); chat.status('idle');
    await pause(2500);
    t.metric('idle.longChatOpen.5s', await quiet('idle-chat', 5000));
    t.metric('load.end', os.loadavg().map(n => +n.toFixed(2)));
    void chatId;
  },
};
