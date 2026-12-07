// Explorer ("Učenje"): an inline SVG drawing whose parts can be clicked to show an explanation.
// One or more scenes (each its own drawing), a button per hotspot (keyboard / screen reader
// access), an information panel and optional static information cards.
//
// A hotspot points at elements of the SVG by their id: "target": "plasma" or ["layer", "cell"].
// Drawings may contain their own CSS animations (they respect prefers-reduced-motion there).
// "wide": true puts a wide drawing above the buttons instead of beside them.
// A scene may set "state" (data-state on the drawing, e.g. "labeled" to show its labels).
// When an element belongs to several hotspots, a click picks the most specific one (fewest targets).
//
// Layers (a map with routes that can be switched on and off): a scene may list
//   "layers": [{ id, label, target: "svg-id" | ["ids"], color?, dash?: true, on?: true, text? }]
// Each layer is a toggle button; its SVG parts are hidden while it is off, and switching it on shows
// its "text". A hotspot with "layer": "<id>" exists only while that layer is on; "byLayer":
// { "<layer id>": "…" } adds a paragraph for every layer that is on (e.g. what a city meant in
// each war).
// "views": [{ id, label, viewBox: "x y w h" }] adds buttons that zoom the drawing to a part of it
// (the first view is shown at the start) – e.g. to read a map on a phone.

import { h, assert, exerciseHeader, uniqueId } from '../lib/dom.js';
import { loadInlineSvg } from '../lib/svg-inline.js';

const DEFAULT_TEXT = {
  pick: 'Klikni na deo slike ili na dugme da saznaš više.',
  scenes: 'Izaberi prikaz',
  parts: 'Delovi slike',
  loading: 'Učitavanje slike…',
  layers: 'Slojevi',
  views: 'Prikaz',
};

function validate(config) {
  assert(Array.isArray(config.scenes) && config.scenes.length > 0, 'scenes must be a non-empty array');
  for (const scene of config.scenes) {
    assert(scene.id && scene.image, 'every scene needs id and image');
    for (const spot of scene.hotspots ?? []) assert(spot.id && spot.target && spot.title, `hotspot in "${scene.id}" needs id, target and title`);
  }
}

function paragraphs(textOrList) {
  return (Array.isArray(textOrList) ? textOrList : [textOrList]).filter(Boolean).map((t) => h('p', {}, t));
}

