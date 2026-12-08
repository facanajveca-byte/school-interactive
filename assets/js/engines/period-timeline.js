// Period timeline ("Lenta vremena sa periodima"): periods drawn to scale as bars on one shared
// century scale, each on its own row, so periods that overlap (e.g. Romanesque and early Gothic)
// are shown overlapping. One highlighted year (e.g. 1348) is a vertical line through every row.
// The student puts the event cards on the periods: tap a card, then a period (or drag the card
// onto it). "Proveri odgovor" marks every period and explains it; "Ponovi greške" sends the wrong
// cards back; "Prikaži rešenje" fills in everything; "Započni ponovo" starts again. Only the
// first check is reported.
//
// config: {
//   from: 900, to: 1500,                     // the scale, whole centuries
//   marker?: { year: 1348, label: "1348.", note: "…" },
//   accents?: [{ id, label }],               // categories – colour by position (max 6), always named
//   periods: [{ id, from, to, label: "X–XII vek", card: "Razvoj romanike", accent?, explanation }],
//   summary?: "…",                           // shown once everything is in place
//   text?: { … }
// }

import { h, assert, format, exerciseHeader, liveRegion, shuffle, resultMark } from '../lib/dom.js';
import { reportResult } from '../lib/progress.js';

const DEFAULT_TEXT = {
  hint: 'Izaberi karticu, a zatim period na lenti. Karticu možeš i da prevučeš. Dodirom na postavljenu karticu vraćaš je među kartice.',
  pool: 'Kartice',
  poolEmpty: 'Sve kartice su postavljene.',
  slotEmpty: 'Postavi karticu',
  century: 'vek',
  selected: 'Izabrano: {label} – sada izaberi period.',
  placed: '{label}: {period}',
  progress: 'Postavljeno: {done}/{total}',
  check: 'Proveri odgovor',
  retry: 'Ponovi greške',
  showSolution: 'Prikaži rešenje',
  restart: 'Započni ponovo',
  correctHere: 'Ovde ide: {label}',
  firstAttempt: 'Tačno iz prvog pokušaja: {score}/{total}',
  allCorrect: 'Tačno! Sve kartice su na pravom mestu.',
  someWrong: 'Periodi označeni sa ✗ nemaju pravu karticu. „Ponovi greške“ vraća te kartice, a tačne ostaju.',
  solutionShown: 'Ovo je tačan raspored.',
  periods: 'Periodi na lenti vremena',
};

const ROMAN = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
function roman(n) {
  let out = '';
  for (const [value, numeral] of ROMAN) while (n >= value) { out += numeral; n -= value; }
  return out;
}

function validate(config) {
  assert(Number.isFinite(config.from) && Number.isFinite(config.to) && config.to > config.from, 'from and to must be years, from < to');
  assert(config.from % 100 === 0 && config.to % 100 === 0, 'the scale must start and end on whole centuries');
  assert(Array.isArray(config.periods) && config.periods.length > 1, 'periods must have at least 2 entries');
  const ids = new Set();
  for (const p of config.periods) {
    assert(p.id && !ids.has(p.id), `period id "${p.id}" missing or repeated`);
    ids.add(p.id);
    assert(p.label && p.card && p.from >= config.from && p.to <= config.to && p.to > p.from, `period "${p.id}" needs label, card and from < to inside the scale`);
  }
}

