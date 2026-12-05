// Breathing simulation renderer (front view of the chest).
// One number drives the picture: t = 0 is the end of a quiet exhale, t = 1 the end of an inhale.
//   inhale: diaphragm contracts, moves down and flattens; ribs rise and move outward;
//           the chest and the lungs get bigger; air flows in.
//   exhale: the reverse.

import { svg, prefersReducedMotion } from '../lib/dom.js';

const CX = 200;
const STATE_T = { exhale: 0, inhale: 1 };

const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

// --- Geometry as a function of t -------------------------------------------------------

function geometry(t) {
  const halfWidth = lerp(126, 140, t); // chest half-width at its widest
  const sideY = lerp(372, 378, t); // where the diaphragm meets the chest wall
  const apexY = lerp(296, 346, t); // top of the diaphragm dome
  const p0 = { x: CX - halfWidth + 8, y: sideY };
  const p2 = { x: CX + halfWidth - 8, y: sideY };
  const c = { x: CX, y: 2 * apexY - sideY }; // quadratic control so the curve passes the apex
  return { t, halfWidth, p0, p2, c, apexY, sideY };
}

function onDiaphragm(g, s, lift = 0) {
  const u = 1 - s;
  return {
    x: u * u * g.p0.x + 2 * u * s * g.c.x + s * s * g.p2.x,
    y: u * u * g.p0.y + 2 * u * s * g.c.y + s * s * g.p2.y - lift,
  };
}

// Control point of the part of the diaphragm curve between s1 and s2 (exact for a quadratic).
function subControl(g, s1, s2, lift = 0) {
  const a = (1 - s1) * (1 - s2);
  const b = (1 - s1) * s2 + s1 * (1 - s2);
  const d = s1 * s2;
  return {
    x: a * g.p0.x + b * g.c.x + d * g.p2.x,
    y: a * g.p0.y + b * g.c.y + d * g.p2.y - lift,
  };
}

const LIFT = 7;

// Trachea and the two main bronchi entering the lungs.
const AIRWAY = `M ${CX} 14 L ${CX} 150 M ${CX} 150 Q ${CX - 8} 166 ${CX - 22} 180 M ${CX} 150 Q ${CX + 8} 166 ${CX + 22} 180`; // half the diaphragm thickness: lungs rest on top of it

/** Lung outline; side = -1 for the lung on the viewer's left, +1 for the right. */
function lungPath(g, side) {
  const m = (x) => (side < 0 ? x : 2 * CX - x); // written for the left lung, mirrored for the right
  const outer = CX - g.halfWidth + 16;
  const [s1, s2] = side < 0 ? [0.05, 0.43] : [0.57, 0.95];
  const start = onDiaphragm(g, side < 0 ? s1 : s2, LIFT);
  const end = onDiaphragm(g, side < 0 ? s2 : s1, LIFT);
  const ctrl = subControl(g, s1, s2, LIFT);
  const medialX = 186;
  const topY = lerp(100, 94, g.t);
  return [
    `M ${m(medialX)} 150`,
    `C ${m(medialX - 2)} ${topY + 10} ${m(158)} ${topY - 6} ${m(140)} ${topY + 12}`,
    `C ${m(outer + 4)} ${topY + 50} ${m(outer)} 250 ${start.x} ${start.y}`,
    `Q ${ctrl.x} ${ctrl.y} ${end.x} ${end.y}`,
    `C ${m(medialX + 2)} ${end.y - 40} ${m(medialX)} 250 ${m(medialX)} 150`,
    'Z',
  ].join(' ');
}

// Bronchial tree in lung-relative coordinates: u = 0 at the midline side, 1 at the outer side,
// v = 0 at the lung top, 1 at the lung base. [u1, v1, u2, v2, width]
const TREE = [
  [0.05, 0.36, 0.35, 0.3, 6],
  [0.35, 0.3, 0.55, 0.16, 4], [0.55, 0.16, 0.66, 0.08, 2], [0.55, 0.16, 0.74, 0.2, 2],
  [0.35, 0.3, 0.62, 0.38, 4], [0.62, 0.38, 0.82, 0.32, 2], [0.62, 0.38, 0.78, 0.48, 2],
  [0.05, 0.36, 0.3, 0.58, 5],
  [0.3, 0.58, 0.52, 0.62, 3.5], [0.52, 0.62, 0.72, 0.58, 2], [0.52, 0.62, 0.66, 0.74, 2],
  [0.3, 0.58, 0.36, 0.8, 3.5], [0.36, 0.8, 0.5, 0.88, 2], [0.36, 0.8, 0.24, 0.9, 2],
];

