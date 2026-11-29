// One fighter's body and state. A fighter is a box on the ground with a facing, a
// health bar, a meter, and a pose machine: idle, walk, jump, crouch, block, attack,
// hitstun, blockstun, knocked out, or celebrating a won round. combat.js decides when
// a pose changes; this file only builds and resets the body.
import { FIELD, FIGHTERS, MAX_HP, MAX_METER } from './config.js';

export const POSE_IDLE = 'idle';
export const POSE_WALK = 'walk';
export const POSE_JUMP = 'jump';
export const POSE_CROUCH = 'crouch';
export const POSE_BLOCK = 'block';
export const POSE_ATTACK = 'attack';
export const POSE_HITSTUN = 'hitstun';
export const POSE_BLOCKSTUN = 'blockstun';
export const POSE_KO = 'ko';
export const POSE_WIN = 'win';

/** Frames a just-hit fighter cannot act, so a jab can link into a heavy. */
export function createFighter(defId, index) {
  const def = FIGHTERS[defId];
  return {
    def,
    index,
    x: index === 0 ? FIELD.width * 0.28 : FIELD.width * 0.72,
    y: FIELD.groundY,
    vx: 0,
    vy: 0,
    facing: index === 0 ? 1 : -1,
    width: def.width,
    height: def.height,
    hp: MAX_HP,
    meter: 0,
    roundsWon: 0,
    pose: POSE_IDLE,
    poseTime: 0,
    attack: null,
    attackHit: false,
    blocked: false,
    airborne: false,
    crouching: false,
    blocking: false,
    walkPhase: 0,
    flash: 0,
    wins: 0,
  };
}

/** Back to the start of a round: full health, feet on the ground, facing the rival. */
export function resetFighterForRound(fighter) {
  fighter.x = fighter.index === 0 ? FIELD.width * 0.28 : FIELD.width * 0.72;
  fighter.y = FIELD.groundY;
  fighter.vx = 0;
  fighter.vy = 0;
  fighter.facing = fighter.index === 0 ? 1 : -1;
  fighter.hp = MAX_HP;
  fighter.pose = POSE_IDLE;
  fighter.poseTime = 0;
  fighter.attack = null;
  fighter.attackHit = false;
  fighter.blocked = false;
  fighter.airborne = false;
  fighter.crouching = false;
  fighter.blocking = false;
  fighter.flash = 0;
}

/** Full reset for a new match: rounds and meter go back to zero too. */
export function resetFighterForMatch(fighter) {
  resetFighterForRound(fighter);
  fighter.meter = 0;
  fighter.roundsWon = 0;
}
