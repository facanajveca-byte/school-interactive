// Builder: a diagram with empty places, filled with cards from a shuffled pool (tap a card, then a
// place – or drag the card). Used for cause-and-effect chains, branching consequences and
// "assemble the institution" tasks.
//
//   layout "chain"  – nodes one under the other with arrows; nodes with "blank": true are empty.
//   layout "groups" – boxes with a number of places each ("size"); any accepted card fits any place
//                     of its box. Optional "center" node: boxes with side "left"/"right" point at it
//                     from both sides; boxes without a side hang below it (a branching diagram).
//   layout "table"  – a comparison table; on every start "hide" random cells (at least one per row)
//                     are emptied and their contents become the cards. Cell texts must be unique.
//
// {
//   type: "builder", layout: "chain" | "groups",
//   nodes: [{ id, kind?: "cause" | "event" | "consequence", label, blank?: true,     // chain
//             prompt?: "Rastislav je želeo da smanji uticaj ___.",   // sentence shown above a blank
//             note?: "…" }                                             // story: shown with the step
//           | { branches: [[node, …], [node, …]] }],   // causes side by side that lead to the next node
//   story?: true,          // chain without blanks, revealed step by step ("Sledeći korak"), not scored
//   center?: { kind?, label },
//   groups: [{ id, title, note?, side?: "left" | "right", size, accepts: ["card label", …] }],
//   corner?: "Osobina", columns: ["…"], rows: [{ label, cells: ["…", …] }], hide: 6,   // table
//   distractors?: ["card label", …], wrongNotes?: { "card label": "why it does not belong" },
//   explanation?: "shown once everything is right (or the answer is shown)"
// }
//
// "Proveri odgovor" marks every place; "Ponovi greške" sends the wrong cards back; "Prikaži
// odgovor" fills in everything; "Počni ispočetka" starts again. Only the first check counts.

import { h, assert, format, exerciseHeader, liveRegion, shuffle, resultMark } from '../lib/dom.js';
import { reportResult } from '../lib/progress.js';

const DEFAULT_TEXT = {
  kinds: { cause: 'Uzrok', event: 'Događaj', consequence: 'Posledica' },
  pool: 'Ponuđene kartice',
  poolEmpty: 'Sve kartice su postavljene.',
  slotEmpty: 'Ovde postavi karticu',
  hint: 'Izaberi karticu, a zatim prazno mesto. Karticu možeš i da prevučeš. Dodirom na postavljenu karticu vraćaš je među ponuđene.',
  selected: 'Izabrano: {label} – sada izaberi prazno mesto.',
  placed: 'Postavljeno: {label}',
  progress: 'Popunjeno: {done}/{total}',
  check: 'Proveri odgovor',
  retry: 'Ponovi greške',
  showSolution: 'Prikaži odgovor',
  restart: 'Počni ispočetka',
  correctHere: 'Ovde ide: {label}',
  notHere: 'Ova kartica ne pripada ovde.',
  firstAttempt: 'Tačno iz prvog pokušaja: {score}/{total}',
  mastered: 'Savladano: {count}/{total}',
  mistakes: 'Broj grešaka: {count}',
  allCorrect: 'Sve je na svom mestu!',
  someWrong: 'Mesta označena sa ✗ nisu tačna. „Ponovi greške“ vraća te kartice, a tačne ostaju.',
  solutionShown: 'Ovo je tačan odgovor.',
  explanation: 'Objašnjenje',
  step: 'Korak {current} od {total}',
  nextStep: 'Sledeći korak',
  wholeStory: 'Prikaži celu priču',
  storyRestart: 'Počni ispočetka',
  storyDone: 'To je cela priča.',
};

const flatten = (nodes) => nodes.flatMap((n) => (n.branches ? n.branches.flat() : [n]));

function validate(config) {
  assert(['chain', 'groups', 'table'].includes(config.layout), 'layout must be "chain", "groups" or "table"');
  if (config.layout === 'table') {
    assert(Array.isArray(config.columns) && Array.isArray(config.rows) && config.rows.length > 0, 'a table needs columns and rows');
    const cells = config.rows.flatMap((r) => r.cells);
    assert(config.rows.every((r) => r.cells.length === config.columns.length), 'every row needs one cell per column');
    assert(new Set(cells).size === cells.length, 'table cells must be unique');
    assert(config.hide >= config.rows.length && config.hide <= cells.length, 'hide must be at least one cell per row');
  } else if (config.layout === 'chain') {
    assert(Array.isArray(config.nodes) && (config.story || flatten(config.nodes).some((n) => n.blank)), 'a chain needs nodes, some of them blank');
  } else {
    assert(Array.isArray(config.groups) && config.groups.length > 0, 'groups must be a non-empty array');
    for (const g of config.groups) assert(g.id && g.size > 0 && g.accepts?.length >= g.size, `group "${g.id}" needs size and enough accepted cards`);
  }
}

