// Load an SVG file and insert it inline (so its parts can be clicked, highlighted and animated).
// Ids are prefixed so several drawings can share a page without clashing, and anything
// executable is removed. The original id stays available as data-source-id.

const ID_REFERENCE_ATTRIBUTES = ['aria-labelledby', 'aria-describedby'];

export async function loadInlineSvg(url, prefix) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Slika nije pronađena: ${url}`);
  const parsed = new DOMParser().parseFromString(await response.text(), 'image/svg+xml');
  const root = parsed.documentElement;
  if (root.nodeName.toLowerCase() !== 'svg') throw new Error(`Nije SVG slika: ${url}`);

  root.querySelectorAll('script, foreignObject').forEach((node) => node.remove());
  const all = [root, ...root.querySelectorAll('*')];

  const ids = new Set(all.filter((el) => el.id).map((el) => el.id));
  const renameRefs = (value) => value.replace(/url\(#([^)]+)\)/g, (match, id) => (ids.has(id) ? `url(#${prefix}-${id})` : match));

  for (const el of all) {
    for (const attr of [...el.attributes]) {
      const { name, value } = attr;
      if (/^on/i.test(name)) { el.removeAttribute(name); continue; }
      if ((name === 'href' || name === 'xlink:href')) {
        if (/^\s*javascript:/i.test(value)) { el.removeAttribute(name); continue; }
        if (value.startsWith('#') && ids.has(value.slice(1))) el.setAttribute(name, `#${prefix}-${value.slice(1)}`);
        continue;
      }
      if (ID_REFERENCE_ATTRIBUTES.includes(name)) {
        el.setAttribute(name, value.split(/\s+/).map((id) => (ids.has(id) ? `${prefix}-${id}` : id)).join(' '));
        continue;
      }
      if (value.includes('url(#')) el.setAttribute(name, renameRefs(value));
    }
    if (el.id) {
      el.setAttribute('data-source-id', el.id);
      el.id = `${prefix}-${el.id}`;
    }
    if (el.nodeName.toLowerCase() === 'style') el.textContent = renameRefs(el.textContent);
  }

  root.removeAttribute('width');
  root.removeAttribute('height');
  return document.importNode(root, true);
}
