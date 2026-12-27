// Snow-night hand-cranked music box (Canvas 2D illustration + WebAudio tine synth)
const canvas = document.querySelector('#stage');
const ctx = canvas.getContext('2d');
const crankHit = document.querySelector('#crank-control');
const statusEl = document.querySelector('#status');
const beatReadout = statusEl.querySelector('b');
const songBtns = Array.from(document.querySelectorAll('.song-btn'));
const windBtn = document.querySelector('#wind-btn');
const muteBtn = document.querySelector('#mute-btn');
const clearBtn = document.querySelector('#clear-btn');
const resetBtn = document.querySelector('#reset-btn');
const pinCells = Array.from(document.querySelectorAll('.pin-cell'));
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

const TAU = Math.PI * 2;
const STEPS = 16;
const TINES = 12;

// Warm D-major / winter bell scale (low to high, index 0..11)
const FREQS = [
  293.66, // D4
  329.63, // E4
  369.99, // F#4
  440.0,  // A4
  493.88, // B4
  587.33, // D5
  659.25, // E5
  739.99, // F#5
  783.99, // G5
  880.0,  // A5
  987.77, // B5
  1174.66 // D6
];

// Three built-in poetic winter tunes: array of 16 step bitmasks (12-bit)
function encodePattern(pairs) {
  const cols = new Array(STEPS).fill(0);
  for (const [step, ...tines] of pairs) {
    let mask = 0;
    for (const ti of tines) mask |= 1 << ti;
    cols[step] = mask;
  }
  return cols;
}

const PRESETS = [
  // 0: 雪窗 / Snow Window
  encodePattern([
    [0, 0, 7], [1, 9], [2, 11], [3, 9],
    [4, 3, 7], [5, 6], [6, 5], [7, 3],
    [8, 4, 8], [9, 9], [10, 10], [11, 9],
    [12, 2, 7], [13, 6], [14, 5], [15, 3, 7],
  ]),
  // 1: 夜航 / Night Ferry
  encodePattern([
    [0, 4, 9], [1, 7], [2, 5], [3, 9],
    [4, 2, 7], [5, 5], [6, 6], [7, 7],
    [8, 1, 8], [9, 6], [10, 5], [11, 8],
    [12, 0, 5], [13, 3], [14, 7], [15, 5],
  ]),
  // 2: 初晴 / First Thaw
  encodePattern([
    [0, 0, 5], [1, 7], [2, 9], [3, 11],
    [4, 3, 10], [5, 9], [6, 7], [7, 6],
    [8, 1, 8], [9, 9], [10, 11], [11, 9],
    [12, 3, 7], [13, 9], [14, 11], [15, 7, 10],
  ]),
];

// State
let presetIndex = 0;
let grid = PRESETS[0].slice(); // 16 integers (12-bit masks)
let angle = 0; // radians, monotonically increasing on forward crank
let velocity = 0; // rad/sec
let autoWind = false;
let muted = false;
let lastTriggeredStep = -1;
let activeStep = 0;
let lampPulse = 0;
const tineVib = new Float32Array(TINES);
const sparks = [];

// Audio (lazy created ONLY on user interaction)
let audioCtx = null;

