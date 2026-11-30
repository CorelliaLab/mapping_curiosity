import { describe, it, expect } from 'vitest';
import { Vector3, Quaternion } from 'three';
import { CubeSphere } from '../src/world/cubesphere';
import { computeField, effectiveReach, fragmentLength } from '../src/audio/field';
import { MOTIFS, motifById } from '../src/audio/motifs';
import { generateStage, facingQuaternion } from '../src/stages/generator';
import { buildClue } from '../src/stages/clue';
import { TIERS } from '../src/stages/tiers';
import { STAGES, assignStages, variantsOf } from '../src/stages/pool';
import { validateStage } from '../src/stages/schema';

const world = new CubeSphere(5);

describe('motifs', () => {
  it('have unique ids and unique first notes', () => {
    expect(new Set(MOTIFS.map((m) => m.id)).size).toBe(MOTIFS.length);
    expect(new Set(MOTIFS.map((m) => m.notes[0])).size).toBe(MOTIFS.length);
  });
});

describe('sound field', () => {
  it('shortens fragments with distance and stops at reach', () => {
    expect([0, 1, 2, 3, 4, 5].map((h) => fragmentLength(4, h, 4))).toEqual([4, 3, 2, 2, 1, 0]);
  });

  it('plays the full motif on the landmark and fades with hops', () => {
    const field = computeField(world, [{ cell: 0, motif: 'step' }], { reach: 3 });
    expect(field[0]).toMatchObject({ kind: 'landmark', notes: 4 });
    const hops = world.hopsFrom(0);
    for (const c of world.cells) {
      const s = field[c.id];
      expect(s.hops).toBe(hops[c.id]);
      if (hops[c.id] > 3) expect(s.kind).toBe('far');
      else if (hops[c.id] > 0) expect(s.kind).toBe('fragment');
    }
    // Gain never increases moving away.
    const byHop = new Map<number, number>();
    for (const s of field) byHop.set(s.hops, s.gain);
    const gains = [...byHop.entries()].sort((a, b) => a[0] - b[0]).map((e) => e[1]);
    for (let i = 1; i < gains.length; i++) expect(gains[i]).toBeLessThanOrEqual(gains[i - 1]);
  });

  it('assigns each cell to its nearest landmark', () => {
    const field = computeField(world, [{ cell: 0, motif: 'rise' }, { cell: 149, motif: 'fall' }], { reach: 4 });
    const h0 = world.hopsFrom(0);
    const h1 = world.hopsFrom(149);
    for (const c of world.cells) {
      if (h0[c.id] < h1[c.id]) expect(field[c.id].landmark).toBe(0);
      if (h1[c.id] < h0[c.id]) expect(field[c.id].landmark).toBe(1);
    }
  });
});

describe('generator', () => {
  for (const spec of TIERS) {
    it(`builds valid, reproducible stages for tier ${spec.tier}`, () => {
      for (const seed of spec.seeds) {
        const a = generateStage(world, spec, seed, 'x');
        const b = generateStage(world, spec, seed, 'x');
        expect(a).toEqual(b);
        validateStage(a);
        expect(a.landmarks.filter((l) => l.role === 'key')).toHaveLength(spec.keys);
        expect(a.landmarks.filter((l) => l.role === 'signpost')).toHaveLength(spec.signposts);
        // Landmarks are spread out.
        for (let i = 0; i < a.landmarks.length; i++) {
          const hops = world.hopsFrom(a.landmarks[i].cell);
          for (let j = i + 1; j < a.landmarks.length; j++) expect(hops[a.landmarks[j].cell]).toBeGreaterThanOrEqual(3);
        }
      }
    });
  }

  it('starts the player facing a cell well away from every key', () => {
    for (const spec of TIERS) {
      for (const seed of spec.seeds) {
        const s = generateStage(world, spec, seed, 'x');
        const q = new Quaternion(...s.start);
        const front = new Vector3(0, 0, 1).applyQuaternion(q.clone().invert());
        const startCell = world.cellAt([front.x, front.y, front.z]);
        for (const l of s.landmarks.filter((x) => x.role === 'key')) expect(world.hopsFrom(l.cell)[startCell]).toBeGreaterThanOrEqual(3);
        expect(s.field.quiet ?? []).not.toContain(startCell);
      }
    }
  });

  it('covers the whole sphere with sound except a few quiet anchors', () => {
    for (const spec of TIERS) {
      for (const seed of spec.seeds) {
        const s = generateStage(world, spec, seed, 'x');
        const field = computeField(world, s.landmarks, s.field);
        const quiet = s.field.quiet ?? [];
        expect(quiet.length).toBe(spec.quiet);
        const far = field.flatMap((f, c) => (f.kind === 'far' ? [c] : []));
        expect(far.sort((a, b) => a - b)).toEqual([...quiet].sort((a, b) => a - b));
        // Quiet cells sit away from landmarks and from each other.
        for (const q of quiet) {
          const h = world.hopsFrom(q);
          for (const l of s.landmarks) expect(h[l.cell]).toBeGreaterThanOrEqual(2);
          for (const r of quiet) if (r !== q) expect(h[r]).toBeGreaterThanOrEqual(3);
        }
      }
    }
  });

  it('reach "all" stretches to the furthest cell, so every cell hears at least one note', () => {
    const field = computeField(world, [{ cell: 0, motif: 'step' }], { reach: 'all' });
    expect(field.every((f) => f.kind !== 'far' && f.notes >= 1)).toBe(true);
    expect(effectiveReach(world, [{ cell: 0, motif: 'step' }], { reach: 'all' })).toBe(Math.max(...world.hopsFrom(0)));
    const withQuiet = computeField(world, [{ cell: 0, motif: 'step' }], { reach: 'all', quiet: [100] });
    expect(withQuiet[100].kind).toBe('far');
  });

  it('facingQuaternion turns a cell to face the camera', () => {
    for (const c of world.cells) {
      const q = new Quaternion(...facingQuaternion(world, c.id));
      const p = new Vector3(...c.center).applyQuaternion(q);
      expect(p.z).toBeGreaterThan(0.999);
    }
  });

  it('uses the fixed tutorial motif', () => {
    const t1 = TIERS[0];
    expect(generateStage(world, t1, t1.seeds[0], 't1').landmarks[0].motif).toBe('rise');
  });
});

