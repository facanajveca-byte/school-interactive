// Assessment ("Završna provera"): a session of questions drawn from a bank so that every topic is
// covered. Nothing is revealed before "Predaj proveru"; afterwards every answer is explained, the
// result is shown per topic, and the wrong questions can be repeated on their own.
// With context.store (exercise.html) the session is saved after every answer, so reloading the
// page continues the same session (or shows its result); only full sessions are reported.
//
// config: {
//   topics: [{ id, label }],
//   perSession: 15,
//   required?: ["question id", …],          // always in a full session (e.g. a labeling and an ordering task)
//   questions: [
//     { id, topic, kind: "choice", question, options: [], correct: 1, explanation },
//     { id, topic, kind: "multi",  question, options: [], correct: [0, 2], explanation },
//     { id, topic, kind: "order",  question, items: ["in the right order", …], explanation },
//     { id, topic, kind: "label",  question, image: { src, alt, width, height },
//       labels: [{ answer, marker: { x, y }, anchor: { x, y } }], pick: 6, mustInclude: ["answer", …], explanation }
//   ],
//   lessonLink?: { href: "index.html#BIO_15", label: "Vrati se na lekciju" },
//   text?: { … }
// }

import { h, svg, assert, format, exerciseHeader, liveRegion, shuffle, uniqueId } from '../lib/dom.js';
import { reportResult } from '../lib/progress.js';

const DEFAULT_TEXT = {
  intro: 'Provera ima {count} pitanja iz svih oblasti lekcije. Odgovori na sva pitanja, pa predaj proveru. Tačni odgovori i objašnjenja prikazuju se tek posle predaje.',
  start: 'Započni proveru',
  progress: 'Pitanje {current} od {total}',
  answered: 'Odgovoreno: {count}/{total}',
  previous: 'Prethodno',
  next: 'Sledeće',
  submit: 'Predaj proveru',
  submitHint: 'Proveru možeš da predaš kada odgovoriš na sva pitanja.',
  multiHint: 'Može biti više tačnih odgovora.',
  orderHint: 'Pomeraj stavke strelicama dok ne budu pravim redom.',
  up: 'Pomeri gore: {item}',
  down: 'Pomeri dole: {item}',
  choose: 'Izaberi',
  jump: 'Pitanja',
  resultTitle: 'Rezultat',
  retryTitle: 'Rezultat ponavljanja',
  total: 'Ukupan rezultat',
  correctCount: 'Tačnih odgovora',
  wrongCount: 'Netačnih odgovora',
  percent: 'Procenat uspešnosti',
  mastered: 'Oblasti koje si savladala',
  toReview: 'Oblasti koje treba ponoviti',
  none: '—',
  review: 'Pregled odgovora',
  yourAnswer: 'Tvoj odgovor:',
  rightAnswer: 'Tačan odgovor:',
  correct: 'Tačno',
  wrong: 'Netačno',
  retryWrong: 'Ponovi pogrešne odgovore',
  restart: 'Ponovi celu proveru',
  back: 'Vrati se na lekciju',
};

function validate(config) {
  assert(Array.isArray(config.topics) && config.topics.length > 0, 'topics must be a non-empty array');
  const topics = new Set(config.topics.map((t) => t.id));
  assert(Array.isArray(config.questions) && config.questions.length > 0, 'questions must be a non-empty array');
  const ids = new Set();
  for (const q of config.questions) {
    assert(q.id && !ids.has(q.id), `question id "${q.id}" missing or repeated`);
    ids.add(q.id);
    assert(topics.has(q.topic), `question "${q.id}" has unknown topic "${q.topic}"`);
    if (q.kind === 'choice') assert(Number.isInteger(q.correct) && q.options?.[q.correct] !== undefined, `question "${q.id}": bad correct`);
    else if (q.kind === 'multi') assert(Array.isArray(q.correct) && q.correct.every((i) => q.options?.[i] !== undefined), `question "${q.id}": bad correct`);
    else if (q.kind === 'order') assert(Array.isArray(q.items) && q.items.length > 1, `question "${q.id}": items`);
    else if (q.kind === 'label') assert(q.image?.src && Array.isArray(q.labels) && q.labels.length > 1, `question "${q.id}": image and labels`);
    else assert(false, `question "${q.id}" has unknown kind "${q.kind}"`);
  }
  for (const id of config.required ?? []) assert(ids.has(id), `unknown required question "${id}"`);
  for (const t of config.topics) assert(config.questions.some((q) => q.topic === t.id), `topic "${t.id}" has no questions`);
}

