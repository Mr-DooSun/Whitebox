#!/usr/bin/env node
'use strict';
// Motion verification: drive the real Whitebox pages of one checkout and record
// what moves, per inventory row of docs/MOTION.md.
//
//   node scripts/motion-verify/run.js <checkout> <out-dir> [--variants dark,light,dark-reduced,light-reduced]
//        [--only sidebar,dialogs] [--jobs 3]
//
// Every scenario × variant gets its own invisible app (lib/harness.js) and
// writes <out-dir>/<variant>/<scenario>/result.json, shots/ and electron.log.
// `node scripts/motion-verify/report.js <out-dir>` turns the results into the
// per-row table.
//
// Three kinds of checks:
//   state   the program ends in the right state (must hold on any commit)
//   calm    nothing replays, nothing moves that must stay still, reduced motion
//           shows final states (must hold on any commit)
//   motion  the motion docs/MOTION.md describes was seen (absent on the base
//           commit by definition; that is the baseline)
const fs = require('fs');
const os = require('os');
const path = require('path');
const look = require('./lib/look');
const { launchApp, workspaceApi, describeMotion, pause } = require('./lib/harness');

const args = process.argv.slice(2);
const flag = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const v = args[i + 1]; args.splice(i, 2); return v; };
const variants = flag('--variants', 'dark,light,dark-reduced').split(',');
const only = (flag('--only', '') || '').split(',').filter(Boolean);
const jobs = Number(flag('--jobs', 3));
const [checkout, outDir] = args.map(a => path.resolve(a));
if (!checkout || !outDir) { console.error('usage: run.js <checkout> <out-dir> [--variants dark,light,dark-reduced] [--only a,b] [--jobs 3]'); process.exit(2); }

const scenarioDir = path.join(__dirname, 'scenarios');
const scenarios = fs.readdirSync(scenarioDir).filter(f => f.endsWith('.js')).sort().map(f => require(path.join(scenarioDir, f))).filter(s => !only.length || only.includes(s.name));

// The calm range of docs/MOTION.md is 120-240 ms; a frame of tolerance on each side.
const RANGE = { min: 100, max: 260 };

