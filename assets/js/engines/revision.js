// Revision ("Veliko ponavljanje"): a whole lesson revised from memory, alone or with a parent.
// The engine knows nothing about any lesson or subject: everything comes from the JSON.
//
// {
//   type: "revision", title, subtitle?, instructions?, lessonLink?: { href, label },
//   topics: [{ id, title }],
//   questions: [{ id, topicId, question, answer, table?: { columns: [], rows: [[]] },
//                 keyPoints: ["…"], keywords?: ["…"], hint? }],
//   text?: { … any label below … },
//   views?: ["self", "quick", …],          // which views to offer, first one opens (default: all)
//   points?: { known: 2, uncertain: 1, needs_review: 0 }, // report adds a self-assessed score
//   write?: true                           // self view: write your own answer first (or tick "answered aloud");
//                                          // the answer opens only after that, beside your text. Never graded.
// }
//
// "answer" is plain text: a blank line starts a new paragraph, lines starting with "- " form a list.
//
// Every question has a status: unanswered, known, uncertain or needs_review. Nothing is judged
// automatically – the student (or a parent) rates the answer given aloud, and can change the
// rating later. Statuses are saved with context.store (per exercise, so per lesson); when the
// browser blocks storage they last while the page is open.
//
// Views (?mode=<id> opens one directly):
//   self    – reveal the answer, then rate yourself (Znam odgovor / Nisam sigurna / Moram da ponovim)
//   parent  – oral examination: answer and key facts revealed separately; Potpuno tačno /
//             Delimično tačno / Netačno map to known / uncertain / needs_review
//   quick   – shuffled flashcards, tap to turn over
//   review  – a queue of uncertain and needs_review questions; a known answer leaves the queue
//   report  – counts per topic, the list to repeat, copy for Notion, reset

import { h, assert, format, exerciseHeader, liveRegion, shuffle } from '../lib/dom.js';
import { reportResult } from '../lib/progress.js';

const STATUSES = ['known', 'uncertain', 'needs_review'];
const VIEWS = ['self', 'parent', 'quick', 'review', 'report'];
const MISSES_BEFORE_HINT = 3;

