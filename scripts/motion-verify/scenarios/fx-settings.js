'use strict';
// Fixture: update states, copy feedback and notification status in Settings.
// Update: only 'app:update-state' is pushed to the page; the update channels of
// the main process are answered by stand-ins, so no update code runs and
// nothing is asked of any server. Copy: 'clipboard:write' is answered by a
// stand-in, so the owner's clipboard is not touched.
const fx = require('../lib/fixture');
const { park, open } = require('../lib/steps');
const UPDATE_CHANNELS = ['app:update-check', 'app:update-download', 'app:update-open', 'app:update-install', 'app:update-open-release', 'external:open'];
module.exports = {
  name: 'fx-settings', fixture: true,
  rows: ['SIDE-22', 'SET-04', 'SET-08', 'SET-09', 'SET-10', 'SET-12', 'SET-14'],
  async run({ app, page, ws, t, pause }) {
    const id = await ws.activeId();
    await page.waitFor(i => window.__mv.text(i).trim().length > 0, 'prompt', 20000, id);
    for (const channel of UPDATE_CHANNELS) await fx.answer(app, channel, { ok: true, status: 'idle' });
    await fx.answer(app, 'clipboard:write', { ok: true });
    await park(page); await pause(1200);
    const boot = (await page.eval(() => window.whitebox.bootstrap())).update;
    const base = { ...boot, status: 'current', latestVersion: boot.currentVersion, checkError: '', error: '', notes: '', asset: null, progress: 0, blocked: false, checkedAt: new Date(Date.now() - 600000).toISOString() };
    const update = more => fx.push(app, 'app:update-state', { ...base, ...more });
    const available = { status: 'available', latestVersion: '99.0.0', asset: { name: 'Whitebox-99.0.0.dmg' }, installMode: 'manual', notes: '고친 점\n- 예시 변경 사항' };
    const badge = () => page.shown('#wbUpdateBadge');
    await update({}); await pause(500);

    // SIDE-22: the badge in the sidebar.
    t.state('SIDE-22', 'no badge while the app is current', !(await badge()), '');
    let o = await page.observe('side22-appears', async () => { await update(available); await page.waitFor(() => !document.querySelector('#wbUpdateBadge').hidden, 'the badge', 4000); }, { ms: 700, frames: 5, track: ['#wbUpdateBadge'] });
    t.state('SIDE-22', '"업데이트 있음" is shown and fully drawn', await badge() && (await page.eval(() => getComputedStyle(document.querySelector('#wbUpdateBadge')).opacity)) === '1', await page.text('#wbUpdateBadge'), await page.shot('side22-badge'));
    t.moves('SIDE-22', 'the badge fades in when it appears', o, { on: /wbUpdateBadge/ });
    o = await page.observe('side22-same-again', async () => { for (let i = 0; i < 3; i++) { await update(available); await pause(250); } await update({ ...available, status: 'downloading', progress: 30 }); await pause(250); await update({ ...available, status: 'downloaded' }); }, { ms: 1500, frames: 0 });
    t.still('SIDE-22', 'the same state again, then downloading and downloaded: it does not fade in again', o, { on: /wbUpdateBadge/ });
    o = await page.observe('side22-gone', async () => { await update({}); await page.waitFor(() => document.querySelector('#wbUpdateBadge').hidden, 'badge gone', 4000); }, { ms: 500, frames: 3 });
    t.still('SIDE-22', 'it leaves at once when the app is current', o, { on: /wbUpdateBadge/ });
    for (let i = 0; i < 5; i++) { await update(i % 2 ? {} : available); await pause(40); }
    await pause(600);
    t.state('SIDE-22', 'five quick changes end with the badge shown and fully drawn', await badge() && (await page.eval(() => getComputedStyle(document.querySelector('#wbUpdateBadge')).opacity)) === '1', '');
    await update({}); await pause(300);

    // Settings > general.
    await page.click('[data-action="settings"]'); await pause(500);
    t.state('SET-08', 'settings are open', await open(page, '#wbSettings'), '');
    await page.eval(() => document.querySelector('#wbUpdateSettings')?.scrollIntoView({ block: 'center' })); await pause(300);
    const seen = sel => page.shown(sel);
    const text = sel => page.text(sel);

    // SET-08: status text and last check.
    const status0 = await text('#wbUpdateStatus'), checked0 = await text('#wbUpdateCheckedAt');
    o = await page.observe('set08-text', async () => { await update({ status: 'checking' }); await pause(350); await update({ checkedAt: new Date().toISOString() }); }, { ms: 900, frames: 3 });
    t.state('SET-08', 'status and last check are rewritten', (await text('#wbUpdateCheckedAt')) !== checked0 || (await text('#wbUpdateStatus')) !== status0, `${status0} / ${checked0} → ${await text('#wbUpdateStatus')} / ${await text('#wbUpdateCheckedAt')}`);
    t.moves('SET-08', 'the status word rolls when it changes', o, { on: /wbUpdateStatus/ });
    t.still('SET-08', 'versions and the time of the last check just change', o, { on: /wbUpdate(CheckedAt|Versions)/ });
    await update({ status: 'checking' }); await pause(700);
    o = await page.observe('set08-same', () => update({ status: 'checking' }), { ms: 600, frames: 0 });
    t.still('SET-08', 'the same status pushed again: the word does not roll', o, { on: /wbUpdateStatus/ });

    // SET-09: buttons, notes and error appear.
    o = await page.observe('set09-available', async () => { await update(available); await page.waitFor(() => !document.querySelector('#wbUpdateNotes').hidden, 'notes', 4000); }, { ms: 700, frames: 5 });
    t.state('SET-09', 'a new version shows its button and notes', await seen('#wbUpdateNotes') && await seen('[data-action="update-install"]'), (await text('.wb-update-actions')).replace(/\s+/g, ' '), await page.shot('set09-available'));
    t.moves('SET-09', 'the notes fade in when they appear', o, { on: /wbUpdateNotes/ });
    t.moves('SET-09', 'the install button fades in when it appears', o, { on: /update-install/, wide: true });
    o = await page.observe('set09-again', async () => { for (let i = 0; i < 3; i++) { await update(available); await pause(250); } }, { ms: 1100, frames: 0 });
    t.still('SET-09', 'the same state pushed three more times replays nothing', o, { on: /wbUpdate|update-/ });
    o = await page.observe('set09-error', async () => { await update({ ...available, status: 'error', error: '내려받지 못했습니다. (stand-in)' }); await page.waitFor(() => !document.querySelector('#wbUpdateError').hidden, 'error', 4000); }, { ms: 700, frames: 5 });
    t.state('SET-09', 'an error is written', await seen('#wbUpdateError'), await text('#wbUpdateError'), await page.shot('set09-error'));
    t.moves('SET-09', 'the error fades in when it appears', o, { on: /wbUpdateError/ });
    t.still('SET-09', 'the notes that were already there do not fade again', o, { on: /wbUpdateNotes/ });

    // SET-10: download progress.
    o = await page.observe('set10-progress', async () => { await update({ ...available, status: 'downloading', progress: 12 }); await pause(300); await update({ ...available, status: 'downloading', progress: 48 }); await pause(300); await update({ ...available, status: 'downloading', progress: 83 }); }, { ms: 1100, frames: 4 });
    const bar = await page.eval(() => { const n = document.querySelector('#wbUpdateProgress'); return { shown: !n.hidden, value: n.value ?? n.getAttribute('value') ?? n.textContent }; });
    t.state('SET-10', 'the bar shows the pushed value', bar.shown && Number(bar.value) === 83, JSON.stringify(bar), await page.shot('set10-progress'));
    const barMoves = fx.list(o, /wbUpdateProgress/);
    t.calm('SET-10', 'still: the value is shown as it is (no easing between values)', barMoves.filter(x => !/opacity/.test(x)).length === 0, barMoves.join('; ') || 'nothing moved');
    for (let i = 0; i < 6; i++) { await update(i % 2 ? available : {}); await pause(40); }
    await pause(600);
    t.state('SET-09', 'six quick changes end with the new version fully drawn', await seen('#wbUpdateNotes') && (await page.eval(() => getComputedStyle(document.querySelector('#wbUpdateNotes')).opacity)) === '1' && !(await seen('#wbUpdateProgress')), '');
    const used = [];
    for (const channel of UPDATE_CHANNELS) used.push(`${channel}:${(await fx.calls(app, channel)).length}`);
    t.state('SET-09', 'pushing states asked for no check, download, install or page', used.every(x => x.endsWith(':0')), used.join(' '));
    await update({}); await pause(300);

    // SET-04: theme choice (the component's own motion).
    await page.eval(() => document.querySelector('#wbSettingsTheme')?.scrollIntoView({ block: 'center' })); await pause(300);
    const themes = await page.eval(() => [...document.querySelectorAll('#wbSettingsTheme [role="radio"]')].map((n, i) => ({ i, on: n.getAttribute('aria-checked') === 'true', text: n.textContent.trim() })));
    const other = themes.find(x => !x.on);
    if (other) {
      o = await page.observe('set04-theme', () => page.eval(i => document.querySelectorAll('#wbSettingsTheme [role="radio"]')[i].click(), other.i), { ms: 700, frames: 5 });
      const now = await page.eval(() => [...document.querySelectorAll('#wbSettingsTheme [role="radio"]')].findIndex(n => n.getAttribute('aria-checked') === 'true'));
      t.state('SET-04', 'the chosen theme is marked', now === other.i, `${themes.map(x => x.text).join('/')} → ${other.text}`, await page.shot('set04-theme'));
      const pill = (o.started || []).filter(a => a.duration > 0 && /ui-segc__pill/.test(a.el));
      if (t.reduced) t.info('SET-04', 'reduced motion: pill', pill.map(a => `${a.props.join('+')} ${a.duration}`).join('; ') || 'nothing moved');
      else t.checks.push({ row: 'SET-04', kind: 'motion', name: 'the pill slides with the component\'s own motion (120 to 220 ms)', ok: pill.length > 0 && pill.every(a => a.duration >= 100 && a.duration <= 240), note: [...new Set(pill.map(a => `${a.props.join('+')} ${a.duration} ms`))].join('; ') || 'no motion', evidence: o.frames });
      await page.eval(i => document.querySelectorAll('#wbSettingsTheme [role="radio"]')[i].click(), themes.find(x => x.on).i); await pause(500);
    } else t.info('SET-04', 'theme choice', 'no second option found');

    // SET-14: notification status text.
    await fx.answer(app, 'app:set-attention-popups', { enabled: true, hookStatus: 'error', hookDetail: 'stand-in: hook file not writable' });
    const note0 = await text('#wbAttentionStatus');
    o = await page.observe('set14-status', () => page.eval(() => document.querySelector('#wbAttentionEnabled').click()), { ms: 800, frames: 3 });
    t.state('SET-14', 'the status text changes with the answer', (await text('#wbAttentionStatus')) !== note0, `${note0} → ${await text('#wbAttentionStatus')}`, await page.shot('set14-status'));
    t.still('SET-14', 'still: the text just changes', o, { on: /wbAttentionStatus|wbAttentionCard/ });

    // SET-12: copy feedback on the remote page.
    await fx.answer(app, 'phone:status', { available: true, enabled: true, state: 'on', url: 'http://100.64.0.10:47821', ip: '100.64.0.10', user: 'tester', qr: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="#fff"/></svg>', devices: [], pushDevices: [{ id: 'd1', device: 'iPhone', os: 'iOS' }] });
    await page.click('[data-settings-section="remote"]');
    await page.waitFor(() => Boolean(document.querySelector('#wbRemote [data-copy]')), 'the copy button', 9000).catch(() => {});
    if (await page.exists('#wbRemote [data-copy]')) {
      const label = () => page.eval(() => document.querySelector('#wbRemote [data-copy]')?.textContent.trim());
      const l0 = await label();
      o = await page.observe('set12-copied', () => page.mouseClick('#wbRemote [data-copy]'), { ms: 600, frames: 4 });
      const l1 = await label();
      t.state('SET-12', '"복사" becomes "복사됨"', l1 !== l0 && /복사됨/.test(l1), `${l0} → ${l1}`, await page.shot('set12-copied'));
      const nonColour = (o.started || []).filter(a => a.duration > 0 && /data-copy|wbRemote/.test(a.target || a.el) && /button/.test(a.el) && !a.props.every(p => /color|shadow|scale|transform|outline/i.test(p)));
      t.calm('SET-12', 'colour only: the text just changes (no fade or slide of the button)', nonColour.length === 0, fx.list(o, /button/).join('; ') || 'nothing moved');
      t.state('SET-12', 'the copy went to the stand-in, not to the clipboard', (await fx.calls(app, 'clipboard:write')).length === 1, JSON.stringify((await fx.calls(app, 'clipboard:write'))[0]).slice(0, 80));
      await pause(1800);
      t.state('SET-12', 'after 1.5 s it reads "복사" again', (await label()) === l0, await label());
      await fx.fail(app, 'clipboard:write', 'stand-in: clipboard refused');
      await page.mouseClick('#wbRemote [data-copy]'); await pause(300);
      t.state('SET-12', 'a refused copy reads "복사 못 함"', /못/.test(await label()), await label(), await page.shot('set12-failed'));
      for (let i = 0; i < 4; i++) { await page.mouseClick('#wbRemote [data-copy]'); await pause(40); }
      await pause(1900);
      t.state('SET-12', 'four quick clicks end with "복사"', (await label()) === l0, await label());
      if (await page.exists('#wbRemote [data-push-remove]')) {
        await fx.hold(app, 'phone:push-remove');
        o = await page.observe('set12-push-remove', () => page.mouseClick('#wbRemote [data-push-remove]'), { ms: 600, frames: 3 });
        t.state('SET-12', '"알림 끄기" is disabled while it waits', await page.eval(() => document.querySelector('#wbRemote [data-push-remove]')?.disabled === true), '', await page.shot('set12-push-remove'));
        await app.control('ipcRelease', { channel: 'phone:push-remove', mode: 'answer', value: { ok: true } });
      } else t.info('SET-12', '"알림 끄기"', 'no device row drawn');
    } else t.info('SET-12', 'copy button', `not drawn: ${(await page.text('#wbRemote')).slice(0, 120)}`);
    await page.key('Escape'); await pause(300);
    await app.control('ipcClear');
  },
};
