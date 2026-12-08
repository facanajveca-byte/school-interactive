# school-interactive

Interactive school exercises (plain HTML, CSS, JavaScript and JSON), published with GitHub Pages
and opened in the browser (Notion only links to the index page). Exercises can still be embedded
with `/embed`. No build step, no dependencies, no backend.

The repository and the site are **public**: never commit personal data.

Site: https://facanajveca-byte.github.io/school-interactive/

## Structure

```
index.html                      "Sadržaj": all exercises by subject and lesson (from content/catalog.json),
                                plain links with progress badges; each exercise links back ("← Sve vežbe")
exercise.html                   exercise player: exercise.html?id=<content path>
progress.html                   "Moj napredak": saved state of every exercise (can be embedded in Notion)
assets/css/main.css             shared styles (light/dark, responsive)
assets/js/exercise.js           loads the JSON and picks the engine by "type"
assets/js/engines/              reusable exercise engines (no subject-specific logic)
  image-labeling.js             numbered markers on an image + dropdowns
  multiple-choice.js            one-question-at-a-time quiz with explanations
  ordering.js                   put cards in order (drag and drop, ▲▼ buttons, keyboard)
  matching.js                   connect items to categories (one-to-one or many-to-one)
  venn-diagram.js               place cards into exact regions of a 2- or 3-set Venn diagram
  simulation.js                 state buttons, auto play, speed, info panel, knowledge check
  interactive-diagram.js        boxes + colour-coded flows; explore views and assessment mode
  explorer.js                   "Učenje": click parts of an inline SVG drawing to read about them
  question-set.js               a few multiple choice questions checked together
  modes.js                      tabs such as Učenje / Vežbanje, each holding other exercise configs
  pathway.js                    follow a route step by step on an SVG (play, pause, next, previous)
  measurement.js                real-life experiment: timer, number inputs, × multiplier, bar chart
  picture-quiz.js               "Pronađi na slici": answer each question by clicking a part of an SVG
  conditions.js                 independent controls (e.g. temperature + activity) → drawing + Malo/Umereno/Mnogo
  multi-select.js               "Označi sve tačne tvrdnje": checkboxes, each statement explained
  assessment.js                 final check: question bank, session covers all topics, results after submit
  scenario.js                   situation → question → result, with a qualitative indicator
  revision.js                   "Veliko ponavljanje": oral revision of a lesson (any subject)
  timeline.js                   events by century: explore, or place events on their years
  recall.js                     answer without options (aloud or typed, checked leniently)
  builder.js                    fill a diagram from cards: cause-effect chains, branching, institutions
  cards.js                      cards that open on a tap: figures, artifacts, evidence
  picture-select.js             "Izaberi sva tačna mesta na slici": every right place, each pick explained
  configurator.js               build a drawing from options (e.g. a Romanesque church), checked per part
  period-timeline.js            periods to scale on one century scale (overlaps visible), cards placed on them
  checklist.js                  "Šta obavezno treba da znam": self-assessment, mastered only after two days
  registry.js                   map of "type" → engine module
assets/js/simulations/          renderers used by simulation.js
  breathing.js                  chest, lungs, ribs and diaphragm (inhale / exhale)
  svg-states.js                 generic: an SVG whose own CSS styles each state (data-state)
  heart-rate.js                 beating heart; each state has "bpm" (or [from, to] to change gradually)
assets/js/lib/                  shared helpers (DOM, theme, question set, inline SVG loader)
content/catalog.json            lessons and exercises shown on the index page
content/grade-06/biology/BIO_12/ organs, quiz, food-journey, teeth, salivary-glands,
                                swallowing, tongue, accessory-organs, blood-sugar, villi,
                                large-intestine, mechanical-chemical, ruminants, bird-digestion,
                                digestive-types, feeding-adaptations, detective
content/grade-06/biology/BIO_13/ respiratory-organs, air-path, animal-respiration,
                                breathing-simulation, gas-exchange, venn-diagram, quiz
content/grade-06/biology/BIO_14/ blood-composition, blood-vessels, heart-anatomy,
                                blood-circulation, animal-circulation, pulse-experiment
content/grade-06/history/IST_10/ timeline, historical-figures, cause-and-effect, slavic-scripts,
                                christianization-of-serbs, final-challenge
content/grade-06/history/IST_11/ rulers-states, who-am-i, timeline, cause-effect,
                                france-england, revision
content/grade-06/history/IST_12/ timeline, crusades-map, historical-figures, compare-crusades,
                                knightly-orders, cause-and-effect, final-challenge
content/grade-06/history/IST_14/ rise-of-towns, medieval-town, crafts-and-trade, society-and-life,
                                education-and-culture, romanesque-and-gothic, black-death, review
tests/                          in-browser end-to-end tests (open /tests/)
```