function treePaths(g, side) {
  const inner = 190;
  const outer = CX - g.halfWidth + 24;
  const top = lerp(110, 104, g.t);
  const base = onDiaphragm(g, side < 0 ? 0.24 : 0.76, LIFT).y - 8;
  const point = (u, v) => {
    const leftX = lerp(inner, outer, u); // written for the left lung, mirrored for the right
    return { x: side < 0 ? leftX : 2 * CX - leftX, y: lerp(top, base, v) };
  };
  return TREE.map(([u1, v1, u2, v2, w]) => {
    const a = point(u1, v1);
    const b = point(u2, v2);
    return { d: `M ${a.x} ${a.y} L ${b.x} ${b.y}`, w };
  });
}

const RIBS = [
  { y: 120, reach: 0.62 },
  { y: 152, reach: 0.8 },
  { y: 184, reach: 0.92 },
  { y: 216, reach: 0.98 },
  { y: 248, reach: 1 },
  { y: 280, reach: 1 },
  { y: 312, reach: 0.98 },
];

function ribPath(g, rib, side) {
  const startX = CX + side * 26;
  const endX = CX + side * g.halfWidth * rib.reach;
  const drop = lerp(26, 10, g.t); // ribs slope down at rest and rise when inhaling
  const ctrlX = CX + side * g.halfWidth * rib.reach * 0.85;
  return `M ${startX} ${rib.y} Q ${ctrlX} ${rib.y - 16} ${endX} ${rib.y + drop}`;
}

function bodyPath(g) {
  const w = g.halfWidth + 22;
  return [
    `M ${CX - 34} 8 L ${CX - 34} 60`,
    `Q ${CX - w * 0.9} 66 ${CX - w} 120`,
    `L ${CX - w - 4} 330 Q ${CX - w + 4} 410 ${CX - w + 12} 430`,
    `L ${CX + w - 12} 430 Q ${CX + w - 4} 410 ${CX + w + 4} 330`,
    `L ${CX + w} 120 Q ${CX + w * 0.9} 66 ${CX + 34} 60 L ${CX + 34} 8 Z`,
  ].join(' ');
}

// --- Arrows -----------------------------------------------------------------------------

function arrow(x1, y1, x2, y2, color, cls) {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const head = 11;
  const a1 = angle + Math.PI * 0.82;
  const a2 = angle - Math.PI * 0.82;
  return svg(
    'g',
    { class: cls },
    svg('line', { x1, y1, x2, y2, stroke: color, 'stroke-width': 5, 'stroke-linecap': 'round' }),
    svg('path', {
      d: `M ${x2} ${y2} L ${x2 + head * Math.cos(a1)} ${y2 + head * Math.sin(a1)} L ${x2 + head * Math.cos(a2)} ${y2 + head * Math.sin(a2)} Z`,
      fill: color,
    }),
  );
}

// --- Renderer ---------------------------------------------------------------------------

