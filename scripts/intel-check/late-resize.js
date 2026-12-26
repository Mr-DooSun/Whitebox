// late-resize.js <before|after|plain-before|plain-after>: the whole workspace check, without ("before") or with ("after") the added wait.
// before/after: the new shell's resize is held; "before" lets it go once the output is on screen, "after" 3 s after the app asked for it.
// plain-*: nothing is held. Every mode prints when each resize came and whether bash redrew its prompt after the output.
// Temporary; for the fork's Intel check only.
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const mode = process.argv[2], fixed = mode.endsWith('after'), hold = !mode.startsWith('plain');
const wait = "      // A resize after the output lets bash redraw a wrapped prompt over that output.\n      await checkFittedPanes();\n";
let s = fs.readFileSync('scripts/terminal-workspace-check.js', 'utf8');
const once = (from, to) => { if (s.split(from).length !== 2) throw new Error('Anchor: ' + from.slice(0, 60)); s = s.replace(from, () => to); };
once(wait, fixed ? wait : '');
const at = 'const beforeMountFailure = manager.list().length;';
once(at, at + `
    const lateKnown = new Set(manager.list().map(item => item.id)), lateHeld = [], lateReal = manager.resize.bind(manager), lateStart = Date.now();
    const lateSay = text => console.log('LATE ' + (Date.now() - lateStart) + 'ms ' + text);
    const lateGo = () => { for (const args of lateHeld.splice(0)) { lateSay('resized ' + args[1] + 'x' + args[2]); lateReal(...args); } };
    manager.resize = (id, cols, rows) => { if (lateKnown.has(id)) return lateReal(id, cols, rows);
      lateSay('asked ' + id.slice(-8) + ' ' + cols + 'x' + rows); lateHeld.push([id, cols, rows]);
      ${hold ? (fixed ? 'setTimeout(lateGo, 3000);' : '') : 'lateGo();'} return { ok: true, cols, rows }; };`);
once('if (!submitted) throw rejectedFrame;', "lateSay('command accepted'); if (!submitted) throw rejectedFrame;");
once('const servedBefore = staleCollaborationFramesServed;', `lateSay('output on screen');
      ${hold && !fixed ? "for (let n = 0; n < 150 && !lateHeld.length; n++) await new Promise(resolve => setTimeout(resolve, 100)); lateGo(); await new Promise(resolve => setTimeout(resolve, 500));" : ''}
      const servedBefore = staleCollaborationFramesServed;`);
once('const after = await client.get(id, false);', `const after = await client.get(id, false); lateSay('captured');
      { const tail = String(manager.get(id, true).replay).split('PANEL_ENV=' + id).pop(); lateSay('redraws after the output: ' + (tail.match(/\\x1b\\[A/g) || []).length + ' ' + JSON.stringify(tail).slice(0, 700)); }
      manager.resize = lateReal; lateGo();`);
once('    if (chatFixture?.controller) {', "    console.log('LATEJOBS ' + JSON.stringify(globalThis.lateState?.() || null));\n    if (chatFixture?.controller) {");
once('const greeted=[];', "const greeted=[]; globalThis.lateState = () => ({ jobs: [...control.jobs.values()], frames: newIds.map(item => { const { text, ...rest } = control.frames.get(item) || {}; const live = manager.get(item); return { ...rest, text: String(text).slice(-300), live: live && { seq: live.outputSequence, cols: live.cols, rows: live.rows } }; }) });");
const file = path.join('scripts', 'late-resize-workspace-check.js'); fs.writeFileSync(file, s);
if (process.env.ONLY_WRITE) process.exit();
const run = spawnSync('npx', ['electron', file], { encoding: 'utf8', maxBuffer: 1e9 }); fs.unlinkSync(file);
const out = run.stdout + run.stderr, has = text => out.includes(text);
const lost = has('a fresh collaboration frame must contain the real command output'), passed = has('PASS real PTY');
console.log(JSON.stringify({ mode, exit: run.status, lost, passed })); console.log((out.match(/^LATE .+/gm) || []).join('\n'));
const good = mode === 'before' ? lost && !passed : mode === 'plain-before' ? true : passed && run.status === 0;
if (!good) {
  const start = Math.max(0, out.search(/^(AssertionError|Error|TypeError|panel-control)/m));
  console.log('FAILED WITH\n' + out.slice(start, start + 5000)); console.log('JOBS ' + (out.match(/^LATEJOBS .+/m) || [''])[0]); process.exit(1);
}
