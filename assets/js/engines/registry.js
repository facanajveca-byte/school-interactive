// Exercise engines by "type". Loaded on demand, so a page only downloads what it uses.
export const ENGINES = {
  'image-labeling': () => import('./image-labeling.js'),
  'multiple-choice': () => import('./multiple-choice.js'),
  ordering: () => import('./ordering.js'),
  matching: () => import('./matching.js'),
  'venn-diagram': () => import('./venn-diagram.js'),
  simulation: () => import('./simulation.js'),
  'interactive-diagram': () => import('./interactive-diagram.js'),
  'question-set': () => import('./question-set.js'),
  explorer: () => import('./explorer.js'),
  modes: () => import('./modes.js'),
  pathway: () => import('./pathway.js'),
  measurement: () => import('./measurement.js'),
  'picture-quiz': () => import('./picture-quiz.js'),
  conditions: () => import('./conditions.js'),
  'multi-select': () => import('./multi-select.js'),
  assessment: () => import('./assessment.js'),
};
