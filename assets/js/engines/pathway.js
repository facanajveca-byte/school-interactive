// Pathway: follow something step by step along a route drawn in an inline SVG
// (blood through the circulation, food through the digestive tract, air through the airways…).
//
// config: {
//   image, alt,
//   routes: [
//     { id, label, intro?, steps: [{ id, target: "svg-id" | ["ids"], title, text }] },
//     { id, label, combine: ["routeA", "routeB"] }      // steps of other routes, in order
//   ],
//   initialRoute?: route id shown first (default: the first route),
//   interval?: ms between steps when playing (default 3500),
//   text?: { … }
// }
// The SVG root gets data-route="<route id>", so the drawing's own CSS can fade parts that do not
// belong to the route. The current step's targets get "is-active" (others are dimmed).
// SMIL animations in the drawing run until "Pauziraj" and resume with "Pokreni animaciju".
// The drawing also gets data-step="<step id>" (its CSS can animate each step, e.g. a filling bladder).
// Optional "state" sets data-state on the drawing; "restartButton": true adds "Vrati na početak";
// "wide": true puts a wide drawing above the controls instead of beside them.
// "legend": [{ "symbol": "▲", "color": "#f08a24", "label": "otpadne materije" }] is shown under the drawing.

import { h, assert, format, exerciseHeader, liveRegion, uniqueId, prefersReducedMotion } from '../lib/dom.js';
import { loadInlineSvg } from '../lib/svg-inline.js';

const DEFAULT_TEXT = {
  routes: 'Izaberi prikaz',
  play: 'Pokreni animaciju',
  pause: 'Pauziraj',
  next: 'Sledeći korak',
  previous: 'Prethodni korak',
  restart: 'Vrati na početak',
  step: 'Korak {current} od {total}',
  steps: 'Koraci',
  controls: 'Kontrole animacije',
  loading: 'Učitavanje slike…',
  legend: 'Legenda',
};

function validate(config) {
  assert(config.image, 'image is required');
  assert(Array.isArray(config.routes) && config.routes.length > 0, 'routes must be a non-empty array');
  const ids = new Set(config.routes.map((r) => r.id));
  for (const route of config.routes) {
    assert(route.id && route.label, 'every route needs id and label');
    if (route.combine) {
      for (const id of route.combine) assert(ids.has(id) && id !== route.id, `route "${route.id}" combines unknown "${id}"`);
    } else {
      assert(Array.isArray(route.steps) && route.steps.length > 0, `route "${route.id}" needs steps`);
      for (const step of route.steps) assert(step.target && step.title, `a step in "${route.id}" needs target and title`);
    }
  }
}

