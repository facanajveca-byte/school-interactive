// In-browser end-to-end tests: every exercise is loaded in an iframe and driven like a user.
// The page title ends as "Tests: PASS n/n" or "Tests: FAIL …" (handy for headless runs).

const BASE = new URL('../', location.href);
const results = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

async function waitFor(fn, timeout = 4000) {
  const start = Date.now();
  for (;;) {
    const value = fn();
    if (value) return value;
    if (Date.now() - start > timeout) throw new Error('timed out waiting for the page');
    await sleep(25);
  }
}

// Exercises save progress under ?store=test, so the tests never touch real progress.
// open() starts from empty progress unless fresh is false (to test reloading).
const TEST_STORE = 'school-interactive.progress.test';

async function open(id, ready = '.card .actions, .card .mc-nav, .card .sim-controls, .card .dg-views, .card .md-tabs', fresh = true) {
  document.querySelector('iframe')?.remove();
  if (fresh) localStorage.removeItem(TEST_STORE);
  const frame = document.createElement('iframe');
  frame.src = new URL(`exercise.html?theme=light&store=test&id=${id}`, BASE).href;
  document.body.append(frame);
  await new Promise((r) => { frame.onload = r; });
  const win = frame.contentWindow;
  const doc = frame.contentDocument;
  // Headless Chrome with a virtual clock produces (almost) no animation frames, so animations
  // are driven by timers during tests. Real browsers behave the same with or without this.
  win.requestAnimationFrame = (cb) => win.setTimeout(() => cb(win.performance.now()), 16);
  win.cancelAnimationFrame = (handle) => win.clearTimeout(handle);
  await waitFor(() => doc.querySelector(ready) || doc.querySelector('.card h1')?.textContent.includes('ne može'));
  expect(!doc.body.textContent.includes('Vežba ne može da se učita'), `exercise ${id} failed to load: ${doc.body.textContent.slice(0, 200)}`);
  const $ = (s) => doc.querySelector(s);
  const $$ = (s) => [...doc.querySelectorAll(s)];
  const click = (el) => { expect(el, 'missing element to click'); el.click(); };
  const choose = (select, value) => {
    select.value = value;
    select.dispatchEvent(new win.Event('change', { bubbles: true }));
  };
  const pointer = (el, type, x, y) => el.dispatchEvent(new win.PointerEvent(type, {
    bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', button: 0, isPrimary: true,
  }));
  const text = (s) => $(s)?.textContent.trim() ?? '';
  return { win, doc, $, $$, click, choose, pointer, text };
}

async function test(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
  } catch (error) {
    results.push({ name, ok: false, error: error.message });
  }
  render();
}

function render() {
  const list = document.getElementById('results');
  list.replaceChildren(...results.map((r) => {
    const li = document.createElement('li');
    li.className = r.ok ? 'pass' : 'fail';
    li.textContent = r.ok ? `✓ ${r.name}` : `✗ ${r.name} — ${r.error}`;
    return li;
  }));
}

const B12 = 'grade-06/biology/BIO_12';
const B13 = 'grade-06/biology/BIO_13';
const B14 = 'grade-06/biology/BIO_14';
const B15 = 'grade-06/biology/BIO_15';

// ---------------------------------------------------------------- image labeling
async function labelingFillsAndScores(id, answers, wrongIndex, expectedScoreText) {
  const p = await open(id);
  const selects = p.$$('.il-row select');
  const checkBtn = p.$('.il-panel .btn-primary');
  expect(selects.length === answers.length, `expected ${answers.length} dropdowns, got ${selects.length}`);
  expect(selects.every((s) => s.options.length === answers.length + 1), 'every dropdown offers all answers');
  expect(selects[0].options[0].textContent === 'Izaberi organ', 'placeholder is "Izaberi organ"');
  selects.forEach((s, i) => {
    expect(checkBtn.disabled, 'check stays disabled until all filled');
    const value = i === wrongIndex ? answers[(i + 1) % answers.length] : answers[i];
    p.choose(s, value);
  });
  expect(!checkBtn.disabled, 'check enabled when all filled');
  p.click(checkBtn);
  expect(p.text('.result .score') === expectedScoreText, `score text "${p.text('.result .score')}"`);
  expect(p.$$('.il-marker.is-wrong').length === (wrongIndex === null ? 0 : 1), 'wrong marker count');
  return p;
}

await test('BIO_12 organs: all correct gives 9/9 and success message', async () => {
  const answers = ['Usna duplja', 'Ždrelo', 'Jednjak', 'Jetra', 'Želudac', 'Pankreas', 'Tanko crevo', 'Debelo crevo', 'Analni otvor'];
  const p = await labelingFillsAndScores(`${B12}/organs`, answers, null, 'Rezultat: 9/9');
  expect(p.text('.result').includes('Svi organi su tačno prepoznati!'), 'success message');
  p.click(p.$('.il-panel .btn-secondary'));
  expect(p.$$('.is-correct, .is-wrong').length === 0 && p.$('.result').hidden, 'retry resets marks and result');
  expect(p.$$('.il-row select').every((s) => s.value === '' && !s.disabled), 'retry clears answers');
});

await test('BIO_13_01 labeling: one mistake gives 8/9 with explanation', async () => {
  const answers = ['Nosna šupljina', 'Ždrelo', 'Grkljan', 'Dušnik (traheja)', 'Dušnice (bronhije)', 'Bronhiole', 'Alveole', 'Pluća', 'Dijafragma'];
  const p = await labelingFillsAndScores(`${B13}/respiratory-organs`, answers, 2, '8/9 tačnih odgovora');
  const hint = p.$$('.il-hint').find((el) => !el.hidden)?.textContent ?? '';
  expect(hint.includes('Tačno je: Grkljan') && hint.includes('glasne žice'), `hint "${hint}"`);
  expect(p.text('.result').includes('Ponovi organe kod kojih si pogrešila.'), 'retry message');
});

// ---------------------------------------------------------------- multiple choice
async function answerQuiz(p, correct, wrongAt = []) {
  for (let i = 0; i < correct.length; i += 1) {
    const options = p.$$('.mc-option');
    const pick = wrongAt.includes(i) ? (correct[i] + 1) % options.length : correct[i];
    p.click(options[pick]);
    p.click(p.$('.mc-nav .btn-primary'));
  }
}

await test('Multiple choice (BIO_13_07): kept answers on back navigation, one mistake, restart', async () => {
  const correct = [0, 1, 2, 0, 1, 2, 0, 1, 2, 0, 1, 2, 0, 1, 2];
  const p = await open(`${B13}/quiz`);
  p.click(p.$$('.mc-option')[0]);
  p.click(p.$('.mc-nav .btn-primary'));
  p.click(p.$('.mc-nav .btn-secondary'));
  expect(p.$('.mc-option.is-correct') && p.$$('.mc-option:disabled').length === p.$$('.mc-option').length, 'previous answer kept and locked');
  p.click(p.$('.mc-nav .btn-primary'));
  await answerQuiz(p, correct.slice(1), [2]);
  expect(p.text('.mc-score') === '14/15', `score ${p.text('.mc-score')}`);
  expect(p.text('.mc-percent').startsWith('93%'), 'percentage shown');
  expect(p.$$('.mc-review li').length === 1, 'one mistake listed');
  p.click(p.$('.mc-result .btn-primary'));
  expect(p.text('.mc-top').includes('Pitanje 1 od 15') && p.text('.mc-count') === 'Tačnih: 0', 'restart resets');
});

await test('BIO_13_07 quiz: 15 questions, messages by score, no double counting', async () => {
  const correct = [0, 1, 2, 0, 1, 2, 0, 1, 2, 0, 1, 2, 0, 1, 2];
  let p = await open(`${B13}/quiz`);
  expect(p.text('.mc-top').includes('od 15'), '15 questions');
  // Clicking an answered option again must not change anything.
  p.click(p.$$('.mc-option')[0]);
  p.$$('.mc-option')[0].click();
  p.$$('.mc-option')[1].click();
  expect(p.text('.mc-count') === 'Tačnih: 1', 'counted once');
  p.click(p.$('.mc-nav .btn-primary'));
  await answerQuiz(p, correct.slice(1));
  expect(p.text('.mc-score') === '15/15' && p.text('.mc-percent').startsWith('100%'), 'perfect score');
  expect(p.text('.mc-message') === 'Odlično! U potpunosti si savladala lekciju.', 'perfect message');

  const cases = [[[0, 1, 2], 'Veoma dobro!'], [[0, 1, 2, 3, 4, 5], 'Dobro napreduješ.'], [[0, 1, 2, 3, 4, 5, 6], 'Ponovo pročitaj lekciju']];
  for (const [wrong, message] of cases) {
    p = await open(`${B13}/quiz`);
    await answerQuiz(p, correct, wrong);
    expect(p.text('.mc-score') === `${15 - wrong.length}/15`, `score with ${wrong.length} wrong`);
    expect(p.text('.mc-message').startsWith(message), `message for ${15 - wrong.length}: ${p.text('.mc-message')}`);
    expect(p.$$('.mc-review li').length === wrong.length, 'all mistakes reviewed');
  }
});

// ---------------------------------------------------------------- ordering
const AIR_PATH = ['Nosna šupljina', 'Ždrelo', 'Grkljan', 'Dušnik (traheja)', 'Dušnice (bronhije)', 'Bronhiole', 'Alveole'];
const orderOf = (p) => p.$$('.ord-label').map((el) => el.textContent);

await test('BIO_13_02 ordering: shuffled start, sort with buttons, 7/7 and feedback', async () => {
  const p = await open(`${B13}/air-path`);
  expect(orderOf(p).join() !== AIR_PATH.join(), 'starts shuffled');
  AIR_PATH.forEach((label, target) => {
    while (orderOf(p).indexOf(label) > target) {
      const row = p.$$('.ord-item')[orderOf(p).indexOf(label)];
      p.click(row.querySelectorAll('.ord-move')[0]);
    }
  });
  expect(orderOf(p).join() === AIR_PATH.join(), 'sorted with ▲ buttons');
  p.click(p.$('.actions .btn-primary'));
  expect(p.text('.result .score') === 'Tačno postavljeno: 7/7', p.text('.result .score'));
  expect(p.text('.result').includes('sve do alveola'), 'success feedback');
  p.click(p.$$('.actions .btn-secondary')[1]);
  expect(orderOf(p).join() !== AIR_PATH.join() && !p.$('.ord-item.is-correct') && p.$('.result').hidden, 'retry reshuffles and clears');
});

