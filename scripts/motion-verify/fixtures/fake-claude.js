'use strict';
// A stand-in for the Claude CLI inside the test app's terminal: no network, no
// AI, no account. It is started as `exec -a claude node fake-claude.js`, so the
// app's own process detection sees a `claude` process, and it writes the same
// two files the real CLI writes under HOME: sessions/<pid>.json and the
// conversation log projects/<folder>/<session>.jsonl. The harness then appends
// rows to that log to play a conversation.
//   MV_FAKE_DIR   folder for info.json (written here) and screen.txt (read here)
//   MV_FAKE_SEED  optional .jsonl with the conversation so far
const fs = require('fs');
const os = require('os');
const path = require('path');
const { randomUUID } = require('crypto');
const dir = process.env.MV_FAKE_DIR;
const home = os.homedir(), cwd = process.cwd();
const sessionId = randomUUID();
const projects = path.join(home, '.claude', 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'));
const transcript = path.join(projects, `${sessionId}.jsonl`);
const sessionFile = path.join(home, '.claude', 'sessions', `${process.pid}.json`);
fs.mkdirSync(projects, { recursive: true });
fs.mkdirSync(path.dirname(sessionFile), { recursive: true });
let last = null;
const row = (type, content, extra = {}) => {
  const uuid = randomUUID();
  const line = { type, uuid, parentUuid: last, sessionId, timestamp: new Date().toISOString(), cwd, message: { role: type, ...(type === 'assistant' ? { model: 'claude-fixture' } : {}), content, ...extra } };
  last = uuid;
  return JSON.stringify(line) + '\n';
};
let seed = '';
try { seed = fs.readFileSync(process.env.MV_FAKE_SEED, 'utf8').split('\n').filter(Boolean).map(text => { const item = JSON.parse(text); return row(item.type, item.content, item.extra); }).join(''); } catch {}
fs.writeFileSync(transcript, seed);
const status = value => fs.writeFileSync(sessionFile, JSON.stringify({ pid: process.pid, sessionId, cwd, startedAt, kind: 'interactive', status: value }));
const startedAt = Date.now();
status('idle');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'info.json'), JSON.stringify({ pid: process.pid, sessionId, transcript, sessionFile, last, cwd }));

const rule = '─'.repeat(Math.max(20, (process.stdout.columns || 80) - 2));
const idle = `${rule}\r\n❯ \r\n${rule}\r\n  ? for shortcuts`;
const draw = body => process.stdout.write(`\x1b[2J\x1b[H\x1b[?2004h${body}\r\n`);
draw(idle);
// The harness writes screen.txt to show another screen (a question, a working line); empty = idle.
let shown = '';
setInterval(() => {
  let text = '';
  try { text = fs.readFileSync(path.join(dir, 'screen.txt'), 'utf8'); } catch {}
  if (text === shown) return;
  shown = text;
  draw(text ? text.replace(/\r?\n/g, '\r\n') : idle);
}, 120);
// Rows appended by the harness continue from the last uuid in the file.
const tail = () => { try { const lines = fs.readFileSync(transcript, 'utf8').trim().split('\n'); return JSON.parse(lines[lines.length - 1]).uuid; } catch { return last; } };
process.stdin.setRawMode?.(true); process.stdin.setEncoding('utf8'); process.stdin.resume();
let draft = '';
process.stdin.on('data', data => {
  if (data.includes('\x03')) process.exit(0);
  draft += data.replace(/\x1b\[(?:200|201)~/g, '');
  if (!draft.includes('\r')) return;
  const text = draft.split('\r')[0]; draft = '';
  if (!text.trim() || /^\d$/.test(text.trim())) { fs.appendFileSync(path.join(dir, 'keys.log'), JSON.stringify(text) + '\n'); return; }
  // What was sent becomes a row of the log, as the real CLI does.
  last = tail();
  fs.appendFileSync(transcript, row('user', text));
  fs.appendFileSync(path.join(dir, 'keys.log'), JSON.stringify(text) + '\n');
});
