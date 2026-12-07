// Matching exercise: connect each item (left) with one category (right).
// Many items may share a category (many-to-one); with one item per category it is one-to-one.
// Wide screens: tap an item, then a category — or drag the item onto a category.
// Narrow screens: a dropdown on each item.
// After checking: "Pokušaj ponovo" keeps the correct links and clears the wrong ones,
// "Prikaži rešenje" fills in everything, "Započni ispočetka" shuffles and clears.
// A category may have "image" (a picture on its button) and "description" (a second line).
// "firstAttempt": true – only the first check counts (and is reported to the progress page);
// later checks show the first-attempt score, the number mastered, the mistakes of this check,
// and the items missed at first ("toReviewHeading").

import { h, assert, format, exerciseHeader, liveRegion, shuffle, uniqueId, resultMark } from '../lib/dom.js';
import { reportResult } from '../lib/progress.js';

const DEFAULT_TEXT = {
  itemsHeading: 'Pojmovi',
  categoriesHeading: 'Odgovori',
  placeholder: 'Izaberi odgovor',
  notAssigned: 'Izaberi →',
  check: 'Proveri odgovore',
  retry: 'Pokušaj ponovo',
  showSolution: 'Prikaži rešenje',
  restart: 'Započni ispočetka',
  score: 'Rezultat: {score}/{total}',
  progress: 'Povezano: {done}/{total}',
  allCorrect: 'Sve veze su tačne!',
  someWrong: 'Pogledaj objašnjenja kod netačnih veza. „{retry}" zadržava tačne veze.',
  solutionShown: 'Ovo je tačno rešenje.',
  correctAnswer: 'Tačno je:',
  hint: 'Izaberi pojam sa leve strane, a zatim odgovarajući odgovor sa desne strane. Pojam možeš i da prevučeš.',
  selectItemFirst: 'Prvo izaberi pojam sa leve strane.',
  assigned: '{item}: {category}',
  categoryCount: 'povezano: {count}',
  firstAttempt: 'Tačno iz prvog pokušaja: {score}/{total}',
  mastered: 'Savladano: {count}/{total}',
  mistakes: 'Broj grešaka: {count}',
  toReviewHeading: 'Za ponavljanje',
};

function validate(config) {
  const { items, categories } = config;
  assert(Array.isArray(categories) && categories.length >= 2, 'categories must have at least 2 entries');
  assert(Array.isArray(items) && items.length >= 1, 'items must be a non-empty array');
  const categoryIds = new Set(categories.map((c) => c.id));
  for (const item of items) {
    assert(item.id && item.label, 'every item needs id and label');
    assert(categoryIds.has(item.answer), `item "${item.id}" has unknown answer "${item.answer}"`);
  }
}

