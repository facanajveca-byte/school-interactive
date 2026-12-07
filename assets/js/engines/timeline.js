// Timeline: events in chronological order, grouped by century, one under the other (so nothing
// scrolls sideways on a phone). Events are evenly spaced, not to scale; "sequenceNote" says so.
//
//   task "explore" – every event is shown (learning).
//   task "place"   – the years are shown and the events are cards to put on them: tap a card,
//                    then a year (or drag the card onto the year). "Proveri odgovor" marks every
//                    year; "Ponovi greške" sends the wrong cards back; "Prikaži odgovor" fills in
//                    everything; "Počni ispočetka" starts again. Only the first check counts.
//
// {
//   type: "timeline", task: "explore" | "place", sequenceNote?: "…",
//   accents?: [{ id, label }],          // e.g. states – coloured by position (max 6), always named
//   spans?: [{ from, to, label, accent? }],  // a bar beside the years from..to (e.g. a war), in its accent colour
//   events: [{ id, year, yearLabel?, label, accent?, extra?: true, note?,
//              approx?: true,           // a period, not an exact year ("VII vek"): marked "približno"
//              key?: true,              // one of the most important dates: marked "Zapamti"
//              person?: "…",            // historical figure, shown under the label
//              endYear?: 1099,          // lasts several years: shown as "1096–1099." and marked "traje više godina"
//              icon?: "images/…svg",    // explore: a small picture beside the event
//              more?: "…" }],           // explore: opened with "Saznaj više"
//   levels?: [{ id, label, events: [ids] }]   // place: a choice of sets, the first is default
// }

import { h, assert, format, exerciseHeader, liveRegion, shuffle, resultMark } from '../lib/dom.js';
import { reportResult } from '../lib/progress.js';

const DEFAULT_TEXT = {
  century: '{century}. vek',
  extra: 'Dopunsko gradivo',
  levels: 'Izaberi godine',
  pool: 'Događaji',
  poolEmpty: 'Svi događaji su postavljeni.',
  slotEmpty: 'Postavi događaj',
  hint: 'Izaberi događaj, a zatim godinu na lenti. Događaj možeš i da prevučeš. Dodirom na postavljeni događaj vraćaš ga među događaje.',
  selected: 'Izabrano: {label} – sada izaberi godinu.',
  placed: '{label}: {year}',
  progress: 'Postavljeno: {done}/{total}',
  check: 'Proveri odgovor',
  retry: 'Ponovi greške',
  showSolution: 'Prikaži odgovor',
  restart: 'Počni ispočetka',
  correctHere: 'Ovde ide: {label}',
  firstAttempt: 'Tačno iz prvog pokušaja: {score}/{total}',
  score: 'Tačno postavljeno: {score}/{total}',
  mastered: 'Savladano: {count}/{total}',
  mistakes: 'Broj grešaka: {count}',
  allCorrect: 'Svi događaji su na pravom mestu!',
  someWrong: 'Godine označene sa ✗ nemaju pravi događaj. „Ponovi greške“ vraća te događaje, a tačni ostaju.',
  solutionShown: 'Ovo je tačan raspored.',
  toReview: 'Ponovi ove događaje:',
  approx: 'približno',
  range: 'traje više godina',
  key: 'Zapamti',
  more: 'Saznaj više',
  percent: 'Uspešnost: {percent}%',
};

const ROMAN = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
function roman(n) {
  let out = '';
  for (const [value, numeral] of ROMAN) while (n >= value) { out += numeral; n -= value; }
  return out;
}
const centuryOf = (year) => Math.floor((year - 1) / 100) + 1;

function validate(config) {
  assert(Array.isArray(config.events) && config.events.length > 0, 'events must be a non-empty array');
  const ids = new Set(config.events.map((e) => e.id));
  assert(ids.size === config.events.length, 'event ids must be unique');
  for (const e of config.events) assert(e.id && e.label && Number.isFinite(e.year), `event "${e.id}" needs id, label and year`);
  for (const level of config.levels ?? []) assert(level.events.every((id) => ids.has(id)), `level "${level.id}" has an unknown event`);
}

