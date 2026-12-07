// Modes: one exercise page with tabs such as "Učenje" and "Vežbanje".
// Every mode holds one or more parts; a part is any other exercise config (explorer, matching,
// ordering, question-set, …) and is mounted the first time its tab is opened, then kept,
// so switching tabs never loses progress. ?mode=<id> in the URL opens a given tab directly.

import { h, assert, exerciseHeader } from '../lib/dom.js';
import { ENGINES } from './registry.js';

function validate(config) {
  assert(Array.isArray(config.modes) && config.modes.length > 0, 'modes must be a non-empty array');
  for (const mode of config.modes) {
    assert(mode.id && mode.label && Array.isArray(mode.parts) && mode.parts.length, `mode "${mode.id}" needs id, label and parts`);
    for (const part of mode.parts) assert(ENGINES[part.type] && part.type !== 'modes', `unknown part type "${part.type}"`);
  }
}

export async function mount(root, config, context = {}) {
  validate(config);
  // Each part keeps its own saved state (two final checks in one exercise must not share a session).
  const { store } = context;
  const partStore = (key) => (store ? {
    get: (name) => store.get(`${key}/${name}`),
    set: (name, value) => store.set(`${key}/${name}`, value),
  } : undefined);
  const panels = new Map();
  const tabs = config.modes.map((mode) => h('button', {
    type: 'button',
    class: 'seg',
    'aria-pressed': 'false',
    onclick: () => show(mode),
  }, mode.label));

  const body = h('div', { class: 'md-panels' });
  root.replaceChildren(h(
    'div',
    { class: 'card' },
    exerciseHeader(config),
    h('div', { class: 'segmented md-tabs', role: 'group', 'aria-label': config.modesLabel ?? 'Način rada' }, tabs),
    body,
  ));

  async function show(mode) {
    tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(config.modes[i] === mode)));
    for (const [id, panel] of panels) panel.hidden = id !== mode.id;
    if (panels.has(mode.id)) return;

    const panel = h('div', { class: 'md-panel' });
    panels.set(mode.id, panel);
    body.append(panel);
    if (mode.intro) panel.append(h('p', { class: 'md-intro' }, mode.intro));
    for (const [i, part] of mode.parts.entries()) {
      const slot = h('div', { class: 'md-part', 'data-part': `${mode.id}.${i}` });
      panel.append(slot);
      const engine = await ENGINES[part.type]();
      await engine.mount(slot, { ...part, headingLevel: 2 }, { ...context, store: partStore(`${mode.id}.${i}`) });
    }
  }

  const requested = new URLSearchParams(location.search).get('mode');
  await show(config.modes.find((m) => m.id === requested) ?? config.modes[0]);
}
