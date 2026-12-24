'use strict';
// Motion verification harness. Launches the real, unmodified Whitebox main.js
// of a checkout invisibly, the same way scripts/repro-check does (its launcher
// file is reused as is): fresh profile, fake HOME, environment built from
// scratch, WHITEBOX_TEST_INSTANCE=1, an invisible, unfocusable, click-through
// window, no notifications, no Dock icon. Input goes through the DevTools
// protocol, so the owner's screen, keyboard and running Whitebox are not used.
//
// Differences from repro-check, all on the test app only:
// - three Chromium switches keep a window that nobody sees painting at full
//   rate (otherwise requestAnimationFrame stops and no motion can be observed);
// - focus is emulated, so keyboard events reach the page;
// - `prefers-reduced-motion` is emulated per run.
const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const { spawn, execFileSync } = require('child_process');

const REAL_HOME = os.userInfo().homedir;
const LIVE_PROFILE = path.join(REAL_HOME, 'Library', 'Application Support');
const UID = os.userInfo().uid;
const LAUNCHER = path.resolve(__dirname, 'launcher-main.js');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const electronBin = dir => path.join(dir, 'node_modules', 'electron', 'dist', 'Electron.app', 'Contents', 'MacOS', 'Electron');

function honorsTestInstance(dir) {
  let main = '';
  try { main = fs.readFileSync(path.join(dir, 'main.js'), 'utf8'); } catch { return false; }
  return /WHITEBOX_TEST_INSTANCE\s*===\s*'1'/.test(main) && /isolatedTestInstance\s*\|\|\s*app\.requestSingleInstanceLock\(/.test(main);
}

function reservePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => resolve(port)); });
  });
}

// ---------------------------------------------------------------- processes (ported from repro-check)
function psRows() {
  const out = execFileSync('/bin/ps', ['-axo', 'pid=,ppid=,command='], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  return out.split('\n').map(l => l.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/)).filter(Boolean).map(m => ({ pid: +m[1], ppid: +m[2], cmd: m[3] }));
}
function cwdMap() {
  const map = new Map();
  let out = '';
  try { out = execFileSync('/usr/sbin/lsof', ['-nP', '-a', '-d', 'cwd', '-u', String(UID), '-Fpn'], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }); }
  catch (e) { out = e.stdout || ''; }
  let pid = null;
  for (const line of out.split('\n')) {
    if (line.startsWith('p')) pid = Number(line.slice(1));
    else if (line.startsWith('n') && pid) map.set(pid, line.slice(1));
  }
  return map;
}
function protectedPids(rows) {
  const by = new Map(rows.map(r => [r.pid, r]));
  const out = new Set([process.pid, process.ppid]);
  let cur = by.get(process.ppid);
  for (let i = 0; cur && i < 50; i++) { out.add(cur.pid); cur = by.get(cur.ppid); }
  return out;
}
const under = (p, dir) => p === dir || p.startsWith(dir + '/');
function runProcesses(run, extraRoots = []) {
  const rows = psRows(), cwd = cwdMap(), guard = protectedPids(rows);
  const children = new Map();
  for (const r of rows) { if (!children.has(r.ppid)) children.set(r.ppid, []); children.get(r.ppid).push(r.pid); }
  const alive = new Set(rows.map(r => r.pid));
  const roots = new Set(extraRoots.filter(p => p && alive.has(p)));
  const names = cmd => [run.runDir, run.shortTmp].some(d => cmd.includes(d + '/') || cmd.includes(d + ' ') || cmd.endsWith(d));
  for (const r of rows) {
    if (guard.has(r.pid)) continue;
    const c = cwd.get(r.pid) || '';
    if (names(r.cmd) || under(c, run.runDir) || under(c, run.shortTmp)) roots.add(r.pid);
  }
  const all = new Set();
  const walk = pid => { if (all.has(pid)) return; all.add(pid); for (const ch of children.get(pid) || []) walk(ch); };
  roots.forEach(walk);
  const by = new Map(rows.map(r => [r.pid, r]));
  const kill = [], spared = [];
  for (const pid of all) {
    if (guard.has(pid)) continue;
    const c = cwd.get(pid) || '';
    // Never anything that works in the real profile (the live app's Terminal Host).
    if (under(c, LIVE_PROFILE)) { spared.push(pid); continue; }
    kill.push({ pid, cmd: (by.get(pid)?.cmd || '').slice(0, 90), cwd: c });
  }
  return { kill, spared };
}
async function cleanupRun(run, electronPid) {
  const killed = new Set();
  for (const round of [0, 1]) {
    const { kill } = runProcesses(run, round === 0 ? [electronPid] : []);
    for (const p of kill) { try { process.kill(p.pid, 'SIGTERM'); killed.add(p.pid); } catch {} }
    await pause(round === 0 ? 2000 : 1000);
  }
  let left = runProcesses(run).kill;
  for (const p of left) { try { process.kill(p.pid, 'SIGKILL'); killed.add(p.pid); } catch {} }
  if (left.length) await pause(1200);
  left = runProcesses(run);
  return { killed: killed.size, leftovers: left.kill.map(p => `${p.pid} ${p.cmd}`), spared: left.spared };
}

