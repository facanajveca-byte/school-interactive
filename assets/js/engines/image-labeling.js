// Image labeling exercise: numbered markers on an illustration, one dropdown per marker.
// Generic: all subject-specific text (placeholder, messages) comes from the exercise JSON.
// Optional "showSolution": true adds a "Prikaži rešenje" button.

import { h, svg, assert, format, exerciseHeader, liveRegion } from '../lib/dom.js';
import { reportResult } from '../lib/progress.js';

const DEFAULT_TEXT = {
  placeholder: 'Izaberi odgovor',
  check: 'Proveri odgovore',
  retry: 'Pokušaj ponovo',
  showSolution: 'Prikaži rešenje',
  solutionShown: 'Ovo je tačno rešenje. Pročitaj objašnjenja, pa klikni „Pokušaj ponovo“.',
  allCorrect: 'Svi odgovori su tačni!',
  someWrong: 'Ponovi pojmove kod kojih je odgovor netačan.',
  correctAnswer: 'Tačno je:',
  score: 'Rezultat: {score}/{total}',
  markerLabel: 'Broj',
  correct: 'tačno',
  wrong: 'netačno',
};

let instanceCount = 0;

function validate(config) {
  const { image, labels } = config;
  assert(image && image.src && image.width > 0 && image.height > 0, 'image needs src, width and height');
  assert(Array.isArray(labels) && labels.length > 0, 'labels must be a non-empty array');
  for (const label of labels) {
    assert(label.number !== undefined, 'every label needs a number');
    assert(typeof label.answer === 'string' && label.answer, `label ${label.number} needs an answer`);
    assert(label.marker && Number.isFinite(label.marker.x) && Number.isFinite(label.marker.y),
      `label ${label.number} needs marker {x, y}`);
  }
}

const percent = (value, total) => `${(value / total) * 100}%`;

