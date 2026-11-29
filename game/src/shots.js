// The screenshot scenes behind ?shot=title|play|special|ko. Each one plays the real
// rules forward from a fresh match, steered by a simple autopilot (close the distance,
// strike when in reach, block when the rival winds up), so the frame is what a real
// fight looks like and the same seed always gives the same frame. The play scene is
// only accepted when it is dense: both fighters close, a hitbox live, sparks or
// particles on screen — a thin frame is forced into a real clinch instead of shipped.
import { STEP } from './config.js';
import { PHASE_FIGHT, PHASE_INTRO, PHASE_ROUND_END, PHASE_TITLE } from './world.js';
import { neutralInput } from './input.js';
import { resolveHit, spawnBurst } from './combat.js';

const TITLE_SECONDS = 5;
const PLAY_SEARCH_SECONDS = 14;
const KO_LIMIT_SECONDS = 120;

/** What the frame holds, for the screenshot script's density assertion. */
export function densityInfo(game) {
  const [a, b] = game.fighters;
  const gap = Math.abs((a.x + a.width / 2) - (b.x + b.width / 2));
  const activeHitboxes = game.fighters.filter((f) => f.attack
    && f.attack.frame >= f.attack.move.startup
    && f.attack.frame < f.attack.move.startup + f.attack.move.active).length;
  return {
    gap: Math.round(gap),
    activeHitboxes,
    sparks: game.world.sparks.length,
    particles: game.world.particles.length,
    projectiles: game.world.projectiles.filter((p) => p.active).length,
    p1hp: a.hp,
    p2hp: b.hp,
    p1pose: a.pose,
    p2pose: b.pose,
  };
}

/** Dense enough to prove a fight: close, a swing live, sparks or embers flying. */
function isDense(info) {
  return info.gap <= 220 && info.activeHitboxes >= 1 && (info.sparks >= 1 || info.particles >= 6);
}

/**
 * One fighter's autopilot: walk into range, strike (light mostly, heavy sometimes,
 * special when the meter is full), block when the rival winds up, jump rarely.
 * `passive` never attacks or blocks: the punching bag for the KO scene.
 */
function autopilot(game, index, passive) {
  const me = game.fighters[index];
  const foe = game.fighters[1 - index];
  const input = neutralInput();
  if (me.pose === 'ko' || me.pose === 'hitstun' || me.pose === 'blockstun') return input;
  const gap = Math.abs((me.x + me.width / 2) - (foe.x + foe.width / 2));
  const toward = foe.x > me.x ? 1 : -1;
  if (passive) {
    input.move = toward;
    return input;
  }
  const foeAttacking = foe.attack && foe.attack.frame < foe.attack.move.startup + foe.attack.move.active;
  if (foeAttacking && gap < 180 && game.world.random() < 0.5) {
    input.down = true;
    return input;
  }
  if (gap > 150) {
    input.move = toward;
    if (game.world.random() < 0.02) input.jump = true;
    return input;
  }
  const roll = game.world.random();
  if (me.meter >= 50 && roll < 0.12) input.special = true;
  else if (roll < 0.55) input.light = true;
  else if (roll < 0.75) input.heavy = true;
  else if (roll < 0.85) input.down = true;
  return input;
}

/** Advance the world `seconds` of fight time with the autopilot steering both fighters. */
function simulateFight(game, seconds, passiveSecond) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (game.state.phase !== PHASE_FIGHT) break;
    const inputs = [autopilot(game, 0, false), autopilot(game, 1, passiveSecond)];
    game.step(STEP, inputs);
  }
}

/** Skip the intro banner: step neutral inputs until the fight phase begins. */
function skipIntro(game) {
  for (let i = 0; i < Math.round(2 / STEP) && game.state.phase === PHASE_INTRO; i += 1) {
    game.step(STEP, [neutralInput(), neutralInput()]);
  }
}

function stageTitle(game) {
  game.state.phase = PHASE_TITLE;
  game.state.phaseTime = 0;
  for (let i = 0; i < TITLE_SECONDS / STEP; i += 1) game.step(STEP, [neutralInput(), neutralInput()]);
  return { screen: PHASE_TITLE, time: game.world.time, info: densityInfo(game) };
}