export async function mount(root, config, { baseUrl } = {}) {
  validate(config);
  const text = { ...DEFAULT_TEXT, ...config.text };
  const byId = new Map(config.routes.map((r) => [r.id, r]));
  const stepsOf = (route) => (route.combine ? route.combine.flatMap((id) => stepsOf(byId.get(id))) : route.steps);
  const interval = config.interval ?? 3500;

  let route = byId.get(config.initialRoute) ?? config.routes[0];
  let index = 0;
  let timer = null;
  let drawing = null;
  let targets = new Map(); // SVG id -> elements

  const figure = h('div', { class: 'pw-figure' }, h('p', { class: 'muted' }, text.loading));
  const routeButtons = config.routes.map((r) => h('button', {
    type: 'button', class: 'seg', 'aria-pressed': 'false', onclick: () => { pause(); selectRoute(r); },
  }, r.label));
  const playButton = h('button', { type: 'button', class: 'btn btn-primary', 'aria-pressed': 'false', onclick: play }, text.play);
  const pauseButton = h('button', { type: 'button', class: 'btn btn-secondary', onclick: pause }, text.pause);
  const prevButton = h('button', { type: 'button', class: 'btn btn-secondary', onclick: () => { pause(); go(-1); } }, `← ${text.previous}`);
  const nextButton = h('button', { type: 'button', class: 'btn btn-secondary', onclick: () => { pause(); go(1); } }, `${text.next} →`);
  const restartButton = config.restartButton
    ? h('button', { type: 'button', class: 'btn btn-secondary', onclick: () => { pause(); index = 0; render(true); } }, text.restart)
    : null;
  const legend = config.legend?.length
    ? h('ul', { class: 'pw-legend', 'aria-label': text.legend }, config.legend.map((item) => h('li', {},
      h('span', { class: 'pw-legend-symbol', style: `color: ${item.color ?? 'inherit'}`, 'aria-hidden': 'true' }, item.symbol), item.label)))
    : null;
  const counter = h('p', { class: 'pw-counter' });
  const info = h('div', { class: 'pw-info' });
  const stepList = h('ol', { class: 'pw-steps', 'aria-label': text.steps });
  const intro = h('p', { class: 'pw-intro muted' });
  const live = liveRegion();

  root.replaceChildren(h(
    'div',
    { class: 'card' },
    exerciseHeader(config),
    h('div', { class: 'segmented pw-routes', role: 'group', 'aria-label': text.routes }, routeButtons),
    intro,
    h('div', { class: `pw-layout${config.wide ? ' is-wide' : ''}` },
      h('div', { class: 'pw-figure-wrap' }, figure, legend),
      h('div', { class: 'pw-side' },
        h('div', { class: 'pw-controls', role: 'group', 'aria-label': text.controls }, playButton, pauseButton, prevButton, nextButton, restartButton),
        counter,
        info,
        stepList)),
    live,
  ));

  function highlight(step) {
    if (!drawing) return;
    const wanted = new Set(Array.isArray(step.target) ? step.target : [step.target]);
    for (const [id, elements] of targets) {
      for (const el of elements) el.classList.toggle('is-active', wanted.has(id));
    }
    drawing.classList.add('has-active');
  }

  function render(announce) {
    const steps = stepsOf(route);
    const step = steps[index];
    routeButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(config.routes[i] === route)));
    intro.textContent = route.intro ?? '';
    intro.hidden = !route.intro;
    counter.textContent = format(text.step, { current: index + 1, total: steps.length });
    info.replaceChildren(h('h3', {}, step.title), h('p', {}, step.text ?? ''));
    stepList.replaceChildren(...steps.map((s, i) => h('li', {},
      h('button', {
        type: 'button',
        class: `pw-step ${i === index ? 'is-current' : ''} ${i < index ? 'is-done' : ''}`,
        'aria-current': i === index ? 'step' : null,
        onclick: () => { pause(); index = i; render(true); },
      }, s.title))));
    if (drawing) {
      drawing.dataset.route = route.id;
      drawing.dataset.step = step.id ?? '';
    }
    highlight(step);
    if (announce) live.textContent = `${counter.textContent}: ${step.title}. ${step.text ?? ''}`;
  }

  function selectRoute(r) {
    route = r;
    index = 0;
    render(true);
  }

  function go(delta) {
    const total = stepsOf(route).length;
    index = (index + delta + total) % total;
    render(true);
  }

  function setPlaying(playing) {
    playButton.setAttribute('aria-pressed', String(playing));
    if (drawing && typeof drawing.pauseAnimations === 'function') {
      if (playing) drawing.unpauseAnimations(); else drawing.pauseAnimations();
    }
  }

  function play() {
    if (timer) return;
    setPlaying(true);
    // With reduced motion the steps still advance (that is the content), just more slowly.
    timer = setInterval(() => go(1), prefersReducedMotion() ? interval * 1.5 : interval);
  }

  function pause() {
    clearInterval(timer);
    timer = null;
    setPlaying(false);
  }

  render(false);

  const svgEl = await loadInlineSvg(new URL(config.image, baseUrl), uniqueId('pw'));
  svgEl.classList.add('hl-svg');
  svgEl.setAttribute('role', 'img');
  if (config.alt) svgEl.setAttribute('aria-label', config.alt);
  if (config.state) svgEl.dataset.state = config.state;
  drawing = svgEl;
  figure.replaceChildren(svgEl);
  targets = new Map();
  for (const step of config.routes.flatMap((r) => r.steps ?? [])) {
    for (const id of Array.isArray(step.target) ? step.target : [step.target]) {
      if (targets.has(id)) continue;
      const elements = [...svgEl.querySelectorAll(`[data-source-id="${CSS.escape(id)}"]`)];
      elements.forEach((el) => el.classList.add('hl-target'));
      targets.set(id, elements);
    }
  }
  render(false);
}
