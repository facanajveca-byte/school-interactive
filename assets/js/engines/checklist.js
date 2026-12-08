// Checklist ("Šta obavezno treba da znam"): the core concepts of a lesson, grouped by category,
// for self-assessment. Every item can show a short reminder and where it is taught. The student
// rates herself: "Ne znam još", "Nisam sigurna" or "Znam". Nothing is judged automatically, and
// one "Znam" is not enough: an item is "Savladano" only after "Znam" on two different days
// (confirmations), so knowledge is checked again later. "Ne znam još" or "Nisam sigurna" clears
// the confirmations. Ratings are saved with context.store. The list is not a scored check: it
// reports no result, so it never counts as a test in the progress overview.
//
// config: {
//   categories: [{ id, label }],                          // colour by position (max 6), always named
//   items: [{ id, category, text, answer?, where? }],
//   confirmations?: 2,                                    // days with "Znam" needed for "Savladano"
//   text?: { … }
// }

import { h, assert, format, exerciseHeader, liveRegion } from '../lib/dom.js';

const RATINGS = ['needs_review', 'uncertain', 'known'];

const DEFAULT_TEXT = {
  rate: { needs_review: 'Ne znam još', uncertain: 'Nisam sigurna', known: 'Znam' },
  status: {
    unrated: 'Još nije ocenjeno',
    needs_review: 'Treba naučiti',
    uncertain: 'Treba ponoviti',
    known: 'Znam ({count}/{needed}) – potvrdi i nekog drugog dana',
    known_today: 'Znam ({count}/{needed}) – danas je već potvrđeno, potvrdi i nekog drugog dana',
    mastered: 'Savladano',
  },
  rateLabel: 'Koliko znaš: {item}',
  reminder: 'Podsetnik',
  where: 'Gde se uči:',
  mastered: 'Savladano: {count}/{total}',
  pending: 'Znam, čeka potvrdu: {count}',
  repeat: 'Za ponavljanje: {count}',
  unrated: 'Neocenjeno: {count}',
  filterLabel: 'Prikaži',
  filters: { all: 'Sve', repeat: 'Samo ono što treba ponoviti', mastered: 'Savladano' },
  empty: 'Nema stavki za ovaj izbor.',
  allMastered: 'Sve stavke su savladane!',
  reset: 'Započni ponovo',
  resetConfirm: 'Sve oznake na ovoj listi biće obrisane. Da li si sigurna?',
  resetYes: 'Da, obriši',
  resetNo: 'Odustani',
  rated: '{item}: {status}',
};

function validate(config) {
  assert(Array.isArray(config.categories) && config.categories.length > 0, 'categories must be a non-empty array');
  const categories = new Set(config.categories.map((c) => c.id));
  assert(Array.isArray(config.items) && config.items.length > 0, 'items must be a non-empty array');
  const ids = new Set();
  for (const item of config.items) {
    assert(item.id && !ids.has(item.id), `item id "${item.id}" missing or repeated`);
    ids.add(item.id);
    assert(item.text && categories.has(item.category), `item "${item.id}" needs text and a known category`);
  }
}

