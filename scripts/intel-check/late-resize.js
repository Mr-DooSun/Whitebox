// late-resize.js <before|after>: the whole workspace check with the last new shell's resize held back,
// without ("before") or with ("after") the added wait. Temporary; for the fork's Intel check only.
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const wait = "      // A resize after the output lets bash redraw a wrapped prompt over that output.\n      await checkFittedPanes();\n";
let s = fs.readFileSync('scripts/terminal-workspace-check.js', 'utf8');
const once = (from, to) => { if (s.split(from).length !== 2) throw new Error('Anchor: ' + from.slice(0, 60)); s = s.replace(from, () => to); };
if (process.argv[2] === 'before') once(wait, ''); else once(wait, wait);
const at = 'const beforeMountFailure = manager.list().length;';
const before = process.argv[2] === 'before';
// The resize is let go right after the output is seen on screen, or after 3 s when the test waits for it first.
once(at, at + `
    { const known = new Set(manager.list().map(item => item.id)), real = manager.resize.bind(manager), held = [];
      globalThis.letResizeGo = why => { for (const args of held.splice(0)) { console.log('LATE RESIZE ' + args[1] + 'x' + args[2] + ' ' + why); real(...args); } };
      manager.resize = (id, cols, rows) => { if (known.has(id)) return real(id, cols, rows);
        held.push([id, cols, rows]); ${before ? '' : "setTimeout(() => globalThis.letResizeGo('before-command'), 3000);"} return { ok: true, cols, rows }; }; }`);
once('staleCollaborationFrameOnce = oldFrame;', "globalThis.letResizeGo('after-output'); staleCollaborationFrameOnce = oldFrame;");
const file = path.join('scripts', 'late-resize-workspace-check.js'); fs.writeFileSync(file, s);
const run = spawnSync('npx', ['electron', file], { encoding: 'utf8', maxBuffer: 1e9 }); fs.unlinkSync(file);
const out = run.stdout + run.stderr, has = text => out.includes(text);
const lost = has('a fresh collaboration frame must contain the real command output'), passed = has('PASS real PTY');
console.log(JSON.stringify({ mode: process.argv[2], exit: run.status, late: (out.match(/LATE RESIZE .+/g) || []), lost, passed }));
if (process.argv[2] === 'before' ? !(lost && !passed) : !(passed && run.status === 0)) { console.log(out.slice(-6000)); process.exit(1); }
