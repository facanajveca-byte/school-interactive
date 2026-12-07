// Cards: a set of cards that open on a tap – historical figures, artifacts, pieces of evidence.
// Each card shows its title (and a symbol); opened, it lists facts and a sentence to remember.
// A card may hide one more answer behind a button ("reveal"), e.g. what a historian concludes
// from a piece of evidence. Learning only – nothing is scored.
//
// {
//   type: "cards", columns?: 2,
//   cards: [{ id, title, subtitle?, icon?: "images/…svg", facts?: ["…"], memo?: "…",
//             reveal?: { label: "Šta zaključuje istoričar?", text: "…", tag?: "…" } }],
//   text?: { … }
// }

import { h, assert, format, exerciseHeader, liveRegion } from '../lib/dom.js';

const DEFAULT_TEXT = {
  openAll: 'Otvori sve kartice',
  closeAll: 'Zatvori sve kartice',
  opened: 'Pogledano: {count}/{total}',
  memo: 'Zapamti:',
  allSeen: 'Pogledala si sve kartice.',
};

function validate(config) {
  assert(Array.isArray(config.cards) && config.cards.length > 0, 'cards must be a non-empty array');
  const ids = new Set();
  for (const c of config.cards) {
    assert(c.id && c.title && !ids.has(c.id), `card "${c.id}" needs a unique id and a title`);
    ids.add(c.id);
  }
}

export function mount(root, config, { baseUrl } = {}) {
  validate(config);
  const text = { ...DEFAULT_TEXT, ...config.text };
  const open = new Set();
  const revealed = new Set();
  const seen = new Set();
  const total = config.cards.length;
  const body = h('div', { class: 'cd-body' });
  const live = liveRegion();
  root.replaceChildren(h('div', { class: 'card cd' }, exerciseHeader(config), body, live));

  function toggle(id) {
    if (open.has(id)) open.delete(id);
    else { open.add(id); if (!config.cards.find((c) => c.id === id).reveal) seen.add(id); }
    render(`[data-card="${id}"] .cd-head`);
  }

  function reveal(card) {
    revealed.add(card.id);
    seen.add(card.id);
    live.textContent = card.reveal.text;
    render(`[data-card="${card.id}"] .cd-answer`);
  }

  function cardView(card) {
    const isOpen = open.has(card.id);
    const panelId = `cd-${card.id}`;
    return h('li', { class: `cd-card${isOpen ? ' is-open' : ''}${seen.has(card.id) ? ' is-seen' : ''}`, 'data-card': card.id },
      h('button', { type: 'button', class: 'cd-head', 'aria-expanded': String(isOpen), 'aria-controls': panelId, onclick: () => toggle(card.id) },
        card.icon ? h('img', { class: 'cd-icon', src: new URL(card.icon, baseUrl).href, alt: '' }) : null,
        h('span', { class: 'cd-titles' },
          h('span', { class: 'cd-title' }, card.title),
          card.subtitle ? h('span', { class: 'cd-subtitle' }, card.subtitle) : null),
        h('span', { class: 'cd-chevron', 'aria-hidden': 'true' }, isOpen ? '−' : '+')),
      isOpen ? h('div', { class: 'cd-panel', id: panelId },
        card.facts?.length ? h('ul', { class: 'cd-facts' }, card.facts.map((f) => h('li', {}, f))) : null,
        card.memo ? h('p', { class: 'cd-memo' }, h('strong', {}, `${text.memo} `), card.memo) : null,
        card.reveal
          ? (revealed.has(card.id)
            ? h('div', { class: 'cd-answer', tabindex: '-1' },
              card.reveal.tag ? h('span', { class: 'cd-tag' }, card.reveal.tag) : null,
              h('p', {}, card.reveal.text))
            : h('button', { type: 'button', class: 'btn btn-primary cd-reveal', onclick: () => reveal(card) }, card.reveal.label))
          : null) : null);
  }

  function render(focus) {
    const allOpen = open.size === total;
    body.replaceChildren(...[
      h('div', { class: 'cd-top' },
        h('span', { class: 'tl-progress' }, format(text.opened, { count: seen.size, total })),
        h('button', {
          type: 'button', class: 'btn btn-secondary cd-toggle-all',
          onclick: () => {
            if (allOpen) open.clear();
            else config.cards.forEach((c) => { open.add(c.id); if (!c.reveal) seen.add(c.id); });
            render('.cd-toggle-all');
          },
        }, allOpen ? text.closeAll : text.openAll)),
      h('ul', { class: `cd-list${config.columns === 1 ? ' is-single' : ''}` }, config.cards.map(cardView)),
      seen.size === total ? h('p', { class: 'result is-success cd-done' }, text.allSeen) : null].filter(Boolean));
    if (focus) body.querySelector(focus)?.focus({ preventScroll: true });
  }

  render();
}
