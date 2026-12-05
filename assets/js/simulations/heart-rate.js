// Heart rate renderer: an SVG heart that beats at the state's rate and shows the number.
// Each state has "bpm": a number, or [from, to] for a value that changes gradually
// (e.g. recovery after running), over "bpmSeconds" seconds (default 15).
// The drawing must contain an element with id "bpm-value" and use the CSS variable --beat
// (seconds per beat) for its animations.
//
// rendererOptions: { "image": "images/pulse-heart.svg", "alt": "…" }

import { uniqueId } from '../lib/dom.js';
import { loadInlineSvg } from '../lib/svg-inline.js';

export function createRenderer(container, { states, initialState, options, baseUrl }) {
  const stateById = new Map(states.map((s) => [s.id, s]));
  let drawing = null;
  let valueEl = null;
  let state = initialState;
  let bpm = null;
  let timer = null;
  let paused = false;

  function show(value) {
    bpm = value;
    if (!drawing) return;
    drawing.style.setProperty('--beat', `${(60 / value).toFixed(3)}s`);
    drawing.dataset.bpm = String(Math.round(value));
    if (valueEl) valueEl.textContent = String(Math.round(value));
  }

  function apply() {
    clearInterval(timer);
    timer = null;
    const target = stateById.get(state)?.bpm;
    if (!Array.isArray(target)) {
      show(target);
      return;
    }
    const [from, to] = target;
    const ticks = Math.max(1, Math.round((stateById.get(state).bpmSeconds ?? 15) * 2));
    let tick = 0;
    show(from);
    timer = setInterval(() => {
      if (paused) return;
      tick += 1;
      show(from + ((to - from) * tick) / ticks);
      if (tick >= ticks) {
        clearInterval(timer);
        timer = null;
      }
    }, 500);
  }

  loadInlineSvg(new URL(options.image, baseUrl), uniqueId('hr')).then((el) => {
    el.classList.add('ss-svg');
    el.setAttribute('role', 'img');
    if (options.alt) el.setAttribute('aria-label', options.alt);
    drawing = el;
    valueEl = el.querySelector('[data-source-id="bpm-value"]');
    container.replaceChildren(el);
    apply();
  });

  return {
    setState(id, { duration = 0 } = {}) {
      state = id;
      paused = false;
      drawing?.classList.remove('is-paused');
      apply();
      return new Promise((resolve) => setTimeout(() => resolve(true), duration));
    },
    stop() {
      paused = true;
      drawing?.classList.add('is-paused');
    },
    get bpm() { return bpm; },
  };
}
