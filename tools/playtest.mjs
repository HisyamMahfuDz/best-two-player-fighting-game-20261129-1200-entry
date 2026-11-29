// Embergale Clash — real-browser playtest over CDP (no dependencies).
// Launches headless Chrome, starts a match with the keyboard, plays both fighters,
// and asserts the match really advances: movement, jump, block pose, hits landing,
// meter building, a special firing, a full round ending in a KO, round 2 starting,
// and rematch via R. Usage: node tools/playtest.mjs   (serve first: node serve.ts)
import { execFile } from 'node:child_process';

const PORT = 9225;
const URL = 'http://localhost:8080/';
const chrome = execFile(
  'google-chrome',
  [
    '--headless=new', '--disable-gpu', '--no-sandbox',
    '--user-data-dir=/tmp/embergale-chrome-play',
    `--remote-debugging-port=${PORT}`,
    '--window-size=1280,720',
    '--force-device-scale-factor=1',
    'about:blank',
  ],
  () => {},
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getWsUrl() {
  for (let i = 0; i < 30; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const targets = await res.json();
      const page = targets.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* not up yet */ }
    await sleep(500);
  }
  throw new Error('CDP did not come up');
}

const checks = [];
function check(name, ok, detail = '') {
  checks.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

async function main() {
  const ws = new WebSocket(await getWsUrl());
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const pending = new Map();
  const consoleMsgs = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) {
      consoleMsgs.push(`${m.params.type}: ${m.params.args.map((a) => a.value ?? a.description ?? '').join(' ')}`);
    }
    if (m.method === 'Runtime.exceptionThrown') {
      consoleMsgs.push(`EXCEPTION: ${m.params.exceptionDetails.text} ${m.params.exceptionDetails.exception?.description ?? ''}`);
    }
  };
  const send = (method, params = {}) => new Promise((res) => {
    const mid = ++id;
    pending.set(mid, res);
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
  const evalJs = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
    return r.result?.result?.value;
  };
  const key = async (type, keyName, code, keyCode) => {
    await send('Input.dispatchKeyEvent', { type, key: keyName, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode });
  };
  const press = async (keyName, code, keyCode) => {
    await key('keyDown', keyName, code, keyCode);
    await key('keyUp', keyName, code, keyCode);
  };
  const hold = async (keyName, code, keyCode, ms) => {
    await key('keyDown', keyName, code, keyCode);
    await sleep(ms);
    await key('keyUp', keyName, code, keyCode);
  };
  const fight = async () => evalJs('({phase: window.__fight.phase, round: window.__fight.round, timer: +window.__fight.timer.toFixed(1), banner: window.__fight.banner, p1: window.__fight.p1, p2: window.__fight.p2, projectiles: window.__fight.projectiles})');

  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: URL });
  await sleep(2500);
  let s = await fight();
  check('title screen loads', s.phase === 'title', JSON.stringify(s));

  // Start the match with Enter, wait out the intro.
  await press('Enter', 'Enter', 13);
  await sleep(2200);
  s = await fight();
  check('fight phase after intro', s.phase === 'fight', `phase=${s.phase}`);

  // P1 walks right, P2 walks left: they close the distance.
  const x0 = s.p1.x;
  const x1 = s.p2.x;
  await hold('d', 'KeyD', 68, 900);
  await hold('ArrowLeft', 'ArrowLeft', 37, 900);
  s = await fight();
  check('both players move', s.p1.x > x0 + 50 && s.p2.x < x1 - 50, `p1 ${x0}->${s.p1.x}, p2 ${x1}->${s.p2.x}`);

  // P1 jumps.
  await press('w', 'KeyW', 87);
  await sleep(250);
  s = await fight();
  check('P1 jumps', s.p1.y < 600, `y=${s.p1.y}`);
  await sleep(600);

  // P1 blocks: hold S, pose must read block.
  await key('keyDown', 's', 'KeyS', 83);
  await sleep(300);
  s = await fight();
  check('P1 block pose', s.p1.pose === 'block', `pose=${s.p1.pose}`);
  await key('keyUp', 's', 'KeyS', 83);

  // Fight: P1 mashes jab/heavy while walking into P2 until a hit lands.
  let hitLanded = false;
  let specialFired = false;
  for (let i = 0; i < 60 && !hitLanded; i += 1) {
    await hold('d', 'KeyD', 68, 120);
    await press('f', 'KeyF', 70);
    await sleep(120);
    s = await fight();
    if (s.p2.hp < 100) hitLanded = true;
  }
  check('hits land (P2 hp drops)', hitLanded, `p2 hp=${s.p2.hp}`);
  console.log('  after brawl:', JSON.stringify(s));

  // Keep fighting until the meter is full enough for a special, then fire it.
  for (let i = 0; i < 120 && s.p1.meter < 50 && s.phase === 'fight'; i += 1) {
    await hold('d', 'KeyD', 68, 100);
    await press(i % 3 === 0 ? 'g' : 'f', i % 3 === 0 ? 'KeyG' : 'KeyF', i % 3 === 0 ? 71 : 70);
    await sleep(100);
    s = await fight();
  }
  check('meter builds to 50', s.p1.meter >= 50, `meter=${s.p1.meter}`);
  if (s.p1.meter >= 50) {
    // Wait for a free frame (not mid-attack), then fire the special.
    for (let i = 0; i < 40 && s.p1.attack; i += 1) {
      await sleep(150);
      s = await fight();
    }
    await press('h', 'KeyH', 72);
    await sleep(500);
    s = await fight();
    specialFired = s.projectiles >= 1 || s.p1.attack === 'special' || s.p1.meter < 50;
    check('special fires (fireball in flight)', specialFired, JSON.stringify(s));
  }

  // Fight to the KO: mash attacks until the round ends.
  let ko = false;
  for (let i = 0; i < 200 && !ko; i += 1) {
    s = await fight();
    if (s.phase === 'roundEnd') { ko = true; break; }
    await hold('d', 'KeyD', 68, 80);
    await press(i % 4 === 0 ? 'g' : 'f', i % 4 === 0 ? 'KeyG' : 'KeyF', i % 4 === 0 ? 71 : 70);
    await sleep(80);
  }
  s = await fight();
  check('round ends with a KO', ko && s.phase === 'roundEnd' && s.banner === 'K.O.!', `phase=${s.phase} banner=${s.banner} p1hp=${s.p1.hp} p2hp=${s.p2.hp} rounds=${s.p1.roundsWon}-${s.p2.roundsWon}`);

  // Round 2 begins on its own (2.4s round-end, then a 1.5s intro).
  for (let i = 0; i < 20; i += 1) {
    s = await fight();
    if (s.phase === 'fight' && s.round === 2) break;
    await sleep(300);
  }
  check('round 2 starts', s.phase === 'fight' && s.round === 2, `phase=${s.phase} round=${s.round}`);

  // Pause and resume.
  await press('p', 'KeyP', 80);
  await sleep(300);
  s = await fight();
  check('pause works', s.phase === 'paused', `phase=${s.phase}`);
  await press('p', 'KeyP', 80);
  await sleep(300);
  s = await fight();
  check('resume works', s.phase === 'fight', `phase=${s.phase}`);

  // Rematch via R during the fight's pause: pause, then R restarts the match.
  await press('p', 'KeyP', 80);
  await sleep(200);
  await press('r', 'KeyR', 82);
  await sleep(2200);
  s = await fight();
  check('rematch via R restarts at round 1', s.phase === 'fight' && s.round === 1 && s.p1.hp === 100 && s.p2.hp === 100, `phase=${s.phase} round=${s.round}`);

  console.log('console errors/warnings:', consoleMsgs.length ? consoleMsgs : 'none');
  const failed = checks.filter((c) => !c.ok);
  if (consoleMsgs.length) console.log('FAIL console errors present');
  console.log(failed.length === 0 && consoleMsgs.length === 0 ? 'PLAYTEST PASS' : `PLAYTEST FAIL (${failed.length} checks, ${consoleMsgs.length} console msgs)`);
  ws.close();
  chrome.kill();
  process.exit(failed.length === 0 && consoleMsgs.length === 0 ? 0 : 1);
}

main().catch((e) => { console.error('PLAYTEST ERROR', e.message); chrome.kill(); process.exit(1); });