## Exercise URL

`https://facanajveca-byte.github.io/school-interactive/exercise.html?id=grade-06/biology/BIO_12/quiz`

Optional `&theme=light` or `&theme=dark` forces a theme (default: follows the device).
For a `modes` exercise, `&mode=<id>` opens that tab first (e.g. `&mode=practice`).

## Adding a new lesson

1. Create `content/<grade>/<subject>/<CODE>/` with one JSON file per exercise (copy an existing one).
2. Put images in its `images/` folder (paths in JSON are relative to the JSON file).
3. Add the lesson to `content/catalog.json`.
4. Commit and push; the exercise is live within a minute or two.

### `multiple-choice`

```json
{
  "type": "multiple-choice",
  "subtitle": "BIO_12 · …",
  "title": "…",
  "questions": [
    { "question": "…", "options": ["A", "B", "C"], "correct": 1, "explanation": "…" }
  ]
}
```

`correct` is the zero-based index of the right option. Optional: `"shuffle": true` (new question
order on every start), a picture per question `"image": { "src": "images/x.svg", "alt": "…" }`, and a
shared drawing `"figure": { "image", "alt", "state" }` with `"highlight": ["svg-id"]` per question
(`"size": "small"` for a small decorative picture).

More options (IST_11 "Ko sam ja?"):

- `"shuffleOptions": true` mixes the options of every question (the right one is followed).
- `"optionFeedback": ["", "why this option is wrong", …]` per question, aligned with `options`.
- `"learning": true` – a wrong option is crossed out and explained, the student tries again or
  presses "Prikaži odgovor"; the result shows the first-attempt score and the number mastered.
- `"hints": true` shows each question's `"hint"` behind a "Pomoć" button before answering.
- `"clues": ["…", "…", "…"]` on a question shows its clues one at a time ("Sledeći trag");
  the student may answer before the last one; after the answer all clues are shown.
- `"retryWrong": true` (always on in learning mode) adds "Ponovi greške": a round of the
  questions missed at the first attempt (not reported to the progress page).

### `image-labeling`

```json
{
  "type": "image-labeling",
  "title": "…",
  "image": { "src": "images/x.svg", "alt": "…", "width": 400, "height": 640 },
  "labels": [
    { "number": 1, "answer": "…", "marker": { "x": 30, "y": 100 }, "anchor": { "x": 200, "y": 100 } }
  ],
  "distractors": ["optional extra wrong answers"],
  "text": { "placeholder": "Izaberi organ", "allCorrect": "…", "someWrong": "…" }
}
```

Coordinates use the image's own `width`/`height` units. `marker` is where the numbered circle sits;
`anchor` (optional) is the point on the image the leader line points to.

Optional per label: `"explanation"` (shown under a wrong answer). `text.score` is a template,
e.g. `"{score}/{total} tačnih odgovora"`. `"showSolution": true` adds a "Prikaži rešenje" button.

`multiple-choice` also accepts `"results": [{ "minScore": 12, "message": "…" }, …]`
(first entry whose `minScore` is reached wins), and an optional drawing next to the questions:
`"figure": { "image": "images/circulation.svg", "alt": "…", "state": "neutral" }` with
`"highlight": ["svg-id"]` on each question to point at a part of it (`state` becomes
`data-state` on the drawing, e.g. a variant without colour hints).

### `ordering`

```json
{
  "type": "ordering",
  "items": [{ "id": "a", "label": "…", "image": "images/optional.svg" }],
  "correctOrder": ["a", "b", "c"],
  "shuffleOnStart": true,
  "feedback": "shown when the order is correct"
}
```

`"firstAttempt": true` reports only the first check and keeps showing it after corrections.

### `matching`

```json
{
  "type": "matching",
  "categories": [{ "id": "lungs", "label": "Pluća" }],
  "items": [{ "id": "birds", "label": "Ptice", "answer": "lungs", "explanation": "…", "icon": "optional emoji", "image": "optional" }],
  "shuffle": true
}
```

Several items may share one category (many-to-one). Wide screens: tap an item, then a category,
or drag the item onto a category; narrow screens: one dropdown per item. A progress bar counts the
links. Buttons: "Proveri odgovore", "Pokušaj ponovo" (keeps correct links, clears wrong ones),
"Prikaži rešenje" and "Započni ispočetka".

