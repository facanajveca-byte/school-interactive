// Multiple choice quiz: one question at a time, instant feedback with explanation,
// navigation that keeps earlier answers, final score with a review of mistakes.
// Optional "figure": { "image": "images/x.svg", "alt": "…", "state": "…" } shows an inline SVG next
// to the questions; each question may name SVG ids in "highlight" to point at a part of it.
// "size": "small" keeps the picture small (a decoration, not something to study).
// "state" (optional) is set as data-state on the drawing (e.g. a colourless variant).
// A question may carry its own picture: "image": { "src": "images/x.svg", "alt": "…" }.
// "shuffle": true mixes the question order on every start; "shuffleOptions": true mixes the
// options of every question (the right one is followed, explanations stay with their option).
//
// Learning mode ("learning": true): a wrong option is crossed out and the student tries again
// ("optionFeedback": ["", "why this is wrong", …] explains it); "Prikaži odgovor" reveals the
// answer. The score counts only first attempts; "mastered" counts questions finally answered
// without revealing. "hints": true shows a question's "hint" behind a button before answering.
// A question with "clues": ["…", "…"] shows its clues one at a time ("Sledeći trag"); after the
// answer all of them are shown.
// The result offers "Ponovi greške": a round of the questions missed at the first attempt
// (not reported to the progress page).

import { h, assert, format, exerciseHeader, liveRegion, uniqueId, shuffle } from '../lib/dom.js';
import { loadInlineSvg } from '../lib/svg-inline.js';
import { reportResult } from '../lib/progress.js';

const DEFAULT_TEXT = {
  progress: 'Pitanje {current} od {total}',
  correctCount: 'Tačnih: {count}',
  progressLabel: 'Napredak kroz test',
  correct: 'Tačno!',
  wrong: 'Netačno.',
  previous: 'Prethodno',
  next: 'Sledeće',
  finish: 'Završi test',
  restart: 'Ponovi test',
  resultTitle: 'Tvoj rezultat',
  percent: '{percent}% tačnih odgovora',
  reviewTitle: 'Pitanja za ponavljanje',
  correctAnswer: 'Tačan odgovor:',
  shortcutHint: 'Možeš da odgovaraš i tasterima A, B, C, a strelicama da ideš napred i nazad.',
  tryAgain: 'Pokušaj ponovo.',
  showAnswer: 'Prikaži odgovor',
  shownAnswer: 'Tačan odgovor:',
  hint: 'Pomoć',
  nextClue: 'Sledeći trag',
  clues: 'Tragovi',
  firstAttempt: 'Tačno iz prvog pokušaja: {score}/{total}',
  mastered: 'Savladano: {count}/{total}',
  retryWrong: 'Ponovi greške',
  retryTitle: 'Ponavljanje grešaka',
  retryDone: 'Sva pitanja iz ponavljanja su tačna!',
};

const LETTERS = 'ABCDEFGHIJ';

// Default result messages by share of correct answers; a lesson can override them with
// "results": [{ "minScore": 15, "message": "…" }, …] (absolute number of correct answers).
const DEFAULT_RESULTS = [
  { minRatio: 1, message: 'Odlično! Svi odgovori su tačni.' },
  { minRatio: 0.7, message: 'Bravo! Pogledaj još jednom pitanja sa netačnim odgovorom.' },
  { minRatio: 0, message: 'Pročitaj lekciju još jednom i pokušaj ponovo.' },
];

function resultMessage(results, score, total) {
  const match = results.find((r) => (r.minScore !== undefined ? score >= r.minScore : score / total >= r.minRatio));
  return match ? match.message : '';
}

function validate(config) {
  assert(Array.isArray(config.questions) && config.questions.length > 0, 'questions must be a non-empty array');
  config.questions.forEach((q, i) => {
    const n = i + 1;
    assert(typeof q.question === 'string' && q.question, `question ${n} needs text`);
    assert(Array.isArray(q.options) && q.options.length >= 2 && q.options.length <= LETTERS.length,
      `question ${n} needs 2–${LETTERS.length} options`);
    assert(Number.isInteger(q.correct) && q.correct >= 0 && q.correct < q.options.length,
      `question ${n} has an invalid "correct" index`);
  });
}