export function mount(root, config, { baseUrl, store } = {}) {
  validate(config);
  const text = { ...DEFAULT_TEXT, ...config.text };
  const topicLabel = new Map(config.topics.map((t) => [t.id, t.label]));
  const bank = new Map(config.questions.map((q) => [q.id, q]));
  const perSession = Math.min(config.perSession ?? config.questions.length, config.questions.length);

  let session = null; // { items: [{ q, prepared, answer }], index, submitted, retry }
  let wrongIds = [];

  const body = h('div', { class: 'as-body' });
  const live = liveRegion();
  root.replaceChildren(h('div', { class: 'card' }, exerciseHeader(config), body, live));

  // ---------------------------------------------------------------- choosing the questions
  function pickFullSession() {
    const chosen = new Set(config.required ?? []);
    for (const topic of config.topics) {
      if ([...chosen].some((id) => bank.get(id).topic === topic.id)) continue;
      const options = config.questions.filter((q) => q.topic === topic.id);
      chosen.add(options[Math.floor(Math.random() * options.length)].id);
    }
    for (const q of shuffle(config.questions)) {
      if (chosen.size >= perSession) break;
      chosen.add(q.id);
    }
    return shuffle([...chosen]);
  }

  function prepare(q) {
    if (q.kind === 'order') {
      let order = shuffle(q.items.map((_, i) => i));
      while (order.every((v, i) => v === i)) order = shuffle(order);
      return { order };
    }
    if (q.kind === 'label') {
      const must = q.labels.filter((l) => (q.mustInclude ?? []).includes(l.answer));
      const others = shuffle(q.labels.filter((l) => !must.includes(l)));
      const picked = [...must, ...others].slice(0, Math.max(q.pick ?? q.labels.length, must.length));
      const ordered = q.labels.filter((l) => picked.includes(l)); // keep a tidy top-to-bottom numbering
      return { labels: ordered, options: shuffle(ordered.map((l) => l.answer)) };
    }
    return {};
  }

  function emptyAnswer(item) {
    if (item.q.kind === 'choice') return null;
    if (item.q.kind === 'multi') return new Set();
    if (item.q.kind === 'order') return [...item.prepared.order];
    return item.prepared.labels.map(() => '');
  }

  function startSession(ids, retry) {
    const items = ids.map((id) => {
      const q = bank.get(id);
      const item = { q, prepared: prepare(q) };
      item.answer = emptyAnswer(item);
      item.touched = false;
      return item;
    });
    session = { items, index: 0, submitted: false, retry };
    renderQuestion('[data-focus="question"]');
  }

  // ---------------------------------------------------------------- saving the session
  function persist() {
    if (!store) return;
    if (!session) { store.set('session', undefined); return; }
    store.set('session', {
      index: session.index,
      submitted: session.submitted,
      retry: session.retry,
      wrongIds,
      items: session.items.map((item) => ({
        id: item.q.id,
        touched: item.touched,
        answer: item.answer instanceof Set ? [...item.answer] : item.answer,
        order: item.prepared.order,
        labels: item.prepared.labels?.map((l) => l.answer),
        options: item.prepared.options,
      })),
    });
  }

  // A saved session is used only if it still fits the questions (the content may have changed).
  function restore() {
    const saved = store?.get('session');
    if (!saved || !Array.isArray(saved.items) || !saved.items.length) return false;
    try {
      const items = saved.items.map((s) => {
        const q = bank.get(s.id);
        assert(q, 'question removed');
        const item = { q, touched: Boolean(s.touched) };
        if (q.kind === 'choice') {
          assert(s.answer === null || q.options[s.answer] !== undefined, 'choice');
          item.prepared = {};
          item.answer = s.answer;
        } else if (q.kind === 'multi') {
          assert(Array.isArray(s.answer) && s.answer.every((i) => q.options[i] !== undefined), 'multi');
          item.prepared = {};
          item.answer = new Set(s.answer);
        } else if (q.kind === 'order') {
          const ok = (list) => Array.isArray(list) && list.length === q.items.length && [...list].sort((a, b) => a - b).every((v, i) => v === i);
          assert(ok(s.order) && ok(s.answer), 'order');
          item.prepared = { order: s.order };
          item.answer = s.answer;
        } else {
          const labels = (s.labels ?? []).map((answer) => q.labels.find((l) => l.answer === answer));
          assert(labels.length && labels.every(Boolean) && Array.isArray(s.answer) && s.answer.length === labels.length, 'label');
          item.prepared = { labels, options: s.options };
          item.answer = s.answer;
        }
        return item;
      });
      session = { items, index: Math.min(Math.max(0, saved.index | 0), items.length - 1), submitted: Boolean(saved.submitted), retry: Boolean(saved.retry) };
      wrongIds = Array.isArray(saved.wrongIds) ? saved.wrongIds.filter((id) => bank.has(id)) : [];
      return true;
    } catch {
      store.set('session', undefined);
      return false;
    }
  }

  // ---------------------------------------------------------------- answers
  const isAnswered = (item) => {
    const a = item.answer;
    if (item.q.kind === 'choice') return a !== null;
    if (item.q.kind === 'multi') return a.size > 0;
    if (item.q.kind === 'order') return item.touched;
    return a.every((v) => v !== '');
  };

  const isCorrect = (item) => {
    const { q, answer: a } = item;
    if (q.kind === 'choice') return a === q.correct;
    if (q.kind === 'multi') return a.size === q.correct.length && q.correct.every((i) => a.has(i));
    if (q.kind === 'order') return a.every((v, i) => v === i);
    return item.prepared.labels.every((l, i) => a[i] === l.answer);
  };

  function answerText(item, mine) {
    const { q } = item;
    if (q.kind === 'choice') return mine ? (item.answer === null ? text.none : q.options[item.answer]) : q.options[q.correct];
    if (q.kind === 'multi') {
      const list = mine ? [...item.answer].sort() : q.correct;
      return list.length ? list.map((i) => q.options[i]).join('; ') : text.none;
    }
    if (q.kind === 'order') return (mine ? item.answer : q.items.map((_, i) => i)).map((i) => q.items[i]).join(' → ');
    return item.prepared.labels.map((l, i) => `${i + 1}: ${mine ? (item.answer[i] || text.none) : l.answer}`).join(', ');
  }

  // ---------------------------------------------------------------- views
  function renderStart() {
    session = null;
    body.replaceChildren(
      h('p', { class: 'as-intro' }, format(text.intro, { count: perSession })),
      h('ul', { class: 'as-topics' }, config.topics.map((t) => h('li', {}, t.label))),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn btn-primary', 'data-focus': 'start', onclick: () => startSession(pickFullSession(), false) }, text.start)),
    );
  }

  function renderQuestion(focusSelector) {
    const { items, index } = session;
    const item = items[index];
    const total = items.length;
    const answeredCount = items.filter(isAnswered).length;
    const isLast = index === total - 1;
    const allAnswered = answeredCount === total;

    const dots = h('div', { class: 'as-dots', role: 'group', 'aria-label': text.jump }, items.map((it, i) => h('button', {
      type: 'button',
      class: `as-dot ${isAnswered(it) ? 'is-answered' : ''} ${i === index ? 'is-current' : ''}`,
      'aria-current': i === index ? 'step' : null,
      'aria-label': `${i + 1}`,
      onclick: () => { session.index = i; renderQuestion('[data-focus="question"]'); },
    }, String(i + 1))));

    body.replaceChildren(
      h('div', { class: 'mc-top' },
        h('span', {}, format(text.progress, { current: index + 1, total })),
        h('span', { class: 'as-topic' }, topicLabel.get(item.q.topic))),
      h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': total, 'aria-valuenow': answeredCount },
        h('div', { class: 'progress-fill', style: `width: ${(answeredCount / total) * 100}%` })),
      dots,
      h('h2', { class: 'mc-question', tabindex: '-1', 'data-focus': 'question' }, item.q.question),
      renderInput(item),
      h('div', { class: 'mc-nav' },
        h('button', { type: 'button', class: 'btn btn-secondary', disabled: index === 0, onclick: () => go(-1) }, `← ${text.previous}`),
        isLast
          ? h('button', { type: 'button', class: 'btn btn-primary', disabled: !allAnswered, 'data-focus': 'next', onclick: submit }, text.submit)
          : h('button', { type: 'button', class: 'btn btn-primary', 'data-focus': 'next', onclick: () => go(1) }, `${text.next} →`)),
      h('p', { class: 'muted as-answered' }, format(text.answered, { count: answeredCount, total }),
        isLast && !allAnswered ? ` ${text.submitHint}` : ''),
    );
    if (focusSelector) body.querySelector(focusSelector)?.focus({ preventScroll: true });
    persist();
  }

  function changed(focusSelector) {
    renderQuestion(focusSelector);
  }

  function renderInput(item) {
    const { q } = item;
    if (q.kind === 'choice') {
      return h('div', { class: 'mc-options', role: 'radiogroup', 'aria-label': q.question }, q.options.map((option, i) => h('button', {
        type: 'button',
        role: 'radio',
        'aria-checked': String(item.answer === i),
        class: `mc-option ${item.answer === i ? 'is-selected' : ''}`,
        'data-focus': `opt-${i}`,
        onclick: () => { item.answer = i; changed(`[data-focus="opt-${i}"]`); },
      }, h('span', { class: 'mc-letter', 'aria-hidden': 'true' }, 'ABCDEF'[i]), h('span', { class: 'mc-text' }, option))));
    }
    if (q.kind === 'multi') {
      return h('div', {},
        h('p', { class: 'muted' }, text.multiHint),
        h('ul', { class: 'msel-list' }, q.options.map((option, i) => {
          const id = uniqueId('as');
          return h('li', { class: 'msel-row' }, h('label', { class: 'msel-label', for: id },
            h('input', {
              type: 'checkbox', id, class: 'msel-input', checked: item.answer.has(i), 'data-focus': `chk-${i}`,
              onchange: (e) => { if (e.target.checked) item.answer.add(i); else item.answer.delete(i); changed(`[data-focus="chk-${i}"]`); },
            }),
            h('span', {}, option)));
        })));
    }
    if (q.kind === 'order') {
      const move = (pos, delta) => {
        const next = pos + delta;
        [item.answer[pos], item.answer[next]] = [item.answer[next], item.answer[pos]];
        item.touched = true;
        changed(`[data-focus="${delta < 0 ? 'up' : 'down'}-${next}"]`);
      };
      return h('div', {},
        h('p', { class: 'muted' }, text.orderHint),
        h('ol', { class: 'as-order' }, item.answer.map((itemIndex, pos) => {
          const label = q.items[itemIndex];
          return h('li', { class: 'as-order-row' },
            h('span', { class: 'as-order-label' }, label),
            h('button', { type: 'button', class: 'btn btn-secondary as-move', disabled: pos === 0, 'aria-label': format(text.up, { item: label }), 'data-focus': `up-${pos}`, onclick: () => move(pos, -1) }, '▲'),
            h('button', { type: 'button', class: 'btn btn-secondary as-move', disabled: pos === item.answer.length - 1, 'aria-label': format(text.down, { item: label }), 'data-focus': `down-${pos}`, onclick: () => move(pos, 1) }, '▼'));
        })));
    }
    // label
    const { width, height, src, alt } = q.image;
    const picture = svg('svg', { class: 'as-label-svg', viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': alt ?? '' },
      svg('image', { href: new URL(src, baseUrl).href, x: 0, y: 0, width, height }),
      item.prepared.labels.map((l, i) => svg('g', { class: 'as-marker' },
        svg('line', { x1: l.marker.x, y1: l.marker.y, x2: l.anchor.x, y2: l.anchor.y }),
        svg('circle', { cx: l.anchor.x, cy: l.anchor.y, r: 4, class: 'as-anchor' }),
        svg('circle', { cx: l.marker.x, cy: l.marker.y, r: 17 }),
        svg('text', { x: l.marker.x, y: l.marker.y + 6, 'text-anchor': 'middle' }, String(i + 1)))));
    const selects = item.prepared.labels.map((l, i) => {
      const id = uniqueId('as');
      return h('div', { class: 'as-label-row' },
        h('label', { class: 'as-label-num', for: id }, String(i + 1)),
        h('select', {
          id, class: 'as-select', 'data-focus': `sel-${i}`,
          onchange: (e) => { item.answer[i] = e.target.value; changed(`[data-focus="sel-${i}"]`); },
        }, h('option', { value: '' }, text.choose), item.prepared.options.map((o) => h('option', { value: o, selected: item.answer[i] === o }, o))));
    });
    return h('div', { class: 'as-label' }, h('div', { class: 'as-label-figure' }, picture), h('div', { class: 'as-label-list' }, selects));
  }

  function go(delta) {
    session.index = Math.max(0, Math.min(session.items.length - 1, session.index + delta));
    renderQuestion('[data-focus="question"]');
  }

  function submit() {
    session.submitted = true;
    wrongIds = session.items.filter((it) => !isCorrect(it)).map((it) => it.q.id);
    renderResult();
    if (!session.retry) reportResult(body, session.items.length - wrongIds.length, session.items.length);
  }

  function renderResult() {
    const { items, retry } = session;
    const total = items.length;
    const right = items.filter(isCorrect).length;
    const percent = Math.round((right / total) * 100);
    const topicsSeen = config.topics.filter((t) => items.some((it) => it.q.topic === t.id));
    const weak = topicsSeen.filter((t) => items.some((it) => it.q.topic === t.id && !isCorrect(it)));
    const strong = topicsSeen.filter((t) => !weak.includes(t));
    const list = (topics) => (topics.length ? h('ul', {}, topics.map((t) => h('li', {}, t.label))) : h('p', {}, text.none));

    const backHref = (() => {
      if (!config.lessonLink?.href) return null;
      const url = new URL(config.lessonLink.href, location.href);
      const theme = new URLSearchParams(location.search).get('theme');
      if (theme) url.searchParams.set('theme', theme);
      return url.href;
    })();

    body.replaceChildren(
      h('div', { class: `result ${right === total ? 'is-success' : 'is-partial'}`, tabindex: '-1', 'data-focus': 'result' },
        h('h3', {}, retry ? text.retryTitle : text.resultTitle),
        h('p', { class: 'score' }, `${text.total}: ${right}/${total}`),
        h('dl', { class: 'as-stats' },
          h('div', {}, h('dt', {}, text.correctCount), h('dd', {}, String(right))),
          h('div', {}, h('dt', {}, text.wrongCount), h('dd', {}, String(total - right))),
          h('div', {}, h('dt', {}, text.percent), h('dd', {}, `${percent}%`)))),
      h('div', { class: 'as-areas' },
        h('div', { class: 'as-area is-strong' }, h('h3', {}, text.mastered), list(strong)),
        h('div', { class: 'as-area is-weak' }, h('h3', {}, text.toReview), list(weak))),
      h('div', { class: 'actions' },
        wrongIds.length ? h('button', { type: 'button', class: 'btn btn-primary', onclick: () => startSession([...wrongIds], true) }, text.retryWrong) : null,
        h('button', { type: 'button', class: 'btn btn-secondary', onclick: () => startSession(pickFullSession(), false) }, text.restart),
        backHref ? h('a', { class: 'btn btn-secondary', href: backHref }, config.lessonLink.label ?? text.back) : null),
      h('h3', { class: 'as-review-title' }, text.review),
      h('ol', { class: 'as-review' }, items.map((it) => {
        const ok = isCorrect(it);
        return h('li', { class: `as-review-item ${ok ? 'is-correct' : 'is-wrong'}` },
          h('p', { class: 'as-review-q' },
            h('span', { class: 'as-mark', 'aria-hidden': 'true' }, ok ? '✓' : '✗'),
            h('span', { class: 'visually-hidden' }, ok ? text.correct : text.wrong), ' ', it.q.question),
          h('p', {}, h('strong', {}, text.yourAnswer), ` ${answerText(it, true)}`),
          ok ? null : h('p', {}, h('strong', {}, text.rightAnswer), ` ${answerText(it, false)}`),
          it.q.explanation ? h('p', { class: 'muted' }, it.q.explanation) : null);
      })),
    );
    live.textContent = `${text.total}: ${right}/${total}, ${percent}%`;
    body.querySelector('[data-focus="result"]')?.focus({ preventScroll: true });
    persist();
  }

  if (!restore()) renderStart();
  else if (session.submitted) renderResult();
  else renderQuestion();
}
