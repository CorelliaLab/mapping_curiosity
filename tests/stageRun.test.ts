import { describe, it, expect } from 'vitest';
import { StageRun } from '../src/game/stageRun';
import { loadStage } from '../src/stages/runtime';
import { STAGES } from '../src/stages/pool';

const keyCells = (id: string) => {
  const f = STAGES.get(id)!;
  return f.sequence.map((i) => f.landmarks[i].cell);
};

describe('StageRun', () => {
  it('completes the tutorial with one key click', () => {
    const run = new StageRun(loadStage(STAGES.get('t1')!));
    expect(run.slots).toBe(1);
    const [key] = keyCells('t1');
    expect(run.click((key + 1) % 150).kind).toBe('sound');
    expect(run.click(key)).toEqual({ kind: 'key', cell: key, slot: 0, complete: true });
    expect(run.complete).toBe(true);
  });

  it('accepts keys in any order when the stage is unordered', () => {
    const run = new StageRun(loadStage(STAGES.get('t3-a')!));
    const keys = keyCells('t3-a').reverse();
    expect(run.click(keys[0]).kind).toBe('key');
    expect(run.click(keys[0]).kind).toBe('repeat');
    expect(run.click(keys[1]).kind).toBe('key');
    expect(run.click(keys[2])).toMatchObject({ kind: 'key', complete: true });
  });

  it('only counts the next key when the stage is ordered', () => {
    const run = new StageRun(loadStage(STAGES.get('t4-a')!));
    const keys = keyCells('t4-a');
    expect(run.click(keys[1])).toMatchObject({ kind: 'early', slot: 1 });
    expect(run.found).toEqual([false, false, false]);
    expect(run.click(keys[0])).toMatchObject({ kind: 'key', slot: 0 });
    expect(run.nextSlot).toBe(1);
    expect(run.click(keys[1])).toMatchObject({ kind: 'key', slot: 1 });
    expect(run.click(keys[2])).toMatchObject({ kind: 'key', complete: true });
  });

  it('treats signposts as ordinary sound cells', () => {
    const f = STAGES.get('t2-a')!;
    const run = new StageRun(loadStage(f));
    const sign = f.landmarks.find((l) => l.role === 'signpost')!;
    expect(run.click(sign.cell).kind).toBe('sound');
  });
});