function ensureAudio() {
  if (muted) return null;
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    audioCtx = new AC();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTine(tineIndex, strength = 1) {
  tineVib[tineIndex] = Math.min(1.4, tineVib[tineIndex] + 0.95 * strength);
  lampPulse = Math.min(1, lampPulse + 0.25);
  sparks.push({ tine: tineIndex, life: 1, xOff: (Math.random() - 0.5) * 6 });

  if (muted) return;
  const ac = ensureAudio();
  if (!ac) return;
  const now = ac.currentTime;
  const freq = FREQS[tineIndex];
  const baseVol = (0.032 - tineIndex * 0.001) * Math.min(1.15, strength);

  // Fundamental crystal tone + metallic music-box overtone
  for (const [mult, vol, dur] of [
    [1, baseVol, 1.9],
    [2.0, baseVol * 0.22, 0.85],
    [4.12, baseVol * 0.09, 0.24],
  ]) {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * mult, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.00008, now + dur);
    osc.connect(gain).connect(ac.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }
}

function playSoftClick() {
  if (muted) return;
  const ac = ensureAudio();
  if (!ac) return;
  const now = ac.currentTime;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(220, now);
  osc.frequency.exponentialRampToValueAtTime(90, now + 0.025);
  gain.gain.setValueAtTime(0.012, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.03);
  osc.connect(gain).connect(ac.destination);
  osc.start(now);
  osc.stop(now + 0.035);
}

// URL hash sync (#box=p:hex16)
function encodeHash() {
  const hex = grid.map((m) => m.toString(16).padStart(3, '0')).join('');
  const def = PRESETS[0].map((m) => m.toString(16).padStart(3, '0')).join('');
  if (presetIndex === 0 && hex === def) return '';
  return `#box=${presetIndex}-${hex}`;
}

function syncHash() {
  const hash = encodeHash();
  if (location.hash !== hash) {
    history.replaceState(null, '', location.pathname + location.search + hash);
  }
  for (const link of document.querySelectorAll('.langs a')) {
    link.hash = hash;
  }
}

function readHash() {
  const m = location.hash.match(/^#box=([0-2])-([0-9a-f]{48})$/i);
  if (m) {
    presetIndex = Number(m[1]);
    const hex = m[2];
    const parsed = [];
    for (let i = 0; i < STEPS; i++) {
      parsed.push(parseInt(hex.slice(i * 3, i * 3 + 3), 16) & ((1 << TINES) - 1));
    }
    grid = parsed;
  } else {
    presetIndex = 0;
    grid = PRESETS[0].slice();
  }
  refreshUI();
}

// Pin strip UI sync
const cellMap = new Map();
for (const btn of pinCells) {
  const key = `${btn.dataset.step}:${btn.dataset.tine}`;
  cellMap.set(key, btn);
}

function refreshUI() {
  songBtns.forEach((b, i) => {
    b.setAttribute('aria-pressed', String(i === presetIndex));
  });
  for (let s = 0; s < STEPS; s++) {
    const mask = grid[s];
    for (let t = 0; t < TINES; t++) {
      const btn = cellMap.get(`${s}:${t}`);
      if (btn) btn.setAttribute('aria-pressed', String(Boolean(mask & (1 << t))));
    }
  }
  highlightStep(activeStep);
  syncHash();
}

function highlightStep(step) {
  activeStep = ((step % STEPS) + STEPS) % STEPS;
  beatReadout.textContent = String(activeStep + 1).padStart(2, '0');
  statusEl.dataset.step = String(activeStep);
  statusEl.dataset.angle = angle.toFixed(3);
  for (const btn of pinCells) {
    const isCol = Number(btn.dataset.step) === activeStep;
    btn.classList.toggle('active-col', isCol);
    if (!isCol) btn.classList.remove('ringing');
  }
}

function triggerStep(step) {
  const s = ((step % STEPS) + STEPS) % STEPS;
  highlightStep(s);
  const mask = grid[s];
  let played = 0;
  for (let t = 0; t < TINES; t++) {
    if (mask & (1 << t)) {
      playTine(t, 1);
      const btn = cellMap.get(`${s}:${t}`);
      if (btn) btn.classList.add('ringing');
      played++;
    }
  }
  if (!played) playSoftClick();
}

function advanceAngle(deltaRad) {
  if (Math.abs(deltaRad) < 0.0001) return;
  const prevIndex = Math.floor((angle / TAU) * STEPS);
  angle = Math.max(0, angle + deltaRad);
  const nextIndex = Math.floor((angle / TAU) * STEPS);
  statusEl.dataset.angle = angle.toFixed(3);
  if (nextIndex !== prevIndex) {
    const stepToPlay = ((nextIndex % STEPS) + STEPS) % STEPS;
    if (stepToPlay !== lastTriggeredStep || Math.abs(nextIndex - prevIndex) > 0) {
      lastTriggeredStep = stepToPlay;
      triggerStep(stepToPlay);
    }
  }
}

// Deterministic snowflakes & subtle paper grain offscreen
let seed = 4219;
function rand() {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}
const flakes = Array.from({ length: 78 }, () => ({
  x: rand(),
  y: rand(),
  r: 1.1 + rand() * 2.8,
  speed: 0.025 + rand() * 0.055,
  drift: (rand() - 0.5) * 0.03,
  phase: rand() * TAU,
  alpha: 0.35 + rand() * 0.55,
}));

const grainCanvas = document.createElement('canvas');
grainCanvas.width = 240;
grainCanvas.height = 240;
const gCtx = grainCanvas.getContext('2d');
for (let i = 0; i < 4800; i++) {
  gCtx.fillStyle = i % 2 ? 'rgba(255,248,230,0.035)' : 'rgba(10,14,22,0.045)';
  gCtx.fillRect(rand() * 240, rand() * 240, 1.5, 1.5);
}
const grainPattern = ctx.createPattern(grainCanvas, 'repeat');

// Layout geometry in virtual coordinates (1680 x 980 wide, or 1200 x 900 mobile)
let W = 1680;
let H = 980;
let crankCenter = { x: 1365, y: 560, radius: 130 };

function updateCanvasSize() {
  const narrow = window.innerWidth <= 640;
  const targetW = narrow ? 1200 : 1680;
  const targetH = narrow ? 900 : 980;
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  W = targetW;
  H = targetH;
  // Crank hub aligns EXACTLY with the cylinder spindle axis (cylCy = boxY + 40 + 26 + 128 = boxY + 194)
  if (narrow) {
    crankCenter = { x: 1038, y: 315 + 186, radius: 108 };
  } else {
    crankCenter = { x: 1388, y: 290 + 194, radius: 124 };
  }
}

function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}

function drawCedar(c, x, baseY, h, w, color) {
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(x, baseY - h);
  for (let i = 1; i <= 5; i++) {
    const t = i / 5;
    const y = baseY - h * (1 - t);
    const spread = w * (0.3 + t * 0.85);
    c.lineTo(x + spread, y);
    c.lineTo(x + spread * 0.48, y - h * 0.03);
  }
  c.lineTo(x + w * 0.25, baseY);
  c.lineTo(x - w * 0.25, baseY);
  for (let i = 5; i >= 1; i--) {
    const t = i / 5;
    const y = baseY - h * (1 - t);
    const spread = w * (0.3 + t * 0.85);
    c.lineTo(x - spread * 0.48, y - h * 0.03);
    c.lineTo(x - spread, y);
  }
  c.closePath();
  c.fill();
  // Snow caps on tips
  c.fillStyle = 'rgba(225, 238, 250, 0.24)';
  for (let i = 1; i <= 4; i++) {
    const t = i / 5;
    const y = baseY - h * (1 - t);
    const spread = w * (0.28 + t * 0.72);
    c.beginPath();
    c.ellipse(x, y - 3, spread * 0.62, 5, 0, Math.PI, TAU);
    c.fill();
  }
}

function drawScene(now) {
  const tSec = now * 0.001;
  const narrow = W === 1200;

  // 1. Night window sky
  const sky = ctx.createLinearGradient(0, 0, 0, H * 0.65);
  sky.addColorStop(0, '#0d1729');
  sky.addColorStop(0.55, '#192c47');
  sky.addColorStop(1, '#2a4361');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Pale moon halo in upper right window
  const moonX = W * 0.78;
  const moonY = H * 0.17;
  const moonGlow = ctx.createRadialGradient(moonX, moonY, 8, moonX, moonY, 210);
  moonGlow.addColorStop(0, 'rgba(255, 248, 224, 0.82)');
  moonGlow.addColorStop(0.18, 'rgba(224, 236, 252, 0.25)');
  moonGlow.addColorStop(1, 'rgba(25, 44, 71, 0)');
  ctx.fillStyle = moonGlow;
  ctx.fillRect(0, 0, W, H * 0.65);
  ctx.fillStyle = '#fff9e5';
  ctx.beginPath();
  ctx.arc(moonX, moonY, 22, 0, TAU);
  ctx.fill();

  // Distant snow hills & cedar silhouettes
  ctx.fillStyle = '#1d324c';
  ctx.beginPath();
  ctx.moveTo(0, H * 0.44);
  ctx.quadraticCurveTo(W * 0.26, H * 0.34, W * 0.56, H * 0.41);
  ctx.quadraticCurveTo(W * 0.82, H * 0.47, W, H * 0.36);
  ctx.lineTo(W, H * 0.62);
  ctx.lineTo(0, H * 0.62);
  ctx.closePath();
  ctx.fill();

  const cedars = narrow
    ? [[85, 370, 155, 38], [168, 375, 118, 30], [950, 368, 170, 42], [1075, 372, 138, 34]]
    : [[150, 465, 210, 48], [260, 470, 165, 38], [355, 475, 130, 32], [1260, 465, 180, 42], [1410, 460, 220, 50], [1545, 470, 150, 36]];
  for (const [cx, cy, ch, cw] of cedars) {
    drawCedar(ctx, cx, cy, ch, cw, '#112238');
  }

  // Tiny distant warm house windows glowing across the snowy valley
  const villageLights = narrow
    ? [[210, 344], [225, 346], [888, 342], [902, 345], [1124, 348]]
    : [[102, 412], [116, 414], [295, 418], [1310, 414], [1325, 416], [1495, 412], [1510, 415]];
  for (const [vx, vy] of villageLights) {
    const vg = ctx.createRadialGradient(vx, vy, 1, vx, vy, 14);
    vg.addColorStop(0, 'rgba(255, 222, 146, 0.85)');
    vg.addColorStop(1, 'rgba(255, 178, 84, 0)');
    ctx.fillStyle = vg;
    ctx.beginPath();
    ctx.arc(vx, vy, 14, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#fff1be';
    ctx.fillRect(vx - 2.5, vy - 2.5, 5, 5);
  }

  // Falling snow outside window
  for (const f of flakes) {
    const yFrac = reduceMotion.matches ? f.y : (f.y + tSec * f.speed + angle * 0.015) % 1;
    const xFrac = reduceMotion.matches ? f.x : (f.x + Math.sin(tSec * 0.9 + f.phase) * 0.015 + 1) % 1;
    const fx = xFrac * W;
    const fy = yFrac * (narrow ? H * 0.42 : H * 0.50);
    ctx.fillStyle = `rgba(244, 249, 255, ${f.alpha})`;
    ctx.beginPath();
    ctx.arc(fx, fy, f.r, 0, TAU);
    ctx.fill();
  }

  // Wooden window mullions & frost edges
  ctx.fillStyle = '#251a14';
  const mullionY = narrow ? H * 0.37 : H * 0.44;
  ctx.fillRect(0, 0, 26, mullionY + 12);
  ctx.fillRect(W - 26, 0, 26, mullionY + 12);
  ctx.fillRect(0, 0, W, 22);
  ctx.fillRect(W * 0.34, 0, 14, mullionY + 10);
  ctx.fillRect(W * 0.68, 0, 14, mullionY + 10);
  // Subtle frost along bottom of window pane
  const frost = ctx.createLinearGradient(0, mullionY - 42, 0, mullionY);
  frost.addColorStop(0, 'rgba(224, 238, 250, 0)');
  frost.addColorStop(1, 'rgba(224, 238, 250, 0.3)');
  ctx.fillStyle = frost;
  ctx.fillRect(26, mullionY - 42, W - 52, 42);

  // 2. Warm oak windowsill / desk surface
  const sillY = mullionY;
  const desk = ctx.createLinearGradient(0, sillY, 0, H);
  desk.addColorStop(0, '#5a3d29');
  desk.addColorStop(0.08, '#462e1e');
  desk.addColorStop(0.55, '#332016');
  desk.addColorStop(1, '#23150e');
  ctx.fillStyle = desk;
  ctx.fillRect(0, sillY, W, H - sillY);

  // Sill bevel highlight
  ctx.fillStyle = 'rgba(255, 224, 178, 0.18)';
  ctx.fillRect(0, sillY, W, 5);
  // Wood plank lines
  ctx.strokeStyle = 'rgba(18, 10, 5, 0.28)';
  ctx.lineWidth = 2;
  for (let i = 1; i <= 5; i++) {
    const py = sillY + i * ((H - sillY) / 5.5);
    ctx.beginPath();
    ctx.moveTo(0, py);
    ctx.bezierCurveTo(W * 0.33, py + (i % 2 ? 4 : -4), W * 0.66, py - 3, W, py + 2);
    ctx.stroke();
  }

  // 3. Little Brass Oil Lamp on upper-left sill (warm light source)
  const lampX = narrow ? 102 : 205;
  const lampY = narrow ? sillY - 12 : sillY + 34;
  const lampScale = narrow ? 0.78 : 1;
  const flicker = reduceMotion.matches ? 0 : Math.sin(tSec * 5.2) * 0.04 + Math.sin(tSec * 11.7) * 0.02;
  const glowStrength = 0.85 + lampPulse * 0.25 + flicker;

  // Wide warm ambient spill onto desk & box
  const spill = ctx.createRadialGradient(lampX, lampY - 58 * lampScale, 12, lampX + 120, lampY + 90, narrow ? 560 : 780);
  spill.addColorStop(0, `rgba(255, 212, 134, ${0.44 * glowStrength})`);
  spill.addColorStop(0.32, `rgba(244, 158, 72, ${0.19 * glowStrength})`);
  spill.addColorStop(1, 'rgba(244, 158, 72, 0)');
  ctx.fillStyle = spill;
  ctx.fillRect(0, 0, W, H);

  // Oil lamp body
  ctx.save();
  ctx.translate(lampX, lampY);
  ctx.scale(lampScale, lampScale);
  // Shadow
  ctx.fillStyle = 'rgba(14, 8, 4, 0.42)';
  ctx.beginPath();
  ctx.ellipse(6, 20, 54, 16, 0, 0, TAU);
  ctx.fill();
  // Brass reservoir
  const lampMetal = ctx.createLinearGradient(-42, 0, 42, 0);
  lampMetal.addColorStop(0, '#6e491e');
  lampMetal.addColorStop(0.35, '#e8be6c');
  lampMetal.addColorStop(0.62, '#fff0ba');
  lampMetal.addColorStop(1, '#5d3b16');
  ctx.fillStyle = lampMetal;
  ctx.beginPath();
  ctx.ellipse(0, 10, 44, 15, 0, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-36, 8);
  ctx.quadraticCurveTo(-40, -18, -16, -24);
  ctx.lineTo(16, -24);
  ctx.quadraticCurveTo(40, -18, 36, 8);
  ctx.closePath();
  ctx.fill();
  // Glass chimney
  const glassGrad = ctx.createLinearGradient(-22, -120, 22, -24);
  glassGrad.addColorStop(0, 'rgba(255, 245, 220, 0.25)');
  glassGrad.addColorStop(0.5, 'rgba(255, 222, 156, 0.14)');
  glassGrad.addColorStop(1, 'rgba(255, 244, 214, 0.34)');
  ctx.fillStyle = glassGrad;
  ctx.strokeStyle = 'rgba(255, 244, 214, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-18, -24);
  ctx.quadraticCurveTo(-30, -64, -15, -124);
  ctx.lineTo(15, -124);
  ctx.quadraticCurveTo(30, -64, 18, -24);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Flame
  const flameH = 26 + lampPulse * 7 + flicker * 20;
  const flameGrad = ctx.createRadialGradient(0, -56, 2, 0, -56, flameH);
  flameGrad.addColorStop(0, '#fffef5');
  flameGrad.addColorStop(0.45, '#ffd46b');
  flameGrad.addColorStop(1, 'rgba(235, 118, 34, 0)');
  ctx.fillStyle = flameGrad;
  ctx.beginPath();
  ctx.ellipse(0, -56, 11, flameH * 0.85, 0, 0, TAU);
  ctx.fill();
  ctx.restore();

  // 4. Open Walnut Music Box (Hero centerpiece)
  const boxX = narrow ? 76 : 320;
  const boxY = narrow ? 315 : 290;
  const boxW = narrow ? 788 : 910;
  const boxH = narrow ? 505 : 565;

  // Box drop shadow on desk
  ctx.fillStyle = 'rgba(10, 6, 4, 0.56)';
  roundRect(ctx, boxX + 20, boxY + 34, boxW + 10, boxH + 10, 24);
  ctx.fill();

  // Open beveled lid leaning behind box
  ctx.save();
  ctx.fillStyle = '#3c2416';
  ctx.beginPath();
  ctx.moveTo(boxX + 18, boxY + 8);
  ctx.lineTo(boxX + 46, boxY - 122);
  ctx.lineTo(boxX + boxW - 46, boxY - 122);
  ctx.lineTo(boxX + boxW - 18, boxY + 8);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#734b2e';
  ctx.lineWidth = 3;
  ctx.stroke();
  // Glass pane inside lid catching snow & lamp sheen
  const lidGlass = ctx.createLinearGradient(boxX + 60, boxY - 108, boxX + boxW - 60, boxY);
  lidGlass.addColorStop(0, 'rgba(255, 224, 168, 0.16)');
  lidGlass.addColorStop(0.46, 'rgba(210, 232, 250, 0.12)');
  lidGlass.addColorStop(0.52, 'rgba(255, 255, 255, 0.24)');
  lidGlass.addColorStop(1, 'rgba(170, 200, 228, 0.08)');
  ctx.fillStyle = lidGlass;
  ctx.beginPath();
  ctx.moveTo(boxX + 54, boxY - 4);
  ctx.lineTo(boxX + 76, boxY - 100);
  ctx.lineTo(boxX + boxW - 76, boxY - 100);
  ctx.lineTo(boxX + boxW - 54, boxY - 4);
  ctx.closePath();
  ctx.fill();
  // Small inlaid brass maker plaque inside lid
  const plqW = narrow ? 190 : 220;
  const plqH = 34;
  const plqX = boxX + boxW / 2 - plqW / 2;
  const plqY = boxY - 72;
  const plqGrad = ctx.createLinearGradient(plqX, plqY, plqX + plqW, plqY + plqH);
  plqGrad.addColorStop(0, '#9d722c');
  plqGrad.addColorStop(0.5, '#e8c46e');
  plqGrad.addColorStop(1, '#8c6322');
  ctx.fillStyle = plqGrad;
  roundRect(ctx, plqX, plqY, plqW, plqH, 6);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 245, 205, 0.5)';
  ctx.lineWidth = 1.2;
  roundRect(ctx, plqX + 3, plqY + 3, plqW - 6, plqH - 6, 4);
  ctx.stroke();
  ctx.fillStyle = '#3d260b';
  ctx.font = '600 13px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('NIIGATA · № 12', boxX + boxW / 2, plqY + plqH / 2 + 0.5);
  // Brass hinges on back edge
  for (const hx of [boxX + 145, boxX + boxW - 185]) {
    ctx.fillStyle = '#c89b49';
    roundRect(ctx, hx, boxY - 6, 46, 16, 4);
    ctx.fill();
    ctx.fillStyle = '#fff0b8';
    ctx.fillRect(hx + 4, boxY - 3, 38, 4);
  }
  ctx.restore();

  // Outer walnut box casing
  const woodGrad = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH);
  woodGrad.addColorStop(0, '#6a4328');
  woodGrad.addColorStop(0.14, '#54331d');
  woodGrad.addColorStop(0.85, '#3b2213');
  woodGrad.addColorStop(1, '#28150b');
  ctx.fillStyle = woodGrad;
  roundRect(ctx, boxX, boxY, boxW, boxH, 20);
  ctx.fill();

  // Wood bevel highlight & rim
  ctx.strokeStyle = 'rgba(255, 222, 174, 0.26)';
  ctx.lineWidth = 3;
  roundRect(ctx, boxX + 2, boxY + 2, boxW - 4, boxH - 4, 18);
  ctx.stroke();

  // Brass corner brackets
  for (const [cx, cy, sx, sy] of [
    [boxX + 8, boxY + 8, 1, 1],
    [boxX + boxW - 8, boxY + 8, -1, 1],
    [boxX + 8, boxY + boxH - 8, 1, -1],
    [boxX + boxW - 8, boxY + boxH - 8, -1, -1],
  ]) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(sx, sy);
    ctx.fillStyle = '#c59441';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(42, 0);
    ctx.lineTo(42, 10);
    ctx.lineTo(10, 10);
    ctx.lineTo(10, 42);
    ctx.lineTo(0, 42);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffe9aa';
    ctx.beginPath();
    ctx.arc(18, 5, 2.4, 0, TAU);
    ctx.arc(5, 18, 2.4, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // Front brass clasp
  ctx.fillStyle = '#d3a34e';
  roundRect(ctx, boxX + boxW / 2 - 42, boxY + boxH - 22, 84, 16, 6);
  ctx.fill();
  ctx.fillStyle = '#fff0bc';
  ctx.fillRect(boxX + boxW / 2 - 34, boxY + boxH - 19, 68, 4);

  // Inner dark velvet resonance cavity
  const cavX = boxX + 42;
  const cavY = boxY + 40;
  const cavW = boxW - 84;
  const cavH = boxH - 84;
  const velvet = ctx.createRadialGradient(
    cavX + cavW * 0.45, cavY + cavH * 0.42, 40,
    cavX + cavW * 0.5, cavY + cavH * 0.5, cavW * 0.72
  );
  velvet.addColorStop(0, '#2a2224');
  velvet.addColorStop(0.7, '#1b1619');
  velvet.addColorStop(1, '#110d10');
  ctx.fillStyle = velvet;
  roundRect(ctx, cavX, cavY, cavW, cavH, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.65)';
  ctx.lineWidth = 4;
  roundRect(ctx, cavX, cavY, cavW, cavH, 12);
  ctx.stroke();

  // Brass bedplate inside cavity
  const plateX = cavX + 26;
  const plateY = cavY + 26;
  const plateW = cavW - 52;
  const plateH = cavH - 52;
  const bedGrad = ctx.createLinearGradient(plateX, plateY, plateX, plateY + plateH);
  bedGrad.addColorStop(0, '#3a322c');
  bedGrad.addColorStop(0.5, '#2b2521');
  bedGrad.addColorStop(1, '#201b18');
  ctx.fillStyle = bedGrad;
  roundRect(ctx, plateX, plateY, plateW, plateH, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(216, 176, 102, 0.25)';
  ctx.lineWidth = 2;
  roundRect(ctx, plateX, plateY, plateW, plateH, 10);
  ctx.stroke();

  // 5. Rotating Brass Pin Cylinder (Upper half of cavity)
  const cylX = plateX + 86;
  const cylW = plateW - 156;
  const cylCy = plateY + (narrow ? 120 : 128);
  const cylR = narrow ? 74 : 84;
  // Keep crank hub vertically locked to cylinder spindle axis
  crankCenter.y = cylCy;

  // Left brass drive gear
  ctx.save();
  ctx.translate(cylX - 24, cylCy);
  const gearRot = angle * 1.0;
  ctx.fillStyle = '#9e7430';
  for (let i = 0; i < 18; i++) {
    const ga = gearRot + (i / 18) * TAU;
    ctx.save();
    ctx.rotate(ga);
    ctx.fillRect(-5, -cylR * 0.78, 10, 14);
    ctx.restore();
  }
  const gearFace = ctx.createRadialGradient(-8, -10, 6, 0, 0, cylR * 0.72);
  gearFace.addColorStop(0, '#f4d382');
  gearFace.addColorStop(0.65, '#b68535');
  gearFace.addColorStop(1, '#6f4c1a');
  ctx.fillStyle = gearFace;
  ctx.beginPath();
  ctx.arc(0, 0, cylR * 0.7, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#3b2a14';
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Spindle shaft extending right through a brass wall bushing straight into the crank hub
  const shaftGrad = ctx.createLinearGradient(0, cylCy - 12, 0, cylCy + 12);
  shaftGrad.addColorStop(0, '#785420');
  shaftGrad.addColorStop(0.4, '#f8dc8c');
  shaftGrad.addColorStop(1, '#573a14');
  ctx.fillStyle = shaftGrad;
  ctx.fillRect(cylX + cylW, cylCy - 10, crankCenter.x - (cylX + cylW), 20);
  // Brass wall bushing collar where shaft passes through box right wall
  ctx.fillStyle = '#b98838';
  roundRect(ctx, boxX + boxW - 10, cylCy - 22, 22, 44, 5);
  ctx.fill();
  ctx.fillStyle = '#f8df94';
  ctx.fillRect(boxX + boxW - 5, cylCy - 16, 10, 12);

  // Cylinder shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  roundRect(ctx, cylX + 4, cylCy - cylR + 18, cylW, cylR * 2, 12);
  ctx.fill();

  // Brass cylinder body with realistic curved metal shading
  const cylGrad = ctx.createLinearGradient(0, cylCy - cylR, 0, cylCy + cylR);
  cylGrad.addColorStop(0, '#6e4e1d');
  cylGrad.addColorStop(0.18, '#c89b44');
  cylGrad.addColorStop(0.34, '#ffefc0');
  cylGrad.addColorStop(0.52, '#d5a44b');
  cylGrad.addColorStop(0.82, '#8b6324');
  cylGrad.addColorStop(1, '#4c3412');
  ctx.fillStyle = cylGrad;
  roundRect(ctx, cylX, cylCy - cylR, cylW, cylR * 2, 10);
  ctx.fill();

  // End collars on cylinder
  ctx.fillStyle = '#a47930';
  ctx.fillRect(cylX, cylCy - cylR, 14, cylR * 2);
  ctx.fillRect(cylX + cylW - 14, cylCy - cylR, 14, cylR * 2);

  // Subtle horizontal brushed-brass grooves per tine track
  const tinePad = 32;
  const tineSpan = cylW - tinePad * 2;
  const tineStepX = tineSpan / (TINES - 1);
  ctx.strokeStyle = 'rgba(72, 46, 14, 0.22)';
  ctx.lineWidth = 1.2;
  for (let ti = 0; ti < TINES; ti++) {
    const tx = cylX + tinePad + ti * tineStepX;
    ctx.beginPath();
    ctx.moveTo(tx, cylCy - cylR + 2);
    ctx.lineTo(tx, cylCy + cylR - 2);
    ctx.stroke();
  }

  // Draw rotating 3D pins on the front hemisphere of the brass cylinder
  const strikeAngle = Math.PI * 0.44; // bottom-front line where pins pluck the comb
  for (let s = 0; s < STEPS; s++) {
    const mask = grid[s];
    if (!mask) continue;
    // Step angle around cylinder
    const theta = ((s / STEPS) * TAU - angle + strikeAngle) % TAU;
    const norm = ((theta % TAU) + TAU) % TAU;
    // Front visible face: sin(norm) gives vertical position, cos(norm) > 0 means facing viewer
    // Let's map angle alpha in [-PI/2, PI/2] for front hemisphere
    let alpha = norm;
    if (alpha > Math.PI) alpha -= TAU;
    if (Math.abs(alpha) > Math.PI * 0.48) continue;

    const yPos = cylCy + Math.sin(alpha) * (cylR - 8);
    const facing = Math.cos(alpha);
    const isNearStrike = Math.abs(alpha - strikeAngle) < 0.14;

    for (let ti = 0; ti < TINES; ti++) {
      if (!(mask & (1 << ti))) continue;
      const px = cylX + tinePad + ti * tineStepX;
      const pinH = 5 + facing * 6;
      // Pin shadow
      ctx.fillStyle = 'rgba(42, 24, 6, 0.55)';
      ctx.beginPath();
      ctx.ellipse(px + 2, yPos + 3, 4.2, 2.6 * facing + 1.2, 0, 0, TAU);
      ctx.fill();
      // Gleaming gold pin nub
      ctx.fillStyle = isNearStrike ? '#fffbe0' : '#f4cf73';
      ctx.beginPath();
      ctx.ellipse(px, yPos, 3.8, Math.max(1.8, pinH * 0.45), 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#fff9df';
      ctx.beginPath();
      ctx.arc(px - 1, yPos - 1, 1.4, 0, TAU);
      ctx.fill();
    }
  }

  // 6. 12-Tine Tuned Steel Comb (Lower half of cavity, tips meeting cylinder)
  const combBaseY = plateY + plateH - 68;
  const combTipY = cylCy + cylR - 4;

  // Recessed dark acoustic resonance slot beneath steel tines
  ctx.fillStyle = '#120e10';
  roundRect(ctx, cylX + 6, combTipY + 4, cylW - 12, combBaseY - combTipY + 8, 6);
  ctx.fill();

  // Tines (longest/bass on left -> shortest/treble on right)
  for (let ti = 0; ti < TINES; ti++) {
    const tx = cylX + tinePad + ti * tineStepX;
    const vib = tineVib[ti];
    const oscX = reduceMotion.matches ? 0 : Math.sin(tSec * 72 + ti) * vib * 2.8;
    const taper = 1 - (ti / (TINES - 1)) * 0.3;
    const tineW = Math.max(7, tineStepX * 0.44 * taper);
    const baseOffset = (ti / (TINES - 1)) * 28; // tapered comb silhouette
    const yBottom = combBaseY + 12 - baseOffset * 0.4;

    // Tine shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fillRect(tx - tineW / 2 + 3 + oscX, combTipY + 6, tineW, yBottom - combTipY);

    // Steel tine body with brushed metallic sheen
    const steel = ctx.createLinearGradient(tx - tineW / 2, combTipY, tx + tineW / 2, combTipY);
    steel.addColorStop(0, '#505e6e');
    steel.addColorStop(0.32, vib > 0.15 ? '#fff3ca' : '#e4ecf3');
    steel.addColorStop(0.68, '#95a5b6');
    steel.addColorStop(1, '#3d4854');
    ctx.fillStyle = steel;
    ctx.beginPath();
    ctx.moveTo(tx - tineW * 0.34 + oscX, combTipY);
    ctx.lineTo(tx + tineW * 0.34 + oscX, combTipY);
    ctx.lineTo(tx + tineW * 0.54, yBottom);
    ctx.lineTo(tx - tineW * 0.54, yBottom);
    ctx.closePath();
    ctx.fill();
    // Tiny specular tip bevel
    ctx.fillStyle = vib > 0.1 ? '#fff7d6' : 'rgba(255, 255, 255, 0.65)';
    ctx.fillRect(tx - tineW * 0.28 + oscX, combTipY, tineW * 0.56, 3);

    // Warm shimmer when plucked
    if (vib > 0.05) {
      const shimmer = ctx.createRadialGradient(tx, combTipY + 4, 1, tx, combTipY + 4, 24);
      shimmer.addColorStop(0, `rgba(255, 236, 168, ${Math.min(0.85, vib * 0.75)})`);
      shimmer.addColorStop(1, 'rgba(255, 200, 100, 0)');
      ctx.fillStyle = shimmer;
      ctx.beginPath();
      ctx.arc(tx, combTipY + 4, 24, 0, TAU);
      ctx.fill();
    }
  }

  // Slanted brass comb baseplate holding the tines
  const combPlateGrad = ctx.createLinearGradient(cylX, combBaseY - 10, cylX, combBaseY + 52);
  combPlateGrad.addColorStop(0, '#e8c470');
  combPlateGrad.addColorStop(0.45, '#be8e3a');
  combPlateGrad.addColorStop(1, '#75531c');
  ctx.fillStyle = combPlateGrad;
  ctx.beginPath();
  ctx.moveTo(cylX - 10, combBaseY + 8);
  ctx.lineTo(cylX + cylW + 10, combBaseY - 12);
  ctx.lineTo(cylX + cylW + 10, combBaseY + 46);
  ctx.lineTo(cylX - 10, combBaseY + 46);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 245, 206, 0.45)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Slotted brass mounting screws on comb base
  for (const [sx, sy] of [
    [cylX + 36, combBaseY + 26],
    [cylX + cylW * 0.5, combBaseY + 20],
    [cylX + cylW - 36, combBaseY + 14],
  ]) {
    ctx.fillStyle = '#926925';
    ctx.beginPath();
    ctx.arc(sx, sy, 12, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#f3d281';
    ctx.beginPath();
    ctx.arc(sx - 1, sy - 1, 9.5, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#573a11';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(sx - 6, sy - 3);
    ctx.lineTo(sx + 6, sy + 3);
    ctx.stroke();
  }

  // Rising golden musical motes from plucked tines
  for (let i = sparks.length - 1; i >= 0; i--) {
    const sp = sparks[i];
    const tx = cylX + tinePad + sp.tine * tineStepX + sp.xOff;
    const ty = combTipY - (1 - sp.life) * 58;
    ctx.fillStyle = `rgba(255, 232, 152, ${sp.life * 0.85})`;
    ctx.beginPath();
    ctx.arc(tx, ty, 2.2 + sp.life * 2.2, 0, TAU);
    ctx.fill();
    sp.life -= reduceMotion.matches ? 0.08 : 0.025;
    if (sp.life <= 0) sparks.splice(i, 1);
  }

  // 7. Right-Side Hand Crank (interactive mechanical handle)
  const { x: cx, y: cy, radius: cr } = crankCenter;
  const knobX = cx + Math.cos(angle) * cr;
  const knobY = cy + Math.sin(angle) * cr;

  // Faint circular guide ring showing crank path
  ctx.save();
  ctx.strokeStyle = 'rgba(247, 213, 139, 0.22)';
  ctx.lineWidth = 2;
  ctx.setLineDash([7, 8]);
  ctx.beginPath();
  ctx.arc(cx, cy, cr, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);

  // Small curved arrow hint along top of crank circle
  ctx.strokeStyle = 'rgba(247, 213, 139, 0.45)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, cr + 20, -Math.PI * 0.72, -Math.PI * 0.28);
  ctx.stroke();
  const arrowA = -Math.PI * 0.28;
  const ax = cx + Math.cos(arrowA) * (cr + 20);
  const ay = cy + Math.sin(arrowA) * (cr + 20);
  ctx.beginPath();
  ctx.moveTo(ax - 11, ay - 4);
  ctx.lineTo(ax, ay);
  ctx.lineTo(ax - 4, ay - 11);
  ctx.stroke();

  // Brass crank hub on box side
  const hubGrad = ctx.createRadialGradient(cx - 8, cy - 8, 4, cx, cy, 34);
  hubGrad.addColorStop(0, '#fff0ba');
  hubGrad.addColorStop(0.55, '#c6933d');
  hubGrad.addColorStop(1, '#5e3e14');
  ctx.fillStyle = hubGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 28, 0, TAU);
  ctx.fill();

  // Crank arm connecting hub to handle
  ctx.strokeStyle = 'rgba(12, 7, 4, 0.45)';
  ctx.lineWidth = 20;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx + 4, cy + 8);
  ctx.lineTo(knobX + 4, knobY + 8);
  ctx.stroke();

  const armGrad = ctx.createLinearGradient(cx, cy, knobX, knobY);
  armGrad.addColorStop(0, '#b98836');
  armGrad.addColorStop(0.5, '#f6d884');
  armGrad.addColorStop(1, '#c89742');
  ctx.strokeStyle = armGrad;
  ctx.lineWidth = 16;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(knobX, knobY);
  ctx.stroke();

  // Turned rosewood knob with brass cap
  ctx.fillStyle = 'rgba(8, 4, 2, 0.5)';
  ctx.beginPath();
  ctx.arc(knobX + 5, knobY + 9, 28, 0, TAU);
  ctx.fill();

  const knobGrad = ctx.createRadialGradient(knobX - 9, knobY - 9, 3, knobX, knobY, 28);
  knobGrad.addColorStop(0, '#a65a3c');
  knobGrad.addColorStop(0.55, '#682f1b');
  knobGrad.addColorStop(1, '#31120a');
  ctx.fillStyle = knobGrad;
  ctx.beginPath();
  ctx.arc(knobX, knobY, 27, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 218, 165, 0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Brass center rivet on knob
  ctx.fillStyle = '#f5d682';
  ctx.beginPath();
  ctx.arc(knobX, knobY, 8, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Subtle paper/illustration grain across whole canvas
  if (grainPattern) {
    ctx.fillStyle = grainPattern;
    ctx.fillRect(0, 0, W, H);
  }
}

// Pointer dragging for crank (both on canvas and crank-hit overlay)
let dragging = false;
let lastPointerAngle = 0;

function pointerToCanvas(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - rect.left) * W) / rect.width,
    y: ((e.clientY - rect.top) * H) / rect.height,
  };
}

function startDrag(e) {
  if (!e.isPrimary) return;
  const pt = pointerToCanvas(e);
  dragging = true;
  canvas.classList.add('grabbing');
  lastPointerAngle = Math.atan2(pt.y - crankCenter.y, pt.x - crankCenter.x);
  ensureAudio();
  // Give a tiny immediate nudge on simple click/tap on crank so tapping also works!
  if (e.currentTarget === crankHit || Math.hypot(pt.x - crankCenter.x, pt.y - crankCenter.y) < crankCenter.radius * 1.45) {
    velocity = Math.max(velocity, 1.8);
  }
  e.currentTarget.setPointerCapture?.(e.pointerId);
}

function moveDrag(e) {
  if (!dragging) return;
  const pt = pointerToCanvas(e);
  const nextA = Math.atan2(pt.y - crankCenter.y, pt.x - crankCenter.x);
  let diff = nextA - lastPointerAngle;
  while (diff > Math.PI) diff -= TAU;
  while (diff < -Math.PI) diff += TAU;
  lastPointerAngle = nextA;
  // Support clockwise cranking; if user drags horizontally/vertically gently, still reward forward motion
  if (Math.abs(diff) > 0.002) {
    advanceAngle(Math.abs(diff) * 0.85);
    velocity = Math.min(4.2, Math.abs(diff) * 14);
  }
}

function endDrag() {
  dragging = false;
  canvas.classList.remove('grabbing');
}

for (const el of [canvas, crankHit]) {
  el.addEventListener('pointerdown', startDrag);
  el.addEventListener('pointermove', moveDrag);
  el.addEventListener('pointerup', endDrag);
  el.addEventListener('pointercancel', endDrag);
}

// Keyboard crank control (ArrowRight / Space / Enter = forward 1 beat; ArrowLeft = gentle step)
crankHit.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === ' ' || e.key === 'Enter') {
    e.preventDefault();
    ensureAudio();
    advanceAngle(TAU / STEPS);
    velocity = Math.max(velocity, 1.5);
  } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
    e.preventDefault();
    ensureAudio();
    const prev = ((activeStep - 1 + STEPS) % STEPS);
    angle = Math.max(0, angle - TAU / STEPS);
    triggerStep(prev);
  }
});