describe('clue', () => {
  const base = generateStage(world, TIERS[3], 401, 'x');
  it('literal plays every key motif in full, in order', () => {
    const s = { ...base, clue: { level: 'literal' as const } };
    const expected = s.sequence.flatMap((i) => motifById(s.landmarks[i].motif).notes);
    expect(buildClue(s).map((e) => e.midi)).toEqual(expected);
  });
  it('partial plays only the first notes of each motif', () => {
    const s = { ...base, clue: { level: 'partial' as const, notes: 2 } };
    const expected = s.sequence.flatMap((i) => motifById(s.landmarks[i].motif).notes.slice(0, 2));
    expect(buildClue(s).map((e) => e.midi)).toEqual(expected);
  });
  it('notes never overlap in start time', () => {
    const ats = buildClue(base).map((e) => e.at);
    for (let i = 1; i < ats.length; i++) expect(ats[i]).toBeGreaterThan(ats[i - 1]);
  });
});

describe('pool', () => {
  it('loads one tutorial and three variants for each later tier', () => {
    expect(variantsOf(1)).toEqual(['t1']);
    for (const t of [2, 3, 4, 5]) expect(variantsOf(t)).toHaveLength(3);
    expect(STAGES.size).toBe(13);
  });
  it('gives each participant one stage per tier, in order, reproducibly', () => {
    const a = assignStages('P001');
    expect(a).toHaveLength(5);
    expect(a[0]).toBe('t1');
    a.forEach((id, i) => expect(STAGES.get(id)!.tier).toBe(i + 1));
    expect(assignStages('P001')).toEqual(a);
  });
  it('spreads participants across variants', () => {
    const tier3 = new Set(Array.from({ length: 40 }, (_, i) => assignStages(`P${i}`)[2]));
    expect(tier3.size).toBe(3);
  });
});

import { parseNotes, noteName, motifById as lookupMotif } from '../src/audio/motifs';

describe('custom motifs', () => {
  it('parses and names notes', () => {
    expect(parseNotes('C4 E4, G4')).toEqual([60, 64, 67]);
    expect(parseNotes('F#3 Bb3')).toEqual([54, 58]);
    expect([60, 61, 70].map(noteName)).toEqual(['C4', 'C#4', 'A#4']);
    expect(() => parseNotes('H2')).toThrow();
  });

  it('validates and registers a stage with its own motif', () => {
    const s = generateStage(world, TIERS[0], 101, 'mine');
    s.customMotifs = [{ id: 'custom-hello', name: 'Hello', notes: [60, 62, 64, 72], timbre: 'reed' }];
    s.landmarks[0].motif = 'custom-hello';
    validateStage(s);
    expect(lookupMotif('custom-hello').notes).toEqual([60, 62, 64, 72]);
    expect(computeField(world, s.landmarks, s.field)[s.landmarks[0].cell].notes).toBe(4);
  });

  it('rejects bad custom motifs', () => {
    const s = generateStage(world, TIERS[0], 101, 'bad');
    s.customMotifs = [{ id: 'hello', name: 'x', notes: [60], timbre: 'reed' }];
    expect(() => validateStage(s)).toThrow(/must start with/);
    s.customMotifs = [{ id: 'custom-x', name: 'x', notes: [60], timbre: 'kazoo' }];
    expect(() => validateStage(s)).toThrow(/timbre/);
  });
});
