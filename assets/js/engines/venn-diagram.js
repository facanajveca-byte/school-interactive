// Venn diagram exercise (2 or 3 sets): place cards into the exact region they belong to.
// Placement: drag and drop, or select a card and click a region, or the dropdown list
// (keyboard / screen reader alternative). A card snaps to the centre of its region.

import { h, svg, assert, format, exerciseHeader, liveRegion, uniqueId, resultMark } from '../lib/dom.js';
import { reportResult } from '../lib/progress.js';

const DEFAULT_TEXT = {
  trayLabel: 'Kartice',
  trayEmpty: 'Sve kartice su postavljene.',
  hint: 'Prevuci karticu u odgovarajući deo dijagrama. Možeš i da dodirneš karticu, pa deo dijagrama.',
  listSummary: 'Postavljanje pomoću liste (tastatura)',
  notPlaced: 'Nije postavljena',
  outside: 'Izvan svih krugova',
  only: 'Samo: {set}',
  all: 'Zajedničko za sve: {sets}',
  some: '{sets}, bez: {others}',
  and: ' i ',
  check: 'Proveri odgovore',
  showSolution: 'Prikaži rešenje',
  retry: 'Kreni ispočetka',
  score: 'Rezultat: {score}/{total}',
  allCorrect: 'Sve kartice su na pravom mestu!',
  someWrong: 'Neke kartice nisu na pravom mestu. Pročitaj objašnjenje i pomeri ih.',
  solutionShown: 'Ovo je tačan raspored.',
  placed: '{item}: {region}',
  selected: 'Izabrana kartica: {item}. Sada dodirni deo dijagrama.',
  needAllPlaced: 'Postavi sve kartice pre provere.',
};

const LAYOUTS = {
  2: {
    width: 500,
    height: 330,
    circles: [{ cx: 190, cy: 175, r: 130 }, { cx: 310, cy: 175, r: 130 }],
    labels: [{ x: 120, y: 26 }, { x: 380, y: 26 }],
  },
  3: {
    width: 500,
    height: 430,
    circles: [{ cx: 190, cy: 162, r: 120 }, { cx: 310, cy: 162, r: 120 }, { cx: 250, cy: 266, r: 120 }],
    labels: [{ x: 105, y: 26 }, { x: 395, y: 26 }, { x: 250, y: 418 }],
  },
};

const DEFAULT_COLORS = ['#5b8def', '#3fb37f', '#f0a33a'];

function validate(config) {
  const { sets, items } = config;
  assert(Array.isArray(sets) && (sets.length === 2 || sets.length === 3), 'sets must have 2 or 3 entries');
  const ids = new Set(sets.map((s) => s.id));
  assert(ids.size === sets.length, 'set ids must be unique');
  assert(Array.isArray(items) && items.length >= 1, 'items must be a non-empty array');
  for (const item of items) {
    assert(item.id && item.label, 'every item needs id and label');
    assert(Array.isArray(item.sets) && item.sets.every((s) => ids.has(s)), `item "${item.id}" has unknown sets`);
  }
}