// Preset selection
songBtns.forEach((btn, idx) => {
  btn.addEventListener('click', () => {
    presetIndex = idx;
    grid = PRESETS[idx].slice();
    refreshUI();
  });
});

// Auto wind-up spring toggle
windBtn.addEventListener('click', () => {
  autoWind = !autoWind;
  windBtn.setAttribute('aria-pressed', String(autoWind));
  windBtn.textContent = autoWind ? `❚❚ ${windBtn.dataset.pause}` : `⟳ ${windBtn.dataset.wind}`;
  if (autoWind) {
    ensureAudio();
    if (lastTriggeredStep < 0) triggerStep(activeStep);
  }
});

// Mute toggle
muteBtn.addEventListener('click', () => {
  muted = !muted;
  muteBtn.setAttribute('aria-pressed', String(muted));
  muteBtn.textContent = muted ? `× ${muteBtn.dataset.off}` : `♪ ${muteBtn.dataset.on}`;
});

// Clear & Reset
clearBtn.addEventListener('click', () => {
  grid = new Array(STEPS).fill(0);
  refreshUI();
});

resetBtn.addEventListener('click', () => {
  grid = PRESETS[presetIndex].slice();
  angle = 0;
  velocity = 0;
  lastTriggeredStep = -1;
  highlightStep(0);
  refreshUI();
});

