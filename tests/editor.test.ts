import { describe, it, expect } from 'vitest';
import { StageEditor } from '../src/designer/editor';
import { validateStage } from '../src/stages/schema';
import { STAGES } from '../src/stages/pool';

describe('StageEditor', () => {
  it('builds a valid stage from blank', () => {
    const ed = StageEditor.blank('demo');
    expect(ed.problems().errors.join()).toMatch(/no keys/);
    ed.add(10, 'key');
    ed.add(100, 'key');
    ed.add(60, 'signpost');
    ed.setStart(140);
    expect(ed.problems().errors).toEqual([]);
    expect(ed.stage.sequence).toEqual([0, 1]);
    validateStage(ed.stage);
  });

  it('keeps the key sequence consistent through removes and role changes', () => {
    const ed = StageEditor.blank();
    ed.add(10, 'key');
    ed.add(20, 'signpost');
    ed.add(30, 'key');
    ed.moveKey(1, -1);
    expect(ed.stage.sequence).toEqual([2, 0]);
    ed.remove(10);
    expect(ed.stage.sequence).toEqual([1]);
    expect(ed.stage.landmarks[1].cell).toBe(30);
    ed.setRole(20, 'key');
    expect(ed.stage.sequence).toEqual([1, 0]);
    ed.setRole(30, 'signpost');
    expect(ed.stage.sequence).toEqual([0]);
    validateStage(ed.stage);
  });

  it('adds custom motifs with unique ids', () => {
    const ed = StageEditor.blank();
    const a = ed.addMotif('Bird call', [72, 76], 'flute');
    const b = ed.addMotif('Bird call', [72, 79], 'flute');
    expect(a).toBe('custom-bird-call');
    expect(b).toBe('custom-bird-call-2');
    ed.add(5, 'key', b);
    ed.setStart(140);
    expect(ed.problems().errors).toEqual([]);
  });

  it('warns about touching landmarks and a start inside a key', () => {
    const ed = StageEditor.blank();
    ed.add(0, 'key');
    ed.add(ed.world.cells[0].neighbors[0], 'signpost');
    ed.setStart(0);
    const { warnings } = ed.problems();
    expect(warnings.some((w) => w.includes('touching'))).toBe(true);
    expect(warnings.some((w) => w.includes('start view'))).toBe(true);
  });

  it('does not modify the stage it was opened from', () => {
    const original = STAGES.get('t2-a')!;
    const copy = JSON.stringify(original);
    const ed = new StageEditor(original);
    ed.remove(original.landmarks[0].cell);
    expect(JSON.stringify(original)).toBe(copy);
  });
});