// ---------------------------------------------------------------- CDP
async function openSocket(url) {
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const pending = new Map(); const listeners = new Map();
  socket.addEventListener('message', event => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); msg.error ? p.reject(new Error(`${p.method}: ${msg.error.message}`)) : p.resolve(msg.result); }
    else if (msg.method) for (const fn of listeners.get(msg.method) || []) fn(msg.params);
  });
  // A window that closes (an answered popup) must not leave a call waiting for ever.
  let gone = false;
  socket.addEventListener('close', () => { gone = true; for (const p of pending.values()) p.reject(new Error(`${p.method}: the window closed`)); pending.clear(); });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    if (gone) return reject(new Error(`${method}: the window closed`));
    const id = ++seq;
    const timer = setTimeout(() => { if (pending.delete(id)) reject(new Error(`${method}: no reply in 30 s`)); }, 30000);
    pending.set(id, { resolve: value => { clearTimeout(timer); resolve(value); }, reject: error => { clearTimeout(timer); reject(error); }, method });
    try { socket.send(JSON.stringify({ id, method, params })); } catch (error) { pending.delete(id); clearTimeout(timer); reject(error); }
  });
  const on = (method, fn) => { if (!listeners.has(method)) listeners.set(method, []); listeners.get(method).push(fn); };
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (result.exceptionDetails) throw new Error('eval: ' + (result.exceptionDetails.exception?.description || result.exceptionDetails.text));
    return result.result.value;
  };
  return { send, on, evaluate, close: () => { try { socket.close(); } catch {} } };
}
async function listTargets(port) { try { return await fetch(`http://127.0.0.1:${port}/json`).then(r => r.json()); } catch { return []; } }
async function waitTarget(port, test, child, label, timeoutMs = 60000) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    if (child && child.exitCode != null) throw new Error(`Electron exited while waiting for ${label} (see electron.log)`);
    const found = (await listTargets(port)).find(item => item.type === 'page' && test(item.url || ''));
    if (found) return found;
    await pause(200);
  }
  throw new Error(`no page target for ${label}`);
}

