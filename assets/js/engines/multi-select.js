// Multi-select: "Označi sve tačne tvrdnje". Each statement is a checkbox; several may be correct.
// After "Proveri odgovor" every statement is explained: a wrong tick and a missed correct statement
// both get feedback. The first check is remembered as the first-try score; "Prikaži rešenje" is
// never counted as correct.
//
// config: {
//   question?, statements: [{ text, correct: true|false, explanation }],
//   shuffle?: true, text?: { … }
// }

import { h, assert, format, exerciseHeader, liveRegion, shuffle, uniqueId } from '../lib/dom.js';
import { reportResult } from '../lib/progress.js';

const DEFAULT_TEXT = {
  hint: 'Može biti više tačnih odgovora.',
  check: 'Proveri odgovor',
  retry: 'Pokušaj ponovo',
  showSolution: 'Prikaži rešenje',
  restart: 'Ponovi vežbu',
  score: 'Tačno označeno: {score}/{total}',
  firstTry: 'Iz prvog pokušaja: {score}/{total}',
  allCorrect: 'Odlično! Sve tvrdnje su tačno označene.',
  someWrong: 'Pročitaj objašnjenja kod označenih tvrdnji.',
  solutionShown: 'Ovo je tačno rešenje.',
  rightTick: 'Tačno – ovo jeste uloga.',
  wrongTick: 'Ovo nije tačno.',
  missed: 'Ovo je takođe tačno – nisi označila.',
  rightSkip: 'Tačno si ostavila neoznačeno.',
};

function validate(config) {
  assert(Array.isArray(config.statements) && config.statements.length > 1, 'statements must have at least 2 entries');
  assert(config.statements.some((s) => s.correct), 'at least one statement must be correct');
  for (const s of config.statements) assert(s.text && typeof s.correct === 'boolean', 'every statement needs text and correct');
}

export function mount(root, config) {
  validate(config);
  const text = { ...DEFAULT_TEXT, ...config.text };
  const total = config.statements.length;
  let rows = [];
  let firstTry = null;
  let solutionShown = false;

  const list = h('ul', { class: 'msel-list' });
  const checkButton = h('button', { type: 'button', class: 'btn btn-primary', disabled: true, onclick: check }, text.check);
  const retryButton = h('button', { type: 'button', class: 'btn btn-primary', hidden: true, onclick: retry }, text.retry);
  const solutionButton = h('button', { type: 'button', class: 'btn btn-secondary', onclick: showSolution }, text.showSolution);
  const restartButton = h('button', { type: 'button', class: 'btn btn-secondary', onclick: start }, text.restart);
  const result = h('div', { class: 'result', hidden: true });
  const live = liveRegion();

  root.replaceChildren(h('div', { class: 'card' },
    exerciseHeader(config),
    config.question ? h('h3', { class: 'msel-question' }, config.question) : null,
    h('p', { class: 'muted msel-hint' }, text.hint),
    list,
    h('div', { class: 'actions' }, checkButton, retryButton, solutionButton, restartButton),
    result,
    live));

  function start() {
    firstTry = null;
    solutionShown = false;
    const statements = config.shuffle === false ? config.statements : shuffle(config.statements);
    rows = statements.map((statement) => {
      const id = uniqueId('msel');
      const input = h('input', { type: 'checkbox', id, class: 'msel-input', onchange: updateButtons });
      const status = h('span', { class: 'msel-status', 'aria-hidden': 'true' });
      const feedback = h('p', { class: 'msel-feedback', hidden: true });
      const element = h('li', { class: 'msel-row' },
        h('label', { class: 'msel-label', for: id }, input, h('span', {}, statement.text), status), feedback);
      return { statement, input, status, feedback, element };
    });
    list.replaceChildren(...rows.map((r) => r.element));
    retryButton.hidden = true;
    checkButton.hidden = false;
    solutionButton.disabled = false;
    result.hidden = true;
    updateButtons();
  }

  function updateButtons() {
    checkButton.disabled = !rows.some((r) => r.input.checked);
  }

  function mark(row, kind, message) {
    row.element.classList.remove('is-correct', 'is-wrong', 'is-missed');
    if (kind) row.element.classList.add(kind);
    row.status.textContent = { 'is-correct': '✓', 'is-wrong': '✗', 'is-missed': '!' }[kind] ?? '';
    row.feedback.hidden = !message;
    row.feedback.textContent = message ?? '';
  }

  function check() {
    let score = 0;
    for (const row of rows) {
      const ticked = row.input.checked;
      const ok = ticked === row.statement.correct;
      if (ok) score += 1;
      row.input.disabled = true;
      const explanation = row.statement.explanation ? ` ${row.statement.explanation}` : '';
      if (ticked && ok) mark(row, 'is-correct', text.rightTick);
      else if (ticked) mark(row, 'is-wrong', `${text.wrongTick}${explanation}`);
      else if (row.statement.correct) mark(row, 'is-missed', `${text.missed}${explanation}`);
      else mark(row, null, null);
    }
    if (firstTry === null) firstTry = score;
    showResult(score);
    reportResult(result, score, total);
  }

  function showResult(score) {
    const all = score === total;
    const lines = [h('p', { class: 'score' }, format(text.score, { score, total }))];
    if (firstTry !== null) lines.push(h('p', {}, format(text.firstTry, { score: firstTry, total })));
    lines.push(h('p', {}, solutionShown ? text.solutionShown : all ? text.allCorrect : text.someWrong));
    result.replaceChildren(...lines);
    result.className = `result ${all && !solutionShown ? 'is-success' : 'is-partial'}`;
    result.hidden = false;
    checkButton.hidden = true;
    retryButton.hidden = all || solutionShown;
    live.textContent = result.textContent;
  }

  function retry() {
    for (const row of rows) {
      row.input.disabled = false;
      mark(row, null, null);
    }
    result.hidden = true;
    retryButton.hidden = true;
    checkButton.hidden = false;
    updateButtons();
  }

  function showSolution() {
    solutionShown = true;
    for (const row of rows) {
      row.input.checked = row.statement.correct;
      row.input.disabled = true;
      mark(row, row.statement.correct ? 'is-correct' : null, row.statement.explanation ?? null);
    }
    solutionButton.disabled = true;
    showResult(total);
  }

  start();
}
