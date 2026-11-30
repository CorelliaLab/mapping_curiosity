# AGENTS.md: building on Mapping Curiosity

You (an AI agent or a human) have been handed a perspective project: an idea, a working browser game with the tools around it, an analysis pipeline, a sample dataset and a short paper. Nothing has been tested on people yet. Your job is to push it somewhere new. This file tells you what exists, how it fits together, what's still open, and the house rules.

## The idea in one paragraph

We want to **watch people learn a space from nothing**. A sphere of 150 cells can only be known by ear: clicking a cell plays a fragment of the melody of its nearest landmark, longer and brighter the closer it is. A jingle at the start of each stage names the keys to find; nothing else is explained except the W A S D keys that turn the sphere. Because every cell sounds, the surface is a continuous *sound topology* with a few silent "quiet" cells as anchors. Every turn and click is recorded at 30 Hz, and a ladder of choice models (random → local → explore → gradient → map) is fitted to every click to read how a player's strategy changes as they learn. The longer-term aim is to carry what we learn into curious robot manipulation.

**Spoilers.** The participant link is the site root. The self-playing demo (`?demo`) and this repository explain the game; keep them away from people who may take part.

## Repo map

| Path | What | Notes |
| --- | --- | --- |
| `index.html`, `src/play/` | The participant game; `?demo` makes it play itself with a visible cursor | Vite + TypeScript + Three.js |
| `film.html`, `src/film/` | Scripted scenes for the project video, rendered by `experiments/film.mjs`; not part of the study | |
| `src/world/` | Cube-sphere cells, neighbours, distances, coloured patches | No browser code |
| `src/audio/` | Synth, motif library, the sound field (`field.ts`) | `computeField` is the core rule |
| `src/stages/`, `stages/` | Stage schema, tier table (`tiers.ts`), seeded generator, the stage pool as JSON | `npm run stages` regenerates the pool |
| `src/record/`, `src/metrics/` | 30 Hz recorder, session format, per-stage metrics | |
| `viewer.html`, `src/viewer/` | Researcher replay, cohort view, CSV export; `?sample` loads the sample data | |
| `designer.html`, `src/designer/` | Stage designer | |
| `analysis/` | Python: same world and field (parity-tested), metrics, choice models, simulator, report | `pip install -e analysis` |
| `public/sample/` | Ten simulated sessions recorded by the real game's auto-player | Not real people |
| `experiments/` | Scripts behind every paper number and figure, and the video | See below |
| `paper/` | LaTeX perspective, `refs.bib`, reference checker, PDF | |
| `site/` | Project page, deployed at `/perspective/` | |
| `media/` | Video, poster frame, section GIFs | |
| `HOW_TO_REVIEW.md` | Optional guide for reviewing the repo | Advice, not rules |

## The rules of the game

1. **World.** A cube-sphere, 6 faces × 5 × 5 = 150 cells; cell id = `face*25 + j*5 + i`. Distance between cells is counted in **hops** across shared edges.
2. **Landmarks.** Each stage has keys (named in the clue) and signposts (not named). Each landmark has a motif of 2–4 notes in its own timbre.
3. **Sound field.** Every cell belongs to its nearest landmark by hops (ties: great-circle distance, then index, with tolerance `TIE_EPS = 1e-9`). A cell `h` hops from a landmark with an `L`-note motif plays `n(h) = L` at `h = 0`, `max(1, round(L·(1 − h/(R+1))))` for `0 < h ≤ R`, else nothing (the far tone). With `field.reach = "all"`, `R` is the largest nearest-landmark distance over non-quiet cells, so every cell sounds. `fragmentLength`, `computeField` in `src/audio/field.ts`; Python twin in `analysis/mapping_curiosity/field.py`.
4. **Quiet cells.** `field.quiet` lists 2–4 cells that play only the far tone; placed ≥ 2 hops from landmarks and ≥ 3 apart.
5. **Clue.** The keys' own motifs, in full, in clue order (`clue.level = "literal"` in every tier). `revoiced` and `partial` exist for experiments.
6. **Tiers.** 1: one key (shared tutorial). 2: 2 keys, 1 signpost. 3: 3 keys, 2 signposts. 4: 3 ordered keys, 3 signposts. 5: 4 ordered keys, 4 signposts. Tiers 2–5 have variants a–c; each participant gets one per tier from a hash of their ID.
7. **Choice models.** Each click is a softmax choice over all cells, score `−w_d·dist + w_n·novel + w_p·progress + w_b·belief` (see `analysis/mapping_curiosity/models.py`, `stage_features`). Fitted per participant × stage by maximum likelihood; compared by BIC.

## House rules

- **The game and the analysis must agree.** The sound field exists in TypeScript and Python. Change one, change the other, then run `npm run fixtures` and both test suites.
- **The experiments drive the real site.** Recording and screenshots use the built site in headless Chromium (`experiments/browser.mjs`); the models use the `analysis/` package. Don't fork the logic into a third implementation.
- **Every paper number and figure comes from a script** in `experiments/`. No hand-edited plots.
- **References:** every `\cite` must resolve in `paper/refs.bib`, and every entry needs a DOI or URL. Run `python3 paper/tools/check_refs.py` before committing paper changes; CI resolves them online.
- **Honesty about results.** Everything so far is simulated. Say so.
- **Placeholders** for human-only information are marked `TODO(author)`. Never invent names, titles or affiliations.
- **Keep participants unspoiled.** Don't link the demo or this repository from the participant page.
- **Credit.** Keep the AI-contribution statement accurate if you change who did what.

## Open questions (good places to start)

1. **Do people learn the topology?** Run pilots; see whether efficiency rises and strategies climb the ladder.
2. **Do quiet cells work as anchors?** Compare searches that pass through them with those that don't.
3. **Separate practice from difficulty**, for example by repeating a tier-2 variant at the end.
4. **Do strategies switch or blend?** A hidden-state model over the ladder could tell insight from gradual tuning.
5. **Harder clues as a condition**: re-voiced and partial clues against the literal baseline.
6. **Better sounds**: motifs that are easy to tell apart and remember, designed with a musician.
7. **Attention, not just clicks**: eye tracking, as first planned.
8. **Curious manipulation**: fit the same ladder to a robot probing an object's surface.
9. **Online collection**: a small server so sessions upload as they are recorded (see README).

## Suggested first tasks for an agent

- Regenerate everything: `python3 experiments/analyze.py && python3 experiments/plot.py`, and check the numbers in the paper match `experiments/results/*.json`.
- Seed the demo auto-player (`src/play/demo.ts` uses `Math.random`) so the sample dataset is reproducible (the video's scenes already seed it).
- Add a "fragment confusion" option to the map model: a 2-note fragment might be heard as 1 or 3.
- Script a quiet-cell analysis for open question 2 and run it on the sample data.
- Add a tier-2 repeat at the end of the session behind a URL flag, for open question 3.
