// Interactive flow diagram: boxes (nodes) connected by colour-coded, labelled arrows (flows).
// Explore mode: buttons switch "views" that highlight nodes/flows, animate particles along
// flows and show an explanation. Assessment mode: arrow directions are hidden and a question
// set is shown; after checking, the correct arrows are revealed.
// Vertical layout: every flow is a vertical arrow at its own x between two nodes.

import { h, svg, assert, exerciseHeader, uniqueId, prefersReducedMotion } from '../lib/dom.js';
import { createQuestionSet } from '../lib/question-set.js';

const DEFAULT_TEXT = {
  explore: 'Istraži',
  assess: 'Proveri znanje',
  modes: 'Način rada',
  views: 'Šta želiš da posmatraš?',
  legend: 'Legenda',
  hiddenHint: 'Smerovi strelica su sakriveni. Odgovori na pitanja, pa proveri.',
};

const PARTICLES_PER_FLOW = 3;
const PARTICLE_SECONDS = 2.4;

function validate(config) {
  assert(config.width > 0 && config.height > 0, 'width and height are required');
  assert(Array.isArray(config.nodes) && config.nodes.length >= 2, 'nodes must have at least 2 entries');
  const nodeIds = new Set(config.nodes.map((n) => n.id));
  for (const flow of config.flows ?? []) {
    assert(nodeIds.has(flow.from) && nodeIds.has(flow.to), `flow "${flow.id}" connects unknown nodes`);
  }
  assert(Array.isArray(config.views) && config.views.length >= 1, 'views must be a non-empty array');
}