A category may have `"image"` (shown on its button, e.g. a coat of arms) and `"description"`.
`"firstAttempt": true` counts only the first check (reported to the progress page); later checks
show "Tačno iz prvog pokušaja", "Savladano", "Broj grešaka" and the items missed at first
(`text.toReviewHeading`, e.g. "Vladari koje treba ponoviti").
`"pick": 6` uses 6 random items each start ("Počni ispočetka" brings others) and only the
categories those items need – good for a "final challenge" drawn from a larger set of pairs.

### `venn-diagram`

```json
{
  "type": "venn-diagram",
  "sets": [{ "id": "human", "label": "Čovek", "color": "#5b8def" }],
  "items": [{ "id": "lungs", "label": "Pluća", "sets": ["human", "frog"], "explanation": "…" }],
  "summary": { "columns": ["…"], "rows": [["…"]] }
}
```

`sets` has 2 or 3 entries. An item is correct only in the exact region of its `sets`
(`[]` = outside all circles). `summary` (optional table) appears after a correct answer.

### `simulation`

```json
{
  "type": "simulation",
  "renderer": "breathing",
  "states": [{ "id": "inhale", "label": "Udisaj", "description": "…", "values": { "air": "Ulazi" } }],
  "infoFields": [{ "id": "air", "label": "Vazduh" }],
  "speeds": [{ "id": "normal", "label": "Normalno", "duration": 1700 }],
  "rendererOptions": {},
  "knowledgeCheck": { "title": "…", "questions": [{ "question": "…", "options": ["…"], "correct": 0 }] }
}
```

Optional `"controls": ["next", "restart"]` adds "Sledeći korak" and "Ponovi" buttons.
`"autoControls": false` hides "Automatski" / "Zaustavi" (when the states are choices, not a cycle).

`"renderer": "svg-states"` needs no code: `"rendererOptions": { "image": "images/heart.svg", "alt": "…" }`.
The SVG is inlined and its root gets `data-state="<state id>"`; CSS inside the SVG decides how each
state looks (e.g. `svg[data-state="atria"] .atrium { transform: scale(.84) }`).

Any other new simulation needs a renderer in `assets/js/simulations/` (it exports
`createRenderer(container, { states, initialState, options })` returning `setState(id, { duration })`
and `stop()`) and one line in the `RENDERERS` map in `engines/simulation.js`.

### `interactive-diagram`

```json
{
  "type": "interactive-diagram",
  "width": 600, "height": 630,
  "nodes": [{ "id": "blood", "label": "Krv", "x": 40, "y": 250, "w": 520, "h": 130, "image": "images/blood.svg" }],
  "flows": [{ "id": "o2", "from": "alveoli", "to": "blood", "x": 250, "label": "O₂", "color": "#2f6fdf" }],
  "views": [{ "id": "oxygen", "label": "Prati kiseonik", "nodes": ["…"], "flows": ["o2"], "animate": ["o2"], "explanation": "…" }],
  "assessment": { "questions": [{ "question": "…", "options": ["…"], "correct": 0 }] }
}
```

Flows are vertical arrows between boxes. In assessment mode directions are hidden until the answers
are checked.

### `explorer`

```json
{
  "type": "explorer",
  "scenes": [{
    "id": "tube", "label": "only shown when there are several scenes",
    "image": "images/blood-composition.svg", "alt": "…", "intro": "text before anything is selected",
    "state": "optional → data-state on the drawing, e.g. \"labeled\" to show its labels",
    "data": { "step": "outside" },
    "hotspots": [{ "id": "plasma", "target": ["plasma", "plasma-label"], "title": "Krvna plazma",
                   "text": ["paragraph", "paragraph"], "facts": [{ "label": "Komore", "value": "2" }] }]
  }],
  "cards": [{ "title": "Limfa", "text": "…", "list": ["…"], "tone": "info" }]
}
```

`target` names element ids inside the SVG. The drawing is inlined (ids are prefixed so several
drawings can share a page; scripts and event attributes are removed), so CSS inside a drawing
must select parts by class, never by `#id`. Every hotspot also gets a
button, so nothing depends on clicking the picture. A scene's `data` becomes data-* attributes on the
drawing (a shared drawing can show one stage). When an element belongs to several hotspots
(a skin layer and its cells), clicking it picks the most specific one (the hotspot with fewest targets). `"wide": true` puts a wide drawing above the buttons.

