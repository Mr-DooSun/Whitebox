'use strict';
// Resting looks: for every visible element under some roots, where it is, how
// big, its text colour, and the colour actually painted at its left and right
// edge (taken from the window's surface, so a highlight drawn by ::before and
// one drawn by a background compare as what a person sees).
const collect = (pg, roots, skip) => pg.eval((roots, skip) => {
  const out = [], seen = new Map(), done = new Set();
  const own = n => [...n.childNodes].filter(c => c.nodeType === 3).map(c => c.textContent.trim()).join(' ').replace(/\s+/g, ' ').replace(/\d{1,2}:\d{2}(:\d{2})?/g, 'TIME').slice(0, 28);
  const pseudo = (n, which) => { const s = getComputedStyle(n, which); if (!s.content || s.content === 'none') return null; return { bg: s.backgroundColor, op: s.opacity, w: s.width, h: s.height, display: s.display }; };
  for (const sel of roots) for (const root of document.querySelectorAll(sel)) {
    for (const n of [root, ...root.querySelectorAll('*')]) {
      if (done.has(n)) continue; done.add(n);
      if (skip && n.closest(skip)) continue;
      if (/^(SCRIPT|STYLE|CANVAS|PATH|SVG|G|CIRCLE|RECT|LINE|POLYLINE|USE|OPTION)$/i.test(n.tagName)) continue;
      const r = n.getBoundingClientRect(), s = getComputedStyle(n);
      if (!r.width || !r.height || s.visibility === 'hidden' || s.display === 'none') continue;
      if (r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth) continue;
      const text = own(n);
      const base = `${n.tagName.toLowerCase()}${n.id && !/\d{3}|-[0-9a-f]{4}/.test(n.id) ? '#' + n.id : ''}${text ? ':' + text : '.' + (typeof n.className === 'string' ? n.className.split(' ').filter(c => /^(wb|ui|popup|question|row|panel|project|held|choices|computer|stat|head|section)/.test(c) && !/^is-|active|selected|hover/.test(c)).slice(0, 2).join('.') : '')}`;
      const k = (seen.get(base) || 0) + 1; seen.set(base, k);
      out.push({ key: `${base}~${k}`, x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), color: s.color, bg: s.backgroundColor, border: s.borderTopWidth !== '0px' ? s.borderTopColor : '', opacity: s.opacity, font: `${s.fontSize}/${s.fontWeight}`, cls: typeof n.className === 'string' ? n.className : '', before: pseudo(n, '::before'), after: pseudo(n, '::after'), disabled: Boolean(n.disabled) });
    }
  }
  return out;
}, roots, skip || '');
// One named state of one window: elements, and the surface colours at their edges when the window can be captured.
async function capture(app, pg, winId, name, roots, { skip = '.xterm, .wb-terminal-mount, .wb-chat-log', pixels = true, settle = 450 } = {}) {
  await new Promise(resolve => setTimeout(resolve, settle));
  const items = await collect(pg, roots, skip);
  if (pixels && winId != null && items.length) {
    const size = await pg.eval(() => ({ w: innerWidth, h: innerHeight }));
    const clamp = (v, max) => Math.max(0, Math.min(max - 1, v));
    const points = items.flatMap(i => [{ x: clamp(i.x + 3, size.w), y: clamp(i.y + Math.round(i.h / 2), size.h) }, { x: clamp(i.x + i.w - 3, size.w), y: clamp(i.y + Math.round(i.h / 2), size.h) }]);
    const px = (await app.control('pixels', { id: winId, points }))[0].px;
    items.forEach((i, k) => { i.left = px[2 * k]; i.right = px[2 * k + 1]; });
  }
  return { name, items, shot: await pg.shot(`look-${name}`) };
}
module.exports = { capture };
