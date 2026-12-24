'use strict';
// What a person sees of the light/dark change: colours on the window's surface
// at fixed points, captured many times in a row by the launcher, and what is
// left in the page afterwards.
const lum = ([r, g, b]) => 0.299 * r + 0.587 * g + 0.114 * b;
const kind = px => { const l = lum(px); return l < 95 ? 'D' : l > 150 ? 'L' : '?'; };
async function mainWindow(app) { return (await app.control('windows')).find(w => /index\.html/.test(w.url)); }
// Starts capturing, runs `act`, and returns one row per capture: { ms since act, looks: 'DDLL…' per point }.
async function watch(app, winId, points, act, { count = 46, gapMs = 6 } = {}) {
  const burst = app.control('pixels', { id: winId, points, count, gapMs });
  await new Promise(resolve => setTimeout(resolve, 90)); // the first captures show the old look
  const t0 = Date.now();
  const result = await act();
  const rows = (await burst).map(row => ({ ms: row.t - t0, looks: row.px.map(kind).join(''), px: row.px }));
  return { t0, rows, result };
}
// For a change from `from` to `to` ('D' or 'L'): per point, when it first showed the new look and whether it ever went back.
function judge(rows, from, to) {
  const n = rows[0].looks.length, points = [];
  for (let i = 0; i < n; i++) {
    const seq = rows.map(r => r.looks[i]);
    const first = seq.indexOf(to), back = first >= 0 && seq.slice(first).some(c => c !== to);
    points.push({ first: first < 0 ? null : rows[first].ms, back, end: seq[seq.length - 1], seq: seq.join('') });
  }
  return { points, monotone: points.every(p => !p.back), done: points.every(p => p.end === to), text: rows.map(r => `${r.ms}:${r.looks}`).join(' ') };
}
// What is still in the page that only a motion should have put there.
const leftovers = page => page.eval(() => ({
  running: document.getAnimations().filter(a => a.playState === 'running' && a.effect && a.effect.getTiming().iterations !== Infinity).map(a => `${a.animationName || a.transitionProperty || Object.keys(a.effect.getKeyframes()[0] || {}).filter(k => !['offset', 'easing', 'composite', 'computedOffset'].includes(k)).join('+')} on ${a.effect.pseudoElement || ''}${a.effect.target ? a.effect.target.tagName.toLowerCase() + (a.effect.target.id ? '#' + a.effect.target.id : '') : ''}`),
  pictures: [...document.body.children].filter(n => n.shadowRoot && n.inert).length,
  spread: 'motionSpread' in document.documentElement.dataset,
  switching: 'themeSwitching' in document.documentElement.dataset,
  transitionOpen: Boolean(document.activeViewTransition),
}));
const clean = left => left.running.length === 0 && left.pictures === 0 && !left.spread && !left.switching && !left.transitionOpen;
// A leaving picture must not take a click: what is under the point is a real element of the page.
const hitReal = (page, x, y) => page.eval((px, py) => { const n = document.elementFromPoint(px, py); return Boolean(n) && !n.shadowRoot && !(n.inert && n.parentElement === document.body); }, x, y);

