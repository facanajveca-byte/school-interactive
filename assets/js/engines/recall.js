// Recall ("Bez ponuđenih odgovora"): a question without options. The student says the answer
// aloud or types it. A typed answer is checked leniently – capital letters, missing Serbian
// diacritics (č ć š ž đ), extra words around the name and one wrong letter in a longer name
// do not matter (numbers – years – must be exact), and "accept" lists other correct forms (e.g. "Oton" for "Oton I").
// "Prikaži odgovor" reveals it; the student then rates herself (Znam odgovor / Moram da
// ponovim). Only the first try counts. The result offers a round of the missed questions.
//
// { type: "recall", shuffle?: true, input?: false,   // input: false – answered aloud only
//   questions: [{ question, answer, accept?: ["…"], explanation? }] }

import { h, assert, format, exerciseHeader, liveRegion, shuffle } from '../lib/dom.js';
import { reportResult } from '../lib/progress.js';

const DEFAULT_TEXT = {
  progress: 'Pitanje {current} od {total}',
  inputLabel: 'Upiši odgovor (ili ga reci naglas)',
  aloud: 'Odgovori naglas, svojim rečima, a zatim otvori odgovor.',
  check: 'Proveri odgovor',
  reveal: 'Prikaži odgovor',
  correct: 'Tačno!',
  tryAgain: 'Pokušaj ponovo.',
  answer: 'Tačan odgovor:',
  rate: 'Da li si znala odgovor?',
  known: 'Znam odgovor',
  unknown: 'Moram da ponovim',
  previous: '← Prethodno pitanje',
  next: 'Sledeće pitanje →',
  finish: 'Rezultat',
  resultTitle: 'Rezultat',
  score: 'Znala si iz prve: {score}/{total}',
  toReview: 'Za ponavljanje',
  allKnown: 'Odlično! Sve si znala.',
  retryWrong: 'Ponovi greške',
  restart: 'Počni ispočetka',
};

/** Lower case, no diacritics, only letters, digits and single spaces. */
export function normalizeAnswer(value) {
  return String(value).toLowerCase()
    .replace(/đ/g, 'd').replace(/dj/g, 'd')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function distance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const keep = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = keep;
    }
  }
  return row[b.length];
}

/** True when the typed text matches the answer or one of the accepted forms. */
export function answerMatches(typed, q) {
  const input = normalizeAnswer(typed);
  if (!input) return false;
  return [q.answer, ...(q.accept ?? [])].map(normalizeAnswer).some((form) => input === form
    || ` ${input} `.includes(` ${form} `)
    || (form.length >= 6 && !/\d/.test(form) && distance(input, form) <= 1)); // years must be exact
}

function validate(config) {
  assert(Array.isArray(config.questions) && config.questions.length > 0, 'questions must be a non-empty array');
  for (const q of config.questions) assert(q.question && q.answer, 'every question needs question and answer');
}

