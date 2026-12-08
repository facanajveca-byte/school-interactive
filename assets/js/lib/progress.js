// Progress kept in the browser (localStorage), shared by all exercises.
//
// Engines do not know where they are stored: after a check they call reportResult(element, score,
// total), which sends a bubbling "exercise-result" event. exercise.html catches it and records it
// for the exercise (per part, for exercises with several tabs). Engines that need to remember more
// (the final assessment keeps its session) get context.store from exercise.html.
//
// Everything is optional: if storage is blocked (private mode, a sandboxed embed) exercises still
// work, only nothing is remembered.
//
// Stored data: { version: 1, exercises: { "<exercise id>": {
//   visited: "<ISO time>", parts: <number of scored parts>,
//   results: { "<part>": { best: { score, total }, last: { score, total, at }, attempts } },
//   state: { … engine data … } } }, migrations: ["…"] }   // one-time id renames already applied

const BASE_KEY = 'school-interactive.progress';

// ?store=<name> keeps a separate copy (the tests use it, so they never touch real progress).
function storageKey() {
  const name = new URLSearchParams(location.search).get('store');
  return name && /^[a-z0-9-]+$/i.test(name) ? `${BASE_KEY}.${name}` : BASE_KEY;
}

// One-time renames of saved exercise ids. "swap-IST_10-IST_11" (2026-12): the lessons
// "Procvat evropskih država" (was IST_10) and "Pokrštavanje Slovena" (was IST_11) swapped numbers.
const MIGRATIONS = [{
  id: 'swap-IST_10-IST_11',
  rename: (id) => id.replace(/^grade-06\/history\/IST_1([01])\//, (_, d) => `grade-06/history/IST_1${d === '0' ? '1' : '0'}/`),
}];

function migrate(data) {
  const done = new Set(data.migrations ?? []);
  let changed = false;
  for (const m of MIGRATIONS) {
    if (done.has(m.id)) continue;
    data.exercises = Object.fromEntries(Object.entries(data.exercises).map(([id, entry]) => [m.rename(id), entry]));
    done.add(m.id);
    changed = true;
  }
  data.migrations = [...done];
  if (changed) saveProgress(data);
  return data;
}

export function loadProgress() {
  try {
    const data = JSON.parse(localStorage.getItem(storageKey()));
    if (data && data.version === 1 && data.exercises) return migrate(data);
  } catch { /* storage blocked or damaged: start empty */ }
  return { version: 1, exercises: {}, migrations: MIGRATIONS.map((m) => m.id) };
}

function saveProgress(data) {
  try {
    localStorage.setItem(storageKey(), JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function clearProgress() {
  try { localStorage.removeItem(storageKey()); } catch { /* nothing to clear */ }
}

function update(id, change) {
  const data = loadProgress();
  const entry = data.exercises[id] ?? { results: {}, state: {} };
  entry.results ??= {};
  entry.state ??= {};
  change(entry);
  data.exercises[id] = entry;
  return saveProgress(data);
}

/** Sent by engines after "Proveri" / at the end of a quiz (never for "Prikaži rešenje"). */
export function reportResult(element, score, total) {
  element?.dispatchEvent(new CustomEvent('exercise-result', { bubbles: true, detail: { score, total } }));
}

const ratio = (r) => (r && r.total ? r.score / r.total : -1);

/** The progress of one exercise, used by exercise.html. */
export function exerciseStore(id) {
  return {
    visit(parts) {
      update(id, (entry) => {
        entry.visited = new Date().toISOString();
        entry.parts = parts;
      });
    },
    record(part, score, total) {
      update(id, (entry) => {
        const previous = entry.results[part] ?? { attempts: 0 };
        const last = { score, total, at: new Date().toISOString() };
        entry.results[part] = {
          best: ratio(last) >= ratio(previous.best) ? { score, total } : previous.best,
          last,
          attempts: previous.attempts + 1,
        };
      });
    },
    get(key) {
      return loadProgress().exercises[id]?.state?.[key];
    },
    set(key, value) {
      update(id, (entry) => {
        if (value === undefined) delete entry.state[key];
        else entry.state[key] = value;
      });
    },
  };
}

// Engines whose checks report a score. A part of another type counts only if it has a question
// set (simulation "knowledgeCheck", interactive diagram "assessment") or a task (timeline "place").
const SCORED = new Set(['image-labeling', 'ordering', 'matching', 'venn-diagram', 'multiple-choice',
  'question-set', 'picture-quiz', 'multi-select', 'assessment', 'revision', 'recall', 'builder', 'period-timeline']);

const isScored = (part) => (SCORED.has(part.type) && !(part.type === 'builder' && part.story)) || Boolean(part.knowledgeCheck)
  || (part.type === 'interactive-diagram' && Boolean(part.assessment))
  || (part.type === 'timeline' && part.task === 'place');

/** Keys of the scored parts of an exercise config ("main", or "<mode id>.<part index>"). */
export function scoredParts(config) {
  if (config.type !== 'modes') return isScored(config) ? ['main'] : [];
  return config.modes.flatMap((mode) => mode.parts
    .map((part, i) => (isScored(part) ? `${mode.id}.${i}` : null))
    .filter(Boolean));
}

/**
 * Summary for lists: "new" (never opened), "started" (opened, not every check done) or "done"
 * (every scored part checked at least once; an exercise without checks is done when opened).
 * percent: average of the best results of the scored parts.
 */
export function summarize(entry) {
  if (!entry?.visited) return { status: 'new', done: 0, parts: 0, percent: null };
  const results = Object.values(entry.results ?? {});
  const parts = entry.parts ?? results.length;
  const done = Math.min(results.length, parts);
  const percent = results.length
    ? Math.round((results.reduce((sum, r) => sum + ratio(r.best), 0) / results.length) * 100)
    : null;
  return { status: done >= parts ? 'done' : 'started', done, parts, percent };
}
