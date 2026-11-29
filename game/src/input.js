// Keyboard and pointer input for two players on one keyboard, plus the menu keys.
// Held keys give movement and block; attack keys are one-shot presses, queued as flags
// and taken once by the loop, so a press between two frames is never lost or counted
// twice. The world buffers attack presses for a few frames, so an input pressed just
// before recovery ends still comes out when the fighter is free.
import { FIELD } from './config.js';

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_REMATCH = 4;

/** P1: A/D move, W jump, S block/crouch, F light, G heavy, H special. */
const P1_LEFT = 'KeyA';
const P1_RIGHT = 'KeyD';
const P1_JUMP = 'KeyW';
const P1_DOWN = 'KeyS';
const P1_LIGHT = 'KeyF';
const P1_HEAVY = 'KeyG';
const P1_SPECIAL = 'KeyH';

/** P2: arrows move/jump/block, K light, L heavy, ; (or O) special. */
const P2_LEFT = 'ArrowLeft';
const P2_RIGHT = 'ArrowRight';
const P2_JUMP = 'ArrowUp';
const P2_DOWN = 'ArrowDown';
const P2_LIGHT = 'KeyK';
const P2_HEAVY = 'KeyL';
const P2_SPECIAL = new Set(['Semicolon', 'KeyO']);

const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const REMATCH = new Set(['KeyR']);
const MUTE = new Set(['KeyM']);

export function createInput(target) {
  const held = new Set();
  const pressed = new Set();
  let actions = 0;

  function press(code) {
    if (code === P1_LEFT || code === P1_RIGHT || code === P1_DOWN
      || code === P2_LEFT || code === P2_RIGHT || code === P2_DOWN) {
      held.add(code);
      return;
    }
    if (code === P1_JUMP || code === P2_JUMP) {
      pressed.add(code);
      return;
    }
    if (code === P1_LIGHT || code === P1_HEAVY || code === P1_SPECIAL
      || code === P2_LIGHT || code === P2_HEAVY || P2_SPECIAL.has(code)) {
      pressed.add(code);
    }
  }

  window.addEventListener('keydown', (event) => {
    const code = event.code;
    if (CONFIRM.has(code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (REMATCH.has(code)) {
      if (!event.repeat) actions |= ACTION_REMATCH;
    } else if (MUTE.has(code)) {
      if (!event.repeat) actions |= 8;
    } else if (!event.repeat) {
      press(code);
    }
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    held.delete(event.code);
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    held.clear();
    pressed.clear();
  });
  target.addEventListener('pointerdown', () => {
    actions |= ACTION_CONFIRM;
  });

  function playerInput(left, right, jump, down, light, heavy, special) {
    return {
      move: (held.has(right) ? 1 : 0) - (held.has(left) ? 1 : 0),
      jump: pressed.has(jump),
      down: held.has(down),
      light: pressed.has(light),
      heavy: pressed.has(heavy),
      special: special instanceof Set ? [...special].some((c) => pressed.has(c)) : pressed.has(special),
    };
  }

  return {
    /** The two fighters' held + just-pressed inputs; call once per frame. */
    takeInputs() {
      const inputs = [
        playerInput(P1_LEFT, P1_RIGHT, P1_JUMP, P1_DOWN, P1_LIGHT, P1_HEAVY, P1_SPECIAL),
        playerInput(P2_LEFT, P2_RIGHT, P2_JUMP, P2_DOWN, P2_LIGHT, P2_HEAVY, P2_SPECIAL),
      ];
      pressed.clear();
      return inputs;
    },
    /** The one-shot menu presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}

/** A neutral input (no keys) for scripted scenes and the autopilot's idle frames. */
export function neutralInput() {
  return { move: 0, jump: false, down: false, light: false, heavy: false, special: false };
}