export function mount(root, config) {
  validate(config);
  const text = { ...DEFAULT_TEXT, ...config.text, kinds: { ...DEFAULT_TEXT.kinds, ...config.text?.kinds } };
  const chain = config.layout === 'chain';
  const table = config.layout === 'table';
  if (config.story) { mountStory(root, config, text); return; }

  // Places to fill: { id, accepts: Set(labels), answer (for the solution) }.
  // A table hides different cells on every start, so these are set by layoutSlots().
  let slots = [];
  let slotById = new Map();
  let cards = [];
  let total = 0;

  function hiddenCells() {
    const cellId = (r, c) => `${r}.${c}`;
    const picked = config.rows.map((row, r) => cellId(r, Math.floor(Math.random() * row.cells.length)));
    const rest = shuffle(config.rows.flatMap((row, r) => row.cells.map((_, c) => cellId(r, c))).filter((id) => !picked.includes(id)));
    return new Set([...picked, ...rest.slice(0, config.hide - picked.length)]);
  }

  function layoutSlots() {
    if (chain) {
      slots = flatten(config.nodes).filter((n) => n.blank).map((n) => ({ id: n.id, accepts: new Set([n.label]), answers: [n.label] }));
    } else if (table) {
      const hidden = hiddenCells();
      slots = config.rows.flatMap((row, r) => row.cells.map((cell, c) => ({ id: `${r}.${c}`, accepts: new Set([cell]), answers: [cell] })))
        .filter((slot) => hidden.has(slot.id));
    } else {
      slots = config.groups.flatMap((g) => Array.from({ length: g.size }, (_, i) => ({ id: `${g.id}.${i}`, group: g.id, index: i, accepts: new Set(g.accepts), answers: g.accepts })));
    }
    slotById = new Map(slots.map((s) => [s.id, s]));
    cards = [...new Set([...slots.flatMap((s) => s.answers), ...(config.distractors ?? [])])];
    total = slots.length;
  }

  let pool = [];
  let placed = new Map(); // slot id -> card label
  let selected = null;
  let checked = false;
  let solution = false;
  let firstScore = null;

  const body = h('div', { class: 'bd-body' });
  const live = liveRegion();
  root.replaceChildren(h('div', { class: 'card bd' }, exerciseHeader(config), body, live));

  const owner = () => new Map([...placed].map(([slot, card]) => [card, slot]));
  const isRight = (slotId) => {
    const card = placed.get(slotId);
    if (!card || !slotById.get(slotId).accepts.has(card)) return false;
    // In a box the same card may be accepted by several places: count it once.
    return [...placed].find(([, c]) => c === card)[0] === slotId;
  };
  const score = () => slots.filter((s) => isRight(s.id)).length;

  function start() {
    layoutSlots();
    pool = shuffle(cards);
    placed = new Map();
    selected = null;
    checked = false;
    solution = false;
    firstScore = null;
    render();
  }

  function choose(card) {
    if (checked) return;
    selected = card;
    live.textContent = format(text.selected, { label: card });
    render('[data-slot]:not(.is-filled)');
  }

  function put(card, slotId) {
    const from = owner().get(card);
    if (from) placed.delete(from);
    placed.set(slotId, card);
    selected = null;
    live.textContent = format(text.placed, { label: card });
  }

  function slotClick(slotId) {
    if (checked) return;
    if (selected) {
      put(selected, slotId);
      const next = pool.find((c) => !owner().has(c));
      render(next ? `[data-card="${CSS.escape(next)}"]` : '.bd-check');
      return;
    }
    if (placed.has(slotId)) {
      const card = placed.get(slotId);
      placed.delete(slotId);
      selected = card;
      render(`[data-card="${CSS.escape(card)}"]`);
    }
  }

  function startDrag(event, card, button) {
    if (checked || event.button !== 0) return;
    const sx = event.clientX;
    const sy = event.clientY;
    let ghost = null;
    let over = null;
    const slotAt = (x, y) => document.elementFromPoint(x, y)?.closest('.bd-slot');
    const onMove = (e) => {
      if (!ghost) {
        if (Math.hypot(e.clientX - sx, e.clientY - sy) < 8) return;
        ghost = h('div', { class: 'mt-ghost' }, card);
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
        put(card, target.dataset.slot);
        render('.bd-pool .bd-card, .bd-check');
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
      reportResult(root, s, total);
    }
    live.textContent = format(text.firstAttempt, { score: firstScore, total });
    render('.bd-result');
  }

  function retryWrong() {
    for (const slot of slots) if (!isRight(slot.id)) placed.delete(slot.id);
    checked = false;
    render('.bd-pool .bd-card, .bd-check');
  }

  function showSolution() {
    placed = new Map();
    if (chain || table) for (const slot of slots) placed.set(slot.id, slot.answers[0]);
    else for (const g of config.groups) g.accepts.slice(0, g.size).forEach((card, i) => placed.set(`${g.id}.${i}`, card));
    checked = true;
    solution = true;
    selected = null;
    render('.bd-result');
  }

  // ---------------------------------------------------------------- drawing
  function slotButton(slot) {
    const card = placed.get(slot.id);
    const right = checked && isRight(slot.id);
    const wrong = checked && !right;
    let note = null;
    if (wrong && card && config.wrongNotes?.[card]) note = config.wrongNotes[card];
    else if (wrong && (chain || table)) note = format(text.correctHere, { label: slot.answers[0] });
    else if (wrong && card) note = text.notHere;
    return h('div', { class: `bd-slot-wrap${right ? ' is-correct' : ''}${wrong ? ' is-wrong' : ''}` },
      h('button', {
        type: 'button', class: `bd-slot${card ? ' is-filled' : ''}${selected ? ' is-armed' : ''}`, 'data-slot': slot.id, disabled: checked,
        onclick: () => slotClick(slot.id),
      }, card ?? text.slotEmpty),
      checked ? h('span', { class: 'bd-mark' }, resultMark(right)) : null,
      note ? h('span', { class: 'bd-feedback' }, note) : null);
  }

  const kindBadge = (kind) => (kind ? h('span', { class: `bd-kind is-${kind}` }, text.kinds[kind] ?? kind) : null);

  function chainView() {
    return chainList(config.nodes, (node) => [
      node.prompt ? h('span', { class: 'bd-prompt' }, node.prompt) : null,
      node.blank ? slotButton(slotById.get(node.id)) : h('span', { class: 'bd-node-label' }, node.label)], text);
  }

  function tableView() {
    return h('div', { class: 'bd-table-wrap' }, h('table', { class: 'bd-table' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, config.corner ?? ''), config.columns.map((c) => h('th', { scope: 'col' }, c)))),
      h('tbody', {}, config.rows.map((row, r) => h('tr', {},
        h('th', { scope: 'row' }, row.label),
        row.cells.map((cell, c) => {
          const slot = slotById.get(`${r}.${c}`);
          return h('td', { 'data-col': config.columns[c], class: slot ? 'is-blank' : '' }, slot ? slotButton(slot) : cell);
        }))))));
  }

  function groupBox(g) {
    return h('section', { class: `bd-group${g.side ? ` is-${g.side}` : ''}` },
      h('h3', { class: 'bd-group-title' },
        g.side === 'right' ? h('span', { class: 'bd-side-arrow', 'aria-hidden': 'true' }, '← ') : null,
        g.title,
        g.side === 'left' ? h('span', { class: 'bd-side-arrow', 'aria-hidden': 'true' }, ' →') : null),
      g.note ? h('p', { class: 'bd-group-note' }, g.note) : null,
      h('div', { class: 'bd-slots' }, slots.filter((s) => s.group === g.id).map(slotButton)));
  }

  function groupsView() {
    const center = config.center
      ? h('div', { class: `bd-node bd-center is-${config.center.kind ?? 'plain'}` }, kindBadge(config.center.kind), h('span', { class: 'bd-node-label' }, config.center.label))
      : null;
    const left = config.groups.filter((g) => g.side === 'left');
    const right = config.groups.filter((g) => g.side === 'right');
    const below = config.groups.filter((g) => !g.side);
    if (left.length || right.length) {
      return h('div', { class: 'bd-compass' },
        h('div', { class: 'bd-col' }, left.map(groupBox)),
        h('div', { class: 'bd-col bd-col-center' }, center),
        h('div', { class: 'bd-col' }, right.map(groupBox)));
    }
    return h('div', { class: 'bd-tree' },
      center,
      center ? h('div', { class: 'bd-fan', 'aria-hidden': 'true' }, '↙ ↓ ↘') : null,
      h('div', { class: 'bd-groups' }, below.map(groupBox)));
  }

  function render(focus) {
    const free = pool.filter((c) => !owner().has(c));
    const done = placed.size;
    const s = score();
    const poolEl = h('div', { class: 'bd-pool' },
      h('h3', { class: 'mt-heading' }, text.pool),
      free.length
        ? h('ul', { class: 'bd-cards' }, free.map((card) => {
          const button = h('button', {
            type: 'button', class: 'bd-card', 'data-card': card, 'aria-pressed': String(selected === card), disabled: checked,
            onclick: () => { if (!button.dataset.dragged) choose(card); },
          }, card);
          button.addEventListener('pointerdown', (ev) => startDrag(ev, card, button));
          return h('li', {}, button);
        }))
        : h('p', { class: 'muted' }, text.poolEmpty));
    const allRight = s === total;
    body.replaceChildren(...[
      h('p', { class: 'mt-hint' }, text.hint),
      h('p', { class: 'tl-progress' }, format(text.progress, { done, total })),
      h('div', { class: 'bd-layout' }, chain ? chainView() : table ? tableView() : groupsView(), poolEl),
      selected ? h('p', { class: 'tl-selected', role: 'status' }, format(text.selected, { label: selected })) : null,
      h('div', { class: 'actions' },
        !checked ? h('button', { type: 'button', class: 'btn btn-primary bd-check', disabled: done < total, onclick: check }, text.check) : null,
        checked && !solution && !allRight ? h('button', { type: 'button', class: 'btn btn-primary bd-retry', onclick: retryWrong }, text.retry) : null,
        h('button', { type: 'button', class: 'btn btn-secondary bd-solution', onclick: showSolution }, text.showSolution),
        h('button', { type: 'button', class: 'btn btn-secondary bd-restart', onclick: start }, text.restart)),
      checked ? h('div', { class: `result bd-result${allRight ? ' is-success' : ''}`, tabindex: '-1' },
        h('p', { class: 'score' }, solution ? text.solutionShown : format(text.firstAttempt, { score: firstScore, total })),
        solution ? null : h('ul', { class: 'mt-stats' },
          h('li', {}, format(text.mastered, { count: s, total })),
          h('li', {}, format(text.mistakes, { count: total - s }))),
        solution ? null : h('p', {}, allRight ? text.allCorrect : text.someWrong),
        (allRight || solution) && config.explanation
          ? h('p', { class: 'bd-explanation' }, h('strong', {}, `${text.explanation}: `), config.explanation)
          : null) : null,
    ].filter(Boolean));
    if (focus) body.querySelector(focus)?.focus({ preventScroll: true });
  }

  start();
}

