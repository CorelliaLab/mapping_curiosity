import { CUSTOM_PREFIX, MOTIFS, TIMBRES, isKnownMotif, motifById, registerMotifs } from '../audio/motifs';
import { facingQuaternion } from '../stages/generator';
import { validateStage, type ClueLevel, type Role, type StageFile } from '../stages/schema';
import { viewCenter } from '../metrics/metrics';
import { CubeSphere } from '../world/cubesphere';

/**
 * The designer's model of a stage being edited. All edits go through here so
 * the stage file stays consistent (the key sequence always lists every key
 * exactly once) and the UI only has to re-render.
 */
export class StageEditor {
  stage: StageFile;
  readonly world: CubeSphere;

  constructor(stage: StageFile) {
    this.stage = structuredClone(stage);
    registerMotifs(this.stage.customMotifs);
    this.world = new CubeSphere(stage.gridSize);
  }

  static blank(id = 'my-stage', gridSize = 5): StageEditor {
    return new StageEditor({
      version: 1,
      id,
      tier: 1,
      gridSize,
      seed: null,
      landmarks: [],
      sequence: [],
      ordered: false,
      clue: { level: 'literal' },
      field: { reach: 'all' },
      start: [0, 0, 0, 1],
    });
  }

  landmarkAt(cell: number): number {
    return this.stage.landmarks.findIndex((l) => l.cell === cell);
  }

  /** Place a landmark; picks an unused preset motif if none is given. */
  add(cell: number, role: Role, motif?: string): void {
    if (this.landmarkAt(cell) >= 0) return;
    if (this.isQuiet(cell)) this.toggleQuiet(cell);
    const used = new Set(this.stage.landmarks.map((l) => l.motif));
    const pick = motif ?? MOTIFS.find((m) => !used.has(m.id))?.id ?? MOTIFS[0].id;
    this.stage.landmarks.push({ cell, motif: pick, role });
    if (role === 'key') this.stage.sequence.push(this.stage.landmarks.length - 1);
    this.touch();
  }

  remove(cell: number): void {
    const i = this.landmarkAt(cell);
    if (i < 0) return;
    this.stage.landmarks.splice(i, 1);
    this.stage.sequence = this.stage.sequence.filter((k) => k !== i).map((k) => (k > i ? k - 1 : k));
    this.touch();
  }

  setRole(cell: number, role: Role): void {
    const i = this.landmarkAt(cell);
    if (i < 0 || this.stage.landmarks[i].role === role) return;
    this.stage.landmarks[i].role = role;
    if (role === 'key') this.stage.sequence.push(i);
    else this.stage.sequence = this.stage.sequence.filter((k) => k !== i);
    this.touch();
  }

  setMotif(cell: number, motif: string): void {
    const i = this.landmarkAt(cell);
    if (i < 0 || !isKnownMotif(motif)) return;
    this.stage.landmarks[i].motif = motif;
    this.touch();
  }

  /** Move a key earlier (-1) or later (+1) in the clue order. */
  moveKey(slot: number, dir: -1 | 1): void {
    const seq = this.stage.sequence;
    const to = slot + dir;
    if (to < 0 || to >= seq.length) return;
    [seq[slot], seq[to]] = [seq[to], seq[slot]];
    this.touch();
  }

  setStart(cell: number): void {
    this.stage.start = facingQuaternion(this.world, cell);
    this.touch();
  }

  /** Orientation that puts a cell in the middle of the view. */
  facing(cell: number): [number, number, number, number] {
    return facingQuaternion(this.world, cell);
  }

  get startCell(): number {
    return this.world.cellAt(viewCenter(this.stage.start));
  }

  /** A number of hops, or "all" for sound everywhere. */
  setReach(reach: number | 'all'): void {
    this.stage.field.reach = reach === 'all' ? 'all' : Math.max(0, Math.round(reach));
    this.touch();
  }

  isQuiet(cell: number): boolean {
    return (this.stage.field.quiet ?? []).includes(cell);
  }