export function mount(root, config) {
  validate(config);
  const text = { ...DEFAULT_TEXT, ...config.text };
  let questions = [];
  let states = []; // { typed, wrongTries, matched, revealed, rating: 'known' | 'unknown' | null }
  let current = 0;
  let finished = false;
  let retryRound = false;

  const body = h('div', { class: 'rc-body' });
  const live = liveRegion();
  root.replaceChildren(h('div', { class: 'card rc' }, exerciseHeader(config), body, live));

  function startRound(list, isRetry) {
    questions = config.shuffle ? shuffle(list) : [...list];
    states = questions.map(() => ({ typed: '', wrongTries: 0, matched: false, revealed: false, rating: null }));
    current = 0;
    finished = false;
    retryRound = isRetry;
    render('.rc-question');
  }

  // Known at the first try: typed right at once, or rated "Znam odgovor" without a wrong try.
  const knownFirst = (s) => s.rating === 'known' && s.wrongTries === 0;
  const isDone = (s) => s.rating !== null;

  function checkTyped(input) {
    const s = states[current];
    s.typed = input.value;
    if (!s.typed.trim() || isDone(s)) return;
    if (answerMatches(s.typed, questions[current])) {
      s.matched = true;
      s.rating = s.wrongTries === 0 ? 'known' : 'unknown';
      live.textContent = `${text.correct} ${questions[current].answer}`;
      render('.rc-next');
    } else {
      s.wrongTries += 1;
      live.textContent = text.tryAgain;
      render('.rc-input');
    }
  }

  function reveal() {
    states[current].revealed = true;
    live.textContent = `${text.answer} ${questions[current].answer}`;
    render('.rc-rate .btn');
  }

  function rate(value) {
    states[current].rating = value;
    render('.rc-next');
  }

  function go(delta) {
    if (delta > 0 && !isDone(states[current])) return;
    const target = current + delta;
    if (target < 0) return;
    if (target >= questions.length) {
      finished = true;
      if (!retryRound) reportResult(root, states.filter(knownFirst).length, questions.length);
      render('.rc-result h2');
      return;
    }
    current = target;
    render('.rc-question');
  }

  function questionView() {
    const q = questions[current];
    const s = states[current];
    const done = isDone(s);
    const input = h('input', {
      type: 'text', class: 'rc-input', autocomplete: 'off', autocapitalize: 'words', spellcheck: 'false',
      'aria-label': text.inputLabel, disabled: done || s.revealed,
    });
    input.value = s.typed;
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); checkTyped(input); } });
    const answered = states.filter(isDone).length;
    return h('div', { class: 'rc-view' },
      h('div', { class: 'mc-top' }, h('span', {}, format(text.progress, { current: current + 1, total: questions.length }))),
      h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': questions.length, 'aria-valuenow': answered },
        h('div', { class: 'progress-fill', style: `width: ${(answered / questions.length) * 100}%` })),
      h('h2', { class: 'rc-question mc-question', tabindex: '-1' }, q.question),
      config.input === false ? h('p', { class: 'rc-aloud' }, text.aloud) : h('label', { class: 'rc-label' }, text.inputLabel, input),
      !done && !s.revealed ? h('div', { class: 'actions' },
        config.input === false ? null : h('button', { type: 'button', class: 'btn btn-primary rc-check', onclick: () => checkTyped(input) }, text.check),
        h('button', { type: 'button', class: `btn ${config.input === false ? 'btn-primary' : 'btn-secondary'} rc-reveal`, onclick: reveal }, text.reveal)) : null,
      s.wrongTries && !done && !s.revealed ? h('div', { class: 'mc-feedback is-wrong rc-feedback' }, h('strong', {}, text.tryAgain)) : null,
      s.matched || s.revealed
        ? h('div', { class: `mc-feedback rc-feedback ${s.matched ? 'is-correct' : 'is-info'}` },
          h('strong', {}, s.matched ? `${text.correct} ` : `${text.answer} `),
          h('span', { class: 'rc-answer' }, q.answer),
          q.explanation ? h('span', {}, `. ${q.explanation}`) : null)
        : null,
      s.revealed && !s.matched ? h('div', { class: 'rc-rate' },
        h('p', { class: 'rv-rate-heading' }, text.rate),
        h('div', { class: 'rv-rate' },
          h('button', { type: 'button', class: 'btn btn-secondary rv-rate-btn', 'data-status': 'known', 'aria-pressed': String(s.rating === 'known'), onclick: () => rate('known') }, text.known),
          h('button', { type: 'button', class: 'btn btn-secondary rv-rate-btn', 'data-status': 'needs_review', 'aria-pressed': String(s.rating === 'unknown'), onclick: () => rate('unknown') }, text.unknown))) : null,
      h('div', { class: 'mc-nav' },
        h('button', { type: 'button', class: 'btn btn-secondary', disabled: current === 0, onclick: () => go(-1) }, text.previous),
        h('button', { type: 'button', class: 'btn btn-primary rc-next', disabled: !done, onclick: () => go(1) },
          current === questions.length - 1 ? text.finish : text.next)));
  }

  function resultView() {
    const missed = questions.filter((_, i) => !knownFirst(states[i]));
    return h('div', { class: 'rc-result mc-result' },
      h('h2', { tabindex: '-1' }, text.resultTitle),
      h('p', { class: 'mc-score rc-score' }, format(text.score, { score: questions.length - missed.length, total: questions.length })),
      missed.length
        ? h('div', { class: 'mc-review' }, h('h3', {}, text.toReview), h('ul', {}, missed.map((q) => h('li', {}, h('p', { class: 'mc-review-q' }, q.question), h('p', {}, `${text.answer} ${q.answer}`)))))
        : h('p', { class: 'mc-message' }, text.allKnown),
      h('div', { class: 'actions' },
        missed.length ? h('button', { type: 'button', class: 'btn btn-primary rc-retry', onclick: () => startRound(missed, true) }, text.retryWrong) : null,
        h('button', { type: 'button', class: `btn ${missed.length ? 'btn-secondary' : 'btn-primary'} rc-restart`, onclick: () => startRound(config.questions, false) }, text.restart)));
  }

  function render(focus) {
    body.replaceChildren(finished ? resultView() : questionView());
    if (focus) body.querySelector(focus)?.focus({ preventScroll: true });
  }

  startRound(config.questions, false);
}
