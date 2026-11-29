import type { LoadedStage } from '../stages/runtime';

/** What a click did, from the game's point of view. */
export type ClickResult =
  | { kind: 'sound'; cell: number }
  /** A key was collected. `slot` is its position in the clue sequence. */
  | { kind: 'key'; cell: number; slot: number; complete: boolean }
  /** A key clicked before its turn in an ordered stage: it plays but does not count. */
  | { kind: 'early'; cell: number; slot: number }
  /** A key that was already collected. */
  | { kind: 'repeat'; cell: number; slot: number };

/**
 * The rules of one stage, with no rendering or audio: which keys are found,
 * what a click means, and when the stage is done.
 */
export class StageRun {
  readonly found: boolean[];
  private readonly slotOfCell = new Map<number, number>();

  constructor(readonly stage: LoadedStage) {
    const { file } = stage;
    file.sequence.forEach((landmarkIdx, slot) => this.slotOfCell.set(file.landmarks[landmarkIdx].cell, slot));
    this.found = file.sequence.map(() => false);
  }

  get slots(): number {
    return this.found.length;
  }

  get complete(): boolean {
    return this.found.every(Boolean);
  }

  /** The slot an ordered stage is waiting for (or -1 when complete). */
  get nextSlot(): number {
    return this.found.indexOf(false);
  }

  /** Motif id of the key in a slot. */
  motifOf(slot: number): string {
    const { file } = this.stage;
    return file.landmarks[file.sequence[slot]].motif;
  }

  click(cell: number): ClickResult {
    const slot = this.slotOfCell.get(cell);
    if (slot === undefined) return { kind: 'sound', cell };
    if (this.found[slot]) return { kind: 'repeat', cell, slot };
    if (this.stage.file.ordered && slot !== this.nextSlot) return { kind: 'early', cell, slot };
    this.found[slot] = true;
    return { kind: 'key', cell, slot, complete: this.complete };
  }
}
