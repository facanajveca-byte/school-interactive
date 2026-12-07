// Configurator ("Izgradi …"): the student builds a drawing by choosing one option for every feature
// (arches, walls, height …) to reach a goal (e.g. a Romanesque church). Every choice changes the
// inline SVG at once: the drawing gets data-<feature id>="<option id>", and CSS inside the drawing
// decides what is shown. "Proveri odgovor" marks every feature; a wrong choice is explained and the
// student changes only that one – nothing is reset. Every goal's first check is counted; the result
// is reported once every goal has been checked.
//
// config: {
//   image, alt,
//   goals: [{ id, label, style, success }],                       // style: which option.style is right
//   features: [{ id, label, need?: { <style>: "what to choose" },
//                options: [{ id, label, style, why }] }],          // why: what this option belongs to
//   initial?: { <feature id>: <option id> },                       // otherwise the first option
//   text?: { … }
// }

import { h, assert, format, exerciseHeader, liveRegion, uniqueId } from '../lib/dom.js';
import { loadInlineSvg } from '../lib/svg-inline.js';
import { reportResult } from '../lib/progress.js';

const DEFAULT_TEXT = {
  goal: 'Zadatak',
  instruction: 'Izaberi po jednu mogućnost za svaki deo. Crtež se menja odmah.',
  check: 'Proveri odgovor',
  showSolution: 'Prikaži rešenje',
  restart: 'Započni ponovo',
  correct: 'Tačno!',
  wrong: 'Pokušaj ponovo.',
  someWrong: 'Tačno: {right}/{total}. Promeni samo delove označene crvenom bojom – ostalo je dobro.',
  firstTry: 'Iz prvog pokušaja: {score}/{total}',
  solutionShown: 'Rešenje je prikazano.',
  loading: 'Učitavanje slike…',
};

function validate(config) {
  assert(config.image, 'image is required');
  assert(Array.isArray(config.goals) && config.goals.length > 0, 'goals must be a non-empty array');
  assert(Array.isArray(config.features) && config.features.length > 0, 'features must be a non-empty array');
  for (const f of config.features) {
    assert(f.id && f.label && f.options?.length > 1, `feature "${f.id}" needs id, label and options`);
    for (const g of config.goals) assert(f.options.some((o) => o.style === g.style), `feature "${f.id}" has no option for "${g.style}"`);
  }
}

