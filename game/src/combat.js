// The fight itself: attacks, hitboxes, blocks, hitstop, meter and projectiles.
// One fixed step: move the fighters, advance their attacks, and resolve any hitbox
// that is live this frame. Returns what happened as bit flags, so the world can play
// the right sound and banner without knowing how a hit works.
import {
  FIELD, GRAVITY, HITSTOP_HEAVY, HITSTOP_LIGHT, HITSTOP_SPECIAL, MAX_HP, MAX_METER,
  SPECIAL_COST, STEP, WALK_SPEED,
} from './config.js';
import { POSE_ATTACK, POSE_BLOCKSTUN, POSE_HITSTUN, POSE_KO } from './fighters.js';

export const EVENT_HIT = 1;
export const EVENT_BLOCK = 2;
export const EVENT_KO = 4;
export const EVENT_SPECIAL = 8;
export const EVENT_PROJECTILE = 16;

const FRAMES = 1 / 60;

function overlaps(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

/** The live hitbox of an attack in its active frames, in world coordinates. */
export function attackBox(fighter) {
  const move = fighter.attack.move;
  const front = fighter.facing > 0 ? fighter.x + fighter.width : fighter.x - move.reach;
  const crouch = fighter.attack.crouch ? 26 : 0;
  return {
    x: front,
    y: fighter.y - fighter.height + crouch,
    width: move.reach,
    height: fighter.attack.kind === 'heavy' ? 96 : 70,
  };
}

/** Start an attack if the fighter is free to act; returns true when it begins. */
export function startAttack(fighter, kind) {
  if (fighter.pose === POSE_KO) return false;
  if (fighter.airborne) return false;
  if (fighter.pose === POSE_ATTACK || fighter.pose === POSE_HITSTUN || fighter.pose === POSE_BLOCKSTUN) return false;
  const move = fighter.def.moves[kind];
  if (kind === 'special' && fighter.meter < SPECIAL_COST) return false;
  if (kind === 'special') fighter.meter -= SPECIAL_COST;
  fighter.attack = { kind, move, frame: 0, crouch: fighter.crouching };
  fighter.attackHit = false;
  fighter.pose = POSE_ATTACK;
  fighter.poseTime = 0;
  fighter.vx = 0;
  return true;
}

/**
 * Resolve one live hitbox against the defender. A blocking defender who faces the
 * attack takes chip damage and blockstun; anyone else takes the full hit, hitstun
 * and pushback. A hit lands once per swing. Returns an EVENT_* flag, or 0.
 */
export function resolveHit(attacker, defender, world) {
  if (!attacker.attack || attacker.attackHit) return 0;
  const move = attacker.attack.move;
  const frame = attacker.attack.frame;
  if (frame < move.startup || frame >= move.startup + move.active) return 0;
  const box = attackBox(attacker);
  const body = { x: defender.x, y: defender.y - defender.height, width: defender.width, height: defender.height };
  if (!overlaps(box, body)) return 0;
  attacker.attackHit = true;

  const blocking = defender.blocking && !defender.airborne && defender.facing === -attacker.facing;
  if (blocking) {
    defender.hp = Math.max(1, defender.hp - 1);
    defender.pose = POSE_BLOCKSTUN;
    defender.poseTime = 0;
    defender.attackStun = move.blockstun;
    defender.blocked = true;
    defender.vx = attacker.facing * move.pushback * 0.5;
    attacker.meter = Math.min(MAX_METER, attacker.meter + move.meter * 0.5);
    defender.meter = Math.min(MAX_METER, defender.meter + 3);
    world.hitstop = Math.max(world.hitstop, 2);
    world.sparks.push(makeSpark(box, attacker, 'block'));
    return EVENT_BLOCK;
  }

  defender.hp = Math.max(0, defender.hp - move.damage);
  defender.pose = POSE_HITSTUN;
  defender.poseTime = 0;
  defender.attackStun = move.hitstun;
  defender.vx = attacker.facing * move.pushback;
  defender.flash = 5;
  attacker.meter = Math.min(MAX_METER, attacker.meter + move.meter);
  defender.meter = Math.min(MAX_METER, defender.meter + move.damage * 0.6);
  const stop = attacker.attack.kind === 'special' ? HITSTOP_SPECIAL : attacker.attack.kind === 'heavy' ? HITSTOP_HEAVY : HITSTOP_LIGHT;
  world.hitstop = Math.max(world.hitstop, stop);
  world.sparks.push(makeSpark(box, attacker, 'hit'));
  spawnBurst(world, box.x + (attacker.facing > 0 ? box.width : 0), box.y + box.height / 2, attacker.def.glow, 14);
  if (defender.hp === 0) {
    defender.pose = POSE_KO;
    defender.poseTime = 0;
    defender.vy = -420;
    defender.airborne = true;
    return EVENT_HIT | EVENT_KO;
  }
  return EVENT_HIT;
}

function makeSpark(box, attacker, kind) {
  return {
    x: box.x + (attacker.facing > 0 ? box.width : 0),
    y: box.y + box.height / 2,
    life: 6,
    kind,
    facing: attacker.facing,
  };
}

/** A burst of embers/sparks at a point, for hits and special moves. */
export function spawnBurst(world, x, y, color, count) {
  for (let i = 0; i < count; i += 1) {
    const angle = world.random() * Math.PI * 2;
    const speed = 120 + world.random() * 320;
    world.particles.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 80,
      life: 0.35 + world.random() * 0.35,
      maxLife: 0.7,
      size: 2 + world.random() * 4,
      color,
    });
  }
}

