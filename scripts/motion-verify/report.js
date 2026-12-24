#!/usr/bin/env node
'use strict';
// Motion verification report: one line per inventory row of docs/MOTION.md.
//   node scripts/motion-verify/report.js <result-dir> [--base <base-result-dir>] [--inventory <docs/MOTION.md>] [--out report.md]
// Row verdicts:
//   FAIL         a state or calm check failed, or (row is "done") described motion was not seen
//   pass         every check passed
//   base         only "motion" checks failed and the row is not "done" in this commit's inventory
//   not checked  no scenario touches the row (the reason is in scenarios/NOT-CHECKED.md)
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const flag = name => { const i = args.indexOf(name); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
const baseDir = flag('--base'), outFile = flag('--out');
let inventory = flag('--inventory');
const dir = path.resolve(args[0] || '.');

function load(root) {
  const out = [];
  if (!root || !fs.existsSync(root)) return out;
  for (const variant of fs.readdirSync(root)) {
    const vdir = path.join(root, variant);
    if (!fs.statSync(vdir).isDirectory()) continue;
    for (const scenario of fs.readdirSync(vdir)) { const file = path.join(vdir, scenario, 'result.json'); if (fs.existsSync(file)) out.push(JSON.parse(fs.readFileSync(file, 'utf8'))); }
  }
  return out;
}
const results = load(dir), base = load(baseDir && path.resolve(baseDir));
if (!results.length) { console.error(`no results under ${dir}`); process.exit(2); }
if (!inventory) inventory = path.join(results[0].checkout, 'docs', 'MOTION.md');
const rows = [];
try {
  for (const line of fs.readFileSync(inventory, 'utf8').split('\n')) {
    const cells = line.split('|').map(c => c.trim());
    if (/^[A-Z]+-\d+$/.test(cells[1] || '')) rows.push({ id: cells[1], what: cells[2], owner: cells[cells.length - 3], status: cells[cells.length - 2] });
  }
} catch {}
const reasons = {};
try { for (const line of fs.readFileSync(path.join(__dirname, 'scenarios', 'NOT-CHECKED.md'), 'utf8').split('\n')) { const m = line.match(/^\|\s*([A-Z]+-\d+(?:\s*,\s*[A-Z]+-\d+)*)\s*\|\s*(.+?)\s*\|\s*$/); if (m) for (const id of m[1].split(',')) reasons[id.trim()] = m[2]; } } catch {}

const byRow = list => { const map = new Map(); for (const r of list) for (const c of r.checks || []) { if (!map.has(c.row)) map.set(c.row, []); map.get(c.row).push({ ...c, variant: r.variant, scenario: r.scenario, fixture: Boolean(r.fixture) }); } return map; };
const now = byRow(results), was = byRow(base);
const verdict = (checks, status) => {
  if (!checks || !checks.filter(c => c.ok !== null).length) return 'not checked';
  const hard = checks.filter(c => c.ok === false && c.kind !== 'motion'), soft = checks.filter(c => c.ok === false && c.kind === 'motion');
  if (hard.length) return 'FAIL';
  if (soft.length) return status === 'done' ? 'FAIL' : 'no motion';
  // A row judged only with stand-in answers or pushed states is kept apart from a pass in the real app.
  if (checks.filter(c => c.ok !== null).every(c => c.fixture)) return 'pass (fixture)';
  return 'pass';
};
const lines = [];
const sha = [...new Set(results.map(r => r.sha))].join(', ');
lines.push(`# Motion verification`, '', `Commit: ${sha}  `, `Results: ${dir}  `, `Variants: ${[...new Set(results.map(r => r.variant))].join(', ')}  `, `Inventory: ${inventory}`, '');
const errors = results.filter(r => r.error);
lines.push(`Runs: ${results.length}, harness errors: ${errors.length}, leftover processes: ${results.filter(r => r.cleanup?.leftovers?.length).length}`, '');
for (const r of errors) lines.push(`- harness error in ${r.variant}/${r.scenario}: ${r.error.split('\n')[0]}`);
lines.push('', `| ID | Inventory | Verdict | ${baseDir ? 'Base | ' : ''}Checks (pass/all) | What was checked, failed checks, or the reason | One frame or screenshot |`, `|---|---|---|${baseDir ? '---|' : ''}---|---|---|`);
const tally = {};
const all = rows.length ? rows : [...now.keys()].sort().map(id => ({ id, status: '?' }));
for (const row of all) {
  const checks = now.get(row.id) || [];
  const v = verdict(checks, row.status);
  tally[v] = (tally[v] || 0) + 1;
  const judged = checks.filter(c => c.ok !== null);
  const failed = checks.filter(c => c.ok === false);
  // A failed check that fails the same way on the base commit was there before this work.
  const baseFailed = new Set((was.get(row.id) || []).filter(c => c.ok === false && c.kind !== 'motion').map(c => c.name));
  const uniq = []; for (const c of failed) { const hit = uniq.find(u => u.name === c.name); if (hit) hit.variants.push(c.variant); else uniq.push({ ...c, variants: [c.variant] }); }
  const passedNames = [...new Set(checks.filter(c => c.ok === true).map(c => c.name.replace(/: (motion plays|length within .*|reduced motion shows the final state at once)$/, '')))];
  const detail = v === 'not checked' ? (reasons[row.id] || 'no scenario') : uniq.length ? uniq.slice(0, 3).map(c => `${baseFailed.has(c.name) ? '(same on base) ' : ''}[${c.variants.join(',')}] ${c.name}: ${c.note}`.slice(0, 260)).join(' · ') : passedNames.slice(0, 4).join('; ').slice(0, 260);
  const proof = (failed[0] || checks.find(c => c.evidence && c.evidence.length) || {}).evidence || [];
  const shown = proof.filter(Boolean)[Math.min(1, Math.max(0, proof.filter(Boolean).length - 1))] || '';
  lines.push(`| ${row.id} | ${row.status} | ${v} | ${baseDir ? verdict(was.get(row.id), 'base') + ' | ' : ''}${judged.length - failed.length}/${judged.length} | ${detail.replace(/\|/g, '/')} | ${shown} |`);
}
lines.push('', `Totals: ${Object.entries(tally).map(([k, n]) => `${k} ${n}`).join(', ')}`, '');
// Timing numbers side by side.
const perfOf = list => list.find(r => r.scenario === 'perf')?.metrics;
const p1 = perfOf(results), p0 = perfOf(base);
if (p1 || p0) {
  lines.push('## Timing', '', `| Measure | ${p0 ? 'Base | ' : ''}This commit |`, `|---|${p0 ? '---|' : ''}---|`);
  const brief = v => v == null ? '' : typeof v !== 'object' || Array.isArray(v) ? JSON.stringify(v) : Object.entries(v).map(([k, x]) => `${k} ${typeof x === 'object' ? JSON.stringify(x) : x}`).join(', ');
  for (const key of Object.keys(p1 || p0)) lines.push(`| ${key} | ${p0 ? brief(p0[key]) + ' | ' : ''}${brief((p1 || {})[key])} |`);
  lines.push('');
}
const text = lines.join('\n');
if (outFile) fs.writeFileSync(path.resolve(outFile), text + '\n');
console.log(text);