A map with routes: `"layers": [{ "id", "label", "target", "color", "dash": true, "on": true, "text" }]`
in a scene gives toggle buttons above the drawing; a layer's parts are hidden while it is off and
switching it on shows its `text`. A hotspot with `"layer"` exists only while that layer is on, and
`"byLayer": { "<layer id>": "…" }` adds a paragraph for every layer that is on. `"views": [{ "id",
"label", "viewBox" }]` adds buttons that zoom to a part of the drawing (readable on a phone).

### `pathway`

```json
{
  "type": "pathway",
  "image": "images/circulation.svg", "alt": "…", "initialRoute": "both", "interval": 4000,
  "state": "optional data-state", "restartButton": true, "wide": false,
  "legend": [{ "symbol": "▲", "color": "#f08a24", "label": "otpadne materije" }],
  "routes": [
    { "id": "small", "label": "Prikaži mali krvotok", "intro": "…",
      "steps": [{ "id": "rv", "target": "rv", "title": "Desna komora", "text": "…" }] },
    { "id": "both", "label": "Prikaži oba krvotoka", "combine": ["small", "large"] }
  ]
}
```

The drawing's root gets `data-route="<route id>"` (its own CSS can fade the other route) and the
current step's `target` elements are highlighted; it also gets `data-step="<step id>"` (e.g. the
bladder fills). SMIL animations run until "Pauziraj". `restartButton` adds "Vrati na početak".
`wide` puts a wide drawing above the controls; `legend` is an HTML legend under the drawing
(readable on phones, unlike small text inside the SVG).

### `picture-quiz`

```json
{
  "type": "picture-quiz",
  "image": "images/urinary-system.svg", "alt": "…", "state": "optional", "viewBox": "optional crop",
  "hotspots": [{ "id": "kidneys", "target": "kidneys", "label": "bubrezi" }],
  "questions": [{ "question": "Pronađi organe u kojima nastaje mokraća.", "answer": "kidneys",
                  "accept": ["other ids"], "explanation": "…", "hint": "shown after a wrong pick" }],
  "shuffle": true, "keepFound": false, "stepOnCorrect": false
}
```

A wrong pick says what was picked plus the hint, and the student tries again. The score counts only
first-try answers; "Prikaži rešenje" is never counted as correct. Parts are keyboard buttons with
neutral names ("Deo slike 3"). `keepFound` keeps found parts marked (following a path), and
`stepOnCorrect` sets `data-step="<answer>"` on the drawing after each correct answer.

### `measurement`

```json
{
  "type": "measurement",
  "steps": ["instruction", "…"],
  "notes": [{ "title": "Važno", "text": "…", "tone": "info" }],
  "timer": { "seconds": 15, "prepare": 3 },
  "multiplier": 4, "min": 1, "max": 80,
  "situations": [{ "id": "rest", "label": "U mirovanju", "short": "Mirovanje", "note": "optional" }],
  "text": { "result": "Puls: {count} × {multiplier} = {value} otkucaja u minuti" }
}
```

Results are only shown and compared in a bar chart, never judged.

### `conditions`

```json
{
  "type": "conditions",
  "image": "images/sweating.svg", "alt": "…",
  "controls": [{ "id": "temp", "label": "Temperatura okoline", "initial": "mild",
                 "options": [{ "id": "cold", "label": "Hladno", "level": 0 }] }],
  "indicators": [{ "id": "sweat", "label": "Količina znoja", "from": ["temp", "activity"],
                   "scale": [{ "upTo": 1, "label": "Malo" }, { "upTo": 3, "label": "Umereno" }, { "label": "Mnogo" }] }],
  "explain": { "indicator": "sweat", "texts": ["level 0", "level 1", "level 2"] },
  "note": "always shown"
}
```

An indicator sums the levels of the chosen options and picks the first scale step with
`sum <= upTo`. The drawing gets `data-<control>="<option id>"` and `data-<indicator>="<level>"`.
Only qualitative words are shown, never invented measurements.

### `multi-select`

```json
{
  "type": "multi-select",
  "question": "Označi sve tačne tvrdnje.",
  "statements": [{ "text": "…", "correct": true, "explanation": "…" }]
}
```

After "Proveri odgovor" every wrong tick and every missed correct statement is explained.
"Pokušaj ponovo" keeps the ticks; the first check is shown as "Iz prvog pokušaja"; "Prikaži
rešenje" is not counted as correct.

### `assessment`

Final check of a lesson: a question bank, a random session that covers every topic, results
only after submitting.

