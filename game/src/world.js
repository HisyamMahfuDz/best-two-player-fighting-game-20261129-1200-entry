// The match: two fighters, a best-of-3, a 60-second clock. The world owns the phase
// machine (title, intro, fight, round end, match end), the round timer, hitstop and
// KO slow-motion, and the sparks and particles. It knows nothing about drawing or keys.
import {
  FIELD, KO_SLOWMO, MAX_HP, ROUND_TIME, ROUNDS_TO_WIN, STEP,
} from './config.js';
import { createFighter, POSE_KO, POSE_WIN, resetFighterForMatch, resetFighterForRound } from './fighters.js';
import {
  EVENT_BLOCK, EVENT_HIT, EVENT_KO, EVENT_PROJECTILE, EVENT_SPECIAL, resolveHit, separateFighters,
  spawnFireball, startAttack, stepFighter, stepProjectiles, whirlwindHit,
} from './combat.js';

export const PHASE_TITLE = 'title';
export const PHASE_INTRO = 'intro';
export const PHASE_FIGHT = 'fight';
export const PHASE_ROUND_END = 'roundEnd';
export const PHASE_MATCH_END = 'matchEnd';

export { EVENT_BLOCK, EVENT_HIT, EVENT_KO, EVENT_PROJECTILE, EVENT_SPECIAL };

/** Frames an attack press is remembered, so a press just before recovery still comes out. */
const INPUT_BUFFER_FRAMES = 10;