export function createRenderer(container, { initialState, options }) {
  const labels = options.labels ?? {};
  let t = STATE_T[initialState] ?? 0;
  let frame = null;
  let finish = null;

  const body = svg('path', { class: 'br-body' });
  const lungs = [svg('path', { class: 'br-lung' }), svg('path', { class: 'br-lung' })];
  const trees = [svg('g', { class: 'br-tree' }), svg('g', { class: 'br-tree' })];
  const ribs = svg('g', { class: 'br-ribs' });
  const diaphragm = svg('path', { class: 'br-diaphragm' });
  const airways = svg(
    'g',
    { class: 'br-airways' },
    svg('path', { d: AIRWAY, class: 'br-airway-outline' }),
    svg('path', { d: AIRWAY, class: 'br-airway' }),
    svg('path', { d: `M ${CX} 20 L ${CX} 144`, class: 'br-rings' }),
  );

  // Arrows for each direction; only the set for the current target state is shown.
  const arrowsIn = svg(
    'g',
    { class: 'br-arrows' },
    arrow(CX + 34, 18, CX + 34, 76, '#2f7de1'),
    arrow(CX, 356, CX, 404, '#e07a1f'),
    arrow(CX - 168, 200, CX - 188, 186, '#7a6f63'),
    arrow(CX + 168, 200, CX + 188, 186, '#7a6f63'),
  );
  const arrowsOut = svg(
    'g',
    { class: 'br-arrows' },
    arrow(CX + 34, 76, CX + 34, 18, '#2f7de1'),
    arrow(CX, 410, CX, 364, '#e07a1f'),
    arrow(CX - 184, 186, CX - 166, 202, '#7a6f63'),
    arrow(CX + 184, 186, CX + 166, 202, '#7a6f63'),
  );
  const airLabel = svg('text', { x: CX + 48, y: 52, class: 'br-label br-label-air' });

  const textLabels = svg(
    'g',
    { class: 'br-labels', 'aria-hidden': 'true' },
    labels.trachea ? svg('text', { x: CX - 18, y: 40, 'text-anchor': 'end', class: 'br-label' }, labels.trachea) : null,
    airLabel,
  );
  const lungLabel = labels.lungs ? svg('text', { 'text-anchor': 'middle', class: 'br-label br-label-on' }, labels.lungs) : null;
  const diaphragmLabel = labels.diaphragm ? svg('text', { 'text-anchor': 'middle', class: 'br-label' }, labels.diaphragm) : null;
  const ribLabel = labels.ribs ? svg('text', { 'text-anchor': 'start', class: 'br-label' }, labels.ribs) : null;

  const root = svg(
    'svg',
    { class: 'br-svg', viewBox: '0 0 400 440', role: 'img', 'aria-label': options.alt ?? '' },
    body, lungs, trees, ribs, airways, diaphragm, arrowsIn, arrowsOut, textLabels,
    lungLabel, diaphragmLabel, ribLabel,
  );
  container.replaceChildren(root);

  let target = t;

  function draw() {
    const g = geometry(ease(t));
    body.setAttribute('d', bodyPath(g));
    lungs[0].setAttribute('d', lungPath(g, -1));
    lungs[1].setAttribute('d', lungPath(g, 1));
    [-1, 1].forEach((side, i) => {
      trees[i].replaceChildren(...treePaths(g, side).map((p) => svg('path', { d: p.d, 'stroke-width': p.w })));
    });
    ribs.replaceChildren(...RIBS.flatMap((rib) => [-1, 1].map((side) => svg('path', { d: ribPath(g, rib, side) }))));
    diaphragm.setAttribute('d', `M ${g.p0.x} ${g.p0.y} Q ${g.c.x} ${g.c.y} ${g.p2.x} ${g.p2.y}`);
    if (lungLabel) {
      lungLabel.setAttribute('x', CX - 70);
      lungLabel.setAttribute('y', 250);
    }
    if (diaphragmLabel) {
      diaphragmLabel.setAttribute('x', CX + 92);
      diaphragmLabel.setAttribute('y', onDiaphragm(g, 0.73).y + 30);
    }
    if (ribLabel) {
      ribLabel.setAttribute('x', CX + g.halfWidth * 0.6 + 8);
      ribLabel.setAttribute('y', 116);
    }
    const inhaling = target >= 0.5;
    arrowsIn.classList.toggle('is-visible', inhaling);
    arrowsOut.classList.toggle('is-visible', !inhaling);
    airLabel.textContent = inhaling ? (labels.airIn ?? '') : (labels.airOut ?? '');
  }

  function cancel(completed) {
    if (frame) cancelAnimationFrame(frame);
    frame = null;
    if (finish) { finish(completed); finish = null; }
  }

  function setState(stateId, { duration = 1500 } = {}) {
    cancel(false);
    target = STATE_T[stateId] ?? 0;
    const from = t;
    const distance = Math.abs(target - from);
    const total = prefersReducedMotion() ? 0 : duration * distance;
    if (total === 0) {
      t = target;
      draw();
      return Promise.resolve(true);
    }
    return new Promise((resolve) => {
      finish = resolve;
      const startTime = performance.now();
      const step = (now) => {
        const p = Math.min(1, (now - startTime) / total);
        t = lerp(from, target, p);
        draw();
        if (p < 1) frame = requestAnimationFrame(step);
        else cancel(true);
      };
      frame = requestAnimationFrame(step);
    });
  }

  function stop() {
    cancel(false);
  }

  target = t;
  draw();
  return { setState, stop, get progress() { return t; } };
}
