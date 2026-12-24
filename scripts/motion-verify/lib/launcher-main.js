'use strict';
// Motion verification launcher. Loads the target Whitebox's own, unmodified
// main.js. Everything below changes only what leaves the test app, never what
// its pages do:
// - windows are invisible, unfocusable and click-through, no notifications, no
//   Dock icon (same as scripts/repro-check/lib/launcher-main.js);
// - the menu-bar icon is replaced by an object that draws nothing, so the
//   owner's menu bar is untouched, but its click still opens the real popover;
// - the native folder dialog answers with a prepared folder;
// - a loopback control port lets the harness reach windows that the debugging
//   port does not list (popup and popover are created with devTools off).
const fs = require('fs');
const http = require('http');
const path = require('path');
const Module = require('module');
const { EventEmitter } = require('events');
const electron = require('electron');
const { app, BrowserWindow, Notification, dialog } = electron;
const root = process.env.REPRO_APP_ROOT;
const runDir = process.env.MV_RUN_DIR;
if (!root || !runDir) { console.error('REPRO_APP_ROOT / MV_RUN_DIR missing'); process.exit(2); }
if (process.env.WHITEBOX_TEST_INSTANCE !== '1') { console.error('WHITEBOX_TEST_INSTANCE must be 1'); process.exit(2); }

const proto = BrowserWindow.prototype;
const quiet = win => {
  try { win.setOpacity(process.env.MV_VISIBLE === '1' ? 1 : 0); } catch {}
  try { win.setIgnoreMouseEvents(true); } catch {}
  try { win.setFocusable(false); } catch {}
};
const originalShowInactive = proto.showInactive;
proto.show = function show() { quiet(this); return originalShowInactive.call(this); };
proto.showInactive = function showInactive() { quiet(this); return originalShowInactive.call(this); };
proto.focus = function focus() {};
proto.moveTop = function moveTop() {};
app.focus = function focus() {};
if (Notification) Notification.prototype.show = function show() {};
app.whenReady().then(() => { try { app.dock?.hide(); } catch {} });

// ---- no network: the test app asks no outside server (its startup update check would ask GitHub)
const offline = () => {
  const realFetch = electron.net.fetch.bind(electron.net);
  electron.net.fetch = (input, ...rest) => { const url = String(input && input.url || input); return /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])[:/]/.test(url) ? realFetch(input, ...rest) : Promise.reject(new Error('motion-verify: no outside network')); };
};
try { offline(); } catch { app.whenReady().then(() => { try { offline(); } catch (error) { console.error('offline patch failed', error); } }); }

// ---- menu-bar icon that draws nothing
const trays = [];
class QuietTray extends EventEmitter {
  constructor() {
    super();
    this.destroyed = false;
    trays.push(this);
    return new Proxy(this, { get: (target, key) => key in target ? target[key] : () => {} });
  }
  getBounds() { return { x: 1200, y: 0, width: 24, height: 24 }; }
  isDestroyed() { return this.destroyed; }
  destroy() { this.destroyed = true; }
}
const patched = new Proxy(electron, { get: (target, key) => key === 'Tray' ? QuietTray : target[key] });
const load = Module._load;
Module._load = function patchedLoad(request, ...rest) { return request === 'electron' ? patched : load.call(this, request, ...rest); };

// ---- folder dialog
const real = dialog.showOpenDialog.bind(dialog);
dialog.showOpenDialog = async (...args) => {
  const file = path.join(runDir, 'next-folder.txt');
  let folder = '';
  try { folder = fs.readFileSync(file, 'utf8').trim(); fs.unlinkSync(file); } catch {}
  if (folder) return { canceled: false, filePaths: [folder] };
  return { canceled: true, filePaths: [] }; // never show a real dialog on the owner's screen
};
void real;

// ---- stand-in answers for the pages' requests (fixture runs only)
// The harness can hold a channel's answer back, replace it, make it fail, or
// change the real answer; and it can push an event to a page. Nothing here runs
// unless the harness asks for it by name.
const ipcRules = new Map(), ipcCalls = new Map(), ipcWaiting = new Map(), ipcLast = new Map();
const realHandle = electron.ipcMain.handle.bind(electron.ipcMain);
electron.ipcMain.handle = (channel, handler) => realHandle(channel, async (event, ...args) => {
  const calls = ipcCalls.get(channel) || []; calls.push(args); if (calls.length > 50) calls.shift(); ipcCalls.set(channel, calls);
  const rule = ipcRules.get(channel);
  if (!rule) return handler(event, ...args);
  if (rule.mode === 'answer') return rule.value;
  if (rule.mode === 'error') throw new Error(rule.value || 'stand-in failure');
  if (rule.mode === 'hold') { await new Promise(resolve => { const list = ipcWaiting.get(channel) || []; list.push(resolve); ipcWaiting.set(channel, list); }); const after = ipcRules.get(channel); if (after && after.mode === 'answer') return after.value; if (after && after.mode === 'error') throw new Error(after.value || 'stand-in failure'); return handler(event, ...args); }
  if (rule.mode === 'map') return rule.fn(await handler(event, ...args), args);
  if (rule.mode === 'watch') { const result = await handler(event, ...args); ipcLast.set(channel, result); return result; }
  return handler(event, ...args);
});
const release = channel => { const list = ipcWaiting.get(channel) || []; ipcWaiting.delete(channel); list.forEach(resolve => resolve()); return list.length; };