// ---------------------------------------------------------------- the in-page probe
// Records what the eye would see as motion, without knowing how it was built:
// every CSS transition, CSS animation and script animation that starts while it
// records, plus frame timing and, for chosen elements, opacity / place per frame.
const PROBE = `(() => {
  if (window.__mv) return true;
  const describe = el => {
    if (!el || !el.tagName) return '';
    let s = el.tagName.toLowerCase();
    if (el.id) s += '#' + el.id;
    const cls = typeof el.className === 'string' ? el.className.trim().split(/\\s+/).filter(Boolean).slice(0, 3) : [];
    if (cls.length) s += '.' + cls.join('.');
    for (const a of el.attributes || []) if (/^data-(action|instance|project-id|group-id|terminal-id|settings-page|drag-terminal|chat|row|id|kind|surface)/.test(a.name)) s += '[' + a.name + (a.value ? '=' + a.value.slice(0, 24) : '') + ']';
    return s;
  };
  const pathOf = el => { const parts = []; for (let n = el, i = 0; n && n.tagName && i < 4; n = n.parentElement, i++) parts.unshift(describe(n)); return parts.join(' > '); };
  const info = a => {
    const effect = a.effect, timing = effect && effect.getTiming ? effect.getTiming() : {};
    let props = [];
    try { props = [...new Set(effect.getKeyframes().flatMap(k => Object.keys(k)).filter(k => !['offset', 'easing', 'composite', 'computedOffset'].includes(k)))]; } catch {}
    const kind = a.constructor && a.constructor.name || 'Animation';
    return {
      kind, name: a.animationName || a.transitionProperty || '', props,
      duration: typeof timing.duration === 'number' ? Math.round(timing.duration) : timing.duration,
      delay: Math.round(timing.delay || 0), iterations: timing.iterations === Infinity ? 'infinite' : timing.iterations,
      easing: timing.easing || '', ct: Math.round(Number(a.currentTime) || 0), pseudo: effect && effect.pseudoElement || '',
      target: effect && effect.target ? pathOf(effect.target) : '', el: effect && effect.target ? describe(effect.target) : '',
      inDom: Boolean(effect && effect.target && effect.target.isConnected),
    };
  };
  let rec = null;
  const frame = now => {
    if (!rec) return;
    const t = Math.round((now - rec.t0) * 10) / 10;
    if (rec.last != null) { const d = now - rec.last; rec.deltas.push(Math.round(d * 10) / 10); }
    rec.last = now;
    let list = [];
    try { list = document.getAnimations(); } catch {}
    for (const a of list) {
      if (rec.seen.has(a)) continue;
      rec.seen.add(a);
      const item = info(a); item.t = t; item.pre = rec.frames === 0; item.ref = a;
      rec.animations.push(item);
    }
    rec.running.push(list.length);
    for (const tr of rec.track) {
      const el = typeof tr.sel === 'string' ? document.querySelector(tr.sel) : null;
      if (!el) { tr.samples.push({ t, gone: true }); continue; }
      const cs = getComputedStyle(el), r = el.getBoundingClientRect();
      tr.samples.push({ t, o: Math.round(parseFloat(cs.opacity) * 1000) / 1000, x: Math.round(r.left * 10) / 10, y: Math.round(r.top * 10) / 10, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, tr: cs.translate === 'none' ? '' : cs.translate, vis: cs.visibility === 'hidden' || cs.display === 'none' ? 0 : 1 });
    }
    rec.frames++;
    rec.raf = requestAnimationFrame(frame);
  };
  window.__mv = {
    describe, pathOf,
    start(track) {
      if (rec) cancelAnimationFrame(rec.raf);
      rec = { t0: performance.now(), last: null, deltas: [], frames: 0, seen: new WeakSet(), animations: [], running: [], track: (track || []).map(sel => ({ sel, samples: [] })) };
      // What is already running is not caused by the action that follows.
      try { for (const a of document.getAnimations()) { rec.seen.add(a); const item = info(a); item.t = 0; item.pre = true; rec.animations.push(item); } } catch {}
      rec.frames = 1;
      rec.raf = requestAnimationFrame(frame);
      return true;
    },
    stop() {
      if (!rec) return null;
      cancelAnimationFrame(rec.raf);
      const d = rec.deltas.slice().sort((a, b) => a - b);
      const out = {
        ms: Math.round(performance.now() - rec.t0),
        animations: rec.animations.map(({ ref, ...rest }) => ({ ...rest, state: ref ? ref.playState : '' })),
        frames: { count: rec.deltas.length, max: d.length ? d[d.length - 1] : 0, median: d.length ? d[Math.floor(d.length / 2)] : 0, over34: d.filter(x => x > 34).length, over50: d.filter(x => x > 50).length },
        runningMax: Math.max(0, ...rec.running), runningEnd: rec.running[rec.running.length - 1] || 0,
        track: rec.track,
        hidden: document.hidden, reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
      };
      rec = null;
      return out;
    },
    // Frames per second right now: proves that an invisible window still paints.
    fps(ms) { return new Promise(resolve => { let n = 0; const t0 = performance.now(); const tick = now => { n++; if (now - t0 >= ms) resolve(Math.round(n * 1000 / (now - t0))); else requestAnimationFrame(tick); }; requestAnimationFrame(tick); }); },
    rect(sel) { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; },
    shown(sel) { const el = typeof sel === 'string' ? document.querySelector(sel) : sel; if (!el || !el.getClientRects().length) return false; const cs = getComputedStyle(el); return cs.visibility !== 'hidden' && cs.display !== 'none' && parseFloat(cs.opacity) > 0.01; },
    id: () => window.WhiteboxWorkspace?.getState().activeId || '',
    text: id => { try { return window.WhiteboxTerminal.readTerminal(id || window.__mv.id()) || ''; } catch (e) { return ''; } },
    write: (id, text) => window.whitebox.terminalWrite(id || window.__mv.id(), text, { deliveryId: crypto.randomUUID() }),
  };
  return true;
})()`;

