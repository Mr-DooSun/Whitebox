// Temporary: runs the released packaging test with a trace, then the changed one. Never merged.
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const root = path.resolve(__dirname, '..', '..'), tests = path.join(root, 'scripts/tests'), old = path.join(tests, 'ci-retries-released.js');
let source = cp.execFileSync('git', ['show', '3fdd12cc27374367dd50102ec94972f32e067def:scripts/tests/ci-retries.js'], { cwd: root, encoding: 'utf8' });
const swap = (a, b) => { if (source.split(a).length !== 2) throw new Error(`not once: ${a}`); source = source.replace(a, () => b); };
swap("const result = spawnSync('bash', ['-c', script]", "const started = Date.now(); const result = spawnSync('bash', ['-xc', script]");
swap("      return { code: result.status, builds", "      console.log(JSON.stringify({ ms: Date.now() - started, status: result.status, signal: result.signal, error: result.error?.message }), '\\nSTDOUT', result.stdout, '\\nSTDERR', result.stderr, '\\nFILES', spawnSync('/bin/ls', ['-laR', directory], { encoding: 'utf8' }).stdout);\n      return { code: result.status, builds");
fs.writeFileSync(old, source);
(async () => {
  let changed = 0;
  for (const [label, file] of [['released', old], ['changed', path.join(tests, 'ci-retries.js')]]) for (let turn = 1; turn <= 3; turn += 1) {
    const found = [], temp = fs.mkdtempSync(path.join(os.tmpdir(), 'whitebox-test-'));
    require(file).registerCiRetryTests({ test: (name, run) => found.push([name, run]), temp, root });
    const [, run] = found.find(([name]) => /Mac 패키징/u.test(name));
    try { await run(); console.log(`RESULT ${label} ${turn}: pass`); } catch (error) { console.log(`RESULT ${label} ${turn}: FAIL ${error.message}`); if (label === 'changed') changed += 1; }
  }
  fs.rmSync(old); process.exitCode = changed ? 1 : 0;
})();
