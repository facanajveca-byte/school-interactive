// Matching exercise: connect each item (left) with one category (right).
// Many items may share a category (many-to-one); with one item per category it is one-to-one.
// Wide screens: tap an item, then tap a category. Narrow screens: a dropdown on each item.

import { h, assert, format, exerciseHeader, liveRegion, shuffle, uniqueId, resultMark } from '../lib/dom.js';

const DEFAULT_TEXT = {
  itemsHeading: 'Pojmovi',
  categoriesHeading: 'Odgovori',
  placeholder: 'Izaberi odgovor',
  notAssigned: 'Izaberi →',
  check: 'Proveri odgovore',
  retry: 'Pokušaj ponovo',
  score: 'Rezultat: {score}/{total}',
  allCorrect: 'Sve veze su tačne!',
  someWrong: 'Pogledaj objašnjenja kod netačnih veza.',
  correctAnswer: 'Tačno je:',
  hint: 'Izaberi pojam sa leve strane, a zatim odgovarajući odgovor sa desne strane.',
  selectItemFirst: 'Prvo izaberi pojam sa leve strane.',
  assigned: '{item}: {category}',
  categoryCount: 'povezano: {count}',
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
  const text = { ...DEFAULT_TEXT, ...config.text };
  const uid = uniqueId('mt');
  const categoryById = new Map(config.categories.map((c) => [c.id, c]));
  const doShuffle = config.shuffle !== false;

  let assignments = new Map(); // item id -> category id
  let selectedItem = null;
  let checked = false;

  const itemList = h('ul', { class: 'mt-items' });
  const categoryList = h('ul', { class: 'mt-categories' });
  const checkButton = h('button', { type: 'button', class: 'btn btn-primary', disabled: true, onclick: check }, text.check);
  const retryButton = h('button', { type: 'button', class: 'btn btn-secondary', hidden: true, onclick: retry }, text.retry);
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
      { type: 'button', class: 'mt-item', 'aria-pressed': 'false', onclick: () => selectItem(item) },
      item.image ? h('img', { class: 'mt-image', src: new URL(item.image, baseUrl).href, alt: '' }) : null,
      item.icon ? h('span', { class: 'mt-icon', 'aria-hidden': 'true' }, item.icon) : null,
      h('span', { class: 'mt-item-label' }, item.label),
      row.chip,
    );
    row.select = h(
      'select',
      { id: selectId, class: 'mt-select', onchange: () => assign(item, row.select.value || null, false) },
      h('option', { value: '' }, text.placeholder),
      config.categories.map((c) => h('option', { value: c.id }, c.label)),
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
      { type: 'button', class: 'mt-category', onclick: () => chooseCategory(category) },
      h('span', {}, category.label),
      count,
    );
    categoryButtons.set(category.id, { button, count });
    return h('li', {}, button);
  }

  function layout() {
    const items = doShuffle ? shuffle(config.items) : config.items;
    const categories = doShuffle ? shuffle(config.categories) : config.categories;
    itemRows.clear();
    categoryButtons.clear();
    itemList.replaceChildren(...items.map(buildItem));
    categoryList.replaceChildren(...categories.map(buildCategory));
  }

  root.replaceChildren(h(
    'div',
    { class: 'card' },
    exerciseHeader(config),
    h('p', { class: 'mt-hint' }, text.hint),
    h(
      'div',
      { class: 'mt-layout' },
      h('div', {}, h('h2', { class: 'mt-heading' }, text.itemsHeading), itemList),
      h('div', { class: 'mt-category-column' }, h('h2', { class: 'mt-heading' }, text.categoriesHeading), categoryList),
    ),
    h('div', { class: 'actions' }, checkButton, retryButton),
    result,
    live,
  ));

  function update() {
    for (const item of config.items) {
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
    checkButton.disabled = checked || assignments.size < config.items.length;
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
      const shown = [...itemList.children].map((li) => config.items.find((i) => itemRows.get(i.id).element === li));
      const next = shown.find((i) => !assignments.has(i.id));
      selectedItem = next ?? null;
    }
    update();
    if (advance && selectedItem) itemRows.get(selectedItem.id).button.focus({ preventScroll: true });
  }

  function check() {
    checked = true;
    selectedItem = null;
    let score = 0;
    for (const item of config.items) {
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
    const total = config.items.length;
    const allCorrect = score === total;
    const scoreText = format(text.score, { score, total });
    result.className = `result ${allCorrect ? 'is-success' : 'is-partial'}`;
    result.replaceChildren(h('p', { class: 'score' }, scoreText), h('p', {}, allCorrect ? text.allCorrect : text.someWrong));
    result.hidden = false;
    live.textContent = scoreText;
    checkButton.hidden = true;
    retryButton.hidden = false;
    update();
    retryButton.focus({ preventScroll: true });
  }

  function retry() {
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