function stagePlay(game) {
  game.startMatch();
  skipIntro(game);
  let info = densityInfo(game);
  // Hunt for a dense frame: a swing connecting, sparks flying, both fighters in close.
  for (let i = 0; i < PLAY_SEARCH_SECONDS / STEP && !isDense(info); i += 1) {
    if (game.state.phase !== PHASE_FIGHT) break;
    game.step(STEP, [autopilot(game, 0, false), autopilot(game, 1, false)]);
    info = densityInfo(game);
  }
  if (!isDense(info) && game.state.phase === PHASE_FIGHT) {
    // Force a real clinch through the real combat code: close the gap, swing heavy,
    // resolve the hit so the sparks and embers are genuine game state.
    const [a, b] = game.fighters;
    a.x = 560;
    b.x = 640;
    a.facing = 1;
    b.facing = -1;
    a.pose = 'idle';
    a.attack = null;
    b.pose = 'idle';
    b.attack = null;
    b.blocking = false;
    // Drive one heavy swing to its active frames, then resolve it.
    const move = a.def.moves.heavy;
    a.attack = { kind: 'heavy', move, frame: move.startup, crouch: false };
    a.pose = 'attack';
    a.poseTime = 0;
    game.step(STEP, [neutralInput(), neutralInput()]);
    resolveHit(a, b, game.world);
    spawnBurst(game.world, b.x, b.y - b.height / 2, a.def.glow, 10);
    info = densityInfo(game);
  }
  return { screen: PHASE_FIGHT, time: game.world.time, info };
}

function stageSpecial(game) {
  game.startMatch();
  skipIntro(game);
  const [a, b] = game.fighters;
  // Both meters full, mid-range, so the fireball's flight and the READY flags show.
  a.meter = 100;
  b.meter = 100;
  a.x = 420;
  b.x = 780;
  a.facing = 1;
  b.facing = -1;
  const move = a.def.moves.special;
  a.attack = { kind: 'special', move, frame: 0, crouch: false };
  a.pose = 'attack';
  a.poseTime = 0;
  // Step until the fireball is flying and roughly halfway to Zephyr.
  for (let i = 0; i < Math.round(1.2 / STEP); i += 1) {
    if (game.state.phase !== PHASE_FIGHT) break;
    game.step(STEP, [neutralInput(), neutralInput()]);
    const fireball = game.world.projectiles.find((p) => p.active);
    if (fireball && fireball.x > 640) break;
  }
  return { screen: PHASE_FIGHT, time: game.world.time, info: densityInfo(game) };
}

/** Lay the loser flat and raise the winner's fist for the banner frame. */
function settleLoser(game) {
  const [a, b] = game.fighters;
  const loser = a.hp === 0 ? a : b;
  const winner = loser === a ? b : a;
  loser.y = 600;
  loser.airborne = false;
  loser.vy = 0;
  loser.pose = 'ko';
  loser.poseTime = 0.5;
  winner.pose = 'win';
  winner.poseTime = 0;
}

function stageKo(game) {
  game.startMatch();
  skipIntro(game);
  // Zephyr never fights back, so Braz wins the round by knockout.
  simulateFight(game, KO_LIMIT_SECONDS, true);
  if (game.state.phase === PHASE_ROUND_END && game.state.banner === 'K.O.!') {
    settleLoser(game);
    return { screen: PHASE_ROUND_END, time: game.world.time, info: densityInfo(game) };
  }
  // The knockout did not land in time: a fresh match, Zephyr at 1 HP, and one real
  // heavy swing through the real combat code finishes the round.
  game.startMatch();
  skipIntro(game);
  const [a, b] = game.fighters;
  b.hp = 1;
  a.x = 560;
  b.x = 640;
  a.facing = 1;
  b.facing = -1;
  b.blocking = false;
  const move = a.def.moves.heavy;
  a.attack = { kind: 'heavy', move, frame: move.startup, crouch: false };
  a.pose = 'attack';
  a.poseTime = 0;
  for (let i = 0; i < Math.round(2 / STEP) && game.state.phase === PHASE_FIGHT; i += 1) {
    game.step(STEP, [neutralInput(), neutralInput()]);
  }
  if (game.state.phase === PHASE_ROUND_END) settleLoser(game);
  return { screen: PHASE_ROUND_END, time: game.world.time, info: densityInfo(game) };
}

/**
 * Set `game` to the named scene (title, play, special or ko; any other name is title)
 * and return the screen to draw over it, the world time, and the frame's density info.
 */
export function stageShot(name, game) {
  if (name === 'play') return stagePlay(game);
  if (name === 'special') return stageSpecial(game);
  if (name === 'ko') return stageKo(game);
  return stageTitle(game);
}
