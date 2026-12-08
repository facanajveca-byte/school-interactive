// Index page ("Sadržaj"): every exercise from content/catalog.json, grouped by subject and lesson,
// as plain links that open in the browser. Shows the saved progress of each exercise, a
// "Nastavi gde si stala" link to the last opened exercise and quick links to the subjects.
// ?theme= and ?store= are passed on to the exercise links.

import { h } from './lib/dom.js';
import { applyTheme } from './lib/theme.js';
import { loadProgress } from './lib/progress.js';
import { statusBadge, lessonSummary } from './lib/progress-view.js';

const params = new URLSearchParams(location.search);
applyTheme(params.get('theme'));

function withParams(path) {
  const url = new URL(path, document.baseURI);
  for (const key of ['theme', 'store']) if (params.get(key)) url.searchParams.set(key, params.get(key));
  return url.href.replace(/%2F/g, '/');
}
const exerciseUrl = (id) => withParams(`exercise.html?id=${encodeURIComponent(id)}`);

const slug = (text) => text.toLowerCase().replace(/đ/g, 'dj').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-');
const plural = (n, one, few, many) => {
  const last = n % 10;
  const lastTwo = n % 100;
  if (last === 1 && lastTwo !== 11) return `${n} ${one}`;
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return `${n} ${few}`;
  return `${n} ${many}`;
};

/** Subjects in the order of their first lesson in the catalog. */
function groupBySubject(lessons) {
  const subjects = new Map();
  for (const lesson of lessons) {
    const name = lesson.subject ?? 'Ostalo';
    if (!subjects.has(name)) subjects.set(name, { name, id: `predmet-${slug(name)}`, lessons: [] });
    subjects.get(name).lessons.push(lesson);
  }
  return [...subjects.values()];
}

function lastOpened(lessons, progress) {
  let best = null;
  for (const lesson of lessons) {
    for (const exercise of lesson.exercises) {
      const visited = progress.exercises[exercise.id]?.visited;
      if (visited && (!best || visited > best.visited)) best = { lesson, exercise, visited };
    }
  }
  return best;
}

async function main() {
  const container = document.getElementById('catalog');
  try {
    const response = await fetch('content/catalog.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const catalog = await response.json();
    const progress = loadProgress();
    const subjects = groupBySubject(catalog.lessons);
    const last = lastOpened(catalog.lessons, progress);

    container.replaceChildren(...[
      last ? h('p', { class: 'toc-continue' }, h('span', { class: 'muted' }, 'Nastavi gde si stala: '),
        h('a', { href: exerciseUrl(last.exercise.id) }, `${last.lesson.code} · ${last.exercise.title}`)) : null,
      h('nav', { class: 'toc-subjects', 'aria-label': 'Predmeti' }, subjects.map((s) => {
        const count = s.lessons.reduce((n, l) => n + l.exercises.length, 0);
        return h('a', { class: 'toc-subject-link', href: `#${s.id}` },
          h('strong', {}, s.name), h('span', {}, `${plural(s.lessons.length, 'lekcija', 'lekcije', 'lekcija')} · ${plural(count, 'vežba', 'vežbe', 'vežbi')}`));
      })),
      ...subjects.map((s) => h('section', { class: 'toc-subject', id: s.id },
        h('h2', { class: 'toc-subject-title' }, s.name),
        h('ul', { class: 'toc-lessons-index' }, s.lessons.map((lesson) => h('li', {},
          h('a', { href: `#${lesson.code}` }, `${lesson.code} – ${lesson.title}`)))),
        s.lessons.map((lesson) => h('section', { class: 'card lesson', id: lesson.code },
          h('p', { class: 'ex-subtitle' }, [lesson.grade, lesson.subject].filter(Boolean).join(' · ')),
          h('h3', { class: 'lesson-title' }, `${lesson.code} – ${lesson.title}`),
          lessonSummary(lesson, progress),
          h('ol', { class: 'toc-exercises' }, lesson.exercises.map((exercise) => h('li', { class: 'exercise-row' },
            h('span', { class: 'ex-title' }, h('a', { href: exerciseUrl(exercise.id) }, exercise.title)),
            statusBadge(progress.exercises[exercise.id])))),
          h('p', { class: 'toc-top' }, h('a', { href: '#top' }, '↑ Na vrh')))))),
    ].filter(Boolean));
    // index.html#IST_14 (e.g. "Vrati se na lekciju" or "← Sve vežbe") scrolls to that lesson.
    if (location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
  } catch (error) {
    console.error(error);
    container.replaceChildren(h('p', { class: 'muted' }, 'Spisak vežbi ne može da se učita.'));
  }
}

main();
