// Simulation container: state buttons, automatic playback, stop, speed, a dynamic
// information panel and an optional knowledge check. The picture and its motion rules
// come from a separate renderer (assets/js/simulations/<name>.js), chosen in the JSON.
//
// Renderer contract — module exports createRenderer(container, options) returning:
//   setState(stateId, { duration }) -> Promise<boolean>  (true when the transition finished)
//   stop()                                               (freeze at the current frame)

import { h, assert, exerciseHeader, liveRegion, prefersReducedMotion } from '../lib/dom.js';
import { createQuestionSet } from '../lib/question-set.js';

const RENDERERS = {
  breathing: () => import('../simulations/breathing.js'),
  'svg-states': () => import('../simulations/svg-states.js'),
  'heart-rate': () => import('../simulations/heart-rate.js'),
};

const DEFAULT_TEXT = {
  auto: 'Automatski',
  stop: 'Zaustavi',
  next: 'Sledeći korak',
  restart: 'Ponovi',
  speed: 'Brzina animacije',
  controls: 'Kontrole simulacije',
};

function validate(config) {
  assert(RENDERERS[config.renderer], `unknown renderer "${config.renderer}"`);
  assert(Array.isArray(config.states) && config.states.length >= 2, 'states must have at least 2 entries');
  assert(Array.isArray(config.speeds) && config.speeds.length >= 1, 'speeds must be a non-empty array');
}

export async function mount(root, config, { baseUrl } = {}) {
  validate(config);
  const text = { ...DEFAULT_TEXT, ...config.text };
  const stateById = new Map(config.states.map((s) => [s.id, s]));
  let speed = config.speeds.find((s) => s.id === config.defaultSpeed) ?? config.speeds[0];
  let current = stateById.get(config.initialState) ?? config.states[0];
  let autoToken = 0; // increments to cancel a running automatic loop
  let autoRunning = false;

  const figure = h('div', { class: 'sim-figure' });
  const description = h('p', { class: 'sim-description', 'aria-live': 'polite' });
  const live = liveRegion();

  const stateButtons = config.states.map((state) => h('button', {
    type: 'button',
    class: 'btn btn-secondary sim-state',
    'aria-pressed': 'false',
    onclick: () => { stopAuto(); goTo(state); },
  }, state.label));
  const autoButton = h('button', { type: 'button', class: 'btn btn-secondary', 'aria-pressed': 'false', onclick: startAuto }, text.auto);
  const stopButton = h('button', { type: 'button', class: 'btn btn-secondary', onclick: stop }, text.stop);
  // Optional extra controls: "next" (step to the following state), "restart" (back to the first).
  const extraControls = (config.controls ?? []).map((name) => {
    if (name === 'next') return h('button', { type: 'button', class: 'btn btn-secondary', onclick: next }, text.next);
    if (name === 'restart') return h('button', { type: 'button', class: 'btn btn-secondary', onclick: restart }, text.restart);
    return null;
  });

  const speedButtons = config.speeds.map((s) => h('button', {
    type: 'button',
    class: 'seg',
    'aria-pressed': String(s === speed),
    onclick: () => {
      speed = s;
      speedButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(config.speeds[i] === speed)));
    },
  }, s.label));

  const infoValues = new Map();
  const infoPanel = config.infoFields?.length
    ? h('dl', { class: 'sim-info' }, config.infoFields.map((field) => {
      const value = h('dd', {});
      infoValues.set(field.id, value);
      return h('div', { class: 'sim-info-item' }, h('dt', {}, field.label), value);
    }))
    : null;

  const card = h(
    'div',
    { class: 'card' },
    exerciseHeader(config),
    h(
      'div',
      { class: 'sim-layout' },
      figure,
      h(
        'div',
        { class: 'sim-side' },
        h('div', { class: 'sim-controls', role: 'group', 'aria-label': text.controls },
          h('div', { class: 'sim-buttons' }, stateButtons),
          // "autoControls": false hides "Automatski" / "Zaustavi" (for states that are choices, not a cycle).
          config.autoControls === false && !extraControls.length
            ? null
            : h('div', { class: 'sim-buttons' }, config.autoControls === false ? null : [autoButton, stopButton], extraControls)),
        config.speeds.length > 1
          ? h('div', { class: 'sim-speed' }, h('span', { class: 'sim-speed-label' }, text.speed),
            h('div', { class: 'segmented', role: 'group', 'aria-label': text.speed }, speedButtons))
          : null,
        description,
        infoPanel,
      ),
    ),
    live,
  );
  root.replaceChildren(card);

  if (config.knowledgeCheck) {
    card.append(createQuestionSet(config.knowledgeCheck).element);
  }

  const { createRenderer } = await RENDERERS[config.renderer]();
  const renderer = createRenderer(figure, {
    states: config.states,
    initialState: current.id,
    options: config.rendererOptions ?? {},
    baseUrl,
  });

  function showState(state) {
    current = state;
    stateButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(config.states[i] === state)));
    description.textContent = state.description ?? '';
    for (const [id, el] of infoValues) el.textContent = state.values?.[id] ?? '';
  }

  function duration() {
    return prefersReducedMotion() ? 0 : speed.duration;
  }

  function goTo(state) {
    showState(state);
    return renderer.setState(state.id, { duration: duration() });
  }

  function setAuto(running) {
    autoRunning = running;
    autoButton.setAttribute('aria-pressed', String(running));
  }

  function stopAuto() {
    autoToken += 1;
    setAuto(false);
  }

  async function startAuto() {
    if (autoRunning) return;
    const token = ++autoToken;
    setAuto(true);
    const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    while (token === autoToken) {
      const index = config.states.indexOf(current);
      const next = config.states[(index + 1) % config.states.length];
      await goTo(next);
      if (token !== autoToken) break;
      // With reduced motion there is no animation, so the pause carries the rhythm.
      await pause(prefersReducedMotion() ? speed.duration : (config.autoPause ?? 500));
    }
  }

  function next() {
    stopAuto();
    const index = config.states.indexOf(current);
    goTo(config.states[(index + 1) % config.states.length]);
  }

  function restart() {
    stopAuto();
    goTo(config.states[0]);
  }

  function stop() {
    stopAuto();
    renderer.stop();
    live.textContent = text.stop;
  }

  showState(current);
}