await test('BIO_13_02 ordering: keyboard, drag and drop, partial score, solution', async () => {
  const p = await open(`${B13}/air-path`);
  const before = orderOf(p);
  const handle = p.$$('.ord-handle')[0];
  handle.focus();
  handle.dispatchEvent(new p.win.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  expect(orderOf(p)[1] === before[0], 'ArrowDown on handle moves the card down');
  expect(p.doc.activeElement === handle, 'focus stays on the handle');

  const first = p.$$('.ord-item')[0];
  const firstLabel = orderOf(p)[0];
  const last = p.$$('.ord-item')[6].getBoundingClientRect();
  const start = first.getBoundingClientRect();
  p.pointer(first, 'pointerdown', start.left + 200, start.top + 20);
  p.pointer(first, 'pointermove', start.left + 200, last.bottom - 5);
  p.pointer(first, 'pointerup', start.left + 200, last.bottom - 5);
  expect(orderOf(p)[6] === firstLabel, `drag moved first card to the end (${orderOf(p)})`);

  p.click(p.$('.actions .btn-primary'));
  const correctCount = orderOf(p).filter((l, i) => AIR_PATH[i] === l).length;
  expect(p.text('.result .score') === `Tačno postavljeno: ${correctCount}/7`, 'partial score matches positions');
  expect(p.$$('.ord-item.is-correct').length === correctCount, 'green cards = correct positions');
  p.click(p.$$('.actions .btn-secondary')[0]);
  expect(orderOf(p).join() === AIR_PATH.join() && p.$$('.ord-item.is-correct').length === 7, 'solution shown');
});

// ---------------------------------------------------------------- matching
const ANIMALS = {
  'Sisari i gmizavci': 'Pluća',
  Ptice: 'Pluća uz pomoć vazdušnih kesa',
  'Odrasle žabe': 'Pluća i vlažna koža',
  Punoglavci: 'Škrge',
  'Kišne gliste': 'Vlažna koža',
  Insekti: 'Traheje',
  'Ribe, rakovi i školjke': 'Škrge',
  'Kitovi i delfini': 'Pluća',
  'Hidre, meduze i sunđeri': 'Cela površina tela',
  'Morski ježevi i morske zvezde': 'Jednostavne škrge ili druge strukture za disanje',
};

await test('BIO_13_03 matching: tap item then category, many-to-one, 10/10', async () => {
  const p = await open(`${B13}/animal-respiration`);
  const checkBtn = p.$('.actions .btn-primary');
  for (const [animal, answer] of Object.entries(ANIMALS)) {
    expect(checkBtn.disabled, 'check disabled until all matched');
    p.click(p.$$('.mt-item').find((b) => b.querySelector('.mt-item-label').textContent === animal));
    p.click(p.$$('.mt-category').find((b) => b.firstChild.textContent === answer));
  }
  const lungsCount = p.$$('.mt-category').find((b) => b.firstChild.textContent === 'Pluća').querySelector('.mt-count').textContent;
  expect(lungsCount === '2', 'two animals share "Pluća"');
  p.click(checkBtn);
  expect(p.text('.result .score') === 'Rezultat: 10/10', p.text('.result .score'));
  p.click(p.$$('.actions .btn-secondary')[1]); // Započni ispočetka
  expect(p.$$('.mt-chip.is-empty').length === 10 && !p.$('.mt-row.is-correct'), 'restart clears everything');
});

await test('BIO_13_03 matching: dropdown path, wrong answer explained', async () => {
  const p = await open(`${B13}/animal-respiration`);
  for (const row of p.$$('.mt-row')) {
    const animal = row.querySelector('.mt-select-label').textContent;
    const answer = animal === 'Kitovi i delfini' ? 'Škrge' : ANIMALS[animal];
    const select = row.querySelector('select');
    p.choose(select, [...select.options].find((o) => o.textContent === answer).value);
  }
  p.click(p.$('.actions .btn-primary'));
  expect(p.text('.result .score') === 'Rezultat: 9/10', p.text('.result .score'));
  const wrongRow = p.$('.mt-row.is-wrong');
  expect(wrongRow.querySelector('.mt-feedback').textContent.includes('Tačno je: Pluća')
    && wrongRow.querySelector('.mt-feedback').textContent.includes('sisari'), 'explanation for whales');
});

// ---------------------------------------------------------------- simulation
const controlY = (p) => Number(p.$('.br-diaphragm').getAttribute('d').split(' ')[5]);

await test('BIO_13_04 simulation: inhale lowers diaphragm, info panel, stop keeps state', async () => {
  const p = await open(`${B13}/breathing-simulation`);
  await waitFor(() => p.$('.br-diaphragm'));
  const restY = controlY(p);
  const [inhale, exhale] = p.$$('.sim-state');
  p.click(inhale);
  expect(p.text('.sim-info').includes('Grči se i spušta') && p.text('.sim-info').includes('Ulazi'), 'info panel for inhale');
  expect(p.text('.sim-description').startsWith('Dijafragma se grči i spušta'), 'inhale description');
  await waitFor(() => controlY(p) > restY + 80, 5000);
  const inhaledY = controlY(p);
  p.click(exhale);
  expect(p.text('.sim-info').includes('Opušta se i podiže') && p.text('.sim-info').includes('Izlazi'), 'info panel for exhale');
  await sleep(500);
  p.click(p.$$('.sim-buttons')[1].querySelectorAll('.btn')[1]); // Zaustavi
  const stoppedY = controlY(p);
  await sleep(700);
  expect(controlY(p) === stoppedY, 'stop freezes the picture');
  expect(stoppedY < inhaledY && stoppedY > restY, 'stopped between the two states');
});

await test('BIO_13_04 simulation: automatic breathing alternates, not started on load', async () => {
  const p = await open(`${B13}/breathing-simulation`);
  await waitFor(() => p.$('.br-diaphragm'));
  const y0 = controlY(p);
  await sleep(400);
  expect(controlY(p) === y0, 'no animation without user action');
  p.click(p.$$('.sim-buttons')[1].querySelectorAll('.btn')[0]);
  await waitFor(() => p.$$('.sim-state')[0].getAttribute('aria-pressed') === 'true');
  await waitFor(() => p.$$('.sim-state')[1].getAttribute('aria-pressed') === 'true', 6000);
  p.click(p.$$('.sim-buttons')[1].querySelectorAll('.btn')[1]);
});

await test('BIO_13_04 simulation: knowledge check 3/3', async () => {
  const p = await open(`${B13}/breathing-simulation`);
  const groups = p.$$('.qs-question');
  [1, 0, 2].forEach((answer, i) => { const input = groups[i].querySelectorAll('input')[answer]; input.checked = true; input.dispatchEvent(new p.win.Event('change', { bubbles: true })); });
  p.click(p.$('.qs .btn-primary'));
  expect(p.text('.qs .result .score') === 'Rezultat: 3/3', p.text('.qs .result .score'));
});

// ---------------------------------------------------------------- interactive diagram
await test('BIO_13_05 gas exchange: arrow directions are biologically correct', async () => {
  const p = await open(`${B13}/gas-exchange`);
  const lines = p.$$('.dg-flow-line');
  const labels = p.$$('.dg-flow-label').map((t) => t.textContent);
  const dir = (i) => (Number(lines[i].getAttribute('y2')) > Number(lines[i].getAttribute('y1')) ? 'down' : 'up');
  // Layout top→bottom: alveoli, blood, cells. O₂ always goes down, CO₂ always up.
  labels.forEach((label, i) => {
    expect(label === 'O₂' ? dir(i) === 'down' : dir(i) === 'up', `${label} flow ${i} points ${dir(i)}`);
    expect(lines[i].getAttribute('marker-end'), 'arrowhead in explore mode');
  });
  const ys = ['Alveole', 'Krv', 'Ćelije'].map((n) => Number(p.$$('.dg-node').find((g) => g.textContent === n).querySelector('rect').getAttribute('y')));
  expect(ys[0] < ys[1] && ys[1] < ys[2], 'levels ordered alveoli, blood, cells');
});

await test('BIO_13_05 gas exchange: views highlight and explain', async () => {
  const p = await open(`${B13}/gas-exchange`);
  p.click(p.$$('.dg-view').find((b) => b.textContent === 'Spoljašnja razmena'));
  const dimmed = p.$$('.dg-node.is-dimmed').map((g) => g.textContent);
  expect(dimmed.length === 1 && dimmed[0] === 'Ćelije', `external dims cells only (${dimmed})`);
  p.click(p.$$('.dg-view').find((b) => b.textContent === 'Prati kiseonik'));
  expect(p.text('.dg-explanation').includes('Kiseonik iz vazduha prelazi u krv'), 'oxygen explanation');
  expect(p.$$('.dg-flow.is-dimmed').length === 2, 'CO₂ arrows dimmed when following oxygen');
});

await test('BIO_13_05 gas exchange: assessment hides directions, 6/6 reveals them', async () => {
  const p = await open(`${B13}/gas-exchange`);
  p.click(p.$$('.dg-modes .seg')[1]);
  expect(p.$$('.dg-flow-line').every((l) => !l.hasAttribute('marker-end')), 'directions hidden');
  const groups = p.$$('.qs-question');
  expect(groups.length === 6, '6 questions');
  [0, 1, 0, 1, 0, 1].forEach((answer, i) => { const input = groups[i].querySelectorAll('input')[answer]; input.checked = true; input.dispatchEvent(new p.win.Event('change', { bubbles: true })); });
  p.click(p.$('.qs .btn-primary'));
  expect(p.text('.qs .result .score') === 'Rezultat: 6/6', p.text('.qs .result .score'));
  expect(p.$$('.dg-flow-line').every((l) => l.hasAttribute('marker-end')), 'directions revealed after check');
  p.click(p.$('.qs .btn-secondary'));
  expect(p.$$('.dg-flow-line').every((l) => !l.hasAttribute('marker-end')), 'hidden again after retry');
});

// ---------------------------------------------------------------- venn diagram
function svgPoint(p, x, y) {
  const svg = p.$('.venn-svg');
  const r = svg.getBoundingClientRect();
  const [, , w, hgt] = svg.getAttribute('viewBox').split(' ').map(Number);
  return { x: r.left + (x / w) * r.width, y: r.top + (y / hgt) * r.height };
}

await test('BIO_13_06 venn: dropdown placement, exact regions, summary table', async () => {
  const p = await open(`${B13}/venn-diagram`);
  const [lungs, skin] = p.$$('.venn-list select');
  p.choose(lungs, '0+1+2'); // all three: wrong (earthworms have no lungs)
  p.choose(skin, '1+2');
  p.click(p.$('.actions .btn-primary'));
  expect(p.text('.result .score') === 'Rezultat: 1/2', p.text('.result .score'));
  expect(p.text('.venn-feedback').includes('Kišna glista nema pluća'), 'explanation for lungs');
  expect(p.$('.venn-summary').hidden, 'no summary before success');
  p.choose(lungs, '0+1');
  p.click(p.$('.actions .btn-primary'));
  expect(p.text('.result .score') === 'Rezultat: 2/2', 'corrected to 2/2');
  expect(!p.$('.venn-summary').hidden && p.$$('.venn-summary tbody tr').length === 3, 'summary table shown');
});

await test('BIO_13_06 venn: click-to-place and drag-and-drop hit exact regions', async () => {
  const p = await open(`${B13}/venn-diagram`);
  const chips = p.$$('.venn-chip');
  p.click(chips[0]); // select "Pluća"
  const a = svgPoint(p, 250, 90); // inside Čovek and Odrasla žaba, outside Kišna glista
  p.$('.venn-stage').dispatchEvent(new p.win.MouseEvent('click', { bubbles: true, clientX: a.x, clientY: a.y }));
  expect(p.$$('.venn-list select')[0].value === '0+1', `click placed in ${p.$$('.venn-list select')[0].value}`);

  const skin = chips[1];
  const s = skin.getBoundingClientRect();
  const b = svgPoint(p, 330, 250); // inside Odrasla žaba and Kišna glista, outside Čovek
  p.pointer(skin, 'pointerdown', s.left + 5, s.top + 5);
  p.pointer(skin, 'pointermove', b.x, b.y);
  p.pointer(skin, 'pointerup', b.x, b.y);
  expect(p.$$('.venn-list select')[1].value === '1+2', `drag placed in ${p.$$('.venn-list select')[1].value}`);
  p.click(p.$('.actions .btn-primary'));
  expect(p.text('.result .score') === 'Rezultat: 2/2', p.text('.result .score'));
  p.click(p.$$('.actions .btn-secondary')[1]);
  expect(p.$$('.venn-tray .venn-chip').length === 2 && p.$('.result').hidden, 'restart returns cards to the tray');
});

// ---------------------------------------------------------------- BIO_14: modes, explorer, svg-states
const byText = (elements, label) => {
  const found = elements.find((el) => el.textContent.trim() === label);
  expect(found, `no element with text "${label}"`);
  return found;
};
const tab = (p, label) => byText(p.$$('.md-tabs .seg'), label);
const visiblePanel = (p) => p.$$('.md-panel').find((panel) => !panel.hidden);
const svgClick = (p, el) => el.dispatchEvent(new p.win.MouseEvent('click', { bubbles: true }));

await test('BIO_14_01 explorer: hotspot buttons and drawing clicks explain blood parts', async () => {
  const p = await open(`${B14}/blood-composition`);
  await waitFor(() => p.$('.xp-svg') && p.$$('.xp-hotspot').length === 4);
  expect(tab(p, 'Učenje').getAttribute('aria-pressed') === 'true', 'Učenje is the first mode');
  p.click(byText(p.$$('.xp-hotspot'), 'Eritrociti – crvena krvna zrnca'));
  expect(p.text('.xp-info h3') === 'Eritrociti – crvena krvna zrnca' && p.text('.xp-info').includes('hemoglobin'), 'erythrocyte info');
  expect(p.$('.xp-svg').classList.contains('has-active') && p.$$('.xp-svg .is-active').length === 2, 'layer and cell highlighted');
  svgClick(p, p.$('.xp-svg [data-source-id="wbc-cell"] circle'));
  expect(p.text('.xp-info h3') === 'Leukociti – bela krvna zrnca', 'clicking the drawing selects leukocytes');
  expect(byText(p.$$('.xp-hotspot'), 'Leukociti – bela krvna zrnca').getAttribute('aria-pressed') === 'true', 'button state follows');
  expect(p.text('.xp-cards').includes('Termoregulacija') && p.text('.xp-cards').includes('Limfa'), 'function and lymph cards');
});

const BLOOD = {
  'Sadrže hemoglobin': 'Eritrociti',
  'Prenose kiseonik': 'Eritrociti',
  'Nemaju jedro kada su zreli': 'Eritrociti',
  'Odbrana organizma': 'Leukociti',
  'Zgrušavanje krvi': 'Trombociti',
  'Tečni deo krvi': 'Krvna plazma',
  'Zaustavljanje krvarenja': 'Trombociti',
  'Učestvuju u imunitetu': 'Leukociti',
};

await test('BIO_14_01 matching: drag, tap, retry keeps correct, solution, restart', async () => {
  const p = await open(`${B14}/blood-composition`);
  p.click(tab(p, 'Vežbanje'));
  await waitFor(() => p.$$('.mt-item').length === 8);
  const item = (label) => p.$$('.mt-item').find((b) => b.querySelector('.mt-item-label').textContent === label);
  const category = (label) => p.$$('.mt-category').find((b) => b.firstChild.textContent === label);

  // Drag the first characteristic onto its category.
  const source = item('Tečni deo krvi');
  const from = source.getBoundingClientRect();
  const to = category('Krvna plazma').getBoundingClientRect();
  p.pointer(source, 'pointerdown', from.x + 20, from.y + 10);
  p.pointer(source, 'pointermove', from.x + 40, from.y + 30);
  p.pointer(source, 'pointermove', to.x + 30, to.y + 10);
  p.pointer(source, 'pointerup', to.x + 30, to.y + 10);
  expect(p.$$('.mt-chip:not(.is-empty)').length === 1, 'drag assigned one item');
  expect(p.text('.mt-progress, .mt-progress-text').includes('1/8') || p.text('.card').includes('Povezano: 1/8'), 'progress 1/8');

  // Tap the rest; one deliberate mistake.
  for (const [label, answer] of Object.entries(BLOOD)) {
    if (label === 'Tečni deo krvi') continue;
    p.click(item(label));
    p.click(category(label === 'Zgrušavanje krvi' ? 'Leukociti' : answer));
  }
  const check = p.$$('.md-panel:not([hidden]) .actions .btn-primary')[0];
  p.click(check);
  expect(p.text('.result .score') === 'Rezultat: 7/8', p.text('.result .score'));
  expect(p.$('.mt-row.is-wrong .mt-feedback').textContent.includes('Tačno je: Trombociti'), 'wrong answer explained');
  expect(p.$('.mt-row.is-wrong .mt-status').textContent.trim() !== '', 'wrong mark is not only a colour');

  const retry = p.$$('.actions .btn-primary')[1];
  expect(!retry.hidden, 'Pokušaj ponovo is offered');
  p.click(retry);
  expect(p.$$('.mt-chip.is-empty').length === 1 && !p.$('.mt-row.is-wrong'), 'retry keeps the 7 correct links');

  p.click(byText(p.$$('.actions .btn-secondary'), 'Prikaži rešenje'));
  expect(p.$$('.mt-row.is-correct').length === 8, 'solution shows all 8 correct');
  p.click(byText(p.$$('.actions .btn-secondary'), 'Započni ispočetka'));
  expect(p.$$('.mt-chip.is-empty').length === 8 && p.$('.result').hidden, 'restart clears all');

  p.click(tab(p, 'Učenje'));
  expect(p.$$('.md-panel').length === 2 && visiblePanel(p).querySelector('.xp-svg'), 'switching back keeps the learning panel');
});

await test('BIO_14_02 vessels: capillary scene, exchange directions, ordering solution', async () => {
  const p = await open(`${B14}/blood-vessels`);
  await waitFor(() => p.$('.xp-svg') && p.$$('.xp-scenes .seg').length === 2);
  p.click(byText(p.$$('.xp-hotspot'), 'Vene'));
  expect(p.text('.xp-info').includes('Dovode krv u srce'), 'vein info');
  expect(p.text('.xp-cards').includes('Plućna arterija prenosi krv siromašnu kiseonikom'), 'artery/vein rule card');
  p.click(byText(p.$$('.xp-scenes .seg'), 'Uvećani kapilar'));
  await waitFor(() => p.$('.xp-svg [data-source-id="carbon-dioxide"]'));
  p.click(byText(p.$$('.xp-hotspot'), 'Ugljen-dioksid: ćelije → krv'));
  expect(p.text('.xp-info h3') === 'Ugljen-dioksid: ćelije → krv', 'CO2 info');
  // CO2 arrow points down (from the cells above into the capillary).
  const d = p.$('.xp-svg [data-source-id="carbon-dioxide"] path').getAttribute('d');
  const ys = d.match(/-?\d+(\.\d+)?/g).map(Number).filter((_, i) => i % 2 === 1);
  expect(ys[1] > ys[0], 'CO2 arrow goes from cells down into the blood');

  p.click(tab(p, 'Vežbanje'));
  await waitFor(() => p.$$('.ord-item').length === 5 && p.$$('.mt-item').length === 6);
  const ordering = p.$$('.md-part')[1 + 1]; // learn panel has 1 part, practice: matching, ordering
  expect(ordering.querySelector('.ord-list'), 'ordering is the second practice part');
  p.click(byText([...ordering.querySelectorAll('.actions .btn-secondary')], 'Prikaži rešenje'));
  const labels = [...ordering.querySelectorAll('.ord-label')].map((l) => l.textContent);
  expect(labels.join() === 'Srce,Arterije,Kapilari,Vene,Srce', labels.join());
  expect(ordering.querySelectorAll('.ord-item.is-correct').length === 5, 'all positions correct');
});

await test('BIO_14_03 heart simulation: phases, next, restart, auto and pause', async () => {
  const p = await open(`${B14}/heart-anatomy`);
  p.click(tab(p, 'Rad srca'));
  await waitFor(() => p.$('.ss-svg') && p.$$('.sim-state').length === 3);
  const state = () => p.$('.ss-svg').dataset.state;
  const button = (label) => byText(p.$$('.sim-controls .btn'), label);
  expect(state() === 'filling', 'starts with filling');
  expect(p.win.getComputedStyle(p.$('.ss-svg .arrows-filling')).opacity === '1', 'filling arrows visible');
  p.click(button('Sledeća faza'));
  expect(state() === 'atria' && p.text('.sim-description').startsWith('Pretkomore se grče'), 'next goes to atria');
  p.click(p.$$('.sim-state')[2]);
  expect(state() === 'ventricles' && p.text('.sim-info').includes('Grče se'), 'ventricles contract');
  expect(p.win.getComputedStyle(p.$('.ss-svg .av-closed')).display !== 'none'
    && p.win.getComputedStyle(p.$('.ss-svg .av-open')).display === 'none', 'AV valves close when ventricles contract');
  p.click(button('Ponovi'));
  expect(state() === 'filling', 'restart returns to filling');
  p.click(button('Pokreni'));
  await waitFor(() => state() === 'atria', 8000);
  p.click(button('Pauziraj'));
  const paused = state();
  await sleep(3500);
  expect(state() === paused && p.$('.ss-svg').classList.contains('is-paused'), 'pause holds the phase');
});

await test('BIO_14_03 heart practice: chambers 4/4, questions 5/5, advanced solution', async () => {
  const p = await open(`${B14}/heart-anatomy`);
  p.click(tab(p, 'Vežbanje'));
  await waitFor(() => p.$$('.il-row select').length === 4 && p.$('.qs-question'));
  const selects = p.$$('.il-row select');
  expect(selects[0].options[0].textContent === 'Izaberi deo srca', 'placeholder');
  ['Desna pretkomora', 'Desna komora', 'Leva pretkomora', 'Leva komora'].forEach((v, i) => p.choose(selects[i], v));
  p.click(p.$('.il-panel .btn-primary'));
  expect(p.text('.il-panel .result .score') === 'Rezultat: 4/4', p.text('.il-panel .result .score'));
  [1, 0, 1, 1, 1].forEach((answer, i) => {
    const input = p.$$('.qs-question')[i].querySelectorAll('input')[answer];
    input.checked = true;
    input.dispatchEvent(new p.win.Event('change', { bubbles: true }));
  });
  p.click(p.$('.qs .btn-primary'));
  expect(p.text('.qs .result .score') === 'Rezultat: 5/5', p.text('.qs .result .score'));

  p.click(tab(p, 'Za peticu'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.il-row select').length === 9);
  const panel = visiblePanel(p);
  const solution = byText([...panel.querySelectorAll('.il-panel .btn-secondary')], 'Prikaži rešenje');
  p.click(solution);
  const advanced = [...panel.querySelectorAll('.il-row select')];
  expect(advanced.every((s) => s.value && s.disabled) && advanced[0].value === 'Šuplje vene', 'solution fills all 9');
  p.click(byText([...panel.querySelectorAll('.il-panel .btn-secondary')], 'Pokušaj ponovo'));
  expect(advanced.every((s) => s.value === '' && !s.disabled) && !solution.hidden, 'retry clears the solution');
});

await test('BIO_14_05 animals: heart facts, scenes, many-to-one matching 9/9', async () => {
  const p = await open(`${B14}/animal-circulation`);
  await waitFor(() => p.$$('.xp-hotspot').length === 5);
  p.click(byText(p.$$('.xp-hotspot'), 'Žaba'));
  expect(p.text('.xp-facts').includes('Pretkomore2') && p.text('.xp-facts').includes('Komore1')
    && p.text('.xp-facts').includes('Ukupno delova3'), `frog facts: ${p.text('.xp-facts')}`);
  p.click(tab(p, 'Druge životinje'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.xp-scenes .seg').length === 4);
  const others = visiblePanel(p);
  for (const [scene, count] of [['Insekt', 3], ['Hidra', 4], ['Sunđer', 3], ['Kišna glista', 4]]) {
    p.click(byText([...others.querySelectorAll('.xp-scenes .seg')], scene));
    await waitFor(() => others.querySelectorAll('.xp-hotspot').length === count && others.querySelector('.xp-svg'));
  }
  expect(others.querySelector('.xp-info').textContent.includes('Bočna srca pulsiraju'), 'earthworm intro');

  p.click(tab(p, 'Vežbanje'));
  await waitFor(() => p.$$('.mt-item').length === 9);
  const ANSWERS = {
    Riba: 'Jedna pretkomora i jedna komora', Žaba: 'Dve pretkomore i jedna komora',
    Krokodil: 'Dve pretkomore i dve komore', Ptica: 'Dve pretkomore i dve komore', Sisar: 'Dve pretkomore i dve komore',
    'Kišna glista': 'Leđni i trbušni sud, bočna srca', Insekt: 'Leđni sud i hemolimfa',
    Hidra: 'Nema poseban transportni sistem', Sunđer: 'Nema poseban transportni sistem',
  };
  for (const row of p.$$('.mt-row')) {
    const select = row.querySelector('select');
    const answer = ANSWERS[row.querySelector('.mt-select-label').textContent];
    p.choose(select, [...select.options].find((o) => o.textContent === answer).value);
  }
  p.click(p.$$('.md-panel:not([hidden]) .actions .btn-primary')[0]);
  expect(p.text('.result .score') === 'Rezultat: 9/9', p.text('.result .score'));
});

// ---------------------------------------------------------------- BIO_14: pathway, quiz figure, pulse
const activeIds = (root) => [...root.querySelectorAll('.hl-svg .is-active')].map((el) => el.dataset.sourceId);

await test('BIO_14_04 pathway: routes, steps, highlight, play and pause', async () => {
  const p = await open(`${B14}/blood-circulation`);
  await waitFor(() => p.$('.pw-figure .hl-svg'));
  const svgEl = p.$('.pw-figure .hl-svg');
  expect(svgEl.dataset.route === 'both' && p.$$('.pw-step').length === 10, 'starts with both loops, 10 steps');
  expect(p.text('.pw-counter') === 'Korak 1 od 10' && activeIds(p.doc).join() === 'rv', `first step rv, got ${activeIds(p.doc)}`);
  p.click(byText(p.$$('.pw-controls .btn'), 'Sledeći korak →'));
  expect(activeIds(p.doc).join() === 'pulmonary-artery' && p.text('.pw-info h3') === 'Plućna arterija', 'next → pulmonary artery');
  p.click(byText(p.$$('.pw-routes .seg'), 'Prikaži veliki krvotok'));
  expect(svgEl.dataset.route === 'large' && p.$$('.pw-step').length === 5 && activeIds(p.doc).join() === 'lv', 'large loop starts at lv');
  p.click(byText(p.$$('.pw-step'), 'Telo i ćelije'));
  expect(p.text('.pw-info').includes('postaje siromašna kiseonikom') && p.$('.pw-step.is-current').textContent === 'Telo i ćelije', 'step list jumps');
  p.click(byText(p.$$('.pw-controls .btn'), '← Prethodni korak'));
  expect(activeIds(p.doc).join() === 'aorta', 'previous → aorta');
  p.click(byText(p.$$('.pw-controls .btn'), 'Pauziraj'));
  expect(svgEl.animationsPaused(), 'pause freezes the moving blood');
  p.click(byText(p.$$('.pw-controls .btn'), 'Pokreni animaciju'));
  expect(!svgEl.animationsPaused(), 'play resumes the moving blood');
  await waitFor(() => activeIds(p.doc).join() === 'body', 6000);
  p.click(byText(p.$$('.pw-controls .btn'), 'Pauziraj'));
  await sleep(4500);
  expect(activeIds(p.doc).join() === 'body', 'paused playback stays on its step');
  // Blood changes colour along the loops: blue → red in the lungs, red → blue in the body.
  const fills = (sel) => svgEl.querySelector(`${sel} animate`).getAttribute('values').split(';');
  const small = fills('.particles.small circle');
  const large = fills('.particles.large circle');
  expect(small[0] === large[3] && small[3] === large[0] && small[0] !== small[3], 'particle colours swap at lungs and body');
});

await test('BIO_14_04 follow the blood and oxygen quizzes highlight the asked part', async () => {
  const p = await open(`${B14}/blood-circulation`);
  p.click(tab(p, 'Prati krv'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-figure .hl-svg .is-active'));
  let panel = visiblePanel(p);
  expect(activeIds(panel).join() === 'rv', 'question 1 highlights the right ventricle');
  panel.querySelectorAll('.mc-option')[1].click();
  expect(panel.querySelector('.mc-feedback.is-correct'), 'plućna arterija is correct');
  panel.querySelector('.mc-nav .btn-primary').click();
  expect(activeIds(panel).join() === 'pulmonary-artery', 'question 2 highlights the pulmonary artery');

  p.click(tab(p, 'Kiseonik'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-figure .hl-svg .is-active'));
  panel = visiblePanel(p);
  const drawing = panel.querySelector('.hl-svg');
  expect(drawing.dataset.state === 'neutral', 'oxygen quiz uses the colourless drawing');
  expect(p.win.getComputedStyle(drawing.querySelector('.particles')).display === 'none', 'no coloured particles in the hint-free drawing');
  const answers = [0, 1, 1, 0, 1, 0, 0, 1];
  for (const answer of answers) {
    panel.querySelectorAll('.mc-option')[answer].click();
    expect(panel.querySelector('.mc-feedback.is-correct'), `answer ${answer} correct for "${panel.querySelector('.mc-question').textContent}"`);
    panel.querySelector('.mc-nav .btn-primary').click();
  }
  expect(panel.querySelector('.mc-score').textContent === '8/8', panel.querySelector('.mc-score').textContent);
  expect(!drawing.classList.contains('has-active'), 'no highlight on the result screen');
});

await test('BIO_14_04 ordering: small and large loop, solution', async () => {
  const p = await open(`${B14}/blood-circulation`);
  p.click(tab(p, 'Redosled'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.ord-list').length === 2);
  const [small, large] = visiblePanel(p).querySelectorAll('.md-part');
  byText([...small.querySelectorAll('.btn-secondary')], 'Prikaži rešenje').click();
  byText([...large.querySelectorAll('.btn-secondary')], 'Prikaži rešenje').click();
  const labels = (part) => [...part.querySelectorAll('.ord-label')].map((l) => l.textContent).join(' → ');
  expect(labels(small) === 'Desna komora → Plućna arterija → Pluća → Plućne vene → Leva pretkomora', labels(small));
  expect(labels(large) === 'Leva komora → Aorta → Telo (kapilari tela) → Vene (šuplje vene) → Desna pretkomora', labels(large));
});

await test('BIO_14_06 heart rate follows the activity; recovery slows down gradually', async () => {
  const p = await open(`${B14}/pulse-experiment`);
  await waitFor(() => p.$('.ss-svg')?.dataset.bpm);
  const svgEl = p.$('.ss-svg');
  const shown = () => svgEl.querySelector('[data-source-id="bpm-value"]').textContent;
  expect(svgEl.dataset.bpm === '75' && shown() === '75', 'rest: 75');
  expect(!p.text('.sim-controls').includes('Automatski'), 'no automatic cycling for activities');
  p.click(byText(p.$$('.sim-state'), 'Trčanje'));
  expect(shown() === '145' && svgEl.style.getPropertyValue('--beat') === '0.414s', `running: 145 at ${svgEl.style.getPropertyValue('--beat')}`);
  expect(p.text('.sim-description').includes('više kiseonika i energije'), 'explanation for running');
  p.click(byText(p.$$('.sim-state'), 'Hodanje'));
  expect(shown() === '100', 'walking: 100');
  p.click(byText(p.$$('.sim-state'), 'Oporavak'));
  expect(shown() === '145', 'recovery starts high');
  await sleep(4000);
  const mid = Number(shown());
  expect(mid < 145 && mid > 80, `recovery decreasing, now ${mid}`);
  await sleep(14000);
  expect(shown() === '80', `recovery ends at 80, got ${shown()}`);
});

await test('BIO_14_06 measurement: timer, × 4, invalid input, chart, restart', async () => {
  const p = await open(`${B14}/pulse-experiment`);
  p.click(tab(p, 'Izmeri puls'));
  await waitFor(() => p.$$('.ms-input').length === 3);
  p.$('.ms-sound input').checked = false;
  p.click(byText(p.$$('.ms-timer .btn'), 'Pokreni tajmer (15 s)'));
  expect(p.text('.ms-status') === 'Spremi se… 3', p.text('.ms-status'));
  await waitFor(() => p.text('.ms-status') === 'Broji!', 6000);
  await waitFor(() => p.text('.ms-status').startsWith('Stop!'), 20000);
  expect(p.text('.ms-time') === '0' && !byText(p.$$('.ms-timer .btn'), 'Pokreni tajmer (15 s)').hidden, 'timer finished');

  const [rest, activity] = p.$$('.ms-input');
  const type = (input, value) => { input.value = value; input.dispatchEvent(new p.win.Event('input', { bubbles: true })); };
  type(rest, '18');
  expect(p.$$('.ms-output')[0].textContent === 'Puls: 18 × 4 = 72 otkucaja u minuti', p.$$('.ms-output')[0].textContent);
  type(activity, '200');
  expect(p.$$('.ms-output')[1].classList.contains('is-invalid'), 'out of range is rejected');
  type(activity, '30');
  const bars = p.$$('.ms-bar-row');
  expect(bars[0].textContent.includes('72') && bars[1].textContent.includes('120') && bars[2].textContent.includes('nije izmereno'), 'chart shows 72, 120, empty');
  expect(bars[1].querySelector('.ms-bar').style.width === '100%', 'largest bar is full width');
  expect(!/zdrav|normal|previsok|prenizak/i.test(p.text('.ms-chart')), 'no judgement of results');
  p.click(byText(p.$$('.actions .btn'), 'Započni ispočetka'));
  expect(p.$$('.ms-input').every((i) => i.value === '') && p.$$('.ms-bar').length === 0, 'restart clears');
});

await test('BIO_14_06 questions 4/4', async () => {
  const p = await open(`${B14}/pulse-experiment`);
  p.click(tab(p, 'Pitanja'));
  await waitFor(() => p.$$('.qs-question').length === 4);
  [1, 0, 2, 0].forEach((answer, i) => {
    const input = p.$$('.qs-question')[i].querySelectorAll('input')[answer];
    input.checked = true;
    input.dispatchEvent(new p.win.Event('change', { bubbles: true }));
  });
  p.click(p.$('.qs .btn-primary'));
  expect(p.text('.qs .result .score') === 'Rezultat: 4/4', p.text('.qs .result .score'));
});

// ---------------------------------------------------------------- BIO_15: picture quiz, shared drawings
const pqPart = (root, id) => root.querySelector(`.pq-svg [data-pq="${id}"]`);
const pqFeedback = (root) => root.querySelector('.pq-feedback')?.textContent ?? '';
// Answers a picture-quiz question from the JSON, matched by the question text.
const pqAnswer = (root, questions) => {
  const q = root.querySelector('.pq-question').textContent;
  const found = questions.find((x) => x.question === q);
  expect(found, `unknown question "${q}"`);
  return found;
};
const loadJson = async (id) => (await fetch(new URL(`content/${id}.json`, BASE))).json();
const partOf = (json, modeId) => json.modes.find((m) => m.id === modeId).parts[0];

await test('BIO_15_01 explorer: labeled drawing, one kidney selects both kidneys', async () => {
  const p = await open(`${B15}/urinary-system`);
  await waitFor(() => p.$('.xp-svg') && p.$$('.xp-hotspot').length === 5);
  const svgEl = p.$('.xp-svg');
  expect(svgEl.dataset.state === 'labeled', 'learning drawing shows labels');
  expect(p.win.getComputedStyle(svgEl.querySelector('.labels')).display !== 'none', 'labels visible');
  svgClick(p, svgEl.querySelector('[data-source-id="kidney-left"] path, [data-source-id="kidney-left"] ellipse, [data-source-id="kidney-left"] *'));
  expect(p.text('.xp-info h3') === 'Bubrezi', `drawing click selects kidneys, got "${p.text('.xp-info h3')}"`);
  expect(svgEl.querySelector('[data-source-id="kidneys"]').classList.contains('is-active'), 'kidneys group active');
  p.click(byText(p.$$('.xp-hotspot'), 'Mokraćovodi'));
  expect(p.text('.xp-info').includes('iz bubrega u mokraćnu bešiku'), 'ureter info');
  expect(p.text('.xp-cards').includes('Mokraćna cev (jedna)'), 'ureter vs urethra card');
});

await test('BIO_15_01 picture quiz: wrong pick explained, retry, reveal not counted', async () => {
  const p = await open(`${B15}/urinary-system`);
  const { questions } = partOf(await loadJson(`${B15}/urinary-system`), 'find');
  p.click(tab(p, 'Pronađi organ'));
  await waitFor(() => visiblePanel(p)?.querySelector('.pq-svg .pq-target'));
  const panel = visiblePanel(p);
  expect(panel.querySelector('.pq-svg').dataset.state !== 'labeled', 'quiz drawing has no labels');
  expect(panel.querySelectorAll('.pq-target[role="button"]').length === 5, 'five focusable parts');
  expect([...panel.querySelectorAll('.pq-target[aria-label]')].every((el) => /^Deo slike \d$/.test(el.getAttribute('aria-label'))), 'neutral names');

  // Question 1: a wrong pick first, then the right one → solved but not on the first try.
  let q = pqAnswer(panel, questions);
  const wrongId = q.answer === 'bladder' ? 'urethra' : 'bladder';
  svgClick(p, pqPart(panel, wrongId));
  const wrongLabel = wrongId === 'bladder' ? 'mokraćna bešika' : 'mokraćna cev';
  expect(pqFeedback(panel).includes(`Izabrala si: ${wrongLabel}.`) && pqFeedback(panel).includes(q.hint) && pqFeedback(panel).includes('Pokušaj ponovo'), pqFeedback(panel));
  expect(pqPart(panel, wrongId).classList.contains('is-wrong'), 'wrong part marked');
  svgClick(p, pqPart(panel, q.answer));
  expect(panel.querySelector('.pq-feedback.is-correct') && pqFeedback(panel).includes(q.explanation), 'correct after retry');
  expect(panel.querySelector('.mc-count').textContent === 'Tačno iz prvog pokušaja: 0', 'retry is not first-try');
  byText([...panel.querySelectorAll('.btn')], 'Sledeće pitanje →').click();

  // Question 2: reveal the answer.
  q = pqAnswer(panel, questions);
  byText([...panel.querySelectorAll('.btn')], 'Prikaži rešenje').click();
  expect(pqPart(panel, q.answer).classList.contains('is-correct') && panel.querySelector('.pq-feedback.is-revealed'), 'solution shown');
  svgClick(p, pqPart(panel, q.answer));
  expect(panel.querySelector('.mc-count').textContent === 'Tačno iz prvog pokušaja: 0', 'revealed answer is not counted');
  byText([...panel.querySelectorAll('.btn')], 'Sledeće pitanje →').click();

  // Questions 3–5: right on the first try, the third one with the keyboard.
  for (let i = 0; i < 3; i += 1) {
    q = pqAnswer(panel, questions);
    const part = pqPart(panel, q.answer);
    if (i === 0) {
      const focusable = panel.querySelector(`.pq-target[role="button"][data-pq="${q.answer}"]`);
      focusable.dispatchEvent(new p.win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    } else svgClick(p, part);
    expect(panel.querySelector('.pq-feedback.is-correct'), `correct for "${q.question}"`);
    panel.querySelector('.actions .btn-primary').click();
  }
  expect(panel.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 3/5', panel.querySelector('.result .score').textContent);
  expect(panel.querySelectorAll('.mc-review li').length === 2, 'two questions to review');
  byText([...panel.querySelectorAll('.btn')], 'Ponovi vežbu').click();
  expect(panel.querySelector('.mc-count').textContent === 'Tačno iz prvog pokušaja: 0' && !panel.querySelector('.pq-svg .is-correct'), 'restart clears');
});

await test('BIO_15_01 function quiz highlights the asked organ', async () => {
  const p = await open(`${B15}/urinary-system`);
  p.click(tab(p, 'Prepoznaj funkciju'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-figure .hl-svg .is-active'));
  const panel = visiblePanel(p);
  for (const [answer, id] of [[1, 'kidneys'], [0, 'ureters'], [2, 'bladder'], [1, 'urethra']]) {
    expect(activeIds(panel).join() === id, `highlight ${id}, got ${activeIds(panel)}`);
    panel.querySelectorAll('.mc-option')[answer].click();
    expect(panel.querySelector('.mc-feedback.is-correct'), `answer for ${id}`);
    panel.querySelector('.mc-nav .btn-primary').click();
  }
  expect(panel.querySelector('.mc-score').textContent === '4/4', panel.querySelector('.mc-score').textContent);
});

await test('BIO_15_01 labeling: 4/4 on the shared drawing', async () => {
  const p = await open(`${B15}/urinary-system`);
  p.click(tab(p, 'Obeleži organe'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.il-row select').length === 4);
  const panel = visiblePanel(p);
  const answers = ['Bubrezi', 'Mokraćovodi', 'Mokraćna bešika', 'Mokraćna cev'];
  [...panel.querySelectorAll('.il-row select')].forEach((s, i) => p.choose(s, answers[i]));
  panel.querySelector('.il-panel .btn-primary').click();
  expect(panel.querySelector('.result .score').textContent.includes('4/4'), panel.querySelector('.result .score').textContent);
});

await test('BIO_15_02 pathway: steps set data-step, bladder fills, restart', async () => {
  const p = await open(`${B15}/urine-pathway`);
  await waitFor(() => p.$('.pw-figure .hl-svg'));
  const svgEl = p.$('.pw-figure .hl-svg');
  expect(svgEl.dataset.step === 'kidneys' && svgEl.dataset.state === 'labeled' && p.$$('.pw-step').length === 5, 'starts at kidneys');
  expect(!/\d\.\s*\d\./.test(p.$('.pw-step').textContent), `no double numbering: ${p.$('.pw-step').textContent}`);
  const next = () => p.click(byText(p.$$('.pw-controls .btn'), 'Sledeći korak →'));
  next();
  expect(svgEl.dataset.step === 'ureters' && activeIds(p.doc).join() === 'ureters', 'ureters');
  // The bladder fills with a 2.5 s CSS transition; headless timing of transitions is unreliable,
  // so the transition is switched off here and only the filled end state is checked.
  const fill = svgEl.querySelector('.urine-fill');
  fill.style.transition = 'none';
  next();
  expect(svgEl.dataset.step === 'bladder' && p.text('.pw-info').includes('sakuplja'), 'bladder');
  const scale = () => new p.win.DOMMatrix(p.win.getComputedStyle(fill).transform).d;
  await waitFor(() => scale() > 0.8, 2000);
  next(); next();
  expect(svgEl.dataset.step === 'outside' && p.text('.pw-counter') === 'Korak 5 od 5', 'outside');
  p.click(byText(p.$$('.pw-controls .btn'), 'Vrati na početak'));
  expect(svgEl.dataset.step === 'kidneys' && p.text('.pw-counter') === 'Korak 1 od 5', 'restart to the first step');
});

await test('BIO_15_02 follow the path: found parts stay, drawing follows the urine', async () => {
  const p = await open(`${B15}/urine-pathway`);
  p.click(tab(p, 'Prati put'));
  await waitFor(() => visiblePanel(p)?.querySelector('.pq-svg .pq-target'));
  const panel = visiblePanel(p);
  const drawing = panel.querySelector('.pq-svg');
  svgClick(p, pqPart(panel, 'bladder'));
  expect(pqFeedback(panel).includes('Mokraća ne nastaje u bešici'), 'hint against the bladder misconception');
  svgClick(p, pqPart(panel, 'kidneys'));
  expect(drawing.dataset.step === 'kidneys', 'step follows the correct pick');
  panel.querySelector('.actions .btn-primary').click();
  svgClick(p, pqPart(panel, 'ureters'));
  expect(drawing.dataset.step === 'ureters', 'ureters step');
  expect(pqPart(panel, 'kidneys').classList.contains('is-found') && pqPart(panel, 'ureters').classList.contains('is-found'), 'found parts stay marked');
  panel.querySelector('.actions .btn-primary').click();
  for (const id of ['bladder', 'urethra']) {
    svgClick(p, pqPart(panel, id));
    panel.querySelector('.actions .btn-primary').click();
  }
  expect(panel.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 3/4', panel.querySelector('.result .score').textContent);
});

await test('BIO_15_02 ordering and missing step', async () => {
  const p = await open(`${B15}/urine-pathway`);
  p.click(tab(p, 'Poređaj'));
  await waitFor(() => visiblePanel(p)?.querySelector('.ord-list'));
  byText([...visiblePanel(p).querySelectorAll('.btn-secondary')], 'Prikaži rešenje').click();
  const labels = [...visiblePanel(p).querySelectorAll('.ord-label')].map((l) => l.textContent).join(' → ');
  expect(labels === 'Bubrezi → Mokraćovodi → Mokraćna bešika → Mokraćna cev → Spoljašnja sredina', labels);
  p.click(tab(p, 'Šta nedostaje?'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  const panel = visiblePanel(p);
  panel.querySelectorAll('.mc-option')[0].click();
  expect(panel.querySelector('.mc-feedback:not(.is-correct)')?.textContent.includes('mokraćovodi'), 'wrong answer explained');
});

await test('BIO_15_04 skin explorer: the most specific part wins', async () => {
  const p = await open(`${B15}/skin-anatomy`);
  await waitFor(() => p.$('.xp-svg') && p.$$('.xp-hotspot').length === 12);
  const svgEl = p.$('.xp-svg');
  const clickPart = (id) => svgClick(p, svgEl.querySelector(`[data-source-id="${id}"] *:not(g)`) ?? svgEl.querySelector(`[data-source-id="${id}"]`));
  clickPart('dead-cells');
  expect(p.text('.xp-info h3') === 'Mrtve ćelije', `dead cells, got "${p.text('.xp-info h3')}"`);
  clickPart('fat');
  expect(p.text('.xp-info h3') === 'Masno tkivo', `fat, got "${p.text('.xp-info h3')}"`);
  clickPart('sweat-gland');
  expect(p.text('.xp-info h3') === 'Znojna žlezda', 'sweat gland');
  p.click(byText(p.$$('.xp-hotspot'), 'Pokožica'));
  const active = [...svgEl.querySelectorAll('.is-active')].map((el) => el.dataset.sourceId).sort().join();
  expect(active === 'dead-cells,epidermis,living-cells', `epidermis lights its cells, got ${active}`);
});

await test('BIO_15_04 labeling rounds with distractors', async () => {
  const p = await open(`${B15}/skin-anatomy`);
  p.click(tab(p, 'Obeleži delove'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.il-row select').length === 9);
  const [round1, round2] = visiblePanel(p).querySelectorAll('.md-part');
  const opts = (part) => [...part.querySelector('.il-row select').options].map((o) => o.textContent);
  expect(opts(round1).includes('Znojna žlezda') && opts(round2).includes('Lojna žlezda'), 'each round has a distractor');
  const answers = ['Dlaka', 'Mrtve ćelije', 'Žive ćelije', 'Lojna žlezda', 'Masno tkivo'];
  [...round1.querySelectorAll('.il-row select')].forEach((s, i) => p.choose(s, answers[i]));
  round1.querySelector('.il-panel .btn-primary').click();
  expect(round1.querySelector('.result .score').textContent.includes('5/5'), round1.querySelector('.result .score').textContent);
  byText([...round2.querySelectorAll('.btn')], 'Prikaži rešenje').click();
  expect(round2.querySelectorAll('.il-marker.is-wrong').length === 0, 'solution has no wrong marks');
});

await test('BIO_15_04 find by function: layer question accepts the fat tissue', async () => {
  const p = await open(`${B15}/skin-anatomy`);
  const { questions } = partOf(await loadJson(`${B15}/skin-anatomy`), 'find');
  p.click(tab(p, 'Pronađi po ulozi'));
  await waitFor(() => visiblePanel(p)?.querySelector('.pq-svg .pq-target'));
  const panel = visiblePanel(p);
  for (let i = 0; i < questions.length; i += 1) {
    const q = pqAnswer(panel, questions);
    if (q.answer === 'sweat-gland') {
      svgClick(p, pqPart(panel, 'sebaceous-gland'));
      expect(pqFeedback(panel).includes('Izabrala si: lojna žlezda'), pqFeedback(panel));
    }
    svgClick(p, pqPart(panel, q.accept?.[0] ?? q.answer));
    expect(panel.querySelector('.pq-feedback.is-correct'), `correct for "${q.question}"`);
    panel.querySelector('.actions .btn-primary').click();
  }
  expect(panel.querySelector('.result .score').textContent === `Tačno iz prvog pokušaja: ${questions.length - 1}/${questions.length}`, panel.querySelector('.result .score').textContent);
});

await test('BIO_15_04 sweat or sebaceous gland: 6/6', async () => {
  const p = await open(`${B15}/skin-anatomy`);
  const { items } = partOf(await loadJson(`${B15}/skin-anatomy`), 'glands');
  p.click(tab(p, 'Znojna ili lojna?'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 6);
  const panel = visiblePanel(p);
  for (const item of items) {
    [...panel.querySelectorAll('.mt-item')].find((b) => b.querySelector('.mt-item-label').textContent === item.label).click();
    [...panel.querySelectorAll('.mt-category')].find((b) => b.firstChild.textContent === (item.answer === 'sweat' ? 'Znojna žlezda' : 'Lojna žlezda')).click();
  }
  byText([...panel.querySelectorAll('.btn-primary')], 'Proveri odgovore').click();
  expect(panel.querySelectorAll('.mt-row.is-correct').length === 6, 'all six correct');
});

// ---------------------------------------------------------------- BIO_15 phase 2: filtration, sweating, organs
const tapMatch = (panel, itemLabel, categoryLabel) => {
  [...panel.querySelectorAll('.mt-item')].find((b) => b.querySelector('.mt-item-label').textContent === itemLabel).click();
  [...panel.querySelectorAll('.mt-category')].find((b) => b.firstChild.textContent === categoryLabel).click();
};

await test('BIO_15_03 filtration model: steps, flows, blood cells never in urine', async () => {
  const p = await open(`${B15}/kidney-filtration`);
  await waitFor(() => p.$('.pw-figure .hl-svg'));
  const svgEl = p.$('.pw-figure .hl-svg');
  expect(p.$('.pw-layout.is-wide') && p.$$('.pw-step').length === 5, 'wide layout, 5 steps');
  const shown = (sel) => p.win.getComputedStyle(svgEl.querySelector(sel)).display !== 'none';
  expect(svgEl.dataset.step === 'cells' && shown('.f-cells') && !shown('.f-blood') && !shown('.f-out'), 'cells step: only waste from cells');
  expect(activeIds(p.doc).join() === 'cells', 'cells highlighted');
  const next = () => p.click(byText(p.$$('.pw-controls .btn'), 'Sledeći korak →'));
  next(); next();
  expect(svgEl.dataset.step === 'filter' && shown('.f-filter') && !shown('.f-urine'), 'filter step');
  expect(p.text('.pw-info').includes('viška vode i soli') && p.text('.pw-info').includes('Krvne ćelije'), 'filter explanation');
  next(); next();
  expect(svgEl.dataset.step === 'urine' && shown('.f-urine') && shown('.f-out'), 'urine step shows everything');
  const red = '[fill="#c8323c"]';
  expect(svgEl.querySelectorAll(`.f-filter ${red}, .f-urine ${red}`).length === 0, 'no blood cells go to urine');
  expect(svgEl.querySelectorAll(`.f-out ${red}`).length > 0 && svgEl.querySelectorAll('.f-out [fill="#4a90d9"]').length > 0, 'blood keeps cells and some water');
  expect(svgEl.querySelectorAll('.f-out [fill="#f08a24"]').length === 0, 'cleaned blood carries no waste');
  expect(svgEl.querySelectorAll('.still *').length > 0, 'static particles exist for reduced motion');
});

await test('BIO_15_03 removed or kept: 6/6, wrong answer explained', async () => {
  const p = await open(`${B15}/kidney-filtration`);
  p.click(tab(p, 'Odstranjuje se ili ostaje?'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 6);
  const panel = visiblePanel(p);
  const removed = 'Odstranjuju se mokraćom';
  const kept = 'Zadržavaju se u krvi';
  tapMatch(panel, 'Višak vode', removed);
  tapMatch(panel, 'Višak soli', removed);
  tapMatch(panel, 'Otpadne materije', removed);
  tapMatch(panel, 'Krvne ćelije', removed); // wrong on purpose
  tapMatch(panel, 'Potrebne hranljive materije', kept);
  tapMatch(panel, 'Potrebna količina vode i soli', kept);
  byText([...panel.querySelectorAll('.btn')], 'Proveri odgovore').click();
  const wrong = panel.querySelector('.mt-row.is-wrong .mt-feedback').textContent;
  expect(wrong.includes('Tačno je: Zadržavaju se u krvi') && wrong.includes('ne prelaze u mokraću'), wrong);
  byText([...panel.querySelectorAll('.btn')], 'Pokušaj ponovo').click();
  tapMatch(panel, 'Krvne ćelije', kept);
  byText([...panel.querySelectorAll('.btn')], 'Proveri odgovore').click();
  expect(panel.querySelectorAll('.mt-row.is-correct').length === 6, 'all six correct after retry');
});

await test('BIO_15_03 understanding check 6/6', async () => {
  const p = await open(`${B15}/kidney-filtration`);
  p.click(tab(p, 'Proveri razumevanje'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  const panel = visiblePanel(p);
  for (const answer of [1, 0, 1, 1, 1, 0]) {
    panel.querySelectorAll('.mc-option')[answer].click();
    expect(panel.querySelector('.mc-feedback.is-correct'), `answer ${answer} for "${panel.querySelector('.mc-question').textContent}"`);
    panel.querySelector('.mc-nav .btn-primary').click();
  }
  expect(panel.querySelector('.mc-score').textContent === '6/6', panel.querySelector('.mc-score').textContent);
});

await test('BIO_15_05 sweating: two independent controls drive indicators and drawing', async () => {
  const p = await open(`${B15}/sweating`);
  await waitFor(() => p.$('.cd-svg'));
  const svgEl = p.$('.cd-svg');
  const values = () => p.$$('.cd-value').map((v) => v.textContent).join();
  const pick = (label) => p.click(byText(p.$$('.cd-options .seg'), label));
  expect(values() === 'Malo,Malo,Malo' && svgEl.dataset.temp === 'mild' && svgEl.dataset.activity === 'rest', `start ${values()}`);
  pick('Veoma toplo');
  expect(values() === 'Malo,Umereno,Umereno' && svgEl.dataset.temp === 'hot', `hot at rest: ${values()}`);
  pick('Intenzivno vežbanje');
  expect(values() === 'Mnogo,Mnogo,Mnogo' && svgEl.dataset.sweat === '2' && svgEl.dataset.heat === '2', `hot + intense: ${values()}`);
  expect(p.text('.cd-explain').includes('mnogo znoja'), 'explanation follows');
  expect(p.win.getComputedStyle(svgEl.querySelector('.d2')).display !== 'none', 'many droplets shown');
  pick('Hladno');
  expect(values() === 'Mnogo,Umereno,Umereno', `cold + intense: ${values()}`);
  expect(byText(p.$$('.cd-options .seg'), 'Intenzivno vežbanje').getAttribute('aria-pressed') === 'true', 'activity choice kept');
  pick('Mirovanje');
  expect(p.win.getComputedStyle(svgEl.querySelector('.d2')).display === 'none', 'few droplets when cold and resting');
  expect(!/\d/.test(p.text('.cd-indicators')), 'no invented numbers');
  expect(p.text('.cd-note').includes('Isparavanjem znoja sa površine kože telo gubi toplotu'), 'key sentence shown');
});

await test('BIO_15_05 scenarios 4/4 and odor scene with shower', async () => {
  const p = await open(`${B15}/sweating`);
  p.click(tab(p, 'Scenariji'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  let panel = visiblePanel(p);
  for (const answer of [0, 0, 1, 1]) {
    panel.querySelectorAll('.mc-option')[answer].click();
    expect(panel.querySelector('.mc-feedback.is-correct'), `answer ${answer} for "${panel.querySelector('.mc-question').textContent}"`);
    panel.querySelector('.mc-nav .btn-primary').click();
  }
  expect(panel.querySelector('.mc-score').textContent === '4/4', panel.querySelector('.mc-score').textContent);

  p.click(tab(p, 'Neprijatan miris'));
  await waitFor(() => visiblePanel(p)?.querySelector('.ss-svg'));
  panel = visiblePanel(p);
  const drawing = panel.querySelector('.ss-svg');
  byText([...panel.querySelectorAll('.sim-state')], '3. Miris').click();
  expect(drawing.dataset.state === 'odor' && panel.querySelector('.sim-description').textContent.includes('bakterije razgrađuju'), 'odor step');
  byText([...panel.querySelectorAll('.sim-state')], 'Prikaži efekat tuširanja').click();
  expect(drawing.dataset.state === 'shower' && panel.querySelector('.sim-description').textContent.includes('nisu sve bakterije štetne'), 'shower step');
  expect(p.win.getComputedStyle(drawing.querySelector('.few')).display !== 'none', 'some bacteria stay after the shower');
});

await test('BIO_15_05 human and dog cooling', async () => {
  const p = await open(`${B15}/sweating`);
  p.click(tab(p, 'Kako se pas rashlađuje?'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.xp-hotspot').length === 5);
  const panel = visiblePanel(p);
  svgClick(p, panel.querySelector('.xp-svg [data-source-id="dog-panting"] path'));
  expect(panel.querySelector('.xp-info h3').textContent === 'Pas: dahtanje' && panel.querySelector('.xp-info').textContent.includes('sa jezika'), 'panting explained');
  byText([...panel.querySelectorAll('.xp-hotspot')], 'Pas: jastučići šapa').click();
  expect(panel.querySelector('.xp-info').textContent.includes('glavni način je dahtanje'), 'dogs have some sweat glands, panting is main');
  await waitFor(() => panel.querySelector('.mc-option'));
  for (const answer of [1, 1]) {
    panel.querySelectorAll('.mc-option')[answer].click();
    expect(panel.querySelector('.mc-feedback.is-correct'), `dog answer ${answer}`);
    panel.querySelector('.mc-nav .btn-primary').click();
  }
});

await test('BIO_15_06 organ cards, organ ↔ function 4/4', async () => {
  const p = await open(`${B15}/excretion-functions`);
  await waitFor(() => p.$$('.xp-hotspot').length === 4);
  svgClick(p, p.$('.xp-svg [data-source-id="lungs"] rect'));
  expect(p.text('.xp-info h3') === 'Pluća' && p.text('.xp-info').includes('ugljen-dioksid'), 'lungs card');
  p.click(tab(p, '1. Organ i funkcija'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 4);
  const panel = visiblePanel(p);
  expect(panel.querySelectorAll('.mt-item img.mt-image').length === 4, 'organ cards have pictures');
  tapMatch(panel, 'Bubrezi', 'Filtriraju krv i stvaraju mokraću.');
  tapMatch(panel, 'Koža', 'Izlučuje znoj preko znojnih žlezda.');
  tapMatch(panel, 'Pluća', 'Izbacuju ugljen-dioksid iz organizma.');
  tapMatch(panel, 'Jetra', 'Prerađuje mnoge štetne materije.');
  byText([...panel.querySelectorAll('.btn')], 'Proveri odgovore').click();
  expect(panel.querySelectorAll('.mt-row.is-correct').length === 4, '4/4');
});

await test('BIO_15_06 multi-select roles: partial, explained, retry, first try kept', async () => {
  const p = await open(`${B15}/excretion-functions`);
  p.click(tab(p, '3. Uloge sistema'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.msel-row').length === 8);
  const panel = visiblePanel(p);
  const row = (t) => [...panel.querySelectorAll('.msel-row')].find((r) => r.querySelector('.msel-label').textContent.startsWith(t));
  const tick = (t, on = true) => {
    const input = row(t).querySelector('input');
    if (input.checked !== on) input.click();
  };
  const check = byText([...panel.querySelectorAll('.btn')], 'Proveri odgovor');
  expect(check.disabled, 'check disabled before any tick');
  ['Odstranjuje štetne', 'Reguliše količinu vode', 'Reguliše zapreminu', 'Vari hranu'].forEach((t) => tick(t));
  check.click();
  expect(panel.querySelector('.result .score').textContent === 'Tačno označeno: 6/8', panel.querySelector('.result .score').textContent);
  expect(row('Vari hranu').classList.contains('is-wrong') && row('Vari hranu').textContent.includes('sistem za varenje'), 'wrong tick explained');
  expect(row('Reguliše količinu soli').classList.contains('is-missed') && row('Reguliše količinu soli').textContent.includes('nisi označila'), 'missed statement explained');
  expect(row('Odstranjuje štetne').classList.contains('is-correct'), 'correct tick marked');
  byText([...panel.querySelectorAll('.btn')], 'Pokušaj ponovo').click();
  tick('Vari hranu', false);
  tick('Reguliše količinu soli');
  byText([...panel.querySelectorAll('.btn')], 'Proveri odgovor').click();
  expect(panel.querySelector('.result').textContent.includes('Tačno označeno: 8/8') && panel.querySelector('.result').textContent.includes('Iz prvog pokušaja: 6/8'), panel.querySelector('.result').textContent);
  byText([...panel.querySelectorAll('.btn')], 'Ponovi vežbu').click();
  byText([...panel.querySelectorAll('.btn')], 'Prikaži rešenje').click();
  expect(panel.querySelectorAll('.msel-row.is-correct').length === 4 && panel.querySelector('.result').textContent.includes('Ovo je tačno rešenje'), 'solution shows the 4 roles');
});

await test('BIO_15_06 pathways and organ systems', async () => {
  const p = await open(`${B15}/excretion-functions`);
  p.click(tab(p, '2. Kako se odstranjuju?'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 3);
  let panel = visiblePanel(p);
  tapMatch(panel, 'Ugljen-dioksid', 'Izdisanjem');
  tapMatch(panel, 'Otpadne materije iz krvi', 'Mokrenjem');
  tapMatch(panel, 'Voda i soli iz znojnih žlezda', 'Znojenjem');
  byText([...panel.querySelectorAll('.btn')], 'Proveri odgovore').click();
  expect(panel.querySelectorAll('.mt-row.is-correct').length === 3, '3/3');
  p.click(tab(p, '4. Sistemi organa'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 4);
  panel = visiblePanel(p);
  byText([...panel.querySelectorAll('.btn')], 'Prikaži rešenje').click();
  const rowOf = (label) => [...panel.querySelectorAll('.mt-row')].find((r) => r.querySelector('.mt-select-label').textContent === label);
  expect(rowOf('Sistem za izlučivanje').querySelector('select').selectedOptions[0].textContent.startsWith('Odstranjuje otpadne materije'), 'excretory system function');
});

// ---------------------------------------------------------------- BIO_15 phase 3: animals, cloaca
await test('BIO_15_07 animal scenes: human flow, metanephridia, Malpighian tubules, hydra, sponge', async () => {
  const p = await open(`${B15}/animal-excretion`);
  await waitFor(() => p.$('.xp-svg') && p.$$('.xp-hotspot').length === 4);
  expect(p.$$('.xp-scenes .seg').length === 9, '9 animals to choose from');
  expect(p.$('.xp-svg').dataset.step === 'outside', 'human drawing shows the urine flow');
  const scene = async (label, hotspots) => {
    p.click(byText(p.$$('.xp-scenes .seg'), label));
    await waitFor(() => p.$$('.xp-hotspot').length === hotspots && p.$('.xp-svg')?.dataset.state === 'labeled'
      && byText(p.$$('.xp-scenes .seg'), label).getAttribute('aria-pressed') === 'true');
  };
  await scene('Riba', 4);
  expect(p.text('.xp-info').includes('sistemom organa za razmnožavanje'), 'fish explanation');
  await scene('Ptica', 4);
  p.click(byText(p.$$('.xp-hotspot'), 'Kloaka'));
  expect(p.text('.xp-info').includes('beličastu masu'), 'bird white mass');
  await scene('Kišna glista', 7);
  expect(p.text('.xp-info').includes('levkastim proširenjem'), 'earthworm intro');
  svgClick(p, p.$('.xp-svg [data-source-id="funnel"] path'));
  expect(p.text('.xp-info h3') === 'Levkasto proširenje', `funnel click → ${p.text('.xp-info h3')}`);
  p.click(byText(p.$$('.xp-hotspot'), 'Metanefridija'));
  expect(p.$$('.xp-svg .is-active').length === 3, 'metanephridium highlights tube, funnel and pore');
  await scene('Skakavac', 4);
  expect(p.text('.xp-info').includes('Na jednom kraju su zatvorene, a drugim se ulivaju u crevo'), 'insect intro');
  expect(p.$$('.xp-svg [data-source-id="malpighian"] circle').length === 6, 'six closed tubule ends');
  await scene('Hidra', 5);
  expect(p.text('.xp-info').includes('nema posebne organe'), 'hydra');
  await scene('Sunđer', 4);
  expect(p.text('.xp-info').includes('direktno u vodu'), 'sponge');
});

await test('BIO_15_07 match animals to excretory organs 9/9, counts per group', async () => {
  const p = await open(`${B15}/animal-excretion`);
  p.click(tab(p, 'Poveži i razvrstaj'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 9);
  const panel = visiblePanel(p);
  const answers = { Čovek: 'Bubrezi', Riba: 'Bubrezi', Žaba: 'Bubrezi', Ptica: 'Bubrezi', Gušter: 'Bubrezi',
    'Kišna glista': 'Metanefridije', Skakavac: 'Malpigijevi sudovi', Hidra: 'Nema posebne organe za izlučivanje', Sunđer: 'Nema posebne organe za izlučivanje' };
  for (const [animal, organ] of Object.entries(answers)) tapMatch(panel, animal, organ);
  const count = [...panel.querySelectorAll('.mt-category')].find((b) => b.firstChild.textContent === 'Bubrezi').querySelector('.mt-count').textContent;
  expect(count.includes('5'), `5 animals with kidneys, got ${count}`);
  byText([...panel.querySelectorAll('.btn')], 'Proveri odgovore').click();
  expect(panel.querySelectorAll('.mt-row.is-correct').length === 9, '9/9');
});

await test('BIO_15_07 recognise the system on a picture; metanephridia vs Malpighian', async () => {
  const p = await open(`${B15}/animal-excretion`);
  const json = await loadJson(`${B15}/animal-excretion`);
  p.click(tab(p, 'Prepoznaj na slici'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-qimage'));
  let panel = visiblePanel(p);
  const answerAll = async (questions, count) => {
    for (let i = 0; i < count; i += 1) {
      const img = panel.querySelector('.mc-qimage')?.getAttribute('src') ?? '';
      const text = panel.querySelector('.mc-question').textContent;
      const q = questions.find((x) => (x.image ? img.endsWith(x.image.src) : x.question === text));
      expect(q, `question not found for ${img || text}`);
      panel.querySelectorAll('.mc-option')[q.correct].click();
      expect(panel.querySelector('.mc-feedback.is-correct'), `correct: ${q.question} ${q.image?.src ?? ''}`);
      panel.querySelector('.mc-nav .btn-primary').click();
    }
  };
  const rec = partOf(json, 'recognize').questions;
  expect(!panel.querySelector('.mc-qimage').closest('svg') && panel.querySelector('.mc-qimage').alt.length > 10, 'picture with a description');
  await answerAll(rec, 4);
  expect(panel.querySelector('.mc-score').textContent === '4/4', panel.querySelector('.mc-score').textContent);

  p.click(tab(p, 'Metanefridije ili Malpigijevi sudovi?'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  panel = visiblePanel(p);
  const which = partOf(json, 'which').questions;
  const first = panel.querySelector('.mc-question').textContent;
  await answerAll(which, 7);
  expect(panel.querySelector('.mc-score').textContent === '7/7', panel.querySelector('.mc-score').textContent);
  // Shuffled: over a few restarts the first statement changes.
  let changed = false;
  for (let i = 0; i < 6 && !changed; i += 1) {
    if (!panel.querySelector('.mc-result')) await answerAll(which, 7);
    byText([...panel.querySelectorAll('.btn')], 'Ponovi vežbu').click();
    changed = panel.querySelector('.mc-question').textContent !== first;
  }
  expect(changed, 'question order is shuffled');
});

await test('BIO_15_08 cloaca: each system shows its own flow; labeling 4/4', async () => {
  const p = await open(`${B15}/cloaca`);
  await waitFor(() => p.$('.xp-svg') && p.$$('.xp-hotspot').length === 5);
  const svgEl = p.$('.xp-svg');
  const flowShown = (id) => p.win.getComputedStyle(svgEl.querySelector(`[data-source-id="${id}"] .flow`)).display !== 'none';
  expect(['digestive', 'excretory', 'reproductive'].every(flowShown), 'all flows before a choice');
  p.click(byText(p.$$('.xp-hotspot'), 'Sistem za izlučivanje'));
  expect(flowShown('excretory') && !flowShown('digestive') && !flowShown('reproductive'), 'only the excretory flow');
  p.click(byText(p.$$('.xp-hotspot'), 'Kloaka'));
  expect(['digestive', 'excretory', 'reproductive'].every(flowShown), 'cloaca shows all three flows');
  expect(p.text('.xp-info').includes('zajednički završni deo'), 'definition');

  p.click(tab(p, 'Dopuni dijagram'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.il-row select').length === 4);
  const panel = visiblePanel(p);
  ['Sistem za varenje', 'Sistem za izlučivanje', 'Sistem za razmnožavanje', 'Kloaka']
    .forEach((answer, i) => p.choose(panel.querySelectorAll('.il-row select')[i], answer));
  panel.querySelector('.il-panel .btn-primary').click();
  expect(panel.querySelector('.result .score').textContent.includes('4/4'), panel.querySelector('.result .score').textContent);
});

await test('BIO_15_08 who has a cloaca (no fish card); human vs bird', async () => {
  const p = await open(`${B15}/cloaca`);
  p.click(tab(p, 'Ko ima kloaku?'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 9);
  let panel = visiblePanel(p);
  expect(![...panel.querySelectorAll('.mt-item-label')].some((l) => l.textContent === 'Riba'), 'no generic fish card');
  for (const a of ['Žaba', 'Ptica', 'Gušter', 'Kornjača', 'Krokodil']) tapMatch(panel, a, 'Ima kloaku');
  for (const a of ['Čovek', 'Kišna glista', 'Skakavac']) tapMatch(panel, a, 'Nema kloaku');
  tapMatch(panel, 'Hidra', 'Ima kloaku'); // wrong on purpose
  byText([...panel.querySelectorAll('.btn')], 'Proveri odgovore').click();
  expect(panel.querySelectorAll('.mt-row.is-correct').length === 8 && panel.querySelector('.mt-row.is-wrong .mt-feedback').textContent.includes('Tačno je: Nema kloaku'), '8/9 with explanation');

  p.click(tab(p, 'Čovek i ptica'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.xp-hotspot').length === 5);
  panel = visiblePanel(p);
  byText([...panel.querySelectorAll('.xp-hotspot')], 'Ptica: mokraćovodi').click();
  expect(panel.querySelector('.xp-info').textContent.includes('nemaju mokraćnu bešiku'), 'birds have no bladder');
  tapMatch(panel, 'Mokraćni sistem završava se mokraćnom cevi.', 'Čovek');
  tapMatch(panel, 'Mokraća se sakuplja u mokraćnoj bešici.', 'Čovek');
  tapMatch(panel, 'Mokraćovodi se ulivaju u kloaku.', 'Ptica');
  tapMatch(panel, 'Izlučevine se odstranjuju kroz zajednički završni deo.', 'Ptica');
  tapMatch(panel, 'Izlučevine sadrže beličastu masu koja izlazi zajedno sa izmetom.', 'Ptica');
  byText([...panel.querySelectorAll('.btn')], 'Proveri odgovore').click();
  expect(panel.querySelectorAll('.mt-row.is-correct').length === 5, '5/5');
});

// ---------------------------------------------------------------- BIO_15 phase 4: final assessment
// Answers the current assessment question (right or wrong) using the bank from the JSON.
async function assessmentAnswer(p, bank, right) {
  const text = p.text('.mc-question');
  const q = bank.questions.find((x) => x.question === text);
  expect(q, `unknown assessment question "${text}"`);
  if (q.kind === 'choice') {
    p.$$('.as-body .mc-option')[right ? q.correct : (q.correct + 1) % q.options.length].click();
  } else if (q.kind === 'multi') {
    const wanted = right ? q.correct : [q.options.findIndex((_, i) => !q.correct.includes(i))];
    wanted.forEach((i) => p.$$('.as-body .msel-input')[i].click());
  } else if (q.kind === 'order') {
    if (!right) {
      p.$('.as-body .as-move:not([disabled])').click(); // touched, still (almost surely) wrong
      const now = p.$$('.as-order-label').map((l) => l.textContent);
      if (now.every((l, i) => l === q.items[i])) p.$('.as-body .as-move:not([disabled])').click();
    } else {
      for (let i = 0; i < q.items.length; i += 1) {
        for (;;) {
          const labels = p.$$('.as-order-label').map((l) => l.textContent);
          const j = labels.indexOf(q.items[i]);
          if (j === i) break;
          p.$$('.as-order-row')[j].querySelectorAll('.as-move')[0].click();
        }
      }
    }
  } else if (q.kind === 'label') {
    const markers = p.$$('.as-marker circle:not(.as-anchor)');
    const answers = markers.map((c) => q.labels.find((l) => l.marker.x === Number(c.getAttribute('cx')) && l.marker.y === Number(c.getAttribute('cy'))).answer);
    p.$$('.as-select').forEach((s, i) => p.choose(s, right ? answers[i] : answers[(i + 1) % answers.length]));
  }
  return q;
}

await test('BIO_15_09 sessions cover every topic, include labeling and ordering, no repeats', async () => {
  const p = await open(`${B15}/final-assessment`);
  const bank = await loadJson(`${B15}/final-assessment`);
  expect(bank.questions.length >= 25, 'bank of about 25 questions');
  p.click(byText(p.$$('.btn'), 'Započni proveru'));
  for (let round = 0; round < 3; round += 1) {
    await waitFor(() => p.$('.as-dots'));
    expect(p.$$('.as-dot').length === 15, `15 questions, got ${p.$$('.as-dot').length}`);
    const seen = [];
    for (let i = 0; i < 15; i += 1) {
      const q = await assessmentAnswer(p, bank, true);
      seen.push(q);
      if (i < 14) p.click(p.$('.mc-nav .btn-primary'));
    }
    expect(new Set(seen.map((q) => q.id)).size === 15, 'no repeated question');
    const topics = new Set(seen.map((q) => q.topic));
    expect(bank.topics.every((t) => topics.has(t.id)), `all topics covered, missing ${bank.topics.filter((t) => !topics.has(t.id)).map((t) => t.id)}`);
    expect(seen.some((q) => q.kind === 'label') && seen.some((q) => q.kind === 'order'), 'labeling and ordering included');
    p.click(byText(p.$$('.btn'), 'Predaj proveru'));
    expect(p.text('.result .score') === 'Ukupan rezultat: 15/15', p.text('.result .score'));
    expect(!byText(p.$$('.btn'), 'Ponovi celu proveru').hidden && !p.$$('.btn').some((b) => b.textContent === 'Ponovi pogrešne odgovore'), 'no retry-wrong when all right');
    p.click(byText(p.$$('.btn'), 'Ponovi celu proveru'));
  }
});

await test('BIO_15_09 nothing revealed before submit; scoring, areas, retry wrong answers', async () => {
  const p = await open(`${B15}/final-assessment`);
  const bank = await loadJson(`${B15}/final-assessment`);
  p.click(byText(p.$$('.btn'), 'Započni proveru'));
  await waitFor(() => p.$('.as-dots'));
  const wrongTopics = new Set();
  const wrongIds = [];
  let labelQuestion = null;
  for (let i = 0; i < 15; i += 1) {
    const text = p.text('.mc-question');
    const q = bank.questions.find((x) => x.question === text);
    const right = !(i === 2 || i === 7);
    if (q.kind === 'label') {
      labelQuestion = q;
      const picked = p.$$('.as-select')[0].querySelectorAll('option');
      const names = [...picked].map((o) => o.textContent);
      expect(p.$$('.as-select').length === 6 && ['Znojna žlezda', 'Pokožica', 'Krzno', 'Potkožni sloj'].every((n) => names.includes(n)), `label task: ${names}`);
    }
    await assessmentAnswer(p, bank, right);
    if (!right) { wrongTopics.add(q.topic); wrongIds.push(q.id); }
    expect(!p.$('.mc-feedback, .mc-option.is-correct, .mc-option.is-wrong, .msel-row.is-correct, .result'), 'no correctness shown before submit');
    if (i < 14) {
      p.click(p.$('.mc-nav .btn-primary'));
    }
  }
  expect(labelQuestion, 'label question present');
  expect(p.text('.as-answered').startsWith('Odgovoreno: 15/15'), p.text('.as-answered'));
  p.click(byText(p.$$('.btn'), 'Predaj proveru'));
  expect(p.text('.result .score') === 'Ukupan rezultat: 13/15', p.text('.result .score'));
  const stats = p.$$('.as-stats dd').map((d) => d.textContent).join();
  expect(stats === '13,2,87%', `stats ${stats}`);
  const weak = p.$$('.as-area.is-weak li').map((li) => li.textContent);
  const weakExpected = bank.topics.filter((t) => wrongTopics.has(t.id)).map((t) => t.label);
  expect(weak.join() === weakExpected.join(), `weak areas ${weak} vs ${weakExpected}`);
  expect(p.$$('.as-area.is-strong li').length === 9 - weak.length, 'other areas mastered');
  expect(p.$$('.as-review-item.is-wrong').length === 2 && p.$('.as-review-item.is-wrong').textContent.includes('Tačan odgovor:'), 'wrong answers explained');
  const back = p.$$('a.btn').find((a) => a.textContent === 'Vrati se na lekciju');
  expect(back && back.href.includes('index.html') && back.href.endsWith('#BIO_15') && back.href.includes('theme=light'), `back link ${back?.href}`);

  p.click(byText(p.$$('.btn'), 'Ponovi pogrešne odgovore'));
  await waitFor(() => p.$('.as-dots'));
  expect(p.$$('.as-dot').length === 2, 'retry has only the 2 wrong questions');
  const again = [];
  for (let i = 0; i < 2; i += 1) {
    again.push((await assessmentAnswer(p, bank, true)).id);
    if (i < 1) p.click(p.$('.mc-nav .btn-primary'));
  }
  expect(again.sort().join() === wrongIds.sort().join(), 'same questions as the wrong ones');
  p.click(byText(p.$$('.btn'), 'Predaj proveru'));
  expect(p.text('.result h3') === 'Rezultat ponavljanja' && p.text('.result .score') === 'Ukupan rezultat: 2/2', p.text('.result'));
});

await test('BIO_15 lesson has all nine exercises in order; lesson anchor on the index', async () => {
  const catalog = await (await fetch(new URL('content/catalog.json', BASE))).json();
  const lesson = catalog.lessons.find((l) => l.code === 'BIO_15');
  expect(lesson.exercises.map((e) => e.id.split('/').pop()).join() === 'urinary-system,urine-pathway,kidney-filtration,skin-anatomy,sweating,excretion-functions,animal-excretion,cloaca,final-assessment', 'nine exercises');
  document.querySelector('iframe')?.remove();
  const frame = document.createElement('iframe');
  frame.src = new URL('index.html#BIO_15', BASE).href;
  document.body.append(frame);
  await new Promise((r) => { frame.onload = r; });
  await waitFor(() => frame.contentDocument.getElementById('BIO_15'));
});

// ---------------------------------------------------------------- BIO_12 extension, phase 1a
await test('BIO_12_03 food journey: 8 steps, glands only secrete, legend, restart', async () => {
  const p = await open(`${B12}/food-journey`);
  await waitFor(() => p.$('.pw-figure .hl-svg'));
  const svgEl = p.$('.pw-figure .hl-svg');
  expect(svgEl.dataset.step === 'mouth' && svgEl.dataset.state === 'labeled' && p.$$('.pw-step').length === 8, 'starts in the mouth');
  expect(activeIds(p.doc).sort().join() === 'mouth,salivary-glands', `mouth step: ${activeIds(p.doc)}`);
  expect(p.$$('.pw-legend li, .pw-legend .pw-legend-item').length === 8 || p.text('.pw-legend').includes('sok pankreasa'), 'legend');
  const next = () => p.click(byText(p.$$('.pw-controls .btn'), 'Sledeći korak →'));
  const seen = [svgEl.dataset.step];
  for (let i = 0; i < 7; i += 1) { next(); seen.push(svgEl.dataset.step); }
  expect(seen.join() === 'mouth,pharynx,esophagus,stomach,duodenum,small-intestine,large-intestine,anus', seen.join());
  p.click(p.$$('.pw-step')[4]);
  expect(svgEl.dataset.step === 'duodenum' && p.text('.pw-info').includes('žuč i sokovi pankreasa') && p.text('.pw-info').includes('Hrana ne prolazi kroz jetru'), 'duodenum step');
  const visible = (cls) => [...svgEl.querySelectorAll(`.${cls}`)].some((g) => p.win.getComputedStyle(g).display !== 'none');
  expect(visible('flow-bile') && visible('flow-panc') && visible('flow-duod') && !visible('flow-si'), 'bile and pancreatic juice flow in the duodenum step');
  // Food (the bolus) only ever moves along the digestive tube, never through the glands.
  const foodPaths = [...svgEl.querySelectorAll('.flow-mouth, .flow-pharynx, .flow-esoph, .flow-stomach, .flow-duod, .flow-si, .flow-large, .flow-anus')]
    .flatMap((g) => [...g.querySelectorAll('mpath')].map((m) => m.getAttribute('href')));
  expect(foodPaths.length && foodPaths.every((h) => !/bile|panc|sal|subm/.test(h)), `food paths ${[...new Set(foodPaths)]}`);
  p.click(byText(p.$$('.pw-controls .btn'), 'Vrati na početak'));
  expect(svgEl.dataset.step === 'mouth', 'restart');
});

await test('BIO_12_03 order the organs (basic and with the duodenum); where does it happen', async () => {
  const p = await open(`${B12}/food-journey`);
  const json = await loadJson(`${B12}/food-journey`);
  p.click(tab(p, 'Poređaj organe'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.ord-item').length === 15);
  const panel = visiblePanel(p);
  const parts = json.modes.find((m) => m.id === 'order').parts;
  const lists = [...panel.querySelectorAll('.md-part')];
  parts.forEach((part, k) => {
    const labelsOf = () => [...lists[k].querySelectorAll('.ord-item .ord-label, .ord-item')].map((el) => el.querySelector('.ord-label')?.textContent ?? el.textContent);
    const target = part.correctOrder.map((id) => part.items.find((i) => i.id === id).label);
    target.forEach((label, t) => {
      for (let guard = 0; guard < 20; guard += 1) {
        const items = [...lists[k].querySelectorAll('.ord-item')];
        const idx = items.findIndex((el) => el.textContent.includes(label));
        if (idx <= t) break;
        items[idx].querySelectorAll('.ord-move')[0].click();
      }
    });
    lists[k].querySelector('.actions .btn-primary').click();
    const score = lists[k].querySelector('.result .score').textContent;
    expect(score === `Tačno postavljeno: ${target.length}/${target.length}`, `order ${k}: ${score} ${labelsOf()}`);
  });

  p.click(tab(p, 'Gde se šta događa?'));
  await waitFor(() => visiblePanel(p)?.querySelector('.pq-svg .pq-target'));
  const quiz = visiblePanel(p);
  const { questions } = partOf(json, 'where');
  for (let i = 0; i < questions.length; i += 1) {
    const q = pqAnswer(quiz, questions);
    if (q.question === 'Gde se završava varenje hrane?') svgClick(p, pqPart(quiz, 'duodenum')); // also accepted
    else if (q.answer === 'duodenum') {
      svgClick(p, pqPart(quiz, 'small-intestine'));
      expect(quiz.querySelector('.pq-feedback') && !quiz.querySelector('.pq-feedback.is-correct'), 'duodenum question wants the duodenum');
      svgClick(p, pqPart(quiz, 'duodenum'));
    } else svgClick(p, pqPart(quiz, q.answer));
    expect(quiz.querySelector('.pq-feedback.is-correct'), `correct for "${q.question}"`);
    quiz.querySelector('.actions .btn-primary').click();
  }
  expect(quiz.querySelector('.result .score').textContent === `Tačno iz prvog pokušaja: ${questions.length - 1}/${questions.length}`, quiz.querySelector('.result .score').textContent);
});

await test('BIO_12_04 teeth: one tooth selects its whole type, labeling 4/4, function quiz, animals', async () => {
  const p = await open(`${B12}/teeth`);
  await waitFor(() => p.$('.xp-svg') && p.$$('.xp-hotspot').length === 4);
  const svgEl = p.$('.xp-svg');
  const types = { incisors: 8, canines: 4, premolars: 8, molars: 12 };
  for (const [id, n] of Object.entries(types)) {
    expect(svgEl.querySelectorAll(`[data-source-id="${id}"] > g`).length === n, `${n} ${id}`);
  }
  svgClick(p, svgEl.querySelector('[data-source-id="canines"] > g path'));
  expect(p.text('.xp-info h3') === 'Očnjaci' && p.text('.xp-info').includes('Kidaju hranu.'), p.text('.xp-info'));
  const xpActive = [...svgEl.querySelectorAll('.is-active')].map((el) => el.dataset.sourceId);
  expect(xpActive.join() === 'canines', `canines highlighted: ${xpActive}`);
  expect(p.text('.xp-cards').includes('Mlečni zubi: 20 zuba') && p.text('.xp-cards').includes('28–32'), 'milk and permanent teeth');

  p.click(tab(p, 'Obeleži zube'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.il-row select').length === 4);
  let panel = visiblePanel(p);
  ['Sekutići', 'Očnjaci', 'Pretkutnjaci', 'Kutnjaci'].forEach((a, i) => p.choose(panel.querySelectorAll('.il-row select')[i], a));
  panel.querySelector('.il-panel .btn-primary').click();
  expect(panel.querySelector('.result .score').textContent.includes('4/4'), panel.querySelector('.result .score').textContent);

  p.click(tab(p, 'Zub prema funkciji'));
  await waitFor(() => visiblePanel(p)?.querySelector('.pq-svg .pq-target'));
  panel = visiblePanel(p);
  const { questions } = partOf(await loadJson(`${B12}/teeth`), 'function');
  for (let i = 0; i < questions.length; i += 1) {
    const q = pqAnswer(panel, questions);
    svgClick(p, pqPart(panel, q.question.includes('široku površinu') ? 'premolars' : q.answer)); // premolars also grind
    expect(panel.querySelector('.pq-feedback.is-correct'), `correct for "${q.question}"`);
    panel.querySelector('.actions .btn-primary').click();
  }
  expect(panel.querySelector('.result .score').textContent === `Tačno iz prvog pokušaja: ${questions.length}/${questions.length}`, 'function quiz');

  p.click(tab(p, 'Uporedi životinje'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.xp-hotspot').length === 3);
  panel = visiblePanel(p);
  byText([...panel.querySelectorAll('.xp-hotspot')], 'Krava – biljojed').click();
  expect(panel.querySelector('.xp-info').textContent.includes('nema gornje sekutiće'), 'cow info');
});

await test('BIO_12_05 salivary glands: three pairs, labeling, find by position, functions of saliva', async () => {
  const p = await open(`${B12}/salivary-glands`);
  await waitFor(() => p.$('.xp-svg') && p.$$('.xp-hotspot').length === 4);
  const svgEl = p.$('.xp-svg');
  for (const id of ['parotid', 'submandibular', 'sublingual']) {
    expect(svgEl.querySelectorAll(`[data-source-id="${id}"] > path[fill]:not([fill="none"])`).length === 2, `${id} is a pair`);
  }
  svgClick(p, svgEl.querySelector('[data-source-id="parotid"] > path[fill]:not([fill="none"])'));
  expect(p.text('.xp-info h3') === 'Doušne žlezde' && p.text('.xp-info').includes('ispred i ispod uha'), p.text('.xp-info'));

  p.click(tab(p, 'Obeleži'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.il-row select').length === 3);
  let panel = visiblePanel(p);
  ['Doušna žlezda', 'Podjezična žlezda', 'Podvilična žlezda'].forEach((a, i) => p.choose(panel.querySelectorAll('.il-row select')[i], a));
  panel.querySelector('.il-panel .btn-primary').click();
  expect(panel.querySelector('.result .score').textContent.includes('3/3'), panel.querySelector('.result .score').textContent);

  p.click(tab(p, 'Pronađi žlezdu'));
  await waitFor(() => visiblePanel(p)?.querySelector('.pq-svg .pq-target'));
  panel = visiblePanel(p);
  const { questions } = partOf(await loadJson(`${B12}/salivary-glands`), 'find');
  for (let i = 0; i < questions.length; i += 1) {
    svgClick(p, pqPart(panel, pqAnswer(panel, questions).answer));
    panel.querySelector('.actions .btn-primary').click();
  }
  expect(panel.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 3/3', 'find 3/3');

  p.click(tab(p, 'Uloga pljuvačke'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.msel-input').length === 6);
  panel = visiblePanel(p);
  const statements = partOf(await loadJson(`${B12}/salivary-glands`), 'saliva').statements;
  [...panel.querySelectorAll('.msel-row')].forEach((row) => {
    const s = statements.find((x) => row.textContent.includes(x.text));
    if (s.correct) row.querySelector('.msel-input').click();
  });
  byText([...panel.querySelectorAll('.btn')], 'Proveri odgovor').click();
  expect(panel.querySelector('.result .score').textContent === 'Tačno označeno: 6/6', panel.querySelector('.result .score').textContent);
});

// ---------------------------------------------------------------- BIO_12 extension, phase 1b
const answerPanelQuiz = (panel, correct) => {
  for (const c of correct) {
    panel.querySelectorAll('.mc-option')[c].click();
    panel.querySelector('.mc-nav .btn-primary').click();
  }
  return panel.querySelector('.mc-score')?.textContent;
};

await test('BIO_12_06 swallowing: breathing and swallowing routes, epiglottis covers the larynx only', async () => {
  const p = await open(`${B12}/swallowing`);
  await waitFor(() => p.$('.pw-figure .hl-svg'));
  const svgEl = p.$('.pw-figure .hl-svg');
  const shown = (sel) => [...svgEl.querySelectorAll(sel)].some((g) => p.win.getComputedStyle(g).display !== 'none');
  expect(svgEl.dataset.route === 'breathing' && svgEl.dataset.step === 'air-nose' && p.$$('.pw-step').length === 4, 'starts with breathing');
  expect(shown('.flow-air') && !shown('.flow-sw-pharynx'), 'air arrows while breathing');
  const next = () => p.click(byText(p.$$('.pw-controls .btn'), 'Sledeći korak →'));
  const seen = [svgEl.dataset.step];
  for (let i = 0; i < 3; i += 1) { next(); seen.push(svgEl.dataset.step); }
  expect(seen.join() === 'air-nose,air-pharynx,air-larynx,air-trachea', seen.join());
  const flap = svgEl.querySelector('.epi-flap');
  expect(p.win.getComputedStyle(flap).transform === 'none', 'epiglottis is up while breathing');
  flap.style.transition = 'none'; // check the end position, not the CSS transition

  p.click(byText(p.$$('.pw-routes .seg'), 'Gutanje'));
  expect(svgEl.dataset.route === 'swallowing' && svgEl.dataset.step === 'sw-mouth' && p.$$('.pw-step').length === 3, 'swallowing route');
  expect(!shown('.flow-air') && shown('.flow-sw-mouth'), 'bolus in the mouth, no air');
  next();
  expect(svgEl.dataset.step === 'sw-pharynx' && p.text('.pw-info').includes('grkljanski poklopac pomaže da hrana ne dospe u disajne puteve'), 'pharynx step');
  expect(p.win.getComputedStyle(flap).transform !== 'none', 'epiglottis folds down while swallowing');
  // The folded flap covers the entrance to the larynx, not the esophagus.
  const box = (el) => el.getBoundingClientRect();
  const fb = box(flap); const lb = box(svgEl.querySelector('[data-source-id="larynx"]')); const eb = box(svgEl.querySelector('[data-source-id="esophagus"]'));
  expect(fb.right <= eb.left + 2 && fb.left < lb.right, `flap ${Math.round(fb.left)}–${Math.round(fb.right)}, esophagus from ${Math.round(eb.left)}`);
  next();
  expect(svgEl.dataset.step === 'sw-esophagus' && shown('.flow-sw-esoph'), 'esophagus step');
});

await test('BIO_12_06 swallowing practice: find on the picture, labeling 7/7, misconceptions', async () => {
  const p = await open(`${B12}/swallowing`);
  const json = await loadJson(`${B12}/swallowing`);
  p.click(tab(p, 'Pronađi na slici'));
  await waitFor(() => visiblePanel(p)?.querySelector('.pq-svg .pq-target'));
  let panel = visiblePanel(p);
  const { questions } = partOf(json, 'find');
  for (let i = 0; i < questions.length; i += 1) {
    const q = pqAnswer(panel, questions);
    if (q.answer === 'epiglottis') {
      svgClick(p, pqPart(panel, 'esophagus'));
      expect(!panel.querySelector('.pq-feedback.is-correct'), 'esophagus is not the answer for the epiglottis question');
    }
    svgClick(p, pqPart(panel, q.answer));
    expect(panel.querySelector('.pq-feedback.is-correct'), `correct for "${q.question}"`);
    panel.querySelector('.actions .btn-primary').click();
  }
  expect(panel.querySelector('.result .score').textContent === `Tačno iz prvog pokušaja: ${questions.length - 1}/${questions.length}`, panel.querySelector('.result .score').textContent);

  p.click(tab(p, 'Obeleži'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.il-row select').length === 7);
  panel = visiblePanel(p);
  partOf(json, 'label').labels.forEach((l, i) => p.choose(panel.querySelectorAll('.il-row select')[i], l.answer));
  panel.querySelector('.il-panel .btn-primary').click();
  expect(panel.querySelector('.result .score').textContent.includes('7/7'), panel.querySelector('.result .score').textContent);

  p.click(tab(p, 'Proveri razumevanje'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  panel = visiblePanel(p);
  const mc = partOf(json, 'check').questions;
  expect(mc[0].options[mc[0].correct].includes('ulaza u grkljan') && new Set(mc.map((q) => q.correct)).size > 1, 'correct answers are not always first');
  const score = answerPanelQuiz(panel, mc.map((q) => q.correct));
  expect(score === `${mc.length}/${mc.length}`, `mc score ${score}`);
});

await test('BIO_12_07 tongue: three zoom levels, functions, no tongue map', async () => {
  const p = await open(`${B12}/tongue`);
  await waitFor(() => p.$('.xp-svg') && p.$$('.xp-hotspot').length === 3);
  const scenes = p.$$('.xp-scenes .seg');
  expect(scenes.length === 3, '3 zoom levels');
  svgClick(p, p.$('.xp-svg [data-source-id="papillae"] circle'));
  expect(p.text('.xp-info h3') === 'Gustativne kvržice', p.text('.xp-info'));
  expect(p.text('.xp-cards').includes('mapa jezika') && p.text('.xp-cards').includes('nije tačna'), 'tongue map card');
  p.click(scenes[1]);
  await waitFor(() => p.$('.xp-svg [data-source-id="taste-buds"]'));
  byText(p.$$('.xp-hotspot'), 'Strukture sa receptorima za ukus').click();
  expect(p.text('.xp-info').includes('primaju nadražaje ukusa'), 'taste buds');
  p.click(scenes[2]);
  await waitFor(() => p.$('.xp-svg [data-source-id="receptors"]'));
  byText(p.$$('.xp-hotspot'), 'Nerv – signal ka mozgu').click();
  expect(p.text('.xp-info').includes('do mozga'), 'nerve to the brain');

  p.click(tab(p, 'Uloge jezika'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.msel-input').length === 7);
  let panel = visiblePanel(p);
  const json = await loadJson(`${B12}/tongue`);
  const statements = partOf(json, 'functions').statements;
  expect(statements.filter((s) => s.correct).length === 4, '4 correct functions');
  [...panel.querySelectorAll('.msel-row')].forEach((row) => {
    if (statements.find((x) => row.textContent.includes(x.text)).correct) row.querySelector('.msel-input').click();
  });
  byText([...panel.querySelectorAll('.btn')], 'Proveri odgovor').click();
  expect(panel.querySelector('.result .score').textContent === 'Tačno označeno: 7/7', panel.querySelector('.result .score').textContent);

  p.click(tab(p, 'Proveri razumevanje'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  panel = visiblePanel(p);
  const mc = partOf(json, 'check').questions;
  expect(answerPanelQuiz(panel, mc.map((q) => q.correct)) === `${mc.length}/${mc.length}`, 'tongue quiz');
});

await test('BIO_12_08 accessory organs: bile, pancreatic juice and hormones go the right way', async () => {
  const p = await open(`${B12}/accessory-organs`);
  await waitFor(() => p.$('.pw-figure .hl-svg'));
  const svgEl = p.$('.pw-figure .hl-svg');
  const shown = (sel) => [...svgEl.querySelectorAll(sel)].some((g) => p.win.getComputedStyle(g).display !== 'none');
  const hrefs = (sel) => [...svgEl.querySelectorAll(`${sel} mpath`)].map((m) => m.getAttribute('href'));
  expect(svgEl.dataset.step === 'liver' && shown('.flow-bile-liver') && !shown('.flow-food'), 'liver: bile only');
  const next = () => p.click(byText(p.$$('.pw-controls .btn'), 'Sledeći korak →'));
  next();
  expect(svgEl.dataset.step === 'gallbladder' && p.text('.pw-info').includes('skladišti i koncentriše žuč') && p.text('.pw-info').includes('ne stvara'), 'gallbladder');
  next();
  expect(svgEl.dataset.step === 'pancreas' && shown('.flow-panc') && shown('.flow-horm'), 'pancreas: juice and hormones');
  // Hormones go into the blood vessel, never into the duodenum; the food path never enters a gland.
  const horm = svgEl.querySelector('[id$="p-horm"]');
  expect(horm && horm.getAttribute('d').endsWith('L598,470'), 'hormones end in the blood vessel');
  expect(hrefs('.flow-food').every((h) => /food/.test(h)), 'food path');
  next();
  expect(svgEl.dataset.step === 'duodenum' && shown('.flow-food') && shown('.flow-bile-gb') && shown('.flow-panc') && !shown('.flow-horm'), 'duodenum: food, bile and juice mix; no hormones');
});

await test('BIO_12_08 bile demo, find the organ, matching and checks', async () => {
  const p = await open(`${B12}/accessory-organs`);
  const json = await loadJson(`${B12}/accessory-organs`);
  p.click(tab(p, 'Dejstvo žuči'));
  await waitFor(() => p.$('.ss-svg') && p.$$('.sim-state').length === 3);
  const state = () => p.$('.ss-svg').dataset.state;
  expect(state() === 'fat' && p.text('.sim-info').includes('Mala'), 'one big droplet, small surface');
  p.click(byText(p.$$('.sim-state'), 'Dodaj žuč'));
  expect(state() === 'bile' && p.text('.sim-description').includes('Žuč usitnjava velike kapljice masti') && p.text('.sim-info').includes('Velika'), 'bile emulsifies');
  expect(p.text('.sim-info').includes('nije hemijsko varenje'), 'bile is not chemical digestion');
  p.click(byText(p.$$('.sim-state'), 'Dodaj enzime'));
  expect(state() === 'enzymes' && p.text('.sim-description').includes('hemijski razlažu'), 'enzymes digest');
  p.click(byText(p.$$('.sim-controls .btn'), 'Vrati na početak'));
  expect(state() === 'fat', 'restart');

  p.click(tab(p, 'Pronađi organ'));
  await waitFor(() => visiblePanel(p)?.querySelector('.pq-svg .pq-target'));
  let panel = visiblePanel(p);
  const { questions } = partOf(json, 'find');
  for (let i = 0; i < questions.length; i += 1) {
    const q = pqAnswer(panel, questions);
    if (q.answer === 'liver') {
      svgClick(p, pqPart(panel, 'gallbladder'));
      expect(!panel.querySelector('.pq-feedback.is-correct'), 'the gallbladder does not make bile');
    }
    svgClick(p, pqPart(panel, q.answer));
    expect(panel.querySelector('.pq-feedback.is-correct'), `correct for "${q.question}"`);
    panel.querySelector('.actions .btn-primary').click();
  }
  expect(panel.querySelector('.result .score').textContent === `Tačno iz prvog pokušaja: ${questions.length - 1}/${questions.length}`, panel.querySelector('.result .score').textContent);

  p.click(tab(p, 'Poveži'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 4);
  panel = visiblePanel(p);
  const m = partOf(json, 'match');
  for (const item of m.items) tapMatch(panel, item.label, m.categories.find((c) => c.id === item.answer).label);
  byText([...panel.querySelectorAll('.btn')], 'Proveri odgovore').click();
  expect(panel.querySelector('.result .score').textContent.includes('4/4'), panel.querySelector('.result .score').textContent);

  p.click(tab(p, 'Proveri razumevanje'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  panel = visiblePanel(p);
  const mc = partOf(json, 'check').questions;
  expect(answerPanelQuiz(panel, mc.map((q) => q.correct)) === `${mc.length}/${mc.length}`, 'accessory quiz');
});

// ---------------------------------------------------------------- BIO_12 extension, phase 1c
await test('BIO_12_09 insulin and glucagon: situation, wrong answer explained, result only after the right hormone', async () => {
  const p = await open(`${B12}/blood-sugar`);
  await waitFor(() => p.$('.cd-svg') && p.$$('.sc-scenario').length === 2);
  const svgEl = p.$('.cd-svg');
  const level = () => p.text('.cd-value');
  const shown = (sel) => [...svgEl.querySelectorAll(sel)].some((g) => p.win.getComputedStyle(g).display !== 'none');
  expect(svgEl.dataset.state === 'start' && level() === 'Uobičajen', 'starts at the usual level');
  expect(p.text('.xp-cards').includes('INSULIN ↓ šećer u krvi') && p.text('.xp-cards').includes('GLUKAGON ↑ šećer u krvi'), 'memory aid');
  expect(!/\d/.test(p.text('.cd-indicator')), 'no numbers in the indicator');

  p.click(byText(p.$$('.sc-scenario'), 'Pojeo/la si obrok'));
  expect(svgEl.dataset.state === 'meal' && level() === 'Povišen' && shown('.f-meal'), 'after a meal the level rises');
  expect(p.text('.sc-q') === 'Koji hormon pomaže da se nivo šećera u krvi smanji?', p.text('.sc-q'));
  p.click(byText(p.$$('.sc-option'), 'Glukagon'));
  expect(p.$('.pq-feedback.is-wrong') && svgEl.dataset.state === 'meal' && level() === 'Povišen', 'wrong answer keeps the situation');
  p.click(byText(p.$$('.sc-option'), 'Insulin'));
  expect(svgEl.dataset.state === 'insulin' && level() === 'Uobičajen' && shown('.f-ins') && shown('.cell-glu'), 'insulin: glucose into cells');
  expect(p.text('.pq-feedback.is-correct').includes('pomaže ćelijama da preuzmu glukozu'), 'insulin explanation');

  p.click(byText(p.$$('.sc-scenario'), 'Prošlo je nekoliko sati od obroka'));
  expect(svgEl.dataset.state === 'fasting' && level() === 'Nizak' && !p.$('.pq-feedback:not([hidden])'), 'between meals the level falls');
  p.click(byText(p.$$('.sc-option'), 'Glukagon'));
  expect(svgEl.dataset.state === 'glucagon' && level() === 'Uobičajen' && shown('.f-gcg'), 'glucagon: the liver releases glucose');
  expect(p.$$('.sc-scenario.is-done').length === 2, 'both situations done');
  p.click(byText(p.$$('.sc-buttons .btn'), 'Vrati na početak'));
  expect(svgEl.dataset.state === 'start' && level() === 'Uobičajen' && !p.$('.sc-q'), 'restart');
});

await test('BIO_12_09 insulin, glucagon or both; checks', async () => {
  const p = await open(`${B12}/blood-sugar`);
  const json = await loadJson(`${B12}/blood-sugar`);
  p.click(tab(p, 'Insulin ili glukagon?'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 8);
  let panel = visiblePanel(p);
  const m = partOf(json, 'sort');
  expect(m.items.find((i) => i.label === 'Luči ga pankreas.').answer === 'both', 'both hormones come from the pancreas');
  for (const item of m.items) tapMatch(panel, item.label, m.categories.find((c) => c.id === item.answer).label);
  byText([...panel.querySelectorAll('.btn')], 'Proveri odgovore').click();
  expect(panel.querySelector('.result .score').textContent.includes('8/8'), panel.querySelector('.result .score').textContent);

  p.click(tab(p, 'Proveri razumevanje'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  panel = visiblePanel(p);
  const mc = partOf(json, 'check').questions;
  expect(answerPanelQuiz(panel, mc.map((q) => q.correct)) === `${mc.length}/${mc.length}`, 'hormone quiz');
});

await test('BIO_12_10 villi: three zoom levels, nutrients into blood (fats into lymph), surface comparison', async () => {
  const p = await open(`${B12}/villi`);
  await waitFor(() => p.$('.xp-svg') && p.$$('.xp-hotspot').length === 3);
  const scenes = p.$$('.xp-scenes .seg');
  expect(scenes.length === 3, '3 zoom levels');
  byText(p.$$('.xp-hotspot'), 'Tanko crevo').click();
  expect(p.$('.xp-svg [data-source-id="small-intestine"].is-active'), 'small intestine highlighted');
  p.click(scenes[1]);
  await waitFor(() => p.$('.xp-svg [data-source-id="villi"]'));
  byText(p.$$('.xp-hotspot'), 'Crevne resice').click();
  expect(p.text('.xp-info').includes('površina'), 'villi enlarge the surface');
  p.click(scenes[2]);
  await waitFor(() => p.$('.xp-svg [data-source-id="lymph-vessel"]'));
  expect(p.text('.xp-info').includes('Krv i limfa zatim učestvuju u njihovom transportu'), 'villus intro');
  const svgEl = p.$('.xp-svg');
  const motionInto = (pid) => svgEl.querySelector(`[data-source-id="${pid}"]`).getAttribute('d');
  expect(motionInto('p-blood').startsWith('M350') && motionInto('p-lymph').startsWith('M300'), 'blood and lymph paths');
  const kinds = (pid) => [...svgEl.querySelectorAll('animateMotion')].filter((a) => a.querySelector('mpath').getAttribute('href').endsWith(`-${pid}`)).map((a) => a.parentElement.getAttribute('fill'));
  expect(kinds('p-lymph').every((f) => f === '#f7e36a') && !kinds('p-blood').includes('#f7e36a'), 'fats into lymph, glucose and amino acids into blood');

  p.click(tab(p, 'Ravna površina ili resice?'));
  await waitFor(() => p.$('.md-panel:not([hidden]) .ss-svg'));
  const panel = visiblePanel(p);
  const ss = panel.querySelector('.ss-svg');
  const visibleSpots = (cls) => [...ss.querySelectorAll(`.${cls}`)];
  expect(ss.dataset.state === 'models', 'models first');
  byText([...panel.querySelectorAll('.sim-state')], 'Uporedi površine').click();
  expect(ss.dataset.state === 'compare' && panel.querySelector('.sim-description').textContent.startsWith('Crevne resice povećavaju površinu'), 'compare');
  expect(visibleSpots('spot-villi').length > 3 * visibleSpots('spot-flat').length, 'many more absorption spots on the villi model');
  expect(!/\d/.test(panel.querySelector('.sim-info').textContent), 'no invented numbers');
});

await test('BIO_12_10 villi practice: path of nutrients, five questions', async () => {
  const p = await open(`${B12}/villi`);
  const json = await loadJson(`${B12}/villi`);
  p.click(tab(p, 'Put hranljivih materija'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.ord-item').length === 5);
  const panel0 = visiblePanel(p);
  const part = partOf(json, 'order');
  part.correctOrder.map((id) => part.items.find((i) => i.id === id).label).forEach((label, t) => {
    for (let guard = 0; guard < 10; guard += 1) {
      const items = [...panel0.querySelectorAll('.ord-item')];
      const idx = items.findIndex((el) => el.textContent.includes(label));
      if (idx <= t) break;
      items[idx].querySelectorAll('.ord-move')[0].click();
    }
  });
  panel0.querySelector('.actions .btn-primary').click();
  expect(panel0.querySelector('.result .score').textContent === 'Tačno postavljeno: 5/5', panel0.querySelector('.result .score').textContent);

  p.click(tab(p, 'Proveri razumevanje'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  const mc = partOf(json, 'check').questions;
  expect(mc.length === 5 && answerPanelQuiz(visiblePanel(p), mc.map((q) => q.correct)) === '5/5', 'villi quiz');
});

await test('BIO_12_11 large intestine: water absorbed, feces formed, E. coli, not all bacteria harmful', async () => {
  const p = await open(`${B12}/large-intestine`);
  await waitFor(() => p.$('.pw-figure .hl-svg'));
  const svgEl = p.$('.pw-figure .hl-svg');
  const shown = (sel) => [...svgEl.querySelectorAll(sel)].some((g) => p.win.getComputedStyle(g).display !== 'none');
  const next = () => p.click(byText(p.$$('.pw-controls .btn'), 'Sledeći korak →'));
  expect(svgEl.dataset.step === 'enter' && shown('.f-in'), 'contents enter');
  next();
  expect(svgEl.dataset.step === 'water' && shown('.f-water') && p.text('.pw-info').includes('voda'), 'water absorbed');
  next();
  expect(svgEl.dataset.step === 'bacteria' && p.text('.pw-info').includes('vitamina'), 'bacteria and vitamins');
  next();
  expect(svgEl.dataset.step === 'feces' && shown('.f-out') && p.text('.pw-info').includes('U debelom crevu upija se voda, a od nesvarenih ostataka hrane formira se izmet.'), 'feces');

  p.click(tab(p, 'Bakterije pod lupom'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.xp-hotspot').length === 3);
  let panel = visiblePanel(p);
  byText([...panel.querySelectorAll('.xp-hotspot')], 'Ešerihija koli — Escherichia coli').click();
  expect(panel.querySelector('.xp-info').textContent.includes('neki sojevi mogu izazvati bolest'), 'E. coli');
  expect(panel.querySelector('.xp-cards').textContent.includes('Nisu sve bakterije štetne'), 'not all bacteria are harmful');

  const json = await loadJson(`${B12}/large-intestine`);
  p.click(tab(p, 'Tačno ili netačno?'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.msel-input').length === 6);
  panel = visiblePanel(p);
  const statements = partOf(json, 'truths').statements;
  expect(!statements.find((s) => s.text.startsWith('Sve bakterije')).correct, '"all bacteria are harmful" is false');
  [...panel.querySelectorAll('.msel-row')].forEach((row) => {
    if (statements.find((x) => row.textContent.includes(x.text)).correct) row.querySelector('.msel-input').click();
  });
  byText([...panel.querySelectorAll('.btn')], 'Proveri odgovor').click();
  expect(panel.querySelector('.result .score').textContent === 'Tačno označeno: 6/6', panel.querySelector('.result .score').textContent);

  p.click(tab(p, 'Proveri razumevanje'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  const mc = partOf(json, 'check').questions;
  expect(answerPanelQuiz(visiblePanel(p), mc.map((q) => q.correct)) === `${mc.length}/${mc.length}`, 'large intestine quiz');
});

// ---------------------------------------------------------------- BIO_12 extension, phase 2
const orderPanel = (panel, part) => {
  part.correctOrder.map((id) => part.items.find((i) => i.id === id).label).forEach((label, t) => {
    for (let guard = 0; guard < 12; guard += 1) {
      const items = [...panel.querySelectorAll('.ord-item')];
      const idx = items.findIndex((el) => el.textContent.includes(label));
      if (idx <= t) break;
      items[idx].querySelectorAll('.ord-move')[0].click();
    }
  });
  panel.querySelector('.actions .btn-primary').click();
  return panel.querySelector('.result .score').textContent;
};
const tickCorrect = (p, panel, statements) => {
  [...panel.querySelectorAll('.msel-row')].forEach((row) => {
    if (statements.find((x) => row.textContent.includes(x.text)).correct) row.querySelector('.msel-input').click();
  });
  byText([...panel.querySelectorAll('.btn')], 'Proveri odgovor').click();
  return panel.querySelector('.result .score').textContent;
};
const matchAll = (panel, m) => {
  for (const item of m.items) tapMatch(panel, item.label, m.categories.find((c) => c.id === item.answer).label);
  byText([...panel.querySelectorAll('.btn')], 'Proveri odgovore').click();
  return panel.querySelector('.result .score').textContent;
};

await test('BIO_12_12 mechanical vs chemical: same substance vs new substances, bile is physical, organs do both', async () => {
  const p = await open(`${B12}/mechanical-chemical`);
  const json = await loadJson(`${B12}/mechanical-chemical`);
  await waitFor(() => p.$('.ss-svg') && p.$$('.sim-state').length === 2);
  p.click(byText(p.$$('.sim-state'), 'Posle obrade'));
  expect(p.$('.ss-svg').dataset.state === 'after' && p.text('.sim-info').includes('ista materija') && p.text('.sim-info').includes('jednostavnije'), 'after processing');

  p.click(tab(p, 'Razvrstaj'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 8);
  const m = partOf(json, 'sort');
  expect(m.items.find((i) => i.id === 'bile').answer === 'physical', 'bile is physical processing');
  expect(matchAll(visiblePanel(p), m).includes('8/8'), 'sorting 8/8');

  p.click(tab(p, 'Gde se šta događa? (za peticu)'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.md-part').length === 3);
  const parts = json.modes.find((x) => x.id === 'where').parts;
  [...visiblePanel(p).querySelectorAll('.md-part')].forEach((partEl, k) => {
    const ticked = parts[k].statements.filter((s) => s.correct);
    expect(ticked.some((s) => s.text.includes('mehanička') || s.text.includes('Mišići')) && ticked.some((s) => s.text.includes('hemijska')), `organ ${k} has both kinds`);
    expect(tickCorrect(p, partEl, parts[k].statements) === `Tačno označeno: ${parts[k].statements.length}/${parts[k].statements.length}`, `organ ${k}`);
  });
});

await test('BIO_12_13 ruminants: one stomach with compartments, food returns to the mouth, order, recognise, mistake', async () => {
  const p = await open(`${B12}/ruminants`);
  const json = await loadJson(`${B12}/ruminants`);
  await waitFor(() => p.$('.pw-figure .hl-svg'));
  const svgEl = p.$('.pw-figure .hl-svg');
  const shown = (sel) => [...svgEl.querySelectorAll(sel)].some((g) => p.win.getComputedStyle(g).display !== 'none');
  const next = () => p.click(byText(p.$$('.pw-controls .btn'), 'Sledeći korak →'));
  const seen = [svgEl.dataset.step];
  for (let i = 0; i < 5; i += 1) { next(); seen.push(svgEl.dataset.step); }
  expect(seen.join() === 'take,swallow1,return,ruminate,swallow2,continue', seen.join());
  p.click(p.$$('.pw-step')[2]);
  expect(shown('.f-ret') && !shown('.f-sw1'), 'food returns toward the mouth');
  expect(svgEl.querySelectorAll('[data-source-id="stomach-outline"]').length === 1, 'one stomach outline');

  p.click(tab(p, 'Poređaj korake'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.ord-item').length === 6);
  expect(orderPanel(visiblePanel(p), partOf(json, 'order')) === 'Tačno postavljeno: 6/6', 'order');

  p.click(tab(p, 'Prepoznaj preživare'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.msel-input').length === 9);
  const st = partOf(json, 'which').statements;
  expect(!st.find((s) => s.text === 'Konj').correct, 'a horse is not a ruminant');
  expect(tickCorrect(p, visiblePanel(p), st) === 'Tačno označeno: 9/9', 'ruminants 9/9');

  p.click(tab(p, 'Pronađi grešku'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  const mc = partOf(json, 'mistake').questions;
  expect(mc[0].options[mc[0].correct] === 'Krava ima jedan složen želudac koji se sastoji od četiri odeljka.', 'correction');
  expect(answerPanelQuiz(visiblePanel(p), mc.map((q) => q.correct)) === `${mc.length}/${mc.length}`, 'mistakes');
});

await test('BIO_12_14 birds: crop and gizzard stones, labeling, find, Venn with the human, checks', async () => {
  const p = await open(`${B12}/bird-digestion`);
  const json = await loadJson(`${B12}/bird-digestion`);
  await waitFor(() => p.$('.pw-figure .hl-svg'));
  const svgEl = p.$('.pw-figure .hl-svg');
  p.click(p.$$('.pw-step')[1]);
  expect(svgEl.dataset.step === 'crop' && p.text('.pw-info').includes('Voljka je proširenje jednjaka') && p.text('.pw-info').includes('Nemaju sve ptice voljku'), 'crop');
  p.click(p.$$('.pw-step')[2]);
  expect(p.text('.pw-info').includes('kamenčići') && svgEl.querySelectorAll('[data-source-id="stones"] circle').length >= 3, 'gizzard stones');

  p.click(tab(p, 'Obeleži'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.il-row select').length === 6);
  let panel = visiblePanel(p);
  partOf(json, 'label').labels.forEach((l, i) => p.choose(panel.querySelectorAll('.il-row select')[i], l.answer));
  panel.querySelector('.il-panel .btn-primary').click();
  expect(panel.querySelector('.result .score').textContent.includes('6/6'), panel.querySelector('.result .score').textContent);

  p.click(tab(p, 'Pronađi na slici'));
  await waitFor(() => visiblePanel(p)?.querySelector('.pq-svg .pq-target'));
  panel = visiblePanel(p);
  const { questions } = partOf(json, 'find');
  for (let i = 0; i < questions.length; i += 1) {
    svgClick(p, pqPart(panel, pqAnswer(panel, questions).answer));
    panel.querySelector('.actions .btn-primary').click();
  }
  expect(panel.querySelector('.result .score').textContent === `Tačno iz prvog pokušaja: ${questions.length}/${questions.length}`, 'find');

  p.click(tab(p, 'Uporedi sa čovekom'));
  await waitFor(() => visiblePanel(p)?.querySelector('.venn-svg'));
  const venn = partOf(json, 'compare');
  expect(venn.items.find((i) => i.id === 'teeth').sets.join() === 'human' && venn.items.find((i) => i.id === 'crop').sets.join() === 'bird', 'teeth vs crop');

  p.click(tab(p, 'Proveri razumevanje'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  const mc = partOf(json, 'check').questions;
  expect(answerPanelQuiz(visiblePanel(p), mc.map((q) => q.correct)) === `${mc.length}/${mc.length}`, 'bird quiz');
});

await test('BIO_12_15 three types: hydra has one opening, sponge has no digestive organs, sort and recognise', async () => {
  const p = await open(`${B12}/digestive-types`);
  const json = await loadJson(`${B12}/digestive-types`);
  await waitFor(() => p.$('.xp-svg') && p.$$('.xp-scenes .seg').length === 3);
  expect(p.$('.xp-svg [data-source-id="anus-opening"]'), 'tube has an anus');
  p.click(p.$$('.xp-scenes .seg')[1]);
  await waitFor(() => p.$('.xp-svg [data-source-id="cavity"]'));
  expect(!p.$('.xp-svg [data-source-id="anus-opening"]') && p.$$('.xp-svg [data-source-id="mouth-opening"]').length === 1, 'hydra: one opening only');
  expect(p.text('.xp-info').includes('jednim otvorom'), 'hydra text');
  p.click(p.$$('.xp-scenes .seg')[2]);
  await waitFor(() => p.$('.xp-svg [data-source-id="channels"]'));
  byText(p.$$('.xp-hotspot'), 'Šupljina sa vodom').click();
  expect(p.text('.xp-info').includes('nije organ za varenje'), 'sponge channels are not a digestive organ');

  p.click(tab(p, 'Razvrstaj životinje'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 10);
  expect(matchAll(visiblePanel(p), partOf(json, 'sort')).includes('10/10'), 'sort 10/10');

  for (const [label, id] of [['Prepoznaj prema opisu', 'describe'], ['Prepoznaj prema animaciji', 'animation']]) {
    p.click(tab(p, label));
    await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
    const mc = partOf(json, id).questions;
    if (id === 'animation') {
      const img = visiblePanel(p).querySelector('.mc-qimage');
      expect(img && /digestion\.svg$/.test(img.getAttribute('src')), 'animation shown without its title');
    }
    expect(answerPanelQuiz(visiblePanel(p), mc.map((q) => q.correct)) === `${mc.length}/${mc.length}`, `${id} quiz`);
  }
});

await test('BIO_12_16 feeding adaptations: eight animals, matching, structure to function', async () => {
  const p = await open(`${B12}/feeding-adaptations`);
  const json = await loadJson(`${B12}/feeding-adaptations`);
  await waitFor(() => p.$('.xp-svg') && p.$$('.xp-hotspot').length === 8);
  expect(p.$('.xp-layout.is-wide'), 'wide drawing');
  svgClick(p, p.$('.xp-svg [data-source-id="butterfly"] rect'));
  expect(p.text('.xp-info h3') === 'Leptir' && p.text('.xp-info').includes('sisanju nektara'), 'butterfly');
  byText(p.$$('.xp-hotspot'), 'Komarac').click();
  expect(p.text('.xp-info').includes('Ženke mnogih vrsta komaraca'), 'mosquito');

  p.click(tab(p, 'Poveži'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 8);
  expect(matchAll(visiblePanel(p), partOf(json, 'match')).includes('8/8'), 'match 8/8');

  p.click(tab(p, 'Zaključi iz građe'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  const mc = partOf(json, 'challenge').questions;
  expect(mc.every((q) => q.image), 'every challenge has a picture');
  expect(answerPanelQuiz(visiblePanel(p), mc.map((q) => q.correct)) === `${mc.length}/${mc.length}`, 'challenge');
});

// ---------------------------------------------------------------- BIO_12 extension, phase 3
await test('BIO_12_02 final check: 18 questions, every area, food path and labeling always in, no repeats', async () => {
  const p = await open(`${B12}/quiz`);
  const bank = await loadJson(`${B12}/quiz`);
  expect(bank.type === 'assessment' && bank.questions.length >= 45, `bank of ${bank.questions.length}`);
  expect(new Set(bank.questions.map((q) => q.question)).size === bank.questions.length, 'question texts are unique');
  const old = ['chem-start', 'bile-maker', 'insulin', 'digestion-end', 'villi', 'crop', 'gizzard-stones', 'rumen', 'hydra', 'sponge'];
  expect(old.every((id) => bank.questions.some((q) => q.id === id)), 'the ten earlier questions are kept');
  expect(bank.topics.every((t) => bank.questions.filter((q) => q.topic === t.id).length >= 2), 'each area has a choice of questions');
  p.click(byText(p.$$('.btn'), 'Započni proveru'));
  for (let round = 0; round < 3; round += 1) {
    await waitFor(() => p.$('.as-dots'));
    expect(p.$$('.as-dot').length === 18, `18 questions, got ${p.$$('.as-dot').length}`);
    const seen = [];
    for (let i = 0; i < 18; i += 1) {
      seen.push(await assessmentAnswer(p, bank, true));
      if (i < 17) p.click(p.$('.mc-nav .btn-primary'));
    }
    expect(new Set(seen.map((q) => q.id)).size === 18, 'no repeated question');
    const topics = new Set(seen.map((q) => q.topic));
    expect(bank.topics.every((t) => topics.has(t.id)), `all areas covered, missing ${bank.topics.filter((t) => !topics.has(t.id)).map((t) => t.id)}`);
    expect(seen.some((q) => q.id === 'food-order') && seen.some((q) => q.id === 'organs-label'), 'food path and labeling included');
    p.click(byText(p.$$('.btn'), 'Predaj proveru'));
    expect(p.text('.result .score') === 'Ukupan rezultat: 18/18', p.text('.result .score'));
    p.click(byText(p.$$('.btn'), 'Ponovi celu proveru'));
  }
});

await test('BIO_12_02 final check: labeling uses the organ drawing, weak areas and retry of wrong answers', async () => {
  const p = await open(`${B12}/quiz`);
  const bank = await loadJson(`${B12}/quiz`);
  p.click(byText(p.$$('.btn'), 'Započni proveru'));
  await waitFor(() => p.$('.as-dots'));
  const wrongIds = [];
  const wrongTopics = new Set();
  for (let i = 0; i < 18; i += 1) {
    const q = bank.questions.find((x) => x.question === p.text('.mc-question'));
    if (q.kind === 'label') {
      const names = [...p.$$('.as-select')[0].querySelectorAll('option')].map((o) => o.textContent);
      expect(p.$$('.as-select').length === 6 && ['Želudac', 'Jetra', 'Tanko crevo', 'Jednjak'].every((n) => names.includes(n)), `label task: ${names}`);
      expect(p.$('.as-label-svg image').getAttribute('href').endsWith('images/digestive-system.svg'), 'organ drawing shown');
    }
    const right = !(i === 1 || i === 9 || i === 15);
    await assessmentAnswer(p, bank, right);
    if (!right) { wrongIds.push(q.id); wrongTopics.add(q.topic); }
    if (i < 17) p.click(p.$('.mc-nav .btn-primary'));
  }
  p.click(byText(p.$$('.btn'), 'Predaj proveru'));
  expect(p.text('.result .score') === 'Ukupan rezultat: 15/18', p.text('.result .score'));
  const weak = p.$$('.as-area.is-weak li').map((li) => li.textContent);
  expect(weak.join() === bank.topics.filter((t) => wrongTopics.has(t.id)).map((t) => t.label).join(), `weak areas ${weak}`);
  const back = p.$$('a.btn').find((a) => a.textContent === 'Vrati se na lekciju');
  expect(back && back.href.endsWith('#BIO_12'), `back link ${back?.href}`);
  p.click(byText(p.$$('.btn'), 'Ponovi pogrešne odgovore'));
  await waitFor(() => p.$('.as-dots'));
  expect(p.$$('.as-dot').length === 3, 'retry has only the 3 wrong questions');
  const again = [];
  for (let i = 0; i < 3; i += 1) {
    again.push((await assessmentAnswer(p, bank, true)).id);
    if (i < 2) p.click(p.$('.mc-nav .btn-primary'));
  }
  expect(again.sort().join() === wrongIds.sort().join(), 'same questions as the wrong ones');
  p.click(byText(p.$$('.btn'), 'Predaj proveru'));
  expect(p.text('.result .score') === 'Ukupan rezultat: 3/3', p.text('.result .score'));
});

await test('BIO_12_17 detective: eight cases and twelve mistakes with corrections', async () => {
  const p = await open(`${B12}/detective`);
  const json = await loadJson(`${B12}/detective`);
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  const cases = partOf(json, 'cases').questions;
  expect(cases.length === 8, '8 cases');
  expect(cases[5].options[cases[5].correct] === 'Insulin', 'case 6 is insulin');
  expect(answerPanelQuiz(visiblePanel(p), cases.map((q) => q.correct)) === '8/8', 'cases');

  p.click(tab(p, 'Pronađi grešku'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  const mistakes = partOf(json, 'mistake').questions;
  expect(mistakes.length === 12 && mistakes.every((q) => q.explanation), '12 mistakes, each explained');
  const bile = mistakes.find((q) => q.question.includes('Žuč stvara žučna kesa'));
  expect(bile.options[bile.correct].startsWith('Žuč stvara jetra'), 'bile correction');
  expect(answerPanelQuiz(visiblePanel(p), mistakes.map((q) => q.correct)) === '12/12', 'mistakes');
});

// ---------------------------------------------------------------- IST_11: revision (Veliko ponavljanje)
const H11 = 'grade-06/history/IST_11';
const RV_READY = '.card .rv-views';
const rvSaved = () => JSON.parse(localStorage.getItem(TEST_STORE) ?? 'null');
const rvStats = (p) => Object.fromEntries(p.$$('.rv-stat').map((el) => [el.className.match(/is-(\w+)/)[1], Number(el.querySelector('dd').textContent)]));
const rvId = (p) => p.text('.rv-topic').split(' · ')[0];
const rvRate = (p, status) => p.click(p.$(`.rv-rate-btn[data-status="${status}"]`));
const rvView = (p, label) => p.click(byText(p.$$('.rv-views .seg'), label));
const rvNext = (p) => p.click(byText(p.$$('.rv-nav .btn'), 'Sledeće pitanje →'));

await test('IST_11_06 revision: 38 questions in 7 topics, answer hidden until revealed, ratings can change, counters add up', async () => {
  const p = await open(`${H11}/revision`, RV_READY);
  const json = await loadJson(`${H11}/revision`);
  expect(json.type === 'revision' && json.questions.length === 38, '38 questions');
  const perTopic = json.topics.map((t) => json.questions.filter((q) => q.topicId === t.id).length).join();
  expect(perTopic === '3,6,7,5,7,7,3', `questions per topic ${perTopic}`);
  expect(json.questions.every((q, i) => q.id === `10.${i + 1}` && q.keyPoints.length), 'ids 10.1–10.38 in order, each with key points');
  expect(!JSON.stringify(json).includes('Elena') && !JSON.stringify(json).includes('Procv at'), 'no child name, no typo');
  let s = rvStats(p);
  expect(s.total === 38 && s.unanswered === 38 && s.known === 0, `start ${JSON.stringify(s)}`);

  expect(rvId(p) === '10.1' && !p.$('.rv-answer') && !p.$('.rv-rate-btn'), 'answer and rating hidden at first');
  expect(p.text('.rv-instruction') === 'Odgovori naglas svojim rečima, a zatim proveri odgovor.', 'instruction');
  p.click(p.$('.rv-reveal'));
  expect(p.text('.rv-answer').includes('Tokom XII i XIII veka') && p.$$('.rv-points li').length === 3, 'answer and key points');
  rvRate(p, 'known');
  s = rvStats(p);
  expect(s.known === 1 && s.unanswered === 37 && p.text('.rv-badge') === 'Znam', 'rated known');
  rvRate(p, 'needs_review');
  s = rvStats(p);
  expect(s.known === 0 && s.needs_review === 1 && s.known + s.uncertain + s.needs_review + s.unanswered === 38, 'changed rating updates counters');
  expect(p.$('.rv-rate-btn[data-status="needs_review"]').getAttribute('aria-pressed') === 'true', 'current rating shown');

  // Every question can be reached; rate them in a pattern.
  const seen = [rvId(p)];
  for (let i = 1; i < 38; i += 1) {
    rvNext(p);
    seen.push(rvId(p));
    p.click(p.$('.rv-reveal'));
    rvRate(p, ['known', 'known', 'uncertain', 'needs_review'][i % 4]);
  }
  expect(new Set(seen).size === 38 && seen[37] === '10.38', 'all 38 questions reachable in order');
  expect(byText(p.$$('.rv-nav .btn'), 'Pogledaj rezultat'), 'last question leads to the result');
  p.click(p.$$('.rv-nav .btn')[0]);
  p.click(p.$$('.rv-nav .btn')[0]);
  p.click(p.$('.rv-reveal'));
  expect(rvId(p) === '10.36' && p.$$('.rv-answer .rv-table tbody tr').length === 9, '10.36 answer is a table of 9 rulers');
  s = rvStats(p);
  expect(s.known + s.uncertain + s.needs_review + s.unanswered === 38 && s.unanswered === 0, `all answered ${JSON.stringify(s)}`);
  const before = JSON.stringify(s);

  // Saved: reopening keeps every rating.
  const again = await open(`${H11}/revision`, RV_READY, false);
  expect(JSON.stringify(rvStats(again)) === before, 'ratings restored after reload');
  expect(again.text('.rv-bar-value') === '38/38', 'answered bar');
});

await test('IST_11_06 revision: topic and status filters, random order, parent examination', async () => {
  const p = await open(`${H11}/revision`, RV_READY);
  p.choose(p.$('.rv-topic-filter'), 'hre');
  expect(p.text('.rv-pos') === 'Pitanje 1 od 7' && rvId(p) === '10.22', 'Sveto rimsko carstvo: 7 questions');
  // Rate the first two, then filter by status.
  p.click(p.$('.rv-reveal')); rvRate(p, 'uncertain');
  rvNext(p); p.click(p.$('.rv-reveal')); rvRate(p, 'needs_review');
  p.choose(p.$('.rv-status-filter'), 'uncertain');
  expect(p.text('.rv-pos') === 'Pitanje 1 od 1' && rvId(p) === '10.22', 'only the uncertain one');
  p.choose(p.$('.rv-status-filter'), 'needs_review');
  expect(rvId(p) === '10.23', 'only the one to repeat');
  p.choose(p.$('.rv-status-filter'), 'unanswered');
  expect(p.text('.rv-pos') === 'Pitanje 1 od 5', 'five unanswered in the topic');
  p.choose(p.$('.rv-topic-filter'), 'russia');
  p.choose(p.$('.rv-status-filter'), 'uncertain');
  expect(p.$('.rv-empty') && p.text('.rv-empty').startsWith('Nema pitanja'), 'empty filter message');
  p.choose(p.$('.rv-topic-filter'), 'all');
  p.choose(p.$('.rv-status-filter'), 'all');
  p.$('.rv-random').click();
  const order = [rvId(p)];
  for (let i = 1; i < 38; i += 1) { rvNext(p); order.push(rvId(p)); }
  expect(new Set(order).size === 38 && order.join() !== Array.from({ length: 38 }, (_, i) => `10.${i + 1}`).join(), 'random order covers all 38');

  rvView(p, 'Ispitivanje sa roditeljem');
  expect(p.$('.rv-question.is-large') && p.text('.rv-instruction').startsWith('Dete odgovara naglas'), 'parent view, neutral wording');
  expect(!p.$('.rv-answer') && p.$$('.rv-rate-btn').map((b) => b.textContent).join() === 'Potpuno tačno,Delimično tačno,Netačno', 'parent can rate without revealing');
  const first = rvId(p);
  p.click(p.$('.rv-toggle[data-reveal="keyPoints"]'));
  expect(p.$('.rv-points.is-checklist') && !p.$$('.rv-answer h3').some((x) => x.textContent === 'Odgovor'), 'key facts alone, as a checklist');
  p.click(p.$('.rv-toggle[data-reveal="answer"]'));
  expect(p.$$('.rv-answer h3').some((x) => x.textContent === 'Odgovor') && p.$('.rv-points.is-checklist'), 'answer and key facts together');
  p.click(p.$('.rv-toggle[data-reveal="keyPoints"]'));
  expect(!p.$('.rv-points'), 'key facts hidden independently');
  rvRate(p, 'uncertain');
  expect(p.text('.rv-badge') === 'Nisam sigurna', 'Delimično tačno → uncertain');
  rvRate(p, 'known');
  expect(p.text('.rv-badge') === 'Znam' && rvId(p) === first, 'Potpuno tačno → known, stays on the question');
});

await test('IST_11_06 revision: flashcards, review queue until mastered, report, copy and reset', async () => {
  const id = `${H11}/revision`;
  const p = await open(id, RV_READY);
  rvView(p, 'Brzo ponavljanje');
  expect(p.$('.rv-flash').getAttribute('aria-expanded') === 'false' && !p.$('.rv-flash-answer'), 'card shows the question');
  p.click(p.$('.rv-flash'));
  expect(p.$('.rv-flash').getAttribute('aria-expanded') === 'true' && p.$('.rv-flash-answer'), 'card turned over');
  expect(p.$$('.rv-rate-btn').length === 2, 'known or repeat');
  const q1 = rvId(p);
  rvRate(p, 'needs_review');
  rvNext(p);
  expect(p.$('.rv-flash').getAttribute('aria-expanded') === 'false', 'next card starts on the question');
  const q2 = rvId(p);
  rvRate(p, 'known');

  // Self study: one more uncertain question.
  rvView(p, 'Samostalno ponavljanje');
  while (rvId(p) === q1 || rvId(p) === q2) rvNext(p);
  p.click(p.$('.rv-reveal')); rvRate(p, 'uncertain');

  rvView(p, 'Ponovi greške');
  expect(p.text('.rv-queue') === 'U redu za ponavljanje: 2', p.text('.rv-queue'));
  const done = new Set();
  let guard = 0;
  while (p.$('.rv-card') && guard < 10) {
    guard += 1;
    const current = rvId(p);
    p.click(p.$('.rv-reveal'));
    if (current === q1 && guard < 4) {
      rvRate(p, 'needs_review');
      expect(p.text('.rv-review-feedback').includes('ostaje u redu'), 'stays in the queue');
    } else {
      rvRate(p, 'known');
      expect(p.text('.rv-review-feedback').includes('uklonjeno'), 'removed from the queue');
      done.add(current);
    }
    if (current === q1 && guard === 3) expect(p.text('.rv-suggest').includes('Ponovo pročitaj deo lekcije'), 'suggests the lesson after repeated misses');
    p.click(byText(p.$$('.rv-nav .btn'), 'Sledeće pitanje →'));
  }
  expect(done.size === 2 && p.text('.rv-review-end').includes('sva su naučena'), 'queue emptied');
  rvView(p, 'Samostalno ponavljanje');
  rvView(p, 'Ponovi greške');
  expect(p.text('.rv-review-end').startsWith('Još nema pitanja'), 'nothing left to review');

  // Mark two to repeat, then the report.
  rvView(p, 'Samostalno ponavljanje');
  p.click(p.$('.rv-reveal')); rvRate(p, 'needs_review');
  rvNext(p); p.click(p.$('.rv-reveal')); rvRate(p, 'uncertain');
  rvView(p, 'Rezultat');
  const stat = (key) => p.$(`.rv-report-stats [data-stat="${key}"] dd`).textContent;
  expect(stat('total') === '38' && Number(stat('known')) + Number(stat('uncertain')) + Number(stat('needs_review')) + Number(stat('unanswered')) === 38, 'report adds up to 38');
  expect(p.$$('.rv-topics tbody tr').length === 7 && p.$$('.rv-topics tr.is-weak .rv-weak-tag').length >= 1, 'topics with a weak marker');
  expect(p.$$('.rv-repeat li').length === 2, 'two questions to repeat');
  expect(rvSaved().exercises[id].results.main.last.total === 38, 'result saved for the progress page');
  p.click(p.$('.rv-copy-btn'));
  await waitFor(() => p.$('.rv-copy-status'));
  const copied = p.$('.rv-copy-text').value;
  expect(copied.startsWith('Vežba 6 – Veliko ponavljanje – pitanja za ponavljanje') && copied.includes('Moram da ponovim:') && /10\.\d+ – /.test(copied) && !copied.includes('Odgovor:'), copied);
  p.$('.rv-include').click();
  expect(p.$('.rv-copy-text').value.includes('Odgovor:'), 'answers included on request');

  p.click(p.$('.rv-reset-btn'));
  expect(p.text('.rv-confirm').includes('Da li si sigurna?'), 'reset asks first');
  p.click(byText(p.$$('.rv-confirm .btn'), 'Odustani'));
  expect(rvStats(p).unanswered < 38, 'cancel keeps progress');
  p.click(p.$('.rv-reset-btn'));
  p.click(p.$('.rv-reset-yes'));
  expect(rvStats(p).unanswered === 38 && Object.keys(rvSaved().exercises[id].state.revision.statuses).length === 0, 'reset clears everything');
});

await test('Revision engine works with any lesson data and without storage', async () => {
  const { mount } = await import(new URL('assets/js/engines/revision.js', BASE).href);
  const root = document.createElement('div');
  document.body.append(root);
  mount(root, {
    type: 'revision', title: 'Proba',
    topics: [{ id: 'plants', title: 'Biljke' }, { id: 'animals', title: 'Životinje' }],
    questions: [
      { id: 'a1', topicId: 'plants', question: 'Šta je fotosinteza?', answer: 'Proces …', keyPoints: ['svetlost'], hint: 'Seti se lista.' },
      { id: 'b1', topicId: 'animals', question: 'Šta je kičma?', answer: '- prva\n- druga', keyPoints: [] },
    ],
  }, {});
  const $ = (s) => root.querySelector(s);
  expect($('.rv-pos').textContent === 'Pitanje 1 od 2' && $('.rv-nostorage'), 'another dataset, no storage note');
  $('.rv-hint .btn').click();
  expect($('.rv-hint p').textContent === 'Seti se lista.', 'hint');
  $('.rv-reveal').click();
  $('.rv-rate-btn[data-status="known"]').click();
  expect(root.querySelector('.rv-stat.is-known dd').textContent === '1', 'works in memory');
  [...root.querySelectorAll('.rv-nav .btn')].find((b) => b.textContent.startsWith('Sledeće')).click();
  $('.rv-reveal').click();
  expect(root.querySelectorAll('.rv-answer ul li').length === 2, 'list answer');
  root.remove();
});

// ---------------------------------------------------------------- IST_11 phase 2: rulers, who am I, timeline
const histCategory = (panel, label) => [...panel.querySelectorAll('.mt-category')].find((b) => b.querySelector('.mt-category-text > span').textContent === label);
const histMatch = (panel, item, label) => {
  [...panel.querySelectorAll('.mt-item')].find((b) => b.querySelector('.mt-item-label').textContent === item).click();
  histCategory(panel, label).click();
};
const histButton = (panel, label) => [...panel.querySelectorAll('.btn')].find((b) => b.textContent === label && !b.hidden);
const optionText = (o) => o.querySelector('.mc-text').textContent;
// Answers a (possibly shuffled) quiz panel from its JSON; returns the score text.
const answerShuffled = (panel, bank, wrongAt = []) => {
  for (let i = 0; i < 40 && !panel.querySelector('.mc-result'); i += 1) {
    const q = bank.find((x) => x.question === panel.querySelector('.mc-question').textContent);
    const right = q.options[q.correct];
    const options = [...panel.querySelectorAll('.mc-option')];
    (wrongAt.includes(i) ? options.find((o) => optionText(o) !== right) : options.find((o) => optionText(o) === right)).click();
    panel.querySelector('.mc-nav .btn-primary').click();
  }
  return panel.querySelector('.mc-score')?.textContent;
};

await test('IST_11_01 rulers: kingdoms to explore; rulers, dynasties and deeds matched; first attempt counted once', async () => {
  const id = `${H11}/rulers-states`;
  const p = await open(id);
  const json = await loadJson(id);
  await waitFor(() => p.$$('.xp-hotspot').length === 4);
  byText(p.$$('.xp-hotspot'), 'Sveto rimsko carstvo').click();
  expect(p.text('.xp-info').includes('period velikog uspona') && p.text('.xp-info').includes('Fridrih I Barbarosa'), 'Hohenstaufen explained');
  svgClick(p, p.$('.xp-svg [data-source-id="russia"] rect'));
  expect(p.text('.xp-info h3') === 'Rusija' && p.text('.xp-info').includes('Rjurikoviči'), 'Russia from the drawing');

  p.click(tab(p, 'Vladari i države'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 13);
  let panel = visiblePanel(p);
  const m = partOf(json, 'rulers');
  expect(panel.querySelectorAll('.mt-category-image').length === 4, 'kingdom emblems');
  for (const item of m.items) {
    const wrong = { edvard3: 'Francuska', oton1: 'Rusija' }[item.id];
    histMatch(panel, item.label, wrong ?? m.categories.find((c) => c.id === item.answer).label);
  }
  histButton(panel, 'Proveri odgovor').click();
  let result = panel.querySelector('.result').textContent;
  expect(panel.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 11/13', result);
  expect(result.includes('Broj grešaka: 2') && result.includes('Vladari koje treba ponoviti') && result.includes('Edvard III') && result.includes('Oton I'), result);
  expect([...panel.querySelectorAll('.mt-feedback')].some((f) => f.textContent.includes('Buvina 1214')), 'fact under Filip II Avgust');
  expect(rvSaved().exercises[id].results['rulers.0'].last.score === 11, 'first attempt saved');
  histButton(panel, 'Ponovi greške').click();
  histMatch(panel, 'Edvard III', 'Engleska');
  histMatch(panel, 'Oton I', 'Sveto rimsko carstvo');
  histButton(panel, 'Proveri odgovor').click();
  result = panel.querySelector('.result').textContent;
  expect(panel.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 11/13' && result.includes('Savladano: 13/13'), result);
  expect(rvSaved().exercises[id].results['rulers.0'].attempts === 1, 'correcting does not raise the score');

  p.click(tab(p, 'Dinastije'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 4);
  panel = visiblePanel(p);
  const d = partOf(json, 'dynasties');
  expect(d.items.find((i) => i.id === 'hoenstaufeni').explanation.includes('velikog srednjovekovnog uspona') && d.items.find((i) => i.id === 'rjurikovici').explanation.includes('Rjurik'), 'dynasty notes');
  d.items.forEach((i) => histMatch(panel, i.label, d.categories.find((c) => c.id === i.answer).label));
  histButton(panel, 'Proveri odgovor').click();
  expect(panel.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 4/4', 'dynasties');

  p.click(tab(p, 'Vladari i događaji'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 12);
  panel = visiblePanel(p);
  const deeds = partOf(json, 'deeds');
  expect(deeds.categories.length === 12, 'twelve deeds');
  deeds.items.forEach((i) => histMatch(panel, i.label, deeds.categories.find((c) => c.id === i.answer).label));
  histButton(panel, 'Proveri odgovor').click();
  expect(panel.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 12/12', 'deeds');
  expect(deeds.categories.find((c) => c.id === 'hajnrih4').label === 'Put u Kanosu', 'Canossa');
});

await test('IST_11_02 who am I: learning with hints and retries, practice with shuffled options, answers typed without options', async () => {
  const id = `${H11}/who-am-i`;
  const p = await open(id);
  const json = await loadJson(id);
  const bank = partOf(json, 'learn').questions;
  expect(bank.length === 14 && bank.every((q) => q.hint && q.optionFeedback.length === q.options.length && q.explanation), '14 questions with hints and explanations');
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  let panel = visiblePanel(p);
  expect(panel.querySelector('.mc-figure.is-small'), 'small mystery picture');
  let q = bank.find((x) => x.question === panel.querySelector('.mc-question').textContent);
  panel.querySelector('.mc-hint-btn').click();
  expect(panel.querySelector('.mc-hint-text').textContent === q.hint, 'hint');
  const wrongIndex = q.options.findIndex((_, i) => i !== q.correct && q.optionFeedback[i]);
  [...panel.querySelectorAll('.mc-option')].find((o) => optionText(o) === q.options[wrongIndex]).click();
  expect(panel.querySelector('.mc-feedback').textContent.includes(q.optionFeedback[wrongIndex]) && panel.querySelector('.mc-feedback').textContent.includes('Pokušaj ponovo'), 'wrong answer explained');
  expect(panel.querySelector('.mc-option.is-wrong').disabled && panel.querySelector('.mc-nav .btn-primary').disabled, 'try again');
  [...panel.querySelectorAll('.mc-option')].find((o) => optionText(o) === q.options[q.correct]).click();
  expect(panel.querySelector('.mc-feedback').textContent.startsWith('Tačno!') && panel.querySelector('.mc-feedback').textContent.includes(q.explanation), 'found and explained');
  panel.querySelector('.mc-nav .btn-primary').click();
  q = bank.find((x) => x.question === panel.querySelector('.mc-question').textContent);
  [...panel.querySelectorAll('.mc-option')].find((o) => optionText(o) !== q.options[q.correct]).click();
  panel.querySelector('.mc-reveal').click();
  expect(panel.querySelector('.mc-feedback').textContent.includes(`Tačan odgovor: ${q.options[q.correct]}`), 'answer revealed');
  panel.querySelector('.mc-nav .btn-primary').click();
  answerShuffled(panel, bank);
  expect(panel.querySelector('.mc-first').textContent === 'Tačno iz prvog pokušaja: 12/14' && panel.querySelector('.mc-mastered').textContent === 'Savladano: 13/14', panel.querySelector('.mc-result').textContent);
  panel.querySelector('.mc-retry').click();
  expect(panel.querySelector('.mc-top').textContent.includes('od 2'), 'retry the two missed');

  p.click(tab(p, 'Provera znanja'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  panel = visiblePanel(p);
  expect(!panel.querySelector('.mc-hint-btn'), 'no hints in practice');
  const shown = [];
  const score = (() => {
    for (let i = 0; i < 14; i += 1) {
      const cur = bank.find((x) => x.question === panel.querySelector('.mc-question').textContent);
      shown.push([...panel.querySelectorAll('.mc-option')].map(optionText).join() !== cur.options.join());
      const right = cur.options[cur.correct];
      const options = [...panel.querySelectorAll('.mc-option')];
      (i === 0 ? options.find((o) => optionText(o) !== right) : options.find((o) => optionText(o) === right)).click();
      if (i === 0) expect(panel.querySelector('.mc-option-feedback') && panel.querySelector('.mc-feedback').textContent.includes('Netačno'), 'practice explains the wrong choice');
      panel.querySelector('.mc-nav .btn-primary').click();
    }
    return panel.querySelector('.mc-score').textContent;
  })();
  expect(score === '13/14' && shown.some(Boolean), `practice ${score}, options shuffled`);
  panel.querySelector('.mc-retry').click();
  expect(panel.querySelector('.mc-top').textContent.includes('od 1'), 'retry the missed one');

  const { answerMatches } = await import(new URL('assets/js/engines/recall.js', BASE).href);
  const rq = partOf(json, 'recall').questions;
  const of = (name) => rq.find((x) => x.answer === name);
  const ok = [['fridrih barbarosa', 'Fridrih I Barbarosa'], ['Oton', 'Oton I'], ['vladimir', 'Knez Vladimir'], ['Jovana Orleanka', 'Jovanka Orleanka'],
    ['FILIP II AVGUST', 'Filip II Avgust'], ['ricard lavlje srce', 'Ričard Lavlje Srce'], ['Aleksandar Nevskij', 'Aleksandar Nevski'], ['to je hajnrih IV', 'Hajnrih IV'], ['Luj Sveti', 'Luj IX Sveti']];
  for (const [typed, name] of ok) expect(answerMatches(typed, of(name)), `"${typed}" accepted for ${name}`);
  for (const [typed, name] of [['Filip IV Lepi', 'Filip II Avgust'], ['Jovan', 'Jovanka Orleanka'], ['Oton', 'Hajnrih IV'], ['', 'Rjurik']]) {
    expect(!answerMatches(typed, of(name)), `"${typed}" not accepted for ${name}`);
  }

  p.click(tab(p, 'Bez ponuđenih odgovora'));
  await waitFor(() => visiblePanel(p)?.querySelector('.rc-input'));
  panel = visiblePanel(p);
  expect(!panel.querySelector('.mc-option'), 'no options shown');
  const type = (value) => { const input = panel.querySelector('.rc-input'); input.value = value; panel.querySelector('.rc-check').click(); };
  type('Karlo Veliki');
  expect(panel.querySelector('.rc-feedback').textContent.includes('Pokušaj ponovo') && panel.querySelector('.rc-next').disabled, 'wrong name');
  panel.querySelector('.rc-reveal').click();
  expect(panel.querySelector('.rc-answer') && panel.querySelectorAll('.rc-rate .btn').length === 2, 'answer and self-rating');
  byText([...panel.querySelectorAll('.rc-rate .btn')], 'Moram da ponovim').click();
  panel.querySelector('.rc-next').click();
  const cur = rq.find((x) => x.question === panel.querySelector('.rc-question').textContent);
  type(cur.answer.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''));
  expect(panel.querySelector('.rc-feedback').textContent.startsWith('Tačno!'), 'typed without diacritics');
  panel.querySelector('.rc-next').click();
  for (let i = 2; i < 14; i += 1) {
    panel.querySelector('.rc-reveal').click();
    byText([...panel.querySelectorAll('.rc-rate .btn')], 'Znam odgovor').click();
    panel.querySelector('.rc-next').click();
  }
  expect(panel.querySelector('.rc-score').textContent === 'Znala si iz prve: 13/14', panel.querySelector('.rc-result').textContent);
  panel.querySelector('.rc-retry').click();
  expect(panel.querySelector('.mc-top').textContent === 'Pitanje 1 od 1', 'retry the missed one');
});

await test('IST_11_03 timeline: centuries and the war bar; years placed, retried and counted once; order, earlier, reigns, war', async () => {
  const id = `${H11}/timeline`;
  const p = await open(id);
  const json = await loadJson(id);
  await waitFor(() => p.$$('.tl-row').length === 15);
  expect(p.$$('.tl-century').map((c) => c.textContent).join() === 'IX. vek,X. vek,XI. vek,XII. vek,XIII. vek,XIV. vek,XV. vek', p.$$('.tl-century').map((c) => c.textContent).join());
  expect(p.text('.tl-span-label') === 'Stogodišnji rat (1337–1453)' && p.$$('.tl-row.in-span').length === 3, 'Hundred Years War bar');
  expect(p.text('.tl-note').includes('ne odgovara broju proteklih godina'), 'not to scale');
  const years = p.$$('.tl-year').map((y) => parseInt(y.textContent, 10));
  expect(years.every((y, i) => i === 0 || y > years[i - 1]), 'chronological');

  p.click(tab(p, 'Godine i događaji'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.tl-slot').length === 8);
  let panel = visiblePanel(p);
  const events = partOf(json, 'years').events;
  const label = (eid) => events.find((e) => e.id === eid).label;
  const card = (eid) => [...panel.querySelectorAll('.tl-card')].find((c) => c.textContent === label(eid));
  const put = (cardId, slotId) => { card(cardId).click(); panel.querySelector(`.tl-slot[data-slot="${slotId}"]`).click(); };
  expect(panel.querySelectorAll('.tl-card').length === 8 && panel.querySelector('.tl-check').disabled, 'eight cards, check waits');
  put('e962', 'e988');
  panel.querySelector('.tl-slot[data-slot="e988"]').click(); // take it back
  expect(panel.querySelectorAll('.tl-card').length === 8 && card('e962').getAttribute('aria-pressed') === 'true', 'placed card goes back, still chosen');
  panel.querySelector('.tl-slot[data-slot="e988"]').click(); // still chosen: straight onto the year
  put('e988', 'e962');
  for (const eid of ['e1066', 'e1214', 'e1215', 'e1265', 'e1337', 'e1453']) put(eid, eid);
  panel.querySelector('.tl-check').click();
  let text = panel.querySelector('.tl-result').textContent;
  expect(panel.querySelector('.tl-result .score').textContent === 'Tačno iz prvog pokušaja: 6/8' && text.includes('Broj grešaka: 2'), text);
  expect(panel.querySelectorAll('.tl-slot-wrap.is-wrong').length === 2 && panel.querySelector('.tl-slot-wrap.is-wrong').textContent.includes('Ovde ide:'), 'wrong years marked');
  expect(rvSaved().exercises[id].results['years.0'].last.score === 6, 'first attempt saved');
  panel.querySelector('.tl-retry').click();
  expect(panel.querySelectorAll('.tl-card').length === 2, 'wrong cards back');
  put('e962', 'e962');
  put('e988', 'e988');
  panel.querySelector('.tl-check').click();
  text = panel.querySelector('.tl-result').textContent;
  expect(panel.querySelector('.tl-result .score').textContent === 'Tačno iz prvog pokušaja: 6/8' && text.includes('Savladano: 8/8') && text.includes('Svi događaji su na pravom mestu'), text);
  expect(rvSaved().exercises[id].results['years.0'].attempts === 1, 'counted once');
  byText([...panel.querySelectorAll('.tl-levels .seg')], 'Sve godine').click();
  expect(panel.querySelectorAll('.tl-slot').length === 15 && panel.querySelectorAll('.tl-card').length === 15, 'all years');
  panel.querySelector('.tl-solution').click();
  expect(panel.querySelectorAll('.tl-slot-wrap.is-correct').length === 15, 'solution');

  p.click(tab(p, 'Poređaj događaje'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.md-part').length === 3 && visiblePanel(p).querySelector('.ord-item'));
  const parts = json.modes.find((x) => x.id === 'order').parts;
  const partEls = [...visiblePanel(p).querySelectorAll('.md-part')];
  partEls[2].querySelector('.actions .btn-primary').click(); // shuffled, so not all right
  const first = partEls[2].querySelector('.result .score').textContent;
  expect(first !== 'Tačno postavljeno: 3/3', 'starts shuffled');
  partEls.forEach((el, k) => expect(orderPanel(el, parts[k]) === `Tačno postavljeno: ${parts[k].items.length}/${parts[k].items.length}`, `order ${k + 1}`));
  expect(partEls[0].querySelector('.result').textContent.includes('Nastanak Svetog rimskog carstva (962.)'), 'years shown after ordering');
  expect(partEls[2].querySelector('.ord-first').textContent === `Iz prvog pokušaja: ${first.match(/\d+/)[0]}/3`, 'first attempt kept');

  p.click(tab(p, 'Šta je bilo ranije?'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  panel = visiblePanel(p);
  const earlier = partOf(json, 'earlier').questions;
  expect(earlier.every((q) => /\d{3,4}\. godine; .* \d{3,4}\. godine\./.test(q.explanation)), 'both dates in every explanation');
  expect(answerShuffled(panel, earlier) === '7/7', 'which came first');

  p.click(tab(p, 'Periodi vladavine (dodatno)'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 3);
  panel = visiblePanel(p);
  const reigns = partOf(json, 'reigns');
  reigns.items.forEach((i) => histMatch(panel, i.label, reigns.categories.find((c) => c.id === i.answer).label));
  histButton(panel, 'Proveri odgovor').click();
  expect(panel.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 3/3', 'reigns');

  p.click(tab(p, 'Stogodišnji rat'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.tl-row').length === 4);
  panel = visiblePanel(p);
  const extra = panel.querySelector('.tl-row.is-extra');
  expect(extra && extra.textContent.includes('1429') && extra.textContent.includes('Dopunsko gradivo'), '1429 is extra');
  const war = json.modes.find((x) => x.id === 'war').parts[1].questions;
  expect(answerShuffled(panel, war) === '1/1' && panel.querySelector('.mc-result') && war[0].explanation.includes('116 godina, ali sa prekidima'), '116 years');
});

// ---------------------------------------------------------------- IST_11 phase 3: cause and effect, France or England
const bdPart = (p, key) => p.$(`.md-part[data-part="${key}"]`);
const bdCard = (part, label) => [...part.querySelectorAll('.bd-card')].find((b) => b.textContent === label);
const bdSlots = (part) => [...part.querySelectorAll('.bd-slot')];
const bdPut = (part, label, slot) => {
  const card = bdCard(part, label);
  expect(card, `card "${label}" is in the pool`);
  card.click();
  const place = part.querySelector(`.bd-slot[data-slot="${slot}"]`);
  expect(place, `place ${slot}`);
  place.click();
};
const bdButton = (part, cls) => { const b = part.querySelector(`.bd-${cls}`); expect(b, `button ${cls}`); return b; };
const bdScore = (part) => part.querySelector('.bd-result .score')?.textContent;
const partsOf = (json, modeId) => json.modes.find((m) => m.id === modeId).parts;
// Fills every place of a groups builder with its accepted cards.
const bdFillGroups = (part, cfg) => {
  for (const g of cfg.groups) g.accepts.slice(0, g.size).forEach((card, i) => bdPut(part, card, `${g.id}.${i}`));
};

await test('IST_11_04 cause and effect: chains filled by tap or drag, wrong cards explained, only the first check counts', async () => {
  const id = `${H11}/cause-effect`;
  const p = await open(id);
  const json = await loadJson(id);
  await waitFor(() => bdPart(p, 'rise.0')?.querySelector('.bd-slot'));
  let part = bdPart(p, 'rise.0');
  const rise = partsOf(json, 'rise')[0];
  expect(part.querySelectorAll('.bd-node').length === 4 && part.querySelectorAll('.bd-arrow').length === 3, 'four nodes and three arrows');
  expect(['Uzrok', 'Događaj', 'Posledica'].every((k) => [...part.querySelectorAll('.bd-kind')].some((b) => b.textContent === k)), 'node kinds named');
  expect(part.querySelectorAll('.bd-card').length === 4, 'two answers and two distractors in the pool');
  expect(bdButton(part, 'check').disabled && part.querySelector('.tl-progress').textContent === 'Popunjeno: 0/2', 'check waits for every place');

  // A placed card goes back to the pool when tapped.
  bdPut(part, 'Put u Kanosu', 'n1');
  expect(part.querySelector('[data-slot="n1"]').textContent === 'Put u Kanosu' && !bdCard(part, 'Put u Kanosu'), 'card placed');
  part.querySelector('[data-slot="n1"]').click();
  expect(bdCard(part, 'Put u Kanosu')?.getAttribute('aria-pressed') === 'true' && !part.querySelector('[data-slot="n1"]').classList.contains('is-filled'), 'card back and selected');
  bdPut(part, 'Put u Kanosu', 'n1');

  // Drag the right card onto the other place.
  const card = bdCard(part, 'Razvoj trgovine, privrede i gradova');
  const target = part.querySelector('[data-slot="n2"]');
  target.scrollIntoView();
  const from = card.getBoundingClientRect();
  const to = target.getBoundingClientRect();
  p.pointer(card, 'pointerdown', from.left + 10, from.top + 10);
  p.pointer(card, 'pointermove', to.left + 20, to.top + 10);
  p.pointer(card, 'pointerup', to.left + 20, to.top + 10);
  expect(part.querySelector('[data-slot="n2"]').textContent === 'Razvoj trgovine, privrede i gradova', 'dragged onto the place');

  bdButton(part, 'check').click();
  expect(bdScore(part) === 'Tačno iz prvog pokušaja: 1/2', bdScore(part));
  expect(part.querySelector('.bd-slot-wrap.is-wrong .bd-feedback').textContent === 'Ovde ide: Putevi postaju bezbedniji', 'right card named');
  expect(rvSaved().exercises[id].results['rise.0'].last.score === 1, 'first check saved');
  bdButton(part, 'retry').click();
  expect(!part.querySelector('[data-slot="n1"]').classList.contains('is-filled') && part.querySelector('[data-slot="n2"]').classList.contains('is-filled'), 'only the wrong card goes back');
  bdPut(part, 'Putevi postaju bezbedniji', 'n1');
  bdButton(part, 'check').click();
  expect(bdScore(part) === 'Tačno iz prvog pokušaja: 1/2' && part.querySelector('.bd-result').textContent.includes('Savladano: 2/2'), part.querySelector('.bd-result').textContent);
  expect(rvSaved().exercises[id].results['rise.0'].attempts === 1, 'second check not reported');
  bdButton(part, 'restart').click();
  expect(part.querySelector('.tl-progress').textContent === 'Popunjeno: 0/2' && !part.querySelector('.bd-result'), 'restart empties the chain');
  expect(rise.nodes.filter((n) => n.blank).length === 2, 'json blanks');

  // The question under the chain.
  await waitFor(() => bdPart(p, 'rise.1')?.querySelector('.mc-question'));
  let quiz = bdPart(p, 'rise.1');
  expect(answerShuffled(quiz, partsOf(json, 'rise')[1].questions) === '1/1', 'why the states flourished');

  p.click(tab(p, 'Engleska'));
  await waitFor(() => bdPart(p, 'england.0')?.offsetParent && bdPart(p, 'england.0').querySelector('.bd-slot'));
  part = bdPart(p, 'england.0');
  bdButton(part, 'solution').click();
  expect(bdScore(part) === 'Ovo je tačan odgovor.' && part.querySelectorAll('.bd-slot-wrap.is-correct').length === 3, 'solution fills the chain');
  quiz = bdPart(p, 'england.1');
  const charter = partsOf(json, 'england')[1].questions[0];
  expect(charter.options[charter.correct] === 'Ograničila' && charter.explanation.includes('samovoljno'), 'charter limited the king');

  p.click(tab(p, 'Stogodišnji rat'));
  await waitFor(() => bdPart(p, 'war.1')?.offsetParent && bdPart(p, 'war.1').querySelector('.bd-slot'));
  part = bdPart(p, 'war.1');
  bdButton(part, 'solution').click();
  const joan = part.querySelector('.bd-explanation').textContent;
  expect(joan.includes('nije doživela kraj rata') && joan.includes('1431') && joan.includes('1453'), joan);

  p.click(tab(p, 'Car i papa'));
  await waitFor(() => bdPart(p, 'pope.0')?.querySelector('.bd-slot'));
  const canossa = partsOf(json, 'pope')[1].questions[0];
  expect(canossa.options[canossa.correct] === 'Političko poniženje cara', 'Canossa = humiliation');

  p.click(tab(p, 'Rusija'));
  await waitFor(() => bdPart(p, 'russia.0')?.offsetParent && bdPart(p, 'russia.0').querySelector('.bd-slot'));
  part = bdPart(p, 'russia.0');
  const faith = partsOf(json, 'russia')[0];
  expect(part.querySelector('.bd-center').textContent.includes('988') && part.querySelector('.bd-fan'), 'branching from the centre');
  expect(part.querySelectorAll('.bd-card').length === 7, 'four consequences and three distractors');
  bdPut(part, 'Nastanak engleskog parlamenta', 'cons.0');
  ['Jačanje države', 'Razvoj kulture i pismenosti', 'Povezivanje sa Vizantijom'].forEach((c, i) => bdPut(part, c, `cons.${i + 1}`));
  bdButton(part, 'check').click();
  expect(bdScore(part) === 'Tačno iz prvog pokušaja: 3/4', bdScore(part));
  expect(part.querySelector('.bd-slot-wrap.is-wrong .bd-feedback').textContent === faith.wrongNotes['Nastanak engleskog parlamenta'], 'why the distractor is wrong');
  bdButton(part, 'retry').click();
  bdPut(part, 'Povezivanje stanovništva', 'cons.0');
  bdButton(part, 'check').click();
  expect(part.querySelector('.bd-result').textContent.includes('Savladano: 4/4') && part.querySelector('.bd-explanation'), 'all consequences, explanation shown');

  part = bdPart(p, 'russia.1');
  const nevsky = partsOf(json, 'russia')[1];
  expect(part.querySelector('.bd-compass') && part.querySelectorAll('.bd-group.is-left').length === 2 && part.querySelectorAll('.bd-group.is-right').length === 1, 'west and east around Russia');
  bdFillGroups(part, nevsky);
  bdButton(part, 'check').click();
  expect(bdScore(part) === 'Tačno iz prvog pokušaja: 3/3', bdScore(part));
  const why = partsOf(json, 'russia')[2].questions[0];
  expect(why.options[why.correct].includes('odbranio pravoslavlje'), 'why Nevsky chose peace and war');

  p.click(tab(p, 'Završni izazov'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 6);
  let panel = visiblePanel(p);
  const fin = partOf(json, 'final');
  expect(fin.items.length === 10 && fin.pick === 6, 'six of ten pairs');
  expect(panel.querySelectorAll('.mt-category').length === 6 && panel.querySelectorAll('.mt-select option').length === 6 * 7, 'only the consequences in play');
  const shown = () => [...panel.querySelectorAll('.mt-item-label')].map((el) => el.textContent);
  const firstSet = shown().join('|');
  let changed = false;
  for (let i = 0; i < 6 && !changed; i += 1) {
    histButton(panel, 'Počni ispočetka').click();
    changed = shown().join('|') !== firstSet;
  }
  expect(changed, 'a new start brings other pairs');
  const items = shown();
  items.forEach((label, i) => {
    const item = fin.items.find((x) => x.label === label);
    const answer = i === 0 ? fin.categories.find((c) => c.id !== item.answer && panel.querySelector(`.mt-category[data-category="${c.id}"]`)) : fin.categories.find((c) => c.id === item.answer);
    histMatch(panel, label, answer.label);
  });
  histButton(panel, 'Proveri odgovor').click();
  expect(panel.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 5/6', panel.querySelector('.result').textContent);
  expect(panel.querySelector('.result').textContent.includes('„Ponovi greške" zadržava'), 'message names the retry button');
  expect([...panel.querySelectorAll('.mt-row.is-wrong .mt-feedback')].length === 1 && [...panel.querySelectorAll('.mt-row.is-wrong .mt-feedback')].every((f) => !f.hidden && f.textContent.length > 20), 'wrong links explained');
  expect(rvSaved().exercises[id].results['final.0'].last.total === 6, 'six pairs reported');
});

await test('IST_11_05 France or England: split screen, sorting, institutions assembled, true/false with corrections, missing words', async () => {
  const id = `${H11}/france-england`;
  const p = await open(id);
  const json = await loadJson(id);
  await waitFor(() => p.$$('.xp-hotspot').length === 2);
  byText(p.$$('.xp-hotspot'), 'Engleska – ograničavanje kraljevske vlasti').click();
  expect(p.text('.xp-info').includes('Dom komuna') && p.text('.xp-info').includes('1215'), 'England explained');
  svgClick(p, p.$('.xp-svg [data-source-id="france"] rect'));
  expect(p.text('.xp-info').includes('Skupština državnih staleža'), 'France from the drawing');

  p.click(tab(p, 'A · Razvrstaj'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 14);
  let panel = visiblePanel(p);
  const a = partOf(json, 'classify');
  expect(a.items.filter((i) => i.answer === 'france').length === 6 && a.items.filter((i) => i.answer === 'england').length === 8, '6 French, 8 English');
  expect(panel.querySelectorAll('.mt-category-image').length === 2, 'emblems');
  a.items.forEach((i) => histMatch(panel, i.label, i.id === 'sendeni' ? 'Engleska' : a.categories.find((c) => c.id === i.answer).label));
  histButton(panel, 'Proveri odgovor').click();
  expect(panel.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 13/14', panel.querySelector('.result').textContent);
  expect(panel.querySelector('.mt-row.is-wrong .mt-feedback').textContent.includes('Remsu'), 'Reims explained');

  p.click(tab(p, 'B · Jačanje ili ograničavanje'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 8);
  panel = visiblePanel(p);
  const b = partOf(json, 'power');
  b.items.forEach((i) => histMatch(panel, i.label, b.categories.find((c) => c.id === i.answer).label));
  histButton(panel, 'Proveri odgovor').click();
  expect(panel.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 8/8', 'strengthen or limit');
  expect(b.items.every((i) => i.explanation), 'every item explained');

  p.click(tab(p, 'C · Ustanove'));
  await waitFor(() => bdPart(p, 'institutions.0')?.offsetParent && bdPart(p, 'institutions.0').querySelector('.bd-slot'));
  let part = bdPart(p, 'institutions.0');
  const [estates, parliament] = partsOf(json, 'institutions');
  bdPut(part, 'Kralj', 'estates.0');
  bdPut(part, 'Plemstvo', 'estates.1');
  bdPut(part, 'Sveštenstvo', 'estates.2');
  bdButton(part, 'check').click();
  expect(bdScore(part) === 'Tačno iz prvog pokušaja: 2/3', bdScore(part));
  expect(part.querySelector('.bd-slot-wrap.is-wrong .bd-feedback').textContent.includes('nije bio jedan od staleža'), 'the king is not an estate');
  bdButton(part, 'solution').click();
  expect(part.querySelector('.bd-explanation').textContent.includes(estates.explanation), 'advisory body');

  part = bdPart(p, 'institutions.1');
  bdPut(part, 'Predstavnici gradova', 'lords.0');
  bdPut(part, 'Visoko sveštenstvo', 'lords.1');
  bdPut(part, 'Plemstvo', 'commons.0');
  bdPut(part, 'Predstavnici grofovija', 'commons.1');
  bdButton(part, 'check').click();
  expect(bdScore(part) === 'Tačno iz prvog pokušaja: 2/4', bdScore(part));
  expect([...part.querySelectorAll('.bd-slot-wrap.is-wrong .bd-feedback')].every((f) => f.textContent === 'Ova kartica ne pripada ovde.'), 'wrong house');
  bdButton(part, 'retry').click();
  bdPut(part, 'Plemstvo', 'lords.0');
  bdPut(part, 'Predstavnici gradova', 'commons.0');
  bdButton(part, 'check').click();
  expect(part.querySelector('.bd-result').textContent.includes('Savladano: 4/4'), 'houses right after retry');
  expect(part.querySelector('.bd-explanation').textContent.includes('postepeno') && !parliament.explanation.includes('1265. osnovani'), 'gradual development');

  p.click(tab(p, 'D · Tačno ili netačno'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  panel = visiblePanel(p);
  const d = partOf(json, 'truefalse');
  expect(d.questions.length === 10 && d.questions.filter((q) => q.correct === 1).length === 4, 'ten statements, four false');
  expect(d.questions.filter((q) => q.correct === 1).every((q) => q.explanation.startsWith('Ispravno:')), 'false statements corrected');
  expect(answerShuffled(panel, d.questions, [0]) === '9/10', 'true or false');
  expect(panel.querySelector('.mc-retry'), 'retry the mistakes');

  p.click(tab(p, 'E · Dopuni rečenicu'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  panel = visiblePanel(p);
  const e = partOf(json, 'blanks');
  expect(e.questions.map((q) => q.options[q.correct]).join('|') === 'ojačaju|ograničila|Skupštinu državnih staleža|Veliku povelju sloboda', 'missing words');
  expect(answerShuffled(panel, e.questions) === '4/4', 'all sentences');

  const catalog = await (await fetch(new URL('content/catalog.json', BASE))).json();
  const order = catalog.lessons.find((l) => l.code === 'IST_11').exercises.map((x) => x.id.split('/').pop());
  expect(order.join(',') === 'rulers-states,who-am-i,timeline,cause-effect,france-england,revision', order.join(','));
});

// ---------------------------------------------------------------- IST_10 phase 1: final challenge (whole lesson)
const H10 = 'grade-06/history/IST_10';
const modePart = (json, modeId) => json.modes.find((m) => m.id === modeId).parts[0];
// Answers the current question of an assessment inside a tab panel, right or wrong; options may be shuffled.
const asAnswer = (panel, bank, right) => {
  const shown = panel.querySelector('.mc-question').textContent;
  const q = bank.find((x) => x.question === shown);
  expect(q, `unknown question "${shown}"`);
  const win = panel.ownerDocument.defaultView;
  if (q.kind === 'choice') {
    const want = right ? q.options[q.correct] : q.options.find((_, i) => i !== q.correct);
    [...panel.querySelectorAll('.mc-option')].find((o) => o.querySelector('.mc-text').textContent === want).click();
  } else if (q.kind === 'multi') {
    const wanted = right ? q.correct.map((i) => q.options[i]) : [q.options.find((_, i) => !q.correct.includes(i))];
    for (const label of wanted) [...panel.querySelectorAll('.msel-label')].find((l) => l.textContent === label).querySelector('input').click();
  } else if (q.kind === 'text') {
    const input = panel.querySelector('.as-text');
    input.value = right ? (q.typed ?? q.answer) : 'ne znam';
    input.dispatchEvent(new win.Event('input', { bubbles: true }));
  } else if (q.kind === 'match') {
    q.pairs.forEach((pair, i) => {
      const row = [...panel.querySelectorAll('.as-match-row')].find((r) => r.querySelector('.as-match-left').textContent === pair.left);
      const select = row.querySelector('select');
      const wrong = q.pairs.map((x) => x.right).find((r) => r !== pair.right);
      select.value = right || i ? pair.right : wrong;
      select.dispatchEvent(new win.Event('change', { bubbles: true }));
    });
  }
  return q;
};
const asNext = (panel) => panel.querySelector('[data-focus="next"]').click();

await test('IST_10_06 final challenge: 30 questions as cards, every tab keeps its own progress, oral answers scored by the student', async () => {
  const id = `${H10}/final-challenge`;
  const p = await open(id);
  const json = await loadJson(id);
  const cards = modePart(json, 'cards');
  expect(cards.questions.length === 30 && new Set(cards.questions.map((q) => q.topicId)).size === 6, '30 questions in 6 topics');
  expect(cards.questions.find((q) => q.id === 'Q15').answer === '863. godine.' && cards.questions.find((q) => q.id === 'Q29').answer.startsWith('988.'), '863 and 988');
  expect(cards.questions.find((q) => q.id === 'Q21').answer.includes('nisu pouzdano utvrdili'), 'Cyrillic author is uncertain');
  expect(!JSON.stringify(json).includes('Elena'), 'no names of real children');

  await waitFor(() => visiblePanel(p)?.querySelector('.rv-reveal'));
  let panel = visiblePanel(p);
  expect([...panel.querySelectorAll('.rv-views .seg')].map((b) => b.textContent).join('|') === 'Pitanje po pitanje|Okreni karticu|Ponovi ono što ne znam|Rezultat', 'card views');
  panel.querySelector('.rv-reveal').click();
  expect(panel.querySelector('.rv-answer').textContent.includes('Proces širenja i primanja hrišćanstva'), 'answer shown after reveal');
  expect([...panel.querySelectorAll('.rv-rate-btn')].map((b) => b.textContent).join('|') === 'Znam|Nisam sigurna|Ne znam', 'three self-ratings');
  panel.querySelector('.rv-rate-btn[data-status="needs_review"]').click();
  expect(panel.querySelector('.rv-stat.is-needs_review dd').textContent === '1' && panel.querySelector('.rv-stat.is-needs_review dt').textContent === 'Još nije savladano', 'not yet mastered');
  byText([...panel.querySelectorAll('.rv-views .seg')], 'Ponovi ono što ne znam').click();
  expect(panel.querySelector('.rv-queue').textContent === 'U redu za ponavljanje: 1', 'only the unknown question to repeat');
  expect(rvSaved().exercises[id].state['cards.0/revision'].statuses.Q01 === 'needs_review', 'saved under the tab part');

  p.click(tab(p, 'Usmeno odgovaranje'));
  await waitFor(() => visiblePanel(p)?.querySelector('.rv-rate-btn'));
  panel = visiblePanel(p);
  expect(panel.querySelector('.rv-stat.is-unanswered dd').textContent === '30', 'oral answers start empty (own progress)');
  const rateOral = (status) => {
    panel.querySelector(`.rv-rate-btn[data-status="${status}"]`).click();
    byText([...panel.querySelectorAll('.rv-nav .btn')], 'Sledeće →').click();
  };
  expect(panel.querySelector('.rv-rate-btn[data-status="known"]').textContent === 'Odgovorila sam potpuno tačno', 'student wording');
  rateOral('known');
  rateOral('uncertain');
  rateOral('needs_review');
  byText([...panel.querySelectorAll('.rv-views .seg')], 'Rezultat').click();
  const report = panel.querySelector('.rv-points-result').textContent;
  expect(report.includes('Samoprocena: 3/60 bodova') && report.includes('nije automatska provera'), report);
  expect(panel.querySelector('.rv-repeat').textContent.includes('Ko su pagani?') && panel.querySelector('.rv-repeat').textContent.includes('Ko su misionari?'), 'questions to practise');
  expect(rvSaved().exercises[id].state['cards.0/revision'].statuses.Q01 === 'needs_review', 'cards untouched by the oral part');

  p.click(tab(p, 'Pitanja iz udžbenika'));
  await waitFor(() => visiblePanel(p)?.querySelector('.rc-reveal'));
  panel = visiblePanel(p);
  expect(!panel.querySelector('.rc-input') && panel.querySelector('.rc-aloud'), 'answered aloud, no typing');
  panel.querySelector('.rc-reveal').click();
  expect(panel.querySelector('.rc-answer').textContent.length > 40, 'model answer');
  const cyr = modePart(json, 'textbook').questions[2].answer;
  expect(['Srbi', 'Rusi', 'Bugari', 'Makedonci', 'Belorusi', 'Ukrajinci'].every((n) => cyr.includes(n)), 'peoples using Cyrillic');

  p.click(tab(p, 'Priprema za malu maturu'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  panel = visiblePanel(p);
  expect(answerShuffled(panel, modePart(json, 'matura').questions) === '2/2', 'two questions from test 2');
});

await test('IST_10_06 final challenge: quick revision of 15 with the key facts, full check of all 30 objectives, mastery by topic, repeat what I did not know', async () => {
  const id = `${H10}/final-challenge`;
  const p = await open(id);
  const json = await loadJson(id);
  const quick = modePart(json, 'quick-check');
  const bank = quick.questions;
  expect(bank.length === 30 && new Set(bank.map((q) => q.objective)).size === 30, 'one question per objective');
  expect(['choice', 'multi', 'text', 'match'].every((k) => bank.some((q) => q.kind === k)) && bank.some((q) => q.options?.[0] === 'Tačno'), 'mixed question types');
  bank.find((q) => q.id === 'A14').typed = 'konstantin';
  bank.find((q) => q.id === 'A26').typed = 'PAGANIJA';

  p.click(tab(p, 'Brzo ponavljanje'));
  await waitFor(() => visiblePanel(p)?.querySelector('.as-intro'));
  let panel = visiblePanel(p);
  byText([...panel.querySelectorAll('.btn')], 'Započni ponavljanje').click();
  expect(panel.querySelectorAll('.as-dot').length === 15, '15 questions');
  const asked = [];
  let reordered = false;
  for (let i = 0; i < 15; i += 1) {
    const q = asAnswer(panel, bank, true);
    asked.push(q.id);
    if (q.kind === 'choice' && q.options[0] !== 'Tačno') reordered ||= panel.querySelector('.mc-option .mc-text').textContent !== q.options[0];
    if (q.options?.[0] === 'Tačno') expect(panel.querySelector('.mc-option .mc-text').textContent === 'Tačno', 'true/false keeps its order');
    asNext(panel);
  }
  expect(quick.required.every((r) => asked.includes(r)), `key questions always in: ${asked.join(',')}`);
  expect(new Set(asked.map((a) => bank.find((q) => q.id === a).topic)).size === 6, 'every topic');
  expect(reordered, 'answer order mixed');
  let result = panel.querySelector('.result').textContent;
  expect(result.includes('Ukupan rezultat: 15/15') && result.includes('Odlično! Spremna si za odgovaranje.'), result);
  expect(panel.querySelectorAll('.as-topic-table tbody tr').length === 6, 'performance by topic');

  p.click(tab(p, 'Kompletna provera'));
  await waitFor(() => visiblePanel(p)?.querySelector('.as-intro'));
  panel = visiblePanel(p);
  expect(!panel.querySelector('.result'), 'the full check has its own session');
  byText([...panel.querySelectorAll('.btn')], 'Započni proveru').click();
  expect(panel.querySelectorAll('.as-dot').length === 30, 'all 30 objectives');
  const seen = [];
  for (let i = 0; i < 30; i += 1) {
    const shown = panel.querySelector('.mc-question').textContent;
    const q = bank.find((x) => x.question === shown);
    seen.push(q.id);
    if (i === 29) break; // the last one stays unanswered
    asAnswer(panel, bank, i >= 5);
    asNext(panel);
  }
  expect(new Set(seen).size === 30, 'no repeats');
  expect(!panel.querySelector('[data-focus="next"]').disabled, 'can hand in with an empty answer');
  asNext(panel);
  result = panel.querySelector('.result').textContent;
  expect(result.includes('Ukupan rezultat: 24/30') && result.includes('Bez odgovora1') && result.includes('Netačnih odgovora5') && result.includes('80%'), result);
  expect(result.includes('Vrlo dobro! Ponovi još nekoliko pitanja.'), 'mastery message for 80%');
  expect(panel.querySelector('.as-repeat').querySelectorAll('li').length === 6, 'six questions to repeat');
  const saved = rvSaved().exercises[id];
  expect(saved.results['full-check.0'].last.score === 24 && saved.results['quick-check.0'].last.score === 15, 'both checks reported');
  byText([...panel.querySelectorAll('.btn')], 'Ponovi samo ono što nisam znala').click();
  expect(panel.querySelectorAll('.as-dot').length === 6, 'only the six missed questions');
  for (let i = 0; i < 6; i += 1) { asAnswer(panel, bank, true); asNext(panel); }
  expect(panel.querySelector('.result').textContent.includes('Ukupan rezultat: 6/6'), 'retry result');
  expect(rvSaved().exercises[id].results['full-check.0'].attempts === 1, 'the retry is not a new result');

  // Typed answers are checked leniently.
  const typed = bank.filter((q) => q.kind === 'text');
  expect(typed.length === 3 && typed.every((q) => q.explanation), 'three typed answers');
});

// ---------------------------------------------------------------- IST_10 phase 2: timeline, figures, cause and effect
await test('IST_10_01 timeline: periods marked, five key dates, details; events placed on years and periods; years guessed; which came first', async () => {
  const id = `${H10}/timeline`;
  const p = await open(id);
  const json = await loadJson(id);
  await waitFor(() => visiblePanel(p)?.querySelector('.tl-row'));
  let panel = visiblePanel(p);
  expect(panel.querySelectorAll('.tl-row').length === 11, '11 events');
  expect([...panel.querySelectorAll('.tl-row.is-key')].map((r) => r.dataset.event).join(',') === 'iraklije,mission,mutimir,rus,schism', 'five key dates');
  expect(panel.querySelectorAll('.tl-tag.is-approx').length === 7 && panel.querySelector('.tl.has-periods, .card.tl.has-periods'), 'periods marked as approximate');
  expect(panel.querySelector('.tl-note').textContent.includes('nije precizno utvrđen'), 'overlap explained');
  const more = panel.querySelector('[data-event="cyrillic"] .tl-more');
  more.querySelector('summary').click();
  expect(more.open && more.textContent.includes('nisu pouzdano utvrdili'), 'more about Cyrillic');
  expect(panel.querySelector('[data-event="mission"] .tl-person').textContent === 'Ćirilo, Metodije, Rastislav', 'figures');

  p.click(tab(p, 'Postavi događaje'));
  await waitFor(() => visiblePanel(p)?.querySelector('.tl-card'));
  panel = visiblePanel(p);
  expect(panel.querySelectorAll('.tl-card').length === 5, 'key dates first');
  const putTl = (card, slot) => { panel.querySelector(`[data-card="${card}"]`).click(); panel.querySelector(`[data-slot="${slot}"]`).click(); };
  putTl('iraklije', 'mutimir');
  putTl('mutimir', 'iraklije');
  ['mission', 'rus', 'schism'].forEach((e) => putTl(e, e));
  panel.querySelector('.tl-check').click();
  let result = panel.querySelector('.tl-result').textContent;
  expect(result.includes('Tačno iz prvog pokušaja: 3/5') && result.includes('Uspešnost: 60%') && result.includes('VII vek Prvi talas pokrštavanja Srba'), result);
  panel.querySelector('.tl-retry').click();
  putTl('iraklije', 'iraklije');
  putTl('mutimir', 'mutimir');
  panel.querySelector('.tl-check').click();
  result = panel.querySelector('.tl-result').textContent;
  expect(result.includes('Tačno iz prvog pokušaja: 3/5') && result.includes('Savladano: 5/5'), result);
  byText([...panel.querySelectorAll('.tl-levels .seg')], 'Cela lenta').click();
  expect(panel.querySelectorAll('.tl-card').length === 11 && panel.querySelector('[data-slot="marija"]').closest('.tl-row').querySelector('.tl-year').textContent === 'XI vek', 'whole line with periods');

  p.click(tab(p, 'Pogodi godinu'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  panel = visiblePanel(p);
  const guess = partOf(json, 'guess').questions;
  expect(guess.find((q) => q.question === 'Kada je počela Moravska misija?').explanation.includes('na poziv kneza Rastislava'), 'mission explained');
  expect(answerShuffled(panel, guess) === `${guess.length}/${guess.length}`, 'all years');

  p.click(tab(p, 'Šta je bilo ranije?'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  panel = visiblePanel(p);
  const earlier = partOf(json, 'earlier').questions;
  expect(earlier.length === 5 && earlier.every((q) => q.options.length === 2), 'five pairs');
  expect(answerShuffled(panel, earlier, [0]) === '4/5', 'which came first');
});

await test('IST_10_02 who is who: figure cards with symbols, figures matched to deeds (Kliment and Naum together), who am I, do not mix them up', async () => {
  const id = `${H10}/historical-figures`;
  const p = await open(id);
  const json = await loadJson(id);
  await waitFor(() => visiblePanel(p)?.querySelector('.cd-card'));
  let panel = visiblePanel(p);
  expect(panel.querySelectorAll('.cd-card').length === 11 && panel.querySelectorAll('.cd-icon').length === 11, '11 figures with symbols');
  const rastislav = panel.querySelector('[data-card="rastislav"] .cd-head');
  expect(rastislav.getAttribute('aria-expanded') === 'false', 'closed at first');
  rastislav.click();
  const opened = panel.querySelector('[data-card="rastislav"]');
  expect(opened.querySelector('.cd-head').getAttribute('aria-expanded') === 'true' && opened.textContent.includes('863') && opened.querySelector('.cd-memo'), 'Rastislav opened');
  expect(panel.querySelector('.tl-progress').textContent === 'Pogledano: 1/11', 'one seen');
  byText([...panel.querySelectorAll('.btn')], 'Otvori sve kartice').click();
  expect(panel.querySelector('.cd-done') && !panel.textContent.includes('null'), 'all seen');
  expect(panel.querySelector('[data-card="clement"]').textContent.includes('nisu pouzdano utvrdili'), 'Cyrillic attribution careful');

  p.click(tab(p, 'Poveži ličnost i delo'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 10);
  panel = visiblePanel(p);
  const m = partOf(json, 'match');
  expect(m.items.some((i) => i.label === 'Kliment Ohridski i Naum') && !m.items.some((i) => i.label === 'Naum'), 'Kliment and Naum on one card');
  m.items.forEach((i) => histMatch(panel, i.label, m.categories.find((c) => c.id === i.answer).label));
  histButton(panel, 'Proveri odgovor').click();
  expect(panel.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 10/10', panel.querySelector('.result').textContent);

  p.click(tab(p, 'Ko sam ja?'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  panel = visiblePanel(p);
  const who = partOf(json, 'who').questions;
  expect(who.length === 9 && who.some((q) => q.options[q.correct] === 'Kliment i Naum'), 'nine figures speak');
  answerShuffled(panel, who);
  expect(panel.querySelector('.mc-result'), 'who am I finished');

  p.click(tab(p, 'Nemoj da ih pomešaš'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  panel = visiblePanel(p);
  const confuse = partOf(json, 'confuse').questions;
  const q = confuse.find((x) => x.question === panel.querySelector('.mc-question').textContent);
  const wrong = [...panel.querySelectorAll('.mc-option')].find((o) => optionText(o) !== q.options[q.correct]);
  const why = q.optionFeedback[q.options.indexOf(optionText(wrong))];
  wrong.click();
  expect(panel.textContent.includes(why), 'a mixed-up figure is explained');
});

await test('IST_10_03 cause and effect: story step by step with two causes side by side, story filled in, causes matched, why questions', async () => {
  const id = `${H10}/cause-and-effect`;
  const p = await open(id);
  const json = await loadJson(id);
  await waitFor(() => bdPart(p, 'story.0')?.querySelector('.bd-next'));
  let part = bdPart(p, 'story.0');
  expect(part.querySelectorAll('.bd-node').length === 1 && part.querySelector('.tl-progress').textContent === 'Korak 1 od 11', 'first step only');
  for (let i = 0; i < 3; i += 1) part.querySelector('.bd-next').click();
  expect(part.querySelectorAll('.bd-node').length === 4 && part.querySelector('.bd-branches').querySelectorAll(':scope > .bd-chain').length === 2, 'two causes side by side');
  expect(part.querySelector('[data-node="s4"]').textContent.includes('franačke crkve'), 'political reason as its own branch');
  part.querySelector('.bd-all').click();
  expect(part.querySelectorAll('.bd-node').length === 11 && part.querySelector('.bd-explanation').textContent.includes('ne tačan vremenski redosled'), 'whole story');
  part.querySelector('.bd-restart').click();
  expect(part.querySelectorAll('.bd-node').length === 1, 'story again');
  expect(rvSaved().exercises[id].parts === 3, 'the story is not scored');

  p.click(tab(p, 'Dopuni priču'));
  await waitFor(() => bdPart(p, 'fill.0')?.querySelector('.bd-slot'));
  part = bdPart(p, 'fill.0');
  expect(part.querySelector('.bd-prompt').textContent === 'Rastislav je želeo da smanji uticaj ___.', 'sentence with a gap');
  bdPut(part, 'vizantijske crkve', 'f2');
  bdPut(part, 'vizantijskog cara', 'f3');
  bdPut(part, 'Ćirila i Metodija', 'f4');
  bdPut(part, 'glagoljicu', 'f5');
  bdButton(part, 'check').click();
  expect(bdScore(part) === 'Tačno iz prvog pokušaja: 3/4', bdScore(part));
  expect(part.querySelector('.bd-slot-wrap.is-wrong .bd-feedback').textContent === 'Ovde ide: franačke crkve', 'right word named');

  p.click(tab(p, 'Poveži uzrok i posledicu'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 8);
  const panel = visiblePanel(p);
  const pairs = partOf(json, 'pairs');
  pairs.items.forEach((i) => histMatch(panel, i.label, pairs.categories.find((c) => c.id === i.answer).label));
  histButton(panel, 'Proveri odgovor').click();
  expect(panel.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 8/8', 'eight pairs');

  p.click(tab(p, 'Zašto?'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  const whyPanel = visiblePanel(p);
  const why = partOf(json, 'why').questions;
  expect(why.length === 6 && why.every((q) => q.optionFeedback.slice(1).every(Boolean)), 'six reasoning questions, wrong answers explained');
  answerShuffled(whyPanel, why);
  expect(whyPanel.querySelector('.mc-result'), 'why finished');

  const catalog = await (await fetch(new URL('content/catalog.json', BASE))).json();
  const order = catalog.lessons.find((l) => l.code === 'IST_10').exercises.map((x) => x.id.split('/').pop());
  expect(order.join(',') === 'timeline,historical-figures,cause-and-effect,slavic-scripts,christianization-of-serbs,final-challenge', order.join(','));
});

// ---------------------------------------------------------------- IST_10 phase 3: scripts, Christianization of the Serbs
await test('IST_10_04 scripts: two panels with real letters, features sorted in three groups, script recognised, monuments', async () => {
  const id = `${H10}/slavic-scripts`;
  const p = await open(id);
  const json = await loadJson(id);
  await waitFor(() => p.$$('.xp-hotspot').length === 2);
  byText(p.$$('.xp-hotspot'), 'Ćirilica').click();
  expect(p.text('.xp-info').includes('nisu pouzdano utvrdili') && p.text('.xp-info').includes('Grčko uncijalno pismo'), 'Cyrillic with the note about its author');
  svgClick(p, p.$('.xp-svg [data-source-id="glagolitic"] rect'));
  expect(p.text('.xp-info').includes('Marijino jevanđelje') && p.text('.xp-info').includes('Prvo slovensko pismo'), 'Glagolitic from the drawing');
  expect(p.$$('.xp-svg path').length > 30, 'letters are drawn shapes, not a font on the device');

  p.click(tab(p, 'Razvrstaj osobine'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 14);
  let panel = visiblePanel(p);
  const sort = partOf(json, 'sort');
  expect(['glag', 'cyr', 'both'].map((c) => sort.items.filter((i) => i.answer === c).length).join(',') === '4,6,4', '4 + 6 + 4 features');
  sort.items.forEach((i) => histMatch(panel, i.label, i.id === 'b1' ? 'Ćirilica' : sort.categories.find((c) => c.id === i.answer).label));
  histButton(panel, 'Proveri odgovor').click();
  expect(panel.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 13/14', panel.querySelector('.result').textContent);

  p.click(tab(p, 'Prepoznaj pismo'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-qimage'));
  panel = visiblePanel(p);
  const rec = partOf(json, 'recognize').questions;
  expect(rec.length === 8 && rec.filter((q) => q.correct === 0).length === 4 && rec.every((q) => q.options.join() === 'Glagoljica,Ćirilica'), 'eight samples, two answers');
  expect(rec.every((q) => /prepoznaješ po/.test(q.explanation)), 'every answer says how to recognise the script');
  expect(answerShuffled(panel, rec, [1]) === '7/8', 'recognised');

  p.click(tab(p, 'Istorijski spomenici'));
  await waitFor(() => bdPart(p, 'monuments.0')?.querySelector('.cd-card'));
  const cardsPart = bdPart(p, 'monuments.0');
  expect(cardsPart.querySelectorAll('.cd-card').length === 3, 'three monuments');
  cardsPart.querySelector('[data-card="miroslav"] .cd-head').click();
  expect(cardsPart.querySelector('[data-card="miroslav"]').textContent.includes('Narodnom muzeju u Beogradu'), 'Miroslav Gospel kept in Belgrade');
  panel = bdPart(p, 'monuments.1');
  const mon = json.modes.find((m) => m.id === 'monuments').parts[1];
  mon.items.forEach((i) => histMatch(panel, i.label, mon.categories.find((c) => c.id === i.answer).label));
  histButton(panel, 'Proveri odgovor').click();
  expect(panel.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 6/6', 'monuments matched');
  expect(!JSON.stringify(mon).match(/Temnićki[^"]*\d{3,4}\./), 'no exact date for the Temnić inscription');
});

await test('IST_10_05 Serbs: two waves, facts sorted, evidence board, true/false with corrections, Serbs or Rus', async () => {
  const id = `${H10}/christianization-of-serbs`;
  const p = await open(id);
  const json = await loadJson(id);
  await waitFor(() => p.$$('.xp-hotspot').length === 2);
  expect(p.text('.md-intro').includes('dugotrajan proces'), 'shared explanation');
  byText(p.$$('.xp-hotspot'), 'Drugi i najjači talas – IX vek').click();
  expect(p.text('.xp-info').includes('Mutimir') && p.text('.xp-info').includes('druga polovina IX veka'), 'second wave');

  p.click(tab(p, 'Razvrstaj činjenice'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 8);
  let panel = visiblePanel(p);
  const sort = partOf(json, 'sort');
  sort.items.forEach((i) => histMatch(panel, i.label, i.id === 'w7' ? 'Prvi talas' : sort.categories.find((c) => c.id === i.answer).label));
  histButton(panel, 'Proveri odgovor').click();
  expect(panel.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 7/8' && panel.querySelector('.result').textContent.includes('Knez Mutimir'), 'Mutimir belongs to the second wave');

  p.click(tab(p, 'Istoričar istražuje'));
  await waitFor(() => bdPart(p, 'evidence.0')?.querySelector('.cd-card'));
  const board = bdPart(p, 'evidence.0');
  board.querySelector('[data-card="pagania"] .cd-head').click();
  expect(board.querySelector('.tl-progress').textContent === 'Istraženo: 0/4', 'opening is not yet investigating');
  board.querySelector('[data-card="pagania"] .cd-reveal').click();
  const answer = board.querySelector('[data-card="pagania"] .cd-answer').textContent;
  expect(answer.includes('Trag starih verovanja') && answer.includes('stara paganska verovanja'), answer);
  expect(board.querySelector('.tl-progress').textContent === 'Istraženo: 1/4', 'one investigated');
  panel = bdPart(p, 'evidence.1');
  const ev = json.modes.find((m) => m.id === 'evidence').parts[1];
  ev.items.forEach((i) => histMatch(panel, i.label, ev.categories.find((c) => c.id === i.answer).label));
  histButton(panel, 'Proveri odgovor').click();
  expect(panel.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 4/4', 'evidence sorted');

  p.click(tab(p, 'Tačno ili netačno'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  panel = visiblePanel(p);
  const tf = partOf(json, 'truefalse').questions;
  expect(tf.length === 11 && tf.filter((q) => q.correct === 1).length === 4 && tf.filter((q) => q.correct === 1).every((q) => q.explanation.startsWith('Ispravno:')), '11 statements, 4 false ones corrected');
  expect(answerShuffled(panel, tf) === '11/11', 'true or false');

  p.click(tab(p, 'Srbi ili Rusi?'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 7);
  panel = visiblePanel(p);
  const sr = partOf(json, 'serbs-rus');
  sr.items.forEach((i) => histMatch(panel, i.label, sr.categories.find((c) => c.id === i.answer).label));
  histButton(panel, 'Proveri odgovor').click();
  expect(panel.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 7/7', 'Serbs or Rus');
});

await test('IST_10 all six exercises: same facts everywhere, no uncertain attribution scored, no other lessons, no names of children', async () => {
  const slugs = ['timeline', 'historical-figures', 'cause-and-effect', 'slavic-scripts', 'christianization-of-serbs', 'final-challenge'];
  const all = await Promise.all(slugs.map((s) => loadJson(`${H10}/${s}`)));
  const text = JSON.stringify(all);
  expect(!/Elena/.test(text), 'no child names');
  expect(!/Vilijem|Kapet|Plantagenet|Stogodišnj/.test(text), 'nothing from other history lessons');
  for (const wrong of [/Moravsk[a-z]* misij[a-z]* [^"]{0,30}(869|988|1054)\. godine/, /Mutimir[^".]{0,40}VII vek/, /Iraklij[^".]{0,40}IX vek/, /Marijino jevanđelje[^"]{0,30}ćiril/, /Miroslavljevo jevanđelje[^"]{0,30}glagolj/]) {
    expect(!wrong.test(text), `inconsistent fact: ${wrong}`);
  }
  // Scored questions never take "Kliment created Cyrillic" as the right answer.
  const scored = [];
  const walk = (node) => {
    if (Array.isArray(node)) node.forEach(walk);
    else if (node && typeof node === 'object') {
      if (Array.isArray(node.options) && node.correct !== undefined) scored.push([node.options].flat()[Array.isArray(node.correct) ? node.correct[0] : node.correct]);
      Object.values(node).forEach(walk);
    }
  };
  walk(all);
  expect(scored.length > 60 && !scored.some((o) => /Kliment/.test(o) && /ćiril/i.test(o)), 'Cyrillic author never scored');
  for (const [slug, json] of slugs.map((s, i) => [s, all[i]])) expect(json.subtitle === 'IST_10 · Pokrštavanje Slovena' && json.type === 'modes', `${slug} header`);
});

// ---------------------------------------------------------------- IST_12 phase 1: timeline, historical figures, compare the crusades
const H12 = 'grade-06/history/IST_12';

await test('IST_12_01 timeline: wars as coloured bars, 1095/1096/1099 explained, events ordered, years and wars recognised', async () => {
  const id = `${H12}/timeline`;
  const p = await open(id);
  const json = await loadJson(id);
  await waitFor(() => p.$$('.tl-row').length === 9);
  expect(p.$$('.tl-century').map((c) => c.textContent).join() === 'XI. vek,XII. vek,XIII. vek', 'three centuries');
  expect(p.$$('.tl-span-label').length === 3 && p.$$('.tl-span-label.tl-accent-2').length === 1, 'three wars, each in its colour');
  expect(p.$$('.tl-row.is-range').length === 3 && p.$$('.tl-row.is-range .tl-tag.is-range').length === 3, 'multi-year wars marked');
  expect(p.$('.tl-row[data-event="first"] .tl-year').textContent === '1096–1099.', 'war shown with its period');
  expect(p.$$('.tl-row.in-span.tl-span-3').length === 3, 'Fourth Crusade bar covers 1202–1204');
  expect(p.$$('.tl-icon').length === 9 && p.$$('.tl-icon').every((img) => img.src.includes('/IST_12/images/')), 'a picture for every event');
  expect(p.text('.md-intro').includes('1095. – poziv pape Urbana II') && p.text('.md-intro').includes('obe godine su tačne'), 'notebook and textbook dates explained');

  p.click(tab(p, 'Poređaj događaje'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.ord-item').length === 8);
  const panel = visiblePanel(p);
  const ord = partOf(json, 'order');
  const target = ord.correctOrder.map((oid) => ord.items.find((i) => i.id === oid).label);
  target.forEach((label, t) => {
    for (let guard = 0; guard < 20; guard += 1) {
      const items = [...panel.querySelectorAll('.ord-item')];
      const idx = items.findIndex((el) => el.querySelector('.ord-label').textContent === label);
      if (idx <= t) break;
      items[idx].querySelectorAll('.ord-move')[0].click();
    }
  });
  histButton(panel, 'Proveri odgovor').click();
  expect(panel.querySelector('.result .score').textContent.includes('8/8'), panel.querySelector('.result').textContent);
  expect(target.at(-1) === 'Osvajanje Carigrada i nastanak Latinskog carstva', 'events of 1204 on one card');

  p.click(tab(p, 'Pronađi godinu'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  const years = partOf(json, 'year').questions;
  expect(years.find((q) => q.question === 'Kada su krstaši osvojili Jerusalim?').options[0] === '1099.', 'Jerusalem 1099');
  expect(answerShuffled(visiblePanel(p), years, [2]).includes('8/9'), 'years');

  p.click(tab(p, 'Koji je to rat?'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  const wars = partOf(json, 'war').questions;
  expect(wars.every((q) => q.options.join() === 'Prvi krstaški rat,Treći krstaški rat,Četvrti krstaški rat'), 'only the crusades of the lesson');
  expect(answerShuffled(visiblePanel(p), wars).includes('7/7'), 'wars');
});

await test('IST_12_03 figures: six symbol cards, rulers and countries, deeds, clues revealed one at a time', async () => {
  const id = `${H12}/historical-figures`;
  const p = await open(id);
  const json = await loadJson(id);
  await waitFor(() => p.$$('.cd-card').length === 6);
  p.$('[data-card="frederick"] .cd-head').click();
  expect(p.$('[data-card="frederick"]').textContent.includes('Stefanom Nemanjom u Nišu'), 'Barbarossa met Nemanja in Niš');
  expect(visiblePanel(p).textContent.includes('to nisu portreti'), 'symbols, not portraits');

  p.click(tab(p, 'Vladar i država'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 3);
  let panel = visiblePanel(p);
  histMatch(panel, 'Ričard Lavlje Srce', 'Francuska');
  histMatch(panel, 'Filip II Avgust', 'Engleska');
  histMatch(panel, 'Fridrih I Barbarosa', 'Sveto rimsko carstvo');
  histButton(panel, 'Proveri odgovor').click();
  expect(panel.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 1/3', 'England and France swapped');
  histButton(panel, 'Ponovi pogrešne odgovore').click();
  histMatch(panel, 'Ričard Lavlje Srce', 'Engleska');
  histMatch(panel, 'Filip II Avgust', 'Francuska');
  histButton(panel, 'Proveri odgovor').click();
  expect(panel.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 1/3', 'a retry does not raise the score');

  p.click(tab(p, 'Ličnost i događaj'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 6);
  panel = visiblePanel(p);
  const ev = partOf(json, 'events');
  ev.items.forEach((i) => histMatch(panel, i.label, ev.categories.find((c) => c.id === i.answer).label));
  histButton(panel, 'Proveri odgovor').click();
  expect(panel.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 6/6', 'deeds');

  p.click(tab(p, 'Pogodi ličnost'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-clue-list'));
  panel = visiblePanel(p);
  const guess = partOf(json, 'guess').questions;
  const names = ['Papa Urban II', 'Saladin', 'Ričard Lavlje Srce', 'Filip II Avgust', 'Fridrih I Barbarosa', 'Stefan Nemanja'];
  expect(guess.length === 12 && names.every((n) => guess.filter((q) => q.options[0] === n).length === 2), 'two clue sets per figure');
  const clueSet = () => guess.find((q) => q.clues[0] === panel.querySelector('.mc-clue-list li').textContent);
  expect(panel.querySelectorAll('.mc-clue-list li').length === 1, 'one clue at first');
  panel.querySelector('.mc-next-clue').click();
  expect(panel.querySelectorAll('.mc-clue-list li').length === 2 && panel.querySelector('.mc-next-clue').textContent.includes('3/3'), 'second clue');
  const q = clueSet();
  [...panel.querySelectorAll('.mc-option')].find((o) => optionText(o) === q.options[q.correct]).click();
  expect(panel.querySelectorAll('.mc-clue-list li').length === 3 && !panel.querySelector('.mc-next-clue'), 'all clues after the answer');
});

await test('IST_12_04 compare: three crusade cards, 16 cards sorted, table with random empty cells', async () => {
  const id = `${H12}/compare-crusades`;
  const p = await open(id);
  const json = await loadJson(id);
  await waitFor(() => p.$$('.cd-card').length === 3);
  expect(p.text('.md-intro').includes('1204. krstaši osvajaju Carigrad, ne Jerusalim'), 'the easy-to-mix years');
  p.$('[data-card="third"] .cd-head').click();
  expect(p.$('[data-card="third"]').textContent.includes('Jerusalim ostaje pod muslimanskom vlašću'), 'Third Crusade outcome');

  p.click(tab(p, 'Razvrstaj kartice'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 16);
  let panel = visiblePanel(p);
  const sort = partOf(json, 'sort');
  expect(['first', 'third', 'fourth'].map((c) => sort.items.filter((i) => i.answer === c).length).join() === '4,7,5', '4 + 7 + 5 cards');
  sort.items.forEach((i) => histMatch(panel, i.label, i.label === 'Osvajanje Carigrada' ? 'Prvi krstaški rat' : sort.categories.find((c) => c.id === i.answer).label));
  histButton(panel, 'Proveri odgovor').click();
  expect(panel.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 15/16', 'sorted');
  expect([...panel.querySelectorAll('.mt-row.is-wrong .mt-feedback')].some((f) => f.textContent.includes('Carigrad je osvojen 1204')), 'mistake explained');

  p.click(tab(p, 'Popuni tabelu'));
  await waitFor(() => bdPart(p, 'table.0')?.querySelector('.bd-table'));
  const part = bdPart(p, 'table.0');
  const cfg = partOf(json, 'table');
  const blanks = () => [...part.querySelectorAll('.bd-slot')].map((s) => s.dataset.slot);
  expect(blanks().length === 6 && cfg.rows.every((_, r) => blanks().some((s) => s.startsWith(`${r}.`))), 'six empty cells, one in every row');
  const cellOf = (slot) => { const [r, c] = slot.split('.').map(Number); return cfg.rows[r].cells[c]; };
  const first = blanks();
  // the first two cards swapped, the rest right
  bdPut(part, cellOf(first[1]), first[0]);
  bdPut(part, cellOf(first[0]), first[1]);
  first.slice(2).forEach((slot) => bdPut(part, cellOf(slot), slot));
  bdButton(part, 'check').click();
  expect(bdScore(part) === 'Tačno iz prvog pokušaja: 4/6', bdScore(part));
  bdButton(part, 'retry').click();
  bdPut(part, cellOf(first[0]), first[0]);
  bdPut(part, cellOf(first[1]), first[1]);
  bdButton(part, 'check').click();
  expect(bdScore(part) === 'Tačno iz prvog pokušaja: 4/6' && part.querySelector('.bd-result').textContent.includes('Prvi krstaški rat ostvario je cilj'), 'counted once, explanation');
  let changed = false;
  for (let i = 0; i < 6 && !changed; i += 1) {
    bdButton(part, 'restart').click();
    changed = blanks().join() !== first.join();
  }
  expect(changed && !part.querySelector('.bd-result') && blanks().length === 6, 'a new attempt hides other cells');
});

await test('IST_12 exercises: same facts everywhere, no Second Crusade, no child names', async () => {
  const slugs = ['timeline', 'crusades-map', 'historical-figures', 'compare-crusades', 'knightly-orders', 'cause-and-effect', 'final-challenge'];
  const all = await Promise.all(slugs.map((s) => loadJson(`${H12}/${s}`)));
  // False statements of "Tačno ili netačno" are wrong on purpose; their corrections stay in.
  const text = JSON.stringify(all, (key, value) => (value && value.options?.join() === 'Tačno,Netačno' && value.correct === 1 ? { explanation: value.explanation } : value));
  expect(!/Elena/.test(text), 'no child names');
  expect(!/Drugi krstaški|Peti krstaški/.test(text), 'only the First, Third and Fourth Crusade');
  for (const wrong of [/Saladin[^".]{0,40}1099/, /1187[^".]{0,30}krstaši osvaj/, /Carigrad[^".]{0,30}1099/, /Jerusalim[^".·]{0,20}1204\./, /Ričard[^".]{0,30}francusk/i]) {
    expect(!wrong.test(text), `inconsistent fact: ${wrong}`);
  }
  for (const [slug, json] of slugs.map((s, i) => [s, all[i]])) expect(json.subtitle === 'IST_12 · Krstaški ratovi' && json.type === 'modes', `${slug} header`);
});

// ---------------------------------------------------------------- IST_12 phase 2: map of the crusades, monastic military orders
await test('IST_12_02 map: four layers switched on and off, city texts per layer, zoomed views, cities found on a map without names', async () => {
  const id = `${H12}/crusades-map`;
  const p = await open(id);
  const json = await loadJson(id);
  await waitFor(() => p.$$('.xp-layer').length === 4 && p.$('.xp-svg'));
  const layer = (l) => p.$(`.xp-layer[data-layer="${l}"]`);
  const shown = (svgId) => p.$(`.xp-svg [data-source-id="${svgId}"]`).style.display !== 'none';
  const spotButton = (label) => p.$$('.xp-hotspot').find((b) => b.textContent === label);
  expect(layer('first').getAttribute('aria-pressed') === 'true' && shown('layer-first') && !shown('layer-third') && !shown('layer-states'), 'only the First Crusade at the start');
  expect(spotButton('Pravac: Prvi krstaški rat') && !spotButton('Pravci: Treći krstaški rat').offsetParent && !spotButton('4 Jerusalimska kraljevina').offsetParent, 'buttons of hidden layers are hidden');
  layer('third').click();
  expect(shown('layer-third') && p.text('.xp-info').includes('Barbarosa') && p.text('.xp-info').includes('primirjem'), 'Third Crusade layer explained');
  spotButton('Niš').click();
  expect(p.text('.xp-info').includes('Na putu ka Svetoj zemlji Fridrih I Barbarosa susreo se sa Stefanom Nemanjom u Nišu.'), 'Niš in the Third Crusade');
  svgClick(p, p.$('.xp-svg [data-source-id="city-jerusalim"] .ring'));
  const jer = p.text('.xp-info');
  expect(jer.includes('1099. – Krstaši osvajaju Jerusalim.') && jer.includes('Jerusalim je 1187. godine osvojio Saladin. Krstaši ga u Trećem krstaškom ratu nisu ponovo osvojili.'), jer);
  layer('first').click();
  layer('third').click();
  layer('fourth').click();
  expect(!shown('layer-first') && shown('layer-fourth') && p.text('.xp-info').includes('1204. – Osvajanje Carigrada i stvaranje Latinskog carstva.'), 'Fourth Crusade layer');
  layer('states').click();
  spotButton('4 Jerusalimska kraljevina').click();
  expect(p.text('.xp-info').includes('Najznačajnija krstaška država') && p.text('.xp-info').includes('Latinsko carstvo'), 'Kingdom of Jerusalem is not the Latin Empire');
  layer('states').click();
  expect(!spotButton('4 Jerusalimska kraljevina').offsetParent && !p.$('.xp-hotspot[aria-pressed="true"]'), 'switching a layer off clears its selection');
  p.$('.xp-views [data-view="east"]').click();
  expect(p.$('.xp-svg').getAttribute('viewBox') === '420 230 380 384', 'zoomed to the east');
  expect(!/null/.test(p.text('.xp-info')), 'no empty values');

  p.click(tab(p, 'Pronađi mesto'));
  await waitFor(() => visiblePanel(p)?.querySelector('.pq-svg .pq-target'));
  const quiz = visiblePanel(p);
  expect(quiz.querySelector('.pq-svg').dataset.state === 'quiz', 'city names hidden');
  const { questions } = partOf(json, 'find');
  expect(questions.length === 6, 'six places');
  for (let i = 0; i < questions.length; i += 1) {
    const q = pqAnswer(quiz, questions);
    if (i === 0) svgClick(p, pqPart(quiz, q.answer === 'nis' ? 'carigrad' : 'nis'));
    svgClick(p, pqPart(quiz, q.answer));
    expect(quiz.querySelector('.pq-feedback.is-correct') && quiz.querySelector('.pq-feedback').textContent.includes(q.explanation.split(':')[0]), `found ${q.answer}`);
    quiz.querySelector('.actions .btn-primary').click();
  }
  expect(quiz.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 5/6', quiz.querySelector('.result .score').textContent);

  p.click(tab(p, 'Pitanja o karti'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  expect(answerShuffled(visiblePanel(p), partOf(json, 'questions').questions).includes('5/5'), 'map questions');
});

await test('IST_12_05 orders: three shields, recognised by picture and description, matched, shared tasks ticked', async () => {
  const id = `${H12}/knightly-orders`;
  const p = await open(id);
  const json = await loadJson(id);
  await waitFor(() => p.$$('.xp-hotspot').length === 3);
  svgClick(p, p.$('.xp-svg [data-source-id="hospitallers"] rect'));
  expect(p.text('.xp-info').includes('hospitalci') && p.text('.xp-info').includes('beli krst'), 'Hospitallers');
  expect(p.$$('.xp-card').some((c) => c.textContent.includes('menjao se tokom vremena')), 'designs changed over time');

  p.click(tab(p, 'Prepoznaj red'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  const rec = partOf(json, 'recognize').questions;
  expect(rec.filter((q) => q.image).length === 3 && new Set(rec.map((q) => q.question)).size === rec.length, 'three shields, distinct questions');
  expect(answerShuffled(visiblePanel(p), rec, [0]).includes('7/8'), 'recognised');

  p.click(tab(p, 'Red i znak'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 3);
  let panel = visiblePanel(p);
  const m = partOf(json, 'match');
  m.items.forEach((i) => histMatch(panel, i.label, m.categories.find((c) => c.id === i.answer).label));
  histButton(panel, 'Proveri odgovor').click();
  expect(panel.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 3/3', 'matched');

  p.click(tab(p, 'Koji je njihov zadatak?'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.md-part').length === 3 && visiblePanel(p).querySelector('.msel-row'));
  panel = visiblePanel(p).querySelector('.md-part');
  const parts = json.modes.find((x) => x.id === 'tasks').parts;
  expect(parts[0].statements.filter((s) => s.correct).map((s) => s.text).join() === 'Zaštita hodočasnika,Zaštita trgovaca,Odbrana krstaških država', 'shared tasks');
  for (const s of parts[0].statements) {
    if (s.correct || s.text === 'Upravljanje Vizantijskim carstvom') [...panel.querySelectorAll('.msel-row')].find((r) => r.querySelector('.msel-label').textContent === s.text).querySelector('input').click();
  }
  histButton(panel, 'Proveri odgovor').click();
  const row = [...panel.querySelectorAll('.msel-row')].find((r) => r.textContent.includes('Upravljanje Vizantijskim'));
  expect(row.classList.contains('is-wrong') && row.textContent.includes('vizantijski carevi'), 'wrong tick explained');
  expect(panel.querySelector('.result .score').textContent === 'Tačno označeno: 5/6', panel.querySelector('.result .score').textContent);
  // Orders are never told apart only by a task they share.
  const distinct = parts[2].statements.filter((s) => s.correct).map((s) => s.text);
  expect(distinct.every((t) => !/Zaštita hodočasnika|Odbrana krstaških/.test(t)), 'distinguishing statements are specific');
});

// ---------------------------------------------------------------- IST_12 phase 3: causes and consequences, final challenge
// Answers the current assessment question inside a tab panel (any kind; options may be shuffled).
const i12Answer = (p, panel, bank, right) => {
  const shown = panel.querySelector('.mc-question').textContent;
  const q = bank.find((x) => x.question === shown);
  expect(q, `unknown question "${shown}"`);
  if (q.kind === 'order') {
    const labels = () => [...panel.querySelectorAll('.as-order-label')].map((l) => l.textContent);
    if (right) {
      for (let i = 0; i < q.items.length; i += 1) {
        for (let guard = 0; guard < 20 && labels().indexOf(q.items[i]) !== i; guard += 1) {
          panel.querySelectorAll('.as-order-row')[labels().indexOf(q.items[i])].querySelectorAll('.as-move')[0].click();
        }
      }
    } else {
      panel.querySelector('.as-move:not([disabled])').click();
      if (labels().join() === q.items.join()) panel.querySelector('.as-move:not([disabled])').click();
    }
  } else if (q.kind === 'label') {
    const markers = [...panel.querySelectorAll('.as-marker circle:not(.as-anchor)')];
    const answers = markers.map((c) => q.labels.find((l) => l.marker.x === Number(c.getAttribute('cx')) && l.marker.y === Number(c.getAttribute('cy'))).answer);
    [...panel.querySelectorAll('.as-select')].forEach((s, i) => p.choose(s, right ? answers[i] : answers[(i + 1) % answers.length]));
  } else {
    asAnswer(panel, bank, right);
  }
  return q;
};

await test('IST_12_06 causes: chains with a card that does not belong, motives, consequences in four areas, why', async () => {
  const id = `${H12}/cause-and-effect`;
  const p = await open(id);
  const json = await loadJson(id);
  await waitFor(() => p.$$('.md-part[data-part^="chains."]').length === 5 && bdPart(p, 'chains.0')?.querySelector('.bd-slot'));
  const chains = partsOf(json, 'chains');
  expect(chains.length === 5 && chains.every((c) => c.nodes.map((n) => n.kind).join() === 'cause,event,consequence' && c.distractors.length === 1), 'five chains of three');
  let part = bdPart(p, 'chains.0');
  expect(part.querySelectorAll('.bd-card').length === 4, 'three cards and one that does not belong');
  bdPut(part, 'Saladin osvaja Jerusalim 1187.', 'c1a');
  bdPut(part, 'Papa Urban II poziva u krstaški rat', 'c1b');
  bdPut(part, 'Pokrenut je Prvi krstaški rat', 'c1c');
  bdButton(part, 'check').click();
  expect(bdScore(part) === 'Tačno iz prvog pokušaja: 2/3' && part.querySelector('.bd-slot-wrap.is-wrong .bd-feedback').textContent.includes('povod za Treći'), 'wrong card explained');
  bdButton(part, 'retry').click();
  bdPut(part, 'Turci Seldžuci osvajaju Jerusalim', 'c1a');
  bdButton(part, 'check').click();
  expect(bdScore(part) === 'Tačno iz prvog pokušaja: 2/3' && part.querySelector('.bd-explanation').textContent.includes('Klermonu'), 'counted once, explanation');
  part = bdPart(p, 'chains.3');
  chains[3].nodes.forEach((n) => bdPut(part, n.label, n.id));
  bdButton(part, 'check').click();
  expect(bdScore(part) === 'Tačno iz prvog pokušaja: 3/3' && chains[3].nodes[2].label === 'Nastaje Latinsko carstvo', 'Venice chain');

  p.click(tab(p, 'Zašto su odlazili?'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 6);
  let panel = visiblePanel(p);
  expect(p.text('.md-panel:not([hidden]) .md-intro').includes('više razloga u isto vreme'), 'several motives at once');
  const mot = partOf(json, 'motives');
  mot.items.forEach((i) => histMatch(panel, i.label, mot.categories.find((c) => c.id === i.answer).label));
  histButton(panel, 'Proveri odgovor').click();
  expect(panel.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 6/6', 'motives');

  p.click(tab(p, 'Razvrstaj posledice'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 12);
  panel = visiblePanel(p);
  const cons = partOf(json, 'consequences');
  expect(['economy', 'society', 'culture', 'religion'].map((c) => cons.items.filter((i) => i.answer === c).length).join() === '3,2,3,4', '3 + 2 + 3 + 4');
  cons.items.forEach((i) => histMatch(panel, i.label, i.label === 'Jačanje Venecije i Đenove' ? 'Kultura' : cons.categories.find((c) => c.id === i.answer).label));
  histButton(panel, 'Proveri odgovor').click();
  expect(panel.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 11/12', 'consequences');
  expect(p.text('.md-panel:not([hidden]) .md-intro').includes('nisu bili jedini uzrok'), 'feudalism: not the only cause');

  p.click(tab(p, 'Objasni zašto'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  const why = partOf(json, 'why').questions;
  expect(why.length === 5 && why.every((q) => q.optionFeedback.slice(1).every((f) => f.length > 10)), 'every wrong answer explained');
  expect(answerShuffled(visiblePanel(p), why).includes('5/5'), 'why');
});

await test('IST_12_07 final: 22 lesson questions in every mode type, quick check with a map, challenge for a five, results with topics', async () => {
  const id = `${H12}/final-challenge`;
  const p = await open(id);
  const json = await loadJson(id);
  await waitFor(() => p.$('.md-panel:not([hidden]) .rv-card, .md-panel:not([hidden]) .rv-question') || p.$$('.md-tabs .seg').length === 5);
  const learn = partOf(json, 'learn');
  expect(learn.questions.length === 22 && learn.questions.every((q) => /Nivo [AB]/.test(q.hint)), '22 cards with levels');
  const answers = learn.questions.map((q) => q.answer).join(' | ');
  for (const fact of ['Turci Seldžuci', 'Papa Urban II', '1095. godine u Klermonu', '1096–1099', '1099.', 'Jerusalimska kraljevina', 'Templari, jovanovci i tevtonci',
    'Saladin', '1189–1192', 'Primirjem između Ričarda i Saladina', 'Pod muslimanskom vlašću', 'Sa Fridrihom I Barbarosom', '1202–1204', 'Venecija', 'Carigrad', 'Latinsko carstvo']) {
    expect(answers.includes(fact), `answer "${fact}"`);
  }

  const full = partOf(json, 'full');
  expect(full.questions.length === 22 && full.perSession === 22, 'all 22 questions');
  expect(['choice', 'multi', 'text', 'match'].every((k) => full.questions.some((q) => q.kind === k)), 'mixed kinds');
  const quick = partOf(json, 'quick');
  expect(quick.perSession === 10 && quick.questions.some((q) => q.kind === 'label') && quick.questions.filter((q) => q.id.startsWith('T')).length === 10, 'quick: pool with map and true/false');
  const top = partOf(json, 'top');
  expect(top.questions.length === 15 && top.questions.some((q) => q.kind === 'order') && top.questions.some((q) => q.kind === 'match'), 'challenge: 15 with ordering and cause-effect');
  const falseOnes = quick.questions.filter((q) => q.id.startsWith('T') && q.correct === 1);
  expect(falseOnes.length === 3 && falseOnes.every((q) => q.explanation.startsWith('Ispravno:')), 'false statements corrected');
  expect(full.questions.find((q) => q.id === 'F07').accept.includes('1095-1099'), 'notebook dates accepted for the First Crusade');

  // Brza provera: answer everything (one wrong), see the result.
  p.click(tab(p, 'Brza provera'));
  await waitFor(() => histButton(visiblePanel(p), 'Započni brzu proveru'));
  let panel = visiblePanel(p);
  histButton(panel, 'Započni brzu proveru').click();
  const seen = [];
  for (let i = 0; i < 10; i += 1) {
    seen.push(i12Answer(p, panel, quick.questions, i !== 0).id);
    if (i < 9) panel.querySelector('[data-focus="next"]').click();
  }
  expect(seen.includes('M01') && seen.includes('F08') && seen.includes('F11'), `required questions: ${seen}`);
  histButton(panel, 'Završi vežbu').click();
  const result = panel.querySelector('.result').textContent;
  expect(result.includes('Tačnih odgovora') && result.includes('9') && result.includes('Netačnih odgovora') && result.includes('90%') && result.includes('Odlično poznaješ lekciju!'), result.slice(0, 300));
  expect(panel.querySelector('.as-topic-table') && histButton(panel, 'Ponovi pogrešna pitanja') && histButton(panel, 'Pokušaj ponovo'), 'topics and buttons');
  const back = [...panel.querySelectorAll('a.btn')].find((a) => a.textContent === 'Vrati se na učenje');
  expect(back && back.href.includes('mode=learn') && decodeURIComponent(back.href).includes('IST_12/final-challenge'), `back to learning: ${back?.href}`);

  // Izazov za peticu: everything wrong → the lowest message.
  p.click(tab(p, 'Izazov za peticu'));
  await waitFor(() => histButton(visiblePanel(p), 'Započni izazov'));
  panel = visiblePanel(p);
  histButton(panel, 'Započni izazov').click();
  for (let i = 0; i < 15; i += 1) {
    i12Answer(p, panel, top.questions, false);
    if (i < 14) panel.querySelector('[data-focus="next"]').click();
  }
  histButton(panel, 'Završi vežbu').click();
  expect(panel.querySelector('.result').textContent.includes('Vrati se na učenje i pokušaj ponovo.'), 'below 60%');

  // Typed years must be exact.
  const { answerMatches } = await import('../assets/js/engines/recall.js');
  const third = full.questions.find((q) => q.id === 'F12');
  expect(answerMatches('1189-1192', third) && answerMatches('1189. – 1192.', third) && !answerMatches('1189-1193', third), 'years exact');
  expect(answerMatches('Seldzuci', full.questions.find((q) => q.id === 'F03')), 'name without diacritics');

  p.click(tab(p, 'Tačno ili netačno'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  expect(answerShuffled(visiblePanel(p), partOf(json, 'truefalse').questions).includes('10/10'), 'true or false');
});

// ---------------------------------------------------------------- IST_14 phase 1: rise of towns, crafts and trade, Romanesque and Gothic
const H14 = 'grade-06/history/IST_14';
// Puts an ordering panel in the given order with the ▲ buttons.
const i14Order = (panel, labels) => {
  labels.forEach((label, t) => {
    for (let guard = 0; guard < 20; guard += 1) {
      const items = [...panel.querySelectorAll('.ord-item')];
      const idx = items.findIndex((el) => el.querySelector('.ord-label').textContent === label);
      if (idx <= t) break;
      items[idx].querySelectorAll('.ord-move')[0].click();
    }
  });
};
const psButton = (root, label) => byText([...root.querySelectorAll('.ps-button')], label);

await test('IST_14_01 rise of towns: story, chain ordered, every right place found on the landscape, gaps filled', async () => {
  const id = `${H14}/rise-of-towns`;
  const p = await open(id);
  const json = await loadJson(id);
  expect(p.text('.md-intro').includes('pojednostavljen') && p.text('.md-intro').includes('međusobno povezani'), 'the chain is a simplification');
  await waitFor(() => bdPart(p, 'learn.0')?.querySelector('.bd-next'));
  const story = bdPart(p, 'learn.0');
  expect(story.querySelectorAll('.bd-node').length === 1, 'first step only');
  story.querySelector('.bd-all').click();
  expect(story.querySelectorAll('.bd-node').length === 6 && story.querySelector('.bd-explanation').textContent.includes('U gradovima se razvio novi društveni sloj – građanstvo.'), 'whole story with the final explanation');
  await waitFor(() => p.$$('.xp-hotspot').length === 6);
  byText(p.$$('.xp-hotspot'), 'Izolovano planinsko područje – nije pogodno').click();
  expect(p.text('.xp-info').includes('daleko od puteva'), 'the mountain is explained');

  p.click(tab(p, 'Složi lanac'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.ord-item').length === 6);
  let panel = visiblePanel(p);
  const chain = partOf(json, 'chain');
  i14Order(panel, chain.correctOrder.map((cid) => chain.items.find((i) => i.id === cid).label));
  histButton(panel, 'Proveri odgovor').click();
  expect(panel.querySelector('.result .score').textContent.includes('6/6') && panel.querySelector('.result').textContent.includes('Prestanak velikih varvarskih upada omogućio je bezbednije putovanje'), panel.querySelector('.result').textContent);
  expect(chain.items[0].label === 'Prestanak velikih varvarskih upada.' && chain.items[5].label === 'Nastanak novog društvenog sloja – građanstva.', 'six cards of the spec');

  p.click(tab(p, 'Gde nastaje grad?'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.ps-button').length === 6);
  panel = visiblePanel(p);
  expect(panel.querySelector('.pq-question').textContent === 'Izaberi mesta koja su bila pogodna za razvoj srednjovekovnih gradova.', 'question of the spec');
  svgClick(p, panel.querySelector('.ps-svg [data-ps="mountain"]'));
  expect(panel.querySelector('.pq-feedback.is-wrong').textContent.includes('Pokušaj ponovo') && panel.querySelector('.pq-feedback').textContent.includes('daleko od puteva'), 'wrong place explained');
  expect(panel.querySelector('[data-place="mountain"]').classList.contains('is-wrong'), 'the wrong pick stays marked');
  svgClick(p, panel.querySelector('.ps-svg [data-ps="river"]'));
  expect(panel.querySelector('.pq-feedback.is-correct').textContent.includes('Tačno!') && panel.querySelector('.ps-found').textContent === 'Pronađeno: 1/5', 'right place found');
  ['Raskrsnica puteva', 'Morska obala', 'Episkopsko središte', 'Put prema centru hodočašća'].forEach((l) => psButton(panel, l).click());
  expect(panel.querySelector('.result .score').textContent === 'Rezultat: 4/5' && panel.querySelector('.result').textContent.includes('Završeno!'), panel.querySelector('.result')?.textContent);
  expect(rvSaved().exercises[id].results['places.0'].best.score === 4, 'result saved');
  byText([...panel.querySelectorAll('.btn')], 'Započni ponovo').click();
  expect(panel.querySelector('.ps-found').textContent === 'Pronađeno: 0/5' && !panel.querySelector('.ps-svg .is-wrong'), 'start again');
  byText([...panel.querySelectorAll('.btn')], 'Prikaži rešenje').click();
  expect(panel.querySelectorAll('.ps-svg .pq-target.is-correct').length > 0 && panel.querySelector('[data-place="pilgrim"]').classList.contains('is-correct') && !panel.querySelector('[data-place="mountain"]').classList.contains('is-correct'), 'solution marks only right places');

  p.click(tab(p, 'Dopuni rečenice'));
  await waitFor(() => bdPart(p, 'gaps.0')?.querySelector('.bd-slot'));
  const part = bdPart(p, 'gaps.0');
  bdPut(part, 'XIV', 'century.0');
  bdPut(part, 'trgovina', 'jobs.0');
  bdPut(part, 'zanatstvo', 'jobs.1');
  bdPut(part, 'građanstvo', 'class.0');
  bdButton(part, 'check').click();
  expect(bdScore(part) === 'Tačno iz prvog pokušaja: 3/4', bdScore(part));
  expect(part.textContent.includes('posebno od XII veka'), 'the wrong century is explained');
  bdButton(part, 'retry').click();
  bdPut(part, 'XII', 'century.0');
  bdButton(part, 'check').click();
  expect(part.querySelector('.bd-explanation')?.textContent.includes('trgovinom i zanatstvom'), 'all right');
});

await test('IST_14_03 crafts and trade: workshop explained, people found without names, stages ordered, guilds, exchange, banking', async () => {
  const id = `${H14}/crafts-and-trade`;
  const p = await open(id);
  const json = await loadJson(id);
  await waitFor(() => p.$$('.xp-hotspot').length === 3);
  byText(p.$$('.xp-hotspot'), 'Kalfa').click();
  expect(p.text('.xp-info').includes('Obučeni zanatlija koji radi kod majstora i prima platu.'), 'journeyman explained');
  svgClick(p, p.$('.xp-svg [data-source-id="apprentice"] rect'));
  expect(p.text('.xp-info').includes('Učenik koji uči zanat kod majstora i uglavnom ne prima platu.'), 'apprentice by a click on the drawing');
  expect(p.text('.md-panel:not([hidden])').includes('ŠEGRT → KALFA → MAJSTOR'), 'progression card');
  await waitFor(() => p.$$('.cd-card').length === 3);
  p.$('[data-card="terms"] .cd-head').click();
  expect(p.$('[data-card="terms"]').textContent.includes('Gilde su se češće odnosile na udruženja trgovaca'), 'guilds vs crafts explained');
  await waitFor(() => p.$$('.sim-state').length === 2);
  p.click(p.$$('.sim-state')[1]);
  await waitFor(() => p.$('.ss-svg, .sim-figure svg')?.dataset.state === 'money');
  expect(p.text('.sim-description').includes('Robnonovčana privreda – privreda u kojoj se proizvodi i usluge kupuju i prodaju pomoću novca.'), 'money economy defined');

  p.click(tab(p, 'Ko je ko?'));
  await waitFor(() => visiblePanel(p)?.querySelector('.pq-question'));
  let panel = visiblePanel(p);
  expect(panel.querySelector('.pq-svg').dataset.state === 'quiz', 'names hidden');
  const who = partOf(json, 'who');
  for (let i = 0; i < who.questions.length; i += 1) {
    const q = pqAnswer(panel, who.questions);
    svgClick(p, pqPart(panel, q.answer));
    panel.querySelector('[data-focus="next"]').click();
  }
  expect(panel.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 6/6', panel.querySelector('.result .score').textContent);

  p.click(tab(p, 'Put do majstora'));
  await waitFor(() => bdPart(p, 'path.1')?.querySelectorAll('.ord-item').length === 4);
  const stages = bdPart(p, 'path.0');
  i14Order(stages, ['ŠEGRT', 'KALFA', 'MAJSTOR']);
  histButton(stages, 'Proveri odgovor').click();
  expect(stages.querySelector('.result .score').textContent.includes('3/3'), 'stages');
  const events = bdPart(p, 'path.1');
  i14Order(events, ['Uči zanat.', 'Postaje plaćeni pomoćnik.', 'Polaže ispit pred članovima udruženja.', 'Otvara sopstvenu radionicu.']);
  histButton(events, 'Proveri odgovor').click();
  expect(events.querySelector('.result .score').textContent.includes('4/4'), 'events');

  p.click(tab(p, 'Esnafi i gilde'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.msel-row').length === 8);
  panel = visiblePanel(p);
  expect(panel.textContent.includes('osnovana radi zaštite interesa svojih članova'), 'guilds defined');
  const row = (t) => [...panel.querySelectorAll('.msel-row')].find((r) => r.querySelector('.msel-label').textContent.startsWith(t));
  ['Štite interese', 'Imaju utvrđena pravila', 'Regulišu prava', 'Organizuju rad', 'Organizuju viteške'].forEach((t) => row(t).querySelector('input').click());
  byText([...panel.querySelectorAll('.btn')], 'Proveri odgovor').click();
  expect(panel.querySelector('.result .score').textContent === 'Tačno označeno: 6/8', panel.querySelector('.result .score').textContent);
  expect(row('Organizuju viteške').textContent.includes('plemića i vitezova') && row('Mogu imati').classList.contains('is-missed'), 'tournaments explained, coat of arms missed');

  p.click(tab(p, 'Trampa ili novac?'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 4);
  panel = visiblePanel(p);
  const ex = partOf(json, 'exchange');
  ex.items.forEach((i) => histMatch(panel, i.label, ex.categories.find((c) => c.id === i.answer).label));
  histButton(panel, 'Proveri odgovor').click();
  expect(panel.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 4/4', panel.querySelector('.result .score').textContent);
  expect(ex.items.find((i) => i.label.startsWith('Seljak daje žito')).answer === 'barter' && ex.items.find((i) => i.label.startsWith('Trgovac plaća')).answer === 'money', 'scenarios A and B');

  p.click(tab(p, 'Bankarstvo'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  const bank = partOf(json, 'bank').questions;
  expect(bank[0].options[0] === 'Bankarstvo' && bank[2].options[0].includes('templari'), 'banking, Italian republics and Templars');
  expect(answerShuffled(visiblePanel(p), bank).includes('3/3'), 'banking');
});

await test('IST_14_06 Romanesque and Gothic: details explained, features sorted, buildings recognised, a church built without a reset', async () => {
  const id = `${H14}/romanesque-and-gothic`;
  const p = await open(id);
  const json = await loadJson(id);
  await waitFor(() => p.$$('.xp-hotspot').length === 7);
  ['Zaobljeni luk (Romanika)', 'Zašiljeni luk (Gotika)', 'Masivni zid (Romanika)', 'Vitraž (Gotika)', 'Veliki prozor (Gotika)'].forEach((t) => byText(p.$$('.xp-hotspot'), t));
  svgClick(p, p.$('.xp-svg [data-source-id="g-glass"] circle'));
  expect(p.text('.xp-info').includes('obojenog stakla'), 'stained glass by a click');
  expect(p.text('.md-panel:not([hidden])').includes('Gotika se pojavila tokom XII veka'), 'Gothic from the XII century');

  p.click(tab(p, 'Razvrstaj osobine'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 10);
  let panel = visiblePanel(p);
  const sort = partOf(json, 'sort');
  expect(sort.items.filter((i) => i.answer === 'romanesque').length === 4 && sort.items.filter((i) => i.answer === 'gothic').length === 6, 'four and six');
  sort.items.forEach((i) => histMatch(panel, i.label, i.label === 'Vitraži' ? 'ROMANIKA' : sort.categories.find((c) => c.id === i.answer).label));
  histButton(panel, 'Proveri odgovor').click();
  expect(panel.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 9/10', panel.querySelector('.result .score').textContent);
  expect(panel.querySelector('.mt-row.is-wrong .mt-feedback')?.textContent.includes('Vitraži – gotika.'), 'the mistake is explained');

  p.click(tab(p, 'Prepoznaj građevinu'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-qimage'));
  panel = visiblePanel(p);
  const rec = partOf(json, 'recognize').questions;
  expect(rec[0].question.includes('Notr Dam') && rec[0].options[rec[0].correct] === 'Gotika' && rec[1].question.includes('Poatjeu') && rec[1].options[rec[1].correct] === 'Romanika', 'Notre-Dame Gothic, Poitiers Romanesque');
  expect(panel.querySelector('.mc-qimage').src.includes('/IST_14/images/notre-dame.svg'), 'own drawing, not an external image');
  expect(answerShuffled(panel, rec).includes('6/6'), 'recognised');

  p.click(tab(p, 'Izgradi katedralu'));
  await waitFor(() => visiblePanel(p)?.querySelector('.cf-svg'));
  panel = visiblePanel(p);
  const svgEl = panel.querySelector('.cf-svg');
  const pick = (feature, option) => panel.querySelector(`.cf-feature[data-feature="${feature}"] [data-option="${option}"]`).click();
  const check = () => byText([...panel.querySelectorAll('.btn')], 'Proveri odgovor').click();
  expect(svgEl.dataset.arch === 'round' && svgEl.dataset.windows === 'large', 'starts as a mix of styles');
  check();
  expect(panel.querySelector('.cf-feedback').textContent.includes('Tačno: 2/5'), panel.querySelector('.cf-feedback').textContent);
  expect(panel.querySelector('.cf-feature[data-feature="windows"]').classList.contains('is-wrong') && panel.querySelector('.cf-feature[data-feature="windows"]').textContent.includes('Romanička crkva ima manje prozore.'), 'wrong choice explained');
  pick('windows', 'small');
  expect(svgEl.dataset.windows === 'small' && svgEl.dataset.arch === 'round' && !panel.querySelector('.cf-feature[data-feature="windows"]').classList.contains('is-wrong')
    && panel.querySelector('.cf-feature[data-feature="arch"]').classList.contains('is-correct'), 'only the changed part changes, nothing is reset');
  pick('walls', 'thick');
  pick('deco', 'plain');
  check();
  expect(panel.querySelector('.cf-feedback').textContent.includes('Tačno!') && panel.querySelector('.cf-feedback').textContent.includes('Iz prvog pokušaja: 2/5'), panel.querySelector('.cf-feedback').textContent);
  byText([...panel.querySelectorAll('.cf-goals .seg')], 'Izgradi gotičku katedralu').click();
  ['arch:pointed', 'windows:large', 'walls:thin', 'height:high', 'deco:stained'].forEach((x) => pick(...x.split(':')));
  check();
  expect(panel.querySelector('.cf-feedback').textContent.includes('Tačno!') && svgEl.dataset.height === 'high', 'Gothic cathedral built');
  expect(rvSaved().exercises[id].results['build.0'].best.score === 7 && rvSaved().exercises[id].results['build.0'].best.total === 10, 'both goals reported once');
  byText([...panel.querySelectorAll('.btn')], 'Započni ponovo').click();
  expect(svgEl.dataset.arch === 'round' && svgEl.dataset.height === 'low', 'start again');

  p.click(tab(p, 'Zašto se promenila?'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  const why = partOf(json, 'why').questions;
  expect(why[0].options[0] === 'Napredak nauke, posebno matematike i statike, kao i razvoj građevinskih tehnika.', 'answer of the spec');
  expect(answerShuffled(visiblePanel(p), why).includes('3/3'), 'why');
});

await test('IST_14 phase 1: catalog, no personal names, labels of the lesson', async () => {
  const catalog = await (await fetch(new URL('content/catalog.json', BASE))).json();
  const lesson = catalog.lessons.find((l) => l.code === 'IST_14');
  expect(lesson && lesson.exercises.length >= 3 && lesson.exercises[0].id === `${H14}/rise-of-towns`, 'lesson in the catalog');
  for (const slug of ['rise-of-towns', 'crafts-and-trade', 'romanesque-and-gothic']) {
    const raw = JSON.stringify(await loadJson(`${H14}/${slug}`));
    expect(!/Elena|Elenin/.test(raw), `${slug}: no personal names`);
    expect(raw.includes('IST_14 · Društvo, kultura i svakodnevni život u Evropi od XII do XV veka'), `${slug}: subtitle`);
  }
});

// ---------------------------------------------------------------- IST_14 phase 2: the medieval town, society and everyday life
await test('IST_14_02 medieval town: 14 parts explained, numbered labels, functions, defence raises the bridge, town square', async () => {
  const id = `${H14}/medieval-town`;
  const p = await open(id);
  const json = await loadJson(id);
  await waitFor(() => p.$$('.xp-hotspot').length === 14);
  byText(p.$$('.xp-hotspot'), 'Donžon kula · odbrana').click();
  expect(p.text('.xp-info').includes('Glavna kula zamka, namenjena stanovanju gospodara, osmatranju i odbrani.'), 'donjon explained');
  svgClick(p, p.$('.xp-svg [data-source-id="clock"] circle'));
  expect(p.text('.xp-info').includes('organizuju vreme prema časovima'), 'clock by a click on the drawing');
  expect(['Gradski trg · privreda', 'Crkva · vera', 'Gradska većnica · uprava'].every((t) => byText(p.$$('.xp-hotspot'), t)), 'kinds of buildings named');
  byText(p.$$('.xp-views .seg'), 'Trg, kuće, kapija').click();
  expect(p.$('.xp-svg').getAttribute('viewBox') === '110 290 690 400', 'zoom to the southern part');

  p.click(tab(p, 'Označi grad'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.il-row select').length === 14);
  let panel = visiblePanel(p);
  expect(panel.querySelector('.il-figure img').src.includes('town-blank.svg'), 'drawing without names');
  const labels = partOf(json, 'label').labels;
  const selects = [...panel.querySelectorAll('.il-row select')];
  selects.forEach((s, i) => p.choose(s, i === 0 ? labels[1].answer : labels[i].answer));
  p.click(panel.querySelector('.il-panel .btn-primary'));
  expect(panel.querySelector('.result .score').textContent === 'Rezultat: 13/14', panel.querySelector('.result').textContent);

  p.click(tab(p, 'Čemu služi?'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 10);
  panel = visiblePanel(p);
  const fn = partOf(json, 'function');
  const fnLabel = (item) => fn.categories.find((c) => c.id === item.answer).label;
  expect(fnLabel(fn.items.find((i) => i.label === 'Pokretni most')) === 'Omogućava kontrolisan prelazak preko rova.'
    && fnLabel(fn.items.find((i) => i.label === 'Rovovi ili šančevi')) === 'Otežavaju pristup neprijatelja gradskim zidinama.', 'exact functions of the spec');
  fn.items.forEach((i) => histMatch(panel, i.label, fnLabel(i)));
  histButton(panel, 'Proveri odgovor').click();
  expect(panel.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 10/10', panel.querySelector('.result .score').textContent);

  p.click(tab(p, 'Odbrani grad'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.ps-button').length === 8);
  panel = visiblePanel(p);
  const svgEl = panel.querySelector('.ps-svg');
  expect(svgEl.dataset.state === 'attack', 'the enemy approaches');
  psButton(panel, 'Crkva').click();
  expect(panel.querySelector('.pq-feedback.is-wrong').textContent.includes('a ne odbrambeni objekat'), 'church is not defence');
  ['Gradski bedemi', 'Odbrambene kule', 'Rov sa vodom'].forEach((l) => psButton(panel, l).click());
  expect(svgEl.dataset.state === 'attack', 'bridge still down');
  psButton(panel, 'Pokretni most').click();
  expect(svgEl.dataset.state === 'defended' && panel.querySelector('.result .score').textContent === 'Rezultat: 3/4', 'bridge raised after the last right answer');
  byText([...panel.querySelectorAll('.btn')], 'Započni ponovo').click();
  expect(svgEl.dataset.state === 'attack', 'start again lowers the bridge');

  p.click(tab(p, 'Gradski trg'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 8);
  panel = visiblePanel(p);
  partOf(json, 'square').items.forEach((i) => histMatch(panel, i.label, i.answer === 'square' ? 'Na gradskom trgu' : 'Na selu'));
  histButton(panel, 'Proveri odgovor').click();
  expect(panel.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 8/8', 'square');
  expect(partOf(json, 'square').items.filter((i) => i.answer === 'village').map((i) => i.label).join() === 'Oranje njive,Čuvanje stada na pašnjaku', 'rural alternatives');
});

await test('IST_14_04 society and life: four groups, guess who, town-village-court, city air, measuring time', async () => {
  const id = `${H14}/society-and-life`;
  const p = await open(id);
  const json = await loadJson(id);
  await waitFor(() => p.$$('.cd-card').length === 11);
  p.$('[data-card="peasants"] .cd-head').click();
  expect(p.$('[data-card="peasants"]').textContent.includes('Zemljoradnja, stočarstvo i rad na zemlji.') && p.$('[data-card="peasants"]').textContent.includes('najbrojniji'), 'peasants');
  p.$('[data-card="air"] .cd-head').click();
  expect(p.$('[data-card="air"]').textContent.includes('U pojedinim srednjovekovnim gradovima kmet'), 'city air explained');

  p.click(tab(p, 'Društveni slojevi'));
  await waitFor(() => bdPart(p, 'groups.1')?.querySelector('.mc-option'));
  let part = bdPart(p, 'groups.0');
  const g = partsOf(json, 'groups');
  g[0].items.forEach((i) => histMatch(part, i.label, g[0].categories.find((c) => c.id === i.answer).label));
  histButton(part, 'Proveri odgovor').click();
  expect(part.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 4/4', 'groups');
  expect(g[1].questions[0].options[0] === 'Seljaštvo' && g[1].questions[1].options[0] === 'Građanstvo', 'most numerous, new layer');
  expect(answerShuffled(bdPart(p, 'groups.1'), g[1].questions).includes('2/2'), 'two questions');

  p.click(tab(p, 'Pogodi ko sam'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-qimage'));
  const whoQ = partOf(json, 'who').questions;
  expect(whoQ.map((q) => q.options[q.correct]).join() === 'Građanstvo,Seljaštvo,Sveštenstvo,Plemstvo', 'four scenarios of the spec');
  expect(answerShuffled(visiblePanel(p), whoQ, [0]).includes('3/4'), 'guess who');

  p.click(tab(p, 'Grad, selo ili dvor?'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 17);
  let panel = visiblePanel(p);
  const pl = partOf(json, 'places');
  const catLabel = (i) => pl.categories.find((c) => c.id === i.answer).label;
  pl.items.forEach((i) => histMatch(panel, i.label, i.label === 'Lov' ? 'Selo' : catLabel(i)));
  histButton(panel, 'Proveri odgovor').click();
  expect(panel.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 16/17', panel.querySelector('.result .score').textContent);
  expect(pl.items.filter((i) => i.answer === 'town').length === 5 && pl.items.filter((i) => i.answer === 'village').length === 6 && pl.items.filter((i) => i.answer === 'court').length === 6, '5 + 6 + 6 cards');

  p.click(tab(p, 'Gradski vazduh'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  panel = visiblePanel(p);
  expect(panel.textContent.includes('godinu i jedan dan bez ometanja'), 'scenario shown');
  const fr = partOf(json, 'freedom').questions;
  expect(fr[0].options[0] === 'Ličnu slobodu' && fr[0].explanation.includes('Gradski vazduh čini ljude slobodnim') && fr[1].options[0].includes('samo u pojedinim gradovima'), 'freedom only in particular towns');
  expect(answerShuffled(panel, fr).includes('3/3'), 'city air');

  p.click(tab(p, 'Merenje vremena'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 3);
  panel = visiblePanel(p);
  histMatch(panel, 'Monasi', 'Raspored rada i molitava');
  histMatch(panel, 'Seljaci', 'Godišnja doba i poljski radovi');
  histMatch(panel, 'Trgovci', 'Gradski časovnik');
  histButton(panel, 'Proveri odgovor').click();
  expect(panel.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 3/3', 'time');
});

await test('IST_14 phase 2: catalog order, no personal names', async () => {
  const catalog = await (await fetch(new URL('content/catalog.json', BASE))).json();
  const ids = catalog.lessons.find((l) => l.code === 'IST_14').exercises.map((e) => e.id.split('/').pop());
  expect(ids.slice(0, 4).join() === 'rise-of-towns,medieval-town,crafts-and-trade,society-and-life', ids.join());
  for (const slug of ['medieval-town', 'society-and-life']) {
    expect(!/Elena|Elenin/.test(JSON.stringify(await loadJson(`${H14}/${slug}`))), `${slug}: no personal names`);
  }
});

// ---------------------------------------------------------------- IST_14 phase 3: education and culture, the Black Death
await test('IST_14_05 education and culture: path to the university, map of universities, literature, Marco Polo and the Silk Road, science', async () => {
  const id = `${H14}/education-and-culture`;
  const p = await open(id);
  const json = await loadJson(id);
  await waitFor(() => bdPart(p, 'learn.0')?.querySelector('.bd-next'));
  const story = bdPart(p, 'learn.0');
  story.querySelector('.bd-all').click();
  expect([...story.querySelectorAll('.bd-node')].map((n) => n.textContent.split('U ')[0]).length === 4
    && story.querySelector('.bd-explanation').textContent.includes('zajednica profesora i studenata'), 'four steps, university defined');
  await waitFor(() => bdPart(p, 'learn.2')?.querySelectorAll('.xp-layer').length === 3);
  const silk = bdPart(p, 'learn.2');
  expect(silk.querySelector('.xp-svg [data-source-id="layer-network"]') && silk.querySelectorAll('.xp-svg [data-source-id="layer-network"] path').length >= 10, 'a network of routes, not one road');
  byText([...silk.querySelectorAll('.xp-layer')], 'Putovanje Marka Pola').click();
  expect(silk.querySelector('.xp-svg [data-source-id="layer-polo"]').style.display === 'none', 'Polo layer can be hidden');
  byText([...silk.querySelectorAll('.xp-hotspot')], 'Kina').click();
  expect(silk.querySelector('.xp-info').textContent.includes('svila'), 'China explained');
  expect(silk.textContent.includes('nije napravio Put svile niti prvu kartu sveta'), 'Polo did not make the Silk Road');
  await waitFor(() => p.$$('.cd-card').length === 3);
  expect(p.$('[data-card="thomas"]').textContent.includes('nije obavezno gradivo'), 'Thomas Aquinas is optional');

  p.click(tab(p, 'Središta znanja'));
  await waitFor(() => bdPart(p, 'centers.1')?.querySelector('.mc-option'));
  let part = bdPart(p, 'centers.0');
  i14Order(part, ['Manastir', 'Vladarski dvor', 'Katedralna škola', 'Univerzitet']);
  histButton(part, 'Proveri odgovor').click();
  expect(part.querySelector('.result .score').textContent.includes('4/4'), 'path ordered');
  const edu = partsOf(json, 'centers')[1].questions;
  expect(edu[1].options[0] === 'Zajednica profesora i studenata čiji je rad bio uređen statutom.' && edu[3].options[0] === 'Od druge polovine XI veka', 'answers of the spec');
  expect(answerShuffled(bdPart(p, 'centers.1'), edu).includes('4/4'), 'questions');

  p.click(tab(p, 'Mapa univerziteta'));
  await waitFor(() => bdPart(p, 'map.0')?.querySelector('.pq-question'));
  part = bdPart(p, 'map.0');
  const mq = partsOf(json, 'map')[0].questions;
  svgClick(p, pqPart(part, 'rome'));
  expect(part.querySelector('.pq-feedback.is-wrong'), 'Rome is wrong');
  for (let i = 0; i < 2; i += 1) {
    if (!part.querySelector('[data-focus="next"]')) svgClick(p, pqPart(part, pqAnswer(part, mq).answer));
    part.querySelector('[data-focus="next"]').click();
  }
  expect(part.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 1/2', part.querySelector('.result .score').textContent);
  expect(partsOf(json, 'map')[1].questions[0].explanation.includes('latinskom jeziku'), 'Latin explains the Latin Quarter');

  p.click(tab(p, 'Književnost'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 4);
  let panel = visiblePanel(p);
  const lit = partOf(json, 'literature');
  lit.items.forEach((i) => histMatch(panel, i.label, lit.categories.find((c) => c.id === i.answer).label));
  histButton(panel, 'Proveri odgovor').click();
  expect(panel.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 4/4', 'literature');

  p.click(tab(p, 'Marko Polo'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  const polo = partOf(json, 'polo').questions;
  expect(polo[3].options[0] === 'Milion' && polo[2].options[0] === 'Više od dve decenije.' && polo[4].options[0].startsWith('Mreža trgovačkih puteva'), 'Milion, two decades, network');
  expect(answerShuffled(visiblePanel(p), polo).includes('6/6'), 'Marco Polo');

  p.click(tab(p, 'Nauka'));
  await waitFor(() => bdPart(p, 'science.0')?.querySelectorAll('.mt-item').length === 5);
  part = bdPart(p, 'science.0');
  const sci = partsOf(json, 'science')[0];
  sci.items.forEach((i) => histMatch(part, i.label, sci.categories.find((c) => c.id === i.answer).label));
  histButton(part, 'Proveri odgovor').click();
  expect(part.querySelector('.result .score').textContent === 'Tačno iz prvog pokušaja: 5/5', 'science');
  expect(partsOf(json, 'science')[1].questions[0].explanation.startsWith('Statika je deo nauke koji proučava ravnotežu sila.'), 'statics defined');
});

await test('IST_14_07 Black Death: risky conditions, facts, one third of 30 people, the dance of death', async () => {
  const id = `${H14}/black-death`;
  const p = await open(id);
  const json = await loadJson(id);
  await waitFor(() => p.$$('.xp-hotspot').length === 8);
  byText(p.$$('.xp-hotspot'), 'Uska ulica').click();
  expect(p.text('.xp-info').includes('Uske ulice same po sebi nisu izazivale kugu'), 'narrow streets alone did not cause plague');
  await waitFor(() => p.$$('.sim-state').length === 2);
  p.click(p.$$('.sim-state')[1]);
  await waitFor(() => p.$('.ss-svg')?.dataset.state === 'loss');
  expect(p.$$('.ss-svg .lost').length === 10 && p.$$('.ss-svg .fig').length === 30, '10 of 30 marked');

  p.click(tab(p, 'Rizični uslovi'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.ps-button').length === 7);
  let panel = visiblePanel(p);
  psButton(panel, 'Odbrambena kula').click();
  ['Prenaseljenost', 'Loši higijenski uslovi', 'Nedostatak kanalizacije', 'Gusto naseljene gradske sredine'].forEach((l) => psButton(panel, l).click());
  expect(panel.querySelector('.result .score').textContent === 'Rezultat: 3/4' && panel.querySelector('.result').textContent.includes('Uske ulice same po sebi'), panel.querySelector('.result').textContent);

  p.click(tab(p, 'Činjenice'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-option'));
  const facts = partOf(json, 'facts').questions;
  expect(facts.map((q) => q.options[0]).join('|') === 'Crna smrt|U XIV veku|1348. godina|Oko jedne trećine', 'facts of the spec');
  expect(answerShuffled(visiblePanel(p), facts).includes('4/4'), 'facts');

  p.click(tab(p, 'Trećina'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-qimage'));
  panel = visiblePanel(p);
  expect(byText([...panel.querySelectorAll('.mc-option .mc-text')], '10'), 'option 10');
  expect(answerShuffled(panel, partOf(json, 'third').questions).includes('1/1') && partOf(json, 'third').questions[0].explanation.includes('ilustracija'), 'one third is 10');

  p.click(tab(p, 'Mrtvački ples'));
  await waitFor(() => visiblePanel(p)?.querySelector('.mc-qimage'));
  panel = visiblePanel(p);
  expect(panel.textContent.includes('jednakost ljudi pred smrću'), 'dance explained');
  expect(answerShuffled(panel, partOf(json, 'dance').questions).includes('1/1'), 'interpretation');
});

await test('IST_14 phase 3: all seven exercises in the catalog, no personal names', async () => {
  const catalog = await (await fetch(new URL('content/catalog.json', BASE))).json();
  const ids = catalog.lessons.find((l) => l.code === 'IST_14').exercises.map((e) => e.id.split('/').pop());
  expect(ids.slice(0, 7).join() === 'rise-of-towns,medieval-town,crafts-and-trade,society-and-life,education-and-culture,romanesque-and-gothic,black-death', ids.join());
  for (const slug of ['education-and-culture', 'black-death']) {
    const raw = JSON.stringify(await loadJson(`${H14}/${slug}`));
    expect(!/Elena|Elenin/.test(raw), `${slug}: no personal names`);
  }
});

// ---------------------------------------------------------------- IST_14 phase 4: the review page
await test('IST_14 review: overlapping periods on the timeline, 1348 highlighted, cards placed by tapping and dragging', async () => {
  const id = `${H14}/review`;
  const p = await open(id);
  const json = await loadJson(id);
  await waitFor(() => p.$$('.pt-lane').length === 5 && p.$$('.pt-pool .tl-card').length === 5);
  const tl = partOf(json, 'timeline');
  expect(tl.periods.map((x) => `${x.label}: ${x.card}`).join(' | ') === 'X–XII vek: Razvoj romanike | Druga polovina XI veka: Nastanak prvih univerziteta | XII vek: Uspon gradova i pojava gotike | Kraj XIII veka: Putopis Marka Pola | Sredina XIV veka: Epidemija crne smrti', 'five cards of the spec');
  const rom = tl.periods.find((x) => x.id === 'romanesque');
  expect(tl.periods.filter((x) => x.id !== 'romanesque' && x.from < rom.to).length === 2, 'Romanesque overlaps universities and Gothic');
  expect(p.$$('.pt-marker').length === 5 && p.text('.pt-marker-label').includes('1348.') && p.text('.pt-marker-note').includes('1348.'), '1348 highlighted on every row');
  const left = (el) => parseFloat(el.style.left);
  const bar = (pid) => p.$(`[data-period="${pid}"] .pt-bar`);
  expect(left(bar('universities')) < left(bar('romanesque')) + parseFloat(bar('romanesque').style.width), 'bars overlap on the scale');
  expect(Math.abs(left(p.$('.pt-marker')) - (448 / 600) * 100) < 0.01, 'marker at 1348');

  const card = (label) => byText(p.$$('.pt-pool .tl-card'), label);
  const slot = (pid) => p.$(`[data-slot="${pid}"]`);
  // tap: card, then period (one wrong: universities and towns swapped)
  p.click(card('Razvoj romanike')); p.click(slot('romanesque'));
  p.click(card('Nastanak prvih univerziteta')); p.click(slot('towns'));
  p.click(card('Uspon gradova i pojava gotike')); p.click(slot('universities'));
  p.click(card('Putopis Marka Pola')); p.click(slot('polo'));
  // drag the last card onto its period
  const plague = card('Epidemija crne smrti');
  const target = slot('plague').getBoundingClientRect();
  const r = plague.getBoundingClientRect();
  p.pointer(plague, 'pointerdown', r.left + 5, r.top + 5);
  p.pointer(plague, 'pointermove', target.left + 20, target.top + 10);
  p.pointer(plague, 'pointerup', target.left + 20, target.top + 10);
  await waitFor(() => p.text('.tl-progress') === 'Postavljeno: 5/5');
  expect(slot('plague').textContent.includes('Epidemija crne smrti'), 'dragged onto the plague period');
  p.click(p.$('.pt-check'));
  expect(p.text('.pt-result .score') === 'Tačno iz prvog pokušaja: 3/5', p.text('.pt-result'));
  expect(p.$$('.pt-lane.is-wrong').length === 2 && p.$('[data-period="towns"] .pt-feedback').textContent.includes('Ovde ide: Uspon gradova i pojava gotike'), 'wrong periods explained');
  expect(p.$('[data-period="plague"] .pt-feedback').textContent.includes('1348'), 'right period explained');
  p.click(p.$('.pt-retry'));
  expect(p.$$('.pt-pool .tl-card').length === 2 && p.text('.tl-progress') === 'Postavljeno: 3/5', 'wrong cards back');
  p.click(card('Nastanak prvih univerziteta')); p.click(slot('universities'));
  p.click(card('Uspon gradova i pojava gotike')); p.click(slot('towns'));
  p.click(p.$('.pt-check'));
  expect(p.$('.pt-result.is-success') && p.text('.pt-result').includes('se preklapaju') && p.text('.pt-result .score').includes('3/5'), 'all right, first score kept');
  expect(rvSaved().exercises[id].results['timeline.0'].best.score === 3, 'first check saved');
  p.click(p.$('.pt-restart'));
  expect(p.$$('.pt-pool .tl-card').length === 5, 'restart');
  p.click(p.$('.pt-solution'));
  expect(p.$$('.pt-lane.is-correct').length === 5 && p.text('.pt-result').includes('Ovo je tačan raspored'), 'solution');
});

await test('IST_14 review: textbook questions open the model answer only after an attempt, never graded by text', async () => {
  const id = `${H14}/review`;
  const p = await open(id);
  const json = await loadJson(id);
  p.click(tab(p, 'Pitanja iz udžbenika'));
  await waitFor(() => visiblePanel(p)?.querySelector('.rv-write'));
  const panel = visiblePanel(p);
  const qs = partOf(json, 'questions').questions;
  expect(qs.map((q) => q.question).join('|') === 'Zašto su dve glavne delatnosti u gradu bile trgovina i zanatstvo?|Koji je glavni razlog zbog kojeg su nauka i obrazovanje doživeli pad u srednjem veku u odnosu na stari vek?|Na koji način su se gradovi u srednjem veku branili od neprijatelja?', 'three textbook questions');
  expect(qs[2].answer.includes('Najbolje zaštićeni deo grada bio je zamak') && qs[0].answer.includes('pijace i sajmovi'), 'model answers of the spec');
  const reveal = () => panel.querySelector('.rv-reveal');
  expect(reveal().disabled && !panel.querySelector('.rv-answer'), 'answer closed before an attempt');
  const area = panel.querySelector('.rv-write');
  area.value = 'Zato što su trgovci prodavali robu.';
  area.dispatchEvent(new p.win.Event('input', { bubbles: true }));
  expect(!reveal().disabled, 'written attempt opens the button');
  p.click(reveal());
  const answer = panel.querySelector('.rv-answer');
  expect(answer && answer.textContent.includes('Uzorni odgovor') && panel.querySelectorAll('.rv-points.is-checklist input').length === 4, 'model answer with key points to compare');
  expect(panel.querySelector('.rv-write').value.includes('trgovci') && panel.querySelector('.rv-write').disabled, 'own answer stays beside it');
  expect(!panel.querySelector('.mc-feedback, .is-correct, .is-wrong'), 'no automatic grading');
  p.click(panel.querySelector('[data-status="uncertain"]'));
  expect(panel.querySelector('.rv-badge').textContent === 'Potrebno ponavljanje', panel.querySelector('.rv-badge').textContent);
  p.click(byText([...panel.querySelectorAll('.btn')], 'Sledeće →'));
  expect(panel.querySelector('.rv-reveal').disabled, 'next question closed again');
  p.click(panel.querySelector('.rv-aloud-check'));
  expect(!panel.querySelector('.rv-reveal').disabled, 'answering aloud also opens it');
});

await test('IST_14 review: the checklist has 33 items in six categories and needs "Znam" on two different days', async () => {
  const id = `${H14}/review`;
  const json = await loadJson(id);
  const ck = partOf(json, 'checklist');
  expect(ck.title === 'ŠTA OBAVEZNO TREBA DA ZNAM' && ck.items.length === 33 && ck.categories.length === 6, 'title, 33 items, 6 categories');
  expect(ck.items[0].text === 'Zašto dolazi do razvoja srednjovekovnih gradova.' && ck.items[32].text === 'Kakve su bile posledice epidemije.', 'items of the spec');
  // one "Znam" from an earlier day is already saved for K01
  localStorage.setItem(TEST_STORE, JSON.stringify({ version: 1, exercises: { [id]: { state: { 'checklist.0/checklist': { K01: { rating: 'known', days: ['2020-01-01'] } } } } } }));
  const p = await open(id, undefined, false);
  p.click(tab(p, 'Šta obavezno treba da znam'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.ck-item').length === 33);
  const panel = visiblePanel(p);
  const item = (k) => panel.querySelector(`[data-item="${k}"]`);
  expect(item('K01').querySelector('.ck-status').textContent.startsWith('Znam (1/2)') && panel.querySelector('.ck-mastered').textContent === 'Savladano: 0/33', 'one day is not mastered');
  expect(panel.querySelectorAll('.ck-group').length === 6 && panel.querySelector('.ck-category').textContent === 'Gradovi i privreda', 'six categories');
  p.click(item('K01').querySelector('[data-rate="known"]'));
  expect(item('K01').classList.contains('is-mastered') && panel.querySelector('.ck-mastered').textContent === 'Savladano: 1/33', 'second day: mastered');
  p.click(item('K02').querySelector('[data-rate="known"]'));
  p.click(item('K02').querySelector('[data-rate="known"]'));
  expect(!item('K02').classList.contains('is-mastered') && item('K02').querySelector('.ck-status').textContent.includes('danas je već potvrđeno'), 'twice on one day is still not mastered');
  p.click(item('K03').querySelector('[data-rate="needs_review"]'));
  expect(panel.querySelector('.ck-counts').textContent.includes('Za ponavljanje: 1'), 'counts');
  p.click(byText([...panel.querySelectorAll('.seg')], 'Samo ono što treba ponoviti'));
  expect(panel.querySelectorAll('.ck-item').length === 32 && !item('K01'), 'filter hides mastered');
  expect(item('K05').querySelector('.ck-more').textContent.includes('Središte trgovine, okupljanja i javnih događaja') && item('K05').textContent.includes('Vežba 2'), 'reminder with the exercise');
  const saved = rvSaved().exercises[id].state['checklist.0/checklist'];
  expect(saved.K01.days.length === 2 && saved.K02.days.length === 1 && saved.K03.rating === 'needs_review', 'ratings saved');
  expect(!rvSaved().exercises[id].results?.['checklist.0'], 'self-assessment is not a scored result');
  p.click(item('K03').querySelector('[data-rate="known"]'));
  p.click(item('K03').querySelector('[data-rate="uncertain"]'));
  expect(rvSaved().exercises[id].state['checklist.0/checklist'].K03.days.length === 0, '"Nisam sigurna" clears the confirmations');
  p.click(panel.querySelector('.ck-reset'));
  p.click(panel.querySelector('.ck-reset-yes'));
  expect(panel.querySelector('.ck-counts').textContent.includes('Neocenjeno: 33'), 'reset');
});

await test('IST_14 review: mixed review of 20 tasks of seven kinds from all six categories', async () => {
  const id = `${H14}/review`;
  const p = await open(id);
  const json = await loadJson(id);
  const mixed = partOf(json, 'mixed');
  const bank = mixed.questions;
  expect(mixed.perSession === 20 && bank.length >= 40, 'about 20 from a larger bank');
  const kinds = new Set(bank.map((q) => (q.options?.[0] === 'Tačno' ? 'tf' : q.image && q.kind === 'choice' ? 'picture' : q.kind)));
  expect(['choice', 'tf', 'match', 'picture', 'label', 'order', 'text'].every((k) => kinds.has(k)), [...kinds].join());
  expect(bank.find((q) => q.id === 'O09').kind === 'order' && bank.find((q) => q.id === 'G03').items.join() === bank.find((q) => q.id === 'G03').items.join() && bank.find((q) => q.id === 'O03').answer === 'Milion', 'timeline, cause-effect, Milion');
  p.click(tab(p, 'Mešano ponavljanje'));
  await waitFor(() => histButton(visiblePanel(p), 'Započni ponavljanje'));
  const panel = visiblePanel(p);
  histButton(panel, 'Započni ponavljanje').click();
  const seen = [];
  for (let i = 0; i < 20; i += 1) {
    const q = i12Answer(p, panel, bank, i !== 0);
    seen.push(q.id);
    if (q.image && q.kind === 'choice') expect(panel.querySelector('.as-figure img')?.getAttribute('src').includes(q.image.src.split('/').pop()), 'picture shown');
    if (i < 19) panel.querySelector('[data-focus="next"]').click();
  }
  expect(mixed.required.every((r) => seen.includes(r)), `required kinds: ${seen}`);
  const topics = new Set(seen.map((s) => bank.find((q) => q.id === s).topic));
  expect(topics.size === 6, 'all six categories');
  histButton(panel, 'Završeno – proveri odgovore').click();
  const result = panel.querySelector('.result').textContent;
  expect(result.includes('95%') && result.includes('Odlično poznaješ lekciju!'), result.slice(0, 200));
  expect(histButton(panel, 'Ponovi greške') && histButton(panel, 'Započni ponovo'), 'repeat buttons');
});

await test('IST_14 phase 4: the review page closes the lesson in the catalog, no personal names', async () => {
  const catalog = await (await fetch(new URL('content/catalog.json', BASE))).json();
  const exercises = catalog.lessons.find((l) => l.code === 'IST_14').exercises;
  expect(exercises.length === 8 && exercises[7].id.endsWith('IST_14/review') && exercises[7].title === 'Ponavljanje – cela lekcija', 'review last');
  const raw = JSON.stringify(await loadJson(`${H14}/review`));
  expect(!/Elena|ELENA|Elenin/.test(raw), 'no personal names');
});

// ---------------------------------------------------------------- index: table of contents by subject
await test('Index: table of contents grouped by subject, plain links (no Notion copy button), last opened exercise', async () => {
  await open(`${H14}/review`); // opened once, so it is the last one
  document.querySelector('iframe')?.remove();
  const frame = document.createElement('iframe');
  frame.src = new URL('index.html?theme=light&store=test', BASE).href;
  document.body.append(frame);
  await new Promise((r) => { frame.onload = r; });
  const doc = frame.contentDocument;
  await waitFor(() => doc.getElementById('IST_14'));
  const catalog = await (await fetch(new URL('content/catalog.json', BASE))).json();
  const subjects = [...doc.querySelectorAll('.toc-subject-title')].map((x) => x.textContent);
  expect(subjects.join() === [...new Set(catalog.lessons.map((l) => l.subject))].join(), subjects.join());
  const total = catalog.lessons.reduce((n, l) => n + l.exercises.length, 0);
  expect(doc.querySelectorAll('.toc-exercises a').length === total, 'every exercise linked once');
  expect(doc.querySelector('#predmet-istorija #IST_14') && doc.querySelector('#predmet-biologija #BIO_15'), 'lessons inside their subject');
  expect(!/Kopiraj|Notion/.test(doc.body.textContent) && !doc.querySelector('.exercise-row button'), 'no copy buttons');
  expect([...doc.querySelectorAll('.toc-subject-link')].map((a) => a.textContent).join('|').includes('Istorija4 lekcije · 27 vežbi'), 'subject counts');
  const cont = doc.querySelector('.toc-continue a');
  expect(cont && cont.textContent === 'IST_14 · Ponavljanje – cela lekcija' && cont.href.includes('store=test') && cont.href.includes('id=grade-06/history/IST_14/review'), `continue: ${cont?.href}`);
  expect(doc.querySelector('a[href*="IST_14/black-death"]').href.includes('theme=light'), 'links keep the theme');
  expect(doc.title.startsWith('Elenina škola') && doc.querySelector('h1').textContent === 'Elenina škola', 'title kept');
});
// ---------------------------------------------------------------- IST_10 and IST_11 swapped numbers
await test('Lessons renumbered: Pokrštavanje Slovena is IST_10 and comes first, Procvat is IST_11; saved progress follows the lesson', async () => {
  const catalog = await (await fetch(new URL('content/catalog.json', BASE))).json();
  const history = catalog.lessons.filter((l) => l.subject === 'Istorija').map((l) => `${l.code} ${l.title}`);
  expect(history[0] === 'IST_10 Pokrštavanje Slovena' && history[1] === 'IST_11 Procvat evropskih država u srednjem veku', history.join(' | '));
  const scripts = await loadJson('grade-06/history/IST_10/slavic-scripts');
  const revision = await loadJson('grade-06/history/IST_11/revision');
  expect(scripts.exerciseId === 'IST_10_04' && scripts.subtitle.startsWith('IST_10 ·') && revision.exerciseId === 'IST_11_06' && revision.lessonLink.href === 'index.html#IST_11', 'ids, subtitles and links');
  // progress saved under the old numbers (old IST_10/revision = Procvat, old IST_11/final-challenge = Pokrštavanje)
  localStorage.setItem(TEST_STORE, JSON.stringify({ version: 1, exercises: {
    'grade-06/history/IST_10/revision': { visited: '2026-12-01T10:00:00Z', parts: 0, results: {}, state: {} },
    'grade-06/history/IST_11/timeline': { visited: '2026-12-01T09:00:00Z', parts: 1, results: { main: { best: { score: 5, total: 5 } } }, state: {} },
  } }));
  document.querySelector('iframe')?.remove();
  const frame = document.createElement('iframe');
  frame.src = new URL('index.html?theme=light&store=test', BASE).href;
  document.body.append(frame);
  await new Promise((r) => { frame.onload = r; });
  const doc = frame.contentDocument;
  await waitFor(() => doc.getElementById('IST_11'));
  const saved = JSON.parse(localStorage.getItem(TEST_STORE));
  expect(saved.exercises['grade-06/history/IST_11/revision'] && saved.exercises['grade-06/history/IST_10/timeline']?.results.main && !saved.exercises['grade-06/history/IST_10/revision'], JSON.stringify(Object.keys(saved.exercises)));
  expect(saved.migrations.includes('swap-IST_10-IST_11'), 'migration recorded');
  expect(doc.querySelector('#IST_10 .pg-lesson-summary').textContent === 'Urađeno 1/6 vežbi', doc.querySelector('#IST_10 .pg-lesson-summary').textContent);
  expect([...doc.querySelectorAll('#predmet-istorija > .lesson')].map((s) => s.id).slice(0, 2).join() === 'IST_10,IST_11', 'order on the index');
  frame.contentWindow.location.reload();
  await new Promise((r) => { frame.onload = r; });
  expect(JSON.parse(localStorage.getItem(TEST_STORE)).exercises['grade-06/history/IST_11/revision'], 'not swapped back on the next load');
});
// ---------------------------------------------------------------- progress saved in the browser
const savedProgress = () => JSON.parse(localStorage.getItem(TEST_STORE) ?? 'null');

await test('Progress: a check is saved (best kept), parts counted per tab, index and progress page show it', async () => {
  // Single-part exercise: ordering.
  let p = await open(`${B13}/air-path`);
  p.click(p.$('.actions .btn-primary')); // shuffled → not 7/7
  const first = savedProgress().exercises[`${B13}/air-path`];
  expect(first.parts === 1 && first.results.main.attempts === 1 && first.results.main.last.total === 7, `first check saved ${JSON.stringify(first)}`);
  p.click(p.$$('.actions .btn-secondary')[1]); // retry
  AIR_PATH.forEach((label, target) => {
    while (orderOf(p).indexOf(label) > target) p.click(p.$$('.ord-item')[orderOf(p).indexOf(label)].querySelectorAll('.ord-move')[0]);
  });
  p.click(p.$('.actions .btn-primary'));
  let entry = savedProgress().exercises[`${B13}/air-path`];
  expect(entry.results.main.attempts === 2 && entry.results.main.best.score === 7, 'best 7/7 kept');
  // "Prikaži rešenje" is not saved as a result.
  p.click(p.$$('.actions .btn-secondary')[1]);
  p.click(byText(p.$$('.btn'), 'Prikaži rešenje'));
  entry = savedProgress().exercises[`${B13}/air-path`];
  expect(entry.results.main.attempts === 2, 'solution not counted');

  // Exercise with tabs: excretion-functions has 4 scored parts; one check → started 1/4.
  p = await open(`${B15}/excretion-functions`, '.card .md-tabs', false);
  p.click(tab(p, '1. Organ i funkcija'));
  await waitFor(() => visiblePanel(p)?.querySelectorAll('.mt-item').length === 4);
  const panel = visiblePanel(p);
  tapMatch(panel, 'Bubrezi', 'Filtriraju krv i stvaraju mokraću.');
  tapMatch(panel, 'Koža', 'Izlučuje znoj preko znojnih žlezda.');
  tapMatch(panel, 'Pluća', 'Izbacuju ugljen-dioksid iz organizma.');
  tapMatch(panel, 'Jetra', 'Prerađuje mnoge štetne materije.');
  byText([...panel.querySelectorAll('.btn')], 'Proveri odgovore').click();
  entry = savedProgress().exercises[`${B15}/excretion-functions`];
  const keys = Object.keys(entry.results);
  expect(entry.parts === 4 && keys.length === 1 && keys[0].endsWith('.0') && entry.results[keys[0]].best.score === 4, `per part ${JSON.stringify(entry)}`);

  // Progress page and index (same test store).
  for (const page of ['index.html', 'progress.html']) {
    document.querySelector('iframe')?.remove();
    const frame = document.createElement('iframe');
    frame.src = new URL(`${page}?theme=light&store=test`, BASE).href;
    document.body.append(frame);
    await new Promise((r) => { frame.onload = r; });
    const doc = frame.contentDocument;
    await waitFor(() => doc.getElementById('BIO_15'));
    const badge = (id) => [...doc.querySelectorAll('.exercise-row')].find((row) => row.querySelector(`a[href*="${id}"]`))?.querySelector('.pg-badge')?.textContent;
    expect(badge('BIO_13/air-path') === '✓ Urađeno · 100%', `${page} air-path: ${badge('BIO_13/air-path')}`);
    expect(badge('BIO_15/excretion-functions') === 'Započeto · provere 1/4 · 100%', `${page} functions: ${badge('BIO_15/excretion-functions')}`);
    expect(badge('BIO_15/cloaca') === 'Nije započeto', `${page} cloaca: ${badge('BIO_15/cloaca')}`);
    expect(doc.querySelector('#BIO_13 .pg-lesson-summary').textContent === 'Urađeno 1/7 vežbi', `${page} lesson summary`);
    if (page === 'progress.html') {
      expect(doc.querySelector('a[href*="air-path"]').href.includes('store=test'), 'links keep the test store');
      frame.contentWindow.confirm = () => true;
      byText([...doc.querySelectorAll('.btn')], 'Obriši napredak').click();
      expect(savedProgress() === null && doc.querySelectorAll('.pg-badge.is-new').length === doc.querySelectorAll('.pg-badge').length, 'cleared');
    }
  }
});

await test('Progress: the final assessment continues after reload and only full sessions are saved as results', async () => {
  const id = `${B15}/final-assessment`;
  const bank = await loadJson(id);
  let p = await open(id);
  p.click(byText(p.$$('.btn'), 'Započni proveru'));
  await waitFor(() => p.$('.as-dots'));
  const order = [];
  for (let i = 0; i < 5; i += 1) {
    order.push((await assessmentAnswer(p, bank, true)).id);
    p.click(p.$('.mc-nav .btn-primary'));
  }
  const question6 = p.text('.mc-question');
  // Reload: same question, same answers, same order and labels.
  p = await open(id, '.card .mc-nav', false);
  expect(p.text('.mc-question') === question6 && p.$$('.as-dot.is-answered').length === 5, 'continues at question 6 with 5 answers');
  p.click(p.$$('.as-dot')[0]);
  expect(p.text('.mc-question') === bank.questions.find((q) => q.id === order[0]).question, 'same questions in the same order');
  p.click(p.$$('.as-dot')[5]);
  for (let i = 5; i < 15; i += 1) {
    await assessmentAnswer(p, bank, i !== 9);
    if (i < 14) p.click(p.$('.mc-nav .btn-primary'));
  }
  p.click(byText(p.$$('.btn'), 'Predaj proveru'));
  expect(p.text('.result .score') === 'Ukupan rezultat: 14/15', p.text('.result .score'));
  let entry = savedProgress().exercises[id];
  expect(entry.results.main.last.score === 14 && entry.results.main.attempts === 1, 'full session saved');
  // Reload shows the result again, retry of wrong answers still possible.
  p = await open(id, '.card .result', false);
  expect(p.text('.result .score') === 'Ukupan rezultat: 14/15' && byText(p.$$('.btn'), 'Ponovi pogrešne odgovore'), 'result after reload');
  p.click(byText(p.$$('.btn'), 'Ponovi pogrešne odgovore'));
  await waitFor(() => p.$('.as-dots'));
  await assessmentAnswer(p, bank, true);
  p.click(byText(p.$$('.btn'), 'Predaj proveru'));
  entry = savedProgress().exercises[id];
  expect(entry.results.main.attempts === 1 && entry.results.main.last.score === 14, 'retry of wrong answers not saved as a result');
  // A damaged saved session is ignored.
  const data = savedProgress();
  data.exercises[id].state.session.items[0].id = 'no-such-question';
  localStorage.setItem(TEST_STORE, JSON.stringify(data));
  p = await open(id, '.card .actions', false);
  expect(byText(p.$$('.btn'), 'Započni proveru'), 'starts fresh');
});

// ---------------------------------------------------------------- content-wide checks
await test('All catalog exercises load; no Cyrillic in content', async () => {
  const catalog = await (await fetch(new URL('content/catalog.json', BASE))).json();
  const ids = catalog.lessons.flatMap((l) => l.exercises.map((e) => e.id));
  expect(ids.length >= 39, 'catalog lists BIO_12 to BIO_15');
  for (const id of ids) {
    const raw = await (await fetch(new URL(`content/${id}.json`, BASE))).text();
    expect(!/[Ѐ-ӿ]/.test(raw), `Cyrillic text in ${id}`);
    await open(id);
  }
});

const failed = results.filter((r) => !r.ok);
const summary = failed.length ? `FAIL ${failed.length} of ${results.length}` : `PASS ${results.length}/${results.length}`;
document.getElementById('summary').textContent = summary;
document.title = `Tests: ${summary}`;
document.querySelector('iframe')?.remove();