// A chain drawn as a list: nodes with arrows between them; a "branches" node puts its chains side
// by side (both lead to the next node). content(node) gives what is inside a node.
function chainList(nodes, content, text) {
  const kindBadge = (kind) => (kind ? h('span', { class: `bd-kind is-${kind}` }, text.kinds[kind] ?? kind) : null);
  const items = [];
  nodes.forEach((node, i) => {
    if (i) items.push(h('li', { class: 'bd-link', 'aria-hidden': 'true' }, h('div', { class: 'bd-arrow' }, '↓')));
    if (node.branches) {
      items.push(h('li', { class: 'bd-branches' }, node.branches.map((branch) => chainList(branch, content, text))));
      return;
    }
    items.push(h('li', { class: `bd-node is-${node.kind ?? 'plain'}`, 'data-node': node.id }, kindBadge(node.kind), content(node)));
  });
  return h('ol', { class: 'bd-chain' }, items);
}

// Story: the finished chain, revealed one step at a time (learning, not scored).
function mountStory(root, config, text) {
  const steps = flatten(config.nodes);
  let shown = 1;
  const body = h('div', { class: 'bd-body bd-story' });
  const live = liveRegion();
  root.replaceChildren(h('div', { class: 'card bd' }, exerciseHeader(config), body, live));

  const visible = (nodes) => nodes
    .map((n) => (n.branches ? { branches: n.branches.map(visible).filter((b) => b.length) } : n))
    .filter((n) => (n.branches ? n.branches.length : steps.indexOf(n) < shown));

  function render(focus) {
    const done = shown >= steps.length;
    body.replaceChildren(...[
      h('p', { class: 'tl-progress' }, format(text.step, { current: shown, total: steps.length })),
      chainList(visible(config.nodes), (node) => [
        h('span', { class: 'bd-node-label' }, node.label),
        node.note ? h('span', { class: 'bd-note' }, node.note) : null], text),
      h('div', { class: 'actions' },
        !done ? h('button', { type: 'button', class: 'btn btn-primary bd-next', onclick: () => { shown += 1; announce(); render('.bd-next'); } }, text.nextStep) : null,
        !done ? h('button', { type: 'button', class: 'btn btn-secondary bd-all', onclick: () => { shown = steps.length; render('.bd-restart'); } }, text.wholeStory) : null,
        h('button', { type: 'button', class: `btn ${done ? 'btn-primary' : 'btn-secondary'} bd-restart`, onclick: () => { shown = 1; render('.bd-next'); } }, text.storyRestart)),
      done ? h('div', { class: 'result is-success bd-result' },
        h('p', {}, text.storyDone),
        config.explanation ? h('p', { class: 'bd-explanation' }, h('strong', {}, `${text.explanation}: `), config.explanation) : null) : null,
    ].filter(Boolean));
    if (focus) body.querySelector(focus)?.focus({ preventScroll: true });
  }
  function announce() {
    const step = steps[shown - 1];
    live.textContent = `${step.label}${step.note ? `. ${step.note}` : ''}`;
  }
  render();
}
