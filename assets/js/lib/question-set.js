// A short set of multiple choice questions shown all at once, checked together.
// Used as the "knowledge check" part of other engines (simulation, interactive diagram).

import { h, assert, format, uniqueId, resultMark, liveRegion } from './dom.js';
import { reportResult } from './progress.js';

const DEFAULT_TEXT = {
  check: 'Proveri odgovore',
  retry: 'Pokušaj ponovo',
  score: 'Rezultat: {score}/{total}',
  allCorrect: 'Svi odgovori su tačni!',
  someWrong: 'Pogledaj objašnjenja kod netačnih odgovora i pokušaj ponovo.',
  correctAnswer: 'Tačan odgovor:',
};

const LETTERS = 'ABCDEFGHIJ';

export function validateQuestions(questions, where = 'questions') {
  assert(Array.isArray(questions) && questions.length > 0, `${where} must be a non-empty array`);
  questions.forEach((q, i) => {
    assert(typeof q.question === 'string' && q.question, `${where}[${i}] needs text`);
    assert(Array.isArray(q.options) && q.options.length >= 2, `${where}[${i}] needs at least 2 options`);
    assert(Number.isInteger(q.correct) && q.correct >= 0 && q.correct < q.options.length,
      `${where}[${i}] has an invalid "correct" index`);
  });
}

/**
 * @param {object} config { title?, questions: [{ question, options, correct, explanation? }], text? }
 * @param {object} hooks  { onCheck?(result), onReset?() }
 * @returns {{ element: HTMLElement, reset(): void, answer(index, option): void, check(): object }}
 */
export function createQuestionSet(config, hooks = {}) {
  validateQuestions(config.questions);
  const text = { ...DEFAULT_TEXT, ...config.text };
  const uid = uniqueId('qs');
  const { questions } = config;
  let checked = false;

  const groups = questions.map((q, qi) => {
    const name = `${uid}-q${qi}`;
    const inputs = q.options.map((option, oi) => h('input', {
      type: 'radio',
      name,
      value: String(oi),
      id: `${name}-o${oi}`,
      onchange: updateCheckButton,
    }));
    const status = h('span', { class: 'qs-status' });
    const feedback = h('p', { class: 'qs-feedback', hidden: true });
    const fieldset = h(
      'fieldset',
      { class: 'qs-question' },
      h('legend', {}, h('span', { class: 'qs-number' }, `${qi + 1}.`), ` ${q.question}`, status),
      h('div', { class: 'qs-options' }, q.options.map((option, oi) => h(
        'label',
        { class: 'qs-option', for: inputs[oi].id },
        inputs[oi],
        h('span', { class: 'qs-letter', 'aria-hidden': 'true' }, LETTERS[oi]),
        h('span', {}, option),
      ))),
      feedback,
    );
    return { q, inputs, status, feedback, fieldset };
  });

  const checkButton = h('button', { type: 'button', class: 'btn btn-primary', disabled: true, onclick: check }, text.check);
  const retryButton = h('button', { type: 'button', class: 'btn btn-secondary', hidden: true, onclick: reset }, text.retry);
  const result = h('div', { class: 'result', hidden: true });
  const live = liveRegion();

  const element = h(
    'section',
    { class: 'qs' },
    config.title ? h('h2', { class: 'qs-title' }, config.title) : null,
    groups.map((g) => g.fieldset),
    h('div', { class: 'actions' }, checkButton, retryButton),
    result,
    live,
  );

  function selected(group) {
    const input = group.inputs.find((i) => i.checked);
    return input ? Number(input.value) : null;
  }

  function updateCheckButton() {
    checkButton.disabled = checked || groups.some((g) => selected(g) === null);
  }

  function answer(questionIndex, optionIndex) {
    const input = groups[questionIndex].inputs[optionIndex];
    input.checked = true;
    updateCheckButton();
  }

  function check() {
    if (groups.some((g) => selected(g) === null)) return null;
    checked = true;
    let score = 0;
    for (const g of groups) {
      const choice = selected(g);
      const correct = choice === g.q.correct;
      if (correct) score += 1;
      g.fieldset.classList.add(correct ? 'is-correct' : 'is-wrong');
      g.inputs.forEach((input, oi) => {
        input.disabled = true;
        input.parentElement.classList.toggle('is-answer', oi === g.q.correct);
      });
      g.status.replaceChildren(resultMark(correct));
      const parts = [];
      if (!correct) parts.push(`${text.correctAnswer} ${LETTERS[g.q.correct]}. ${g.q.options[g.q.correct]}.`);
      if (g.q.explanation) parts.push(g.q.explanation);
      g.feedback.textContent = parts.join(' ');
      g.feedback.hidden = parts.length === 0;
    }
    const total = groups.length;
    const allCorrect = score === total;
    const scoreText = format(text.score, { score, total });
    result.className = `result ${allCorrect ? 'is-success' : 'is-partial'}`;
    result.replaceChildren(
      h('p', { class: 'score' }, scoreText),
      h('p', {}, allCorrect ? text.allCorrect : text.someWrong),
    );
    result.hidden = false;
    live.textContent = scoreText;
    checkButton.hidden = true;
    retryButton.hidden = false;
    retryButton.focus({ preventScroll: true });
    reportResult(element, score, total);
    const outcome = { score, total };
    hooks.onCheck?.(outcome);
    return outcome;
  }

  function reset() {
    checked = false;
    for (const g of groups) {
      g.fieldset.classList.remove('is-correct', 'is-wrong');
      g.inputs.forEach((input) => {
        input.checked = false;
        input.disabled = false;
        input.parentElement.classList.remove('is-answer');
      });
      g.status.replaceChildren();
      g.feedback.hidden = true;
      g.feedback.textContent = '';
    }
    result.hidden = true;
    result.replaceChildren();
    live.textContent = '';
    retryButton.hidden = true;
    checkButton.hidden = false;
    updateCheckButton();
    hooks.onReset?.();
  }

  return { element, reset, answer, check };
}
