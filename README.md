# Mapping Curiosity

A browser game for studying how people learn a spatial map from sound alone.
Participants turn a sphere, click cells to hear them, and search for the "keys"
named by a short jingle. Every movement is recorded so learning can be measured
across stages.

Design doc: see the project thread. The original prototype lives at
[vs65497/vs65497.github.io](https://github.com/vs65497/vs65497.github.io) and is
kept only as a reference.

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
| `tests/` | Vitest unit tests. |
| `analysis/` | Python: metrics, choice-model fits (random walk → sound map), figures. See `analysis/README.md`. |

## How a stage sounds

Each stage places a few landmarks on the sphere. Each landmark has a motif (2 to 4
notes). Keys are the landmarks named by the clue; signposts are the others.

- A landmark cell plays its whole motif.
- Cells within `reach` hops play the first few notes of their nearest landmark's
  motif: fewer, quieter and duller with distance.
- Cells beyond reach all play the same soft low tone, which gives no direction.

Clue levels: `literal` (key motifs as they sound on the sphere), `revoiced` (same
notes, neutral instrument), `partial` (only the first notes of each motif, in the
neutral instrument).

## Data

At the end of a run the page downloads `session-<participant>-<time>.json` and
keeps a copy in that browser (also saved after every stage). Open it in
`viewer.html` to replay each stage and export metrics as CSV.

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