// ---- control port
const attached = new Set();
async function cdp(win, method, params) {
  const dbg = win.webContents.debugger;
  if (!attached.has(win.id)) { try { if (!dbg.isAttached()) dbg.attach('1.3'); } catch {} attached.add(win.id); win.once('closed', () => attached.delete(win.id)); }
  return dbg.sendCommand(method, params || {});
}
// Popup, popover and pulled-out windows start recording as soon as their page
// exists, so an entrance that plays before the harness can attach is not missed.
let probe = '';
try { probe = fs.readFileSync(path.join(runDir, 'probe.js'), 'utf8'); } catch {}
app.on('web-contents-created', (_event, contents) => {
  // Windows created later (popup, popover, pulled-out, phone page) get the run's
  // reduced-motion and colour-scheme setting before their page loads, as the OS setting would apply.
  try {
    contents.debugger.attach('1.3');
    contents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: process.env.MV_REDUCED === '1' ? 'reduce' : 'no-preference' }, { name: 'prefers-color-scheme', value: process.env.MV_THEME === 'light' ? 'light' : 'dark' }] }).catch(() => {});
  } catch {}
  contents.on('dom-ready', () => {
    const url = contents.getURL();
    if (!probe || !/attention-popup|tray-popover|detached\.html/.test(url)) return;
    contents.executeJavaScript(`${probe}; window.__mv.start(['#popupCard', '#card']); true`, true).catch(() => {});
  });
});
// A plain page in a quiet window: the phone page, as a browser on the phone would load it.
const extra = [];
function openPage({ url, width = 390, height = 844 }) {
  const win = new BrowserWindow({ width, height, show: false, webPreferences: { partition: `mv-${Date.now()}`, contextIsolation: true, sandbox: true } });
  extra.push(win);
  win.loadURL(url);
  win.showInactive();
  return win.id;
}
const windows = () => BrowserWindow.getAllWindows().filter(w => !w.isDestroyed()).map(w => ({ id: w.id, url: w.webContents.getURL(), bounds: w.getBounds(), visible: w.isVisible(), title: w.getTitle() }));
const ops = {
  windows: async () => windows(),
  cdp: async ({ id, method, params }) => { const win = BrowserWindow.fromId(id); if (!win) throw new Error(`no window ${id}`); return cdp(win, method, params); },
  input: async ({ id, event }) => { BrowserWindow.fromId(id).webContents.sendInputEvent(event); return true; },
  tray: async ({ event = 'click' }) => {
    const tray = trays.filter(t => !t.destroyed).pop();
    if (!tray) return { ok: false, why: 'no tray' };
    const bounds = tray.getBounds();
    tray.emit(event, {}, bounds, { x: bounds.x + 12, y: bounds.y + 12 });
    return { ok: true, trays: trays.length };
  },
  trays: async () => trays.map(t => ({ destroyed: t.destroyed })),
  openPage: async msg => openPage(msg),
  closeWindow: async ({ id }) => { BrowserWindow.fromId(id)?.close(); return true; },
  ipc: async ({ channel, mode, value, fn }) => { if (mode === 'pass') ipcRules.delete(channel); else ipcRules.set(channel, { mode, value, fn: fn ? (0, eval)(`(${fn})`) : null }); return true; },
  ipcRelease: async ({ channel, mode, value }) => { if (mode) ipcRules.set(channel, { mode, value }); else ipcRules.delete(channel); return release(channel); },
  ipcClear: async () => { ipcRules.clear(); return [...ipcWaiting.keys()].map(release).length; },
  ipcCalls: async ({ channel }) => ipcCalls.get(channel) || [],
  // What is really on the window's surface: colours at some points, several times in a row.
  pixels: async ({ id, points, count = 1, gapMs = 0 }) => {
    const win = BrowserWindow.fromId(id), out = [];
    for (let n = 0; n < count; n++) {
      const image = await win.webContents.capturePage(), size = image.getSize(), bitmap = image.toBitmap(), [cw, ch] = win.getContentSize();
      const sx = size.width / cw, sy = size.height / ch;
      out.push({ t: Date.now(), px: points.map(p => { const x = Math.max(0, Math.min(size.width - 1, Math.round(p.x * sx))), y = Math.max(0, Math.min(size.height - 1, Math.round(p.y * sy))), i = (y * size.width + x) * 4; return [bitmap[i + 2], bitmap[i + 1], bitmap[i]]; }) });
      if (gapMs) await new Promise(resolve => setTimeout(resolve, gapMs));
    }
    return out;
  },
  ipcChannels: async () => [...ipcCalls.keys()],
  ipcLast: async ({ channel }) => ipcLast.get(channel) ?? null,
  send: async ({ channel, payload, id }) => { const list = id ? [BrowserWindow.fromId(id)] : BrowserWindow.getAllWindows().filter(w => !w.isDestroyed() && /index\.html/.test(w.webContents.getURL())); list.forEach(w => w.webContents.send(channel, payload)); return list.length; },
};
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', chunk => { body += chunk; });
  req.on('end', async () => {
    let out;
    try { const msg = JSON.parse(body || '{}'); out = { ok: true, result: await ops[msg.op](msg) }; }
    catch (error) { out = { ok: false, error: String(error && error.message || error) }; }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(out === undefined ? null : out));
  });
});
server.listen(0, '127.0.0.1', () => fs.writeFileSync(path.join(runDir, 'control.json'), JSON.stringify({ port: server.address().port, pid: process.pid })));

require(path.join(root, 'main.js'));
