// Every tuning number and colour in one place. The arena is a fixed 1280x720 logical
// area; the renderer scales it to the window, so no rule below depends on screen size.
// EMBERGALE CLASH: Braz (ember brawler, P1) vs Zephyr (gale blade dancer, P2).

export const FIELD = { width: 1280, height: 720, groundY: 600 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const GRAVITY = 2600;
export const WALK_SPEED = 300;
export const JUMP_SPEED = 980;
export const ROUND_TIME = 60;
export const ROUNDS_TO_WIN = 2;
export const MAX_HP = 100;
export const MAX_METER = 100;
export const SPECIAL_COST = 50;

/** Frames of freeze on a clean hit (hitstop): the punch lands, the world holds its breath. */
export const HITSTOP_LIGHT = 4;
export const HITSTOP_HEAVY = 7;
export const HITSTOP_SPECIAL = 9;

/** How long the KO slow-motion lasts, in seconds. */
export const KO_SLOWMO = 1.1;

/**
 * One move: startup frames before the hitbox appears, active frames it can hit,
 * recovery frames before the fighter can act again, reach in pixels from the
 * fighter's front edge, damage, stun on hit / on block, pushback, and meter gained.
 */
function move(startup, active, recovery, reach, damage, hitstun, blockstun, pushback, meter) {
  return { startup, active, recovery, reach, damage, hitstun, blockstun, pushback, meter };
}

export const FIGHTERS = {
  braz: {
    id: 'braz',
    name: 'BRAZ',
    title: 'Ember Brawler',
    body: '#e8542f',
    dark: '#8f2a12',
    glow: '#ffb347',
    accent: '#ffd23e',
    height: 196,
    width: 74,
    walkSpeed: 285,
    jumpSpeed: 960,
    // Short arms, heavy fists: fast jab, a huge uppercut, a fireball that travels.
    moves: {
      light: move(6, 4, 10, 78, 5, 13, 8, 90, 8),
      heavy: move(14, 5, 22, 96, 12, 21, 13, 260, 12),
      special: move(16, 0, 26, 0, 16, 24, 15, 320, 0),
    },
    specialKind: 'fireball',
  },
  zephyr: {
    id: 'zephyr',
    name: 'ZEPHYR',
    title: 'Gale Blade Dancer',
    body: '#1fb6a6',
    dark: '#0d5c55',
    glow: '#7df0e2',
    accent: '#b8fff4',
    height: 188,
    width: 62,
    walkSpeed: 330,
    jumpSpeed: 1010,
    // Long blade, quick feet: the slash out-ranges Braz, the whirlwind spins in place.
    moves: {
      light: move(7, 4, 11, 108, 5, 13, 8, 80, 8),
      heavy: move(15, 6, 24, 128, 11, 20, 13, 240, 12),
      special: move(13, 14, 28, 110, 4, 12, 8, 120, 0),
    },
    specialKind: 'whirlwind',
  },
};

export const PALETTE = {
  backdrop: '#17101f',
  skyTop: '#2b1b4d',
  skyMid: '#7a2d5e',
  skyLow: '#e8542f',
  sun: '#ffd23e',
  mountainFar: '#4a2b63',
  mountainNear: '#33204a',
  ground: '#3a2b33',
  groundLine: '#5c4038',
  platform: '#4a3540',
  torch: '#ff9a3c',
  text: '#f7f0e6',
  muted: '#c9b8a8',
  p1: '#e8542f',
  p2: '#1fb6a6',
  hpFull: '#ffd23e',
  hpEmpty: '#3a1f24',
  hpLag: '#ff5a4e',
  meter: '#7df0e2',
  meterReady: '#ffd23e',
  spark: '#ffe9a8',
  banner: '#ffd23e',
  panel: 'rgba(20, 12, 28, 0.82)',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the match wins are kept between visits (this browser only). */
export const WINS_KEY = 'embergale-clash.wins';
