// A standalone "question set" exercise: several multiple choice questions shown at once.
// (The same component is used inside simulations and diagrams as a knowledge check.)

import { h, exerciseHeader } from '../lib/dom.js';
import { createQuestionSet } from '../lib/question-set.js';

export function mount(root, config) {
  const set = createQuestionSet({ ...config, title: undefined });
  set.element.classList.add('qs-standalone');
  root.replaceChildren(h('div', { class: 'card' }, exerciseHeader(config), set.element));
}