// Pictures of leaving things (rule 5): body children with a shadow root that are inert.
// Start before an action; `picturesSeen` tells how many there were, how long each stayed,
// how many at the same time, and whether a click at its place would have reached the real page.
const picturesStart = (page, key = '__mvPic') => page.eval(key => {
  window[key]?.stop();
  const isPic = n => n.nodeType === 1 && n.parentElement === document.body && Boolean(n.shadowRoot) && n.inert;
  const rec = { t0: performance.now(), list: [], most: 0, live: new Map() };
  const rectOf = n => { const inner = n.shadowRoot && [...n.shadowRoot.children].find(x => x.tagName !== 'STYLE'); const r = (inner || n).getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; };
  const add = n => {
    const r = rectOf(n), cx = r.x + r.w / 2, cy = r.y + r.h / 2, hit = r.w > 0 && r.h > 0 ? document.elementFromPoint(cx, cy) : null;
    const item = { at: Math.round(performance.now() - rec.t0), rect: r, gone: null, pointer: getComputedStyle(n).pointerEvents, hitIsPicture: Boolean(hit && (hit === n || isPic(hit))), hit: hit ? hit.tagName.toLowerCase() + (hit.id ? '#' + hit.id : '') + (typeof hit.className === 'string' && hit.className ? '.' + hit.className.split(' ')[0] : '') : '', what: (n.shadowRoot.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40) };
    rec.list.push(item); rec.live.set(n, item); rec.most = Math.max(rec.most, rec.live.size);
  };
  const mo = new MutationObserver(muts => { for (const m of muts) { for (const n of m.addedNodes) if (isPic(n)) add(n); for (const n of m.removedNodes) { const item = rec.live.get(n); if (item) { item.gone = Math.round(performance.now() - rec.t0); rec.live.delete(n); } } } });
  mo.observe(document.body, { childList: true });
  for (const n of document.body.children) if (isPic(n)) add(n);
  rec.stop = () => mo.disconnect();
  window[key] = rec; return true;
}, key);
const picturesSeen = (page, key = '__mvPic') => page.eval(key => { const r = window[key]; if (!r) return null; const now = Math.round(performance.now() - r.t0); return { now, most: r.most, left: r.live.size, list: r.list.map(x => ({ ...x, stayed: (x.gone === null ? now : x.gone) - x.at })) }; }, key);
const picturesText = seen => (seen && seen.list.length ? seen.list.map(x => `"${x.what}" ${x.rect.w}x${x.rect.h} at ${x.at} ms for ${x.stayed} ms${x.gone === null ? ' (STILL THERE)' : ''}${x.hitIsPicture ? ' TAKES THE CLICK' : ''}`).join('; ') : 'no picture');
// A picture is fine when it never takes a click, is gone within `maxMs`, and nothing is shown twice at the same place.
function picturesOk(seen, { maxMs = 400, max = 99 } = {}) {
  if (!seen) return false;
  const twice = seen.list.some((a, i) => seen.list.some((b, k) => k > i && a.what === b.what && a.rect.x === b.rect.x && a.rect.y === b.rect.y && b.at < (a.gone === null ? Infinity : a.gone - 40) /* the last 40 ms of a fade cannot be seen */));
  return seen.left === 0 && seen.list.length <= max && !twice && seen.list.every(x => !x.hitIsPicture && x.pointer === 'none' && x.stayed <= maxMs);
}
// Why picturesOk said no, in words.
function picturesWhy(seen, { maxMs = 400, max = 99 } = {}) {
  if (!seen) return 'not watched';
  const why = [];
  if (seen.left) why.push(`${seen.left} still there`);
  if (seen.list.length > max) why.push(`${seen.list.length} pictures, more than ${max}`);
  for (const x of seen.list) { if (x.hitIsPicture) why.push(`"${x.what}" takes the click`); if (x.pointer !== 'none') why.push(`"${x.what}" pointer-events ${x.pointer}`); if (x.stayed > maxMs) why.push(`"${x.what}" stayed ${x.stayed} ms`); }
  seen.list.forEach((a, i) => seen.list.forEach((b, k) => { if (k > i && a.what === b.what && a.rect.x === b.rect.x && a.rect.y === b.rect.y && b.at < (a.gone === null ? Infinity : a.gone - 40) /* the last 40 ms of a fade cannot be seen */) why.push(`"${a.what}" ${a.rect.w}x${a.rect.h} twice at the same place: ${a.at}-${a.gone} ms and ${b.at}-${b.gone} ms`); }));
  return why.join('; ');
}
function relative(rows) {
  const base = rows[0].px.map(lum);
  return rows.map(r => ({ ms: r.ms, px: r.px, looks: r.px.map((p, i) => (Math.abs(lum(p) - base[i]) <= 14 ? 'O' : 'N')).join('') }));
}
module.exports = { relative, picturesWhy, picturesStart, picturesSeen, picturesText, picturesOk, lum, kind, mainWindow, watch, judge, leftovers, clean, hitReal };