export function mount(root, config, { baseUrl } = {}) {
  validate(config);
  const text = { ...DEFAULT_TEXT, ...config.text };
  const accents = new Map((config.accents ?? []).map((a, i) => [a.id, { ...a, index: i + 1 }]));
  const byId = new Map(config.events.map((e) => [e.id, e]));
  const place = config.task === 'place';
  const yearLabel = (e) => e.yearLabel ?? (e.endYear ? `${e.year}–${e.endYear}.` : `${e.year}.`);

  let level = config.levels?.[0] ?? null;
  let events = [];
  let poolOrder = [];
  let placed = new Map(); // slot event id -> card event id
  let selected = null;
  let checked = false;
  let solution = false;
  let firstScore = null;
  let firstMissed = [];

  const body = h('div', { class: 'tl-body' });
  const live = liveRegion();
  root.replaceChildren(h('div', { class: `card tl${config.events.some((e) => e.approx || e.endYear) ? ' has-periods' : ''}` },
    exerciseHeader(config),
    place && config.levels?.length > 1 ? h('div', { class: 'segmented tl-levels', role: 'group', 'aria-label': text.levels },
      config.levels.map((l) => h('button', { type: 'button', class: 'seg', 'data-level': l.id, onclick: () => { level = l; start(); } }, l.label))) : null,
    body, live));

  function start() {
    events = (level ? level.events.map((id) => byId.get(id)) : config.events).slice().sort((a, b) => a.year - b.year);
    poolOrder = shuffle(events.map((e) => e.id));
    placed = new Map();
    selected = null;
    checked = false;
    solution = false;
    firstScore = null;
    firstMissed = [];
    root.querySelectorAll('.tl-levels .seg').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.level === level?.id)));
    render();
  }

  // ---------------------------------------------------------------- the line
  function accentTag(e) {
    const accent = accents.get(e.accent);
    return accent ? h('span', { class: `tl-tag tl-accent-${accent.index}` }, accent.label) : null;
  }

  function line(content) {
    const rows = [];
    let lastCentury = null;
    const spans = config.spans ?? [];
    events.forEach((e) => {
      const century = centuryOf(e.year);
      if (century !== lastCentury) {
        rows.push(h('li', { class: 'tl-century', 'aria-hidden': 'true' }, format(text.century, { century: roman(century) })));
        lastCentury = century;
      }
      for (const span of spans) {
        if (e.year >= span.from && !events.some((x) => x.year >= span.from && x.year < e.year)) {
          const spanAccent = accents.get(span.accent);
          rows.push(h('li', { class: `tl-span-label${spanAccent ? ` tl-accent-${spanAccent.index}` : ''}` }, span.label));
        }
      }
      const span = spans.find((s) => e.year >= s.from && e.year <= s.to);
      const inSpan = Boolean(span);
      const spanAccent = accents.get(span?.accent);
      const accent = accents.get(e.accent);
      rows.push(h('li', {
        class: `tl-row${inSpan ? ' in-span' : ''}${spanAccent ? ` tl-span-${spanAccent.index}` : ''}${accent ? ` tl-accent-${accent.index}` : ''}${e.extra ? ' is-extra' : ''}${e.key ? ' is-key' : ''}${e.endYear ? ' is-range' : ''}`,
        'data-event': e.id,
      },
      h('span', { class: `tl-year${e.approx ? ' is-approx' : ''}` }, yearLabel(e)),
      content(e)));
    });
    return h('ol', { class: 'tl-line' }, rows);
  }

  function legend() {
    const used = [...accents.values()].filter((a) => events.some((e) => e.accent === a.id));
    if (!used.length) return null;
    return h('ul', { class: 'tl-legend' }, used.map((a) => h('li', { class: `tl-accent-${a.index}` }, h('span', { class: 'tl-swatch', 'aria-hidden': 'true' }), a.label)));
  }

  const note = () => (config.sequenceNote ? h('p', { class: 'tl-note' }, config.sequenceNote) : null);

  // ---------------------------------------------------------------- explore
  function exploreView() {
    return [legend(), note(), line((e) => h('div', { class: `tl-event${e.icon ? ' has-icon' : ''}` },
      e.icon ? h('img', { class: 'tl-icon', src: new URL(e.icon, baseUrl).href, alt: '' }) : null,
      h('span', { class: 'tl-label' }, e.label),
      e.person ? h('span', { class: 'tl-person' }, e.person) : null,
      h('span', { class: 'tl-tags' }, accentTag(e),
        e.key ? h('span', { class: 'tl-tag is-key' }, `★ ${text.key}`) : null,
        e.approx ? h('span', { class: 'tl-tag is-approx' }, text.approx) : null,
        e.endYear ? h('span', { class: 'tl-tag is-range' }, `⟷ ${text.range}`) : null,
        e.extra ? h('span', { class: 'tl-tag is-extra' }, text.extra) : null),
      e.note ? h('span', { class: 'tl-event-note' }, e.note) : null,
      e.more ? h('details', { class: 'tl-more' }, h('summary', {}, text.more), h('p', {}, e.more)) : null))];
  }

  // ---------------------------------------------------------------- place
  const cardOwner = () => new Map([...placed].map(([slot, card]) => [card, slot]));

  function choose(cardId) {
    if (checked) return;
    selected = cardId; // a tap always chooses (never un-chooses) the card
    live.textContent = format(text.selected, { label: byId.get(selected).label });
    render('[data-slot]');
  }

  function put(cardId, slotId) {
    const owner = cardOwner().get(cardId);
    if (owner) placed.delete(owner);
    placed.set(slotId, cardId);
    selected = null;
    live.textContent = format(text.placed, { label: byId.get(cardId).label, year: yearLabel(byId.get(slotId)) });
  }

  function slotClick(slotId) {
    if (checked) return;
    if (selected) {
      put(selected, slotId);
      const next = poolOrder.find((id) => !cardOwner().has(id));
      render(next ? `[data-card="${next}"]` : '.tl-check');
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
    const slotAt = (x, y) => document.elementFromPoint(x, y)?.closest('.tl-slot');
    const onMove = (e) => {
      if (!ghost) {
        if (Math.hypot(e.clientX - sx, e.clientY - sy) < 8) return;
        ghost = h('div', { class: 'mt-ghost' }, byId.get(cardId).label);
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
        render('.tl-pool .tl-card, .tl-check');
      }
    };
    try { button.setPointerCapture(event.pointerId); } catch { /* synthetic pointer */ }
    button.addEventListener('pointermove', onMove);
    button.addEventListener('pointerup', onEnd);
    button.addEventListener('pointercancel', onEnd);
  }

  function score() {
    return events.filter((e) => placed.get(e.id) === e.id).length;
  }

  function check() {
    checked = true;
    selected = null;
    const s = score();
    if (firstScore === null) {
      firstScore = s;
      firstMissed = events.filter((e) => placed.get(e.id) !== e.id);
      reportResult(root, s, events.length);
    }
    live.textContent = format(text.score, { score: s, total: events.length });
    render('.tl-result');
  }

  function retryWrong() {
    for (const e of events) if (placed.get(e.id) !== e.id) placed.delete(e.id);
    checked = false;
    selected = poolOrder.find((id) => !cardOwner().has(id)) ?? null;
    render(selected ? `[data-card="${selected}"]` : '.tl-check');
  }

  function showSolution() {
    placed = new Map(events.map((e) => [e.id, e.id]));
    checked = true;
    solution = true;
    selected = null;
    render('.tl-result');
  }

  function placeView() {
    const owners = cardOwner();
    const free = poolOrder.filter((id) => !owners.has(id));
    const total = events.length;
    const done = placed.size;
    const pool = h('div', { class: 'tl-pool' },
      h('h3', { class: 'mt-heading' }, text.pool),
      free.length
        ? h('ul', { class: 'tl-cards' }, free.map((id) => {
          const e = byId.get(id);
          const button = h('button', {
            type: 'button', class: 'tl-card', 'data-card': id, 'aria-pressed': String(selected === id), disabled: checked,
            onclick: () => { if (!button.dataset.dragged) choose(id); },
          }, e.label);
          button.addEventListener('pointerdown', (ev) => startDrag(ev, id, button));
          return h('li', {}, button);
        }))
        : h('p', { class: 'muted tl-pool-empty' }, text.poolEmpty));

    const timeline = line((e) => {
      const card = placed.get(e.id);
      const right = checked && card === e.id;
      const wrong = checked && card !== e.id;
      return h('div', { class: `tl-slot-wrap${right ? ' is-correct' : ''}${wrong ? ' is-wrong' : ''}` },
        h('button', {
          type: 'button', class: `tl-slot${card ? ' is-filled' : ''}${selected ? ' is-armed' : ''}`, 'data-slot': e.id, disabled: checked,
          onclick: () => slotClick(e.id),
        }, card ? byId.get(card).label : text.slotEmpty),
        checked ? h('span', { class: 'tl-mark' }, resultMark(right)) : null,
        wrong ? h('span', { class: 'tl-feedback' }, format(text.correctHere, { label: e.label })) : null,
        checked && right && e.note ? h('span', { class: 'tl-feedback' }, e.note) : null);
    });

    const s = score();
    const result = checked
      ? h('div', { class: `result tl-result${s === total ? ' is-success' : ''}`, tabindex: '-1' },
        h('p', { class: 'score' }, solution ? text.solutionShown : format(text.firstAttempt, { score: firstScore, total })),
        solution ? null : h('ul', { class: 'mt-stats' },
          h('li', {}, format(text.percent, { percent: Math.round((firstScore / total) * 100) })),
          h('li', {}, format(text.mastered, { count: s, total })),
          h('li', {}, format(text.mistakes, { count: total - s }))),
        solution ? null : h('p', {}, s === total ? text.allCorrect : text.someWrong),
        !solution && firstMissed.length ? h('p', { class: 'tl-review' }, `${text.toReview} ${firstMissed.map((e) => `${yearLabel(e)} ${e.label}`).join('; ')}`) : null)
      : null;

    return [
      h('p', { class: 'mt-hint' }, text.hint),
      legend(), note(),
      h('p', { class: 'tl-progress' }, format(text.progress, { done, total })),
      h('div', { class: 'tl-place' }, pool, timeline),
      selected ? h('p', { class: 'tl-selected', role: 'status' }, format(text.selected, { label: byId.get(selected).label })) : null,
      h('div', { class: 'actions' },
        !checked ? h('button', { type: 'button', class: 'btn btn-primary tl-check', disabled: done < total, onclick: check }, text.check) : null,
        checked && !solution && s < total ? h('button', { type: 'button', class: 'btn btn-primary tl-retry', onclick: retryWrong }, text.retry) : null,
        h('button', { type: 'button', class: 'btn btn-secondary tl-solution', onclick: showSolution }, text.showSolution),
        h('button', { type: 'button', class: 'btn btn-secondary tl-restart', onclick: start }, text.restart)),
      result,
    ];
  }

  function render(focus) {
    body.replaceChildren(...[place ? placeView() : exploreView()].flat(Infinity).filter(Boolean));
    if (focus) body.querySelector(focus)?.focus({ preventScroll: true });
  }

  if (place) start();
  else {
    events = config.events.slice().sort((a, b) => a.year - b.year);
    render();
  }
}
