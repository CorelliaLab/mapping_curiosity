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
```

Pushing to `main` deploys to GitHub Pages.

## Layout

| Path | What lives there |
| --- | --- |
| `src/world/` | Cube-sphere cells, neighbours, distances. No browser code. |
| `src/audio/` | Web Audio synth (motifs and the sound field arrive in phase 2). |
| `src/game/` | Rotation controls, picking, the Three.js sphere view. |
| `src/play/` | The participant page. |
| `tests/` | Vitest unit tests. |
