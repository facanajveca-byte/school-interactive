// Exercise player: exercise.html?id=<path inside content/ without .json>
// Loads the exercise JSON, picks the engine by its "type" and mounts it.

import { h } from './lib/dom.js';
import { applyTheme } from './lib/theme.js';

const ENGINES = {
  'image-labeling': () => import('./engines/image-labeling.js'),
  'multiple-choice': () => import('./engines/multiple-choice.js'),
  ordering: () => import('./engines/ordering.js'),
  matching: () => import('./engines/matching.js'),
  'venn-diagram': () => import('./engines/venn-diagram.js'),
  simulation: () => import('./engines/simulation.js'),
  'interactive-diagram': () => import('./engines/interactive-diagram.js'),
};

// Only plain path segments, so the id can never point outside content/.
const ID_PATTERN = /^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*$/;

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
    const engine = await loadEngine();
    await engine.mount(root, config, { baseUrl: url });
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
