import { Quaternion } from 'three';
import { motifById } from '../audio/motifs';
import { Game } from '../play/game';
import { DemoPlayer } from '../play/demo';
import { Recorder } from '../record/recorder';
import type { SessionFile } from '../record/session';
import { STAGES } from '../stages/pool';
import { phraseLength } from '../stages/clue';
import { drawStageMap } from '../viewer/drawMap';
import { cellRect } from '../viewer/net';
import { patchColors, visualSeedOf } from '../world/paint';
import { FIELD_HUES } from '../viewer/drawMap';
import { Color } from 'three';
import { Director } from './director';
import type { Film } from './overlay';

export interface SceneEnv {
  film: Film;
  canvas: HTMLCanvasElement;
  hud: HTMLElement;
  /** Sessions recorded by earlier scenes, for the comparison board. */
  input: Record<string, SessionFile>;
}
export type Scene = (env: SceneEnv) => Promise<SessionFile | void>;

const stage = (id: string) => STAGES.get(id)!;
const CLUE_DELAY = 0.7;

function newGame(env: SceneEnv, ids: string[]): { game: Game; d: Director } {
  const game = new Game(env.canvas, env.hud, ids.map(stage));
  game.locked = true;
  env.film.game = game;
  const d = new Director(game, env.film);
  const r = env.canvas.getBoundingClientRect();
  game.pointerAt(r.left + r.width * 0.64, r.top + r.height * 0.66);
  return { game, d };
}

/** Tint every cell by the sound field, like the viewer's map: the thing players cannot see. */
async function revealField(d: Director, seconds: number): Promise<void> {
  const { world, field, file } = d.stage;
  const base = new Color(d.game.view.palette.cell);
  const quiet = new Set(file.field.quiet ?? []);
  const from = world.cells.map(() => base.clone());
  const to = world.cells.map((c) => {
    const s = field[c.id];
    if (quiet.has(c.id)) return new Color('#15171f');
    if (s.kind === 'landmark') return new Color(file.landmarks[s.landmark].role === 'key' ? '#e05a47' : '#5fa8d3');
    if (s.kind === 'far') return base.clone();
    return new Color().setHSL(FIELD_HUES[s.landmark % FIELD_HUES.length] / 360, 0.75, 0.16 + 0.5 * s.brightness ** 1.5);
  });
  // Start from what the player saw (patches, found keys).
  const patches = patchColors(world, visualSeedOf(file));
  world.cells.forEach((c) => from[c.id].set(patches[c.id]));
  const t0 = performance.now();
  for (;;) {
    const k = Math.min(1, (performance.now() - t0) / 1000 / seconds);
    for (const c of world.cells) d.game.view.setCellColor(c.id, '#' + from[c.id].clone().lerp(to[c.id], k).getHexString());
    if (k >= 1) return;
    await d.frame();
  }
}