/** A fireball: travels across the stage, one hit, then bursts. Reuses a free slot. */
export function spawnFireball(world, owner) {
  const p = world.projectiles.find((slot) => !slot.active);
  if (!p) return 0;
  p.active = true;
  p.owner = owner;
  p.x = owner.facing > 0 ? owner.x + owner.width + 8 : owner.x - 52;
  p.y = owner.y - owner.height * 0.62;
  p.vx = owner.facing * 620;
  p.width = 44;
  p.height = 34;
  p.damage = 16;
  p.hit = false;
  p.life = 2.2;
  p.color = owner.def.glow;
  return EVENT_PROJECTILE;
}

/** Resolve projectiles against their target; a blocked fireball still chips. */
export function stepProjectiles(world, dt) {
  let events = 0;
  for (const p of world.projectiles) {
    if (!p.active) continue;
    p.x += p.vx * dt;
    p.life -= dt;
    if (p.life <= 0 || p.x < -60 || p.x > FIELD.width + 60) {
      p.active = false;
      continue;
    }
    const target = p.owner.index === 0 ? world.fighters[1] : world.fighters[0];
    const body = { x: target.x, y: target.y - target.height, width: target.width, height: target.height };
    if (p.hit || !overlaps(p, body)) continue;
    p.hit = true;
    p.active = false;
    const blocking = target.blocking && !target.airborne && target.facing === -p.owner.facing;
    if (blocking) {
      target.hp = Math.max(1, target.hp - 2);
      target.pose = POSE_BLOCKSTUN;
      target.poseTime = 0;
      target.attackStun = 15;
      target.vx = p.owner.facing * 160;
      world.hitstop = Math.max(world.hitstop, 3);
      events |= EVENT_BLOCK;
    } else {
      target.hp = Math.max(0, target.hp - p.damage);
      target.pose = POSE_HITSTUN;
      target.poseTime = 0;
      target.attackStun = 24;
      target.vx = p.owner.facing * 320;
      target.flash = 5;
      target.meter = Math.min(MAX_METER, target.meter + 8);
      p.owner.meter = Math.min(MAX_METER, p.owner.meter + 10);
      world.hitstop = Math.max(world.hitstop, HITSTOP_SPECIAL);
      spawnBurst(world, p.x + p.width / 2, p.y + p.height / 2, p.color, 18);
      if (target.hp === 0) {
        target.pose = POSE_KO;
        target.poseTime = 0;
        target.vy = -420;
        target.airborne = true;
        events |= EVENT_HIT | EVENT_KO;
      } else {
        events |= EVENT_HIT;
      }
    }
  }
  return events;
}

/**
 * Advance one fighter one fixed step: gravity, ground, walking, and the attack
 * clock. The world's hit resolution runs after both fighters have moved.
 */
