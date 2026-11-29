import { computeField, type CellSound } from '../audio/field';
import { CubeSphere } from '../world/cubesphere';
import { buildClue, type NoteEvent } from './clue';
import { validateStage, type StageFile } from './schema';

/** A stage file plus everything derived from it that play needs. */
export interface LoadedStage {
  file: StageFile;
  world: CubeSphere;
  field: CellSound[];
  clue: NoteEvent[];
  motifs: string[];
  /** cell id -> landmark index, for landmarks only. */
  landmarkAt: Map<number, number>;
}

const worlds = new Map<number, CubeSphere>();

export function loadStage(file: StageFile): LoadedStage {
  validateStage(file);
  let world = worlds.get(file.gridSize);
  if (!world) worlds.set(file.gridSize, (world = new CubeSphere(file.gridSize)));
  return {
    file,
    world,
    field: computeField(world, file.landmarks, file.field.reach),
    clue: buildClue(file),
    motifs: file.landmarks.map((l) => l.motif),
    landmarkAt: new Map(file.landmarks.map((l, i) => [l.cell, i])),
  };
}
