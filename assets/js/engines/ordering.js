// Ordering exercise: put cards in the correct sequence.
// Works with drag and drop (mouse anywhere on the card, touch on the handle),
// up/down buttons, and the keyboard (focus the handle, then ArrowUp / ArrowDown).
// "firstAttempt": true – only the first check counts and is reported; later checks also show it.

import { h, assert, format, exerciseHeader, liveRegion, shuffleAvoiding, resultMark } from '../lib/dom.js';
import { reportResult } from '../lib/progress.js';

const DEFAULT_TEXT = {
  check: 'Proveri redosled',
  showSolution: 'Prikaži rešenje',
  retry: 'Pokušaj ponovo',
  score: 'Tačno postavljeno: {score}/{total}',
  allCorrect: 'Redosled je tačan!',
  someWrong: 'Kartice označene sa ✗ nisu na pravom mestu. Pomeri ih i proveri ponovo.',
  solutionShown: 'Ovo je tačan redosled.',
  moveUp: 'Pomeri nagore: {label}',
  moveDown: 'Pomeri nadole: {label}',
  handle: 'Pomeri karticu {label} (strelice gore i dole)',
  moved: '{label} je sada na mestu {position} od {total}.',
  hint: 'Prevuci karticu mišem ili prstom preko ručice ⠿, ili koristi dugmad ▲ ▼.',
  connector: '↓',
  firstAttempt: 'Iz prvog pokušaja: {score}/{total}',
};

function validate(config) {
  const { items, correctOrder } = config;
  assert(Array.isArray(items) && items.length >= 2, 'items must have at least 2 entries');
  assert(Array.isArray(correctOrder) && correctOrder.length === items.length,
    'correctOrder must list every item id once');
  const ids = new Set(items.map((i) => i.id));
  assert(ids.size === items.length, 'item ids must be unique');
  assert(correctOrder.every((id) => ids.has(id)) && new Set(correctOrder).size === items.length,
    'correctOrder must contain each item id exactly once');
}