const DEFAULT_TEXT = {
  views: { self: 'Samostalno ponavljanje', parent: 'Ispitivanje sa roditeljem', quick: 'Brzo ponavljanje', review: 'Ponovi greške', report: 'Rezultat' },
  viewsLabel: 'Način ponavljanja',
  total: 'Ukupno pitanja',
  status: { known: 'Znam', uncertain: 'Nisam sigurna', needs_review: 'Moram da ponovim', unanswered: 'Još nisam odgovorila' },
  answeredBar: 'Odgovoreno',
  masteredBar: 'Naučeno',
  topicFilter: 'Oblast',
  allTopics: 'Cela lekcija',
  statusFilter: 'Pitanja',
  filters: { all: 'Sva pitanja', unanswered: 'Neodgovorena pitanja', needs_review: 'Samo pitanja koja treba ponoviti', uncertain: 'Samo pitanja za koja nisam sigurna' },
  random: 'Nasumičan redosled',
  emptyFilter: 'Nema pitanja za ovaj izbor. Izaberi drugu oblast ili druga pitanja.',
  position: 'Pitanje {index} od {count}',
  selfInstruction: 'Odgovori naglas svojim rečima, a zatim proveri odgovor.',
  parentInstruction: 'Dete odgovara naglas, svojim rečima. Ne mora da ponovi tačne reči – važno je da objasni ključne činjenice.',
  reveal: 'Prikaži odgovor',
  hint: 'Pomoć',
  answerHeading: 'Odgovor',
  keywordsHeading: 'Važni pojmovi',
  keyPointsHeading: 'Šta mora da se pomene',
  rateHeading: 'Kako je išlo?',
  rate: { known: 'Znam odgovor', uncertain: 'Nisam sigurna', needs_review: 'Moram da ponovim' },
  parentRate: { known: 'Potpuno tačno', uncertain: 'Delimično tačno', needs_review: 'Netačno' },
  parentReveal: { answer: 'Tačan odgovor', keyPoints: 'Ključne činjenice – šta mora da pomene', keywords: 'Važni pojmovi' },
  rated: 'Ocena: {status}',
  prev: '← Prethodno pitanje',
  next: 'Sledeće pitanje →',
  finish: 'Pogledaj rezultat',
  flashFront: 'Pitanje',
  flashBack: 'Odgovor',
  flashTap: 'Dodirni karticu da je okreneš.',
  quickRate: { known: 'Znam odgovor', needs_review: 'Moram da ponovim' },
  reviewIntro: 'Ovde su pitanja koja su označena sa „Nisam sigurna“ ili „Moram da ponovim“. Kad odgovor znaš, pitanje izlazi iz reda.',
  reviewQueue: 'U redu za ponavljanje: {count}',
  reviewKnown: 'Tačno! Pitanje je uklonjeno iz reda za ponavljanje.',
  reviewAgain: 'Pitanje ostaje u redu i vratiće se kasnije.',
  reviewSuggest: 'Ovo pitanje je već {count} puta označeno sa „Moram da ponovim“. Ponovo pročitaj deo lekcije „{topic}“, pa se vrati na ponavljanje.',
  reviewDone: 'Nema više pitanja za ponavljanje – sva su naučena!',
  reviewNothing: 'Još nema pitanja za ponavljanje. Prvo prođi kroz pitanja u samostalnom ponavljanju ili ispitivanju sa roditeljem.',
  reviewStop: 'Završi za sada',
  reportHeading: 'Rezultat ponavljanja',
  reportStats: { total: 'Ukupno pitanja', known: 'Potpuno naučeno', uncertain: 'Delimično naučeno', needs_review: 'Potrebno ponavljanje', unanswered: 'Neodgovoreno', percent: 'Naučeno' },
  topicColumn: 'Oblast',
  knownColumn: 'Naučeno',
  weakTag: 'treba vežbati',
  repeatHeading: 'Pitanja za ponavljanje',
  repeatNone: 'Nema pitanja za ponavljanje.',
  includeAnswers: 'Dodaj i tačne odgovore',
  copy: 'Kopiraj pitanja za ponavljanje',
  copied: 'Kopirano ✓ Možeš da ga nalepiš u Notion.',
  copyFallback: 'Kopiranje ovde nije dozvoljeno. Tekst ispod je označen – kopiraj ga (Ctrl+C ili dugim pritiskom).',
  copyTitle: '{title} – pitanja za ponavljanje',
  answerLabel: 'Odgovor:',
  reset: 'Obriši napredak ponavljanja',
  resetConfirm: 'Sve oznake za ovu lekciju biće obrisane. Da li si sigurna?',
  resetYes: 'Da, obriši',
  resetNo: 'Odustani',
  resetDone: 'Napredak je obrisan.',
  points: 'Samoprocena',
  pointsValue: '{score}/{max} bodova',
  pointsNote: 'Ove bodove si dala sama sebi posle odgovora naglas – to nije automatska provera.',
  noStorage: 'Ovaj pregledač ne dozvoljava čuvanje napretka – oznake važe dok je stranica otvorena.',
  writeLabel: 'Tvoj odgovor (napiši ga svojim rečima)',
  writeAloud: 'Odgovorila sam naglas',
  writeNeeded: 'Prvo napiši svoj odgovor ili označi da si odgovorila naglas – tek onda se otvara uzorni odgovor.',
  yourAnswer: 'Tvoj odgovor',
  modelAnswer: 'Uzorni odgovor',
  compare: 'Uporedi: da li tvoj odgovor sadrži ove činjenice? Ne moraš da imaš iste reči.',
};

function mergeText(custom = {}) {
  const text = { ...DEFAULT_TEXT };
  for (const [key, value] of Object.entries(custom)) {
    text[key] = value && typeof value === 'object' ? { ...DEFAULT_TEXT[key], ...value } : value;
  }
  return text;
}

function validate(config) {
  assert(Array.isArray(config.topics) && config.topics.length > 0, 'topics must be a non-empty array');
  assert(Array.isArray(config.questions) && config.questions.length > 0, 'questions must be a non-empty array');
  const topics = new Set(config.topics.map((t) => t.id));
  const ids = new Set();
  for (const q of config.questions) {
    assert(q.id && q.question && (q.answer || q.table), `question "${q.id}" needs id, question and answer`);
    assert(!ids.has(q.id), `duplicate question id "${q.id}"`);
    assert(topics.has(q.topicId), `question "${q.id}" has unknown topic "${q.topicId}"`);
    assert(Array.isArray(q.keyPoints), `question "${q.id}" needs keyPoints`);
    ids.add(q.id);
  }
  for (const v of config.views ?? []) assert(VIEWS.includes(v), `unknown view "${v}"`);
}