export const SCENES: Record<string, Scene> = {
  /** The sphere, the clue, and the sound gradient, on the tutorial stage. */
  async 'tutorial'(env) {
    const { game, d } = newGame(env, ['t1']);
    const { film } = env;
    const t1 = stage('t1');
    const patches = patchColors(game.view.world, visualSeedOf(t1));
    for (const c of game.view.world.cells) game.view.setCellColor(c.id, patches[c.id]);
    const start = new Quaternion(...t1.start);
    game.rotation.orientation.copy(start);

    film.keys(true);
    await d.wait(0.6);
    film.say('A sphere of 150 squares', 'Players turn it with the W A S D keys and click on squares. That is all they are told.');
    await d.wait(1.2);
    await d.hold(['left'], 1.5);
    await d.wait(0.5);
    await d.hold(['down'], 0.9);
    film.say('Coloured patches', 'Patches of colour help a player recognise where they are on the sphere.');
    await d.wait(0.4);
    await d.hold(['right'], 1.3);
    await d.wait(1.6);
    await d.turnTo(start, 1.0);
    await d.wait(0.3);

    // The stage starts: HUD, then the clue.
    void game.play();
    film.say('Each stage begins with a tune', 'It is the sound of a key hidden somewhere on the sphere. The empty slot at the top is waiting for it.');
    await d.wait(CLUE_DELAY);
    d.hearClue("The clue: the key's own tune");
    await d.wait(phraseLength(d.stage.clue) + 2.6);

    // The gradient.
    const key = t1.landmarks[0].cell;
    const len = motifById(t1.landmarks[0].motif).notes.length;
    const ht = d.hopsTo(key);
    const tagHops = (c: number) => film.tag(ht[c] === 0 ? 'This is the key.' : `${ht[c]} step${ht[c] === 1 ? '' : 's'} from the key`);
    // Far: a visible cell with one note.
    let from = d.frontCell();
    const far = d.pick(key, Math.max(...d.game.view.world.cells.filter((c) => d.cameraPos(c.id).z > 0.55 && d.stage.field[c.id].kind === 'fragment').map((c) => ht[c.id])), from, 1);
    film.say('Every square plays part of that tune', 'Far from the key, a square plays only its first note, softly and dully.');
    await d.wait(0.6);
    await d.click(far);
    tagHops(far);
    await d.wait(3.0);

    film.say('Closer, more of the tune', 'Each step toward the key adds notes and makes them louder and brighter. The sound is a slope to climb.');
    from = far;
    const steps: number[] = [];
    for (const h of [ht[far] - 3, ht[far] - 5]) steps.push(h);
    for (const h of steps) {
      const c = d.pick(key, h, from, ht[from] - h);
      await d.click(c);
      tagHops(c);
      from = c;
      await d.wait(2.2);
    }
    film.say('Step the wrong way and it fades', 'Fewer notes, quieter and duller: the player has gone downhill.');
    const away = d.pick(key, ht[from] + 3, from, 3);
    await d.click(away);
    tagHops(away);
    await d.wait(2.6);

    film.say('Turn back and climb', 'Back toward the brighter sound. Near the top the whole tune plays, still a little muffled.');
    from = away;
    for (const h of [ht[from] - 3, 2, 1]) {
      if (h < 1 || h >= ht[from]) continue;
      const c = d.pick(key, h, from, ht[from] - h);
      await d.click(c);
      tagHops(c);
      from = c;
      await d.wait(h === 1 ? 1.8 : 2.0);
    }
    film.say('On the key: the tune, full and bright', 'The key is collected and its slot fills. One key, so the stage is done.');
    await d.click(key, () => `The whole tune, ${len} of ${len} notes, full and bright`);
    tagHops(key);
    await d.wait(3.4);

    film.tag(null);
    film.hideEar();
    film.keys(false);
    film.say('What the player cannot see', 'The hidden sound field: brighter means more of the tune. The two dark squares are silent on purpose, fixed points to remember. Numbers are the clicks.');
    await revealField(d, 1.6);
    await d.wait(1.5);
    await d.bringIntoView(key, 0.95);
    await d.wait(1.2);
    await d.wait(0.6);
    const quiet = t1.field.quiet ?? [];
    if (quiet.length) await d.bringIntoView(quiet[0], 0.9);
    await d.wait(2.0);
  },

  /** More keys, signposts, keys found out of turn, and an experienced player's solve. */
  async 'many-keys'(env) {
    const { game, d } = newGame(env, ['t4-a']);
    const { film } = env;
    const f = stage('t4-a');
    void game.play();
    film.keys(true);
    film.say('Later stages hide more keys', 'The clue plays every key\'s tune, in the order they must be found. The blinking slot is the next one.');
    await d.wait(CLUE_DELAY);
    d.hearClue('The clue: three tunes, in order');
    await d.wait(phraseLength(d.stage.clue) + 2.2);

    const [first, second, third] = f.sequence.map((li) => f.landmarks[li].cell);
    const field = d.stage.field;
    const world = game.view.world;
    // A nearby square in a signpost's territory.
    const front = d.frontCell();
    const hf = world.hopsFrom(front);
    const sign = world.cells
      .map((c) => c.id)
      .filter((c) => field[c].kind === 'fragment' && f.landmarks[field[c].landmark].role === 'signpost' && hf[c] <= 3)
      .sort((a, b) => hf[a] - hf[b] || d.cameraPos(b).z - d.cameraPos(a).z)[0];
    film.say('Other tunes are signposts', 'They belong to landmarks that are not keys. They still tell the player where they are.');
    await d.wait(0.5);
    if (sign !== undefined) {
      await d.click(sign, (s) => `A signpost's tune, ${s.notes} note${s.notes === 1 ? '' : 's'}`);
      await d.wait(3.2);
    }
    // Head for the second key first, to show a key found out of turn.
    film.say('Climbing toward a key', 'This player follows a key\'s tune uphill.');
    await d.climb(second, 0.6);
    film.say('Found out of turn', 'It is the second key, so it does not count yet. But now the player knows where it is.');
    await d.wait(3.0);
    film.say('Listen, climb, remember', 'Find the first key, come back to the remembered one, then climb to the last. Sped up.');
    await d.climb(first, 0.5);
    await d.wait(0.6);
    await d.climb(second, 0.5);
    await d.wait(0.6);
    await d.climb(third, 0.5);
    await d.wait(3.2);
  },

  /** A simulated beginner on t2-a (seeded), recorded for the analysis. */
  async 'beginner'(env) {
    return simulated(env, 'beginner', 0.1, 'A beginner wanders', 'A simulated player that mostly ignores the sound. Sped up.');
  },

  async 'expert'(env) {
    return simulated(env, 'expert', 1, 'After practice: listen and climb', 'The same stage, a simulated player that follows the sound. Sped up.');
  },

  /** Both recorded paths on the unfolded sphere. */
  async 'paths'(env) {
    const { film, input } = env;
    const f = stage('t2-a');
    const board = document.createElement('div');
    board.className = 'board';
    const pair = document.createElement('div');
    pair.className = 'pair';
    board.append(pair);
    film.root.append(board);
    const runs = (['beginner', 'expert'] as const).map((name) => {
      const s = input[name];
      const clicks = s.events.flatMap((e) => (e.type === 'click' ? [e.result.cell] : []));
      const fig = document.createElement('figure');
      const c = document.createElement('canvas');
      const cap = document.createElement('figcaption');
      cap.innerHTML = `${name === 'beginner' ? 'Beginner' : 'After practice'}: <b>${clicks.length}</b> clicks`;
      fig.append(c, cap);
      pair.append(fig);
      return { c, clicks };
    });
    film.say('Two paths through the same stage', 'Every turn and click is recorded. Here each line joins the clicks on the unfolded sphere; red squares are the keys.');
    const t0 = performance.now();
    const dur = 4.5;
    for (;;) {
      const k = Math.min(1, (performance.now() - t0) / 1000 / dur);
      for (const r of runs) {
        const m = drawStageMap(r.c, f);
        const g = m.ctx;
        const n = Math.max(1, Math.round(k * r.clicks.length));
        const pts = r.clicks.slice(0, n).map((cell) => {
          const q = cellRect(m.world, cell);
          return [(q.x + q.size / 2) * m.u, (q.y + q.size / 2) * m.u] as const;
        });
        g.strokeStyle = 'rgba(242, 193, 78, 0.9)';
        g.lineWidth = 2;
        g.beginPath();
        pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.stroke();
        g.fillStyle = '#f2c14e';
        for (const [x, y] of pts) g.fillRect(x - 3, y - 3, 6, 6);
      }
      if (k >= 1) break;
      await new Promise((res) => requestAnimationFrame(res));
    }
    await new Promise((res) => setTimeout(res, 4500));
  },
};

async function simulated(env: SceneEnv, pid: string, skill: number, title: string, body: string): Promise<SessionFile> {
  const { game } = newGame(env, ['t2-a']);
  const recorder = new Recorder(game, pid, [stage('t2-a')]);
  recorder.start();
  game.events.emit({ type: 'session-start', participant: pid, stages: ['t2-a'] });
  let clicks = 0;
  env.film.count('Clicks', 0);
  game.events.on((e) => {
    if (e.type === 'click') env.film.count('Clicks', ++clicks);
  });
  env.film.say(title, body);
  const player = new DemoPlayer(game, 3, [skill]);
  void player.run();
  await game.play();
  game.events.emit({ type: 'session-end' });
  player.stop();
  await new Promise((res) => setTimeout(res, 1500));
  return recorder.file();
}
