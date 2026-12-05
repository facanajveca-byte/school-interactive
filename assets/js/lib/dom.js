// Small DOM helpers shared by all exercise engines.
// Content is always inserted as text (never as HTML), so exercise JSON cannot inject markup.

const SVG_NS = 'http://www.w3.org/2000/svg';

function applyAttributes(el, attrs) {
  for (const [key, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') el.setAttribute('class', value);
    else if (key.startsWith('on') && typeof value === 'function') {
      el.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (value === true) el.setAttribute(key, '');
    else el.setAttribute(key, String(value));
  }
}

function appendChildren(el, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : String(child));
  }
}

/** Create an HTML element: h('button', { class: 'btn', onclick }, 'Text'). */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  applyAttributes(el, attrs);
  appendChildren(el, children);
  return el;
}

/** Create an SVG element. */
export function svg(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  applyAttributes(el, attrs);
  appendChildren(el, children);
  return el;
}

/** Replace {name} placeholders in a template string. */
export function format(template, values) {
  return template.replace(/\{(\w+)\}/g, (match, name) => (name in values ? values[name] : match));
}

/** Throw a readable error when exercise content is malformed. */
export function assert(condition, message) {
  if (!condition) throw new Error(`Invalid exercise content: ${message}`);
}

/** Common exercise header (title + optional subtitle and instructions). */
export function exerciseHeader(config) {
  return h(
    'header',
    { class: 'ex-header' },
    config.subtitle ? h('p', { class: 'ex-subtitle' }, config.subtitle) : null,
    // Parts nested inside a "modes" exercise use h2, so the page keeps a single h1.
    config.title ? h(config.headingLevel === 2 ? 'h2' : 'h1', { class: 'ex-title' }, config.title) : null,
    config.instructions ? h('p', { class: 'ex-instructions' }, config.instructions) : null,
  );
}

/** Visually hidden live region for screen reader announcements. */
export function liveRegion() {
  return h('p', { class: 'visually-hidden', 'aria-live': 'polite' });
}

/** Correct/incorrect mark that does not rely on color alone (icon + hidden text). */
export function resultMark(correct, labels = { correct: 'tačno', wrong: 'netačno' }) {
  return h(
    'span',
    { class: `mark ${correct ? 'is-correct' : 'is-wrong'}` },
    h('span', { 'aria-hidden': 'true' }, correct ? '✓' : '✗'),
    h('span', { class: 'visually-hidden' }, correct ? labels.correct : labels.wrong),
  );
}

/** Fisher–Yates shuffle (returns a new array). */
export function shuffle(list) {
  const result = [...list];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** Shuffle, retrying so the result differs from `avoid` (when that is possible). */
export function shuffleAvoiding(list, avoid, key = (x) => x) {
  if (list.length < 2) return [...list];
  const same = (a) => a.every((x, i) => key(x) === key(avoid[i]));
  let result;
  do { result = shuffle(list); } while (same(result));
  return result;
}

let idCounter = 0;
/** Unique id prefix, so several exercises can live on one page. */
export function uniqueId(prefix) {
  idCounter += 1;
  return `${prefix}${idCounter}`;
}

/** True when the user asked the system to reduce motion. */
export function prefersReducedMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}