export function mount(root, config, { baseUrl } = {}) {
  validate(config);
  const text = { ...DEFAULT_TEXT, ...config.text };
  const learning = Boolean(config.learning);
  // A question with its options mixed; "correct" and "optionFeedback" follow the options.
  const prepare = (q) => {
    if (!config.shuffleOptions) return q;
    const perm = shuffle(q.options.map((_, i) => i));
    return {
      ...q,
      options: perm.map((i) => q.options[i]),
      correct: perm.indexOf(q.correct),
      optionFeedback: q.optionFeedback ? perm.map((i) => q.optionFeedback[i] ?? '') : undefined,
    };
  };
  const order = (list = config.questions) => (config.shuffle ? shuffle(list) : list).map(prepare);
  let questions = order();
  let total = questions.length;

  let current = 0;
  let answers = new Array(total).fill(null); // first choice
  let tried = questions.map(() => new Set()); // every choice (learning mode)
  let revealed = new Array(total).fill(false);
  let hinted = new Array(total).fill(false);
  let clueCount = new Array(total).fill(1);
  let finished = false;
  let retryRound = false;

  const body = h('div', { class: 'mc-body' });
  const live = liveRegion();
  const figure = config.figure ? h('div', { class: `mc-figure${config.figure.size === 'small' ? ' is-small' : ''}` }) : null;
  let drawing = null;
  root.replaceChildren(h(
    'div',
    { class: 'card' },
    exerciseHeader(config),
    figure ? h('div', { class: `mc-layout${config.figure.size === 'small' ? ' has-small-figure' : ''}` }, figure, body) : body,
    live,
  ));
  if (figure) {
    loadInlineSvg(new URL(config.figure.image, baseUrl), uniqueId('mc')).then((svgEl) => {
      svgEl.classList.add('hl-svg');
      svgEl.setAttribute('role', 'img');
      if (config.figure.alt) svgEl.setAttribute('aria-label', config.figure.alt);
      if (config.figure.state) svgEl.dataset.state = config.figure.state;
      drawing = svgEl;
      figure.replaceChildren(svgEl);
      highlight();
    });
  }

  // Marks the SVG elements named in the current question's "highlight" list.
  function highlight() {
    if (!drawing) return;
    const ids = finished ? [] : (questions[current].highlight ?? []);
    drawing.querySelectorAll('.hl-target').forEach((el) => el.classList.remove('hl-target', 'is-active'));
    for (const id of ids) {
      drawing.querySelectorAll(`[data-source-id="${CSS.escape(id)}"]`).forEach((el) => el.classList.add('hl-target', 'is-active'));
    }
    drawing.classList.toggle('has-active', ids.length > 0);
  }

  const isCorrect = (i) => answers[i] === questions[i].correct;
  const correctCount = () => answers.filter((_, i) => isCorrect(i)).length;
  // Done: answered (quiz) or the right option found / revealed (learning).
  const isDone = (i) => (learning ? tried[i].has(questions[i].correct) || revealed[i] : answers[i] !== null);
  const answeredCount = () => questions.filter((_, i) => isDone(i)).length;
  const masteredCount = () => questions.filter((q, i) => tried[i].has(q.correct) && !revealed[i]).length;

  function choose(index) {
    if (finished || isDone(current)) return;
    if (learning && tried[current].has(index)) return;
    tried[current].add(index);
    if (answers[current] === null) answers[current] = index;
    const q = questions[current];
    const right = index === q.correct;
    if (learning && !right) {
      live.textContent = `${text.wrong} ${q.optionFeedback?.[index] ?? ''} ${text.tryAgain}`;
      render('.mc-option:not(:disabled)');
      return;
    }
    live.textContent = `${right ? text.correct : text.wrong} ${q.explanation ?? ''}`;
    render('[data-focus="next"]');
  }

  function reveal() {
    revealed[current] = true;
    const q = questions[current];
    live.textContent = `${text.shownAnswer} ${q.options[q.correct]}. ${q.explanation ?? ''}`;
    render('[data-focus="next"]');
  }

  function go(delta) {
    const target = current + delta;
    if (delta > 0 && !isDone(current)) return;
    if (target < 0) return;
    if (target >= total) {
      finished = true;
      live.textContent = '';
      render('[data-focus="result"]');
      if (!retryRound) reportResult(body, correctCount(), total);
      return;
    }
    current = target;
    live.textContent = '';
    render('[data-focus="question"]');
  }

  function startRound(list, isRetry) {
    questions = order(list);
    total = questions.length;
    current = 0;
    answers = new Array(total).fill(null);
    tried = questions.map(() => new Set());
    revealed = new Array(total).fill(false);
    hinted = new Array(total).fill(false);
    clueCount = new Array(total).fill(1);
    finished = false;
    retryRound = isRetry;
    live.textContent = '';
    render('[data-focus="question"]');
  }

  function restart() {
    startRound(config.questions, false);
  }

  // Questions missed at the first attempt, back in their original (unshuffled) form.
  function retryWrong() {
    const missed = new Set(questions.filter((_, i) => !isCorrect(i)).map((q) => q.question));
    startRound(config.questions.filter((q) => missed.has(q.question)), true);
  }

  function render(focusSelector) {
    body.replaceChildren(finished ? resultView() : questionView());
    highlight();
    if (focusSelector) body.querySelector(focusSelector)?.focus({ preventScroll: true });
  }

  function questionView() {
    const q = questions[current];
    const answer = answers[current];
    const answered = isDone(current);
    const isLast = current === total - 1;
    const done = answeredCount();
    const lastTry = [...tried[current]].pop();

    const options = q.options.map((option, i) => {
      let state = '';
      let mark = null;
      const crossed = learning && tried[current].has(i) && i !== q.correct;
      if (answered) {
        if (i === q.correct) {
          state = 'is-correct';
          mark = '✓';
        } else if (learning ? crossed : i === answer) {
          state = 'is-wrong';
          mark = '✗';
        } else {
          state = 'is-dim';
        }
      } else if (crossed) {
        state = 'is-wrong';
        mark = '✗';
      }
      return h(
        'button',
        { type: 'button', class: `mc-option ${state}`, disabled: answered || crossed, onclick: () => choose(i) },
        h('span', { class: 'mc-letter', 'aria-hidden': 'true' }, LETTERS[i]),
        h('span', { class: 'visually-hidden' }, `${LETTERS[i]}: `),
        h('span', { class: 'mc-text' }, option),
        mark ? h('span', { class: 'mc-mark', 'aria-hidden': 'true' }, mark) : null,
      );
    });

    let feedback = null;
    if (answered && learning) {
      const found = tried[current].has(q.correct) && !revealed[current];
      feedback = h(
        'div',
        { class: `mc-feedback ${found ? 'is-correct' : 'is-wrong'}` },
        h('strong', {}, found ? text.correct : `${text.shownAnswer} ${q.options[q.correct]}.`),
        q.explanation ? ` ${q.explanation}` : null,
      );
    } else if (answered) {
      feedback = h(
        'div',
        { class: `mc-feedback ${isCorrect(current) ? 'is-correct' : 'is-wrong'}` },
        h('strong', {}, isCorrect(current) ? text.correct : text.wrong),
        q.explanation ? ` ${q.explanation}` : null,
        !isCorrect(current) && q.optionFeedback?.[answer] ? h('span', { class: 'mc-option-feedback' }, ` ${q.optionFeedback[answer]}`) : null,
      );
    } else if (learning && tried[current].size) {
      feedback = h(
        'div',
        { class: 'mc-feedback is-wrong' },
        h('strong', {}, text.wrong),
        q.optionFeedback?.[lastTry] ? ` ${q.optionFeedback[lastTry]}` : null,
        ` ${text.tryAgain}`,
      );
    }
    const hintBox = config.hints && q.hint && !answered
      ? h('div', { class: 'mc-hint-box' },
        h('button', {
          type: 'button', class: 'btn btn-secondary mc-hint-btn', 'aria-expanded': String(hinted[current]),
          onclick: () => { hinted[current] = !hinted[current]; render('.mc-hint-btn'); },
        }, text.hint),
        hinted[current] ? h('p', { class: 'mc-hint-text' }, q.hint) : null)
      : null;
    const shownClues = q.clues ? (answered ? q.clues.length : clueCount[current]) : 0;
    const clueBox = q.clues
      ? h('div', { class: 'mc-clues' },
        h('ol', { class: 'mc-clue-list', 'aria-label': text.clues }, q.clues.slice(0, shownClues).map((c) => h('li', {}, c))),
        shownClues < q.clues.length
          ? h('button', {
            type: 'button', class: 'btn btn-secondary mc-next-clue',
            onclick: () => { clueCount[current] += 1; live.textContent = q.clues[clueCount[current] - 1]; render('.mc-next-clue, .mc-option'); },
          }, `${text.nextClue} (${shownClues + 1}/${q.clues.length})`)
          : null)
      : null;
    const revealButton = learning && !answered && tried[current].size
      ? h('button', { type: 'button', class: 'btn btn-secondary mc-reveal', onclick: reveal }, text.showAnswer)
      : null;

    return h(
      'div',
      { class: 'mc-question-view' },
      h(
        'div',
        { class: 'mc-top' },
        h('span', {}, format(text.progress, { current: current + 1, total })),
        h('span', { class: 'mc-count' }, format(text.correctCount, { count: correctCount() })),
      ),
      h(
        'div',
        {
          class: 'progress',
          role: 'progressbar',
          'aria-label': text.progressLabel,
          'aria-valuemin': 0,
          'aria-valuemax': total,
          'aria-valuenow': done,
        },
        h('div', { class: 'progress-fill', style: `width: ${(done / total) * 100}%` }),
      ),
      q.image ? h('img', { class: 'mc-qimage', src: new URL(q.image.src, baseUrl).href, alt: q.image.alt ?? '' }) : null,
      h('h2', { class: 'mc-question', tabindex: '-1', 'data-focus': 'question' }, q.question),
      clueBox,
      hintBox,
      h('div', { class: 'mc-options', role: 'group', 'aria-label': q.question }, options),
      feedback,
      revealButton ? h('div', { class: 'actions mc-reveal-row' }, revealButton) : null,
      h(
        'div',
        { class: 'mc-nav' },
        h('button', { type: 'button', class: 'btn btn-secondary', disabled: current === 0, onclick: () => go(-1) },
          `← ${text.previous}`),
        h('button', {
          type: 'button',
          class: 'btn btn-primary',
          disabled: !answered,
          'data-focus': 'next',
          onclick: () => go(1),
        }, isLast ? text.finish : `${text.next} →`),
      ),
      h('p', { class: 'mc-hint' }, text.shortcutHint),
    );
  }

  function resultView() {
    const score = correctCount();
    const percent = Math.round((score / total) * 100);
    const message = resultMessage(config.results ?? DEFAULT_RESULTS, score, total);

    const mistakes = questions
      .map((q, i) => ({ q, i }))
      .filter(({ i }) => !isCorrect(i))
      .map(({ q, i }) => h(
        'li',
        {},
        h('p', { class: 'mc-review-q' }, `${i + 1}. ${q.question}`),
        h('p', {}, `${text.correctAnswer} ${LETTERS[q.correct]}. ${q.options[q.correct]}`),
        q.explanation ? h('p', { class: 'muted' }, q.explanation) : null,
      ));

    return h(
      'div',
      { class: 'mc-result' },
      h('h2', { tabindex: '-1', 'data-focus': 'result' }, retryRound ? text.retryTitle : text.resultTitle),
      h('p', { class: 'mc-score' }, `${score}/${total}`),
      learning ? h('p', { class: 'mc-first' }, format(text.firstAttempt, { score, total })) : null,
      learning ? h('p', { class: 'mc-mastered' }, format(text.mastered, { count: masteredCount(), total })) : null,
      h('p', { class: 'mc-percent' }, format(text.percent, { percent })),
      h('p', { class: 'mc-message' }, retryRound && !mistakes.length ? text.retryDone : message),
      mistakes.length
        ? h('div', { class: 'mc-review' }, h('h3', {}, text.reviewTitle), h('ol', {}, mistakes))
        : null,
      h('div', { class: 'actions mc-result-actions' },
        (config.retryWrong || learning) && mistakes.length
          ? h('button', { type: 'button', class: 'btn btn-primary mc-retry', onclick: retryWrong }, text.retryWrong)
          : null,
        h('button', { type: 'button', class: `btn ${(config.retryWrong || learning) && mistakes.length ? 'btn-secondary' : 'btn-primary'} mc-restart`, onclick: restart }, text.restart)),
    );
  }

  // Keyboard shortcuts: letters/digits answer, arrows navigate. Only when focus is in this
  // quiz (or nowhere), so the quiz can share a page with other interactive parts.
  document.addEventListener('keydown', (event) => {
    if (finished || event.altKey || event.ctrlKey || event.metaKey) return;
    if (root.closest('[hidden]')) return; // e.g. a quiz in a tab that is not shown
    const active = document.activeElement;
    if (active && active !== document.body && !root.contains(active)) return;
    if (event.target.closest?.('input, select, textarea')) return;
    const key = event.key.toUpperCase();
    const letterIndex = LETTERS.indexOf(key);
    const digitIndex = /^[1-9]$/.test(key) ? Number(key) - 1 : -1;
    const index = letterIndex >= 0 ? letterIndex : digitIndex;
    if (index >= 0 && index < questions[current].options.length) {
      choose(index);
    } else if (event.key === 'ArrowRight') {
      go(1);
    } else if (event.key === 'ArrowLeft') {
      go(-1);
    }
  });

  render();
}
