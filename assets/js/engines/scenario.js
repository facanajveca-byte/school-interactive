// Scenario: a situation changes an inline SVG drawing and a qualitative indicator
// ("Nizak / Uobičajen / Povišen", never numbers), then a question asks what happens next.
// Only the correct answer plays the result; a wrong answer explains why and may be retried.
//
// config: {
//   image, alt,
//   indicator: { label, levels: ["Nizak", "Uobičajen", "Povišen"] },
//   start: { state, level, text },                       // what is shown before any scenario
//   scenarios: [{
//     id, button,                                        // e.g. "Pojeo/la si obrok"
//     state, level, text,                                // the situation
//     question, options: [{ label, correct?, feedback? }],
//     result: { state, level, text }                     // shown after the correct answer
//   }],
//   cards?: [{ title?, text, list?, tone? }],            // e.g. a memory aid
//   text?: { … }
// }
// The drawing gets data-state="<state>" (its own CSS animates each state) and
// data-level="<indicator level index>".
import { h, assert, exerciseHeader, liveRegion, uniqueId } from '../lib/dom.js';
import { loadInlineSvg } from '../lib/svg-inline.js';

const DEFAULT_TEXT = {
  scenarios: 'Izaberi situaciju',
  restart: 'Vrati na početak',
  loading: 'Učitavanje slike…',
  tryAgain: 'Pokušaj ponovo.',
  correct: 'Tačno!',
  done: '✓',
};

function validate(config) {
  assert(config.image, 'image is required');
  assert(config.indicator && Array.isArray(config.indicator.levels) && config.indicator.levels.length > 1, 'indicator needs levels');
  assert(Array.isArray(config.scenarios) && config.scenarios.length > 0, 'scenarios must be a non-empty array');
  for (const s of config.scenarios) {
    assert(s.id && s.button && s.question && s.result, `scenario "${s.id}" needs id, button, question and result`);
    assert(Array.isArray(s.options) && s.options.filter((o) => o.correct).length === 1, `scenario "${s.id}" needs exactly one correct option`);
  }
}

export async function mount(root, config, { baseUrl } = {}) {
  validate(config);
  const text = { ...DEFAULT_TEXT, ...config.text };
  const { indicator } = config;
  let drawing = null;
  let current = { state: config.start?.state ?? 'start', level: config.start?.level ?? 1 };

  const figure = h('div', { class: 'cd-figure' }, h('p', { class: 'muted' }, text.loading));
  const value = h('span', { class: 'cd-value' });
  const meter = h('span', { class: 'cd-meter', 'aria-hidden': 'true' }, indicator.levels.map(() => h('span', { class: 'cd-seg' })));
  const indicatorEl = h('div', { class: 'cd-indicator' }, h('span', { class: 'cd-ind-label' }, indicator.label), meter, value);
  const info = h('p', { class: 'cd-explain sc-text' });
  const questionBox = h('div', { class: 'sc-question' });
  const live = liveRegion();

  const scenarioButtons = config.scenarios.map((s) => h('button', {
    type: 'button', class: 'btn btn-secondary sc-scenario', 'aria-pressed': 'false', onclick: () => play(s),
  }, s.button));
  const restartButton = h('button', { type: 'button', class: 'btn btn-secondary', onclick: restart }, text.restart);

  const cards = (config.cards ?? []).map((card) => h(
    'section',
    { class: `xp-card ${card.tone ? `is-${card.tone}` : ''}` },
    card.title ? h('h3', {}, card.title) : null,
    (Array.isArray(card.text) ? card.text : [card.text]).filter(Boolean).map((t) => h('p', {}, t)),
    card.list ? h('ul', {}, card.list.map((item) => h('li', {}, item))) : null,
  ));

  root.replaceChildren(h('div', { class: 'card' },
    exerciseHeader(config),
    h('div', { class: 'cd-layout' },
      figure,
      h('div', { class: 'cd-side' },
        h('div', { class: 'sc-buttons', role: 'group', 'aria-label': text.scenarios }, scenarioButtons, restartButton),
        h('div', { class: 'cd-indicators' }, indicatorEl),
        info,
        questionBox)),
    cards.length ? h('div', { class: 'xp-cards' }, cards) : null,
    live));

  function show({ state, level, text: message }, announce = true) {
    current = { state, level };
    value.textContent = indicator.levels[level];
    meter.querySelectorAll('.cd-seg').forEach((seg, i) => seg.classList.toggle('is-on', i <= level));
    indicatorEl.dataset.level = String(level);
    info.textContent = message ?? '';
    if (drawing) {
      drawing.dataset.state = state;
      drawing.dataset.level = String(level);
    }
    if (announce) live.textContent = `${indicator.label}: ${indicator.levels[level]}. ${message ?? ''}`;
  }

  function play(scenario) {
    scenarioButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(config.scenarios[i] === scenario)));
    show(scenario);
    const feedback = h('div', { class: 'pq-feedback', hidden: true, 'aria-live': 'polite' });
    const qid = uniqueId('sc');
    const optionButtons = scenario.options.map((option) => h('button', {
      type: 'button',
      class: 'btn btn-secondary sc-option',
      onclick: (event) => answer(option, event.currentTarget),
    }, option.label));

    function answer(option, button) {
      feedback.hidden = false;
      if (option.correct) {
        optionButtons.forEach((b) => { b.disabled = true; });
        button.classList.add('is-correct');
        feedback.className = 'pq-feedback is-correct';
        feedback.replaceChildren(h('strong', {}, `${text.correct} `), scenario.result.text ?? '');
        show(scenario.result, false);
        live.textContent = `${text.correct} ${scenario.result.text ?? ''}`;
        const index = config.scenarios.indexOf(scenario);
        scenarioButtons[index].classList.add('is-done');
      } else {
        button.disabled = true;
        button.classList.add('is-wrong');
        feedback.className = 'pq-feedback is-wrong';
        feedback.replaceChildren(h('strong', {}, `${text.tryAgain} `), option.feedback ?? '');
      }
    }

    questionBox.replaceChildren(
      h('p', { class: 'sc-q', id: qid }, scenario.question),
      h('div', { class: 'sc-options', role: 'group', 'aria-labelledby': qid }, optionButtons),
      feedback,
    );
  }

  function restart() {
    scenarioButtons.forEach((b) => b.setAttribute('aria-pressed', 'false'));
    questionBox.replaceChildren();
    show({ state: config.start?.state ?? 'start', level: config.start?.level ?? 1, text: config.start?.text });
  }

  show({ ...current, text: config.start?.text }, false);
  const svgEl = await loadInlineSvg(new URL(config.image, baseUrl), uniqueId('sc'));
  svgEl.classList.add('cd-svg');
  svgEl.setAttribute('role', 'img');
  if (config.alt) svgEl.setAttribute('aria-label', config.alt);
  drawing = svgEl;
  drawing.dataset.state = current.state;
  drawing.dataset.level = String(current.level);
  figure.replaceChildren(svgEl);
}
