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
  try { win.setOpacity(0); } catch {}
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
