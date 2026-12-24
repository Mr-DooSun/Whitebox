'use strict';
// Fixture: the "3일간 안 쓴 세션 정리" row and its dialog (the page's clock is
// moved four days ahead), archived text in the trash (a stand-in trash entry is
// put into the page's own list), and the path at the top.
const fx = require('../lib/fixture');
const { park, open, clickThrough } = require('../lib/steps');
module.exports = {
  name: 'fx-side', fixture: true,
  rows: ['SIDE-19', 'DLG-03', 'TRASH-03', 'TRASH-06', 'WS-18', 'RES-01'],
  async run({ app, page, ws, t, pause }) {
    const first = await ws.activeId();
    await page.waitFor(i => window.__mv.text(i).trim().length > 0, 'prompt', 20000, first);
    const second = await ws.newShell();
    await park(page); await pause(1200);

    // WS-18: path at the top. The leaf takes the name of the terminal's task; the panel colour is picked.
    const crumb = () => page.eval(() => ({ leaf: document.querySelector('#wbBreadcrumbLeaf')?.textContent.trim(), colour: getComputedStyle(document.querySelector('#wbBreadcrumbPanel')).backgroundColor, panel: document.querySelector('#wbBreadcrumbPanel')?.textContent.trim() }));
    const c0 = await crumb();
    const session = await page.eval(i => window.WhiteboxWorkspace.getState().sessions.find(s => s.id === i), second);
    let o = await page.observe('ws18-name', async () => { await fx.push(app, 'terminals:review-state', { id: second, value: { creationId: session.creationId, state: 'watching', result: { tasks: [{ taskId: 't1', request: '로그인 화면 고치기' }] } } }); await page.waitFor(v => document.querySelector('#wbBreadcrumbLeaf')?.textContent.trim() !== v, 'the new name', 5000, c0.leaf).catch(() => {}); }, { ms: 700, frames: 3 });
    const c1 = await crumb();
    t.state('WS-18', 'the path shows the new name of the terminal', c1.leaf !== c0.leaf, `${c0.leaf} → ${c1.leaf}`, await page.shot('ws18-name'));
    t.still('WS-18', 'the text just changes', o, { on: /wbBreadcrumb/ });
    if (await page.exists('[data-panel-color]')) {
      await page.click('[data-panel-color]'); await pause(300);
      const swatch = await page.eval(() => { const list = [...document.querySelectorAll('[data-pick-color]')]; const n = list.find(x => x.getAttribute('aria-pressed') !== 'true') || list[1]; if (!n) return false; n.setAttribute('data-mv-swatch', ''); return true; });
      if (swatch) {
        o = await page.observe('ws18-colour', () => page.click('[data-mv-swatch]'), { ms: 500, frames: 4 });
        const c2 = await crumb();
        t.state('WS-18', 'the path takes the picked panel colour', c2.colour !== c1.colour, `${c1.colour} → ${c2.colour}`, await page.shot('ws18-colour'));
        t.moves('WS-18', 'colour, fast', o, { on: /wbBreadcrumbPanel/, min: 60, max: 200 });
      } else t.info('WS-18', 'panel colour', 'no swatch');
      await page.key('Escape'); await pause(200);
    } else t.info('WS-18', 'panel colour', 'no colour button');
    o = await page.observe('ws18-idle', async () => {}, { ms: 2200, frames: 0 });
    t.still('WS-18', 'two redraws replay nothing', o, { on: /wbBreadcrumb/ });

    // SIDE-19 / DLG-03: four days later the other terminal counts as unused.
    const stale = () => page.eval(() => ({ count: document.querySelector('#wbStaleCount').textContent, empty: document.querySelector('#wbStaleCleanup').classList.contains('is-empty'), disabled: document.querySelector('#wbStaleCleanup').disabled }));
    t.state('SIDE-19', 'empty at first: 0 and disabled', (await stale()).count === '0' && (await stale()).disabled, JSON.stringify(await stale()));
    await park(page);
    o = await page.observe('side19-some', async () => { await page.eval(() => { window.__mvNow = Date.now; Date.now = () => window.__mvNow() + 4 * 24 * 60 * 60 * 1000; return true; }); await page.waitFor(() => document.querySelector('#wbStaleCount').textContent !== '0', 'a stale terminal', 8000); }, { ms: 600, frames: 4 });
    t.state('SIDE-19', 'the unused terminal is counted and the row can be pressed', (await stale()).count === '1' && !(await stale()).disabled && !(await stale()).empty, JSON.stringify(await stale()), await page.shot('side19-some'));
    t.moves('SIDE-19', 'colour, fast', o, { on: /wbStaleCleanup|wbStaleCount/, wide: true, min: 60, max: 200 });
    const other = fx.list(o, /wbStaleCleanup/).filter(x => !/color/i.test(x) && !/wbStaleCount/.test(x));
    t.calm('SIDE-19', 'colour only: the row itself does not fade or move', other.length === 0, other.join('; ') || 'colour only');
    if (!t.reduced) t.checks.push({ row: 'SIDE-19', kind: 'motion', name: 'the number rolls (0 → 1)', ok: fx.list(o, /wbStaleCount/).some(x => /opacity/.test(x) && /180/.test(x)), note: fx.list(o, /wbStaleCount/).join('; ') || 'no motion', evidence: o.frames });
    o = await page.observe('side19-idle', async () => {}, { ms: 2200, frames: 0 });
    t.still('SIDE-19', 'two redraws replay nothing', o, { on: /wbStale/ });
    o = await page.observe('dlg03-open', () => page.click('#wbStaleCleanup'), { ms: 520, frames: 5, track: ['#wbStaleSessions'] });
    t.state('DLG-03', 'the dialog is open and lists the terminal', await open(page, '#wbStaleSessions') && (await page.eval(() => document.querySelectorAll('#wbStaleList li').length)) === 1, await page.text('#wbStaleTitle'), await page.shot('dlg03-open'));
    t.moves('DLG-03', 'the dialog opens', o, { on: /dialog#wbStaleSessions/ });
    o = await page.observe('dlg03-idle', async () => {}, { ms: 2200, frames: 0 });
    t.still('DLG-03', 'two redraws behind it replay nothing', o, { on: /wbStale/ });
    o = await page.observe('dlg03-close', () => page.key('Escape'), { ms: 420, frames: 4 });
    t.state('DLG-03', 'Escape closes it; nothing was cleaned', !(await open(page, '#wbStaleSessions')) && (await page.eval(() => window.WhiteboxWorkspace.getState().trash.length)) === 0, '');
    t.state('DLG-03', 'closed: clicks reach what is under it', await clickThrough(page, '#wbStaleSessions'), '');
    for (let i = 0; i < 4; i++) { await page.click('#wbStaleCleanup'); await pause(35); await page.key('Escape'); await pause(35); }
    await pause(500);
    t.state('DLG-03', 'four quick open-and-close end closed and not drawn', !(await open(page, '#wbStaleSessions')) && !(await page.shown('#wbStaleSessions')), '');
    o = await page.observe('side19-empty-again', async () => { await page.eval(() => { Date.now = window.__mvNow; return true; }); await page.waitFor(() => document.querySelector('#wbStaleCount').textContent === '0', 'empty again', 8000); }, { ms: 600, frames: 3 });
    t.state('SIDE-19', 'back in the present it is empty and disabled again', (await stale()).count === '0' && (await stale()).disabled, JSON.stringify(await stale()));

    // TRASH-06 / TRASH-03 / RES-01: a stand-in archived terminal with kept answers.
    await page.eval(() => {
      const state = window.WhiteboxWorkspace.getState(), space = state.spaces[0];
      const content = text => ({ version: 1, answer: { text, basis: 'reported' }, details: [{ text: '세부 내용 한 줄', basis: 'reported' }], limitations: [], deliverables: [], background: [{ text: '배경 설명 한 줄', basis: 'reported' }] });
      state.trash.push({ id: 'terminal:fixture:archived1', creationId: 'workspace:fixture-archived-1', pid: null, sessionStopped: true, name: '보관된 Claude', provider: 'claude', projectId: space.id, projectName: space.name, cwd: space.cwd, deletedAt: new Date().toISOString(),
        review: { id: 'terminal:fixture:archived1', creationId: 'workspace:fixture-archived-1', pid: null, provider: 'claude', result: { tasks: [{ taskId: 't1', request: '로그인 고쳐 줘', actual: '고쳤어요', content: content('로그인 버튼이 눌리지 않던 문제를 고쳤습니다.') }, { taskId: 't2', request: '테스트 돌려 줘', actual: '모두 통과', content: content('테스트 12개가 모두 통과했습니다.') }] } } });
      return true;
    });
    o = await page.observe('trash-open', () => page.click('[data-action="trash"]'), { ms: 600, frames: 3 });
    const det = '#wbTrashList details.wb-trash-content';
    await page.waitFor(s => Boolean(document.querySelector(s)), 'archived text', 5000, det).catch(() => {});
    if (await page.exists(det)) {
      t.state('TRASH-03', 'an archived terminal without its session reads "세션 연결 불가" and cannot be restored', await page.eval(() => { const b = document.querySelector('#wbTrashList [data-restore-instance]'); return Boolean(b && b.disabled); }), await page.eval(() => document.querySelector('#wbTrashList [data-restore-instance]')?.textContent.trim()), await page.shot('trash03-not-restorable'));
      t.still('RES-01', 'still: the archived answers are drawn finished when the trash opens', o, { on: /wb-trash-content|wb-task/ });
      o = await page.observe('trash06-open', () => page.mouseClick(`${det} > summary`), { ms: 600, frames: 5 });
      t.state('TRASH-06', '"보관된 글과 분석 보기" is open and shows two answers', await page.eval(s => document.querySelector(s).open && document.querySelectorAll(s + ' article.wb-task').length === 2, det), '', await page.shot('trash06-open'));
      t.moves('TRASH-06', 'the opened content fades in', o, { on: /wb-task|wb-trash-content/, props: /^(height|minHeight|min-height|overflow|overflowY|marginBottom|margin-bottom)$/ });
      o = await page.observe('trash06-idle', async () => {}, { ms: 2400, frames: 0 });
      t.still('TRASH-06', 'redraws do not replay it and it stays open', o, { on: /wb-task|wb-trash/ });
      t.state('TRASH-06', 'it is still open after the redraws', await page.eval(s => document.querySelector(s)?.open === true, det), '');
      const inner = `${det} details.wb-task-details`;
      if (await page.exists(inner)) {
        o = await page.observe('trash06-inner', () => page.mouseClick(`${inner} > summary`), { ms: 600, frames: 5 });
        t.state('TRASH-06', 'a part inside is open', await page.eval(s => document.querySelector(s).open, inner), await page.eval(s => document.querySelector(s + ' > summary').textContent.trim(), inner), await page.shot('trash06-inner'));
        t.moves('TRASH-06', 'the part inside fades in', o, { on: /wb-task-details|wb-task/, wide: true, props: /^(height|minHeight|min-height|overflow|overflowY|marginBottom|margin-bottom)$/ });
      } else t.info('TRASH-06', 'parts inside', 'no inner <details> drawn for this entry');
      for (let i = 0; i < 5; i++) { await page.mouseClick(`${det} > summary`); await pause(40); }
      await pause(500);
      const end = await page.eval(s => { const d = document.querySelector(s); return { open: d.open, half: [...d.querySelectorAll('*')].filter(n => Number(getComputedStyle(n).opacity) < 0.99 && getComputedStyle(n).opacity !== '').length }; }, det);
      t.state('TRASH-06', 'five quick clicks end closed with nothing half faded', end.open === false && end.half === 0, JSON.stringify(end));
      o = await page.observe('trash03-idle', async () => {}, { ms: 1500, frames: 0 });
      t.still('TRASH-03', 'still: the disabled button and its text do not animate', o, { on: /data-restore-instance|wb-trash-row/ });
    } else t.info('TRASH-06', 'archived text', `not drawn: ${(await page.text('#wbTrashList')).slice(0, 160)}`);
    await page.eval(() => { const state = window.WhiteboxWorkspace.getState(); const i = state.trash.findIndex(x => x.id === 'terminal:fixture:archived1'); if (i >= 0) state.trash.splice(i, 1); return true; });
    await page.key('Escape'); await pause(300);

    // TRASH-03: "복원 중…" for a real archived terminal whose read is held back.
    await page.eval(i => window.WhiteboxWorkspace.trashInstance(i), second).catch(() => {});
    await page.waitFor(() => window.WhiteboxWorkspace.getState().trash.length === 1 && !window.WhiteboxWorkspace.getState().busy, 'the terminal in the trash', 20000).catch(() => {});
    await page.click('[data-action="trash"]'); await pause(600);
    if (await page.eval(() => { const b = document.querySelector('#wbTrashList [data-restore-instance]'); return Boolean(b && !b.disabled); })) {
      await fx.hold(app, 'terminals:get'); await fx.hold(app, 'terminals:restart'); await fx.hold(app, 'terminals:reconnect');
      o = await page.observe('trash03-restoring', () => page.click('#wbTrashList [data-restore-instance]'), { ms: 1200, frames: 3 });
      const busy = await page.eval(() => { const b = document.querySelector('#wbTrashList [data-restore-instance]'); return b ? { text: b.textContent.trim(), busy: b.getAttribute('aria-busy'), disabled: b.disabled } : null; });
      t.state('TRASH-03', '"복원 중…" is shown on the button while it waits', Boolean(busy && (/복원 중/.test(busy.text) || busy.busy === 'true')), JSON.stringify(busy), await page.shot('trash03-restoring'));
      t.moves('TRASH-03', 'the word on the button rolls to "복원 중…"', o, { on: /button/ });
      t.still('TRASH-03', 'the row itself and the disabled look do not fade or move', o, { on: /wb-trash-row|li/, allow: /color|background|button/ });
      for (const c of ['terminals:get', 'terminals:restart', 'terminals:reconnect']) await fx.pass(app, c);
      await page.waitFor(() => window.WhiteboxWorkspace.getState().trash.length === 0, 'restored', 20000).catch(() => {});
      t.state('TRASH-03', 'when the answer comes the terminal is restored', (await page.eval(() => window.WhiteboxWorkspace.getState().trash.length)) === 0, '');
    } else t.info('TRASH-03', '"복원 중…"', 'the real archived terminal was not restorable here');
    await page.key('Escape'); await pause(200);
    await app.control('ipcClear');
  },
};
