// Measurement: a small real-life experiment. Instructions, a countdown timer, one number input per
// situation, a computed result (value × multiplier) and a bar chart of the results.
// Nothing is judged: the results are only shown and compared with each other.
//
// config: {
//   steps: ["instruction", …], notes?: [{ title?, text, tone? }],
//   timer: { seconds: 15, prepare: 3 },
//   multiplier: 4, min: 1, max: 80,
//   situations: [{ id, label, note? }],
//   text?: { inputLabel, result: "{count} × 4 = {value} …", … }
// }

import { h, assert, format, exerciseHeader, liveRegion, uniqueId } from '../lib/dom.js';

const DEFAULT_TEXT = {
  stepsTitle: 'Kako se meri',
  timerTitle: 'Tajmer',
  start: 'Pokreni tajmer ({seconds} s)',
  cancel: 'Prekini',
  prepare: 'Spremi se… {count}',
  counting: 'Broji!',
  done: 'Stop! Upiši broj koji si izbrojala.',
  idle: 'Pritisni dugme kada budeš spremna.',
  sound: 'Zvučni signal na početku i na kraju',
  resultsTitle: 'Merenja',
  inputLabel: 'Broj za {seconds} sekundi',
  result: '{count} × {multiplier} = {value}',
  invalid: 'Upiši ceo broj od {min} do {max}.',
  chartTitle: 'Grafikon',
  notMeasured: 'nije izmereno',
  restart: 'Započni ispočetka',
  unit: '',
};

function validate(config) {
  assert(Array.isArray(config.situations) && config.situations.length > 0, 'situations must be a non-empty array');
  assert(Number.isFinite(config.multiplier) && config.multiplier > 0, 'multiplier must be a positive number');
}