export function stepFighter(fighter, input, dt) {
  fighter.poseTime += dt;
  if (fighter.flash > 0) fighter.flash -= 1;
  if (fighter.pose === POSE_KO) {
    if (fighter.airborne) {
      fighter.vy += GRAVITY * dt;
      fighter.y += fighter.vy * dt;
      if (fighter.y >= FIELD.groundY) {
        fighter.y = FIELD.groundY;
        fighter.vy = 0;
        fighter.airborne = false;
      }
    }
    fighter.x += fighter.vx * dt;
    fighter.vx *= 0.86;
    return;
  }
  const stunFrames = fighter.attackStun ?? 0;
  if ((fighter.pose === POSE_HITSTUN || fighter.pose === POSE_BLOCKSTUN) && fighter.poseTime * 60 >= stunFrames) {
    fighter.pose = fighter.airborne ? 'jump' : 'idle';
    fighter.poseTime = 0;
  }
  // Gravity always applies, even mid-attack or mid-stun: a fighter who leaves the
  // ground always comes back down, whatever else they are doing.
  if (fighter.airborne) {
    fighter.vy += GRAVITY * dt;
    fighter.y += fighter.vy * dt;
    if (fighter.y >= FIELD.groundY) {
      fighter.y = FIELD.groundY;
      fighter.vy = 0;
      fighter.airborne = false;
      if (fighter.pose === 'jump') {
        fighter.pose = 'idle';
        fighter.poseTime = 0;
      }
    }
  }
  if (fighter.pose === POSE_HITSTUN || fighter.pose === POSE_BLOCKSTUN) {
    fighter.x += fighter.vx * dt;
    fighter.vx *= 0.86;
    fighter.x = Math.max(20, Math.min(FIELD.width - 20 - fighter.width, fighter.x));
    return;
  }

  if (fighter.attack) {
    fighter.attack.frame += 1;
    const move = fighter.attack.move;
    const total = move.startup + move.active + move.recovery;
    // The special's effect fires once, at the end of its startup.
    if (fighter.attack.kind === 'special' && fighter.attack.frame === move.startup) {
      fighter.specialFired = true;
    }
    if (fighter.attack.frame >= total) {
      fighter.attack = null;
      fighter.specialFired = false;
      fighter.pose = fighter.airborne ? 'jump' : 'idle';
      fighter.poseTime = 0;
    }
    fighter.x = Math.max(20, Math.min(FIELD.width - 20 - fighter.width, fighter.x));
    return;
  }

  // Free to act: walk, jump, crouch, block.
  fighter.crouching = input.down && !fighter.airborne;
  fighter.blocking = input.down && !fighter.airborne;
  fighter.pose = fighter.airborne ? 'jump' : fighter.blocking ? 'block' : fighter.crouching ? 'crouch' : input.move !== 0 ? 'walk' : 'idle';
  if (input.move !== 0 && !fighter.blocking) {
    fighter.x += input.move * fighter.def.walkSpeed * dt;
    fighter.walkPhase += dt * 11;
  }
  if (input.jump && !fighter.airborne) {
    fighter.vy = -fighter.def.jumpSpeed;
    fighter.airborne = true;
    fighter.pose = 'jump';
  }
  fighter.x = Math.max(20, Math.min(FIELD.width - 20 - fighter.width, fighter.x));
}

/** Keep the two fighters from walking through each other. */
export function separateFighters(a, b) {
  const overlap = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  if (overlap <= 0 || a.airborne || b.airborne) return;
  if (a.pose === POSE_KO || b.pose === POSE_KO) return;
  const push = overlap / 2 + 1;
  if (a.x < b.x) {
    a.x = Math.max(20, a.x - push);
    b.x = Math.min(FIELD.width - 20 - b.width, b.x + push);
  } else {
    a.x = Math.min(FIELD.width - 20 - a.width, a.x + push);
    b.x = Math.max(20, b.x - push);
  }
}

/** Whirlwind: Zephyr spins in place, hitting anything in reach several times. */
export function whirlwindHit(world, owner) {
  const target = owner.index === 0 ? world.fighters[1] : world.fighters[0];
  const box = {
    x: owner.facing > 0 ? owner.x - 20 : owner.x + owner.width - 130,
    y: owner.y - owner.height,
    width: 150,
    height: owner.height,
  };
  const body = { x: target.x, y: target.y - target.height, width: target.width, height: target.height };
  if (!overlaps(box, body) || target.hp === 0) return 0;
  const blocking = target.blocking && !target.airborne && target.facing === -owner.facing;
  if (blocking) {
    target.hp = Math.max(1, target.hp - 1);
    target.pose = POSE_BLOCKSTUN;
    target.poseTime = 0;
    target.vx = owner.facing * 90;
    world.hitstop = Math.max(world.hitstop, 2);
    return EVENT_BLOCK;
  }
  target.hp = Math.max(0, target.hp - 4);
  target.pose = POSE_HITSTUN;
  target.poseTime = 0;
  target.attackStun = 12;
  target.vx = owner.facing * 140;
  target.flash = 4;
  owner.meter = Math.min(MAX_METER, owner.meter + 4);
  spawnBurst(world, target.x + target.width / 2, target.y - target.height / 2, owner.def.glow, 6);
  if (target.hp === 0) {
    target.pose = POSE_KO;
    target.poseTime = 0;
    target.vy = -420;
    target.airborne = true;
    return EVENT_HIT | EVENT_KO;
  }
  return EVENT_HIT;
}

export { FRAMES, MAX_HP };