// ---------------------------------------------------------------- page API
function makePage(cdp, shotsDir, label) {
  fs.mkdirSync(shotsDir, { recursive: true });
  const shots = [];
  const toExpr = (fnOrExpr, args) => typeof fnOrExpr === 'function' ? `(${fnOrExpr.toString()})(...${JSON.stringify(args)})` : String(fnOrExpr);
  const ensure = () => cdp.evaluate(PROBE);
  const ev = async (fnOrExpr, ...args) => { await ensure(); return cdp.evaluate(toExpr(fnOrExpr, args)); };
  const safe = name => String(name).replace(/[^\w.-]+/g, '_');
  const shot = async name => {
    const r = await cdp.send('Page.captureScreenshot', { format: 'png' });
    const file = path.join(shotsDir, `${label ? label + '-' : ''}${safe(name)}.png`);
    fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
    shots.push(file);
    return file;
  };
  const waitFor = async (fnOrExpr, what, timeoutMs = 20000, ...args) => {
    const until = Date.now() + timeoutMs;
    let last;
    while (Date.now() < until) { try { if (await ev(fnOrExpr, ...args)) return true; } catch (e) { last = e; } await pause(120); }
    throw new Error(`timed out: ${what}${last ? ` (${String(last.message).slice(0, 120)})` : ''}`);
  };
  const center = async sel => {
    const r = await ev(s => { const el = document.querySelector(s); if (!el) return null; el.scrollIntoView?.({ block: 'nearest' }); return window.__mv.rect(s); }, sel);
    if (!r) throw new Error(`no element ${sel}`);
    return r;
  };
  const mouse = (type, x, y, extra = {}) => cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'none', buttons: 0, pointerType: 'mouse', ...extra });
  const cast = { on: false, frames: [], t0: 0 };
  cdp.on('Page.screencastFrame', params => {
    cdp.send('Page.screencastFrameAck', { sessionId: params.sessionId }).catch(() => {});
    if (cast.on) cast.frames.push({ at: Date.now() - cast.t0, data: params.data });
  });
  const KEYS = { Escape: 27, Enter: 13, Tab: 9, ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39, Backspace: 8, ' ': 32 };
  const page = {
    cdp: (method, params) => cdp.send(method, params),
    eval: ev, waitFor, shot, shots,
    click: sel => ev(s => { const el = document.querySelector(s); if (!el) return false; el.click(); return true; }, sel),
    text: sel => ev(s => { const el = document.querySelector(s); return el ? el.textContent : null; }, sel),
    shown: sel => ev(s => window.__mv.shown(s), sel),
    exists: sel => ev(s => Boolean(document.querySelector(s)), sel),
    // Real pointer: the page gets trusted events, :hover applies.
    hover: async sel => { const r = await center(sel); await mouse('mouseMoved', r.cx, r.cy); return r; },
    moveTo: (x, y) => mouse('mouseMoved', x, y),
    mouseClick: async sel => {
      const r = await center(sel);
      await mouse('mouseMoved', r.cx, r.cy);
      await mouse('mousePressed', r.cx, r.cy, { button: 'left', buttons: 1, clickCount: 1 });
      await mouse('mouseReleased', r.cx, r.cy, { button: 'left', buttons: 0, clickCount: 1 });
      return r;
    },
    press: (x, y) => mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 1 }),
    drag: (x, y) => mouse('mouseMoved', x, y, { button: 'left', buttons: 1 }),
    release: (x, y) => mouse('mouseReleased', x, y, { button: 'left', buttons: 0, clickCount: 1 }),
    key: async (key, { meta = false, ctrl = false, alt = false, shift = false } = {}) => {
      const code = KEYS[key] || key.toUpperCase().charCodeAt(0);
      const modifiers = (alt ? 1 : 0) | (ctrl ? 2 : 0) | (meta ? 4 : 0) | (shift ? 8 : 0);
      const base = { key, code: KEYS[key] ? key : `Key${key.toUpperCase()}`, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code, modifiers };
      await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
      if (key.length === 1 && !meta && !ctrl) await cdp.send('Input.dispatchKeyEvent', { type: 'char', ...base, text: key });
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
    },
    type: async text => { for (const ch of text) await cdp.send('Input.dispatchKeyEvent', { type: 'char', text: ch, key: ch }); },
    insertText: text => cdp.send('Input.insertText', { text }),
    // A Korean composition as the system input method sends it: growing
    // composing text, then the committed syllables.
    imeCompose: text => cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length }),
    imeCommit: text => cdp.send('Input.insertText', { text }),
    focusInfo: () => ev(() => { const el = document.activeElement; return el ? window.__mv.describe(el) : ''; }),
    // Record motion around one action. `act` is run after recording has begun;
    // `frames` screenshots are taken while it plays and one after it has ended.
    observe: async (name, act, { ms = 520, track = [], frames = 5, settle = 260 } = {}) => {
      // A screencast hands over the frames the compositor really produced,
      // without stopping the page the way a screenshot per frame does.
      cast.frames = []; cast.on = frames > 0 && !cdp.noEvents;
      if (cast.on) await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 72, everyNthFrame: 1 }).catch(() => { cast.on = false; });
      await ev(t => window.__mv.start(t), track);
      const t0 = Date.now();
      cast.t0 = t0;
      const actResult = await act();
      const burst = [];
      // No screencast on this window: a few screenshots instead (they slow its frames, so its frame numbers are not used).
      if (cdp.noEvents) for (let i = 0; i < frames && Date.now() - t0 < ms; i++) { try { const r = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 72 }); burst.push({ at: Date.now() - t0, data: r.data }); } catch {} }
      while (Date.now() - t0 < ms) await pause(20);
      const rec = await ev(() => window.__mv.stop());
      if (cast.on) await cdp.send('Page.stopScreencast').catch(() => {});
      cast.on = false;
      const got = cast.frames.slice(); cast.frames = [];
      if (cdp.noEvents && frames > 0) got.push(...burst);
      const files = [];
      const pick = got.length <= frames ? got : Array.from({ length: frames }, (_, i) => got[Math.round(i * (got.length - 1) / (frames - 1))]);
      pick.forEach((f, i) => { const file = path.join(shotsDir, `${label ? label + '-' : ''}${safe(name)}-f${i + 1}-${f.at}ms.jpg`); fs.writeFileSync(file, Buffer.from(f.data, 'base64')); files.push(file); });
      await pause(settle);
      const end = await shot(`${name}-end`);
      return { name, rec, frames: files, castFrames: got.length, end, actResult, started: motionOf(rec), tookMs: Date.now() - t0 };
    },
    fps: ms => ev(m => window.__mv.fps(m), ms || 500),
    // What a window recorded by itself since its page was created (see the launcher).
    sinceCreated: () => cdp.evaluate('window.__mv && window.__mv.stop ? window.__mv.stop() : null'),
  };
  return page;
}