export function mount(root, config) {
  validate(config);
  const text = { ...DEFAULT_TEXT, ...config.text };
  const seconds = config.timer?.seconds ?? 15;
  const prepareSeconds = config.timer?.prepare ?? 3;
  const min = config.min ?? 1;
  const max = config.max ?? 1000;
  const values = new Map(); // situation id -> computed value
  const uid = uniqueId('ms');
  const live = liveRegion();

  // ------------------------------------------------------------ timer
  const display = h('div', { class: 'ms-time', 'aria-hidden': 'true' }, String(seconds));
  const status = h('p', { class: 'ms-status', 'aria-live': 'assertive' }, text.idle);
  const soundBox = h('input', { type: 'checkbox', id: `${uid}-sound`, checked: true });
  const startButton = h('button', { type: 'button', class: 'btn btn-primary', onclick: startTimer }, format(text.start, { seconds }));
  const cancelButton = h('button', { type: 'button', class: 'btn btn-secondary', hidden: true, onclick: () => stopTimer(false) }, text.cancel);
  const timerBox = h('section', { class: 'ms-timer' },
    h('h3', {}, text.timerTitle),
    display,
    status,
    h('div', { class: 'actions' }, startButton, cancelButton),
    h('label', { class: 'ms-sound', for: `${uid}-sound` }, soundBox, ` ${text.sound}`));

  let timer = null;
  let audio = null;

  function beep(frequency, length) {
    if (!soundBox.checked) return;
    try {
      audio ??= new (window.AudioContext || window.webkitAudioContext)();
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.frequency.value = frequency;
      gain.gain.value = 0.15;
      osc.connect(gain).connect(audio.destination);
      osc.start();
      osc.stop(audio.currentTime + length);
    } catch { /* no audio available: the visual timer is enough */ }
  }

  function startTimer() {
    stopTimer(false);
    let phase = 'prepare';
    let left = prepareSeconds;
    startButton.hidden = true;
    cancelButton.hidden = false;
    timerBox.classList.add('is-running');
    const tick = () => {
      if (phase === 'prepare') {
        if (left > 0) {
          display.textContent = String(seconds);
          status.textContent = format(text.prepare, { count: left });
          left -= 1;
          return;
        }
        phase = 'count';
        left = seconds;
        beep(880, 0.25);
        timerBox.classList.add('is-counting');
      }
      display.textContent = String(left);
      status.textContent = text.counting;
      if (left === 0) {
        stopTimer(true);
        return;
      }
      left -= 1;
    };
    tick();
    timer = setInterval(tick, 1000);
  }

  function stopTimer(finished) {
    clearInterval(timer);
    timer = null;
    startButton.hidden = false;
    cancelButton.hidden = true;
    timerBox.classList.remove('is-running', 'is-counting');
    if (finished) {
      beep(660, 0.5);
      display.textContent = '0';
      status.textContent = text.done;
    } else {
      display.textContent = String(seconds);
      status.textContent = text.idle;
    }
  }

  // ------------------------------------------------------------ inputs and results
  const rows = config.situations.map((situation) => {
    const id = `${uid}-${situation.id}`;
    const input = h('input', {
      id, type: 'number', inputmode: 'numeric', min, max, step: 1, class: 'ms-input',
      oninput: () => update(situation, input, output),
    });
    const output = h('p', { class: 'ms-output', 'aria-live': 'polite' });
    return {
      situation, input, output,
      element: h('div', { class: 'ms-row' },
        h('div', { class: 'ms-row-head' },
          h('h4', {}, situation.label),
          situation.note ? h('p', { class: 'muted' }, situation.note) : null),
        h('label', { for: id, class: 'ms-input-label' }, format(text.inputLabel, { seconds })),
        input,
        output),
    };
  });

  const chart = h('div', { class: 'ms-chart' });
  const restartButton = h('button', { type: 'button', class: 'btn btn-secondary', onclick: restart }, text.restart);

  function update(situation, input, output) {
    const raw = input.value.trim();
    output.classList.remove('is-invalid');
    if (raw === '') {
      values.delete(situation.id);
      output.textContent = '';
    } else {
      const count = Number(raw);
      if (!Number.isInteger(count) || count < min || count > max) {
        values.delete(situation.id);
        output.textContent = format(text.invalid, { min, max });
        output.classList.add('is-invalid');
      } else {
        const value = count * config.multiplier;
        values.set(situation.id, value);
        output.textContent = format(text.result, { count, multiplier: config.multiplier, value });
      }
    }
    drawChart();
  }

  function drawChart() {
    const top = Math.max(...values.values(), 1);
    chart.replaceChildren(...config.situations.map((situation) => {
      const value = values.get(situation.id);
      return h('div', { class: 'ms-bar-row' },
        h('span', { class: 'ms-bar-label' }, situation.short ?? situation.label),
        h('span', { class: 'ms-bar-track' },
          value === undefined
            ? h('span', { class: 'ms-bar-empty' }, text.notMeasured)
            : h('span', { class: 'ms-bar', style: `width: ${Math.max(8, (value / top) * 100)}%` },
              h('span', { class: 'ms-bar-value' }, `${value}${text.unit ? ` ${text.unit}` : ''}`))));
    }));
  }

  function restart() {
    stopTimer(false);
    for (const row of rows) {
      row.input.value = '';
      row.output.textContent = '';
      row.output.classList.remove('is-invalid');
    }
    values.clear();
    drawChart();
    live.textContent = '';
  }

  const notes = (config.notes ?? []).map((note) => h('section', { class: `xp-card ${note.tone ? `is-${note.tone}` : ''}` },
    note.title ? h('h3', {}, note.title) : null,
    h('p', {}, note.text)));

  root.replaceChildren(h(
    'div',
    { class: 'card' },
    exerciseHeader(config),
    h('div', { class: 'ms-top' },
      config.steps?.length
        ? h('section', { class: 'ms-steps' }, h('h3', {}, text.stepsTitle), h('ol', {}, config.steps.map((s) => h('li', {}, s))))
        : null,
      timerBox),
    notes.length ? h('div', { class: 'xp-cards' }, notes) : null,
    h('h3', { class: 'ms-heading' }, text.resultsTitle),
    h('div', { class: 'ms-rows' }, rows.map((r) => r.element)),
    h('h3', { class: 'ms-heading' }, text.chartTitle),
    chart,
    h('div', { class: 'actions' }, restartButton),
    live,
  ));
  drawChart();
}