function storageWorks() {
  try {
    localStorage.setItem('school-interactive.check', '1');
    localStorage.removeItem('school-interactive.check');
    return true;
  } catch {
    return false;
  }
}

/** The answer as HTML: paragraphs, "- " lists and an optional table. */
function answerContent(q) {
  const blocks = String(q.answer ?? '').split(/\n\s*\n/).filter((b) => b.trim()).map((block) => {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.every((l) => l.startsWith('- '))) return h('ul', {}, lines.map((l) => h('li', {}, l.slice(2))));
    return h('p', {}, lines.flatMap((l, i) => (i ? [h('br'), l] : [l])));
  });
  if (q.table) {
    blocks.push(h('div', { class: 'rv-table-wrap' }, h('table', { class: 'rv-table' },
      h('thead', {}, h('tr', {}, q.table.columns.map((c) => h('th', { scope: 'col' }, c)))),
      h('tbody', {}, q.table.rows.map((row) => h('tr', {}, row.map((cell, i) => (i ? h('td', { 'data-label': q.table.columns[i] }, cell) : h('th', { scope: 'row' }, cell)))))))));
  }
  return blocks;
}

/** The answer as plain text, for copying. */
function answerText(q) {
  const lines = [String(q.answer ?? '').trim()].filter(Boolean);
  if (q.table) lines.push(...q.table.rows.map((row) => `- ${row.join(' – ')}`));
  return lines.join('\n');
}

