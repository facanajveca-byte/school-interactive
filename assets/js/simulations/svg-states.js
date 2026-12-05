// Generic simulation renderer driven entirely by an SVG file.
// The drawing is inlined and its root gets data-state="<state id>"; CSS inside the SVG decides
// what each state looks like (e.g. svg[data-state="atria"] .atrium { transform: scale(.9) }).
// The transition length is exposed as the CSS variable --ss-duration.
// stop() pauses running CSS animations (class "is-paused" on the root).
//
// rendererOptions: { "image": "images/heart.svg", "alt": "…" }

import { uniqueId } from '../lib/dom.js';
import { loadInlineSvg } from '../lib/svg-inline.js';

export function createRenderer(container, { initialState, options, baseUrl }) {
  let drawing = null;
  let state = initialState;
  let duration = 0;
  let paused = false;
  let timer = null;
  let finish = null;

  function apply() {
    if (!drawing) return;
    drawing.style.setProperty('--ss-duration', `${duration}ms`);
    drawing.dataset.state = state;
    drawing.classList.toggle('is-paused', paused);
  }

  loadInlineSvg(new URL(options.image, baseUrl), uniqueId('ss')).then((el) => {
    el.classList.add('ss-svg');
    el.setAttribute('role', 'img');
    if (options.alt) el.setAttribute('aria-label', options.alt);
    drawing = el;
    apply();
    container.replaceChildren(el);
  });

  function cancel(completed) {
    clearTimeout(timer);
    if (finish) { finish(completed); finish = null; }
  }

  function setState(stateId, { duration: ms = 1000 } = {}) {
    cancel(false);
    state = stateId;
    duration = ms;
    paused = false;
    apply();
    return new Promise((resolve) => {
      finish = resolve;
      timer = setTimeout(() => cancel(true), ms);
    });
  }

  function stop() {
    cancel(false);
    paused = true;
    apply();
  }

  return { setState, stop };
}
