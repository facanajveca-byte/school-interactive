// Picture select ("Izaberi sva tačna mesta na slici"): an inline SVG with several places; some are
// right answers, some are not. Every pick is explained at once and stays marked (green / red).
// The task is done when every right place is found. Score = right places − wrong picks (at least 0);
// only the first full round is reported. Every place also has a button, so nothing depends on
// clicking the picture.
//
// config: {
//   image, alt, state?, question,
//   places: [{ id, target: "svg-id" | ["ids"], label, correct: true|false, explanation }],
//   doneState?: "…",                    // data-state on the drawing once all right places are found
//   summary?: "…",                      // shown when the task is done
//   text?: { … }
// }

import { h, assert, format, exerciseHeader, liveRegion, uniqueId } from '../lib/dom.js';
import { loadInlineSvg } from '../lib/svg-inline.js';
import { reportResult } from '../lib/progress.js';

const DEFAULT_TEXT = {
  instruction: 'Klikni ili dodirni mesto na slici (ili dugme ispod slike). Pronađi sva tačna mesta.',
  found: 'Pronađeno: {found}/{total}',
  mistakes: 'Pogrešni izbori: {count}',
  correct: 'Tačno!',
  wrong: 'Pokušaj ponovo.',
  done: 'Završeno! Pronašla si sva tačna mesta.',
  score: 'Rezultat: {score}/{total}',
  showSolution: 'Prikaži rešenje',
  solutionShown: 'Rešenje je prikazano: sva tačna mesta su označena.',
  restart: 'Započni ponovo',
  places: 'Mesta na slici',
  loading: 'Učitavanje slike…',
};

function validate(config) {
  assert(config.image, 'image is required');
  assert(Array.isArray(config.places) && config.places.length > 1, 'places must have at least 2 entries');
  assert(config.places.some((p) => p.correct), 'at least one place must be correct');
  for (const p of config.places) assert(p.id && p.target && p.label, 'every place needs id, target and label');
}