export function mount(root, config, { baseUrl } = {}) {
  validate(config);
  const text = { ...DEFAULT_TEXT, ...config.text };
  const byId = new Map(config.items.map((item) => [item.id, item]));
  const correctOrder = config.correctOrder.map((id) => byId.get(id));
  const total = correctOrder.length;
  const shuffleOnStart = config.shuffleOnStart !== false;

  const initialOrder = () => (shuffleOnStart
    ? shuffleAvoiding(config.items, correctOrder, (i) => i.id)
    : [...config.items]);

  let order = initialOrder();
  let marked = false;
  let firstScore = null; // firstAttempt mode

  // One persistent element per item, so focus and pointer capture survive reordering.
  const cards = new Map();
  for (const item of config.items) {
    const card = {};
    card.position = h('span', { class: 'ord-position', 'aria-hidden': 'true' });
    card.handle = h('button', {
      type: 'button',
      class: 'ord-handle',
      'aria-label': format(text.handle, { label: item.label }),
      onkeydown: (event) => {
        if (event.key === 'ArrowUp') { event.preventDefault(); move(item, -1, card.handle); }
        if (event.key === 'ArrowDown') { event.preventDefault(); move(item, 1, card.handle); }
      },
    }, '⠿');
    card.up = h('button', {
      type: 'button',
      class: 'ord-move',
      'aria-label': format(text.moveUp, { label: item.label }),
      onclick: () => move(item, -1, card.up),
    }, '▲');
    card.down = h('button', {
      type: 'button',
      class: 'ord-move',
      'aria-label': format(text.moveDown, { label: item.label }),
      onclick: () => move(item, 1, card.down),
    }, '▼');
    card.status = h('span', { class: 'ord-status' });
    card.element = h(
      'li',
      { class: 'ord-item', 'data-id': item.id },
      card.position,
      card.handle,
      item.image ? h('img', { class: 'ord-image', src: new URL(item.image, baseUrl).href, alt: '' }) : null,
      h('span', { class: 'ord-label' }, item.label),
      card.status,
      h('span', { class: 'ord-buttons' }, card.up, card.down),
    );
    card.element.addEventListener('pointerdown', (event) => startDrag(event, item));
    cards.set(item.id, card);
  }

  const list = h('ol', { class: 'ord-list', style: `--ord-connector: ${JSON.stringify(text.connector)}` });
  const checkButton = h('button', { type: 'button', class: 'btn btn-primary', onclick: check }, text.check);
  const solutionButton = h('button', { type: 'button', class: 'btn btn-secondary', onclick: showSolution }, text.showSolution);
  const retryButton = h('button', { type: 'button', class: 'btn btn-secondary', onclick: retry }, text.retry);
  const result = h('div', { class: 'result', hidden: true });
  const live = liveRegion();

  root.replaceChildren(h(
    'div',
    { class: 'card' },
    exerciseHeader(config),
    h('p', { class: 'ord-hint' }, text.hint),
    list,
    h('div', { class: 'actions' }, checkButton, solutionButton, retryButton),
    result,
    live,
  ));

  function render() {
    order.forEach((item, index) => {
      const card = cards.get(item.id);
      card.position.textContent = String(index + 1);
      card.up.disabled = index === 0;
      card.down.disabled = index === total - 1;
      list.append(card.element); // moves the existing element into place
    });
  }

  function clearMarks() {
    if (!marked) return;
    marked = false;
    for (const card of cards.values()) {
      card.element.classList.remove('is-correct', 'is-wrong');
      card.status.replaceChildren();
    }
    result.hidden = true;
  }

  function move(item, delta, focusAfter) {
    const from = order.indexOf(item);
    const to = from + delta;
    if (to < 0 || to >= total) return;
    order.splice(from, 1);
    order.splice(to, 0, item);
    clearMarks();
    render();
    // Moving an element in the DOM drops focus; keep it on the control the user is using.
    const target = focusAfter.disabled ? cards.get(item.id).handle : focusAfter;
    target.focus({ preventScroll: true });
    live.textContent = format(text.moved, { label: item.label, position: to + 1, total });
  }

  // --- Pointer drag: the dragged card is moved live past the midpoints of its neighbours.
  function startDrag(event, item) {
    const card = cards.get(item.id);
    const onHandle = event.target === card.handle;
    if (event.button !== 0) return;
    if (event.target.closest('button') && !onHandle) return;
    if (event.pointerType !== 'mouse' && !onHandle) return; // touch: keep page scrolling
    event.preventDefault();
    try { card.element.setPointerCapture(event.pointerId); } catch { /* synthetic or finished pointer */ }
    card.element.classList.add('is-dragging');
    clearMarks();

    const onMove = (e) => {
      const others = order.filter((o) => o !== item);
      let index = 0;
      for (const other of others) {
        const rect = cards.get(other.id).element.getBoundingClientRect();
        if (e.clientY > rect.top + rect.height / 2) index += 1;
      }
      if (index !== order.indexOf(item)) {
        order = [...others.slice(0, index), item, ...others.slice(index)];
        render();
      }
    };
    const onEnd = () => {
      card.element.classList.remove('is-dragging');
      card.element.removeEventListener('pointermove', onMove);
      card.element.removeEventListener('pointerup', onEnd);
      card.element.removeEventListener('pointercancel', onEnd);
      live.textContent = format(text.moved, { label: item.label, position: order.indexOf(item) + 1, total });
    };
    card.element.addEventListener('pointermove', onMove);
    card.element.addEventListener('pointerup', onEnd);
    card.element.addEventListener('pointercancel', onEnd);
  }

  function markAll() {
    let score = 0;
    order.forEach((item, index) => {
      // Compare labels, so two cards with the same text (e.g. "Srce" at start and end) are interchangeable.
      const correct = correctOrder[index].label === item.label;
      if (correct) score += 1;
      const card = cards.get(item.id);
      card.element.classList.add(correct ? 'is-correct' : 'is-wrong');
      card.status.replaceChildren(resultMark(correct));
    });
    marked = true;
    return score;
  }

  function showResult(score, solution) {
    const allCorrect = score === total;
    const scoreText = format(text.score, { score, total });
    result.className = `result ${allCorrect ? 'is-success' : 'is-partial'}`;
    result.replaceChildren(
      h('p', { class: 'score' }, solution ? text.solutionShown : scoreText),
      config.firstAttempt && firstScore !== null && !solution ? h('p', { class: 'ord-first' }, format(text.firstAttempt, { score: firstScore, total })) : null,
      h('p', {}, allCorrect ? (config.feedback ?? text.allCorrect) : text.someWrong),
    );
    result.hidden = false;
    live.textContent = `${scoreText}. ${allCorrect ? text.allCorrect : text.someWrong}`;
  }

  function check() {
    clearMarks();
    const score = markAll();
    if (!config.firstAttempt) reportResult(result, score, total);
    else if (firstScore === null) {
      firstScore = score;
      reportResult(result, score, total);
    }
    showResult(score, false);
  }

  function showSolution() {
    order = [...correctOrder];
    clearMarks();
    render();
    showResult(markAll(), true);
  }

  function retry() {
    order = initialOrder();
    clearMarks();
    render();
    live.textContent = '';
    cards.get(order[0].id).handle.focus({ preventScroll: true });
  }

  render();
}
