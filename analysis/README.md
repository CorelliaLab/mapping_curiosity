# Analysis

Python tools for the session files the game downloads. They compute the same
per-stage metrics as the viewer, then fit **choice models** to every click to
ask which search strategy best explains a participant at each stage.

```sh
cd analysis
python -m venv .venv && . .venv/bin/activate
pip install -e '.[test]'

# Everything for a folder of sessions: CSV tables and two figures
python -m mapping_curiosity report '../data/*.json' --out report/

# Try the pipeline without participants: 12 simulated learners
python -m mapping_curiosity simulate --stages ../stages/t1.json ../stages/t2-a.json \
  ../stages/t3-b.json ../stages/t4-c.json ../stages/t5-a.json --n 12 --out simulated/
python -m mapping_curiosity report 'simulated/*.json' --out report/

# Or the sample sessions the viewer shows (recorded by the real game's auto-player)
python -m mapping_curiosity report '../public/sample/S*.json' --out report/

pytest   # parity with the TypeScript world/sound field, and model recovery
```

## Outputs

| File | What it holds |
| --- | --- |
| `metrics.csv` | One row per participant × stage: time, clicks, misses, revisits, clue replays, path length, ideal path, efficiency. |
| `model_fits.csv` | One row per participant × stage × model: fitted weights, negative log-likelihood, BIC. |
| `best_models.csv` | The winning model per participant × stage, plus BIC weights for every model. |
| `learning_curves.png` | Efficiency and time by stage position, one line per participant. |
| `model_shift.png` | Share of participants best explained by each model, by stage position. |

## The models

Each click is a choice among all 150 cells. A model scores every cell and picks
by softmax. The models are nested, each adding one idea:

| Model | Score for a cell | Reads as |
| --- | --- | --- |
| `random` | 0 | no strategy |
| `local` | − λ · distance from the last click | a random walk |
| `explore` | … + ν · (not clicked yet) | a random walk that avoids repeats |
| `gradient` | … + β · (hops closer to the key whose sound was just heard) | follows the sound |
| `map` | … + γ · log(how strongly everything heard so far points to this cell) | uses a cognitive map |

"Everything heard so far" is an ideal observer: each fragment of a key's motif
says the key is exactly that many cells away, so the candidate cells are the
intersection of those rings, minus places ruled out by the far tone. In ordered
stages only the next key counts, because the HUD shows which slot is next.

Weights are fit by maximum likelihood and models compared by BIC. Simulated
players with a known strategy are recovered correctly (see `tests/`), and a
simulated learner whose strategy improves stage by stage shows up as a shift
from `local` to `map` in `model_shift.png`. With real participants, that shift,
and the stage at which it happens, is the evidence for how people learn the space.

## Keeping in sync

`mapping_curiosity/world.py` and `field.py` are ports of `src/world/cubesphere.ts`
and `src/audio/field.ts`. If either changes, run `npm run fixtures` in the repo
root and `pytest` here; the parity tests fail until the ports match. The preset
motif table in `field.py` must match `src/audio/motifs.ts`.