export async function mount(root, config, { baseUrl } = {}) {
  validate(config);
  const text = { ...DEFAULT_TEXT, ...config.text };
  const features = config.features;
  const initial = () => Object.fromEntries(features.map((f) => [f.id, config.initial?.[f.id] ?? f.options[0].id]));
  let choice = initial();
  let goal = config.goals[0];
  let marks = null;            // { featureId: true|false } after a check, until that feature changes
  let solved = false;
  let revealed = false;
  const first = new Map();     // goal id → first-check score
  let drawing = null;

  const figure = h('div', { class: 'cf-figure' }, h('p', { class: 'muted' }, text.loading));
  const goalsEl = h('div', { class: 'segmented cf-goals', role: 'group', 'aria-label': text.goal });
  const featuresEl = h('div', { class: 'cf-features' });
  const feedback = h('div', { class: 'cf-feedback' });
  const actions = h('div', { class: 'actions' });
  const live = liveRegion();
  root.replaceChildren(h('div', { class: 'card' }, exerciseHeader(config), goalsEl,
    h('div', { class: 'cf-layout' }, figure,
      h('div', { class: 'cf-side' }, h('p', { class: 'muted cf-instruction' }, text.instruction), featuresEl, feedback, actions)),
    live));

  const option = (f) => f.options.find((o) => o.id === choice[f.id]);
  const isRight = (f) => option(f).style === goal.style;

  function apply() {
    if (!drawing) return;
    for (const f of features) drawing.setAttribute(`data-${f.id}`, choice[f.id]);
  }

  function choose(f, id) {
    if (choice[f.id] === id) return;
    choice[f.id] = id;
    solved = false;
    revealed = false;
    if (marks) delete marks[f.id];
    apply();
    render();
  }

  function check() {
    marks = Object.fromEntries(features.map((f) => [f.id, isRight(f)]));
    const right = Object.values(marks).filter(Boolean).length;
    if (!first.has(goal.id)) {
      first.set(goal.id, right);
      if (config.goals.every((g) => first.has(g.id))) {
        reportResult(root.querySelector('.cf-side'), [...first.values()].reduce((a, b) => a + b, 0), features.length * config.goals.length);
      }
    }
    solved = right === features.length;
    render();
    live.textContent = feedback.textContent;
  }

  function reveal() {
    for (const f of features) choice[f.id] = f.options.find((o) => o.style === goal.style).id;
    marks = null;
    solved = false;
    revealed = true;
    apply();
    render();
    live.textContent = text.solutionShown;
  }

  function setGoal(g) {
    goal = g;
    marks = null;
    solved = false;
    revealed = false;
    render();
  }

  function restart() {
    choice = initial();
    marks = null;
    solved = false;
    revealed = false;
    apply();
    render();
  }

  function render() {
    goalsEl.replaceChildren(...config.goals.map((g) => h('button', {
      type: 'button', class: 'seg', 'aria-pressed': g === goal ? 'true' : 'false',
      'data-goal': g.id, onclick: () => setGoal(g) }, g.label)));
    featuresEl.replaceChildren(...features.map((f) => {
      const mark = marks?.[f.id];
      const o = option(f);
      return h('fieldset', { class: `cf-feature${mark === true ? ' is-correct' : ''}${mark === false ? ' is-wrong' : ''}`, 'data-feature': f.id },
        h('legend', {}, f.label),
        h('div', { class: 'cf-options' }, ...f.options.map((opt) => h('button', {
          type: 'button', class: `cf-option${opt.id === choice[f.id] ? ' is-active' : ''}`, 'data-option': opt.id,
          'aria-pressed': opt.id === choice[f.id] ? 'true' : 'false', onclick: () => choose(f, opt.id) }, opt.label))),
        mark === false ? h('p', { class: 'cf-note' }, `✗ ${o.why ?? ''} ${f.need?.[goal.style] ?? ''}`.trim()) : null,
        mark === true ? h('p', { class: 'cf-note is-correct' }, `✓ ${o.why ?? ''}`) : null);
    }));
    const right = marks ? Object.values(marks).filter(Boolean).length : 0;
    const firstScore = first.has(goal.id) ? h('p', { class: 'muted' }, format(text.firstTry, { score: first.get(goal.id), total: features.length })) : null;
    if (revealed) {
      feedback.replaceChildren(h('div', { class: 'pq-feedback is-revealed' }, `${text.solutionShown} ${goal.success ?? ''}`));
    } else if (solved) {
      feedback.replaceChildren(h('div', { class: 'pq-feedback is-correct' }, h('strong', {}, text.correct), ` ${goal.success ?? ''}`), firstScore);
    } else if (marks) {
      feedback.replaceChildren(h('div', { class: 'pq-feedback is-wrong' }, h('strong', {}, text.wrong), ' ',
        format(text.someWrong, { right, total: features.length })), firstScore);
    } else {
      feedback.replaceChildren();
    }
    actions.replaceChildren(
      h('button', { type: 'button', class: 'btn btn-primary', onclick: check }, text.check),
      h('button', { type: 'button', class: 'btn btn-secondary', onclick: reveal }, text.showSolution),
      h('button', { type: 'button', class: 'btn btn-secondary', onclick: restart }, text.restart));
  }

  render();
  const svgEl = await loadInlineSvg(new URL(config.image, baseUrl), uniqueId('cf'));
  svgEl.classList.add('cf-svg');
  svgEl.setAttribute('role', 'img');
  if (config.alt) svgEl.setAttribute('aria-label', config.alt);
  drawing = svgEl;
  figure.replaceChildren(svgEl);
  apply();
}
