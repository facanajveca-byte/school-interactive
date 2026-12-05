// Index page: lists all lessons and exercises from content/catalog.json,
// with a button that copies each exercise's embed link for Notion.

import { h } from './lib/dom.js';
import { applyTheme } from './lib/theme.js';
import { loadProgress } from './lib/progress.js';
import { statusBadge, lessonSummary } from './lib/progress-view.js';

applyTheme(new URLSearchParams(location.search).get('theme'));

function exerciseUrl(id) {
  return new URL(`exercise.html?id=${encodeURIComponent(id).replace(/%2F/g, '/')}`, document.baseURI).href;
}

async function copy(textToCopy, button) {
  const original = button.textContent;
  try {
    await navigator.clipboard.writeText(textToCopy);
    button.textContent = 'Kopirano ✓';
  } catch {
    window.prompt('Kopiraj link:', textToCopy);
  }
  setTimeout(() => { button.textContent = original; }, 1800);
}

async function main() {
  const container = document.getElementById('catalog');
  try {
    const response = await fetch('content/catalog.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const catalog = await response.json();
    const progress = loadProgress();

    container.replaceChildren(...catalog.lessons.map((lesson) => h(
      'section',
      { class: 'card lesson', id: lesson.code },
      h('p', { class: 'ex-subtitle' }, [lesson.grade, lesson.subject].filter(Boolean).join(' · ')),
      h('h2', {}, `${lesson.code} – ${lesson.title}`),
      lessonSummary(lesson, progress),
      lesson.exercises.map((exercise) => {
        const url = exerciseUrl(exercise.id);
        const copyButton = h('button', { type: 'button', class: 'btn btn-secondary' }, 'Kopiraj link za Notion');
        copyButton.addEventListener('click', () => copy(url, copyButton));
        return h(
          'div',
          { class: 'exercise-row' },
          h('span', { class: 'ex-title' }, h('a', { href: url }, exercise.title)),
          statusBadge(progress.exercises[exercise.id]),
          copyButton,
        );
      }),
    )));
    // index.html#BIO_15 (e.g. "Vrati se na lekciju") scrolls to that lesson.
    if (location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
  } catch (error) {
    console.error(error);
    container.replaceChildren(h('p', { class: 'muted' }, 'Spisak vežbi ne može da se učita.'));
  }
}

main();