export function createWorld(random) {
  const fighters = [createFighter('braz', 0), createFighter('zephyr', 1)];
  const state = {
    phase: PHASE_TITLE,
    phaseTime: 0,
    round: 1,
    timer: ROUND_TIME,
    timerFlash: 0,
    hitstop: 0,
    slowmo: 0,
    timeScale: 1,
    banner: '',
    bannerSub: '',
    matchWinner: -1,
    roundWinner: -1,
    drawRound: false,
    totalWins: 0,
  };
  const world = {
    fighters,
    state,
    random,
    particles: [],
    sparks: [],
    projectiles: [],
    hitstop: 0,
    time: 0,
  };
  // Projectiles are pre-allocated so the fight never allocates mid-round.
  for (let i = 0; i < 4; i += 1) world.projectiles.push({ active: false, owner: null, x: 0, y: 0, vx: 0, width: 44, height: 34, damage: 16, hit: false, life: 0, color: '#fff' });
  const buffers = [{ light: 0, heavy: 0, special: 0 }, { light: 0, heavy: 0, special: 0 }];

  function startMatch() {
    for (const f of fighters) resetFighterForMatch(f);
    state.round = 1;
    state.matchWinner = -1;
    state.roundWinner = -1;
    state.drawRound = false;
    beginRound();
  }

  function beginRound() {
    for (const f of fighters) resetFighterForRound(f);
    state.phase = PHASE_INTRO;
    state.phaseTime = 0;
    state.timer = ROUND_TIME;
    state.banner = `ROUND ${state.round}`;
    state.bannerSub = 'First to 2 rounds takes the match';
    state.roundWinner = -1;
    state.drawRound = false;
    world.hitstop = 0;
    world.slowmo = 0;
    world.timeScale = 1;
    for (const p of world.projectiles) p.active = false;
    world.particles.length = 0;
    world.sparks.length = 0;
  }

  function endRound(winnerIndex, byKo) {
    state.phase = PHASE_ROUND_END;
    state.phaseTime = 0;
    state.roundWinner = winnerIndex;
    if (winnerIndex >= 0) {
      fighters[winnerIndex].roundsWon += 1;
      fighters[winnerIndex].pose = POSE_WIN;
      fighters[winnerIndex].poseTime = 0;
      fighters[winnerIndex].attack = null;
      state.banner = byKo ? 'K.O.!' : 'TIME UP';
      state.bannerSub = `${fighters[winnerIndex].def.name} takes Round ${state.round}`;
    } else {
      state.banner = 'DOUBLE K.O.';
      state.bannerSub = `Round ${state.round} is a draw — fought again`;
    }
  }

  function endMatch(winnerIndex) {
    state.phase = PHASE_MATCH_END;
    state.phaseTime = 0;
    state.matchWinner = winnerIndex;
    state.banner = `${fighters[winnerIndex].def.name} WINS`;
    state.bannerSub = 'Press R or click for a rematch';
    fighters[winnerIndex].pose = POSE_WIN;
    fighters[winnerIndex].poseTime = 0;
    fighters[winnerIndex].attack = null;
  }

  /** Idle drift behind the title screen: both fighters shadow-box in place. */
  function titleStep(dt) {
    world.time += dt;
    for (const f of fighters) {
      f.poseTime += dt;
      f.walkPhase += dt * 2;
    }
    updateParticles(dt);
  }

  function updateParticles(dt) {
    for (let i = world.particles.length - 1; i >= 0; i -= 1) {
      const p = world.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        world.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 500 * dt;
    }
    for (let i = world.sparks.length - 1; i >= 0; i -= 1) {
      world.sparks[i].life -= 1;
      if (world.sparks[i].life <= 0) world.sparks.splice(i, 1);
    }
  }

  /**
   * One fixed step of the fight. `inputs` is [{move, jump, down, light, heavy,
   * special}, ...] for the two fighters. Returns EVENT_* flags for sound and banners.
   */
  function fightStep(dt, inputs) {
    let events = 0;
    world.time += dt;
    state.timer -= dt;
    if (state.timer <= 0) {
      state.timer = 0;
      const a = fighters[0];
      const b = fighters[1];
      if (a.hp === b.hp) endRound(-1, false);
      else endRound(a.hp > b.hp ? 0 : 1, false);
      return events;
    }

    // Hitstop freezes the fighters (not the sparks): the hit lands, then play resumes.
    if (world.hitstop > 0) {
      world.hitstop -= 1;
      updateParticles(dt);
      return events;
    }
    // KO slow-motion: the world crawls while the loser falls.
    const scale = world.slowmo > 0 ? 0.25 : 1;
    world.timeScale = scale;
    if (world.slowmo > 0) world.slowmo -= dt;
    const sdt = dt * scale;

    for (let i = 0; i < 2; i += 1) {
      const f = fighters[i];
      const input = inputs[i];
      const buf = buffers[i];
      if (input.light) buf.light = INPUT_BUFFER_FRAMES;
      if (input.heavy) buf.heavy = INPUT_BUFFER_FRAMES;
      if (input.special) buf.special = INPUT_BUFFER_FRAMES;
      if (buf.light > 0) buf.light -= 1;
      if (buf.heavy > 0) buf.heavy -= 1;
      if (buf.special > 0) buf.special -= 1;
      if (f.pose !== POSE_KO && !f.attack && f.pose !== 'hitstun' && f.pose !== 'blockstun') {
        if (buf.special > 0 && f.meter >= 50) {
          if (startAttack(f, 'special')) {
            buf.special = 0;
            events |= EVENT_SPECIAL;
          }
        } else if (buf.heavy > 0) {
          if (startAttack(f, 'heavy')) buf.heavy = 0;
        } else if (buf.light > 0) {
          if (startAttack(f, 'light')) buf.light = 0;
        }
      }
      // Face the rival whenever free to turn.
      const other = fighters[1 - i];
      if (!f.attack && f.pose !== POSE_KO) f.facing = other.x >= f.x ? 1 : -1;
    }

    stepFighter(fighters[0], inputs[0], sdt);
    stepFighter(fighters[1], inputs[1], sdt);
    separateFighters(fighters[0], fighters[1]);

    // Fire the special's effect once, at the end of its startup.
    for (const f of fighters) {
      if (f.attack && f.attack.kind === 'special' && f.specialFired && !f.specialDone) {
        f.specialDone = true;
        if (f.def.specialKind === 'fireball') events |= spawnFireball(world, f);
      }
    }
    for (const f of fighters) {
      if (!f.attack) f.specialDone = false;
    }

    // Whirlwind hits repeatedly while it spins.
    for (const f of fighters) {
      if (f.attack && f.attack.kind === 'special' && f.def.specialKind === 'whirlwind') {
        const frame = f.attack.frame;
        if (frame >= f.attack.move.startup && frame < f.attack.move.startup + f.attack.move.active && frame % 4 === 0) {
          events |= whirlwindHit(world, f);
        }
      }
    }

    events |= resolveHit(fighters[0], fighters[1], world);
    events |= resolveHit(fighters[1], fighters[0], world);
    events |= stepProjectiles(world, sdt);

    if (events & EVENT_KO) {
      world.slowmo = KO_SLOWMO;
      const loser = fighters.find((f) => f.hp === 0);
      const winner = fighters.find((f) => f.hp > 0);
      if (loser && winner) endRound(winner.index, true);
      else if (!loser && !winner) endRound(-1, true);
      else {
        // Both at zero on the same frame: a draw, fought again.
        endRound(-1, true);
      }
    }
    updateParticles(sdt);
    return events;
  }

  function step(dt, inputs, phaseOverride) {
    state.phaseTime += dt;
    if (state.phase === PHASE_TITLE) {
      titleStep(dt);
      return 0;
    }
    if (state.phase === PHASE_INTRO) {
      if (state.phaseTime >= 1.5) {
        state.phase = PHASE_FIGHT;
        state.phaseTime = 0;
        state.banner = 'FIGHT!';
        state.bannerSub = '';
      }
      return 0;
    }
    if (state.phase === PHASE_FIGHT) {
      return fightStep(dt, inputs ?? [{ move: 0, jump: false, down: false, light: false, heavy: false, special: false }, { move: 0, jump: false, down: false, light: false, heavy: false, special: false }]);
    }
    if (state.phase === PHASE_ROUND_END) {
      updateParticles(dt);
      if (state.phaseTime >= 2.4) {
        if (state.roundWinner >= 0 && fighters[state.roundWinner].roundsWon >= ROUNDS_TO_WIN) {
          endMatch(state.roundWinner);
        } else {
          if (state.roundWinner >= 0) state.round += 1;
          beginRound();
        }
      }
      return 0;
    }
    if (state.phase === PHASE_MATCH_END) {
      updateParticles(dt);
      return 0;
    }
    return 0;
  }

  return { state, fighters, world, startMatch, beginRound, step, titleStep };
}