export function mount(root, config, { baseUrl } = {}) {
  validate(config);
  let firstResult = null; // item id -> correct at the first check (firstAttempt mode)
  const text = { ...DEFAULT_TEXT, ...config.text };
  const uid = uniqueId('mt');
  const categoryById = new Map(config.categories.map((c) => [c.id, c]));
  const doShuffle = config.shuffle !== false;
  // "pick": n – each start uses n random items and only the categories they need.
  const pick = config.pick && config.pick < config.items.length ? config.pick : 0;
  let items = config.items;
  let categoriesInUse = config.categories;
  let total = items.length;

  let assignments = new Map(); // item id -> category id
  let selectedItem = null;
  let checked = false;
  let shownOrder = [];

  const itemList = h('ul', { class: 'mt-items' });
  const categoryList = h('ul', { class: 'mt-categories' });
  const progressText = h('span', {});
  const progressFill = h('div', { class: 'progress-fill' });
  const progressBar = h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': total }, progressFill);
  const checkButton = h('button', { type: 'button', class: 'btn btn-primary', disabled: true, onclick: check }, text.check);
  const retryButton = h('button', { type: 'button', class: 'btn btn-primary', hidden: true, onclick: retryWrong }, text.retry);
  const solutionButton = h('button', { type: 'button', class: 'btn btn-secondary', onclick: showSolution }, text.showSolution);
  const restartButton = h('button', { type: 'button', class: 'btn btn-secondary', onclick: restart }, text.restart);
  const result = h('div', { class: 'result', hidden: true });
  const live = liveRegion();

  const itemRows = new Map();
  const categoryButtons = new Map();

  function buildItem(item) {
    const selectId = `${uid}-${item.id}`;
    const row = {};
    row.chip = h('span', { class: 'mt-chip' });
    row.button = h(
      'button',
      { type: 'button', class: 'mt-item', 'aria-pressed': 'false', onclick: () => { if (!row.dragged) selectItem(item); } },
      item.image ? h('img', { class: 'mt-image', src: new URL(item.image, baseUrl).href, alt: '' }) : null,
      item.icon ? h('span', { class: 'mt-icon', 'aria-hidden': 'true' }, item.icon) : null,
      h('span', { class: 'mt-item-label' }, item.label),
      row.chip,
    );
    row.button.addEventListener('pointerdown', (event) => startDrag(event, item, row));
    row.select = h(
      'select',
      { id: selectId, class: 'mt-select', onchange: () => assign(item, row.select.value || null, false) },
      h('option', { value: '' }, text.placeholder),
      categoriesInUse.map((c) => h('option', { value: c.id }, c.label)),
    );
    row.status = h('span', { class: 'mt-status' });
    row.feedback = h('p', { class: 'mt-feedback', hidden: true });
    row.element = h(
      'li',
      { class: 'mt-row' },
      h('label', { class: 'mt-select-label', for: selectId }, item.label),
      row.button,
      row.select,
      row.status,
      row.feedback,
    );
    itemRows.set(item.id, row);
    return row.element;
  }

  function buildCategory(category) {
    const count = h('span', { class: 'mt-count' });
    const button = h(
      'button',
      { type: 'button', class: `mt-category${category.image ? ' has-image' : ''}`, 'data-category': category.id, onclick: () => chooseCategory(category) },
      category.image ? h('img', { class: 'mt-category-image', src: new URL(category.image, baseUrl).href, alt: '' }) : null,
      h('span', { class: 'mt-category-text' }, h('span', {}, category.label),
        category.description ? h('span', { class: 'mt-category-desc' }, category.description) : null),
      count,
    );
    categoryButtons.set(category.id, { button, count });
    return h('li', {}, button);
  }

  function layout() {
    if (pick) {
      items = shuffle(config.items).slice(0, pick);
      const used = new Set(items.map((i) => i.answer));
      categoriesInUse = config.categories.filter((c) => used.has(c.id));
      total = items.length;
      progressBar.setAttribute('aria-valuemax', total);
    }
    shownOrder = doShuffle ? shuffle(items) : [...items];
    const categories = doShuffle ? shuffle(categoriesInUse) : categoriesInUse;
    itemRows.clear();
    categoryButtons.clear();
    itemList.replaceChildren(...shownOrder.map(buildItem));
    categoryList.replaceChildren(...categories.map(buildCategory));
  }

  root.replaceChildren(h(
    'div',
    { class: 'card' },
    exerciseHeader(config),
    h('p', { class: 'mt-hint' }, text.hint),
    h('div', { class: 'mt-progress' }, progressText, progressBar),
    h(
      'div',
      { class: 'mt-layout' },
      h('div', {}, h('h3', { class: 'mt-heading' }, text.itemsHeading), itemList),
      h('div', { class: 'mt-category-column' }, h('h3', { class: 'mt-heading' }, text.categoriesHeading), categoryList),
    ),
    h('div', { class: 'actions' }, checkButton, retryButton, solutionButton, restartButton),
    result,
    live,
  ));

  function update() {
    for (const item of items) {
      const row = itemRows.get(item.id);
      const categoryId = assignments.get(item.id) ?? null;
      row.chip.textContent = categoryId ? `→ ${categoryById.get(categoryId).label}` : text.notAssigned;
      row.chip.classList.toggle('is-empty', !categoryId);
      row.select.value = categoryId ?? '';
      const isSelected = selectedItem === item;
      row.button.setAttribute('aria-pressed', String(isSelected));
      row.element.classList.toggle('is-selected', isSelected);
      row.button.disabled = checked;
      row.select.disabled = checked;
    }
    for (const [id, { button, count }] of categoryButtons) {
      const n = [...assignments.values()].filter((c) => c === id).length;
      count.textContent = n ? String(n) : '';
      count.setAttribute('aria-label', format(text.categoryCount, { count: n }));
      button.disabled = checked;
      button.classList.toggle('is-armed', selectedItem !== null && !checked);
    }
    const done = assignments.size;
    progressText.textContent = format(text.progress, { done, total });
    progressBar.setAttribute('aria-valuenow', done);
    progressFill.style.width = `${(done / total) * 100}%`;
    checkButton.disabled = checked || done < total;
  }

  function selectItem(item) {
    if (checked) return;
    selectedItem = item;
    update();
  }

  function chooseCategory(category) {
    if (checked) return;
    if (!selectedItem) {
      live.textContent = text.selectItemFirst;
      return;
    }
    assign(selectedItem, category.id, true);
  }

  function assign(item, categoryId, advance) {
    if (categoryId) assignments.set(item.id, categoryId);
    else assignments.delete(item.id);
    if (categoryId) {
      live.textContent = format(text.assigned, { item: item.label, category: categoryById.get(categoryId).label });
    }
    if (advance) {
      // Continue with the next item that still has no answer (in the order shown).
      selectedItem = shownOrder.find((i) => !assignments.has(i.id)) ?? null;
    }
    update();
    if (advance && selectedItem) itemRows.get(selectedItem.id).button.focus({ preventScroll: true });
  }

  // --- Drag an item onto a category (mouse or touch on wide screens)
  function startDrag(event, item, row) {
    if (checked || event.button !== 0) return;
    const startX = event.clientX;
    const startY = event.clientY;
    let ghost = null;
    let over = null;
    const categoryAt = (x, y) => document.elementFromPoint(x, y)?.closest('.mt-category');

    const onMove = (e) => {
      if (!ghost) {
        if (Math.hypot(e.clientX - startX, e.clientY - startY) < 8) return;
        ghost = h('div', { class: 'mt-ghost' }, item.label);
        document.body.append(ghost);
        row.button.classList.add('is-dragging');
      }
      e.preventDefault();
      ghost.style.left = `${e.clientX}px`;
      ghost.style.top = `${e.clientY}px`;
      const target = categoryAt(e.clientX, e.clientY);
      if (target !== over) {
        over?.classList.remove('is-drop-target');
        target?.classList.add('is-drop-target');
        over = target;
      }
    };
    const onEnd = (e) => {
      row.button.removeEventListener('pointermove', onMove);
      row.button.removeEventListener('pointerup', onEnd);
      row.button.removeEventListener('pointercancel', onEnd);
      if (!ghost) return;
      ghost.remove();
      row.button.classList.remove('is-dragging');
      over?.classList.remove('is-drop-target');
      row.dragged = true; // swallow the click that follows the drag
      setTimeout(() => { row.dragged = false; }, 0);
      const target = e.type === 'pointerup' ? categoryAt(e.clientX, e.clientY) : null;
      if (target) assign(item, target.dataset.category, true);
    };
    try { row.button.setPointerCapture(event.pointerId); } catch { /* synthetic pointer */ }
    row.button.addEventListener('pointermove', onMove);
    row.button.addEventListener('pointerup', onEnd);
    row.button.addEventListener('pointercancel', onEnd);
  }

  function clearMarks() {
    for (const row of itemRows.values()) {
      row.element.classList.remove('is-correct', 'is-wrong');
      row.status.replaceChildren();
      row.feedback.hidden = true;
      row.feedback.textContent = '';
    }
    result.hidden = true;
  }

  function mark(solution) {
    checked = true;
    selectedItem = null;
    let score = 0;
    for (const item of items) {
      const row = itemRows.get(item.id);
      const correct = assignments.get(item.id) === item.answer;
      if (correct) score += 1;
      row.element.classList.add(correct ? 'is-correct' : 'is-wrong');
      row.status.replaceChildren(resultMark(correct));
      const parts = [];
      if (!correct) parts.push(`${text.correctAnswer} ${categoryById.get(item.answer).label}.`);
      if (item.explanation) parts.push(item.explanation);
      row.feedback.textContent = parts.join(' ');
      row.feedback.hidden = parts.length === 0;
    }
    const allCorrect = score === total;
    const scoreText = format(text.score, { score, total });
    if (config.firstAttempt && !solution && !firstResult) {
      firstResult = new Map(items.map((item) => [item.id, assignments.get(item.id) === item.answer]));
    }
    const firstScore = firstResult ? [...firstResult.values()].filter(Boolean).length : 0;
    const missedFirst = firstResult ? items.filter((item) => !firstResult.get(item.id)) : [];
    result.className = `result ${allCorrect ? 'is-success' : 'is-partial'}`;
    result.replaceChildren(
      h('p', { class: 'score' }, solution ? text.solutionShown : (config.firstAttempt && firstResult ? format(text.firstAttempt, { score: firstScore, total }) : scoreText)),
      config.firstAttempt && firstResult && !solution ? h('ul', { class: 'mt-stats' },
        h('li', {}, format(text.mastered, { count: score, total })),
        h('li', {}, format(text.mistakes, { count: total - score }))) : null,
      solution ? null : h('p', {}, allCorrect ? text.allCorrect : format(text.someWrong, { retry: text.retry })),
      config.firstAttempt && missedFirst.length && !solution
        ? h('div', { class: 'mt-review' }, h('p', { class: 'mt-review-title' }, text.toReviewHeading), h('p', {}, missedFirst.map((i) => i.label).join(', ')))
        : null,
    );
    result.hidden = false;
    live.textContent = solution ? text.solutionShown : scoreText;
    checkButton.hidden = true;
    retryButton.hidden = allCorrect;
    update();
    (allCorrect ? restartButton : retryButton).focus({ preventScroll: true });
    return score;
  }

  function check() {
    const first = config.firstAttempt && !firstResult;
    const score = mark(false);
    if (!config.firstAttempt) reportResult(result, score, total);
    else if (first) reportResult(result, [...firstResult.values()].filter(Boolean).length, total);
  }

  function showSolution() {
    clearMarks();
    assignments = new Map(items.map((i) => [i.id, i.answer]));
    mark(true);
  }

  function retryWrong() {
    for (const item of items) {
      if (assignments.get(item.id) !== item.answer) assignments.delete(item.id);
    }
    checked = false;
    clearMarks();
    retryButton.hidden = true;
    checkButton.hidden = false;
    selectedItem = shownOrder.find((i) => !assignments.has(i.id)) ?? null;
    update();
    live.textContent = '';
  }

  function restart() {
    firstResult = null;
    assignments = new Map();
    selectedItem = null;
    checked = false;
    result.hidden = true;
    live.textContent = '';
    retryButton.hidden = true;
    checkButton.hidden = false;
    layout();
    update();
  }

  layout();
  update();
}