export async function mount(root, config, { baseUrl } = {}) {
  validate(config);
  const text = { ...DEFAULT_TEXT, ...config.text };
  const scenes = config.scenes;

  const figure = h('div', { class: 'xp-figure' });
  const hotspotList = h('div', { class: 'xp-hotspots', role: 'group', 'aria-label': text.parts });
  const info = h('div', { class: 'xp-info', 'aria-live': 'polite' });
  const layerBar = h('div', { class: 'xp-layers', role: 'group', 'aria-label': text.layers });
  const viewBar = h('div', { class: 'segmented xp-views', role: 'group', 'aria-label': text.views });
  const sceneButtons = scenes.length > 1
    ? scenes.map((scene) => h('button', { type: 'button', class: 'seg', onclick: () => showScene(scene) }, scene.label))
    : [];

  const cards = (config.cards ?? []).map((card) => h(
    'section',
    { class: `xp-card ${card.tone ? `is-${card.tone}` : ''}` },
    card.title ? h('h3', {}, card.title) : null,
    paragraphs(card.text),
    card.list ? h('ul', {}, card.list.map((item) => h('li', {}, item))) : null,
  ));

  root.replaceChildren(h(
    'div',
    { class: 'card' },
    exerciseHeader(config),
    sceneButtons.length
      ? h('div', { class: 'segmented xp-scenes', role: 'group', 'aria-label': text.scenes }, sceneButtons)
      : null,
    layerBar,
    viewBar,
    h('div', { class: `xp-layout${config.wide ? ' is-wide' : ''}` }, figure, h('div', { class: 'xp-side' }, hotspotList, info)),
    cards.length ? h('div', { class: 'xp-cards' }, cards) : null,
  ));

  let drawing = null;
  let targets = new Map(); // hotspot id -> SVG elements
  let buttons = new Map();
  let active = null;
  let loadToken = 0;
  let layersOn = new Set();
  let layerParts = new Map(); // layer id -> SVG elements

  function showInfo(scene, spot) {
    if (!spot) {
      info.replaceChildren(...paragraphs(scene.intro ?? text.pick).map((p) => { p.classList.add('muted'); return p; }));
      return;
    }
    const layerNotes = (scene.layers ?? []).filter((l) => layersOn.has(l.id) && spot.byLayer?.[l.id])
      .map((l) => h('p', { class: 'xp-layer-note', style: l.color ? `--xp-layer: ${l.color}` : null }, h('strong', {}, `${l.label}: `), spot.byLayer[l.id]));
    info.replaceChildren(...[
      h('h3', {}, spot.title),
      ...paragraphs(spot.text),
      ...layerNotes,
      spot.facts ? h('dl', { class: 'xp-facts' }, spot.facts.map((f) => h('div', {}, h('dt', {}, f.label), h('dd', {}, f.value)))) : null,
    ].filter(Boolean));
  }

  function select(scene, spot) {
    active = spot;
    // A part may belong to several hotspots (a layer and its cells), so collect the active ones first.
    const on = new Set(spot ? targets.get(spot.id) : []);
    for (const elements of targets.values()) {
      for (const el of elements) el.classList.toggle('is-active', on.has(el));
    }
    drawing?.classList.toggle('has-active', Boolean(spot));
    for (const [id, button] of buttons) button.setAttribute('aria-pressed', String(spot?.id === id));
    showInfo(scene, spot);
  }

  function showLayer(scene, layer) {
    info.replaceChildren(h('h3', {}, layer.label), ...paragraphs(layer.text));
  }

  function applyLayers(scene) {
    for (const layer of scene.layers ?? []) {
      const on = layersOn.has(layer.id);
      for (const el of layerParts.get(layer.id) ?? []) el.style.display = on ? '' : 'none';
      layerBar.querySelector(`[data-layer="${CSS.escape(layer.id)}"]`)?.setAttribute('aria-pressed', String(on));
    }
    for (const spot of scene.hotspots ?? []) {
      const button = buttons.get(spot.id);
      if (button) button.hidden = Boolean(spot.layer) && !layersOn.has(spot.layer);
    }
  }

  function toggleLayer(scene, layer) {
    if (layersOn.has(layer.id)) layersOn.delete(layer.id);
    else layersOn.add(layer.id);
    applyLayers(scene);
    if (active?.layer && !layersOn.has(active.layer)) select(scene, null);
    if (layersOn.has(layer.id)) { select(scene, null); if (layer.text) showLayer(scene, layer); } else if (active) showInfo(scene, active);
  }

  function viewButtons(scene, svgEl) {
    const views = scene.views ?? [];
    const show = (view) => {
      const [, , w, h2] = view.viewBox.split(/[\s,]+/);
      svgEl.setAttribute('viewBox', view.viewBox);
      svgEl.setAttribute('width', w);
      svgEl.setAttribute('height', h2);
      viewBar.querySelectorAll('.seg').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === view.id)));
    };
    viewBar.replaceChildren(...views.map((view) => h('button', { type: 'button', class: 'seg', 'data-view': view.id, onclick: () => show(view) }, view.label)));
    viewBar.hidden = !views.length;
    if (views.length) show(views[0]);
  }

  function layerButtons(scene) {
    layersOn = new Set((scene.layers ?? []).filter((l) => l.on).map((l) => l.id));
    layerBar.replaceChildren(...(scene.layers ?? []).map((layer) => h('button', {
      type: 'button', class: 'xp-layer', 'data-layer': layer.id, 'aria-pressed': 'false', onclick: () => toggleLayer(scene, layer),
    }, h('span', { class: `xp-swatch${layer.dash ? ' is-dashed' : ''}`, style: layer.color ? `--xp-layer: ${layer.color}` : null, 'aria-hidden': 'true' }), layer.label)));
    layerBar.hidden = !scene.layers?.length;
  }

  async function showScene(scene) {
    const token = ++loadToken;
    sceneButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(scenes[i] === scene)));
    figure.replaceChildren(h('p', { class: 'muted' }, text.loading));
    const svgEl = await loadInlineSvg(new URL(scene.image, baseUrl), uniqueId('xp'));
    if (token !== loadToken) return; // another scene was chosen meanwhile
    svgEl.classList.add('xp-svg');
    svgEl.setAttribute('role', 'img');
    if (scene.alt) svgEl.setAttribute('aria-label', scene.alt);
    if (scene.state) svgEl.dataset.state = scene.state;
    // "data": { "step": "outside" } → data-step="outside" (lets a shared drawing show a stage).
    for (const [key, value] of Object.entries(scene.data ?? {})) svgEl.setAttribute(`data-${key}`, value);
    drawing = svgEl;
    figure.replaceChildren(svgEl);

    targets = new Map();
    buttons = new Map();
    for (const spot of scene.hotspots ?? []) {
      const ids = Array.isArray(spot.target) ? spot.target : [spot.target];
      const elements = ids.flatMap((id) => [...svgEl.querySelectorAll(`[data-source-id="${CSS.escape(id)}"]`)]);
      for (const el of elements) {
        el.classList.add('xp-target');
        if (!el.dataset.hotspot || Number(el.dataset.hotspotSize) > ids.length) {
          el.dataset.hotspot = spot.id;
          el.dataset.hotspotSize = String(ids.length);
        }
      }
      targets.set(spot.id, elements);
      buttons.set(spot.id, h('button', {
        type: 'button',
        class: 'xp-hotspot',
        'aria-pressed': 'false',
        onclick: () => select(scene, active?.id === spot.id ? null : spot),
      }, spot.button ?? spot.title));
    }
    hotspotList.replaceChildren(...buttons.values());
    hotspotList.hidden = buttons.size === 0;
    layerParts = new Map((scene.layers ?? []).map((l) => [l.id, (Array.isArray(l.target) ? l.target : [l.target])
      .flatMap((id) => [...svgEl.querySelectorAll(`[data-source-id="${CSS.escape(id)}"]`)])]));
    layerButtons(scene);
    applyLayers(scene);
    viewButtons(scene, svgEl);

    svgEl.addEventListener('click', (event) => {
      const el = event.target.closest('[data-hotspot]');
      if (!el) return;
      const spot = scene.hotspots.find((s) => s.id === el.dataset.hotspot);
      if (spot.layer && !layersOn.has(spot.layer)) return;
      select(scene, active?.id === spot.id ? null : spot);
    });
    select(scene, null);
  }

  await showScene(scenes[0]);
}
