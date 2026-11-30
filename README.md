# Mapping Curiosity

**A sphere heard only by ear that lets us watch people learn a space.**

Participants turn a sphere and click its cells to hear them. Every cell plays a fragment of its nearest landmark's melody, so the surface is a sound topology; a jingle names the "keys" to find. Every turn and click is recorded, and choice models from a random walk to a cognitive map are fitted to each click to watch a strategy form.

This repository is a **perspective**, not a finished result: a working game, a stage designer, a session viewer, an analysis pipeline, a sample dataset and a short paper about why it's interesting. It's laid out so you can hand it to an AI coding agent and keep building. Start with [`AGENTS.md`](AGENTS.md).

- **Participant link:** https://corellialab.github.io/mapping_curiosity/ (please don't send participants anywhere else)
- **Project page:** https://corellialab.github.io/mapping_curiosity/perspective/
- **Paper:** [`paper/mapping_curiosity-perspective.pdf`](paper/mapping_curiosity-perspective.pdf) (LaTeX source in `paper/`)
- **Video:** [`media/mapping_curiosity.mp4`](media/mapping_curiosity.mp4), with section GIFs in `media/gifs/`

The original prototype lives at [vs65497/vs65497.github.io](https://github.com/vs65497/vs65497.github.io) and is kept only as a reference.

## Running it

```sh
npm install
npm run dev      # http://localhost:5173  (add ?debug to see cell ids)
npm test         # unit tests for the world, rotation and picking
npm run build    # type check + production build into dist/
npm run stages   # regenerate stages/*.json from the tier table
npm run fixtures # refresh the Python parity fixtures after changing the world or sound field
```

Useful URLs while developing:

- No parameters: the participant flow (start screen, the participant's five
  assigned stages, end screen). `?pid=P012` pre-fills the id.
- `?stage=t3-b` or `?stages=t1,t4-a` skips the start screen and plays those stages.
- `?debug` shows the hovered cell and its sound; `?debug=field` also paints the
  sound field (keys in red, each landmark's territory in its own tint).
- `?cursor` draws a visible cursor, for screen recordings.
- Space plays the stage's clue.

Pushing to `main` deploys to GitHub Pages.

## Layout

| Path | What lives there |
| --- | --- |
| `src/world/` | Cube-sphere cells, neighbours, distances. No browser code. |
| `src/audio/` | Web Audio synth, motif library, the sound field, playback. |
| `src/stages/` | Stage file schema, tier table, seeded generator, clue builder, participant assignment. |
| `stages/` | The stage pool as JSON: `t1` (tutorial) and `t2-a` ... `t5-c`. |
| `src/game/` | Rotation controls, picking, the Three.js sphere view, stage rules, game events. |
| `src/record/` | Session file format, 30 Hz recorder, download and in-browser backup. |
| `src/metrics/` | Per-stage metrics: time, clicks, path length vs ideal, efficiency, toward-rate. |
| `src/viewer/` | Researcher page (`viewer.html`): learning curve, replay on the unfolded cube, CSV export. |
| `src/designer/` | Stage designer (`designer.html`): place landmarks, compose motifs, set rules, playtest, export. |
| `src/hud/` | Pixel-art key slots, clue replay button, progress dots. |
| `src/play/` | The participant page. |
| `src/film/` | Scripted scenes for the project video (`film.html`, not part of the study), rendered by `experiments/film.mjs`. |
| `tests/` | Vitest unit tests. |
| `analysis/` | Python: metrics, choice-model fits (random walk → sound map), figures. See `analysis/README.md`. |
| `public/sample/` | Ten simulated sessions recorded by the game's auto-player (not real people). |
| `experiments/` | Scripts behind every number and figure in the paper, the screenshots and the video. |
| `paper/` | The perspective paper, `refs.bib` and a deterministic reference checker. |
| `site/` | The project page, deployed at `/perspective/`. |
| `media/` | Video, poster frame and section GIFs. |
| `AGENTS.md` | Brief for AI agents (and humans): rules, house rules, open questions, first tasks. |
| `HOW_TO_REVIEW.md` | Optional guide for reviewing the repo. |

## How a stage sounds

Each stage places a few landmarks on the sphere. Each landmark has a motif (2 to 4
notes). Keys are the landmarks named by the clue; signposts are the others.

- A landmark cell plays its whole motif.
- Every other cell plays the first few notes of its nearest landmark's motif:
  fewer, quieter and duller with distance. With `"reach": "all"` (every stage in
  the pool) this covers the whole sphere, so the surface is one continuous sound
  topology. A number instead limits the sound to that many hops.
- A few **quiet cells** (`field.quiet`) play only a soft low tone that gives no
  direction. They are rare on purpose (2 to 4 per stage), so a participant can
  use them as anchors.

The sphere is also painted in coloured patches, chosen from the stage's
`visualSeed` and unrelated to the sound, so participants can tell one side from
another without the colours giving keys away.

The clue at the start of each stage is exactly what to find: every key's
motif, in full, as it sounds on the sphere, in clue order. All tiers use this
`literal` clue. Difficulty grows with more keys, more signposts (motifs that
are not in the clue) and, from tier 4, a required order. The designer still
offers two harder clue levels for experiments: `revoiced` (same notes, neutral
instrument) and `partial` (only the first notes of each motif).

## Data

There is no server yet. The site is static, and data stays with whoever ran the
session:

1. At the end of a run the page downloads `session-<participant>-<time>.json`.
   The "Save data" button on the end screen downloads it again.
2. A copy is kept in that browser (saved after every stage too), so a crashed or
   closed tab loses little. `viewer.html` lists these copies.
3. Collect the files into a folder, open any of them in `viewer.html` to replay
   each stage and export metrics as CSV, and run `analysis/` on the folder for
   model fits and figures.

**Sample data.** `public/sample/` holds ten simulated sessions, recorded by the
real game with its auto-player standing in for participants whose skill grows
from stage to stage. They are not real people. Click "Sample data" in the viewer
to see a cohort summary and replay any of them, or run the analysis on them:
`python -m mapping_curiosity report '../public/sample/S*.json' --out report/`.
Remake them with `scripts/make-sample.mjs` (instructions at its top).

A session file holds the stage files it used, a 30 Hz sample table
(`t, stage, qx, qy, qz, qw, sx, sy, px, py, pz, cell, keys`) and an event list
(stage start/end, clue plays, every click and what it did). Metrics are computed
from the file afterwards, so they can be redefined without new data.

## Designing stages

Open `designer.html`. Pick a stage from the pool, a saved draft, a JSON file, or
start blank or from the generator. Then:

1. Click a cell on the sphere or the map, and add a key or a signpost there.
2. Choose each landmark's motif, or compose a new one ("C5 E5 G5") and add it.
3. Set the rules: sound reach, clue type, whether keys must be found in order.
   Use the arrows in the landmark list to change the clue order.
4. Put the start view somewhere outside the keys' sound.
5. Playtest (opens the game with just this stage), then Download JSON.

To use a stage in the experiment, commit its JSON to `stages/` with a pool id:
`t<tier>-<letter>`, for example `t3-d.json` with `"id": "t3-d"` and `"tier": 3`. Every
file named that way joins its tier's pool and participants are spread across them.
Files with other names load (for `?stage=`) but are never assigned. `npm run stages`
only rewrites the ids generated from `src/stages/tiers.ts` (`t1`, `t2-a` ... `t5-c`).

## Future direction: a server

If the pilots go well, the next step is a small backend so sessions arrive
without anyone emailing files. The session file format would not change. The
cheapest options, in order of effort:

- **Google Apps Script web app** writing each uploaded session into a Drive
  folder the lab owns. No hosting, and the files land where the analysis can
  read them.
- **Supabase** (Postgres plus storage, free tier): a `sessions` table keyed by
  participant and time, row-level security so the page can insert but not read,
  and a researcher login for the viewer to list and open sessions directly.

Either way the page would upload after every stage (as it now saves locally),
keep the local copy and the download as a fallback, and the viewer would gain a
"From server" list beside "Saved in this browser". Consent text and data
retention rules should be settled with the ethics review before it goes live.

## For presentations

The game can play itself with a visible cursor, which is handy for talks and
screen recordings: [mapping_curiosity/?demo](https://corellialab.github.io/mapping_curiosity/?demo).
Add `&loop` to restart at the end, `&speed=1.5` to go faster, or `&stage=t3-a`
to show one stage. Please don't share it with people who may take part.

## Credits

- Idea, direction and review: **Von Simmons**.
- Implementation (game, designer, viewer, analysis, experiments, figures, video, paper drafting, site): **Claude Opus 5.5 (Anthropic)**, working as an AI collaborator.
- Thanks to [Joel Livsey](https://joellivsey.com/) for great conversations and for his feedback while the musical architecture was being developed.

## License

Code: MIT (`LICENSE`). Paper, docs, figures and media: CC BY 4.0 (`LICENSE-DOCS.md`).