function makeRecorder(variant) {
  const checks = [];
  const add = (kind, row, name, ok, note, evidence, seen) => { checks.push({ row, kind, name, ok: ok === null ? null : Boolean(ok), note: String(note || ''), evidence: [].concat(evidence || []).filter(Boolean), ...(seen ? { seen } : {}) }); return ok; };
  // Everything that started during the action, with its start time: kept with the check as evidence.
  const everything = obs => (obs?.started || []).filter(a => a.duration > 0).slice(0, 24).map(a => `${Math.round(a.t)}ms ${a.kind === 'CSSTransition' ? 'transition' : a.kind === 'CSSAnimation' ? 'animation' : 'script'}:${a.name || a.props.join('+')} ${a.duration}ms on ${a.target}${a.pseudo || ''}`);
  // `moves` looks at the element itself; `still` also at what it sits in (stricter).
  // The update part of the closed settings redraws when the (blocked) startup update check reports; it is judged by its own rows only.
  const pick = (obs, on, wide = false) => (obs?.started || []).filter(a => a.duration > 0 && (on ? on.test(wide ? a.target : a.el) : !/#wbUpdate(Error|Status|CheckedAt)/.test(a.el)));
  const metrics = {};
  const t = {
    checks, metrics, reduced: variant.reduced,
    metric: (name, value) => { metrics[name] = value; },
    state: (row, name, ok, note, evidence) => add('state', row, name, ok, note, evidence),
    calm: (row, name, ok, note, evidence) => add('calm', row, name, ok, note, evidence),
    info: (row, name, note, evidence) => add('info', row, name, null, note, evidence),
    // The action must have started motion on something matching `on`
    // (reduced motion: must have started none). Durations outside the calm
    // range are reported separately as a timing problem.
    moves: (row, name, obs, { on = null, min = RANGE.min, max = RANGE.max, also = null, wide = false, ignore = null, props: extra = null } = {}) => {
      const found = pick(obs, on, wide).filter(a => !ignore || !ignore.test(`${a.name} ${a.el}`)), all = pick(obs, null);
      const evidence = [...(obs?.frames || []), obs?.end];
      if (variant.reduced) return add('calm', row, `${name}: reduced motion shows the final state at once`, all.length === 0, all.length ? `moved: ${describeMotion(all).join('; ')}` : 'nothing moved', evidence, everything(obs));
      add('motion', row, `${name}: motion plays`, found.length > 0, found.length ? describeMotion(found).join('; ') : `no motion${on ? ` on ${on}` : ''}${all.length ? ` (elsewhere: ${describeMotion(all).slice(0, 3).join('; ')})` : ''}`, evidence, everything(obs));
      if (found.length) {
        const off = found.filter(a => a.duration + a.delay < min || a.duration + a.delay > max);
        add('motion', row, `${name}: length within ${min}-${max} ms`, off.length === 0, off.length ? describeMotion(off).join('; ') : found.map(a => a.duration).join(', ') + ' ms', []);
        // Rule 8: only opacity, translate and colours.
        const props = [...new Set(found.flatMap(a => a.props.length ? a.props : [a.name]))];
        const bad = props.filter(p => !/^(opacity|translate|clip-path|clipPath|color|background.*|border.*[cC]olor|outline-color|outlineColor|fill|stroke|box-shadow|boxShadow|display|overlay|visibility|scale|rotate|transform)$/.test(p) && !(extra && extra.test(p)));
        if (bad.length) add('calm', row, `${name}: animates only what rules 7 and 8 allow here`, false, `also animates ${bad.join(', ')}`, []);
        if (also) also(found);
      }
      return found;
    },
    // The action must NOT have started any motion (a refresh, a row that stays
    // still on purpose, a replay check). `on` narrows what counts.
    still: (row, name, obs, { on = null, allow = null } = {}) => {
      const found = pick(obs, on, true).filter(a => !allow || !allow.test(`${a.name} ${a.target}`));
      return add('calm', row, name, found.length === 0, found.length ? `moved: ${describeMotion(found).slice(0, 5).join('; ')}` : 'nothing moved', [...(obs?.frames || []), obs?.end], everything(obs));
    },
    // No frame of the action may be longer than `limit` ms.
    smooth: (row, name, obs, limit = 100) => add('info', row, `${name}: longest frame`, null, `${obs.rec.frames.max} ms (${obs.rec.frames.over50} over 50 ms, ${obs.rec.frames.count} frames)`, []) || limit,
  };
  return t;
}

async function runOne(scenario, variantName) {
  const variant = { name: variantName, theme: variantName.startsWith('light') ? 'light' : 'dark', reduced: variantName.endsWith('-reduced') };
  const runDir = path.join(outDir, variantName, scenario.name);
  const t = makeRecorder(variant);
  const t0 = Date.now();
  const result = { scenario: scenario.name, fixture: Boolean(scenario.fixture), rows: scenario.rows || [], variant: variantName, checkout, startedAt: new Date().toISOString(), load: os.loadavg().map(n => +n.toFixed(1)) };
  let app = null;
  try {
    app = await launchApp({ checkout, runDir, theme: variant.theme, reduced: variant.reduced, ...(scenario.launch ? scenario.launch({ runDir }) : {}) });
    result.sha = app.sha; result.version = app.version; result.health = app.health;
    const limit = (scenario.timeoutSec || 150) * 1000;
    let timer;
    // Rule 5 over the whole scenario, in the main window: every picture of a leaving thing is watched.
    await look.picturesStart(app.page, '__mvAll').catch(() => {});
    await Promise.race([
      scenario.run({ app, page: app.page, ws: workspaceApi(app.page), t, variant, pause }),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`scenario timed out (${limit / 1000}s)`)), limit); }),
    ]).finally(() => clearTimeout(timer));
    try {
      await pause(1100);
      const seen = await look.picturesSeen(app.page, '__mvAll'), left = await look.leftovers(app.page);
      if (seen) {
        if (variant.reduced) t.calm('RULE-5', 'whole scenario, reduced motion: no picture of a leaving thing was drawn', seen.list.length === 0, look.picturesText(seen).slice(0, 600));
        else t.calm('RULE-5', `whole scenario: none of the ${seen.list.length} pictures of leaving things took a click, stayed over 700 ms or was there twice`, look.picturesOk(seen, { maxMs: 700 }), seen.list.filter(x => x.hitIsPicture || x.stayed > 700 || x.gone === null).map(x => `"${x.what}" ${x.rect.w}x${x.rect.h} for ${x.stayed} ms${x.hitIsPicture ? ' TAKES THE CLICK' : ''}`).join('; ').slice(0, 600) || `longest ${Math.max(0, ...seen.list.map(x => x.stayed))} ms, most at once ${seen.most}`);
        t.calm('RULE-5', 'whole scenario: after 1 s of rest nothing finite is running and no picture is left', look.clean(left), JSON.stringify(left).slice(0, 500));
      }
    } catch {}
  } catch (error) {
    result.error = String(error && error.stack || error).slice(0, 1500);
    try { if (app) result.errorShot = await app.page.shot('harness-error'); } catch {}
  }
  try { result.cleanup = app ? await app.close() : null; } catch (error) { result.cleanup = { error: String(error) }; }
  result.checks = t.checks;
  result.metrics = t.metrics;
  result.seconds = Math.round((Date.now() - t0) / 1000);
  fs.mkdirSync(runDir, { recursive: true });
  fs.writeFileSync(path.join(runDir, 'result.json'), JSON.stringify(result, null, 2));
  const count = kind => t.checks.filter(c => c.kind === kind);
  const bad = kind => count(kind).filter(c => c.ok === false).length;
  console.log(`${result.error ? 'ERROR' : 'ran  '} ${variantName.padEnd(13)} ${scenario.name.padEnd(12)} ${String(result.seconds).padStart(3)}s  state ${count('state').length - bad('state')}/${count('state').length}  calm ${count('calm').length - bad('calm')}/${count('calm').length}  motion ${count('motion').length - bad('motion')}/${count('motion').length}${result.error ? '  ' + result.error.split('\n')[0] : ''}${result.cleanup?.leftovers?.length ? '  LEFTOVER PROCESSES ' + result.cleanup.leftovers.join(' | ') : ''}`);
  return result;
}

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const queue = [];
  for (const variant of variants) for (const scenario of scenarios) if (!scenario.variants || scenario.variants.includes(variant)) queue.push([scenario, variant]);
  console.log(`checkout ${checkout}  ${queue.length} runs, ${jobs} at a time  load ${os.loadavg().map(n => n.toFixed(1)).join(' ')}`);
  const results = [];
  await Promise.all(Array.from({ length: jobs }, async () => { while (queue.length) { const [s, v] = queue.shift(); results.push(await runOne(s, v)); } }));
  const errors = results.filter(r => r.error).length, leftovers = results.filter(r => r.cleanup?.leftovers?.length).length;
  console.log(`\n${results.length} runs, ${errors} harness errors, ${leftovers} with leftover processes → ${outDir}`);
  process.exit(errors || leftovers ? 1 : 0);
})();