export async function mount(root, config, { baseUrl } = {}) {
  validate(config);
  const text = { ...DEFAULT_TEXT, ...config.text };
  const places = config.places;
  const placeById = new Map(places.map((p) => [p.id, p]));
  const rightTotal = places.filter((p) => p.correct).length;
  let picked = new Set();
  let mistakes = 0;
  let revealed = false;
  let reported = false;
  let last = null;
  let drawing = null;
  const elementsBy = new Map();

  const figure = h('div', { class: 'pq-figure' }, h('p', { class: 'muted' }, text.loading));
  const buttons = h('div', { class: 'ps-buttons', role: 'group', 'aria-label': text.places });
  const side = h('div', { class: 'pq-side' });
  const live = liveRegion();
  root.replaceChildren(h('div', { class: 'card' }, exerciseHeader(config),
    h('div', { class: 'pq-layout' }, h('div', {}, figure, buttons), side), live));

  const foundCount = () => places.filter((p) => p.correct && picked.has(p.id)).length;
  const isDone = () => revealed || foundCount() === rightTotal;

  function paint() {
    for (const p of places) {
      const on = picked.has(p.id) || (revealed && p.correct);
      const cls = on ? (p.correct ? 'is-correct' : 'is-wrong') : null;
      for (const el of elementsBy.get(p.id) ?? []) {
        el.classList.toggle('is-correct', cls === 'is-correct');
        el.classList.toggle('is-wrong', cls === 'is-wrong');
      }
      const b = buttons.querySelector(`[data-place="${CSS.escape(p.id)}"]`);
      if (b) {
        b.classList.toggle('is-correct', cls === 'is-correct');
        b.classList.toggle('is-wrong', cls === 'is-wrong');
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      }
    }
    if (drawing && config.doneState) {
      if (isDone()) drawing.dataset.state = config.doneState;
      else if (config.state) drawing.dataset.state = config.state; else delete drawing.dataset.state;
    }
  }

  function pick(id) {
    const p = placeById.get(id);
    if (!p || isDone() || picked.has(id)) {
      if (p && picked.has(id)) { last = p; render(); }
      return;
    }
    picked.add(id);
    if (!p.correct) mistakes += 1;
    last = p;
    render();
  }

  function reveal() {
    revealed = true;
    last = null;
    render();
    live.textContent = text.solutionShown;
  }

  function start() {
    picked = new Set();
    mistakes = 0;
    revealed = false;
    last = null;
    render();
  }

  function render() {
    paint();
    const done = isDone();
    const found = foundCount();
    let feedback = null;
    if (last) {
      feedback = h('div', { class: `pq-feedback ${last.correct ? 'is-correct' : 'is-wrong'}` },
        h('span', { class: 'pq-icon', 'aria-hidden': 'true' }, last.correct ? '✓' : '✗'),
        h('strong', {}, `${last.label}: ${last.correct ? text.correct : text.wrong}`), ` ${last.explanation ?? ''}`);
    }
    let result = null;
    if (done) {
      const score = Math.max(0, rightTotal - mistakes);
      if (revealed) {
        result = h('div', { class: 'pq-feedback is-revealed' }, h('p', {}, text.solutionShown),
          config.summary ? h('p', {}, config.summary) : null);
      } else {
        result = h('div', { class: `result ${score === rightTotal ? 'is-success' : 'is-partial'}` },
          h('p', { class: 'score' }, format(text.score, { score, total: rightTotal })),
          h('p', {}, text.done), config.summary ? h('p', {}, config.summary) : null);
        if (!reported) { reported = true; reportResult(side, score, rightTotal); }
      }
    }
    side.replaceChildren(...[
      config.question ? h('h3', { class: 'pq-question' }, config.question) : null,
      h('p', { class: 'muted pq-instruction' }, text.instruction),
      h('div', { class: 'mc-top' },
        h('span', { class: 'ps-found' }, format(text.found, { found: revealed ? rightTotal : found, total: rightTotal })),
        h('span', { class: 'mc-count' }, format(text.mistakes, { count: mistakes }))),
      h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': rightTotal, 'aria-valuenow': found },
        h('div', { class: 'progress-fill', style: `width: ${((revealed ? rightTotal : found) / rightTotal) * 100}%` })),
      feedback,
      result,
      h('div', { class: 'actions' },
        done ? null : h('button', { type: 'button', class: 'btn btn-secondary', onclick: reveal }, text.showSolution),
        h('button', { type: 'button', class: done ? 'btn btn-primary' : 'btn btn-secondary', onclick: start }, text.restart)),
    ].filter(Boolean));
    if (feedback) live.textContent = feedback.textContent + (done && !revealed ? ` ${text.done}` : '');
  }

  const svgEl = await loadInlineSvg(new URL(config.image, baseUrl), uniqueId('ps'));
  svgEl.classList.add('pq-svg', 'ps-svg');
  svgEl.setAttribute('role', 'group');
  if (config.alt) svgEl.setAttribute('aria-label', config.alt);
  if (config.state) svgEl.dataset.state = config.state;
  drawing = svgEl;
  figure.replaceChildren(svgEl);

  for (const p of places) {
    const ids = Array.isArray(p.target) ? p.target : [p.target];
    const els = ids.flatMap((id) => [...svgEl.querySelectorAll(`[data-source-id="${CSS.escape(id)}"]`)]);
    assert(els.length, `place "${p.id}" has no element in the drawing`);
    elementsBy.set(p.id, els);
    for (const el of els) { el.classList.add('pq-target'); el.dataset.ps = p.id; }
    buttons.append(h('button', { type: 'button', class: 'ps-button', 'data-place': p.id, 'aria-pressed': 'false',
      onclick: () => pick(p.id) }, p.label));
  }
  svgEl.addEventListener('click', (event) => {
    const el = event.target.closest('[data-ps]');
    if (el) pick(el.dataset.ps);
  });
  svgEl.addEventListener('pointerover', (event) => {
    const id = event.target.closest?.('[data-ps]')?.dataset.ps;
    for (const [pid, els] of elementsBy) for (const el of els) el.classList.toggle('is-hover', pid === id);
  });
  svgEl.addEventListener('pointerleave', () => {
    for (const els of elementsBy.values()) for (const el of els) el.classList.remove('is-hover');
  });

  start();
}