export function mount(root, config, { baseUrl } = {}) {
  validate(config);
  const text = { ...DEFAULT_TEXT, ...config.text };
  const uid = uniqueId('dg');
  const nodeById = new Map(config.nodes.map((n) => [n.id, n]));
  let mode = 'explore';
  let view = config.views.find((v) => v.id === config.defaultView) ?? config.views[0];
  let revealed = true; // arrows show direction (false while an assessment is unanswered)
  let animation = null;

  // --- Static drawing
  const defs = svg('defs');
  const colors = [...new Set(config.flows.map((f) => f.color))];
  colors.forEach((color, i) => defs.append(svg(
    'marker',
    { id: `${uid}-head${i}`, viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 5, markerHeight: 5, orient: 'auto-start-reverse' },
    svg('path', { d: 'M0,0 L10,5 L0,10 Z', fill: color }),
  )));
  const markerFor = (color) => `url(#${uid}-head${colors.indexOf(color)})`;

  const nodeEls = new Map();
  const nodesLayer = svg('g', { class: 'dg-nodes' });
  for (const node of config.nodes) {
    const g = svg(
      'g',
      { class: 'dg-node' },
      svg('rect', { x: node.x, y: node.y, width: node.w, height: node.h, rx: 18, class: 'dg-node-box' }),
      node.image ? svg('image', {
        href: new URL(node.image, baseUrl).href,
        x: node.x + 12,
        y: node.y + 40,
        width: node.w - 24,
        height: node.h - 50,
        preserveAspectRatio: 'xMidYMid meet',
      }) : null,
      svg('text', { x: node.x + 18, y: node.y + 30, class: 'dg-node-label' }, node.label),
    );
    nodeEls.set(node.id, g);
    nodesLayer.append(g);
  }

  // Arrow end points: from the edge of one box to the facing edge of the other.
  function flowEnds(flow) {
    const a = nodeById.get(flow.from);
    const b = nodeById.get(flow.to);
    const down = a.y < b.y;
    const gap = 6;
    return {
      x: flow.x,
      y1: down ? a.y + a.h + gap : a.y - gap,
      y2: down ? b.y - gap : b.y + b.h + gap,
    };
  }

  const flowEls = new Map();
  const flowsLayer = svg('g', { class: 'dg-flows' });
  for (const flow of config.flows) {
    const { x, y1, y2 } = flowEnds(flow);
    const line = svg('line', { x1: x, y1, x2: x, y2, stroke: flow.color, class: 'dg-flow-line' });
    const label = svg('text', {
      x: x + (flow.labelSide === 'left' ? -18 : 18),
      y: (y1 + y2) / 2 + 7,
      fill: flow.color,
      'text-anchor': flow.labelSide === 'left' ? 'end' : 'start',
      class: 'dg-flow-label',
    }, flow.label);
    const unknown = svg('g', { class: 'dg-unknown' },
      svg('circle', { cx: x, cy: (y1 + y2) / 2, r: 14 }),
      svg('text', { x, y: (y1 + y2) / 2 + 6, 'text-anchor': 'middle' }, '?'));
    const g = svg('g', { class: 'dg-flow' }, line, label, unknown);
    flowEls.set(flow.id, { g, line });
    flowsLayer.append(g);
  }

  const annotations = svg('g', { class: 'dg-annotations' }, (config.annotations ?? []).map((a) => svg(
    'text',
    { x: a.x, y: a.y, class: 'dg-annotation', 'text-anchor': a.anchor ?? 'start' },
    (Array.isArray(a.text) ? a.text : [a.text]).map((line, i) => svg('tspan', { x: a.x, dy: i ? '1.2em' : 0 }, line)),
  )));
  const particles = svg('g', { class: 'dg-particles', 'aria-hidden': 'true' });

  const drawing = svg(
    'svg',
    { class: 'dg-svg', viewBox: `0 0 ${config.width} ${config.height}`, role: 'img', 'aria-label': config.diagramLabel ?? config.title },
    defs, nodesLayer, annotations, flowsLayer, particles,
  );

  // --- Controls
  const modeButtons = {
    explore: h('button', { type: 'button', class: 'seg', onclick: () => setMode('explore') }, text.explore),
    assess: config.assessment ? h('button', { type: 'button', class: 'seg', onclick: () => setMode('assess') }, text.assess) : null,
  };
  const viewButtons = config.views.map((v) => h('button', {
    type: 'button',
    class: 'btn btn-secondary dg-view',
    'aria-pressed': 'false',
    onclick: () => setView(v),
  }, v.label));
  const explanation = h('div', { class: 'dg-explanation', 'aria-live': 'polite' });
  const legend = config.legend
    ? h('ul', { class: 'dg-legend', 'aria-label': text.legend }, config.legend.map((item) => h(
      'li',
      {},
      h('span', { class: 'dg-swatch', style: `background: ${item.color}` }),
      item.label,
    )))
    : null;

  const exploreControls = h('div', { class: 'dg-explore' },
    h('p', { class: 'dg-views-label' }, text.views),
    h('div', { class: 'dg-views' }, viewButtons),
    explanation);

  let questionSet = null;
  const assessControls = h('div', { class: 'dg-assess', hidden: true });
  if (config.assessment) {
    questionSet = createQuestionSet(config.assessment, {
      onCheck: () => { revealed = true; applyView(); },
      onReset: () => { revealed = false; applyView(); },
    });
    assessControls.append(h('p', { class: 'muted' }, text.hiddenHint), questionSet.element);
  }

  root.replaceChildren(h(
    'div',
    { class: 'card' },
    exerciseHeader(config),
    modeButtons.assess
      ? h('div', { class: 'segmented dg-modes', role: 'group', 'aria-label': text.modes }, modeButtons.explore, modeButtons.assess)
      : null,
    h(
      'div',
      { class: 'dg-layout' },
      h('div', { class: 'dg-figure' }, drawing, legend),
      h('div', { class: 'dg-side' }, exploreControls, assessControls),
    ),
  ));

  // --- Behaviour
  function setMode(next) {
    mode = next;
    modeButtons.explore.setAttribute('aria-pressed', String(mode === 'explore'));
    modeButtons.assess?.setAttribute('aria-pressed', String(mode === 'assess'));
    exploreControls.hidden = mode !== 'explore';
    assessControls.hidden = mode !== 'assess';
    if (mode === 'assess') {
      questionSet.reset(); // also hides the arrow directions via onReset
    } else {
      revealed = true;
      applyView();
    }
  }

  function setView(next) {
    view = next;
    applyView();
  }

  function applyView() {
    const exploring = mode === 'explore';
    const active = exploring ? view : null;
    viewButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(config.views[i] === view)));

    for (const [id, g] of nodeEls) {
      g.classList.toggle('is-dimmed', Boolean(active?.nodes) && !active.nodes.includes(id));
    }
    for (const flow of config.flows) {
      const { g, line } = flowEls.get(flow.id);
      const showDirection = exploring || revealed;
      g.classList.toggle('is-dimmed', Boolean(active?.flows) && !active.flows.includes(flow.id));
      g.classList.toggle('is-hidden-direction', !showDirection);
      if (showDirection) line.setAttribute('marker-end', markerFor(flow.color));
      else line.removeAttribute('marker-end');
    }

    explanation.replaceChildren(
      active?.explanation ? h('p', {}, active.explanation) : '',
      active?.path ? h('p', { class: 'dg-path' }, active.path) : '',
    );
    animate(exploring ? (active?.animate ?? []) : []);
  }

  function animate(flowIds) {
    if (animation) cancelAnimationFrame(animation);
    animation = null;
    particles.replaceChildren();
    if (!flowIds.length || prefersReducedMotion()) return;

    const items = [];
    for (const id of flowIds) {
      const flow = config.flows.find((f) => f.id === id);
      const { x, y1, y2 } = flowEnds(flow);
      for (let i = 0; i < PARTICLES_PER_FLOW; i += 1) {
        const g = svg(
          'g',
          { class: 'dg-particle' },
          svg('circle', { r: 18, fill: flow.color }),
          svg('text', { y: 5, 'text-anchor': 'middle' }, flow.particle ?? flow.label),
        );
        particles.append(g);
        items.push({ g, x, y1, y2, offset: i / PARTICLES_PER_FLOW });
      }
    }
    const start = performance.now();
    const step = (now) => {
      const cycle = ((now - start) / 1000) / PARTICLE_SECONDS;
      for (const p of items) {
        const k = (cycle + p.offset) % 1;
        const y = p.y1 + (p.y2 - p.y1) * k;
        const fade = Math.min(1, k * 6, (1 - k) * 6);
        p.g.setAttribute('transform', `translate(${p.x} ${y})`);
        p.g.setAttribute('opacity', fade.toFixed(2));
      }
      animation = requestAnimationFrame(step);
    };
    animation = requestAnimationFrame(step);
  }

  setMode('explore');
}
