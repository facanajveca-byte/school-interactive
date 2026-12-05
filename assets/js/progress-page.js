// progress.html ("Moj napredak"): every lesson with the saved state of its exercises.
// It can be embedded in Notion next to the exercises: an embed sees the progress saved by the
// other embeds in the same browser.

import { h } from './lib/dom.js';
import { applyTheme } from './lib/theme.js';
import { loadProgress, clearProgress, summarize } from './lib/progress.js';
import { statusBadge, lessonSummary } from './lib/progress-view.js';

const params = new URLSearchParams(location.search);
applyTheme(params.get('theme'));

function exerciseUrl(id) {
  const url = new URL('exercise.html', document.baseURI);
  url.searchParams.set('id', id);
  for (const key of ['theme', 'store']) if (params.get(key)) url.searchParams.set(key, params.get(key));
  return url.href.replace(/%2F/g, '/');
}

function lastResult(entry) {
  const results = Object.values(entry?.results ?? {});
  if (!results.length) return null;
  const latest = results.reduce((a, b) => (a.last.at > b.last.at ? a : b));
  const date = new Date(latest.last.at).toLocaleDateString('sr-Latn-RS', { day: 'numeric', month: 'numeric', year: 'numeric' });
  return h('span', { class: 'pg-last muted' }, `poslednja provera ${date}`);
}

async function main() {
  const container = document.getElementById('progress');
  try {
    const response = await fetch('content/catalog.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const catalog = await response.json();

    const render = () => {
      const progress = loadProgress();
      const anything = Object.values(progress.exercises).some((e) => summarize(e).status !== 'new');
      container.replaceChildren(
        ...catalog.lessons.map((lesson) => h(
          'section',
          { class: 'card lesson', id: lesson.code },
          h('h2', {}, `${lesson.code} – ${lesson.title}`),
          lessonSummary(lesson, progress),
          lesson.exercises.map((exercise) => h(
            'div',
            { class: 'exercise-row' },
            h('span', { class: 'ex-title' }, h('a', { href: exerciseUrl(exercise.id) }, exercise.title)),
            lastResult(progress.exercises[exercise.id]),
            statusBadge(progress.exercises[exercise.id]),
          )),
        )),
        anything ? h('div', { class: 'actions pg-actions' }, h('button', {
          type: 'button',
          class: 'btn btn-secondary',
          onclick: () => {
            if (!window.confirm('Obrisati sav sačuvan napredak u ovom pregledaču?')) return;
            clearProgress();
            render();
          },
        }, 'Obriši napredak')) : null,
      );
    };
    render();
    if (location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
    // Another tab or embed saved something: show it.
    window.addEventListener('storage', render);
    window.addEventListener('pageshow', (event) => { if (event.persisted) render(); });
  } catch (error) {
    console.error(error);
    container.replaceChildren(h('p', { class: 'muted' }, 'Napredak ne može da se učita.'));
  }
}

main();
