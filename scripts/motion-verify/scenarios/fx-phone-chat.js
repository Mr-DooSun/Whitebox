'use strict';
// Fixture: the phone page's chat: question box, stop confirmation, AI off,
// attachments. Real page files, stand-in computer on loopback.
const fs = require('fs');
const path = require('path');
const fx = require('../lib/fixture');
const { startStandIn } = require('../lib/phone-standin');
module.exports = {
  name: 'fx-phone-chat', fixture: true,
  rows: ['PHONE-15', 'PHONE-16', 'PHONE-17', 'PHONE-18'],
  async run({ app, t, pause }) {
    const pc = await startStandIn(app.checkout);
    try {
      pc.state.panels = [{ id: 'p1', projectId: 'pr1', project: 'My project', panel: '패널 1', terminals: [{ id: 's1', title: 'claude', provider: 'claude', state: 'idle' }] }];
      const m = pc.message;
      pc.state.chat = { ...pc.state.chat, messages: [m('u1', 'user', '파일을 정리해 주세요'), m('a1', 'assistant', '정리했습니다.')] };
      await app.control('openPage', { url: pc.url + '/', width: 390, height: 844 });
      const phone = await app.attach(url => url.startsWith(pc.url), 'the phone page', 'phone', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
      await phone.waitFor(() => Boolean(document.querySelector('#panels [data-surface]')), 'the list', 30000);
      await phone.click('#panels [data-surface="s1"]');
      await phone.waitFor(() => document.querySelectorAll('#log .wb-chat-turn').length >= 1, 'the conversation', 15000);
      await pause(2000);
      const shown = sel => phone.shown(sel);
      const waitPoll = (test, label, arg) => phone.waitFor(test, label, 6000, arg);
      const choice = labels => ({ fingerprint: labels.join('|'), multi: false, choices: labels.map((label, i) => ({ id: String(i + 1), label })) });

      // PHONE-15: a question from the terminal screen.
      let o = await phone.observe('phone15-question', async () => { pc.bump({ state: 'waiting', question: '파일 3개를 지울까요?', prompt: choice(['예', '아니오']) }); return waitPoll(() => !document.querySelector('#question').hidden, 'the question box'); }, { ms: 800, frames: 5, track: ['#question'] });
      t.state('PHONE-15', 'the question box is open with its choices, fully drawn', await shown('#question') && (await phone.eval(() => document.querySelectorAll('#question [data-choice]').length)) === 2 && (await phone.eval(() => getComputedStyle(document.querySelector('#question')).opacity)) === '1', (await phone.text('#question')).replace(/\s+/g, ' ').slice(0, 80), await phone.shot('phone15-question'));
      t.moves('PHONE-15', 'the question box arrives', o, { on: /#question|question/ });
      o = await phone.observe('phone15-same', async () => {}, { ms: 4800, frames: 0 });
      t.still('PHONE-15', 'three polls of the same question replay nothing', o, {});
      o = await phone.observe('phone15-text-only', async () => { pc.bump({ question: '파일 3개를 지울까요? (화면 글자만 바뀜)' }); return waitPoll(() => /글자만/.test(document.querySelector('#question').textContent), 'the new text'); }, { ms: 800, frames: 3 });
      t.still('PHONE-15', 'screen text changing is not another question: no second arrival', o, { on: /#question|question/ });
      o = await phone.observe('phone15-other', async () => { pc.bump({ question: '어느 브랜치로 갈까요?', prompt: choice(['main', 'develop', 'release']) }); return waitPoll(() => document.querySelectorAll('#question [data-choice]').length === 3, 'the other question'); }, { ms: 800, frames: 5 });
      t.state('PHONE-15', 'another question shows its own choices', (await phone.eval(() => document.querySelectorAll('#question [data-choice]').length)) === 3, '', await phone.shot('phone15-other'));
      t.moves('PHONE-15', 'another question arrives again', o, { on: /#question|question/ });

      // PHONE-16: an answer is picked while the reply is held.
      pc.state.wait['chat/respond'] = 1500;
      o = await phone.observe('phone16-picked', () => phone.click('#question [data-choice]'), { ms: 700, frames: 4 });
      const picked = await phone.eval(() => { const b = document.querySelector('#question [data-choice]'); return { disabled: b.disabled, busy: b.parentElement.dataset.busy || '', opacity: getComputedStyle(b).opacity }; });
      t.state('PHONE-16', 'while the answer is sent the picked choice is disabled and its row takes no second pick', picked.disabled && picked.busy === '1', JSON.stringify(picked), await phone.shot('phone16-picked'));
      const other = (o.started || []).filter(a => a.duration > 0 && /question|data-choice|data-key|button/.test(a.el) && !a.props.every(p => /color/i.test(p)));
      t.calm('PHONE-16', 'still: nothing fades or moves (only the pressed colour fades back, PHONE-20)', other.length === 0, fx.list(o, /question|button/).join('; ') || 'nothing moved');
      pc.state.wait['chat/respond'] = 0;
      await pause(1600);
      o = await phone.observe('phone15-gone', async () => { pc.bump({ state: 'idle', question: '', prompt: null }); return waitPoll(() => document.querySelector('#question').hidden, 'question gone'); }, { ms: 500, frames: 3, track: ['#question'] });
      const fading = (o.rec.track[0]?.samples || []).filter(x => !x.gone && x.vis !== false && x.h > 0 && x.o < 1);
      t.state('PHONE-15', 'answered: the question box leaves at once', !(await shown('#question')) && fading.length <= 1, `${fading.length} half-transparent frames`);
      for (let i = 0; i < 4; i++) { pc.bump(i % 2 ? { state: 'idle', question: '', prompt: null } : { state: 'waiting', question: `질문 ${i}`, prompt: choice(['가', `나${i}`]) }); await pause(1700); }
      await pause(600);
      t.state('PHONE-15', 'a question that comes and goes ends hidden with nothing mid-fade', !(await shown('#question')), '');

      // PHONE-15: stop confirmation.
      pc.bump({ state: 'working', working: true });
      await waitPoll(() => !document.querySelector('#stop').hidden, 'the stop button').catch(() => {});
      await pause(500);
      if (await shown('#stop')) {
        o = await phone.observe('phone15-stop-confirm', () => phone.click('#stop'), { ms: 700, frames: 5, track: ['#stopConfirm'] });
        t.state('PHONE-15', 'the stop confirmation is open', await shown('#stopConfirm'), (await phone.text('#stopConfirm')).replace(/\s+/g, ' ').slice(0, 60), await phone.shot('phone15-stop-confirm'));
        t.moves('PHONE-15', 'the stop confirmation arrives', o, { on: /stopConfirm/ });
        o = await phone.observe('phone15-stop-polls', async () => {}, { ms: 3300, frames: 0 });
        t.still('PHONE-15', 'polls while it is open replay nothing', o, { on: /stopConfirm/ });
        const cancel = await phone.eval(() => { const b = [...document.querySelectorAll('#stopConfirm button')].pop(); if (!b) return false; b.setAttribute('data-mv-cancel', ''); return true; });
        if (cancel) { o = await phone.observe('phone15-stop-cancel', () => phone.click('[data-mv-cancel]'), { ms: 400, frames: 3, track: ['#stopConfirm'] }); const f = (o.rec.track[0]?.samples || []).filter(x => !x.gone && x.vis !== false && x.h > 0 && x.o < 1 && x.t > 40); t.state('PHONE-15', 'it leaves at once', !(await shown('#stopConfirm')) && f.length === 0, `${f.length} half-transparent frames`); }
      } else t.info('PHONE-15', 'stop confirmation', 'the stop button was not shown');
      pc.bump({ state: 'idle', working: false }); await pause(2000);

      // PHONE-18: attachments.
      const dir = path.join(app.home, 'attach'); fs.mkdirSync(dir, { recursive: true });
      const files = ['note-a.txt', 'note-b.txt', 'note-c.txt'].map(name => { const f = path.join(dir, name); fs.writeFileSync(f, `stand-in ${name}\n`); return f; });
      const attach = async list => { const doc = await phone.cdp('DOM.getDocument', {}); const node = await phone.cdp('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#filePick' }); await phone.cdp('DOM.setFileInputFiles', { nodeId: node.nodeId, files: list }); };
      const names = () => phone.eval(() => [...document.querySelectorAll('#files .wb-chat-file')].map(n => n.textContent.replace(/\s+/g, ' ').trim()));
      pc.state.wait['chat/file'] = 300;
      o = await phone.observe('phone18-first', async () => { await attach([files[0]]); return phone.waitFor(() => document.querySelectorAll('#files .wb-chat-file').length === 1, 'one file', 6000); }, { ms: 900, frames: 5 });
      t.state('PHONE-18', 'the attached file is listed', (await names()).length === 1, (await names()).join(', '), await phone.shot('phone18-first'));
      t.moves('PHONE-18', 'the added file arrives', o, { on: /wb-chat-file/, max: 300 });
      o = await phone.observe('phone18-second', async () => { await attach([files[1]]); return phone.waitFor(() => document.querySelectorAll('#files .wb-chat-file').length === 2, 'two files', 6000); }, { ms: 900, frames: 5 });
      const entered = (o.started || []).filter(a => a.duration > 0 && /wb-chat-file/.test(a.el) && a.props.some(p => /opacity/.test(p)));
      t.state('PHONE-18', 'a second file is listed after the first', (await names()).length === 2, (await names()).join(', '));
      if (t.reduced) t.calm('PHONE-18', 'reduced motion: nothing moves', entered.length === 0, `${entered.length}`);
      else t.calm('PHONE-18', 'only the new file fades in: the first does not arrive again', new Set(entered.map(a => a.el)).size <= 1 && entered.length >= 1, fx.list(o, /wb-chat-file/).join('; ') || 'no motion');
      o = await phone.observe('phone18-idle', async () => {}, { ms: 3300, frames: 0 });
      t.still('PHONE-18', 'polls replay nothing in the attachments', o, { on: /wb-chat-file|#files/ });
      o = await phone.observe('phone18-removed', () => phone.click('#files [data-unattach]'), { ms: 700, frames: 4 });
      t.state('PHONE-18', 'removing one leaves the other', (await names()).length === 1, (await names()).join(', '), await phone.shot('phone18-removed'));
      const fades = (o.started || []).filter(a => a.duration > 0 && /wb-chat-file/.test(a.el) && a.props.some(p => /opacity/.test(p)));
      t.calm('PHONE-18', 'the rest closes up without fading in again', fades.length === 0, fx.list(o, /wb-chat-file/).join('; ') || 'nothing moved');

      // PHONE-17: short message (too many files), upload text, AI off.
      const off = () => phone.eval(() => { const n = document.querySelector('#off'); return { shown: !n.hidden, text: n.textContent.trim(), opacity: getComputedStyle(n).opacity }; });
      pc.state.wait['chat/file'] = 1200;
      o = await phone.observe('phone17-upload', async () => { await attach([files[2]]); return phone.waitFor(() => !document.querySelector('#off').hidden, 'the upload line', 3000).catch(() => {}); }, { ms: 600, frames: 4, track: ['#off'] });
      const up = await off();
      if (up.shown) { t.state('PHONE-17', 'an upload in progress is written under the conversation', up.shown, JSON.stringify(up), await phone.shot('phone17-upload')); t.moves('PHONE-17', 'the upload line fades in when it appears', o, { on: /#off|p#off|off/ }); }
      else t.info('PHONE-17', 'upload progress', 'no line shown for a 1.2 s upload');
      await pause(1800);
      o = await phone.observe('phone17-ai-off', async () => { pc.bump({ available: false, reason: 'session' }); return waitPoll(v => { const n = document.querySelector('#off'); return !n.hidden && n.textContent.trim() !== v; }, 'the AI-off line', up.shown ? up.text : ''); }, { ms: 800, frames: 5, track: ['#off'] });
      const offNow = await off();
      t.state('PHONE-17', 'when the AI is off the page says so, fully drawn', offNow.shown && offNow.opacity === '1', JSON.stringify(offNow), await phone.shot('phone17-ai-off'));
      t.moves('PHONE-17', 'the line fades in when it appears', o, { on: /#off|p#off|off/ });
      o = await phone.observe('phone17-same', async () => {}, { ms: 4800, frames: 0 });
      t.still('PHONE-17', 'three polls with the AI still off replay nothing', o, {});
      o = await phone.observe('phone17-back', async () => { pc.bump({ available: true, reason: '' }); return waitPoll(() => document.querySelector('#off').hidden, 'line gone'); }, { ms: 500, frames: 3, track: ['#off'] });
      const f2 = (o.rec.track[0]?.samples || []).filter(x => !x.gone && x.vis !== false && x.h > 0 && x.o < 1);
      t.state('PHONE-17', 'AI back: the line leaves at once', !(await off()).shown && f2.length <= 1, `${f2.length} half-transparent frames`);
    } finally { await pc.close().catch(() => {}); }
  },
};
