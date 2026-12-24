'use strict';
// Notification popup, opened by the app's own hook server exactly as the CLI's
// hook does (a held HTTP request; its reply carries the answer).
const fs = require('fs');
const path = require('path');
const ask = (app, id, questions) => {
  const rt = JSON.parse(fs.readFileSync(path.join(app.userData, 'attention-hook-runtime.json'), 'utf8'));
  const state = { done: false, reply: null };
  fetch(rt.url, { method: 'POST', headers: { 'content-type': 'application/json', 'X-Whitebox-Provider': 'claude' }, body: JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'AskUserQuestion', session_id: `session-${id}`, tool_use_id: `tool-${id}`, cwd: app.home, tool_input: { questions } }) })
    .then(r => r.text()).then(text => { state.done = true; state.reply = text; }).catch(error => { state.done = true; state.reply = String(error); });
  return state;
};
const two = [
  { header: '과일', question: '어떤 과일을 좋아하세요?', multiSelect: false, options: [{ label: '사과', description: '빨간 과일' }, { label: '바나나', description: '노란 과일' }] },
  { header: '색', question: '어떤 색이 좋아요?', multiSelect: false, options: [{ label: '파랑', description: '하늘 색' }, { label: '초록', description: '숲 색' }] },
];
module.exports = {
  name: 'popup',
  rows: ['POP-01', 'POP-02', 'POP-03', 'POP-04', 'POP-05', 'POP-06', 'POP-07', 'POP-08', 'POP-09', 'POP-10'],
  async run({ app, t, pause }) {
    const popups = async () => (await app.control('windows')).filter(w => /attention-popup/.test(w.url));
    const fits = pop => pop.eval(() => ({ inner: innerHeight, card: Math.ceil(document.querySelector('#popupCard').getBoundingClientRect().height), scroll: document.documentElement.scrollHeight }));
    const first = ask(app, 'a', two);
    const pop = await app.attach(url => /attention-popup/.test(url), 'the popup', 'popup');
    // POP-01: the card's entrance, recorded by the window itself from the moment its page existed.
    const born = await pop.sinceCreated();
    await pause(500);
    const shot = await pop.shot('pop01-shown');
    const entrance = (born?.animations || []).filter(a => a.iterations !== 'infinite' && a.duration > 0 && /popupCard|popup-card/.test(a.el));
    if (t.reduced) t.calm('POP-01', 'reduced motion: the card is there at once', entrance.length === 0, entrance.map(a => `${a.name} ${a.duration}ms`).join('; ') || 'nothing moved', shot);
    else {
      t.checks.push({ row: 'POP-01', kind: 'motion', name: 'the card arrives once', ok: entrance.length >= 1, note: entrance.map(a => `${a.name || a.props.join('+')} ${a.duration} ms`).join('; ') || 'no motion', evidence: [shot] });
      t.calm('POP-01', 'the entrance moves by opacity / translate only, never downwards or larger than the window', entrance.every(a => a.props.every(p => /opacity|translate|transform/.test(p))), entrance.map(a => a.props.join('+')).join('; '));
    }
    const content = (born?.animations || []).filter(a => a.iterations !== 'infinite' && a.duration > 0 && !/popupCard$|popup-card$/.test(a.el) && !/popup-option/.test(a.el)); // option colours are hover (POP-10)
    if (t.reduced) t.calm('POP-02', 'reduced motion: the request is written at once', content.length === 0, content.map(a => `${a.name || a.props.join('+')} ${a.duration}ms on ${a.el}`).slice(0, 4).join('; ') || 'nothing moved');
    else { t.checks.push({ row: 'POP-02', kind: 'motion', name: 'loading → request: the content fades in', ok: content.length > 0, note: content.map(a => `${a.name || a.props.join('+')} ${a.duration} ms on ${a.el}`).slice(0, 4).join('; ') || 'no motion', evidence: [shot] }); if (content.length) t.calm('POP-02', 'the content fade is fast (≤ 200 ms) and opacity only', content.every(a => a.duration <= 200 && a.props.every(p => /opacity/.test(p))), content.map(a => `${a.props.join('+')} ${a.duration}`).join('; ')); }
    let size = await fits(pop);
    t.state('POP-01', 'the whole card fits its window (nothing clipped)', size.scroll <= size.inner + 1 && Math.abs(size.card - size.inner) <= 2, JSON.stringify(size));
    t.state('POP-01', 'the card is fully drawn after its entrance', (await pop.eval(() => getComputedStyle(document.querySelector('#popupCard')).opacity)) === '1', '');

    // POP-03: nothing replays while it is open.
    await pop.moveTo(2, 2); await pause(250); // off the options: a hover colours them (POP-10)
    let o = await pop.observe('pop03-idle', async () => {}, { ms: 1600, frames: 0 });
    t.still('POP-03', 'an open popup plays nothing by itself', o, {});

    // POP-10: button hover.
    await pop.moveTo(2, 2); await pause(200);
    const restColour = await pop.eval(() => getComputedStyle(document.querySelector('.question-deny')).backgroundColor);
    o = await pop.observe('pop10-hover', () => pop.hover('.question-deny'), { ms: 360, frames: 2 });
    t.info('POP-10', 'hover colour', `${restColour} → ${await pop.eval(() => getComputedStyle(document.querySelector('.question-deny')).backgroundColor)}; :hover ${await pop.eval(() => document.querySelector('.question-deny').matches(':hover'))}`);
    t.moves('POP-10', 'button colour on hover', o, { on: /popup-button/, min: 60 });

    // POP-05: an option is picked; "기타" shows its field.
    o = await pop.observe('pop05-pick', () => pop.mouseClick('.popup-question:not([hidden]) .popup-option:nth-child(2)'), { ms: 420, frames: 3 });
    t.state('POP-05', 'the option is chosen at once', await pop.eval(() => document.querySelector('.popup-question:not([hidden]) .popup-option:nth-child(2) input').checked), '');
    t.moves('POP-05', 'chosen option colour', o, { on: /popup-option|option-/, min: 60 });
    o = await pop.observe('pop05-other', () => pop.mouseClick('.popup-question:not([hidden]) .popup-option:nth-child(3)'), { ms: 480, frames: 4, track: ['.popup-question:not([hidden]) .popup-other-wrap'] });
    t.state('POP-05', 'the "기타" field is shown', await pop.shown('.popup-question:not([hidden]) .popup-other-text'), '');
    t.moves('POP-05', '"기타" field fades in', o, { on: /popup-other/ });
    // Typing and Korean input in the field straight away.
    await pop.eval(() => document.querySelector('.popup-question:not([hidden]) .popup-other-text').focus());
    await pop.imeCompose('ㄱ'); await pop.imeCompose('가'); await pop.imeCompose('감'); await pop.imeCommit('감'); await pop.type('!');
    t.state('POP-05', 'typing and Korean input work in the field while it appears', (await pop.eval(() => document.querySelector('.popup-question:not([hidden]) .popup-other-text').value)) === '감!', await pop.eval(() => document.querySelector('.popup-question:not([hidden]) .popup-other-text').value));
    await pause(300);
    size = await fits(pop);
    t.state('POP-05', 'the window grew with the field (nothing clipped)', size.scroll <= size.inner + 1, JSON.stringify(size), await pop.shot('pop05-other-field'));

    // POP-04: next and previous question.
    o = await pop.observe('pop04-next', () => pop.click('.question-next'), { ms: 480, frames: 4, track: ['.popup-question[data-question-id="question-1"]'] });
    const oldGone = o.rec.track[0].samples.find(s => !s.vis || s.gone)?.t;
    t.state('POP-04', 'question 2 is shown and question 1 is gone within two frames', await pop.shown('.popup-question[data-question-id="question-2"]') && oldGone != null && oldGone < 50, `old page gone after ${oldGone} ms`);
    t.moves('POP-04', 'the new question fades in', o, { on: /popup-question|popup-questions|question-/ });
    for (let i = 0; i < 3; i++) { await pop.click('.question-previous'); await pause(30); await pop.click('.question-next'); await pause(30); }
    await pause(400);
    const pages = await pop.eval(() => [...document.querySelectorAll('.popup-question')].filter(n => !n.hidden).map(n => n.dataset.questionId));
    t.state('POP-04', 'six quick previous/next presses end on question 2 only', pages.join() === 'question-2', pages.join(', '), await pop.shot('pop04-rapid-end'));
    size = await fits(pop);
    t.state('POP-04', 'the window fits the shown question', size.scroll <= size.inner + 1, JSON.stringify(size));

    // POP-07: sending without the required answer.
    o = await pop.observe('pop07-missing', () => pop.click('.question-submit'), { ms: 520, frames: 3 });
    const error = await pop.eval(() => [...document.querySelectorAll('[role="alert"], .popup-error, .question-error')].map(n => n.textContent.trim()).filter(Boolean).join(' / '));
    t.state('POP-07', 'a missing answer is reported and the popup stays', error.length > 0 && (await popups()).length === 1, error);
    t.moves('POP-07', 'the message fades in', o, { on: /error|alert|popup-status|popup-message/ });

    // POP-06 / POP-08: answer; the window closes at once.
    await pop.mouseClick('.popup-question:not([hidden]) .popup-option:nth-child(1)').catch(() => {});
    const t0 = Date.now();
    await pop.click('.question-submit').catch(() => {});
    let closedAfter = null;
    for (let i = 0; i < 60; i++) { if (!(await popups()).length) { closedAfter = Date.now() - t0; break; } await pause(25); }
    for (let i = 0; i < 40 && !first.done; i++) await pause(50);
    t.state('POP-08', 'the answered popup closes at once and the answer reaches the CLI', closedAfter != null && closedAfter < 600 && first.done && /감!|answers|파랑/.test(first.reply || ''), `window gone after ${closedAfter} ms; reply ${String(first.reply).slice(0, 120)}`);

    // POP-09: two popups; the second is its own window, both fully drawn.
    const second = ask(app, 'b', two.slice(0, 1)), third = ask(app, 'c', two.slice(1));
    for (let i = 0; i < 80 && (await popups()).length < 2; i++) await pause(50);
    await pause(700);
    const list = await popups();
    const overlap = list.length === 2 && !(list[0].bounds.y + list[0].bounds.height <= list[1].bounds.y || list[1].bounds.y + list[1].bounds.height <= list[0].bounds.y);
    t.state('POP-09', 'two requests give two popups that do not overlap', list.length === 2 && !overlap, JSON.stringify(list.map(w => w.bounds)));
    for (const w of list) { const p = await app.windowPage(w.id, `popup-${w.id}`); const born2 = await p.sinceCreated().catch(() => null); await p.shot('pop09-stack'); const s = await fits(p); t.state('POP-09', `stacked popup ${w.id} fits its window and is fully drawn`, s.scroll <= s.inner + 1 && (await p.eval(() => getComputedStyle(document.querySelector('#popupCard')).opacity)) === '1', JSON.stringify(s)); void born2; }
    // Dismissing one: it goes at once, the other stays usable.
    const p0 = await app.windowPage(list[0].id, 'popup-deny');
    await p0.click('.question-deny').catch(() => {});
    for (let i = 0; i < 40 && (await popups()).length > 1; i++) await pause(50);
    await pause(500);
    const left = await popups();
    t.state('POP-08', 'a refused popup goes at once and the other stays', left.length === 1, JSON.stringify(left.map(w => w.bounds)));
    if (left.length) { const p1 = await app.windowPage(left[0].id, 'popup-left'); await p1.mouseClick('.popup-option:nth-child(1)').catch(() => {}); await p1.click('.question-submit').catch(() => {}); }
    for (let i = 0; i < 60 && (await popups()).length; i++) await pause(50);
    t.state('POP-08', 'no popup window is left behind', (await popups()).length === 0, `${(await popups()).length} left; replies ${second.done} ${third.done}`);
  },
};