  /** Make a cell a dead zone (or stop it being one). Landmark cells can't be quiet. */
  toggleQuiet(cell: number): void {
    if (this.landmarkAt(cell) >= 0) return;
    const q = new Set(this.stage.field.quiet ?? []);
    if (q.has(cell)) q.delete(cell);
    else q.add(cell);
    this.stage.field.quiet = [...q].sort((a, b) => a - b);
    if (!this.stage.field.quiet.length) delete this.stage.field.quiet;
    this.touch();
  }

  setClue(level: ClueLevel, notes = 2): void {
    this.stage.clue = level === 'partial' ? { level, notes: Math.max(1, Math.round(notes)) } : { level };
    this.touch();
  }

  setOrdered(ordered: boolean): void {
    this.stage.ordered = ordered;
    this.touch();
  }

  setId(id: string): void {
    this.stage.id = id.trim().replace(/[^\w-]+/g, '-') || 'my-stage';
  }

  setTier(tier: number): void {
    this.stage.tier = Math.min(9, Math.max(1, Math.round(tier)));
  }

  /** Add a motif made in the designer. Returns its id. */
  addMotif(name: string, notes: number[], timbre: string): string {
    if (!(timbre in TIMBRES)) throw new Error(`unknown timbre "${timbre}"`);
    const base = CUSTOM_PREFIX + (name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'motif');
    const taken = new Set([...MOTIFS.map((m) => m.id), ...(this.stage.customMotifs ?? []).map((m) => m.id)]);
    let id = base;
    for (let k = 2; taken.has(id); k++) id = `${base}-${k}`;
    this.stage.customMotifs = [...(this.stage.customMotifs ?? []), { id, name: name.trim() || id, notes, timbre }];
    registerMotifs(this.stage.customMotifs);
    return id;
  }

  /** Every motif this stage can use: presets, then its own. */
  get motifChoices(): { id: string; name: string }[] {
    return [...MOTIFS.map((m) => ({ id: m.id, name: m.name })), ...(this.stage.customMotifs ?? []).map((m) => ({ id: m.id, name: `${m.name} (custom)` }))];
  }

  /** Hard errors (the stage can't be played) and soft warnings (it can, but check this). */
  problems(): { errors: string[]; warnings: string[] } {
    const errors: string[] = [];
    const warnings: string[] = [];
    try {
      validateStage(this.stage);
    } catch (e) {
      errors.push((e as Error).message.replace(/^stage [^:]*: /, ''));
    }
    const { landmarks, sequence, field } = this.stage;
    for (let a = 0; a < landmarks.length; a++) {
      const hops = this.world.hopsFrom(landmarks[a].cell);
      for (let b = a + 1; b < landmarks.length; b++) {
        if (hops[landmarks[b].cell] < 2) warnings.push(`Landmarks on cells ${landmarks[a].cell} and ${landmarks[b].cell} are touching, so their sounds blur together.`);
      }
    }
    const keyHops = sequence.map((i) => this.world.hopsFrom(landmarks[i].cell));
    const start = this.startCell;
    if (keyHops.some((h) => h[start] <= 2)) warnings.push('The start view is within 2 cells of a key, so it is found almost at once.');
    const quiet = field.quiet ?? [];
    if (quiet.length > 6) warnings.push(`${quiet.length} quiet cells is a lot: dead zones work best as a few rare anchors.`);
    const motifs = landmarks.map((l) => l.motif);
    if (new Set(motifs).size < motifs.length) warnings.push('Two landmarks share a motif.');
    if (this.stage.clue.level === 'partial') {
      const n = this.stage.clue.notes ?? 2;
      const prefixes = landmarks.map((l) => (isKnownMotif(l.motif) ? motifById(l.motif).notes.slice(0, n).join(' ') : ''));
      if (new Set(prefixes).size < prefixes.length) warnings.push(`Two landmarks start with the same ${n} note(s), so the partial clue is ambiguous.`);
    }
    return { errors, warnings };
  }

  json(): string {
    return JSON.stringify(this.stage, null, 2) + '\n';
  }

  /** Called after every edit; replaced by the UI to re-render. */
  onChange: () => void = () => {};
  private touch(): void {
    this.stage.seed = this.stage.seed ?? null;
    this.onChange();
  }
}
