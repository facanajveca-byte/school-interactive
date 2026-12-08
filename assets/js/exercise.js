// Exercise player: exercise.html?id=<path inside content/ without .json>
// Loads the exercise JSON, picks the engine by its "type" and mounts it.

import { h } from './lib/dom.js';
import { applyTheme } from './lib/theme.js';
import { ENGINES } from './engines/registry.js';
import { exerciseStore, scoredParts } from './lib/progress.js';


// Only plain path segments, so the id can never point outside content/.
const ID_PATTERN = /^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*$/;

// Opened in the browser (not embedded): a link back to the lesson on the index page ("Sadržaj").
function backLink(id, params) {
  let framed = true;
  try { framed = window.self !== window.top; } catch { /* cross-origin parent: embedded */ }
  if (framed) return;
  const lesson = id.split('/').find((part) => /^[A-Z]+_\d+$/.test(part));
  const url = new URL('index.html', document.baseURI);
  for (const key of ['theme', 'store']) if (params.get(key)) url.searchParams.set(key, params.get(key));
  if (lesson) url.hash = lesson;
  document.getElementById('app').before(h('nav', { class: 'page ex-topnav', 'aria-label': 'Navigacija' },
    h('a', { href: url.href }, '← Sve vežbe')));
}

async function main() {
  const params = new URLSearchParams(location.search);
  applyTheme(params.get('theme'));

  const root = document.getElementById('app');
  try {
    const id = params.get('id');
    if (!id || !ID_PATTERN.test(id)) throw new Error('Link ne sadrži ispravnu oznaku vežbe.');

    const url = new URL(`content/${id}.json`, document.baseURI);
    const response = await fetch(url, { cache: 'no-cache' });
    if (!response.ok) throw new Error('Vežba nije pronađena.');
    const config = await response.json();

    const loadEngine = ENGINES[config.type];
    if (!loadEngine) throw new Error(`Nepoznat tip vežbe: ${config.type}`);

    document.title = config.title;
    backLink(id, params);
    // Progress in the browser: opened, and every reported check (per tab part).
    const store = exerciseStore(id);
    store.visit(scoredParts(config).length);
    root.addEventListener('exercise-result', (event) => {
      const part = event.target.closest('[data-part]')?.dataset.part ?? 'main';
      store.record(part, event.detail.score, event.detail.total);
    });

    const engine = await loadEngine();
    await engine.mount(root, config, { baseUrl: url, store });
  } catch (error) {
    console.error(error);
    root.replaceChildren(
      h(
        'div',
        { class: 'card' },
        h('h1', {}, 'Vežba ne može da se učita'),
        h('p', { class: 'muted' }, error.message),
      ),
    );
  }
}

main();
