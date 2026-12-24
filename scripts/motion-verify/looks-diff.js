#!/usr/bin/env node
'use strict';
// Compare the resting looks of two commits (scenario "looks").
//   node scripts/motion-verify/looks-diff.js <base result dir> <new result dir> [--out file.md]
// For each variant and state: elements matched by tag and own text; reported
// when place or size differs by more than 1 px, the painted colour at an edge
// by more than 6 of 255, the text colour, opacity, font, or when an element
// with words is only on one side.
const fs = require('fs');
const path = require('path');
const [baseDir, newDir] = process.argv.slice(2);
const outAt = process.argv.indexOf('--out');
const rgb = text => { const m = /rgba?\(([^)]+)\)/.exec(text || ''); if (m) return m[1].split(/[ ,/]+/).slice(0, 4).map(Number); const c = /color\(srgb ([\d. ]+)(?:\/ ([\d.]+))?\)/.exec(text || ''); return c ? [...c[1].trim().split(' ').map(v => Math.round(Number(v) * 255)), c[2] ? Number(c[2]) : 1] : null; };
const far = (a, b, by) => !a || !b ? Boolean(a) !== Boolean(b) : a.slice(0, 3).some((v, i) => Math.abs(v - b[i]) > by);
const noiseAt = process.argv.indexOf('--noise'), noiseDir = noiseAt > 0 ? process.argv[noiseAt + 1] : '';
const read = (dir, variant) => { try { return JSON.parse(fs.readFileSync(path.join(dir, variant, 'looks', 'looks.json'), 'utf8')); } catch { return null; } };
// Differences of one state: [{ key, text }]
function compare(sa, sb) {
  const byKey = new Map(sa.items.map(i => [i.key, i])), found = [];
  for (const b of sb.items) {
    const a = byKey.get(b.key);
    if (!a) { if (/:/.test(b.key)) found.push({ key: b.key, text: `only new: \`${b.key}\` at ${b.x},${b.y} ${b.w}x${b.h}` }); continue; }
    byKey.delete(b.key);
    const d = [];
    if (Math.abs(a.x - b.x) > 1 || Math.abs(a.y - b.y) > 1) d.push(`place ${a.x},${a.y} → ${b.x},${b.y}`);
    if (Math.abs(a.w - b.w) > 1 || Math.abs(a.h - b.h) > 1) d.push(`size ${a.w}x${a.h} → ${b.w}x${b.h}`);
    if (a.left && b.left) { if (far(a.left, b.left, 6)) d.push(`painted at left edge ${a.left} → ${b.left}`); if (far(a.right, b.right, 6)) d.push(`painted at right edge ${a.right} → ${b.right}`); }
    else if (far(rgb(a.bg), rgb(b.bg), 6) || (rgb(a.bg) || [])[3] !== (rgb(b.bg) || [])[3]) d.push(`background ${a.bg} → ${b.bg}${b.before ? ` (::before ${b.before.bg})` : ''}${b.after ? ` (::after ${b.after.bg})` : ''}`);
    if (far(rgb(a.color), rgb(b.color), 6)) d.push(`text colour ${a.color} → ${b.color}`);
    if (Math.abs(Number(a.opacity) - Number(b.opacity)) > 0.02) d.push(`opacity ${a.opacity} → ${b.opacity}`);
    if (a.font !== b.font) d.push(`font ${a.font} → ${b.font}`);
    if (a.disabled !== b.disabled) d.push(`disabled ${a.disabled} → ${b.disabled}`);
    if (d.length) found.push({ key: b.key, text: `\`${b.key}\` (${b.x},${b.y} ${b.w}x${b.h}): ${d.join('; ')}` });
  }
  for (const a of byKey.values()) if (/:/.test(a.key)) found.push({ key: a.key, text: `only base: \`${a.key}\` at ${a.x},${a.y} ${a.w}x${a.h}` });
  return found;
}
const lines = [`# Resting looks: ${baseDir} → ${newDir}`, '', noiseDir ? `Differences that also show between two runs of the new commit (${noiseDir}) are counted apart as "not steady".` : '', ''];
let total = 0, unsteady = 0;
for (const variant of fs.readdirSync(newDir).filter(v => fs.existsSync(path.join(newDir, v, 'looks', 'looks.json')))) {
  const A = read(baseDir, variant), B = read(newDir, variant), N = noiseDir ? read(noiseDir, variant) : null;
  if (!A || !B) { lines.push(`## ${variant}: missing on one side`, ''); continue; }
  lines.push(`## ${variant} (${A.sha.slice(0, 7)} → ${B.sha.slice(0, 7)})`, '', `Steps not reached: base ${A.notes.join(' | ') || 'none'}; new ${B.notes.join(' | ') || 'none'}`, '');
  for (const sb of B.states) {
    const sa = A.states.find(s => s.name === sb.name);
    if (!sa) { lines.push(`### ${sb.name}: not captured on the base`, ''); continue; }
    const sn = N && N.states.find(s => s.name === sb.name);
    const shaky = new Set(sn ? compare(sn, sb).map(f => f.key) : []);
    const all = compare(sa, sb), found = all.filter(f => !shaky.has(f.key)).map(f => f.text);
    total += found.length; unsteady += all.length - found.length;
    lines.push(`### ${sb.name}: ${found.length ? `${found.length} differences` : 'same'} (${sb.items.length} elements${all.length - found.length ? `, ${all.length - found.length} not steady` : ''})`, `base ${sa.shot}  `, `new ${sb.shot}`, '', ...found.slice(0, 60).map(f => `- ${f}`), found.length > 60 ? `- … ${found.length - 60} more` : '', '');
  }
}
lines.push(`Total differences: ${total} (and ${unsteady} not steady)`);
const text = lines.join('\n');
if (outAt > 0) fs.writeFileSync(process.argv[outAt + 1], text);
console.log(outAt > 0 ? `Total differences: ${total}, not steady ${unsteady} → ${process.argv[outAt + 1]}` : text);
