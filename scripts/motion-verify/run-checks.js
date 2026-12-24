#!/usr/bin/env node
'use strict';
// Motion verification: run the five release checks of a Whitebox checkout as
// separate commands, a few at a time, and keep one log per command.
//
//   node scripts/motion-verify/run-checks.js <checkout> <out-dir> [--jobs 3] [--only <npm script>] [--user-zsh] [--repeat N] [--match <text>]
//
// Each `a && b && c` npm script is split at `&&`, so one failure does not hide
// the rest. By default the commands get an empty ZDOTDIR, because the owner's
// own zsh setup prints a prompt that some terminal checks do not expect;
// --user-zsh leaves the environment alone to show that difference.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const args = process.argv.slice(2);
const flag = name => { const i = args.indexOf(name); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
const bool = name => { const i = args.indexOf(name); if (i < 0) return false; args.splice(i, 1); return true; };
const jobs = Number(flag('--jobs') || 3);
const only = flag('--only');
const repeat = Number(flag('--repeat') || 1);
const match = flag('--match');
const userZsh = bool('--user-zsh');
const [checkout, outDir] = args.map(a => path.resolve(a));
if (!checkout || !outDir) { console.error('usage: run-checks.js <checkout> <out-dir> [--jobs 3] [--only script] [--user-zsh] [--repeat N] [--match text]'); process.exit(2); }

const SCRIPTS = ['check:source', 'test', 'test:workspace', 'test:attention-popup', 'check:package'];
const pkg = JSON.parse(fs.readFileSync(path.join(checkout, 'package.json'), 'utf8'));
const expand = (name, seen = []) => {
  const text = pkg.scripts[name];
  if (!text) throw new Error(`no npm script ${name}`);
  return text.split('&&').map(s => s.trim()).filter(Boolean).flatMap(cmd => {
    const m = cmd.match(/^npm run ([\w:-]+)$/);
    return m && !seen.includes(m[1]) ? expand(m[1], [...seen, name]) : [cmd];
  });
};
let list = [];
for (const name of (only ? [only] : SCRIPTS)) expand(name).forEach((cmd, i) => list.push({ script: name, index: i + 1, cmd }));
if (match) list = list.filter(item => item.cmd.includes(match));
if (repeat > 1) list = list.flatMap(item => Array.from({ length: repeat }, (_, r) => ({ ...item, attempt: r + 1 })));

fs.mkdirSync(outDir, { recursive: true });
const zdot = fs.mkdtempSync(path.join(os.tmpdir(), 'wbmv-zdot-'));
const env = { ...process.env, PATH: `${path.join(checkout, 'node_modules', '.bin')}:${process.env.PATH}` };
if (!userZsh) env.ZDOTDIR = zdot;
// Never let a session's own panel variables reach a test app.
for (const key of Object.keys(env)) if (/^(WHITEBOX_PANEL|WHITEBOX_SURFACE)/.test(key)) delete env[key];

const sha = require('child_process').execFileSync('git', ['-C', checkout, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const results = [];
const started = Date.now();
function runOne(item) {
  return new Promise(resolve => {
    const slug = `${item.script.replace(/[^\w]+/g, '-')}-${String(item.index).padStart(2, '0')}${item.attempt ? `-try${item.attempt}` : ''}`;
    const logFile = path.join(outDir, `${slug}.log`);
    const out = fs.openSync(logFile, 'w');
    const t0 = Date.now();
    const child = spawn('/bin/sh', ['-c', item.cmd], { cwd: checkout, env, stdio: ['ignore', out, out] });
    const timer = setTimeout(() => { try { child.kill('SIGKILL'); } catch {} }, 15 * 60 * 1000);
    child.on('exit', (code, signal) => {
      clearTimeout(timer);
      fs.closeSync(out);
      const text = fs.readFileSync(logFile, 'utf8');
      const fails = text.split('\n').filter(l => /^\s*(not ok|FAIL|✗|✖|AssertionError|Error:)/.test(l)).slice(0, 5);
      const row = { ...item, code, signal, seconds: Math.round((Date.now() - t0) / 100) / 10, log: logFile, load: os.loadavg()[0].toFixed(1), fails };
      results.push(row);
      console.log(`${code === 0 ? 'PASS' : 'FAIL'} ${String(row.seconds).padStart(6)}s  ${item.script}#${item.index}${item.attempt ? ` try${item.attempt}` : ''}  ${item.cmd}`);
      if (code !== 0) fails.forEach(f => console.log(`        ${f.trim().slice(0, 200)}`));
      resolve();
    });
  });
}
(async () => {
  console.log(`checkout ${checkout} @ ${sha}  jobs ${jobs}  zsh ${userZsh ? 'user setup' : 'empty ZDOTDIR'}  load ${os.loadavg().map(n => n.toFixed(1)).join(' ')}`);
  const queue = list.slice();
  await Promise.all(Array.from({ length: jobs }, async () => { while (queue.length) await runOne(queue.shift()); }));
  // A failure next to other jobs may be a clash (a shared port), not a defect:
  // run each failed command once more by itself and keep both results.
  const firstFailed = results.filter(r => r.code !== 0);
  for (const row of firstFailed) {
    console.log(`again, alone: ${row.cmd}`);
    const before = results.length;
    await runOne({ script: row.script, index: row.index, cmd: row.cmd, attempt: `${row.attempt || 1}-alone` });
    row.alone = results[before].code === 0 ? 'pass' : 'fail';
    results[before].rerunOf = true;
  }
  fs.rmSync(zdot, { recursive: true, force: true });
  const failed = results.filter(r => r.code !== 0 && !r.rerunOf);
  const byScript = {};
  for (const r of results) { if (r.rerunOf) continue; const s = byScript[r.script] ||= { pass: 0, fail: 0, failAlone: 0 }; r.code === 0 ? s.pass++ : s.fail++; if (r.alone === 'fail') s.failAlone++; }
  const summary = { checkout, sha, jobs, zsh: userZsh ? 'user' : 'empty ZDOTDIR', startedAt: new Date(started).toISOString(), seconds: Math.round((Date.now() - started) / 1000), byScript, failed: failed.map(r => ({ script: r.script, index: r.index, attempt: r.attempt, cmd: r.cmd, code: r.code, alone: r.alone, log: r.log, fails: r.fails })), results };
  fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify(summary, null, 2));
  console.log(`\n${results.length - failed.length}/${results.length} commands passed in ${summary.seconds}s → ${path.join(outDir, 'summary.json')}`);
  console.log(JSON.stringify(byScript));
  for (const r of failed) console.log(`FAILED ${r.script}#${r.index} (alone: ${r.alone}) ${r.cmd}`);
  process.exit(failed.length ? 1 : 0);
})();
