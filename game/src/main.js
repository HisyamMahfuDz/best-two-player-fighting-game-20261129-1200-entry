// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between title, intro, fight, round end and match end, with a
// pause on top of the fight. Sounds play on the events the world returns.
//
// ?seed=N fixes the match. ?shot=title|play|special|ko (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a
// screenshot. window.__fight exposes the live state for playtesting.
import { STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_BLOCK, EVENT_HIT, EVENT_KO, EVENT_PROJECTILE, EVENT_SPECIAL, PHASE_FIGHT, PHASE_INTRO, PHASE_MATCH_END, PHASE_ROUND_END, PHASE_TITLE } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, ACTION_REMATCH, createInput, neutralInput } from './input.js';
import { createRenderer } from './render.js';
import { SoundFX } from './audio.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const game = createWorld(createRandom(seed));
const { state, fighters, world } = game;
const renderer = createRenderer(canvas);
const sound = new SoundFX();

function readWins() {
  try {
    return Number.parseInt(window.localStorage.getItem('embergale-clash.wins') ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveWins(value) {
  try {
    window.localStorage.setItem('embergale-clash.wins', String(value));
  } catch {
    // Storage can be off (private windows): the count then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, game);
  let painted = 0;
  function paint() {
    renderer.draw(world, scene.screen, scene.time);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else {
      window.__shotReady = true;
      window.__shotInfo = scene.info;
      window.__shotScreen = scene.screen;
      window.__shotBanner = state.banner;
    }
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let paused = false;
  let wins = readWins();
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes and each hit.
  function announce(message) {
    status.textContent = message;
  }

  function playEvent(events) {
    if (events & EVENT_KO) sound.ko();
    else if (events & EVENT_HIT) sound.heavy();
    else if (events & EVENT_BLOCK) sound.block();
    if (events & EVENT_PROJECTILE) sound.fireball();
    if (events & EVENT_SPECIAL) sound.special();
  }

  function startMatch() {
    sound.ensure();
    sound.click();
    game.startMatch();
    announce(`Round 1. ${fighters[0].def.name} versus ${fighters[1].def.name}.`);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;

    const actions = input.takeActions();
    if (actions & 8) {
      const muted = sound.toggleMute();
      announce(muted ? 'Muted.' : 'Sound on.');
    }
    if (actions & ACTION_PAUSE && state.phase === PHASE_FIGHT) {
      paused = !paused;
      announce(paused ? 'Paused.' : 'Playing.');
    }
    if (actions & ACTION_REMATCH && (state.phase === PHASE_MATCH_END || state.phase === PHASE_ROUND_END || paused)) {
      startMatch();
      paused = false;
    }
    if (actions & ACTION_CONFIRM) {
      sound.ensure();
      if (state.phase === PHASE_TITLE || state.phase === PHASE_MATCH_END) startMatch();
      else if (paused) paused = false;
    }

    const inputs = input.takeInputs();
    if (!paused && state.phase !== PHASE_TITLE) {
      while (accumulator >= STEP && state.phase !== PHASE_TITLE) {
        const before = state.phase;
        const events = game.step(STEP, state.phase === PHASE_FIGHT ? inputs : [neutralInput(), neutralInput()]);
        playEvent(events);
        if (before === PHASE_FIGHT && state.phase === PHASE_ROUND_END && state.roundWinner >= 0) {
          announce(`${fighters[state.roundWinner].def.name} takes round ${state.round}.`);
        }
        if (before === PHASE_ROUND_END && state.phase === PHASE_MATCH_END) {
          wins += 1;
          saveWins(wins);
          sound.bell();
          announce(`${fighters[state.matchWinner].def.name} wins the match.`);
        }
        if (before === PHASE_INTRO && state.phase === PHASE_FIGHT) sound.round();
        accumulator -= STEP;
      }
    } else if (state.phase === PHASE_TITLE) {
      while (accumulator >= STEP) {
        game.step(STEP, [neutralInput(), neutralInput()]);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }

    renderer.draw(world, paused ? 'paused' : state.phase, world.time);
  }

  // Leaving the tab pauses a running fight rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state.phase === PHASE_FIGHT) {
      paused = true;
      announce('Paused.');
    }
  });

  // Live state for the playtest harness: phase, health, meter, rounds, timer.
  window.__fight = {
    get phase() { return paused ? 'paused' : state.phase; },
    get round() { return state.round; },
    get timer() { return state.timer; },
    get banner() { return state.banner; },
    get p1() { return snapshotFighter(fighters[0]); },
    get p2() { return snapshotFighter(fighters[1]); },
    get projectiles() { return world.projectiles.filter((p) => p.active).length; },
    get particles() { return world.particles.length; },
    get wins() { return wins; },
  };
  function snapshotFighter(f) {
    return {
      hp: f.hp,
      meter: Math.floor(f.meter),
      roundsWon: f.roundsWon,
      pose: f.pose,
      x: Math.round(f.x),
      y: Math.round(f.y),
      attack: f.attack ? f.attack.kind : null,
    };
  }

  announce('Embergale Clash. Two players, one keyboard. Press Enter or click to begin.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
