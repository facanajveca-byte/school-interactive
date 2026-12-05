// Picture quiz ("Pronađi na slici"): the student answers each question by clicking or tapping a
// part of an inline SVG drawing (or tabbing to it and pressing Enter / Space).
// A wrong pick explains what was picked; the student may try again until it is right. The score
// counts questions answered correctly on the first try; "Prikaži rešenje" never counts as correct.
//
// config: {
//   image, alt, state?,                 // state → data-state on the drawing (e.g. hide labels)
//   viewBox?: "x y w h",              // crop the drawing (e.g. leave out the label margins)
//   hotspots: [{ id, target: "svg-id" | ["ids"], label }],   // label: what the part is called
//   questions: [{ question, answer: "hotspot id", accept?: ["other ids"], explanation, hint? }],
//   keepFound?: true,                   // found parts stay marked (follow a path step by step)
//   stepOnCorrect?: true,               // after a correct pick the drawing gets data-step="<answer>"
//   shuffle?: true,                     // question order
//   text?: { … }
// }

import { h, assert, format, exerciseHeader, liveRegion, shuffle, uniqueId } from '../lib/dom.js';
import { loadInlineSvg } from '../lib/svg-inline.js';
import { reportResult } from '../lib/progress.js';

const DEFAULT_TEXT = {
  progress: 'Pitanje {current} od {total}',
  firstTry: 'Tačno iz prvog pokušaja: {count}',
  instruction: 'Klikni ili dodirni odgovarajući deo slike.',
  correct: 'Tačno!',
  wrong: 'Nije tačno.',
  picked: 'Izabrala si: {label}.',
  tryAgain: 'Pokušaj ponovo.',
  showSolution: 'Prikaži rešenje',
  solution: 'Tačan odgovor je označen na slici: {label}.',
  next: 'Sledeće pitanje',
  finish: 'Završi',
  restart: 'Ponovi vežbu',
  resultTitle: 'Rezultat',
  score: 'Tačno iz prvog pokušaja: {score}/{total}',
  allCorrect: 'Odlično! Sve si pronašla iz prvog pokušaja.',
  someWrong: 'Pogledaj još jednom pitanja ispod.',
  reviewTitle: 'Pitanja za ponavljanje',
  partLabel: 'Deo slike {number}',
  loading: 'Učitavanje slike…',
};

function validate(config) {
  assert(config.image, 'image is required');
  assert(Array.isArray(config.hotspots) && config.hotspots.length > 1, 'hotspots must have at least 2 entries');
  const ids = new Set(config.hotspots.map((s) => s.id));
  assert(Array.isArray(config.questions) && config.questions.length > 0, 'questions must be a non-empty array');
  for (const q of config.questions) {
    assert(q.question && ids.has(q.answer), `question "${q.question}" needs an answer from hotspots`);
    for (const id of q.accept ?? []) assert(ids.has(id), `unknown accepted hotspot "${id}"`);
  }
}