/** Today as YYYY-MM-DD in local time. */
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function mount(root, config, { store } = {}) {
  validate(config);
  const text = { ...DEFAULT_TEXT, ...config.text };
  for (const key of ['rate', 'status', 'filters']) text[key] = { ...DEFAULT_TEXT[key], ...config.text?.[key] };
  const needed = Math.max(1, config.confirmations ?? 2);
  const items = config.items;
  const byId = new Map(items.map((i) => [i.id, i]));
  const categories = config.categories.map((c, i) => ({ ...c, index: i + 1 }));

  // { [id]: { rating, days: ["YYYY-MM-DD", …] } }
  const saved = store?.get('checklist') ?? {};
  const state = new Map(Object.entries(saved)
    .filter(([id, s]) => byId.has(id) && RATINGS.includes(s?.rating))
    .map(([id, s]) => [id, { rating: s.rating, days: Array.isArray(s.days) ? [...new Set(s.days.filter((d) => typeof d === 'string'))] : [] }]));
  let filter = 'all';
  let confirming = false;

  const body = h('div', { class: 'ck-body' });
  const live = liveRegion();
  root.replaceChildren(h('div', { class: 'card ck' }, exerciseHeader(config), body, live));

  function statusOf(id) {
    const s = state.get(id);
    if (!s) return 'unrated';
    if (s.rating !== 'known') return s.rating;
    return s.days.length >= needed ? 'mastered' : 'known';
  }
  const statusText = (id) => {
    const status = statusOf(id);
    if (status !== 'known') return text.status[status];
    const days = state.get(id).days;
    return format(days.includes(today()) ? text.status.known_today : text.status.known, { count: days.length, needed });
  };
  const count = (status) => items.filter((i) => statusOf(i.id) === status).length;

  function save() {
    store?.set('checklist', state.size ? Object.fromEntries(state) : undefined);
  }

  function rate(id, rating) {
    const s = state.get(id) ?? { rating, days: [] };
    s.rating = rating;
    if (rating === 'known') {
      if (!s.days.includes(today())) s.days.push(today());
    } else {
      s.days = [];
    }
    state.set(id, s);
    save();
    live.textContent = format(text.rated, { item: byId.get(id).text, status: statusText(id) });
    render(`[data-item="${id}"] [data-rate="${rating}"]`);
  }

  function resetAll() {
    state.clear();
    save();
    confirming = false;
    render('.ck-reset');
  }

  const visible = (item) => {
    const status = statusOf(item.id);
    if (filter === 'mastered') return status === 'mastered';
    if (filter === 'repeat') return status !== 'mastered';
    return true;
  };

  function itemView(item) {
    const status = statusOf(item.id);
    const rating = state.get(item.id)?.rating;
    return h('li', { class: `ck-item is-${status}`, 'data-item': item.id },
      h('div', { class: 'ck-main' },
        h('span', { class: 'ck-icon', 'aria-hidden': 'true' }, status === 'mastered' ? '✓' : status === 'known' ? '◐' : status === 'unrated' ? '○' : '!'),
        h('span', { class: 'ck-text' }, item.text),
        h('span', { class: `ck-status is-${status}` }, statusText(item.id))),
      item.answer || item.where ? h('details', { class: 'ck-more' },
        h('summary', {}, text.reminder),
        item.answer ? h('p', {}, item.answer) : null,
        item.where ? h('p', { class: 'ck-where' }, h('strong', {}, text.where), ` ${item.where}`) : null) : null,
      h('div', { class: 'ck-rate', role: 'group', 'aria-label': format(text.rateLabel, { item: item.text }) },
        RATINGS.map((r) => h('button', {
          type: 'button', class: 'btn btn-secondary ck-rate-btn', 'data-rate': r, 'aria-pressed': String(rating === r),
          onclick: () => rate(item.id, r),
        }, text.rate[r]))));
  }

  function render(focus) {
    const mastered = count('mastered');
    const groups = categories.map((c) => ({ c, list: items.filter((i) => i.category === c.id && visible(i)) })).filter((g) => g.list.length);
    body.replaceChildren(...[
      h('div', { class: 'ck-summary' },
        h('p', { class: 'ck-mastered' }, format(text.mastered, { count: mastered, total: items.length })),
        h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': items.length, 'aria-valuenow': mastered },
          h('div', { class: 'progress-fill', style: `width: ${(mastered / items.length) * 100}%` })),
        h('ul', { class: 'ck-counts' },
          h('li', {}, format(text.pending, { count: count('known') })),
          h('li', {}, format(text.repeat, { count: count('uncertain') + count('needs_review') })),
          h('li', {}, format(text.unrated, { count: count('unrated') })))),
      mastered === items.length ? h('p', { class: 'result is-success' }, text.allMastered) : null,
      h('div', { class: 'segmented ck-filters', role: 'group', 'aria-label': text.filterLabel },
        Object.entries(text.filters).map(([id, label]) => h('button', {
          type: 'button', class: 'seg', 'data-filter': id, 'aria-pressed': String(filter === id),
          onclick: () => { filter = id; render(`[data-filter="${id}"]`); },
        }, label))),
      groups.length ? groups.map(({ c, list }) => h('section', { class: `ck-group tl-accent-${c.index}`, 'data-category': c.id },
        h('h3', { class: 'ck-category' }, h('span', { class: 'tl-swatch', 'aria-hidden': 'true' }), c.label),
        h('ul', { class: 'ck-list' }, list.map(itemView)))) : h('p', { class: 'muted ck-empty' }, text.empty),
      h('div', { class: 'actions ck-actions' },
        confirming
          ? [h('p', { class: 'ck-confirm' }, text.resetConfirm),
            h('button', { type: 'button', class: 'btn btn-primary ck-reset-yes', onclick: resetAll }, text.resetYes),
            h('button', { type: 'button', class: 'btn btn-secondary ck-reset-no', onclick: () => { confirming = false; render('.ck-reset'); } }, text.resetNo)]
          : h('button', { type: 'button', class: 'btn btn-secondary ck-reset', disabled: state.size === 0, onclick: () => { confirming = true; render('.ck-reset-no'); } }, text.reset)),
    ].flat(Infinity).filter(Boolean));
    if (focus) body.querySelector(focus)?.focus({ preventScroll: true });
  }

  render();
}
