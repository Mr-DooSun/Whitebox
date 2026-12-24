'use strict';
// A stand-in "computer" for the phone page: serves the real page files of a
// checkout on loopback and answers the page's requests from a state object the
// scenario changes. No part of the app's own server runs.
const fs = require('fs');
const http = require('http');
const path = require('path');
const FILES = { '/': 'phone/index.html', '/phone.js': 'phone/phone.js', '/phone.css': 'phone/phone.css', '/motion.css': 'motion.css', '/motion.js': 'motion.js', '/chat-render.js': 'chat-render.js', '/chat.css': 'styles-terminal-chat.css' };
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8' };
async function startStandIn(checkout) {
  const renderer = path.join(checkout, 'renderer');
  const at = () => new Date().toISOString();
  const message = (id, role, text, more = {}) => ({ id, role, text, timestamp: at(), ...more });
  const state = {
    panels: [], list: { status: 200, body: null }, computers: { self: { name: 'mac' }, computers: [] },
    chat: { available: true, messages: [], revision: '1', state: 'idle', working: false, providerPid: 7, creationId: 'c', provider: 'claude', model: 'claude-fixture' },
    wait: {}, fail: {}, created: { surface_id: 's1' }, calls: [],
  };
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, 'http://x');
    const send = (status, value) => { response.writeHead(status, { 'content-type': 'application/json' }); response.end(JSON.stringify(value)); };
    const later = (name, fn) => setTimeout(fn, state.wait[name] || 0);
    if (url.pathname.startsWith('/api/')) {
      state.calls.push(`${request.method} ${url.pathname}`); if (state.calls.length > 400) state.calls.shift();
      request.resume();
      const name = url.pathname.slice(5);
      if (state.fail[name]) return void later(name, () => send(state.fail[name].status || 500, state.fail[name].body || { error: 'stand-in failure' }));
      if (name === 'list') return void later(name, () => (state.list.status === 200 ? send(200, { panels: state.panels }) : send(state.list.status, state.list.body || {})));
      if (name === 'computers') return send(200, state.computers);
      if (name === 'chat') return void later(name, () => send(200, state.chat)); // state.wait.chat = a slow connection
      if (name === 'chat/older') return send(200, { messages: [], older: null });
      if (name === 'chat/detail') return void later(name, () => send(200, { available: true, input: 'ls -la', output: 'total 0' }));
      if (name === 'chat/send') return void later(name, () => send(200, { ok: true, job: { midTurn: false } }));
      if (name === 'chat/file') return void later(name, () => send(200, { path: `/tmp/stand-in-${Date.now()}` }));
      if (name === 'commands') return send(200, { commands: [{ name: 'compact', insert: '/compact', description: 'compact', source: 'builtin' }] });
      if (name === 'push') return send(200, { public_key: 'key', on: false });
      if (name === 'new') return void later(name, () => send(200, state.created));
      return void later(name, () => send(200, { ok: true }));
    }
    if (url.pathname === '/icon.png') { response.writeHead(200, { 'content-type': 'image/png' }); return response.end(fs.readFileSync(path.join(renderer, 'phone', 'icon-192.png'))); }
    const file = FILES[url.pathname];
    if (!file) { response.writeHead(404); return response.end(); }
    response.writeHead(200, { 'content-type': TYPES[file.split('.').pop()], 'cache-control': 'no-store' });
    response.end(fs.readFileSync(path.join(renderer, file), 'utf8').replace('__WHITEBOX_HOST__', 'mac'));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  const bump = more => { state.chat = { ...state.chat, ...more, revision: String(Number(state.chat.revision) + 1) }; };
  return { state, url, message, bump, close: () => new Promise(resolve => { server.closeAllConnections?.(); server.close(resolve); }) };
}
module.exports = { startStandIn };