// Pin cell click & keyboard grid navigation
pinCells.forEach((btn) => {
  btn.addEventListener('click', () => {
    const s = Number(btn.dataset.step);
    const ti = Number(btn.dataset.tine);
    const bit = 1 << ti;
    const turningOn = !(grid[s] & bit);
    grid[s] ^= bit;
    btn.setAttribute('aria-pressed', String(turningOn));
    if (turningOn) {
      ensureAudio();
      playTine(ti, 0.72);
    }
    syncHash();
  });

  btn.addEventListener('keydown', (e) => {
    const s = Number(btn.dataset.step);
    const ti = Number(btn.dataset.tine);
    let ns = s;
    let nt = ti;
    if (e.key === 'ArrowRight') ns = (s + 1) % STEPS;
    else if (e.key === 'ArrowLeft') ns = (s - 1 + STEPS) % STEPS;
    else if (e.key === 'ArrowUp') nt = Math.min(TINES - 1, ti + 1);
    else if (e.key === 'ArrowDown') nt = Math.max(0, ti - 1);
    else return;
    e.preventDefault();
    cellMap.get(`${ns}:${nt}`)?.focus();
  });
});

// Animation loop
let lastFrame = performance.now();
function tick(now) {
  const dt = Math.min(0.05, (now - lastFrame) * 0.001);
  lastFrame = now;

  if (autoWind) {
    // Gentle 108 BPM music box waltz feel
    const targetSpeed = (TAU / 6.8);
    advanceAngle(targetSpeed * dt);
  } else if (!dragging && velocity > 0.01) {
    advanceAngle(velocity * dt * 0.42);
    velocity *= Math.pow(0.06, dt);
    if (velocity < 0.01) velocity = 0;
  }

  for (let i = 0; i < TINES; i++) {
    tineVib[i] *= Math.pow(0.03, dt);
    if (tineVib[i] < 0.005) tineVib[i] = 0;
  }
  lampPulse *= Math.pow(0.15, dt);

  drawScene(now);
  requestAnimationFrame(tick);
}

updateCanvasSize();
window.addEventListener('resize', updateCanvasSize);
window.addEventListener('hashchange', readHash);
readHash();
requestAnimationFrame(tick);
