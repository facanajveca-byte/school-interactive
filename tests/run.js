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

async function open(id, ready = '.card .actions, .card .mc-nav, .card .sim-controls, .card .dg-views') {
  document.querySelector('iframe')?.remove();
  const frame = document.createElement('iframe');
  frame.src = new URL(`exercise.html?theme=light&id=${id}`, BASE).href;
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

await test('BIO_12 quiz: score, kept answers on back navigation, restart', async () => {
  const correct = [1, 2, 0, 2, 1, 0, 2, 1, 0, 2];
  const p = await open(`${B12}/quiz`);
  p.click(p.$$('.mc-option')[1]);
  p.click(p.$('.mc-nav .btn-primary'));
  p.click(p.$('.mc-nav .btn-secondary'));
  expect(p.$('.mc-option.is-correct') && p.$$('.mc-option:disabled').length === 3, 'previous answer kept and locked');
  p.click(p.$('.mc-nav .btn-primary'));
  await answerQuiz(p, correct.slice(1), [2]);
  expect(p.text('.mc-score') === '9/10', `score ${p.text('.mc-score')}`);
  expect(p.text('.mc-percent').startsWith('90%'), 'percentage shown');
  expect(p.$$('.mc-review li').length === 1, 'one mistake listed');
  p.click(p.$('.mc-result .btn-primary'));
  expect(p.text('.mc-top').includes('Pitanje 1 od 10') && p.text('.mc-count') === 'Tačnih: 0', 'restart resets');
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
  p.click(p.$('.actions .btn-secondary'));
  expect(p.$$('.mt-chip.is-empty').length === 10 && !p.$('.mt-row.is-correct'), 'retry clears everything');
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

// ---------------------------------------------------------------- content-wide checks
await test('All catalog exercises load; no Cyrillic in content', async () => {
  const catalog = await (await fetch(new URL('content/catalog.json', BASE))).json();
  const ids = catalog.lessons.flatMap((l) => l.exercises.map((e) => e.id));
  expect(ids.length >= 9, 'catalog lists BIO_12 and BIO_13');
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
