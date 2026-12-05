// Small views of the saved progress, shared by the index page and progress.html.

import { h } from './dom.js';
import { summarize } from './progress.js';

/** "Nije započeto" / "Započeto · provere 1/3" / "✓ Urađeno · 87%" for one exercise. */
export function statusBadge(entry) {
  const s = summarize(entry);
  if (s.status === 'new') return h('span', { class: 'pg-badge is-new' }, 'Nije započeto');
  const percent = s.percent === null ? '' : ` · ${s.percent}%`;
  if (s.status === 'done') return h('span', { class: 'pg-badge is-done' }, `✓ Urađeno${percent}`);
  const checks = s.parts > 1 ? ` · provere ${s.done}/${s.parts}` : '';
  return h('span', { class: 'pg-badge is-started' }, `Započeto${checks}${percent}`);
}

/** "Urađeno 5/9 vežbi" for a lesson. */
export function lessonSummary(lesson, progress) {
  const done = lesson.exercises.filter((e) => summarize(progress.exercises[e.id]).status === 'done').length;
  return h('p', { class: 'pg-lesson-summary' }, `Urađeno ${done}/${lesson.exercises.length} vežbi`);
}
