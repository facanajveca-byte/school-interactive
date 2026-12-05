# school-interactive

Interactive school exercises (plain HTML, CSS, JavaScript and JSON), published with GitHub Pages
and embedded into Notion pages via `/embed`. No build step, no dependencies, no backend.

The repository and the site are **public**: never commit personal data.

Site: https://facanajveca-byte.github.io/school-interactive/

## Structure

```
index.html                      list of all exercises (from content/catalog.json)
exercise.html                   exercise player: exercise.html?id=<content path>
assets/css/main.css             shared styles (light/dark, responsive)
assets/js/exercise.js           loads the JSON and picks the engine by "type"
assets/js/engines/              reusable exercise engines (no subject-specific logic)
  image-labeling.js             numbered markers on an image + dropdowns
  multiple-choice.js            one-question-at-a-time quiz with explanations
assets/js/lib/                  small shared helpers
content/catalog.json            lessons and exercises shown on the index page
content/grade-06/biology/BIO_12/
  organs.json                   image-labeling exercise
  quiz.json                     multiple-choice exercise
  images/digestive-system.svg
```

## Exercise URL

`https://facanajveca-byte.github.io/school-interactive/exercise.html?id=grade-06/biology/BIO_12/quiz`

Optional `&theme=light` or `&theme=dark` forces a theme (default: follows the device).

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

`correct` is the zero-based index of the right option.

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

Every engine accepts a `text` object to override its default Serbian UI strings.

## Local preview

```
python3 -m http.server 8000
```

Then open http://localhost:8000/ (opening the files directly does not work because of `fetch`).