export function mount(root, config) {
  validate(config);
  const text = { ...DEFAULT_TEXT, ...config.text };
  const uid = uniqueId('venn');
  const sets = config.sets;
  const geo = LAYOUTS[sets.length];
  const { width, height } = geo;

  // Region key = sorted indices of the sets a point belongs to, e.g. "0+1"; "" is outside.
  const keyOf = (indices) => [...indices].sort().join('+');
  const membershipAt = (x, y) => geo.circles
    .map((c, i) => ((x - c.cx) ** 2 + (y - c.cy) ** 2 <= c.r ** 2 ? i : -1))
    .filter((i) => i >= 0);
  const itemKey = (item) => keyOf(item.sets.map((id) => sets.findIndex((s) => s.id === id)));

  // Centre of every region, found by sampling the drawing.
  const sums = new Map();
  for (let x = 0; x <= width; x += 4) {
    for (let y = 0; y <= height; y += 4) {
      const key = keyOf(membershipAt(x, y));
      const s = sums.get(key) ?? { x: 0, y: 0, n: 0 };
      s.x += x; s.y += y; s.n += 1;
      sums.set(key, s);
    }
  }
  const regions = [...sums.entries()]
    .filter(([key]) => key !== '')
    .map(([key, s]) => ({ key, x: s.x / s.n, y: s.y / s.n }));
  regions.push({ key: '', x: width - 70, y: height - 22 });
  const regionByKey = new Map(regions.map((r) => [r.key, r]));

  function regionName(key) {
    if (key === '') return text.outside;
    const inside = key.split('+').map(Number);
    const names = inside.map((i) => sets[i].label);
    if (inside.length === 1) return format(text.only, { set: names[0] });
    if (inside.length === sets.length) return format(text.all, { sets: names.join(text.and) });
    const others = sets.filter((_, i) => !inside.includes(i)).map((s) => s.label);
    return format(text.some, { sets: names.join(text.and), others: others.join(text.and) });
  }

  // Sensible order for the dropdown: singles, pairs, all, outside.
  const orderedKeys = [...regionByKey.keys()]
    .sort((a, b) => (a === '' ? 1 : b === '' ? -1 : a.split('+').length - b.split('+').length || a.localeCompare(b)));

  // --- Drawing
  const defs = svg('defs');
  geo.circles.forEach((c, i) => {
    defs.append(svg('clipPath', { id: `${uid}-clip${i}` }, svg('circle', { cx: c.cx, cy: c.cy, r: c.r })));
  });
  const highlights = new Map();
  for (const key of orderedKeys) {
    if (key === '') continue;
    const inside = key.split('+').map(Number);
    const outsideOf = geo.circles.map((_, i) => i).filter((i) => !inside.includes(i));
    const maskId = `${uid}-mask-${key.replace(/\+/g, '_')}`;
    defs.append(svg(
      'mask',
      { id: maskId },
      svg('rect', { x: 0, y: 0, width, height, fill: '#fff' }),
      outsideOf.map((i) => svg('circle', { ...geo.circles[i], fill: '#000' })),
    ));
    let shape = svg('rect', { x: 0, y: 0, width, height, mask: `url(#${maskId})`, class: 'venn-region-fill' });
    for (const i of inside) shape = svg('g', { 'clip-path': `url(#${uid}-clip${i})` }, shape);
    const group = svg('g', { class: 'venn-region' }, shape);
    highlights.set(key, group);
  }

  const drawing = svg(
    'svg',
    { class: 'venn-svg', viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': config.diagramLabel ?? config.title },
    defs,
    geo.circles.map((c, i) => svg('circle', {
      ...c,
      class: 'venn-circle',
      fill: sets[i].color ?? DEFAULT_COLORS[i],
      stroke: sets[i].color ?? DEFAULT_COLORS[i],
    })),
    [...highlights.values()],
    geo.labels.map((p, i) => svg('text', { x: p.x, y: p.y, class: 'venn-set-label', 'text-anchor': 'middle' }, sets[i].label)),
  );

  const stage = h('div', { class: 'venn-stage', style: `aspect-ratio: ${width} / ${height}` }, drawing);
  const tray = h('div', { class: 'venn-tray', 'aria-label': text.trayLabel, role: 'group' });
  const trayEmpty = h('p', { class: 'venn-tray-empty muted' }, text.trayEmpty);
  const feedbackList = h('ul', { class: 'venn-feedback', hidden: true });
  const summary = h('div', { class: 'venn-summary', hidden: true });
  const checkButton = h('button', { type: 'button', class: 'btn btn-primary', onclick: check }, text.check);
  const solutionButton = h('button', { type: 'button', class: 'btn btn-secondary', onclick: showSolution }, text.showSolution);
  const retryButton = h('button', { type: 'button', class: 'btn btn-secondary', onclick: retry }, text.retry);
  const result = h('div', { class: 'result', hidden: true });
  const live = liveRegion();

  // --- State
  const placements = new Map(); // item id -> region key (absent = in the tray)
  let selected = null;
  let marked = false;

  const chips = new Map();
  const selects = new Map();
  for (const item of config.items) {
    const chip = h('button', { type: 'button', class: 'venn-chip', 'aria-pressed': 'false' }, h('span', {}, item.label));
    chip.addEventListener('pointerdown', (event) => startDrag(event, item));
    chip.addEventListener('click', () => {
      if (chip.dataset.dragged) { delete chip.dataset.dragged; return; }
      toggleSelect(item);
    });
    chips.set(item.id, chip);

    const selectId = `${uid}-sel-${item.id}`;
    const select = h(
      'select',
      { id: selectId, onchange: () => place(item, select.value === '-' ? null : select.value) },
      h('option', { value: '-' }, text.notPlaced),
      orderedKeys.map((key) => h('option', { value: key }, regionName(key))),
    );
    selects.set(item.id, { select, row: h('div', { class: 'venn-list-row' }, h('label', { for: selectId }, item.label), select) });
  }

  stage.addEventListener('click', (event) => {
    if (!selected || event.target.closest('.venn-chip')) return;
    place(selected, regionAtClient(event.clientX, event.clientY));
  });
  tray.addEventListener('click', (event) => {
    if (!selected || event.target.closest('.venn-chip')) return;
    place(selected, null);
  });

  root.replaceChildren(h(
    'div',
    { class: 'card' },
    exerciseHeader(config),
    h('p', { class: 'venn-hint' }, text.hint),
    stage,
    tray,
    h('details', { class: 'venn-list' }, h('summary', {}, text.listSummary), [...selects.values()].map((s) => s.row)),
    h('div', { class: 'actions' }, checkButton, solutionButton, retryButton),
    result,
    feedbackList,
    summary,
    live,
  ));

  function regionAtClient(clientX, clientY) {
    const rect = drawing.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * width;
    const y = ((clientY - rect.top) / rect.height) * height;
    return keyOf(membershipAt(x, y));
  }

  function insideRect(el, x, y) {
    const r = el.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }

  function showTarget(key) {
    for (const [k, g] of highlights) g.classList.toggle('is-target', k === key);
  }

  function render() {
    // Tray
    const unplaced = config.items.filter((i) => !placements.has(i.id));
    tray.replaceChildren(...unplaced.map((i) => chips.get(i.id)), unplaced.length ? '' : trayEmpty);
    // Placed chips, stacked around their region centre
    const byRegion = new Map();
    for (const item of config.items) {
      if (!placements.has(item.id)) continue;
      const key = placements.get(item.id);
      if (!byRegion.has(key)) byRegion.set(key, []);
      byRegion.get(key).push(item);
    }
    for (const [key, items] of byRegion) {
      const region = regionByKey.get(key);
      items.forEach((item, index) => {
        const chip = chips.get(item.id);
        const offset = (index - (items.length - 1) / 2) * 40;
        chip.style.left = `${(region.x / width) * 100}%`;
        chip.style.top = `calc(${(region.y / height) * 100}% + ${offset}px)`;
        stage.append(chip);
      });
    }
    for (const item of config.items) {
      const chip = chips.get(item.id);
      const isPlaced = placements.has(item.id);
      chip.classList.toggle('is-placed', isPlaced);
      if (!isPlaced) { chip.style.left = ''; chip.style.top = ''; }
      chip.classList.toggle('is-selected', selected === item);
      chip.setAttribute('aria-pressed', String(selected === item));
      chip.setAttribute('aria-label', isPlaced ? format(text.placed, { item: item.label, region: regionName(placements.get(item.id)) }) : item.label);
      selects.get(item.id).select.value = isPlaced ? placements.get(item.id) : '-';
    }
    stage.classList.toggle('is-armed', selected !== null);
  }

  function clearMarks() {
    if (!marked) return;
    marked = false;
    for (const chip of chips.values()) {
      chip.classList.remove('is-correct', 'is-wrong');
      chip.querySelector('.mark')?.remove();
    }
    result.hidden = true;
    feedbackList.hidden = true;
    summary.hidden = true;
  }

  function toggleSelect(item) {
    selected = selected === item ? null : item;
    if (selected) live.textContent = format(text.selected, { item: item.label });
    render();
  }

  function place(item, key) {
    clearMarks();
    if (key === null) placements.delete(item.id);
    else placements.set(item.id, key);
    selected = null;
    showTarget(null);
    render();
    if (key !== null) live.textContent = format(text.placed, { item: item.label, region: regionName(key) });
  }

  // --- Pointer drag with a floating copy of the card
  function startDrag(event, item) {
    if (event.button !== 0) return;
    const chip = chips.get(item.id);
    const startX = event.clientX;
    const startY = event.clientY;
    let ghost = null;

    const onMove = (e) => {
      if (!ghost) {
        if (Math.hypot(e.clientX - startX, e.clientY - startY) < 6) return;
        ghost = chip.cloneNode(true);
        ghost.classList.add('venn-ghost');
        ghost.removeAttribute('style');
        document.body.append(ghost);
        chip.classList.add('is-dragging');
      }
      ghost.style.left = `${e.clientX}px`;
      ghost.style.top = `${e.clientY}px`;
      showTarget(insideRect(stage, e.clientX, e.clientY) ? regionAtClient(e.clientX, e.clientY) : null);
    };
    const onEnd = (e) => {
      chip.removeEventListener('pointermove', onMove);
      chip.removeEventListener('pointerup', onEnd);
      chip.removeEventListener('pointercancel', onEnd);
      if (!ghost) return;
      ghost.remove();
      chip.classList.remove('is-dragging');
      chip.dataset.dragged = '1'; // swallow the click that follows the drag
      setTimeout(() => delete chip.dataset.dragged, 0);
      showTarget(null);
      if (e.type === 'pointercancel') return;
      if (insideRect(stage, e.clientX, e.clientY)) place(item, regionAtClient(e.clientX, e.clientY));
      else if (insideRect(tray, e.clientX, e.clientY)) place(item, null);
    };
    try { chip.setPointerCapture(event.pointerId); } catch { /* synthetic or finished pointer */ }
    chip.addEventListener('pointermove', onMove);
    chip.addEventListener('pointerup', onEnd);
    chip.addEventListener('pointercancel', onEnd);
  }

  function evaluate(solution) {
    let score = 0;
    const wrong = [];
    for (const item of config.items) {
      const correct = placements.get(item.id) === itemKey(item);
      if (correct) score += 1;
      else wrong.push(item);
      const chip = chips.get(item.id);
      chip.classList.add(correct ? 'is-correct' : 'is-wrong');
      chip.append(resultMark(correct));
      chip.setAttribute('aria-label', `${chip.getAttribute('aria-label')}, ${correct ? 'tačno' : 'netačno'}`);
    }
    marked = true;
    const total = config.items.length;
    const allCorrect = score === total;
    const scoreText = format(text.score, { score, total });
    result.className = `result ${allCorrect ? 'is-success' : 'is-partial'}`;
    result.replaceChildren(
      h('p', { class: 'score' }, solution ? text.solutionShown : scoreText),
      h('p', {}, allCorrect ? text.allCorrect : text.someWrong),
    );
    result.hidden = false;
    live.textContent = scoreText;

    // Explanations: for wrong cards after a check, for every card when the answer is complete.
    const explain = allCorrect ? config.items : wrong;
    feedbackList.replaceChildren(...explain.filter((i) => i.explanation).map((i) => h(
      'li',
      {},
      h('strong', {}, `${i.label}: `),
      i.explanation,
    )));
    feedbackList.hidden = feedbackList.children.length === 0;

    if (allCorrect && config.summary) {
      const { caption, columns, rows } = config.summary;
      summary.replaceChildren(h(
        'table',
        {},
        caption ? h('caption', {}, caption) : null,
        h('thead', {}, h('tr', {}, columns.map((c) => h('th', { scope: 'col' }, c)))),
        h('tbody', {}, rows.map((row) => h('tr', {}, row.map((cell, i) => (i === 0
          ? h('th', { scope: 'row' }, cell)
          : h('td', {}, cell)))))),
      ));
      summary.hidden = false;
    }
    return score;
  }

  function check() {
    if (placements.size < config.items.length) {
      live.textContent = text.needAllPlaced;
      result.className = 'result is-partial';
      result.replaceChildren(h('p', {}, text.needAllPlaced));
      result.hidden = false;
      return;
    }
    clearMarks();
    reportResult(result, evaluate(false), config.items.length);
  }

  function showSolution() {
    clearMarks();
    selected = null;
    for (const item of config.items) placements.set(item.id, itemKey(item));
    render();
    evaluate(true);
  }

  function retry() {
    clearMarks();
    placements.clear();
    selected = null;
    live.textContent = '';
    render();
  }

  render();
}