```json
{
  "type": "assessment",
  "perSession": 15,
  "required": ["urine-order", "skin-label"],
  "lessonLink": { "href": "index.html#BIO_15", "label": "Vrati se na lekciju" },
  "topics": [{ "id": "skin", "label": "Građa kože" }],
  "questions": [
    { "id": "…", "topic": "skin", "kind": "choice", "question": "…", "options": ["…"], "correct": 1, "explanation": "…" },
    { "id": "…", "topic": "…", "kind": "multi", "question": "…", "options": ["…"], "correct": [0, 2], "explanation": "…" },
    { "id": "…", "topic": "…", "kind": "order", "question": "…", "items": ["first", "second", "…"], "explanation": "…" },
    { "id": "…", "topic": "…", "kind": "label", "question": "…",
      "image": { "src": "images/skin.svg", "alt": "…", "width": 720, "height": 470 },
      "pick": 6, "mustInclude": ["Pokožica"],
      "labels": [{ "answer": "Dlaka", "marker": { "x": 24, "y": 30 }, "anchor": { "x": 214, "y": 33 } }],
      "explanation": "…" }
  ]
  // a "choice" question may also have "image": { "src", "alt" }, shown above the options
}
```

A session takes the `required` questions, then one question for every topic not yet covered,
then fills up to `perSession`, in random order. `order` items always start shuffled (never
already right) and count as answered only after a move; `label` shows `pick` numbered markers
(always including `mustInclude`) with a dropdown each. No right/wrong is shown before
"Predaj proveru", which is enabled when every question is answered. The result shows the
score, correct/wrong counts, percent, "Oblasti koje si savladala" / "Oblasti koje treba
ponoviti" (by topic) and a review with explanations. "Ponovi pogrešne odgovore" starts a
session of only the wrong questions; `lessonLink` gets the current `theme` added.

More (IST_10 "Završni izazov"):

- `"kind": "text"` – a typed answer, checked leniently like `recall` (`answer`, `accept`).
- `"kind": "match"` – `"pairs": [{ "left", "right" }]`, a dropdown of the right-hand values per
  left item (a value may repeat, e.g. "Glagoljica" for two features).
- `"shuffleOptions": true` mixes choice/multi options per session (`"keepOrder": true` on a
  question keeps it, e.g. Tačno / Netačno).
- `"allowUnanswered": true` – the check can be handed in with empty answers; the result counts
  them ("Bez odgovora") and they come back in the repeat session.
- `"results": [{ "min": 90, "message": "…" }]` – message by percentage (highest `min` reached);
  with it the result also shows a table per topic and the list of questions to repeat.

### `scenario`

A situation changes a drawing and a qualitative indicator, then a question asks what happens
next; only the correct answer plays the result (BIO_12 insulin and glucagon).

```json
{
  "type": "scenario",
  "image": "images/blood-sugar.svg", "alt": "…",
  "indicator": { "label": "Nivo šećera u krvi", "levels": ["Nizak", "Uobičajen", "Povišen"] },
  "start": { "state": "start", "level": 1, "text": "…" },
  "scenarios": [{
    "id": "meal", "button": "Pojeo/la si obrok", "state": "meal", "level": 2, "text": "…",
    "question": "Koji hormon …?",
    "options": [{ "label": "Insulin", "correct": true }, { "label": "Glukagon", "feedback": "…" }],
    "result": { "state": "insulin", "level": 1, "text": "…" }
  }],
  "cards": [{ "title": "Zapamti", "list": ["INSULIN ↓ šećer u krvi"], "tone": "info" }]
}
```

The drawing gets `data-state` and `data-level`; its own CSS shows each state. A wrong option is
disabled and explained; the situation stays until the right one is chosen. Not scored.

### `revision`

"Veliko ponavljanje": oral revision of a whole lesson, for any subject. Only the data changes
from lesson to lesson; the engine has no lesson content in it.

```json
{
  "type": "revision",
  "title": "Vežba 6 – Veliko ponavljanje",
  "lessonLink": { "href": "index.html#IST_11", "label": "Vrati se na lekciju" },
  "topics": [{ "id": "france", "title": "Francuska" }],
  "questions": [{
    "id": "10.8", "topicId": "france",
    "question": "Po čemu je značajan Filip IV Lepi?",
    "answer": "Sazvao je Skupštinu državnih staleža 1302. godine.",
    "keyPoints": ["Skupština državnih staleža", "1302."],
    "keywords": ["…"], "hint": "…",
    "table": { "columns": ["Vladar", "Država"], "rows": [["Oton I", "Sveto rimsko carstvo"]] }
  }]
}
```

