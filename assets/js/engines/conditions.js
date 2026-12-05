// Conditions: a few independent controls (e.g. temperature and activity) change an inline SVG
// drawing and some qualitative indicators ("Malo / Umereno / Mnogo"), never invented numbers.
//
// config: {
//   image, alt,
//   controls: [{ id, label, initial?, options: [{ id, label, level }] }],
//   indicators: [{ id, label, from: ["controlId", …],            // sum of the chosen levels
//                  scale: [{ upTo: 1, label: "Malo" }, { upTo: 3, label: "Umereno" }, { label: "Mnogo" }] }],
//   explain?: { indicator: "id", texts: ["text for level 0", "level 1", …] },
//   note?: "always shown below the indicators",
//   text?: { … }
// }
// The drawing gets data-<control id>="<option id>" and data-<indicator id>="<level index>",
// so its own CSS decides what each combination looks like.

import { h, assert, exerciseHeader, liveRegion, uniqueId } from '../lib/dom.js';
import { loadInlineSvg } from '../lib/svg-inline.js';

const DEFAULT_TEXT = {
  indicators: 'Šta se dešava u telu',
  loading: 'Učitavanje slike…',
};

function validate(config) {
  assert(config.image, 'image is required');
  assert(Array.isArray(config.controls) && config.controls.length > 0, 'controls must be a non-empty array');
  const ids = new Set(config.controls.map((c) => c.id));
  for (const c of config.controls) {
    assert(c.id && c.label && Array.isArray(c.options) && c.options.length > 1, `control "${c.id}" needs id, label and options`);
    for (const o of c.options) assert(o.id && o.label && Number.isFinite(o.level), `option in "${c.id}" needs id, label and level`);
  }
  for (const ind of config.indicators ?? []) {
    assert(ind.id && ind.label && Array.isArray(ind.scale) && ind.scale.length > 1, `indicator "${ind.id}" needs id, label and scale`);
    for (const id of [ind.from].flat()) assert(ids.has(id), `indicator "${ind.id}" uses unknown control "${id}"`);
  }
}

export async function mount(root, config, { baseUrl } = {}) {
  validate(config);
  const text = { ...DEFAULT_TEXT, ...config.text };
  const indicators = config.indicators ?? [];
  const chosen = new Map(config.controls.map((c) => [c.id, c.options.find((o) => o.id === c.initial) ?? c.options[0]]));
  let drawing = null;

  const figure = h('div', { class: 'cd-figure' }, h('p', { class: 'muted' }, text.loading));
  const groups = config.controls.map((control) => {
    const labelId = uniqueId('cd');
    const buttons = control.options.map((option) => h('button', {
      type: 'button',
      class: 'seg',
      'aria-pressed': 'false',
      'data-option': option.id,
      onclick: () => { chosen.set(control.id, option); update(true); },
    }, option.label));
    return {
      control,
      buttons,
      element: h('div', { class: 'cd-control' },
        h('p', { class: 'cd-control-label', id: labelId }, control.label),
        h('div', { class: 'segmented cd-options', role: 'group', 'aria-labelledby': labelId }, buttons)),
    };
  });
  const meters = indicators.map((ind) => {
    const value = h('span', { class: 'cd-value' });
    const bar = h('span', { class: 'cd-meter', 'aria-hidden': 'true' }, ind.scale.map(() => h('span', { class: 'cd-seg' })));
    return { ind, value, bar, element: h('div', { class: 'cd-indicator' }, h('span', { class: 'cd-ind-label' }, ind.label), bar, value) };
  });
  const explanation = h('p', { class: 'cd-explain' });
  const live = liveRegion();

  root.replaceChildren(h('div', { class: 'card' },
    exerciseHeader(config),
    h('div', { class: 'cd-layout' },
      figure,
      h('div', { class: 'cd-side' },
        groups.map((g) => g.element),
        meters.length ? h('div', { class: 'cd-indicators', 'aria-label': text.indicators, role: 'group' }, meters.map((m) => m.element)) : null,
        config.explain ? explanation : null,
        config.note ? h('p', { class: 'cd-note' }, config.note) : null)),
    live));

  function levelOf(ind) {
    const sum = [ind.from].flat().reduce((total, id) => total + chosen.get(id).level, 0);
    const index = ind.scale.findIndex((s) => s.upTo === undefined || sum <= s.upTo);
    return index === -1 ? ind.scale.length - 1 : index;
  }

  function update(announce) {
    const levels = new Map(indicators.map((ind) => [ind.id, levelOf(ind)]));
    for (const g of groups) {
      for (const b of g.buttons) b.setAttribute('aria-pressed', String(b.dataset.option === chosen.get(g.control.id).id));
    }
    for (const m of meters) {
      const level = levels.get(m.ind.id);
      m.value.textContent = m.ind.scale[level].label;
      m.bar.querySelectorAll('.cd-seg').forEach((seg, i) => seg.classList.toggle('is-on', i <= level));
      m.element.dataset.level = String(level);
    }
    if (config.explain) explanation.textContent = config.explain.texts[levels.get(config.explain.indicator)] ?? '';
    if (drawing) {
      for (const [id, option] of chosen) drawing.setAttribute(`data-${id}`, option.id);
      for (const [id, level] of levels) drawing.setAttribute(`data-${id}`, String(level));
    }
    if (announce) {
      live.textContent = [...meters.map((m) => `${m.ind.label}: ${m.value.textContent}`), explanation.textContent].join('. ');
    }
  }

  update(false);
  const svgEl = await loadInlineSvg(new URL(config.image, baseUrl), uniqueId('cd'));
  svgEl.classList.add('cd-svg');
  svgEl.setAttribute('role', 'img');
  if (config.alt) svgEl.setAttribute('aria-label', config.alt);
  drawing = svgEl;
  figure.replaceChildren(svgEl);
  update(false);
}