export async function mount(root, config, { baseUrl } = {}) {
  validate(config);
  const text = { ...DEFAULT_TEXT, ...config.text };
  const spotById = new Map(config.hotspots.map((s) => [s.id, s]));
  let questions = [];
  let index = 0;
  let results = []; // per question: { attempts, firstTry, revealed, solved }
  let drawing = null;
  let elementsBySpot = new Map();

  const figure = h('div', { class: 'pq-figure' }, h('p', { class: 'muted' }, text.loading));
  const side = h('div', { class: 'pq-side' });
  const live = liveRegion();
  root.replaceChildren(h('div', { class: 'card' }, exerciseHeader(config), h('div', { class: 'pq-layout' }, figure, side), live));

  const current = () => questions[index];
  const isRight = (q, id) => id === q.answer || (q.accept ?? []).includes(id);
  const firstTryCount = () => results.filter((r) => r.firstTry).length;

  function mark(spotId, cls) {
    for (const el of elementsBySpot.get(spotId) ?? []) el.classList.add(cls);
  }

  function clearMarks(keep) {
    for (const els of elementsBySpot.values()) {
      for (const el of els) {
        el.classList.remove('is-correct', 'is-wrong');
        if (!keep) el.classList.remove('is-found');
      }
    }
  }

  function start() {
    questions = config.shuffle ? shuffle(config.questions) : [...config.questions];
    results = questions.map(() => ({ attempts: 0, firstTry: false, revealed: false, solved: false }));
    index = 0;
    clearMarks(false);
    if (drawing) delete drawing.dataset.step;
    renderQuestion();
  }

  function pick(spotId) {
    const q = current();
    const r = results[index];
    if (!q || r.solved || r.revealed) return;
    r.attempts += 1;
    clearMarks(true);
    if (isRight(q, spotId)) {
      r.solved = true;
      r.firstTry = r.attempts === 1;
      mark(q.answer, 'is-correct');
      if (config.keepFound) mark(q.answer, 'is-found');
      if (config.stepOnCorrect && drawing) drawing.dataset.step = q.answer;
      renderQuestion({ kind: 'correct' });
    } else {
      mark(spotId, 'is-wrong');
      renderQuestion({ kind: 'wrong', picked: spotById.get(spotId)?.label ?? '' });
    }
  }

  function reveal() {
    const q = current();
    results[index].revealed = true;
    clearMarks(true);
    mark(q.answer, 'is-correct');
    if (config.keepFound) mark(q.answer, 'is-found');
    if (config.stepOnCorrect && drawing) drawing.dataset.step = q.answer;
    renderQuestion({ kind: 'revealed' });
  }

  function next() {
    clearMarks(true);
    index += 1;
    if (index >= questions.length) renderResult(); else renderQuestion();
  }

  function renderQuestion(feedback) {
    const q = current();
    const r = results[index];
    const done = r.solved || r.revealed;
    const total = questions.length;

    let feedbackEl = null;
    if (feedback?.kind === 'correct') {
      feedbackEl = h('div', { class: 'pq-feedback is-correct' },
        h('span', { class: 'pq-icon', 'aria-hidden': 'true' }, '✓'), h('strong', {}, text.correct), ` ${q.explanation ?? ''}`);
    } else if (feedback?.kind === 'wrong') {
      feedbackEl = h('div', { class: 'pq-feedback is-wrong' },
        h('span', { class: 'pq-icon', 'aria-hidden': 'true' }, '✗'), h('strong', {}, text.wrong),
        ` ${format(text.picked, { label: feedback.picked })} ${q.hint ?? ''} ${text.tryAgain}`);
    } else if (feedback?.kind === 'revealed') {
      feedbackEl = h('div', { class: 'pq-feedback is-revealed' },
        format(text.solution, { label: spotById.get(q.answer).label }), ` ${q.explanation ?? ''}`);
    }

    side.replaceChildren(...[
      h('div', { class: 'mc-top' },
        h('span', {}, format(text.progress, { current: index + 1, total })),
        h('span', { class: 'mc-count' }, format(text.firstTry, { count: firstTryCount() }))),
      h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': total, 'aria-valuenow': index + (done ? 1 : 0) },
        h('div', { class: 'progress-fill', style: `width: ${((index + (done ? 1 : 0)) / total) * 100}%` })),
      h('h3', { class: 'pq-question', tabindex: '-1' }, q.question),
      h('p', { class: 'muted pq-instruction' }, text.instruction),
      feedbackEl,
      h('div', { class: 'actions' },
        done
          ? h('button', { type: 'button', class: 'btn btn-primary', 'data-focus': 'next', onclick: next },
            index === total - 1 ? text.finish : `${text.next} →`)
          : h('button', { type: 'button', class: 'btn btn-secondary', onclick: reveal }, text.showSolution)),
    ].filter(Boolean));
    if (feedbackEl) live.textContent = feedbackEl.textContent;
    if (done) side.querySelector('[data-focus="next"]').focus({ preventScroll: true });
  }

  function renderResult() {
    const total = questions.length;
    const score = firstTryCount();
    const review = questions
      .map((q, i) => ({ q, r: results[i] }))
      .filter(({ r }) => !r.firstTry)
      .map(({ q }) => h('li', {}, h('p', { class: 'mc-review-q' }, q.question),
        h('p', {}, `${spotById.get(q.answer).label}. ${q.explanation ?? ''}`)));
    const scoreText = format(text.score, { score, total });
    side.replaceChildren(...[
      h('div', { class: `result ${score === total ? 'is-success' : 'is-partial'}` },
        h('h3', {}, text.resultTitle),
        h('p', { class: 'score' }, scoreText),
        h('p', {}, score === total ? text.allCorrect : text.someWrong)),
      review.length ? h('div', { class: 'mc-review' }, h('h3', {}, text.reviewTitle), h('ol', {}, review)) : null,
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn btn-primary', onclick: start }, text.restart)),
    ].filter(Boolean));
    live.textContent = scoreText;
    reportResult(side, score, total);
  }

  const svgEl = await loadInlineSvg(new URL(config.image, baseUrl), uniqueId('pq'));
  svgEl.classList.add('pq-svg');
  svgEl.setAttribute('role', 'group');
  if (config.alt) svgEl.setAttribute('aria-label', config.alt);
  if (config.state) svgEl.dataset.state = config.state;
  if (config.viewBox) svgEl.setAttribute('viewBox', config.viewBox);
  drawing = svgEl;
  figure.replaceChildren(svgEl);

  // Parts are focusable buttons with neutral names, so the name does not give the answer away.
  shuffle(config.hotspots).forEach((spot, i) => {
    const ids = Array.isArray(spot.target) ? spot.target : [spot.target];
    const elements = ids.flatMap((id) => [...svgEl.querySelectorAll(`[data-source-id="${CSS.escape(id)}"]`)]);
    elementsBySpot.set(spot.id, elements);
    elements.forEach((el, k) => {
      el.classList.add('pq-target');
      el.dataset.pq = spot.id;
      if (k === 0) {
        el.setAttribute('tabindex', '0');
        el.setAttribute('role', 'button');
        el.setAttribute('aria-label', format(text.partLabel, { number: i + 1 }));
      }
    });
  });
  svgEl.addEventListener('click', (event) => {
    const el = event.target.closest('[data-pq]');
    if (el) pick(el.dataset.pq);
  });
  svgEl.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const el = event.target.closest?.('[data-pq]');
    if (!el) return;
    event.preventDefault();
    pick(el.dataset.pq);
  });
  // Hovering one member of a pair (e.g. a kidney) shows the whole part.
  svgEl.addEventListener('pointerover', (event) => {
    const id = event.target.closest?.('[data-pq]')?.dataset.pq;
    for (const [spotId, els] of elementsBySpot) for (const el of els) el.classList.toggle('is-hover', spotId === id);
  });
  svgEl.addEventListener('pointerleave', () => {
    for (const els of elementsBySpot.values()) for (const el of els) el.classList.remove('is-hover');
  });

  start();
}