`answer` is plain text: a blank line starts a paragraph, lines starting with `- ` form a list.
`keywords`, `hint` and `table` are optional. Each question is rated by a person, never by
keyword matching: known, uncertain, needs_review (or still unanswered); a rating can be changed.

Views (`&mode=` opens one): `self` (reveal, then Znam odgovor / Nisam sigurna / Moram da
ponovim), `parent` (answer and key facts revealed separately; Potpuno tačno / Delimično tačno /
Netačno), `quick` (shuffled flashcards), `review` (queue of uncertain and wrong questions; a
known answer leaves it, repeated misses suggest re-reading the lesson part) and `report`
(counts per topic, list to repeat, "Kopiraj pitanja za ponavljanje", reset with confirmation).
Topic and status filters and random order apply to the first three. Ratings are saved per
exercise (per tab part inside `modes`); without storage they last while the page is open.
Opening the report records "known / total" for the progress page.

`"write": true` (self view): the student first writes her own answer (or ticks "Odgovorila sam
naglas"); only then the model answer opens beside it, with the key points as a checklist to
compare. Nothing is graded by text.

`"views": ["parent", "review", "report"]` offers only those views (the first opens; one view
hides the switcher). `"points": { "known": 2, "uncertain": 1, "needs_review": 0 }` adds a
self-assessed score to the report, clearly marked as not checked automatically – used for the
oral examination ("Odgovorila sam potpuno tačno / delimično tačno / Nisam znala odgovor").

### `timeline`

Events from a period, one under the other and grouped by century (no sideways scrolling on a
phone). Evenly spaced, not to scale – say so in `sequenceNote`.

```json
{
  "type": "timeline", "task": "place",
  "sequenceNote": "Događaji su poređani hronološki – razmak ne odgovara broju godina.",
  "accents": [{ "id": "france", "label": "Francuska" }],
  "spans": [{ "from": 1337, "to": 1453, "label": "Stogodišnji rat (1337–1453)" }],
  "events": [{ "id": "e1214", "year": 1214, "label": "Bitka kod Buvina", "accent": "france", "note": "…", "extra": false }],
  "levels": [{ "id": "basic", "label": "Osnovne godine", "events": ["e1214", "…"] }]
}
```

`task: "explore"` shows every event (learning; `extra: true` marks additional material).
`task: "place"` shows only the years: tap an event card, then a year (or drag it); "Proveri
odgovor", "Ponovi greške" (wrong cards go back), "Prikaži odgovor", "Počni ispočetka". Only the
first check counts. Accents (max 6) are coloured by position and always named in a legend.

An event may be a period: `"yearLabel": "Druga polovina IX veka", "approx": true` (sorted by
`year`, marked "približno", wider year column). `"key": true` marks a date to remember (★),
`"person"` names the figure, `"more"` opens with "Saznaj više" (explore). The place result also
shows the first-attempt percentage.

`"endYear": 1099` marks an event that lasts several years ("1096–1099.", hatched card, "traje
više godina"); `"icon": "images/…svg"` puts a small picture beside an event (explore). A span may
name an accent (`"accent": "first"`): its label and bar take that colour, so several wars can be
told apart.

### `recall`

"Bez ponuđenih odgovora": a question without options, answered aloud or typed. Typed answers are
checked leniently (capital letters, missing č ć š ž đ, extra words, one wrong letter in a longer
name) against `answer` and `accept`; "Prikaži odgovor" reveals it and the student rates herself.

```json
{ "type": "recall", "shuffle": true,
  "questions": [{ "question": "…", "answer": "Fridrih I Barbarosa", "accept": ["Fridrih Barbarosa", "Barbarosa"], "explanation": "…" }] }
```

`"input": false` – no typing: the student answers aloud, opens the answer and rates herself
(for questions that need an explanation, not a name).

### `builder`

A diagram with empty places, filled with cards from a shuffled pool: tap a card, then a place
(or drag it); tapping a placed card sends it back. Distractor cards are allowed. "Proveri
odgovor" marks every place (a wrong card shows `wrongNotes[card]`, or the right card in a chain);
"Ponovi greške" sends only the wrong cards back; "Prikaži odgovor"; "Počni ispočetka". Only the
first check is reported. `explanation` appears once everything is right or the answer is shown.

Cause → event → consequence chain (`kind` gives the coloured label Uzrok / Događaj / Posledica):

```json
{ "type": "builder", "layout": "chain",
  "nodes": [
    { "id": "n0", "kind": "cause", "label": "Prestanak velikih upada u Evropu" },
    { "id": "n1", "kind": "event", "label": "Putevi postaju bezbedniji", "blank": true },
    { "id": "n2", "kind": "consequence", "label": "Razvoj trgovine, privrede i gradova", "blank": true }
  ],
  "distractors": ["Put u Kanosu"], "explanation": "…" }
```

Boxes with places (`size`); any card from `accepts` fits any place of its box. With a `center`
node, boxes without `side` branch below it; boxes with `side: "left"/"right"` stand on both sides
of it (on a phone everything is one column, centre first):

```json
{ "type": "builder", "layout": "groups",
  "center": { "kind": "event", "label": "Knez Vladimir prima hrišćanstvo 988." },
  "groups": [{ "id": "cons", "title": "Posledice", "size": 4, "accepts": ["Jačanje države", "…"] }],
  "distractors": ["Osvajanje Engleske"],
  "wrongNotes": { "Osvajanje Engleske": "Englesku je 1066. osvojio Vilijem Osvajač." } }
```

Without `center` the boxes stand side by side – e.g. the two houses of a parliament.

In a chain, `{ "branches": [[node, …], [node, …]] }` puts two causes side by side (both lead to the
next node), and `"prompt": "Rastislav je želeo da smanji uticaj ___."` shows a sentence above a
blank. `"story": true` (no blanks) reveals the chain step by step – "Sledeći korak", "Prikaži
celu priču", each node's `note` – and is not scored.

`"layout": "table"` is a comparison table: `"corner"`, `"columns"`, `"rows": [{ "label", "cells"
}]` and `"hide": 6`. Every start ("Počni ponovo") empties other random cells (at least one per
row); their texts become the cards. Cell texts must be unique. On a phone the rows stack.

### `picture-select`

Several places on a drawing, some right and some not ("Izaberi mesta pogodna za grad"). Every pick
is explained at once and stays marked (✓ / ✗ on the button, colour on the drawing); the task ends
when every right place is found. Score = right places − wrong picks (at least 0), reported once.
Every place also has a button. "Prikaži rešenje" (not counted) and "Započni ponovo".

```json
{ "type": "picture-select", "image": "images/landscape.svg", "question": "…",
  "places": [{ "id": "river", "target": "p-river", "label": "Obala plovne reke", "correct": true, "explanation": "…" }],
  "doneState": "optional data-state once all are found", "summary": "shown at the end" }
```

### `configurator`

Build a drawing by choosing one option per feature for a goal ("Izgradi romaničku crkvu"). The
drawing gets `data-<feature>="<option>"` and its own CSS shows the parts. "Proveri odgovor" marks
every feature; a wrong one shows its `why` and the feature's `need` for the goal, and only that
feature has to change – nothing is reset. Each goal's first check counts; the result (sum over all
goals) is reported once every goal has been checked. On a phone the drawing stays on top.

```json
{ "type": "configurator", "image": "images/cathedral-builder.svg",
  "goals": [{ "id": "romanesque", "label": "Izgradi romaničku crkvu", "style": "romanesque", "success": "…" }],
  "features": [{ "id": "arch", "label": "Oblik lukova", "need": { "romanesque": "…" },
                 "options": [{ "id": "round", "label": "Zaobljeni lukovi", "style": "romanesque", "why": "…" }]}],
  "initial": { "arch": "round" } }
```

### `period-timeline`

Periods drawn to scale as bars on one century scale, each on its own row, so overlapping periods
(Romanesque X–XII vek and the first universities) are visibly overlapping. One highlighted year
(`marker`) is a line through every row. Cards are placed on the periods by tapping (card, then
period) or dragging. "Proveri odgovor" marks and explains every period; "Ponovi greške", "Prikaži
rešenje", "Započni ponovo". Only the first check is reported.

```json
{ "type": "period-timeline", "from": 900, "to": 1500,
  "marker": { "year": 1348, "label": "1348.", "note": "…" },
  "accents": [{ "id": "arch", "label": "Arhitektura" }],
  "periods": [{ "id": "romanesque", "from": 900, "to": 1200, "label": "X–XII vek", "card": "Razvoj romanike",
                "accent": "arch", "explanation": "…" }],
  "summary": "shown once everything is in place" }
```

### `checklist`

"Šta obavezno treba da znam": the core concepts by category, for self-assessment. Each item has an
optional reminder (`answer`) and where it is taught (`where`). Ne znam još / Nisam sigurna / Znam;
nothing is judged automatically and one "Znam" is not enough: an item is "Savladano" only after
"Znam" on `confirmations` (default 2) different days. Ratings are saved; it reports no score.

```json
{ "type": "checklist", "confirmations": 2,
  "categories": [{ "id": "towns", "label": "Gradovi i privreda" }],
  "items": [{ "id": "K01", "category": "towns", "text": "Šta je gradski trg.", "answer": "…", "where": "Vežba 2 – …" }] }
```

### `cards`

Cards that open on a tap (figures, artifacts, evidence): `title`, `subtitle`, `icon`, `facts`,
`memo` ("Zapamti:"), and an optional `reveal: { label, text, tag }` behind a button (e.g. what a
historian concludes). "Otvori sve kartice"; counts the cards seen. Learning only.

```json
{ "type": "cards", "cards": [{ "id": "rastislav", "title": "Knez Rastislav", "subtitle": "Vladar Velikomoravske kneževine",
  "icon": "images/icon-prince.svg", "facts": ["…"], "memo": "…" }] }
```

### `question-set`

```json
{ "type": "question-set", "title": "…", "questions": [{ "question": "…", "options": ["…"], "correct": 1, "explanation": "…" }] }
```

### `modes`

```json
{
  "type": "modes",
  "title": "Vežba 1 – Sastav krvi",
  "modes": [
    { "id": "learn", "label": "Učenje", "intro": "optional", "parts": [{ "type": "explorer", "…": "…" }] },
    { "id": "practice", "label": "Vežbanje", "parts": [{ "type": "matching", "…": "…" }, { "type": "ordering", "…": "…" }] }
  ]
}
```

Each part is a complete config of another type (without `subtitle`); its `title` becomes a
sub-heading. A tab is built the first time it is opened and keeps its state when switching.
Every part saves its own state (`<mode id>.<part index>/<key>`), so e.g. two `assessment` parts
in one exercise keep separate sessions.

Every engine accepts a `text` object to override its default Serbian UI strings.

## Progress (saved in the browser)

`assets/js/lib/progress.js` keeps progress in `localStorage` (key `school-interactive.progress`),
shared by all exercises; no server, nothing leaves the device.

- Opening an exercise marks it as started. Every scored check is saved per part (a tab part of a
  `modes` exercise is `<mode id>.<index>`): best result, last result with date, attempts.
  "Prikaži rešenje" is never saved as a result.
- Engines only call `reportResult(element, score, total)`; `exercise.js` records it. An engine that
  needs more gets `context.store` (`get(key)` / `set(key, value)`): the `assessment` engine saves its
  session after every answer, so a reload continues the same questions (or shows the result).
  Only full sessions are saved as results, not "Ponovi pogrešne odgovore".
- An exercise is "Urađeno" when every scored part has been checked at least once (an exercise
  without checks: when opened). The index page and `progress.html` show the state per exercise
  and "Urađeno x/y vežbi" per lesson; `progress.html` can clear everything.
- Storage is per browser and per place: an exercise embedded in Notion and the same exercise
  opened directly on the site keep separate progress. To see the progress from Notion, embed
  `progress.html` in Notion as well. If storage is blocked, exercises still work without saving.
- `?store=<name>` uses a separate copy (the tests use `store=test`).

## Tests

Open `/tests/` (locally or on GitHub Pages). Each test loads an exercise in a frame and drives it
like a user; the page title ends with `PASS n/n` or `FAIL …`. Headless run:

```
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new \
  --virtual-time-budget=120000 --dump-dom http://localhost:8000/tests/ | grep -o '<title>[^<]*'
```

## Local preview

```
python3 -m http.server 8000
```

Then open http://localhost:8000/ (opening the files directly does not work because of `fetch`).

## Credits

Coastlines in `content/grade-06/history/IST_14/images/universities-map.svg` and `silk-road.svg` also come from
Natural Earth (public domain).

Coastlines and rivers in `content/grade-06/history/IST_12/images/crusades-map.svg` come from
Natural Earth (public domain); the routes are representative and the borders approximate.

Letter shapes in `content/grade-06/history/IST_10/images/scripts.svg` and `sample-*.svg`
are glyph outlines taken from fonts, not photographs of manuscripts:
Glagolitic from Noto Sans Glagolitic (SIL Open Font License 1.1),
Cyrillic from PT Serif (ParaType Free Font License).
