'use strict';
// Fixture: the phone page's list. The page files are the real ones, served by a
// stand-in computer on loopback whose answers the scenario changes.
const fx = require('../lib/fixture');
const { startStandIn } = require('../lib/phone-standin');
module.exports = {
  name: 'fx-phone-list', fixture: true,
  rows: ['PHONE-04', 'PHONE-05', 'PHONE-06', 'PHONE-07', 'PHONE-08', 'PHONE-09', 'PHONE-20'],
  async run({ app, t, pause }) {
    const pc = await startStandIn(app.checkout);
    try {
      const term = (id, title, state, more = {}) => ({ id, title, provider: 'claude', state, ...more });
      const panels = (a, b) => [{ id: 'p1', projectId: 'pr1', project: 'My project', panel: '패널 1', terminals: [term('s1', 'claude', a), term('s2', 'claude 2', b)] }];
      pc.state.panels = panels('idle', 'idle');
      pc.state.computers = { self: { name: 'mac' }, computers: [{ name: 'studio', url: pc.url }] };
      await app.control('openPage', { url: pc.url + '/', width: 390, height: 844 });
      const phone = await app.attach(url => url.startsWith(pc.url), 'the phone page', 'phone', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
      await phone.waitFor(() => document.querySelectorAll('#panels [data-surface]').length === 2, 'two terminals in the list', 30000);
      await pause(3600);
      const chip = id => phone.eval(i => { const n = document.querySelector(`#panels [data-surface="${i}"]`); return n ? `${n.className} | ${n.querySelector('.chip')?.textContent.trim() || ''} | ${n.querySelector('.state-text')?.textContent.trim() || ''}` : ''; }, id);
      const poll = (test, label, arg) => phone.waitFor(test, label, 7000, arg);

      // PHONE-04 / PHONE-05: one terminal changes state.
      const c0 = await chip('s1'), sum0 = await phone.eval(() => `${document.querySelector('#summary').className} | ${document.querySelector('#summary').textContent.trim()}`);
      let o = await phone.observe('phone04-working', async () => { pc.state.panels = panels('working', 'idle'); return poll(v => { const n = document.querySelector('#panels [data-surface="s1"]'); return `${n.className} | ${n.querySelector('.chip')?.textContent.trim() || ''} | ${n.querySelector('.state-text')?.textContent.trim() || ''}` !== v; }, 'the new state', c0); }, { ms: 800, frames: 5 });
      t.state('PHONE-04', 'the terminal shows its new state', (await chip('s1')) !== c0, `${c0} → ${await chip('s1')}`, await phone.shot('phone04-working'));
      t.moves('PHONE-04', 'the new state fades in', o, { on: /chip|state-text|row/ });
      const others = fx.list(o, /chip|state-text|row/).length;
      o = await phone.observe('phone04-same', async () => {}, { ms: 6600, frames: 0 });
      t.still('PHONE-04', 'two polls with the same answer replay nothing', o, {});
      t.info('PHONE-04', 'motions at the change', String(others));
      const sumNow = await phone.eval(() => `${document.querySelector('#summary').className} | ${document.querySelector('#summary').textContent.trim()}`);
      o = await phone.observe('phone05-waiting', async () => { pc.state.panels = panels('waiting', 'idle'); return poll(v => `${document.querySelector('#summary').className} | ${document.querySelector('#summary').textContent.trim()}` !== v, 'the summary', sumNow); }, { ms: 800, frames: 5 });
      const sum1 = await phone.eval(() => `${document.querySelector('#summary').className} | ${document.querySelector('#summary').textContent.trim()}`);
      t.state('PHONE-05', 'the summary bar says a terminal is waiting', sum1 !== sum0 && /waiting/.test(sum1), `${sum0} → ${sum1}`, await phone.shot('phone05-waiting'));
      const bar = (o.started || []).filter(a => a.duration > 0 && /#summary|summary/.test(a.el));
      if (t.reduced) t.calm('PHONE-05', 'reduced motion: the bar changes at once', bar.length === 0, `${bar.length}`);
      else t.checks.push({ row: 'PHONE-05', kind: 'motion', name: 'the bar changes colour, fast', ok: bar.some(a => a.props.every(p => /color/i.test(p))) && bar.every(a => a.duration <= 200 && (a.props.every(p => /color/i.test(p)) || /opacity/.test(a.props.join()))), /* its counts may roll (opacity+translate) */ note: [...new Set(bar.map(a => `${a.props.join('+')} ${a.duration} ms`))].join('; ') || 'no motion', evidence: o.frames });
      t.moves('PHONE-04', 'the waiting state fades in too', o, { on: /chip|state-text|row/ });
      for (const s of ['idle', 'working', 'waiting', 'completed']) { pc.state.panels = panels(s, 'idle'); await pause(120); }
      await pause(3800);
      const half = await phone.eval(() => [...document.querySelectorAll('#panels *')].filter(n => { const v = Number(getComputedStyle(n).opacity); return v > 0 && v < 0.99 && n.getAnimations().length; }).length);
      t.state('PHONE-04', 'quick state changes end on the last state with nothing mid-fade', /completed|is-completed|완료|Done/i.test(await chip('s1')) && half === 0, await chip('s1'));

      // PHONE-06: the computer is offline, not ready, back.
      const notice = () => phone.eval(() => { const n = document.querySelector('#notice'); return { shown: !n.hidden, text: n.textContent.trim(), opacity: getComputedStyle(n).opacity }; });
      const nBefore = await notice();
      o = await phone.observe('phone06-offline', async () => { pc.state.list = { status: 500, body: {} }; return poll(() => !document.querySelector('#notice').hidden, 'the notice'); }, { ms: 800, frames: 5, track: ['#notice'] });
      const n1 = await notice();
      t.state('PHONE-06', 'an unreachable computer is reported', n1.shown && n1.opacity === '1', JSON.stringify(n1), await phone.shot('phone06-offline'));
      t.info('PHONE-06', 'recording', `before ${JSON.stringify(nBefore)}; act took ${o.tookMs} ms; ${o.rec.frames.count} frames, longest ${o.rec.frames.max} ms; ${o.rec.animations.length} animations seen; calls ${pc.state.calls.slice(-4).join(', ')}`);
      t.moves('PHONE-06', 'the notice fades in', o, { on: /notice/ });
      o = await phone.observe('phone06-same', async () => {}, { ms: 6600, frames: 0 });
      t.still('PHONE-06', 'two more failed tries with the same words replay nothing', o, {});
      o = await phone.observe('phone06-not-ready', async () => { pc.state.list = { status: 503, body: { error: 'Whitebox is not ready' } }; return poll(v => document.querySelector('#notice').textContent.trim() !== v, 'other words', n1.text).catch(() => {}); }, { ms: 800, frames: 5 });
      const n2 = await notice();
      if (n2.text !== n1.text) { t.state('PHONE-06', '"not ready" has its own words', n2.shown, JSON.stringify(n2)); t.moves('PHONE-06', 'a new message fades in', o, { on: /notice/ }); }
      else t.info('PHONE-06', 'not ready', `same words as offline: ${n2.text}`);
      o = await phone.observe('phone06-back', async () => { pc.state.list = { status: 200 }; return poll(() => document.querySelector('#notice').hidden, 'notice gone'); }, { ms: 500, frames: 3, track: ['#notice'] });
      const fading = (o.rec.track[0]?.samples || []).filter(x => !x.gone && x.vis !== false && x.h > 0 && x.o < 1);
      t.state('PHONE-06', 'back: the notice leaves at once and the list is shown', !(await notice()).shown && fading.length <= 1 && (await phone.eval(() => document.querySelectorAll('#panels [data-surface]').length)) === 2, `${fading.length} half-transparent frames`);

      // PHONE-07: "+ 새 세션".
      await pause(600);
      const rowTop = () => phone.eval(() => Math.round(document.querySelector('#panels [data-surface="s1"]').getBoundingClientRect().top));
      const top0 = await rowTop();
      o = await phone.observe('phone07-choice', () => phone.click('.panel-head .add'), { ms: 700, frames: 5 });
      t.state('PHONE-07', 'the choice of AI is open under the panel head', await phone.exists('.new-pick button[data-provider]') && (await phone.eval(() => document.querySelector('.panel-head .add').getAttribute('aria-expanded'))) === 'true', `rows moved from ${top0} to ${await rowTop()}`, await phone.shot('phone07-choice'));
      t.moves('PHONE-07', 'the choice arrives', o, { on: /new-pick/, max: 300 });
      t.moves('PHONE-07', 'the rest slides down', o, { on: /row|data-surface|terminals/, max: 300 });
      o = await phone.observe('phone07-polls', async () => {}, { ms: 3600, frames: 0 });
      t.still('PHONE-07', 'a poll while it is open replays nothing and keeps it open', o, {});
      t.state('PHONE-07', 'still open after the poll', await phone.exists('.new-pick button[data-provider]'), '');
      pc.state.wait.new = 1500; pc.state.fail.new = { status: 500, body: { error: 'stand-in: could not start' } };
      o = await phone.observe('phone07-creating', () => phone.click('.new-pick button[data-provider]'), { ms: 700, frames: 4 });
      const dis = await phone.eval(() => [...document.querySelectorAll('.new-pick button[data-provider]')].map(n => ({ d: n.disabled, o: getComputedStyle(n).opacity })));
      t.state('PHONE-07', 'creating: the choices are disabled and dimmed', dis.length > 0 && dis.every(x => x.d), JSON.stringify(dis), await phone.shot('phone07-creating'));
      t.still('PHONE-07', 'creating dims at once', o, { on: /new-pick|data-provider/ });
      o = await phone.observe('phone07-failed', () => phone.waitFor(() => !document.querySelector('#notice').hidden, 'the failure notice', 6000), { ms: 700, frames: 4 });
      t.state('PHONE-07', 'a failure is written in the notice', (await notice()).shown && /could not start/.test((await notice()).text), JSON.stringify(await notice()), await phone.shot('phone07-failed'));
      t.moves('PHONE-07', 'the failure notice fades in', o, { on: /notice/ });
      delete pc.state.fail.new; pc.state.wait.new = 0;
      for (let i = 0; i < 5; i++) { await phone.click('.panel-head .add'); await pause(40); }
      await pause(700);
      const openEnd = await phone.eval(() => document.querySelector('.panel-head .add').getAttribute('aria-expanded'));
      t.state('PHONE-07', 'five quick taps end with the rows at rest', (await phone.eval(() => [...document.querySelectorAll('#panels *')].filter(n => n.getAnimations().some(a => a.playState === 'running' && a.effect.getTiming().iterations !== Infinity)).length)) === 0 && (openEnd === 'true') === (await phone.exists('.new-pick button[data-provider]')), `aria-expanded ${openEnd}`);
      if (openEnd === 'true') { await phone.click('.panel-head .add'); await pause(400); }

      // PHONE-20: pressed.
      const add = await phone.eval(() => { const r = document.querySelector('#panels [data-surface="s2"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, colour: getComputedStyle(document.querySelector('#panels [data-surface="s2"]')).backgroundColor }; });
      await phone.moveTo(add.x, add.y); await pause(300);
      o = await phone.observe('phone20-press', () => phone.press(add.x, add.y), { ms: 300, frames: 3 });
      const pressed = await phone.eval(() => getComputedStyle(document.querySelector('#panels [data-surface="s2"]')).backgroundColor);
      const onPress = (o.started || []).filter(a => a.duration > 0 && /data-surface|row/.test(a.el) && a.props.some(p => /background/i.test(p)));
      t.state('PHONE-20', 'a pressed row shows its pressed colour', pressed !== add.colour, `${add.colour} → ${pressed}`, await phone.shot('phone20-pressed'));
      t.calm('PHONE-20', 'pressed shows at once', onPress.length === 0, onPress.map(a => `${a.props.join('+')} ${a.duration}`).join('; ') || 'no transition on the press');
      await phone.drag(add.x, add.y + 300);
      o = await phone.observe('phone20-release', () => phone.release(add.x, add.y + 300), { ms: 400, frames: 3 });
      const back = (o.started || []).filter(a => a.duration > 0 && /data-surface|row/.test(a.el));
      if (t.reduced) t.calm('PHONE-20', 'reduced motion: it goes back at once', back.length === 0, `${back.length}`);
      else t.checks.push({ row: 'PHONE-20', kind: 'motion', name: 'released: it fades back, fast', ok: back.length > 0 && back.every(a => a.duration <= 200), note: [...new Set(back.map(a => `${a.props.join('+')} ${a.duration} ms`))].join('; ') || 'no motion', evidence: o.frames });
      await pause(300);
      if (await phone.shown('#chat')) { await phone.click('#back'); await pause(600); }

      // PHONE-09: the install button.
      o = await phone.observe('phone09-install', () => phone.eval(() => { const e = new Event('beforeinstallprompt'); e.prompt = async () => {}; e.userChoice = Promise.resolve({ outcome: 'dismissed' }); window.dispatchEvent(e); return true; }), { ms: 700, frames: 4, track: ['#install'] });
      if (await phone.shown('#install')) { t.state('PHONE-09', 'the install button is offered', true, await phone.text('#install'), await phone.shot('phone09-install')); t.moves('PHONE-09', 'the install button fades in', o, { on: /install/ }); o = await phone.observe('phone09-again', () => phone.eval(() => { window.dispatchEvent(new Event('beforeinstallprompt')); return true; }), { ms: 700, frames: 0 }); t.still('PHONE-09', 'offered again: it does not fade in a second time', o, { on: /install/ }); }
      else t.info('PHONE-09', 'install button', `not shown here (hint: ${await phone.eval(() => document.querySelector('#installHint')?.hidden === false ? document.querySelector('#installHint').textContent.trim() : 'hidden')})`);

      // PHONE-08: computers bar, rebuilt on returning to the list.
      const bar0 = await phone.eval(() => document.querySelector('#computers')?.textContent.replace(/\s+/g, ' ').trim() || '');
      pc.state.computers = { self: { name: 'mac' }, computers: [] };
      await phone.click('#panels [data-surface="s1"]'); await pause(900); await phone.click('#back');
      o = await phone.observe('phone08-rebuilt', async () => {}, { ms: 1500, frames: 2 });
      const bar1 = await phone.eval(() => document.querySelector('#computers')?.textContent.replace(/\s+/g, ' ').trim() || '');
      t.state('PHONE-08', 'the computers bar is drawn', bar0.length > 0, `${bar0} → ${bar1}`, await phone.shot('phone08-computers'));
      t.still('PHONE-08', 'still: a rebuild or an offline computer moves nothing in the bar', o, { on: /computer/ });
    } finally { await pc.close().catch(() => {}); }
  },
};
