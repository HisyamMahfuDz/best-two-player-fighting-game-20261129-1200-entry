// Embergale Clash — screenshot capture over CDP (no dependencies).
// Reads shots.json, opens each ?shot= scene in headless Chrome, waits for
// window.__shotReady, asserts the scene's density, and saves a JPEG into
// screenshots/. Usage: node tools/shots.mjs   (serve the game first: node serve.ts)
import { execFile } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const PORT = 9224;
const BASE = 'http://localhost:8080/';
const shots = JSON.parse(readFileSync(new URL('../shots.json', import.meta.url), 'utf8'));
const chrome = execFile(
  'google-chrome',
  [
    '--headless=new', '--disable-gpu', '--no-sandbox',
    '--user-data-dir=/tmp/embergale-chrome-shots',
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
    if (r.result?.exceptionDetails) throw new Error(`page exception: ${JSON.stringify(r.result.exceptionDetails)}`);
    return r.result?.result?.value;
  };

  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  let failures = 0;
  for (const shot of shots) {
    await send('Page.navigate', { url: BASE + shot.query });
    let ready = false;
    let info = null;
    for (let i = 0; i < 40; i++) {
      await sleep(500);
      ready = await evalJs('window.__shotReady === true');
      if (ready) break;
    }
    if (!ready) {
      console.log(`SHOT FAIL ${shot.name}: __shotReady never set`);
      failures += 1;
      continue;
    }
    info = await evalJs('window.__shotInfo');
    const screen = await evalJs('window.__shotScreen');
    const banner = await evalJs('window.__shotBanner');
    console.log(`SHOT ${shot.name}: screen=${screen} banner=${banner} info=${JSON.stringify(info)}`);
    // Density assertions: the play frame must prove a fight; the KO frame must show a loser.
    if (shot.name.startsWith('2-')) {
      const dense = info.gap <= 220 && info.activeHitboxes >= 1 && (info.sparks >= 1 || info.particles >= 6);
      console.log(dense ? '  density assertion PASS' : '  density assertion FAIL');
      if (!dense) failures += 1;
    }
    if (shot.name.startsWith('3-')) {
      const ok = info.projectiles >= 1;
      console.log(ok ? '  fireball visible PASS' : '  fireball visible FAIL');
      if (!ok) failures += 1;
    }
    if (shot.name.startsWith('4-')) {
      const ok = banner === 'K.O.!' && (info.p1pose === 'ko' || info.p2pose === 'ko');
      console.log(ok ? '  KO banner + loser down PASS' : '  KO banner + loser down FAIL');
      if (!ok) failures += 1;
    }
    const snap = await send('Page.captureScreenshot', { format: 'jpeg', quality: 85 });
    writeFileSync(new URL(`../screenshots/${shot.name}`, import.meta.url), Buffer.from(snap.result.data, 'base64'));
    console.log(`  saved screenshots/${shot.name}`);
  }
  console.log('console errors/warnings:', consoleMsgs.length ? consoleMsgs : 'none');
  if (consoleMsgs.length) failures += 1;
  console.log(failures === 0 ? 'SHOTS PASS' : `SHOTS FAIL (${failures})`);
  ws.close();
  chrome.kill();
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => { console.error('SHOTS ERROR', e.message); chrome.kill(); process.exit(1); });