export function mount(root, config, { store } = {}) {
  validate(config);
  const text = mergeText(config.text);
  const questions = config.questions;
  const byId = new Map(questions.map((q) => [q.id, q]));
  const topicTitle = new Map(config.topics.map((t) => [t.id, t.title]));
  const canStore = Boolean(store) && storageWorks();

  // ---------------------------------------------------------------- state
  const saved = store?.get('revision') ?? {};
  const statuses = new Map(Object.entries(saved.statuses ?? {}).filter(([id, s]) => byId.has(id) && STATUSES.includes(s)));
  const misses = new Map(Object.entries(saved.misses ?? {}).filter(([id, n]) => byId.has(id) && n > 0));

  const statusOf = (id) => statuses.get(id) ?? 'unanswered';
  function save() {
    store?.set('revision', { statuses: Object.fromEntries(statuses), misses: Object.fromEntries(misses) });
  }
  function setStatus(id, status) {
    statuses.set(id, status);
    if (status === 'needs_review') misses.set(id, (misses.get(id) ?? 0) + 1);
    save();
    updateDashboard();
    live.textContent = format(text.rated, { status: text.status[status] });
  }

  const filters = { topic: 'all', status: 'all', random: false };
  const decks = {}; // view -> { ids, index }
  let view = 'self';
  let card = {}; // what is revealed on the current card
  const drafts = new Map(); // write: question id -> { text, aloud } (kept while the page is open)
  let review = null; // { queue, current, graded, started }
  let copyState = null; // null | 'copied' | 'fallback'
  let includeAnswers = false;
  let confirmingReset = false;
  let resetDone = false;

  function buildDeck(forView) {
    let ids = questions
      .filter((q) => filters.topic === 'all' || q.topicId === filters.topic)
      .filter((q) => filters.status === 'all' || statusOf(q.id) === filters.status)
      .map((q) => q.id);
    if (filters.random || forView === 'quick') ids = shuffle(ids);
    decks[forView] = { ids, index: 0 };
  }

  function startReview() {
    const queue = questions.filter((q) => ['needs_review', 'uncertain'].includes(statusOf(q.id))).map((q) => q.id);
    review = { queue, current: queue[0] ?? null, graded: null, started: queue.length > 0 };
  }

  // ---------------------------------------------------------------- layout
  const stat = (key, label) => {
    const dd = h('dd', {}, '0');
    return { dd, el: h('div', { class: `rv-stat is-${key}` }, h('dt', {}, label), dd) };
  };
  const stats = {
    total: stat('total', text.total),
    known: stat('known', text.status.known),
    uncertain: stat('uncertain', text.status.uncertain),
    needs_review: stat('needs_review', text.status.needs_review),
    unanswered: stat('unanswered', text.status.unanswered),
  };
  const bar = (label, mastered) => {
    const value = h('span', { class: 'rv-bar-value' });
    const fill = h('div', { class: `progress-fill${mastered ? ' is-mastered' : ''}` });
    const progress = h('div', { class: 'progress', role: 'progressbar', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': questions.length }, fill);
    return { value, fill, progress, el: h('div', { class: 'rv-bar' }, h('div', { class: 'rv-bar-label' }, h('span', {}, label), value), progress) };
  };
  const answeredBar = bar(text.answeredBar, false);
  const masteredBar = bar(text.masteredBar, true);
  const dashboard = h('section', { class: 'rv-dashboard', 'aria-label': text.reportHeading },
    h('dl', { class: 'rv-stats' }, Object.values(stats).map((s) => s.el)),
    answeredBar.el, masteredBar.el,
    canStore ? null : h('p', { class: 'rv-nostorage' }, text.noStorage));

  const views = config.views?.length ? config.views : VIEWS;
  const tabs = views.map((id) => h('button', { type: 'button', class: 'seg', 'aria-pressed': 'false', 'data-view': id, onclick: () => switchView(id) }, text.views[id]));
  const body = h('div', { class: 'rv-body' });
  const live = liveRegion();
  root.replaceChildren(h('div', { class: 'card rv' },
    exerciseHeader(config),
    dashboard,
    h('div', { class: 'segmented rv-views', role: 'group', 'aria-label': text.viewsLabel, hidden: views.length < 2 }, tabs),
    body, live));

  function counts(list = questions) {
    const c = { known: 0, uncertain: 0, needs_review: 0, unanswered: 0 };
    for (const q of list) c[statusOf(q.id)] += 1;
    return c;
  }
  const percentOf = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);

  function updateDashboard() {
    const c = counts();
    const total = questions.length;
    stats.total.dd.textContent = String(total);
    for (const key of [...STATUSES, 'unanswered']) stats[key].dd.textContent = String(c[key]);
    const answered = total - c.unanswered;
    answeredBar.value.textContent = `${answered}/${total}`;
    answeredBar.fill.style.width = `${percentOf(answered, total)}%`;
    answeredBar.progress.setAttribute('aria-valuenow', answered);
    masteredBar.value.textContent = `${c.known}/${total} (${percentOf(c.known, total)}%)`;
    masteredBar.fill.style.width = `${percentOf(c.known, total)}%`;
    masteredBar.progress.setAttribute('aria-valuenow', c.known);
  }

  // ---------------------------------------------------------------- pieces
  function filterBar(withRandom) {
    const topicSelect = h('select', { class: 'rv-topic-filter', onchange: (e) => { filters.topic = e.target.value; refilter('topic'); } },
      h('option', { value: 'all' }, text.allTopics),
      config.topics.map((t) => h('option', { value: t.id }, t.title)));
    topicSelect.value = filters.topic;
    const statusSelect = h('select', { class: 'rv-status-filter', onchange: (e) => { filters.status = e.target.value; refilter('status'); } },
      Object.entries(text.filters).map(([value, label]) => h('option', { value }, label)));
    statusSelect.value = filters.status;
    const random = withRandom ? h('input', { type: 'checkbox', class: 'rv-random', onchange: (e) => { filters.random = e.target.checked; refilter('random'); } }) : null;
    if (random) random.checked = filters.random;
    return h('div', { class: 'rv-filters' },
      h('label', {}, text.topicFilter, topicSelect),
      h('label', {}, text.statusFilter, statusSelect),
      random ? h('label', { class: 'rv-check' }, random, text.random) : null);
  }

  function refilter(focus) {
    for (const v of ['self', 'parent', 'quick']) delete decks[v];
    buildDeck(view);
    card = {};
    render(`filter-${focus}`);
  }

  function meta(q, position) {
    const status = statusOf(q.id);
    return h('div', { class: 'rv-meta' },
      h('span', { class: 'rv-topic' }, `${q.id} · ${topicTitle.get(q.topicId)}`),
      position ? h('span', { class: 'rv-pos' }, position) : null,
      h('span', { class: `rv-badge is-${status}` }, text.status[status]));
  }

  function answerPanel(q, parts) {
    return h('div', { class: 'rv-answer' },
      parts.answer ? [h('h3', {}, text.answerHeading), answerContent(q)] : null,
      parts.keywords && q.keywords?.length ? [h('h3', {}, text.keywordsHeading), h('ul', { class: 'rv-keywords' }, q.keywords.map((k) => h('li', {}, k)))] : null,
      parts.keyPoints && q.keyPoints.length ? [h('h3', {}, text.keyPointsHeading), keyPointList(q, parts.checklist)] : null);
  }

  function keyPointList(q, checklist) {
    if (!checklist) return h('ul', { class: 'rv-points' }, q.keyPoints.map((p) => h('li', {}, p)));
    return h('ul', { class: 'rv-points is-checklist' }, q.keyPoints.map((p) => h('li', {}, h('label', {}, h('input', { type: 'checkbox' }), h('span', {}, p)))));
  }

  function rateButtons(q, labels, onRate) {
    const current = statusOf(q.id);
    return h('div', { class: 'rv-rate-block' },
      h('p', { class: 'rv-rate-heading' }, text.rateHeading),
      h('div', { class: 'rv-rate', role: 'group', 'aria-label': text.rateHeading },
        Object.entries(labels).map(([status, label]) => h('button', {
          type: 'button',
          class: 'btn btn-secondary rv-rate-btn',
          'data-status': status,
          'data-focus': `rate-${status}`,
          'aria-pressed': String(current === status),
          onclick: () => onRate(status),
        }, label))));
  }

  function hintBlock(q) {
    if (!q.hint) return null;
    return h('div', { class: 'rv-hint' },
      h('button', { type: 'button', class: 'btn btn-secondary', 'aria-expanded': String(Boolean(card.hint)), 'data-focus': 'hint', onclick: () => { card.hint = !card.hint; render('hint'); } }, text.hint),
      card.hint ? h('p', {}, q.hint) : null);
  }

  function nav(deck) {
    const last = deck.index >= deck.ids.length - 1;
    return h('div', { class: 'rv-nav' },
      h('button', { type: 'button', class: 'btn btn-secondary', disabled: deck.index === 0, 'data-focus': 'prev', onclick: () => move(-1) }, text.prev),
      last && views.includes('report')
        ? h('button', { type: 'button', class: 'btn btn-primary', 'data-focus': 'finish', onclick: () => switchView('report') }, text.finish)
        : h('button', { type: 'button', class: 'btn btn-primary', 'data-focus': 'next', onclick: () => move(1) }, text.next));
  }

  function move(step) {
    const deck = decks[view];
    deck.index = Math.min(Math.max(deck.index + step, 0), deck.ids.length - 1);
    card = {};
    render('question');
  }

  const questionHeading = (q, large) => h('h2', { class: `rv-question${large ? ' is-large' : ''}`, tabindex: '-1', 'data-focus': 'question' }, q.question);

  // ---------------------------------------------------------------- views
  function renderDeckView() {
    if (!decks[view]) buildDeck(view);
    const deck = decks[view];
    const filtersEl = filterBar(view !== 'quick');
    if (!deck.ids.length) return [filtersEl, h('p', { class: 'rv-empty' }, text.emptyFilter)];
    const q = byId.get(deck.ids[deck.index]);
    const position = format(text.position, { index: deck.index + 1, count: deck.ids.length });

    if (view === 'self' && config.write) {
      const draft = drafts.get(q.id) ?? { text: '', aloud: false };
      drafts.set(q.id, draft);
      const ready = () => draft.aloud || draft.text.trim().length >= 3;
      const revealBtn = h('button', { type: 'button', class: 'btn btn-primary rv-reveal', 'data-focus': 'reveal', disabled: !ready(), onclick: () => { card.answer = true; render('answer'); } }, text.reveal);
      const area = h('textarea', { class: 'rv-write', rows: 4, 'data-focus': 'write', disabled: Boolean(card.answer) });
      area.value = draft.text;
      area.addEventListener('input', () => { draft.text = area.value; revealBtn.disabled = !ready(); });
      return [filtersEl, h('article', { class: 'rv-card is-write' },
        meta(q, position),
        questionHeading(q, false),
        hintBlock(q),
        h('label', { class: 'rv-write-label' }, text.writeLabel, area),
        card.answer
          ? [h('div', { class: 'rv-answer' },
            h('h3', {}, text.modelAnswer), answerContent(q),
            q.keyPoints.length ? [h('p', { class: 'rv-compare' }, text.compare), keyPointList(q, true)] : null),
          rateButtons(q, text.rate, (s) => { setStatus(q.id, s); render(`rate-${s}`); })]
          : [h('label', { class: 'rv-aloud' }, h('input', {
            type: 'checkbox', class: 'rv-aloud-check', checked: draft.aloud,
            onchange: (e) => { draft.aloud = e.target.checked; revealBtn.disabled = !ready(); },
          }), h('span', {}, text.writeAloud)),
          h('p', { class: 'rv-instruction' }, text.writeNeeded),
          h('div', { class: 'actions' }, revealBtn)]),
      nav(deck)];
    }

    if (view === 'self') {
      return [filtersEl, h('article', { class: 'rv-card' },
        meta(q, position),
        questionHeading(q, false),
        h('p', { class: 'rv-instruction' }, text.selfInstruction),
        hintBlock(q),
        card.answer
          ? [answerPanel(q, { answer: true, keywords: true, keyPoints: true }), rateButtons(q, text.rate, (s) => { setStatus(q.id, s); render(`rate-${s}`); })]
          : h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn btn-primary rv-reveal', 'data-focus': 'reveal', onclick: () => { card.answer = true; render('answer'); } }, text.reveal))),
      nav(deck)];
    }

    if (view === 'parent') {
      const toggle = (key) => h('button', {
        type: 'button', class: 'btn btn-secondary rv-toggle', 'data-reveal': key, 'data-focus': `toggle-${key}`,
        'aria-expanded': String(Boolean(card[key])),
        onclick: () => { card[key] = !card[key]; render(`toggle-${key}`); },
      }, text.parentReveal[key]);
      return [filtersEl, h('article', { class: 'rv-card is-parent' },
        meta(q, position),
        questionHeading(q, true),
        h('p', { class: 'rv-instruction' }, text.parentInstruction),
        h('div', { class: 'rv-toggles' }, toggle('answer'), toggle('keyPoints'), q.keywords?.length ? toggle('keywords') : null),
        card.answer || card.keyPoints || card.keywords
          ? answerPanel(q, { answer: card.answer, keyPoints: card.keyPoints, keywords: card.keywords, checklist: true })
          : null,
        rateButtons(q, text.parentRate, (s) => { setStatus(q.id, s); render(`rate-${s}`); })),
      nav(deck)];
    }

    // quick: flashcards
    const flipped = Boolean(card.flipped);
    return [filtersEl, h('article', { class: 'rv-card is-quick' },
      meta(q, position),
      h('button', {
        type: 'button', class: 'rv-flash', 'aria-expanded': String(flipped), 'data-focus': 'question',
        onclick: () => { card.flipped = !flipped; render('question'); },
      },
      h('span', { class: 'rv-flash-side' }, flipped ? text.flashBack : text.flashFront),
      flipped
        ? h('span', { class: 'rv-flash-answer' }, answerContent(q), q.keyPoints.length ? h('span', { class: 'rv-flash-points' }, q.keyPoints.join(' · ')) : null)
        : h('span', { class: 'rv-flash-q' }, q.question)),
      h('p', { class: 'rv-instruction rv-flash-tip' }, text.flashTap),
      rateButtons(q, text.quickRate, (s) => { setStatus(q.id, s); render(`rate-${s}`); })),
    nav(deck)];
  }

  function renderReview() {
    if (!review) startReview();
    const intro = h('p', { class: 'rv-instruction' }, text.reviewIntro);
    const count = h('p', { class: 'rv-queue' }, format(text.reviewQueue, { count: review.queue.length }));
    if (!review.current) {
      return [intro, h('div', { class: `result rv-review-end${review.started ? ' is-success' : ''}` },
        h('p', { tabindex: '-1', 'data-focus': 'question' }, review.started ? text.reviewDone : text.reviewNothing)),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn btn-secondary', onclick: () => switchView('report') }, text.finish))];
    }
    const q = byId.get(review.current);
    const tooHard = (misses.get(q.id) ?? 0) >= MISSES_BEFORE_HINT && statusOf(q.id) !== 'known';
    const stop = h('button', { type: 'button', class: 'btn btn-secondary rv-stop', onclick: () => switchView('report') }, text.reviewStop);
    return [intro, count, h('article', { class: 'rv-card is-review' },
      meta(q, null),
      questionHeading(q, false),
      h('p', { class: 'rv-instruction' }, text.selfInstruction),
      hintBlock(q),
      card.answer
        ? answerPanel(q, { answer: true, keywords: true, keyPoints: true })
        : h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn btn-primary rv-reveal', 'data-focus': 'reveal', onclick: () => { card.answer = true; render('answer'); } }, text.reveal)),
      card.answer && !review.graded ? rateButtons(q, text.rate, gradeReview) : null,
      review.graded
        ? h('div', { class: `result rv-review-feedback${review.graded === 'known' ? ' is-success' : ''}` },
          h('p', {}, review.graded === 'known' ? text.reviewKnown : text.reviewAgain),
          tooHard ? h('p', { class: 'rv-suggest' }, format(text.reviewSuggest, { count: misses.get(q.id), topic: topicTitle.get(q.topicId) })) : null)
        : null,
      h('div', { class: 'rv-nav' },
        stop,
        review.graded ? h('button', { type: 'button', class: 'btn btn-primary', 'data-focus': 'next', onclick: nextReview }, text.next) : null))];
  }

  function gradeReview(status) {
    setStatus(review.current, status);
    review.queue = review.queue.filter((id) => id !== review.current);
    if (status !== 'known') review.queue.push(review.current);
    review.graded = status;
    render('next');
  }

  function nextReview() {
    review.current = review.queue[0] ?? null;
    review.graded = null;
    card = {};
    render('question');
  }

  function copyText() {
    const lines = [format(text.copyTitle, { title: config.title })];
    for (const status of ['needs_review', 'uncertain']) {
      const list = questions.filter((q) => statusOf(q.id) === status);
      if (!list.length) continue;
      lines.push('', `${text.status[status]}:`);
      for (const q of list) {
        lines.push(`${q.id} – ${q.question}`);
        if (includeAnswers) lines.push(`${text.answerLabel} ${answerText(q)}`, '');
      }
    }
    return lines.join('\n').trim();
  }

  async function copyReport(textArea) {
    const value = copyText();
    textArea.value = value;
    try {
      // Some embeds never answer the clipboard request; after a moment show the text instead.
      const wait = new Promise((resolve, reject) => { setTimeout(() => reject(new Error('clipboard timeout')), 1500); });
      await Promise.race([navigator.clipboard.writeText(value), wait]);
      copyState = 'copied';
    } catch {
      copyState = 'fallback';
    }
    render('copy');
    if (copyState === 'fallback') {
      const area = body.querySelector('.rv-copy-text');
      area.focus();
      area.select();
      try { document.execCommand('copy'); } catch { /* the student copies by hand */ }
    }
  }

  function renderReport() {
    const c = counts();
    const total = questions.length;
    const statList = [
      ['total', total], ['known', c.known], ['uncertain', c.uncertain],
      ['needs_review', c.needs_review], ['unanswered', c.unanswered], ['percent', `${percentOf(c.known, total)}%`],
    ];
    const points = config.points
      ? questions.reduce((sum, q) => sum + (config.points[statusOf(q.id)] ?? 0), 0)
      : null;
    const maxPoints = config.points ? Math.max(...STATUSES.map((st) => config.points[st] ?? 0)) * total : 0;
    const topicRows = config.topics.map((t) => {
      const list = questions.filter((q) => q.topicId === t.id);
      const tc = counts(list);
      const weak = tc.uncertain + tc.needs_review > 0;
      return h('tr', { class: weak ? 'is-weak' : '' },
        h('th', { scope: 'row' }, t.title, weak ? h('span', { class: 'rv-weak-tag' }, text.weakTag) : null),
        h('td', {}, `${tc.known}/${list.length}`));
    });
    const toRepeat = ['needs_review', 'uncertain'].flatMap((s) => questions.filter((q) => statusOf(q.id) === s));
    const textArea = h('textarea', { class: 'rv-copy-text', readonly: true, rows: 8, hidden: copyState !== 'fallback', 'aria-label': text.copy });
    textArea.value = copyText();
    const include = h('input', { type: 'checkbox', class: 'rv-include', onchange: (e) => { includeAnswers = e.target.checked; copyState = null; render('include'); } });
    include.checked = includeAnswers;
    include.dataset.focus = 'include';

    const lessonLink = config.lessonLink
      ? h('a', { class: 'btn btn-secondary', href: lessonHref(config.lessonLink.href) }, config.lessonLink.label)
      : null;

    return [
      h('h2', { class: 'rv-report-title', tabindex: '-1', 'data-focus': 'question' }, text.reportHeading),
      h('dl', { class: 'as-stats rv-report-stats' }, statList.map(([key, value]) => h('div', { 'data-stat': key }, h('dt', {}, text.reportStats[key]), h('dd', {}, String(value))))),
      config.points ? h('div', { class: 'result rv-points-result' },
        h('p', { class: 'score' }, `${text.points}: ${format(text.pointsValue, { score: points, max: maxPoints })}`),
        h('p', { class: 'muted' }, text.pointsNote)) : null,
      h('div', { class: 'rv-table-wrap' }, h('table', { class: 'rv-table rv-topics' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, text.topicColumn), h('th', { scope: 'col' }, text.knownColumn))),
        h('tbody', {}, topicRows))),
      h('h3', { class: 'rv-repeat-title' }, text.repeatHeading),
      toRepeat.length
        ? h('ul', { class: 'rv-repeat' }, toRepeat.map((q) => h('li', {},
          h('span', { class: `rv-badge is-${statusOf(q.id)}` }, text.status[statusOf(q.id)]), ' ',
          h('strong', {}, q.id), ` ${q.question}`)))
        : h('p', { class: 'muted rv-repeat-none' }, text.repeatNone),
      toRepeat.length ? h('div', { class: 'rv-copy' },
        h('label', { class: 'rv-check' }, include, text.includeAnswers),
        h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn btn-primary rv-copy-btn', 'data-focus': 'copy', onclick: () => copyReport(textArea) }, text.copy)),
        copyState ? h('p', { class: 'rv-copy-status', role: 'status' }, copyState === 'copied' ? text.copied : text.copyFallback) : null,
        textArea) : null,
      h('div', { class: 'rv-reset' },
        confirmingReset
          ? h('div', { class: 'result rv-confirm' },
            h('p', {}, text.resetConfirm),
            h('div', { class: 'actions' },
              h('button', { type: 'button', class: 'btn btn-primary rv-reset-yes', 'data-focus': 'reset-yes', onclick: resetAll }, text.resetYes),
              h('button', { type: 'button', class: 'btn btn-secondary', onclick: () => { confirmingReset = false; render('reset'); } }, text.resetNo)))
          : h('div', { class: 'actions' },
            h('button', { type: 'button', class: 'btn btn-secondary rv-reset-btn', 'data-focus': 'reset', onclick: () => { confirmingReset = true; resetDone = false; render('reset-yes'); } }, text.reset),
            lessonLink),
        resetDone ? h('p', { class: 'rv-reset-done', role: 'status' }, text.resetDone) : null),
    ];
  }

  function lessonHref(href) {
    const url = new URL(href, document.baseURI);
    const theme = new URLSearchParams(location.search).get('theme');
    if (theme) url.searchParams.set('theme', theme);
    return url.href;
  }

  function resetAll() {
    statuses.clear();
    misses.clear();
    save();
    for (const v of ['self', 'parent', 'quick']) delete decks[v];
    review = null;
    card = {};
    confirmingReset = false;
    resetDone = true;
    copyState = null;
    updateDashboard();
    render('reset');
  }

  // ---------------------------------------------------------------- render
  function render(focusKey) {
    tabs.forEach((tab) => tab.setAttribute('aria-pressed', String(tab.dataset.view === view)));
    body.dataset.view = view;
    let content;
    if (view === 'review') content = renderReview();
    else if (view === 'report') content = renderReport();
    else content = renderDeckView();
    body.replaceChildren(...[content].flat(Infinity).filter(Boolean));
    if (focusKey) {
      const target = body.querySelector(`[data-focus="${focusKey}"]`)
        ?? (focusKey.startsWith('filter-') ? body.querySelector(focusKey === 'filter-topic' ? '.rv-topic-filter' : focusKey === 'filter-status' ? '.rv-status-filter' : '.rv-random') : null);
      target?.focus();
    }
  }

  function switchView(id) {
    view = id;
    card = {};
    copyState = null;
    confirmingReset = false;
    resetDone = false;
    if (id === 'review') startReview();
    if (id === 'self' || id === 'parent' || id === 'quick') buildDeck(id);
    if (id === 'report') reportResult(root, counts().known, questions.length);
    render('question');
  }

  updateDashboard();
  const requested = new URLSearchParams(location.search).get('mode');
  view = views.includes(requested) ? requested : views[0];
  if (view === 'review') startReview();
  render();
}