export function mount(root, config, { baseUrl }) {
  validate(config);
  const text = { ...DEFAULT_TEXT, ...config.text };
  const { width, height } = config.image;
  const uid = `il${++instanceCount}`;

  // Every dropdown offers all answers (plus optional distractors), alphabetically.
  const options = [...new Set([...config.labels.map((l) => l.answer), ...(config.distractors ?? [])])]
    .sort((a, b) => a.localeCompare(b, 'sr'));

  const items = config.labels.map((label) => ({ label }));

  // Illustration with leader lines and numbered markers.
  const lines = svg('svg', {
    class: 'il-lines',
    viewBox: `0 0 ${width} ${height}`,
    'aria-hidden': 'true',
  });
  const figure = h(
    'div',
    { class: 'il-figure', style: `aspect-ratio: ${width} / ${height}` },
    h('img', { src: new URL(config.image.src, baseUrl).href, alt: config.image.alt ?? '' }),
    lines,
  );

  for (const item of items) {
    const { number, marker } = item.label;
    const anchor = item.label.anchor ?? marker;
    lines.append(
      svg('line', { x1: marker.x, y1: marker.y, x2: anchor.x, y2: anchor.y }),
      svg('circle', { cx: anchor.x, cy: anchor.y, r: 3.5 }),
    );
    item.marker = h(
      'button',
      {
        type: 'button',
        class: 'il-marker',
        style: `left: ${percent(marker.x, width)}; top: ${percent(marker.y, height)}`,
        'aria-label': `${text.markerLabel} ${number}`,
        onclick: () => item.select.focus(),
      },
      String(number),
    );
    figure.append(item.marker);
  }

  // One row per label: number, dropdown, status, hint with the correct answer.
  const rows = items.map((item) => {
    const { number } = item.label;
    const id = `${uid}-${number}`;
    item.select = h(
      'select',
      { id, onchange: updateCheckButton },
      h('option', { value: '' }, text.placeholder),
      options.map((option) => h('option', { value: option }, option)),
    );
    item.status = h('span', { class: 'il-status' });
    item.hint = h('p', { class: 'il-hint', hidden: true });
    item.row = h(
      'div',
      { class: 'il-row' },
      h('label', { for: id, class: 'il-num' },
        h('span', { class: 'visually-hidden' }, `${text.markerLabel} `), String(number)),
      item.select,
      item.status,
      item.hint,
    );
    return item.row;
  });

  const checkButton = h('button', { type: 'button', class: 'btn btn-primary', disabled: true, onclick: check }, text.check);
  const retryButton = h('button', { type: 'button', class: 'btn btn-secondary', hidden: true, onclick: reset }, text.retry);
  const solutionButton = config.showSolution
    ? h('button', { type: 'button', class: 'btn btn-secondary', onclick: showSolution }, text.showSolution)
    : null;
  const result = h('div', { class: 'result', hidden: true });
  const live = liveRegion();

  root.replaceChildren(
    h(
      'div',
      { class: 'card' },
      exerciseHeader(config),
      h(
        'div',
        { class: 'il-layout' },
        figure,
        h('div', { class: 'il-panel' },
          h('div', { class: 'il-rows' }, rows),
          h('div', { class: 'actions' }, checkButton, retryButton, solutionButton),
          result),
      ),
      live,
    ),
  );

  function updateCheckButton() {
    checkButton.disabled = items.some((item) => item.select.value === '');
  }

  function check() {
    let score = 0;
    for (const item of items) {
      const correct = item.select.value === item.label.answer;
      if (correct) score += 1;
      const state = correct ? 'is-correct' : 'is-wrong';
      item.row.classList.add(state);
      item.marker.classList.add(state);
      item.select.disabled = true;
      item.status.replaceChildren(
        h('span', { 'aria-hidden': 'true' }, correct ? '✓' : '✗'),
        h('span', { class: 'visually-hidden' }, correct ? text.correct : text.wrong),
      );
      // Wrong answers show the correct one; the explanation (if any) teaches why.
      const hint = [];
      if (!correct) hint.push(`${text.correctAnswer} ${item.label.answer}.`);
      if (!correct && item.label.explanation) hint.push(item.label.explanation);
      item.hint.textContent = hint.join(' ');
      item.hint.hidden = hint.length === 0;
    }

    const allCorrect = score === items.length;
    const scoreText = format(text.score, { score, total: items.length });
    const message = allCorrect ? text.allCorrect : text.someWrong;
    result.className = `result ${allCorrect ? 'is-success' : 'is-partial'}`;
    result.replaceChildren(h('p', { class: 'score' }, scoreText), h('p', {}, message));
    result.hidden = false;
    live.textContent = `${scoreText}. ${message}`;
    reportResult(result, score, items.length);

    checkButton.hidden = true;
    retryButton.hidden = false;
    retryButton.focus({ preventScroll: true });
  }

  function showSolution() {
    for (const item of items) {
      item.row.classList.remove('is-correct', 'is-wrong');
      item.marker.classList.remove('is-correct', 'is-wrong');
      item.select.value = item.label.answer;
      item.select.disabled = true;
      item.status.replaceChildren();
      item.hint.textContent = item.label.explanation ?? '';
      item.hint.hidden = !item.label.explanation;
    }
    result.className = 'result';
    result.replaceChildren(h('p', {}, text.solutionShown));
    result.hidden = false;
    live.textContent = text.solutionShown;
    checkButton.hidden = true;
    solutionButton.hidden = true;
    retryButton.hidden = false;
    retryButton.focus({ preventScroll: true });
  }

  function reset() {
    for (const item of items) {
      item.row.classList.remove('is-correct', 'is-wrong');
      item.marker.classList.remove('is-correct', 'is-wrong');
      item.select.value = '';
      item.select.disabled = false;
      item.status.replaceChildren();
      item.hint.hidden = true;
      item.hint.textContent = '';
    }
    result.hidden = true;
    result.replaceChildren();
    live.textContent = '';
    retryButton.hidden = true;
    checkButton.hidden = false;
    if (solutionButton) solutionButton.hidden = false;
    updateCheckButton();
    items[0].select.focus({ preventScroll: true });
  }
}
