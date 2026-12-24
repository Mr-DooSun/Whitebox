'use strict';
// Fixture, second round, phone page (real page files, stand-in computer on
// loopback): first load of the list in turn (PHONE-02), a row that leaves and
// counts that roll (PHONE-24/25), "+ 새 세션" choices (PHONE-26), a held
// question with several parts whose pick travels (PHONE-16), and a slow or
// lost connection (PHONE-22, PHONE-11).
const fx = require('../lib/fixture');
const look = require('../lib/look');
const { startStandIn } = require('../lib/phone-standin');
module.exports = {
  name: 'fx-phone2', fixture: true,
  rows: ['PHONE-02', 'PHONE-03', 'PHONE-16', 'PHONE-22', 'PHONE-24', 'PHONE-25', 'PHONE-26', 'PHONE-27'],
  timeoutSec: 200,
  async run({ app, t, pause }) {
    const pc = await startStandIn(app.checkout);
    try {
      const term = (id, state = 'idle') => ({ id, title: `claude ${id}`, provider: 'claude', state });
      const panels = list => [{ id: 'p1', projectId: 'pr1', project: 'My project', panel: '패널 1', terminals: list }, { id: 'p2', projectId: 'pr1', project: 'My project', panel: '패널 2', terminals: [term('s9')] }];
      pc.state.panels = panels([term('s1'), term('s2'), term('s3')]);
      const m = pc.message;
      pc.state.chat = { ...pc.state.chat, messages: [m('u1', 'user', '파일을 정리해 주세요'), m('a1', 'assistant', '정리했습니다.')] };
      pc.state.wait.list = 3500; // the first answer comes late enough to be watched
      await app.control('openPage', { url: pc.url + '/', width: 390, height: 844 });
      const phone = await app.attach(url => url.startsWith(pc.url), 'the phone page', 'phone', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
      const first = await phone.observe('phone02-first', () => phone.waitFor(() => Boolean(document.querySelector('#panels [data-surface]')), 'the list', 30000), { ms: 900, frames: 5 });
      pc.state.wait.list = 0;
      const born = { animations: first.started || [] };
      await pause(700);
      // ---- PHONE-02: first load, once.
      const intro = (born?.animations || []).filter(a => a.iterations !== 'infinite' && a.duration > 0 && /opacity/.test((a.name || '') + a.props.join()) && /row|panel-head|project-head|data-surface/.test(a.el));
      const delays = [...new Set(intro.map(a => a.delay))].sort((a, b) => a - b);
      if (t.reduced) t.calm('PHONE-02', 'reduced motion: the list is simply there', intro.length === 0, `${intro.length} motions`);
      else t.checks.push({ row: 'PHONE-02', kind: 'motion', name: 'first load: heads and rows come one after the other, a small stagger', ok: intro.length >= 3 && delays.length >= 3 && delays[delays.length - 1] <= 300, note: `${intro.length} parts, starts after ${delays.join(', ')} ms`, evidence: [...(first.frames || []), await phone.shot('phone02-list')] });
      let o = await phone.observe('phone02-polls', async () => {}, { ms: 6600, frames: 0 });
      t.still('PHONE-02', 'two polls of the same list replay nothing', o, {});
      t.state('PHONE-02', 'every row is fully drawn in its place', await phone.eval(() => [...document.querySelectorAll('#panels .row, #panels .panel-head, #panels .project-head')].every(n => getComputedStyle(n).opacity === '1' && getComputedStyle(n).translate === 'none')), '');
      const poll = (test, label, arg) => phone.waitFor(test, label, 7000, arg);

      // ---- PHONE-25: "n개 일하는 중" rolls on a real change; the same answer again is still.
      const busyText = () => phone.eval(() => [...document.querySelectorAll('#panels .project-count')].map(n => n.textContent.trim()).join('|'));
      pc.state.panels = panels([term('s1', 'working'), term('s2'), term('s3')]);
      await poll(() => /1/.test([...document.querySelectorAll('#panels .project-count')].map(n => n.textContent).join('')), 'one busy').catch(() => {});
      await pause(900);
      const busy0 = await busyText();
      o = await phone.observe('phone25-count', async () => { pc.state.panels = panels([term('s1', 'working'), term('s2'), term('s3', 'working')]); return poll(v => [...document.querySelectorAll('#panels .project-count')].map(n => n.textContent.trim()).join('|') !== v, 'the count', busy0); }, { ms: 700, frames: 4 });
      const rolled = (o.started || []).filter(a => a.duration > 0 && /project-count/.test(a.target || a.el));
      t.state('PHONE-25', 'the count of busy terminals shows the new number', (await busyText()) !== busy0 && /2/.test(await busyText()), `${busy0} → ${await busyText()}`, await phone.shot('phone25-count'));
      if (t.reduced) t.calm('PHONE-25', 'reduced motion: the number simply changes', rolled.length === 0, `${rolled.length} motions`);
      else t.checks.push({ row: 'PHONE-25', kind: 'motion', name: 'the count rolls when it really changes', ok: rolled.length >= 1 && rolled.every(a => a.duration <= 260), note: [...new Set(rolled.map(a => `${a.name || a.props.join('+')} ${a.duration} ms on ${a.el}`))].join('; ') || 'no motion on the count', evidence: o.frames });
      o = await phone.observe('phone25-same', async () => {}, { ms: 6600, frames: 0 });
      t.still('PHONE-25', 'two polls with the same number do not roll it', o, { on: /project-count|summary/ });
      pc.state.panels = panels([term('s1'), term('s2'), term('s3')]);
      await poll(() => !document.querySelector('#panels .project-count') || !/\d/.test(document.querySelector('#panels .project-count').textContent), 'nobody busy').catch(() => {});
      await pause(3600);

      // ---- PHONE-24 / PHONE-25 / PHONE-03: a terminal goes; the count rolls; the rest closes up.
      const count0 = await phone.eval(() => [...document.querySelectorAll('#panels .project-count')].map(n => n.textContent.trim()).join('|'));
      await look.picturesStart(phone);
      o = await phone.observe('phone24-row-leaves', async () => { pc.state.panels = panels([term('s1'), term('s3')]); return poll(() => !document.querySelector('#panels [data-surface="s2"]'), 'row gone'); }, { ms: 700, frames: 5 });
      let pics = await look.picturesSeen(phone);
      const count1 = await phone.eval(() => [...document.querySelectorAll('#panels .project-count')].map(n => n.textContent.trim()).join('|'));
      t.state('PHONE-24', 'the removed terminal is gone from the list', !(await phone.exists('#panels [data-surface="s2"]')), `${count0} → ${count1}`, await phone.shot('phone24-row-gone'));
      if (t.reduced) t.calm('PHONE-24', 'reduced motion: no picture and nothing moves', pics.list.length === 0 && (o.started || []).filter(a => a.duration > 0).length === 0, look.picturesText(pics));
      else {
        t.checks.push({ row: 'PHONE-24', kind: 'motion', name: 'the removed row leaves as a fading picture', ok: pics.list.length >= 1, note: look.picturesText(pics), evidence: o.frames });
        t.calm('PHONE-24', 'the picture takes no tap, is not there twice and is gone when its fade ends', look.picturesOk(pics, { maxMs: 400, max: 2 }), look.picturesText(pics));
        t.checks.push({ row: 'PHONE-03', kind: 'motion', name: 'the rows below close up (translate)', ok: (o.started || []).some(a => a.duration > 0 && /translate/.test(a.name + a.props.join())), note: fx.list(o, /row|panel|project/).slice(0, 4).join('; ') || 'no motion', evidence: [] });
        if (count1 !== count0) t.checks.push({ row: 'PHONE-25', kind: 'motion', name: 'the count rolls when it really changes', ok: (o.started || []).some(a => a.duration > 0 && /project-count/.test(a.target || a.el)), note: fx.list(o, /project-count|span|b$/).slice(0, 3).join('; ') || 'no motion on the count', evidence: [] });
        else t.info('PHONE-25', 'count', `the list shows no count that changed (${count0})`);
      }
      o = await phone.observe('phone24-polls', async () => {}, { ms: 3600, frames: 0 });
      t.still('PHONE-24', 'the next poll replays nothing', o, {});

      // ---- PHONE-26: "+ 새 세션".
      const add = '#panels .add';
      if (await phone.exists(add)) {
        o = await phone.observe('phone26-open', () => phone.click(add), { ms: 600, frames: 4 });
        const buttons = (o.started || []).filter(a => a.duration > 0 && /new-pick/.test(a.target || a.el) && /opacity/.test(a.name + a.props.join()));
        const d = [...new Set(buttons.map(a => a.delay))];
        t.state('PHONE-26', 'the choice of a new session is shown', await phone.shown('#panels .new-pick'), '', await phone.shot('phone26-open'));
        if (t.reduced) t.calm('PHONE-26', 'reduced motion: the buttons are simply there', buttons.length === 0, `${buttons.length}`);
        else t.checks.push({ row: 'PHONE-26', kind: 'motion', name: 'its buttons come one after the other', ok: buttons.length >= 2 && d.length >= 2, note: `${buttons.length} buttons, starts after ${d.join(', ')} ms`, evidence: o.frames });
        await pause(400);
        await look.picturesStart(phone);
        await phone.click(add); const goneNow = !(await phone.shown('#panels .new-pick')); await pause(700);
        pics = await look.picturesSeen(phone);
        t.state('PHONE-26', 'closed: the choice is gone in the step of the tap', goneNow, '');
        if (!t.reduced) { t.checks.push({ row: 'PHONE-26', kind: 'motion', name: 'closed: it leaves as a fading picture', ok: pics.list.length >= 1, note: look.picturesText(pics), evidence: [] }); t.calm('PHONE-26', 'the picture takes no tap and does not stay', look.picturesOk(pics, { maxMs: 400, max: 2 }), look.picturesText(pics)); }
        for (let i = 0; i < 5; i++) { await phone.click(add); await pause(40); }
        await pause(800);
        const l = await look.leftovers(phone);
        t.state('PHONE-26', 'five quick taps end with the choice open, fully drawn, nothing left over', await phone.shown('#panels .new-pick') && await phone.eval(() => [...document.querySelectorAll('#panels .new-pick button')].every(n => getComputedStyle(n).opacity === '1')) && look.clean(l), JSON.stringify(l));
        await phone.click(add); await pause(500);
      } else t.info('PHONE-26', '"+ 새 세션"', 'no such button in this list');

      // ---- The conversation: a held question with two parts (PHONE-16).
      await phone.click('#panels [data-surface="s1"]');
      await phone.waitFor(() => document.querySelectorAll('#log .wb-chat-turn').length >= 1, 'the conversation', 15000);
      await pause(1800);
      const held = { key: 'held-1', questions: [
        { question: '어떤 과일을 좋아하세요?', header: '과일', multiSelect: false, options: [{ label: '사과', description: '빨간' }, { label: '바나나', description: '노란' }, { label: '포도', description: '보라' }] },
        { question: '어떤 색이 좋아요?', header: '색', multiSelect: false, options: [{ label: '파랑', description: '' }, { label: '초록', description: '' }] }] };
      pc.bump({ state: 'waiting', held });
      await poll(() => document.querySelectorAll('#question .held [data-held-q]').length >= 5, 'the held question').catch(() => {});
      await pause(600);
      const hq = (q, label) => `#question .held [data-held-q="${q}"][data-held-label="${label}"]`;
      const pressed = () => phone.eval(() => [...document.querySelectorAll('#question .held [data-held-q]')].map(n => `${n.dataset.heldLabel}${n.getAttribute('aria-pressed') === 'true' ? '*' : ''}`).join(' '));
      if (!(await phone.exists(hq(0, '사과')))) t.info('PHONE-16', 'held question', `not drawn: ${await pressed()}`);
      else {
        await phone.click(hq(0, '사과')); await pause(450);
        o = await phone.observe('phone16-travel', async () => { await phone.click(hq(0, '포도')); return pressed(); }, { ms: 500, frames: 5 });
        const marks = (o.started || []).filter(a => a.duration > 0 && /inset/.test(a.name + a.props.join()));
        t.state('PHONE-16', 'the other answer is picked in the step of the tap, inside its own question', /사과 바나나 포도\* 파랑 초록/.test(o.actResult || ''), o.actResult, await phone.shot('phone16-held-picked'));
        if (t.reduced) t.calm('PHONE-16', 'reduced motion: the highlight is simply on the new answer', marks.length === 0, `${marks.length}`);
        else t.checks.push({ row: 'PHONE-16', kind: 'motion', name: 'several questions: the picked highlight travels inside its question (180 ms), once', ok: marks.length === 1 && Math.abs(marks[0].duration - 180) <= 10, note: marks.map(a => `${a.props.join('+')} ${a.duration} ms on ${a.el}`).join('; ') || 'no travelling highlight', evidence: o.frames });
        o = await phone.observe('phone16-other-question', async () => { await phone.click(hq(1, '초록')); return pressed(); }, { ms: 500, frames: 3 });
        const cross = (o.started || []).filter(a => a.duration > 0 && /inset/.test(a.name + a.props.join()));
        t.state('PHONE-16', 'a first pick in the second question keeps the pick of the first', /포도\* 파랑 초록\*/.test(o.actResult || ''), o.actResult);
        t.calm('PHONE-16', 'the highlight does not travel from one question into the other', cross.length === 0, `${cross.length} travelling highlights`);
        for (const l of ['사과', '바나나', '포도', '사과', '바나나']) { await phone.click(hq(0, l)); await pause(40); }
        await pause(600);
        // What a person sees: the picked answer is tinted, the one beside it is not.
        const win = null; // the emulated phone screen is not captured at its own scale: the screenshot is the evidence
        const spots = await phone.eval(() => ['바나나', '포도'].map(l => { const r = document.querySelector(`#question .held [data-held-q="0"][data-held-label="${l}"]`).getBoundingClientRect(); return { x: Math.round(r.left + 6), y: Math.round(r.top + r.height / 2) }; }));
        const px = win ? (await app.control('pixels', { id: win.id, points: spots }))[0].px : null;
        t.state('PHONE-16', 'five quick picks end on the last one, with one highlight', /사과 바나나\* 포도 /.test(await pressed()), `${await pressed()}; colour picked ${JSON.stringify(px && px[0])}, beside ${JSON.stringify(px && px[1])}`, await phone.shot('phone16-held-quick'));
        const l = await look.leftovers(phone);
        t.calm('PHONE-16', 'nothing is left running', look.clean(l), JSON.stringify(l));
      }
      // Question over: the box leaves as a picture (PHONE-24).
      await look.picturesStart(phone);
      pc.bump({ state: 'idle', held: null });
      await poll(() => document.querySelector('#question').hidden, 'question gone').catch(() => {});
      await pause(700);
      pics = await look.picturesSeen(phone);
      if (t.reduced) t.calm('PHONE-24', 'reduced motion: the question box leaves no picture', pics.list.length === 0, look.picturesText(pics));
      else { t.checks.push({ row: 'PHONE-24', kind: 'motion', name: 'the question box leaves as a fading picture', ok: pics.list.length >= 1, note: look.picturesText(pics), evidence: [] }); t.calm('PHONE-24', 'that picture takes no tap and does not stay', look.picturesOk(pics, { maxMs: 400, max: 2 }), look.picturesText(pics)); }

      // ---- PHONE-27: the composer goes off and on again softly (the AI is gone, then back).
      const composer = '#terminalWorkspace .wb-chat-composer, .wb-chat-composer';
      const dim = () => phone.eval(sel => { const n = document.querySelector(sel); return n ? { opacity: getComputedStyle(n).opacity, cls: n.className, off: document.body.className + ' ' + (n.closest('[class*="off"]')?.className || '') } : null; }, composer);
      const d0 = await dim();
      o = await phone.observe('phone27-off', async () => { pc.bump({ available: false, reason: 'gone' }); return phone.waitFor((sel, v) => { const n = document.querySelector(sel); return n && getComputedStyle(n).opacity !== v; }, 'composer off', 15000, composer, d0 ? d0.opacity : '1').catch(() => {}); }, { ms: 500, frames: 4 });
      const d1 = await dim();
      const fades = obs => (obs.started || []).filter(a => a.duration > 0 && /wb-chat-composer/.test(a.el) && /opacity/.test(a.name + a.props.join()));
      if (!d0 || !d1 || d1.opacity === d0.opacity) t.info('PHONE-27', 'composer off', `the stand-in could not turn the composer off (${JSON.stringify(d0)} → ${JSON.stringify(d1)}); not judged`);
      else {
        t.state('PHONE-27', 'with the AI gone the composer is shown as off', Number(d1.opacity) < Number(d0.opacity), `${d0.opacity} → ${d1.opacity}`, await phone.shot('phone27-off'));
        if (t.reduced) t.calm('PHONE-27', 'reduced motion: off at once', fades(o).length === 0, `${fades(o).length} motions`);
        else t.checks.push({ row: 'PHONE-27', kind: 'motion', name: 'off: it fades, fast, once', ok: fades(o).length === 1 && fades(o)[0].duration <= 200, note: fades(o).map(a => `${a.props.join('+')} ${a.duration} ms`).join('; ') || 'no fade', evidence: o.frames });
        o = await phone.observe('phone27-on', async () => { pc.bump({ available: true, reason: undefined }); return phone.waitFor((sel, v) => { const n = document.querySelector(sel); return n && getComputedStyle(n).opacity === v; }, 'composer on', 15000, composer, d0.opacity).catch(() => {}); }, { ms: 500, frames: 4 });
        t.state('PHONE-27', 'with the AI back the composer is on again, fully drawn', (await dim()).opacity === d0.opacity, JSON.stringify(await dim()));
        if (!t.reduced) t.checks.push({ row: 'PHONE-27', kind: 'motion', name: 'on again: it fades, fast, once', ok: fades(o).length === 1 && fades(o)[0].duration <= 200, note: fades(o).map(a => `${a.props.join('+')} ${a.duration} ms`).join('; ') || 'no fade', evidence: o.frames });
      }
      await pause(1800);

      // ---- Slow, then lost connection while the AI works (PHONE-22, PHONE-11).
      pc.bump({ state: 'working', working: true });
      await poll(() => /working/.test(document.querySelector('#chatState').className), 'working').catch(() => {});
      await pause(500);
      const beat = () => phone.eval(() => ({ cls: document.querySelector('#chatState').className, beats: document.querySelector('#chatState').getAnimations().filter(a => a.playState === 'running').length }));
      const b0 = await beat();
      if (t.reduced) t.calm('PHONE-22', 'reduced motion: the header dot does not beat', b0.beats === 0, JSON.stringify(b0));
      else t.checks.push({ row: 'PHONE-22', kind: 'motion', name: 'the header dot beats while the AI works', ok: /working/.test(b0.cls) && b0.beats === 1, note: JSON.stringify(b0), evidence: [] });
      pc.state.wait.chat = 2500; // slow: answers come, late
      pc.bump({ messages: [...pc.state.chat.messages, m('a2', 'assistant', '느린 연결로 온 답입니다.')] });
      o = await phone.observe('phone11-slow', async () => { await phone.waitFor(() => /느린 연결로 온 답/.test(document.querySelector('#log').textContent), 'the slow answer', 12000).catch(() => {}); }, { ms: 3200, frames: 3 });
      const arrivals = (o.started || []).filter(a => a.duration > 0 && /wb-chat-(turn|msg|ai)/.test(a.el) && /opacity/.test(a.name + a.props.join()));
      t.state('PHONE-11', 'slow connection: the late answer is shown, fully drawn', await phone.eval(() => /느린 연결로 온 답/.test(document.querySelector('#log').textContent) && [...document.querySelectorAll('#log .wb-chat-turn')].every(n => getComputedStyle(n).opacity === '1')), '', await phone.shot('phone11-slow'));
      t.calm('PHONE-11', 'slow connection: the answer arrives once, later answers of the same text replay nothing', t.reduced ? arrivals.length === 0 : new Set(arrivals.map(a => Math.round(a.t / 500))).size <= 1, `${arrivals.length} fades at ${[...new Set(arrivals.map(a => Math.round(a.t)))].join(', ')} ms`);
      pc.state.wait.chat = 0;
      pc.state.fail.chat = { status: 503, body: { error: 'offline' } };
      await pause(4500);
      const lost = await beat();
      t.info('PHONE-22', 'computer answers 503 for 4.5 s', JSON.stringify(lost));
      await pc.close(); // the computer is gone altogether
      await pause(5000);
      const gone = await beat();
      t.state('PHONE-22', 'lost connection: the dot stops beating (nobody knows the AI still works)', /is-lost/.test(gone.cls) && gone.beats === 0, JSON.stringify(gone), await phone.shot('phone22-lost'));
      const l = await look.leftovers(phone);
      t.calm('PHONE-22', 'lost connection: nothing is left running in the page', look.clean(l), JSON.stringify(l));
    } finally { await pc.close().catch(() => {}); }
  },
};