// Animations that started because of the action: not running before it, not a
// status repeat. Each is { kind, name, props, duration, target, t }.
function motionOf(rec) {
  if (!rec) return [];
  return rec.animations.filter(a => !a.pre && a.iterations !== 'infinite');
}
const describeMotion = list => list.map(a => `${a.kind === 'CSSTransition' ? 'transition' : a.kind === 'CSSAnimation' ? 'animation' : 'script'}:${a.name || a.props.join('+')} ${a.duration}ms${a.delay ? `+${a.delay}` : ''} on ${a.el}${a.pseudo || ''}`);

// ---------------------------------------------------------------- launch
async function launchApp({ checkout, runDir, theme = 'dark', reduced = false, windowSize = null, extraPath = [], env: extraEnv = {}, language = 'ko' }) {
  checkout = fs.realpathSync(checkout);
  if (checkout.startsWith(LIVE_PROFILE)) throw new Error('refusing a checkout inside the live profile');
  if (!honorsTestInstance(checkout)) throw new Error(`main.js of ${checkout} does not honour WHITEBOX_TEST_INSTANCE`);
  if (!fs.existsSync(electronBin(checkout))) throw new Error(`${checkout} has no Electron: run npm ci and node node_modules/electron/install.js there`);
  fs.rmSync(runDir, { recursive: true, force: true });
  const home = path.join(runDir, 'home'), userData = path.join(runDir, 'profile', 'Whitebox'), launcher = path.join(runDir, 'launcher');
  const shortTmp = path.join(`/private/tmp/wbmv-${UID}`, `${process.pid}-${Math.random().toString(36).slice(2, 7)}`);
  for (const d of [home, userData, launcher, shortTmp, path.join(home, 'Library'), path.join(home, 'whitebox-workspace'), path.join(runDir, 'shots')]) fs.mkdirSync(d, { recursive: true });
  const version = JSON.parse(fs.readFileSync(path.join(checkout, 'package.json'), 'utf8')).version;
  fs.writeFileSync(path.join(launcher, 'package.json'), JSON.stringify({ name: 'whitebox-ai', productName: 'Whitebox', version, main: 'main.js' }, null, 2));
  fs.copyFileSync(LAUNCHER, path.join(launcher, 'main.js'));
  fs.writeFileSync(path.join(runDir, 'probe.js'), PROBE);
  // An empty zsh setup inside the fake HOME: a known prompt, none of the owner's.
  fs.writeFileSync(path.join(home, '.zshrc'), "PROMPT='%~ %# '\nunsetopt PROMPT_SP\n");
  const env = {
    HOME: home, USER: os.userInfo().username, LOGNAME: os.userInfo().username, SHELL: '/bin/zsh',
    LANG: process.env.LANG || 'ko_KR.UTF-8', TMPDIR: shortTmp + '/',
    PATH: [...extraPath, '/opt/homebrew/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(':'),
    WHITEBOX_TEST_INSTANCE: '1', WHITEBOX_BRIDGE_HOME: home, REPRO_APP_ROOT: checkout, DISABLE_AUTOUPDATER: '1', MV_RUN_DIR: runDir, MV_REDUCED: reduced ? '1' : '0', MV_THEME: theme,
    // The phone page, if a scenario switches it on, listens on loopback only: no Tailscale, no other device.
    WHITEBOX_PHONE_WEB_HOST: '127.0.0.1', WHITEBOX_PHONE_WEB_PORT: String(await reservePort()),
    __CF_USER_TEXT_ENCODING: process.env.__CF_USER_TEXT_ENCODING || '', ...extraEnv,
  };
  env['TM' + 'UX_TMPDIR'] = shortTmp;
  const problems = [];
  for (const p of [userData, home, runDir]) if (p.startsWith(LIVE_PROFILE)) problems.push(`live profile path ${p}`);
  if (env.HOME === REAL_HOME) problems.push('HOME is the real home');
  if (env.PATH.includes('.whitebox')) problems.push('PATH has the live adapter');
  for (const key of Object.keys(env)) if (/^(CLAUDE|WHITEBOX_PANEL|WHITEBOX_SURFACE|CMUX|ANTHROPIC)/.test(key)) problems.push(`leaked variable ${key}`);
  if (problems.length) throw new Error('isolation check failed: ' + problems.join('; '));
  const port = await reservePort();
  const out = fs.openSync(path.join(runDir, 'electron.log'), 'a');
  const switches = ['--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'];
  const child = spawn(electronBin(checkout), [launcher, `--remote-debugging-port=${port}`, `--user-data-dir=${userData}`, ...switches], { cwd: runDir, env, stdio: ['ignore', out, out], detached: false });
  const run = { runDir, shortTmp, home, userData, port, child, checkout, phonePort: Number(env.WHITEBOX_PHONE_WEB_PORT) };
  // The launcher's control port: windows the debugging port does not list, the quiet menu-bar icon, the folder dialog.
  let controlPort = 0;
  const control = async (op, params = {}) => {
    for (let i = 0; i < 100 && !controlPort; i++) { try { controlPort = JSON.parse(fs.readFileSync(path.join(runDir, 'control.json'), 'utf8')).port; } catch { await pause(100); } }
    if (!controlPort) throw new Error('the launcher control port did not appear');
    const reply = await fetch(`http://127.0.0.1:${controlPort}/`, { method: 'POST', body: JSON.stringify({ op, ...params }) }).then(r => r.json());
    if (!reply.ok) throw new Error(`control ${op}: ${reply.error}`);
    return reply.result;
  };
  const nextFolder = name => { const folder = path.join(home, name); fs.mkdirSync(folder, { recursive: true }); fs.writeFileSync(path.join(runDir, 'next-folder.txt'), folder); return folder; };
  // A page object for a window by its Electron id, driven through the main process's own debugger.
  const windowPage = async (id, shotLabel = '') => {
    const cdp = {
      send: (method, params) => control('cdp', { id, method, params }),
      on: () => {}, noEvents: true,
      evaluate: async expression => {
        const result = await control('cdp', { id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true, userGesture: true } });
        if (result.exceptionDetails) throw new Error('eval: ' + (result.exceptionDetails.exception?.description || result.exceptionDetails.text));
        return result.result.value;
      },
    };
    await cdp.send('Page.enable').catch(() => {});
    await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference' }, { name: 'prefers-color-scheme', value: theme }] });
    return makePage(cdp, path.join(runDir, 'shots'), shotLabel);
  };
  const waitWindow = async (test, label, timeoutMs = 15000) => {
    const until = Date.now() + timeoutMs;
    while (Date.now() < until) { const found = (await control('windows')).find(w => test(w)); if (found) return found; await pause(150); }
    throw new Error(`no window for ${label}`);
  };
  const sha = (() => { try { return execFileSync('git', ['-C', checkout, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { return ''; } })();
  fs.writeFileSync(path.join(runDir, 'isolation.json'), JSON.stringify({ checkout, sha, version, userData, home, tmp: env.TMPDIR, port, pid: child.pid, theme, reduced, switches, at: new Date().toISOString() }, null, 2));
  const sockets = [];
  const attach = async (test, label, shotLabel = '', metrics = null) => {
    const target = await waitTarget(port, test, child, label);
    const cdp = await openSocket(target.webSocketDebuggerUrl);
    sockets.push(cdp);
    await cdp.send('Page.enable').catch(() => {});
    await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference' }, { name: 'prefers-color-scheme', value: theme }] });
    if (metrics) { await cdp.send('Emulation.setDeviceMetricsOverride', metrics); await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: Boolean(metrics.mobile) }).catch(() => {}); }
    const page = makePage(cdp, path.join(runDir, 'shots'), shotLabel);
    page.url = target.url;

    return page;
  };
  let closed = false;
  const close = async () => {
    if (closed) return { killed: 0, leftovers: [], spared: [] };
    closed = true;
    for (const s of sockets) s.close();
    try { child.kill('SIGTERM'); } catch {}
    await pause(1200);
    const cleanup = await cleanupRun(run, child.pid);
    try { fs.rmSync(shortTmp, { recursive: true, force: true }); } catch {}
    // The heavy profile is not evidence; logs, shots and results are.
    for (const d of [path.join(runDir, 'profile'), launcher]) fs.rmSync(d, { recursive: true, force: true });
    return cleanup;
  };
  try {
    const page = await attach(url => /renderer\/index\.html/.test(url), 'the main window');
    if (windowSize) await page.cdp('Emulation.setDeviceMetricsOverride', { width: windowSize[0], height: windowSize[1], deviceScaleFactor: 1, mobile: false });
    await page.waitFor('Boolean(window.WhiteboxWorkspace && window.WhiteboxTerminal)', 'app ready', 60000);
    await pause(1200);
    await page.eval(value => { const s = document.querySelector('#wbLanguage'); if (s && s.value !== value) { s.value = value; s.dispatchEvent(new Event('change', { bubbles: true })); } }, language);
    // Changing the language may reload the page.
    await pause(900);
    await page.waitFor('Boolean(window.WhiteboxWorkspace && window.WhiteboxTerminal && window.WhiteboxTheme && document.querySelector("#wbSpaces"))', 'app ready after language', 60000);
    await page.eval(value => window.WhiteboxTheme.setTheme(value), theme);
    await pause(500);
    const health = { fps: await page.fps(600), hidden: await page.eval(() => document.hidden), reduced: await page.eval(() => matchMedia('(prefers-reduced-motion: reduce)').matches), theme: await page.eval(() => document.documentElement.dataset.theme), size: await page.eval(() => [innerWidth, innerHeight]), motionHelper: await page.eval(() => Boolean(window.WhiteboxMotion)) };
    if (health.hidden || health.fps < 20) throw new Error(`the invisible window does not paint (hidden ${health.hidden}, ${health.fps} fps): motion cannot be observed`);
    if (health.reduced !== reduced || health.theme !== theme) throw new Error(`wrong run conditions ${JSON.stringify(health)}`);
    return { page, attach, close, run, health, sha, version, checkout, control, nextFolder, windowPage, waitWindow, home, userData, reduced, theme, targets: () => listTargets(port) };
  } catch (error) { await close(); throw error; }
}

// ---------------------------------------------------------------- workspace helpers
function workspaceApi(page) {
  const api = {
    sleep: pause,
    activeId: () => page.eval('window.__mv.id()'),
    terminalText: id => page.eval(i => window.__mv.text(i), id || ''),
    typeInto: (id, text) => page.eval((i, t) => window.__mv.write(i, t).then(() => true), id, text),
    state: () => page.eval(() => { const s = window.WhiteboxWorkspace.getState(); return JSON.parse(JSON.stringify(s)); }),
    newShell: async () => {
      const before = await page.eval('window.__mv.id()');
      await page.eval('window.WhiteboxWorkspace.createTerminal().then(() => true)');
      await page.waitFor(b => window.__mv.id() && window.__mv.id() !== b, 'new terminal', 30000, before);
      const id = await page.eval('window.__mv.id()');
      await page.waitFor(i => window.__mv.text(i).trim().length > 0, 'shell prompt', 30000, id);
      await pause(500);
      return id;
    },
  };
  return api;
}

module.exports = { launchApp, workspaceApi, motionOf, describeMotion, pause, cleanupRun, runProcesses };
