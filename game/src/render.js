// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// arena is scaled to fit the window and centred. Fighters are drawn procedurally from
// their pose (idle, walk, jump, crouch, block, attack, hitstun, KO, win), so every frame
// is the game's own art: Braz the ember brawler, broad and orange with a flame crest;
// Zephyr the gale blade dancer, slim and teal with a flowing scarf and a long blade.
import { FIELD, FONT, MAX_HP, PALETTE, ROUND_TIME } from './config.js';
import { PHASE_FIGHT, PHASE_INTRO, PHASE_MATCH_END, PHASE_ROUND_END, PHASE_TITLE } from './world.js';
import { POSE_ATTACK, POSE_BLOCK, POSE_BLOCKSTUN, POSE_CROUCH, POSE_HITSTUN, POSE_JUMP, POSE_KO, POSE_WALK, POSE_WIN } from './fighters.js';

const TORCHES = [
  { x: 150, y: FIELD.groundY },
  { x: 1130, y: FIELD.groundY },
];

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const shownHp = [MAX_HP, MAX_HP];

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, weight = 700) {
    const key = `${weight}:${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight} ${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function roundRect(x, y, w, h, r) {
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + w, y, x + w, y + h, r);
    context.arcTo(x + w, y + h, x, y + h, r);
    context.arcTo(x, y + h, x, y, r);
    context.arcTo(x, y, x + w, y, r);
    context.closePath();
  }

  function drawStage(time) {
    const sky = context.createLinearGradient(0, 0, 0, FIELD.groundY);
    sky.addColorStop(0, PALETTE.skyTop);
    sky.addColorStop(0.55, PALETTE.skyMid);
    sky.addColorStop(1, PALETTE.skyLow);
    context.fillStyle = sky;
    context.fillRect(0, 0, FIELD.width, FIELD.groundY + 4);
    // Low sun, half-sunk behind the mountains.
    context.fillStyle = PALETTE.sun;
    context.beginPath();
    context.arc(640, 470, 86, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = 'rgba(255, 210, 62, 0.25)';
    context.beginPath();
    context.arc(640, 470, 120, 0, Math.PI * 2);
    context.fill();
    // Far and near mountain ridges.
    context.fillStyle = PALETTE.mountainFar;
    context.beginPath();
    context.moveTo(0, 470);
    context.lineTo(180, 330);
    context.lineTo(360, 450);
    context.lineTo(540, 350);
    context.lineTo(720, 460);
    context.lineTo(900, 340);
    context.lineTo(1080, 450);
    context.lineTo(1280, 360);
    context.lineTo(1280, FIELD.groundY);
    context.lineTo(0, FIELD.groundY);
    context.closePath();
    context.fill();
    context.fillStyle = PALETTE.mountainNear;
    context.beginPath();
    context.moveTo(0, 520);
    context.lineTo(240, 420);
    context.lineTo(480, 510);
    context.lineTo(760, 430);
    context.lineTo(1020, 520);
    context.lineTo(1280, 440);
    context.lineTo(1280, FIELD.groundY);
    context.lineTo(0, FIELD.groundY);
    context.closePath();
    context.fill();
    // Stone platform and its edge.
    context.fillStyle = PALETTE.ground;
    context.fillRect(0, FIELD.groundY, FIELD.width, FIELD.height - FIELD.groundY);
    context.fillStyle = PALETTE.platform;
    context.fillRect(0, FIELD.groundY, FIELD.width, 10);
    context.fillStyle = PALETTE.groundLine;
    for (let x = 40; x < FIELD.width; x += 120) context.fillRect(x, FIELD.groundY + 34, 64, 4);
    // Torches with a flickering flame.
    for (const torch of TORCHES) {
      const flick = Math.sin(time * 9 + torch.x) * 3;
      context.fillStyle = '#2a1c14';
      context.fillRect(torch.x - 5, torch.y - 74, 10, 74);
      context.fillStyle = PALETTE.torch;
      context.beginPath();
      context.ellipse(torch.x, torch.y - 84 + flick * 0.3, 13 + flick * 0.4, 20 + flick, 0, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = PALETTE.sun;
      context.beginPath();
      context.ellipse(torch.x, torch.y - 80, 6, 10 + flick * 0.5, 0, 0, Math.PI * 2);
      context.fill();
    }
    // Banners flanking the arena, hung below the HUD so they never cover a meter.
    for (const bx of [330, 950]) {
      context.fillStyle = bx < 640 ? '#7a2d1e' : '#0d4f48';
      context.fillRect(bx - 26, 150, 52, 110);
      context.fillStyle = 'rgba(255, 210, 62, 0.85)';
      context.beginPath();
      context.moveTo(bx - 26, 260);
      context.lineTo(bx, 234);
      context.lineTo(bx + 26, 260);
      context.lineTo(bx + 26, 150);
      context.lineTo(bx - 26, 150);
      context.closePath();
      context.fill();
      context.fillStyle = bx < 640 ? '#ffd23e' : '#7df0e2';
      context.font = `700 44px ${FONT}`;
      context.textAlign = 'center';
      context.fillText(bx < 640 ? 'B' : 'Z', bx, 212);
    }
  }

  /** One limb: a thick line from (x1,y1) to (x2,y2). */
  function limb(x1, y1, x2, y2, width, color) {
    context.strokeStyle = color;
    context.lineWidth = width;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(x1, y1);
    context.lineTo(x2, y2);
    context.stroke();
  }

  /**
   * Draw one fighter at its feet. All poses share the same body plan — head, torso,
   * two legs, two arms — with the joints moved by pose, so a jab reads as a jab and
   * a block reads as a block even at contact-sheet size.
   */
  function drawFighter(f, time) {
    const def = f.def;
    const cx = f.x + f.width / 2;
    const feetY = f.y;
    const h = f.height;
    const bob = f.pose === 'idle' ? Math.sin(time * 3 + f.index * 2.1) * 3 : 0;
    const flash = f.flash > 0 && Math.floor(time * 30) % 2 === 0;

    // Ground shadow.
    context.fillStyle = 'rgba(0, 0, 0, 0.35)';
    context.beginPath();
    context.ellipse(cx, FIELD.groundY + 8, 52, 9, 0, 0, Math.PI * 2);
    context.fill();

    context.save();
    context.translate(cx, feetY);
    context.scale(f.facing, 1);

    if (f.pose === POSE_KO) {
      // Flat on the ground, stars circling.
      context.rotate(-Math.PI / 2 + 0.12);
      drawBody(f, time, 0, 0, true);
      context.restore();
      context.fillStyle = PALETTE.spark;
      for (let i = 0; i < 3; i += 1) {
        const a = time * 2 + (i * Math.PI * 2) / 3;
        context.beginPath();
        context.arc(cx + Math.cos(a) * 34, feetY - h - 26 + Math.sin(a) * 10, 4, 0, Math.PI * 2);
        context.fill();
      }
      return;
    }

    const crouchDrop = f.pose === POSE_CROUCH || f.pose === POSE_BLOCK ? 26 : 0;
    const lean = f.pose === POSE_HITSTUN || f.pose === POSE_BLOCKSTUN ? -0.22
      : f.pose === POSE_ATTACK && f.attack?.kind === 'heavy' ? 0.18
      : f.pose === POSE_WALK ? 0.06 : 0;
    context.translate(0, -crouchDrop + bob * 0.4);
    context.rotate(lean);
    drawBody(f, time, crouchDrop, bob, flash);
    context.restore();

    // Block shield shimmer, drawn unflipped in world space.
    if (f.pose === POSE_BLOCK || f.pose === POSE_BLOCKSTUN) {
      context.strokeStyle = 'rgba(125, 240, 226, 0.8)';
      context.lineWidth = 4;
      context.beginPath();
      context.arc(cx + f.facing * 44, feetY - h * 0.55, 46, -Math.PI * 0.55, Math.PI * 0.55);
      context.stroke();
    }
  }

  function drawBody(f, time, crouchDrop, bob, flash) {
    const def = f.def;
    const h = f.height;
    const hipY = -h * 0.52;
    const shoulderY = -h * 0.82;
    const headY = -h * 0.92;
    const body = flash ? '#ffffff' : def.body;
    const dark = flash ? '#dddddd' : def.dark;
    const isBraz = def.id === 'braz';
    const walkSwing = f.pose === POSE_WALK ? Math.sin(f.walkPhase) * 22 : 0;
    const airTuck = f.pose === POSE_JUMP ? 18 : 0;

    // Legs.
    const legLen = h * 0.5 - crouchDrop * 0.6;
    limb(-12, hipY, -16 + walkSwing * 0.6, -airTuck, 13, dark);
    limb(12, hipY, 16 - walkSwing * 0.6, -airTuck, 13, dark);
    // Boots.
    context.fillStyle = dark;
    context.fillRect(-24 + walkSwing * 0.6, -14 - airTuck, 18, 12);
    context.fillRect(8 - walkSwing * 0.6, -14 - airTuck, 18, 12);

    // Torso: Braz broad, Zephyr slim.
    context.fillStyle = body;
    roundRect(isBraz ? -30 : -22, shoulderY, isBraz ? 60 : 44, hipY - shoulderY + 8, 12);
    context.fill();
    // Belt / sash.
    context.fillStyle = def.accent;
    context.fillRect(isBraz ? -30 : -22, hipY - 8, isBraz ? 60 : 44, 8);

    // Head.
    context.fillStyle = body;
    context.beginPath();
    context.arc(4, headY, 19, 0, Math.PI * 2);
    context.fill();
    // Headband / flame crest: Braz a flame, Zephyr a scarf tail.
    if (isBraz) {
      context.fillStyle = def.glow;
      context.beginPath();
      context.moveTo(-8, headY - 14);
      context.quadraticCurveTo(2, headY - 44, 10, headY - 16);
      context.quadraticCurveTo(20, headY - 30, 14, headY - 12);
      context.closePath();
      context.fill();
    } else {
      context.fillStyle = def.accent;
      context.fillRect(-16, headY - 6, 34, 7);
      const wave = Math.sin(time * 6 + f.index) * 6;
      context.beginPath();
      context.moveTo(-14, headY - 2);
      context.quadraticCurveTo(-34, headY - 6 + wave, -52, headY + 8 + wave);
      context.quadraticCurveTo(-34, headY + 10 + wave, -14, headY + 4);
      context.closePath();
      context.fill();
    }
    // Eye.
    context.fillStyle = '#17101f';
    context.beginPath();
    context.arc(12, headY - 2, 3, 0, Math.PI * 2);
    context.fill();

    // Arms, by pose.
    const frontX = isBraz ? 26 : 20;
    const backX = isBraz ? -24 : -18;
    if (f.pose === POSE_ATTACK && f.attack) {
      const kind = f.attack.kind;
      const frame = f.attack.frame;
      const move = f.attack.move;
      const extending = frame >= move.startup && frame < move.startup + move.active;
      if (kind === 'light') {
        const reach = extending ? 58 : 18;
        limb(frontX, shoulderY + 6, frontX + reach, shoulderY + 2, 12, body);
        context.fillStyle = dark;
        context.beginPath();
        context.arc(frontX + reach + 6, shoulderY + 2, 11, 0, Math.PI * 2);
        context.fill();
        limb(backX, shoulderY + 8, backX - 10, shoulderY + 26, 11, dark);
      } else if (kind === 'heavy') {
        const up = frame < move.startup ? -46 : 10;
        limb(frontX, shoulderY + 6, frontX + 34, shoulderY + up, 13, body);
        context.fillStyle = dark;
        context.beginPath();
        context.arc(frontX + 40, shoulderY + up, 13, 0, Math.PI * 2);
        context.fill();
        limb(backX, shoulderY + 8, backX - 12, shoulderY + 30, 11, dark);
      } else if (kind === 'special' && isBraz) {
        // Both palms forward, casting the fireball.
        limb(frontX, shoulderY + 6, frontX + 44, shoulderY - 6, 12, body);
        limb(backX, shoulderY + 8, frontX + 40, shoulderY + 14, 11, dark);
        context.fillStyle = def.glow;
        context.beginPath();
        context.arc(frontX + 52, shoulderY + 4, 10 + Math.sin(time * 20) * 3, 0, Math.PI * 2);
        context.fill();
      } else {
        // Zephyr's whirlwind: blade sweeping in a full arc.
        const angle = (frame / Math.max(1, move.startup + move.active)) * Math.PI * 2;
        const bx = Math.cos(angle) * 52;
        const by = shoulderY + Math.sin(angle) * 40;
        limb(frontX, shoulderY + 6, bx, by, 11, body);
        context.strokeStyle = def.accent;
        context.lineWidth = 5;
        context.beginPath();
        context.arc(0, shoulderY - 6, 58, angle - 0.9, angle + 0.9);
        context.stroke();
        limb(backX, shoulderY + 8, backX - 8, shoulderY + 28, 11, dark);
      }
    } else if (f.pose === POSE_BLOCK || f.pose === POSE_BLOCKSTUN) {
      limb(frontX, shoulderY + 6, frontX + 26, shoulderY - 22, 12, body);
      limb(backX, shoulderY + 8, frontX + 22, shoulderY + 6, 11, dark);
    } else if (f.pose === POSE_HITSTUN) {
      limb(frontX, shoulderY + 6, frontX + 30, shoulderY - 30, 11, body);
      limb(backX, shoulderY + 8, backX - 26, shoulderY - 18, 11, dark);
    } else if (f.pose === POSE_WIN) {
      const wave = Math.sin(time * 5) * 6;
      limb(frontX, shoulderY + 6, frontX + 18, shoulderY - 52 + wave, 12, body);
      limb(backX, shoulderY + 8, backX - 16, shoulderY + 24, 11, dark);
    } else {
      // Guard: front fist up, back fist at the hip.
      const guardBob = Math.sin(time * 3 + f.index * 2.1) * 3;
      limb(frontX, shoulderY + 6, frontX + 22, shoulderY - 12 + guardBob, 11, body);
      limb(backX, shoulderY + 8, backX - 6, shoulderY + 24, 11, dark);
    }

    // Zephyr's blade, always at her side except while whirlwinding.
    if (!isBraz && !(f.pose === POSE_ATTACK && f.attack?.kind === 'special')) {
      const bladeAngle = f.pose === POSE_ATTACK && f.attack?.kind === 'heavy' ? -0.7 : 0.5;
      context.save();
      context.translate(frontX + 22, shoulderY - 10);
      context.rotate(bladeAngle);
      context.fillStyle = '#dfe9e6';
      context.fillRect(-2, -58, 5, 58);
      context.fillStyle = def.accent;
      context.fillRect(-4, -4, 9, 8);
      context.restore();
    }
  }

  function drawProjectiles(world) {
    for (const p of world.projectiles) {
      if (!p.active) continue;
      const cx = p.x + p.width / 2;
      const cy = p.y + p.height / 2;
      context.fillStyle = 'rgba(255, 154, 60, 0.35)';
      context.beginPath();
      context.arc(cx - p.vx * 0.02, cy, 30, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = p.color;
      context.beginPath();
      context.arc(cx, cy, 17, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#fff7d6';
      context.beginPath();
      context.arc(cx, cy, 8, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawParticles(world) {
    for (const p of world.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      context.globalAlpha = alpha;
      context.fillStyle = p.color;
      context.beginPath();
      context.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
    for (const s of world.sparks) {
      const cx = s.x;
      const cy = s.y;
      // A bright core, then the starburst: the hit must read at contact-sheet size.
      context.fillStyle = s.kind === 'block' ? 'rgba(125, 240, 226, 0.45)' : 'rgba(255, 233, 168, 0.45)';
      context.beginPath();
      context.arc(cx, cy, 30, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = s.kind === 'block' ? '#7df0e2' : PALETTE.spark;
      context.save();
      context.translate(cx, cy);
      context.rotate(s.facing > 0 ? 0 : Math.PI);
      for (let i = 0; i < 4; i += 1) {
        const a = (i * Math.PI) / 2;
        context.beginPath();
        context.moveTo(0, 0);
        context.lineTo(Math.cos(a) * 36, Math.sin(a) * 36);
        context.lineTo(Math.cos(a + 0.35) * 10, Math.sin(a + 0.35) * 10);
        context.closePath();
        context.fill();
      }
      context.restore();
    }
  }

  function drawHealthBar(x, y, width, fighter, alignRight, shown) {
    context.fillStyle = 'rgba(0, 0, 0, 0.55)';
    roundRect(x, y, width, 26, 5);
    context.fill();
    const frac = Math.max(0, fighter.hp / MAX_HP);
    const lagFrac = Math.max(0, shown / MAX_HP);
    context.fillStyle = PALETTE.hpLag;
    if (alignRight) {
      context.fillRect(x + width * (1 - lagFrac), y + 3, width * lagFrac, 20);
      context.fillStyle = frac > 0.35 ? PALETTE.hpFull : '#ff5a4e';
      context.fillRect(x + width * (1 - frac), y + 3, width * frac, 20);
    } else {
      context.fillRect(x + 3, y + 3, (width - 6) * lagFrac, 20);
      context.fillStyle = frac > 0.35 ? PALETTE.hpFull : '#ff5a4e';
      context.fillRect(x + 3, y + 3, (width - 6) * frac, 20);
    }
    context.strokeStyle = 'rgba(247, 240, 230, 0.5)';
    context.lineWidth = 2;
    roundRect(x, y, width, 26, 5);
    context.stroke();
  }

  function drawMeter(x, y, width, fighter, alignRight) {
    context.fillStyle = 'rgba(0, 0, 0, 0.55)';
    roundRect(x, y, width, 12, 4);
    context.fill();
    const frac = fighter.meter / 100;
    const ready = fighter.meter >= 50;
    context.fillStyle = ready ? PALETTE.meterReady : PALETTE.meter;
    if (alignRight) context.fillRect(x + width * (1 - frac), y + 2, width * frac, 8);
    else context.fillRect(x + 2, y + 2, (width - 4) * frac, 8);
    if (ready) {
      context.fillStyle = PALETTE.meterReady;
      text('SPECIAL READY', alignRight ? x + width : x, y + 30, 15, PALETTE.meterReady, alignRight ? 'right' : 'left');
    }
  }

  function drawHud(state, fighters, time) {
    const barW = 480;
    const y = 22;
    // Ease the red lag bar toward the real health.
    for (let i = 0; i < 2; i += 1) {
      const target = fighters[i].hp;
      if (shownHp[i] > target) shownHp[i] = Math.max(target, shownHp[i] - 0.6);
      else shownHp[i] = target;
    }
    drawHealthBar(28, y, barW, fighters[0], false, shownHp[0]);
    drawHealthBar(FIELD.width - 28 - barW, y, barW, fighters[1], true, shownHp[1]);
    text('BRAZ', 28, y + 48, 22, PALETTE.p1, 'left');
    text('ZEPHYR', FIELD.width - 28, y + 48, 22, PALETTE.p2, 'right');
    // Round pips.
    for (let i = 0; i < 2; i += 1) {
      context.fillStyle = i < fighters[0].roundsWon ? PALETTE.banner : 'rgba(247, 240, 230, 0.25)';
      context.beginPath();
      context.arc(52 + i * 26, y + 66, 8, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = i < fighters[1].roundsWon ? PALETTE.banner : 'rgba(247, 240, 230, 0.25)';
      context.beginPath();
      context.arc(FIELD.width - 52 - i * 26, y + 66, 8, 0, Math.PI * 2);
      context.fill();
    }
    // Timer.
    const seconds = Math.max(0, Math.ceil(state.timer));
    context.fillStyle = 'rgba(0, 0, 0, 0.55)';
    roundRect(FIELD.width / 2 - 44, y - 4, 88, 44, 6);
    context.fill();
    text(String(seconds), FIELD.width / 2, y + 30, 30, seconds <= 10 ? '#ff5a4e' : PALETTE.text, 'center');
    text(`ROUND ${state.round}`, FIELD.width / 2, y + 62, 15, PALETTE.muted, 'center');
    // Meters.
    drawMeter(28, y + 84, 300, fighters[0], false);
    drawMeter(FIELD.width - 28 - 300, y + 84, 300, fighters[1], true);
    // Move list, small, so the depth is visible in every fight frame.
    text('P1  F jab · G heavy · H special (50 meter)', 28, FIELD.height - 16, 15, PALETTE.muted, 'left', 400);
    text('P2  K jab · L heavy · ; special (50 meter)', FIELD.width - 28, FIELD.height - 16, 15, PALETTE.muted, 'right', 400);
  }

  function drawBanner(title, sub, big) {
    context.fillStyle = 'rgba(10, 6, 16, 0.45)';
    context.fillRect(0, 250, FIELD.width, 170);
    text(title, FIELD.width / 2, big ? 348 : 336, big ? 92 : 64, PALETTE.banner, 'center');
    if (sub) text(sub, FIELD.width / 2, 392, 24, PALETTE.text, 'center', 400);
  }

  function drawTitle(state, fighters, time) {
    text('EMBERGALE', FIELD.width / 2, 118, 84, PALETTE.text, 'center');
    text('C L A S H', FIELD.width / 2, 172, 44, PALETTE.banner, 'center');
    text('Two fighters. One arena. First to 2 rounds.', FIELD.width / 2, 210, 22, PALETTE.muted, 'center', 400);
    // Controls, two columns.
    context.fillStyle = PALETTE.panel;
    roundRect(150, 250, 460, 250, 12);
    context.fill();
    roundRect(670, 250, 460, 250, 12);
    context.fill();
    text('PLAYER 1 — BRAZ', 380, 296, 26, PALETTE.p1, 'center');
    text('Ember Brawler · short reach, heavy fists', 380, 326, 16, PALETTE.muted, 'center', 400);
    text('A / D  move', 380, 368, 20, PALETTE.text, 'center', 400);
    text('W  jump      S  block / crouch', 380, 400, 20, PALETTE.text, 'center', 400);
    text('F  jab      G  heavy uppercut', 380, 432, 20, PALETTE.text, 'center', 400);
    text('H  fireball special — 50 meter', 380, 464, 20, PALETTE.text, 'center', 400);
    text('PLAYER 2 — ZEPHYR', 900, 296, 26, PALETTE.p2, 'center');
    text('Gale Blade Dancer · long blade, quick feet', 900, 326, 16, PALETTE.muted, 'center', 400);
    text('← / →  move', 900, 368, 20, PALETTE.text, 'center', 400);
    text('↑  jump      ↓  block / crouch', 900, 400, 20, PALETTE.text, 'center', 400);
    text('K  slash      L  heavy slash', 900, 432, 20, PALETTE.text, 'center', 400);
    text(';  whirlwind special — 50 meter', 900, 464, 20, PALETTE.text, 'center', 400);
    const pulse = 0.6 + Math.sin(time * 4) * 0.4;
    context.globalAlpha = pulse;
    text('CLICK OR PRESS ENTER TO BEGIN', FIELD.width / 2, 556, 26, PALETTE.banner, 'center');
    context.globalAlpha = 1;
    text('P pause · M mute · R rematch', FIELD.width / 2, 596, 16, PALETTE.muted, 'center', 400);
  }

  function drawPaused() {
    context.fillStyle = PALETTE.panel;
    roundRect(440, 260, 400, 180, 12);
    context.fill();
    text('PAUSED', FIELD.width / 2, 340, 52, PALETTE.text, 'center');
    text('Press P to resume', FIELD.width / 2, 392, 22, PALETTE.muted, 'center', 400);
  }

  /** Paint one frame: the stage, the fighters, the effects, then the HUD or a panel. */
  function draw(world, screen, time) {
    const { state, fighters } = world;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawStage(time);
    if (screen === PHASE_TITLE) {
      // On the title screen the fighters pose at the flanks, clear of the control panels.
      const saved = fighters.map((f) => f.x);
      fighters[0].x = 66;
      fighters[1].x = FIELD.width - 66 - fighters[1].width;
      for (const f of fighters) drawFighter(f, time);
      fighters.forEach((f, i) => { f.x = saved[i]; });
    } else {
      for (const f of fighters) drawFighter(f, time);
    }
    drawProjectiles(world);
    drawParticles(world);

    if (screen === PHASE_TITLE) {
      drawTitle(state, fighters, time);
      return;
    }
    drawHud(state, fighters, time);
    if (screen === PHASE_INTRO) {
      drawBanner(state.banner, state.bannerSub, false);
    } else if (screen === PHASE_FIGHT) {
      if (state.phaseTime < 0.8 && state.banner === 'FIGHT!') drawBanner('FIGHT!', '', true);
    } else if (screen === PHASE_ROUND_END) {
      drawBanner(state.banner, state.bannerSub, state.banner === 'K.O.!' || state.banner === 'DOUBLE K.O.');
    } else if (screen === PHASE_MATCH_END) {
      drawBanner(state.banner, state.bannerSub, true);
      text(`Rounds ${fighters[state.matchWinner].roundsWon} – ${fighters[1 - state.matchWinner].roundsWon}`, FIELD.width / 2, 428, 22, PALETTE.text, 'center', 400);
    } else if (screen === 'paused') {
      drawPaused();
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
