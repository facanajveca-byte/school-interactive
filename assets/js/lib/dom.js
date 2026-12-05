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
    h('h1', {}, config.title),
    config.instructions ? h('p', { class: 'ex-instructions' }, config.instructions) : null,
  );
}

/** Visually hidden live region for screen reader announcements. */
export function liveRegion() {
  return h('p', { class: 'visually-hidden', 'aria-live': 'polite' });
}