export function mount(root, config) {
  validate(config);
  const text = { ...DEFAULT_TEXT, ...config.text };
  const span = config.to - config.from;
  const pct = (year) => `${((year - config.from) / span) * 100}%`;
  const accents = new Map((config.accents ?? []).map((a, i) => [a.id, { ...a, index: i + 1 }]));
  const periods = config.periods.slice().sort((a, b) => a.from - b.from || a.to - b.to);
  const byId = new Map(periods.map((p) => [p.id, p]));

  let poolOrder = [];
  let placed = new Map(); // period id -> card (period) id
  let selected = null;
  let checked = false;
  let solution = false;
  let firstScore = null;

  const body = h('div', { class: 'pt-body' });
  const live = liveRegion();
  root.replaceChildren(h('div', { class: 'card pt' }, exerciseHeader(config), body, live));

  function start() {
    poolOrder = shuffle(periods.map((p) => p.id));
    placed = new Map();
    selected = null;
    checked = false;
    solution = false;
    firstScore = null;
    render();
  }

  const cardOwner = () => new Map([...placed].map(([slot, card]) => [card, slot]));
  const score = () => periods.filter((p) => placed.get(p.id) === p.id).length;

  function choose(cardId) {
    if (checked) return;
    selected = cardId;
    live.textContent = format(text.selected, { label: byId.get(cardId).card });
    render('[data-slot]');
  }

  function put(cardId, slotId) {
    const owner = cardOwner().get(cardId);
    if (owner) placed.delete(owner);
    placed.set(slotId, cardId);
    selected = null;
    live.textContent = format(text.placed, { label: byId.get(cardId).card, period: byId.get(slotId).label });
  }

  function slotClick(slotId) {
    if (checked) return;
    if (selected) {
      put(selected, slotId);
      const next = poolOrder.find((id) => !cardOwner().has(id));
      render(next ? `[data-card="${next}"]` : '.pt-check');
      return;
    }
    if (placed.has(slotId)) {
      const card = placed.get(slotId);
      placed.delete(slotId);
      selected = card;
      render(`[data-card="${card}"]`);
    }
  }

  function startDrag(event, cardId, button) {
    if (checked || event.button !== 0) return;
    const sx = event.clientX;
    const sy = event.clientY;
    let ghost = null;
    let over = null;
    const slotAt = (x, y) => document.elementFromPoint(x, y)?.closest('.pt-lane')?.querySelector('.pt-slot');
    const onMove = (e) => {
      if (!ghost) {
        if (Math.hypot(e.clientX - sx, e.clientY - sy) < 8) return;
        ghost = h('div', { class: 'mt-ghost' }, byId.get(cardId).card);
        document.body.append(ghost);
        button.classList.add('is-dragging');
      }
      e.preventDefault();
      ghost.style.left = `${e.clientX}px`;
      ghost.style.top = `${e.clientY}px`;
      const target = slotAt(e.clientX, e.clientY);
      if (target !== over) {
        over?.classList.remove('is-drop-target');
        target?.classList.add('is-drop-target');
        over = target;
      }
    };
    const onEnd = (e) => {
      button.removeEventListener('pointermove', onMove);
      button.removeEventListener('pointerup', onEnd);
      button.removeEventListener('pointercancel', onEnd);
      if (!ghost) return;
      ghost.remove();
      button.classList.remove('is-dragging');
      over?.classList.remove('is-drop-target');
      button.dataset.dragged = '1';
      setTimeout(() => { delete button.dataset.dragged; }, 0);
      const target = e.type === 'pointerup' ? slotAt(e.clientX, e.clientY) : null;
      if (target) {
        put(cardId, target.dataset.slot);
        render('.pt-pool .tl-card, .pt-check');
      }
    };
    try { button.setPointerCapture(event.pointerId); } catch { /* synthetic pointer */ }
    button.addEventListener('pointermove', onMove);
    button.addEventListener('pointerup', onEnd);
    button.addEventListener('pointercancel', onEnd);
  }

  function check() {
    checked = true;
    selected = null;
    const s = score();
    if (firstScore === null) {
      firstScore = s;
      reportResult(root, s, periods.length);
    }
    live.textContent = s === periods.length ? text.allCorrect : format(text.firstAttempt, { score: firstScore, total: periods.length });
    render('.pt-result');
  }

  function retryWrong() {
    for (const p of periods) if (placed.get(p.id) !== p.id) placed.delete(p.id);
    checked = false;
    selected = poolOrder.find((id) => !cardOwner().has(id)) ?? null;
    render(selected ? `[data-card="${selected}"]` : '.pt-check');
  }

  function showSolution() {
    placed = new Map(periods.map((p) => [p.id, p.id]));
    checked = true;
    solution = true;
    selected = null;
    render('.pt-result');
  }

  // ---------------------------------------------------------------- view
  function legend() {
    const used = [...accents.values()].filter((a) => periods.some((p) => p.accent === a.id));
    if (!used.length) return null;
    return h('ul', { class: 'tl-legend' }, used.map((a) => h('li', { class: `tl-accent-${a.index}` }, h('span', { class: 'tl-swatch', 'aria-hidden': 'true' }), a.label)));
  }

  function scale() {
    const centuries = [];
    for (let y = config.from; y < config.to; y += 100) centuries.push(y);
    return h('div', { class: 'pt-scale', 'aria-hidden': 'true' },
      centuries.map((y) => h('span', { class: 'pt-century', style: `left: ${pct(y)}; width: ${pct(config.from + 100)}` },
        h('strong', {}, roman(y / 100 + 1)), h('small', {}, text.century))),
      config.marker ? h('span', { class: 'pt-marker-label', style: `left: ${pct(config.marker.year)}` }, `★ ${config.marker.label}`) : null);
  }

  function lane(p) {
    const card = placed.get(p.id);
    const right = checked && card === p.id;
    const wrong = checked && card !== p.id;
    const accent = accents.get(p.accent);
    return h('li', { class: `pt-lane${accent ? ` tl-accent-${accent.index}` : ''}${right ? ' is-correct' : ''}${wrong ? ' is-wrong' : ''}`, 'data-period': p.id },
      h('div', { class: 'pt-track', 'aria-hidden': 'true' },
        h('span', { class: 'pt-bar', style: `left: ${pct(p.from)}; width: ${pct(config.from + (p.to - p.from))}` }),
        config.marker ? h('span', { class: 'pt-marker', style: `left: ${pct(config.marker.year)}` }) : null),
      h('div', { class: 'pt-slot-wrap' },
        h('button', {
          type: 'button', class: `pt-slot${card ? ' is-filled' : ''}${selected ? ' is-armed' : ''}`, 'data-slot': p.id, disabled: checked,
          onclick: () => slotClick(p.id),
        },
        h('span', { class: 'pt-period' }, p.label),
        h('span', { class: 'pt-card-text' }, card ? byId.get(card).card : text.slotEmpty)),
        checked ? h('span', { class: 'tl-mark' }, resultMark(right)) : null),
      wrong ? h('p', { class: 'pt-feedback' }, format(text.correctHere, { label: p.card }), p.explanation ? ` ${p.explanation}` : '') : null,
      right && p.explanation ? h('p', { class: 'pt-feedback' }, p.explanation) : null);
  }

  function render(focus) {
    const owners = cardOwner();
    const free = poolOrder.filter((id) => !owners.has(id));
    const total = periods.length;
    const s = score();
    const pool = h('div', { class: 'pt-pool' },
      h('h3', { class: 'mt-heading' }, text.pool),
      free.length
        ? h('ul', { class: 'tl-cards pt-cards' }, free.map((id) => {
          const button = h('button', {
            type: 'button', class: 'tl-card', 'data-card': id, 'aria-pressed': String(selected === id), disabled: checked,
            onclick: () => { if (!button.dataset.dragged) choose(id); },
          }, byId.get(id).card);
          button.addEventListener('pointerdown', (ev) => startDrag(ev, id, button));
          return h('li', {}, button);
        }))
        : h('p', { class: 'muted tl-pool-empty' }, text.poolEmpty));

    const allRight = checked && s === total;
    const result = checked
      ? h('div', { class: `result pt-result${allRight ? ' is-success' : ''}`, tabindex: '-1' },
        h('p', { class: 'score' }, solution ? text.solutionShown : format(text.firstAttempt, { score: firstScore, total })),
        solution ? null : h('p', {}, allRight ? text.allCorrect : text.someWrong),
        (allRight || solution) && config.summary ? h('p', { class: 'pt-summary' }, config.summary) : null)
      : null;

    body.replaceChildren(...[
      h('p', { class: 'mt-hint' }, text.hint),
      legend(),
      h('p', { class: 'tl-progress' }, format(text.progress, { done: placed.size, total })),
      pool,
      h('div', { class: 'pt-chart', style: `--pt-cols: ${span / 100}` }, scale(), h('ol', { class: 'pt-lanes', 'aria-label': text.periods }, periods.map(lane))),
      config.marker?.note ? h('p', { class: 'pt-marker-note' }, h('strong', {}, `★ ${config.marker.label}`), ` ${config.marker.note}`) : null,
      selected ? h('p', { class: 'tl-selected', role: 'status' }, format(text.selected, { label: byId.get(selected).card })) : null,
      h('div', { class: 'actions' },
        !checked ? h('button', { type: 'button', class: 'btn btn-primary pt-check', disabled: placed.size < total, onclick: check }, text.check) : null,
        checked && !solution && s < total ? h('button', { type: 'button', class: 'btn btn-primary pt-retry', onclick: retryWrong }, text.retry) : null,
        h('button', { type: 'button', class: 'btn btn-secondary pt-solution', onclick: showSolution }, text.showSolution),
        h('button', { type: 'button', class: 'btn btn-secondary pt-restart', onclick: start }, text.restart)),
      result,
    ].filter(Boolean));
    if (focus) body.querySelector(focus)?.focus({ preventScroll: true });
  }

  start();
}
