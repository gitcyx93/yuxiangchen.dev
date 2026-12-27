// Rain-washed moss courtyard & stone lantern interactive illustration
const canvas = document.querySelector('#garden');
const ctx = canvas.getContext('2d');
const stateEl = document.querySelector('#garden-state');
const stateText = document.querySelector('#state-text');
const spotLamp = document.querySelector('#spot-lamp');
const spotBamboo = document.querySelector('#spot-bamboo');
const spotBasin = document.querySelector('#spot-basin');
const spotMaple = document.querySelector('#spot-maple');
const cueBtns = Array.from(document.querySelectorAll('.cue-btn'));
const rainBtns = Array.from(document.querySelectorAll('.rain-btn'));
const muteBtn = document.querySelector('#mute-btn');
const resetBtn = document.querySelector('#reset-btn');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

const flameLabels = JSON.parse(stateEl.dataset.flames || '["Unlit","Ember","Warm"]');
const rainLabels = JSON.parse(stateEl.dataset.rains || '["After rain","Drizzle","Steady rain"]');
const TAU = Math.PI * 2;

// State
let flameLevel = 1; // 0 = off, 1 = soft ember, 2 = warm bright
let rainLevel = 1;  // 0 = after rain, 1 = drizzle, 2 = steady rain
let muted = false;
let audioUnlocked = false;
let flameDisplay = 0.55;
let bambooPhase = 0; // 0 = resting, >0 = tipping cycle (0..1)
let bambooFill = 0.25;
let bambooKlonked = false;
let branchSway = 0;
let branchVel = 0;
let basinShimmer = 0;

// Dynamic particles
const ripples = [];
const leaves = [];
const splashes = [];

// Deterministic PRNG for organic brushwork
let seed = 8821;
function rand() {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}

const raindrops = Array.from({ length: 135 }, () => ({
  x: rand(),
  y: rand(),
  len: 16 + rand() * 24,
  speed: 0.72 + rand() * 0.55,
  alpha: 0.14 + rand() * 0.22,
}));

const mistBands = Array.from({ length: 6 }, (_, i) => ({
  x: rand(),
  y: 0.28 + i * 0.09,
  rx: 0.26 + rand() * 0.22,
  ry: 0.05 + rand() * 0.04,
  speed: (i % 2 ? 1 : -1) * (0.008 + rand() * 0.008),
}));

// Subtle washi / woodblock grain texture
const grainCanvas = document.createElement('canvas');
grainCanvas.width = 220;
grainCanvas.height = 220;
const gCtx = grainCanvas.getContext('2d');
for (let i = 0; i < 4200; i++) {
  gCtx.fillStyle = i % 2 ? 'rgba(255,248,232,0.03)' : 'rgba(12,20,22,0.04)';
  gCtx.fillRect(rand() * 220, rand() * 220, 1.4, 1.4);
}
const grainPattern = ctx.createPattern(grainCanvas, 'repeat');

// Audio engine (only created after user interaction; gentle natural synthesis)
let audioCtx = null;
let rainGain = null;
let noiseBuffer = null;

function createNoiseBuffer(ac) {
  const len = ac.sampleRate * 2;
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.997 * b0 + white * 0.029;
    b1 = 0.985 * b1 + white * 0.032;
    b2 = 0.95 * b2 + white * 0.048;
    data[i] = (b0 + b1 + b2 + white * 0.03) * 0.5;
  }
  return buf;
}

function unlockAudio() {
  audioUnlocked = true;
  if (muted) return null;
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    audioCtx = new AC();
    noiseBuffer = createNoiseBuffer(audioCtx);
    // Very quiet continuous rain murmur bed
    const src = audioCtx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;
    const filter = audioCtx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1150;
    filter.Q.value = 0.6;
    rainGain = audioCtx.createGain();
    rainGain.gain.value = 0.0001;
    src.connect(filter).connect(rainGain).connect(audioCtx.destination);
    src.start();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  updateRainBed();
  return audioCtx;
}

function updateRainBed() {
  if (!audioCtx || !rainGain) return;
  const now = audioCtx.currentTime;
  const target = muted ? 0.0001 : [0.0001, 0.011, 0.024][rainLevel];
  rainGain.gain.cancelScheduledValues(now);
  rainGain.gain.setTargetAtTime(target, now, 0.25);
}

function playFlameSound(level) {
  const ac = unlockAudio();
  if (!ac || !noiseBuffer) return;
  const now = ac.currentTime;
  // Soft warm paper/match puff
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer;
  const f = ac.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.setValueAtTime(level === 0 ? 480 : 620, now);
  f.frequency.exponentialRampToValueAtTime(level === 0 ? 220 : 1200, now + 0.16);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(level === 0 ? 0.018 : 0.032, now + 0.03);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
  src.connect(f).connect(g).connect(ac.destination);
  src.start(now);
  src.stop(now + 0.28);
}

function playBambooKlonk() {
  const ac = unlockAudio();
  if (!ac) return;
  const now = ac.currentTime;
  // Hollow bamboo resonant tube strike on wet stone
  for (const [hz, vol, dur] of [
    [318, 0.055, 0.28],
    [645, 0.028, 0.16],
    [1180, 0.012, 0.06],
  ]) {
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(hz * 1.04, now);
    osc.frequency.exponentialRampToValueAtTime(hz, now + 0.025);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g).connect(ac.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }
}

function playWaterDrop(pitchScale = 1) {
  const ac = unlockAudio();
  if (!ac) return;
  const now = ac.currentTime;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(520 * pitchScale, now);
  osc.frequency.exponentialRampToValueAtTime(1180 * pitchScale, now + 0.068);
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(0.028, now + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
  osc.connect(g).connect(ac.destination);
  osc.start(now);
  osc.stop(now + 0.13);
}

function playLeafRustle() {
  const ac = unlockAudio();
  if (!ac || !noiseBuffer) return;
  const now = ac.currentTime;
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer;
  const f = ac.createBiquadFilter();
  f.type = 'highpass';
  f.frequency.value = 1800;
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(0.02, now + 0.04);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
  src.connect(f).connect(g).connect(ac.destination);
  src.start(now);
  src.stop(now + 0.32);
}

// URL hash sync (#garden=flame-rain)
function syncState() {
  stateEl.dataset.flame = String(flameLevel);
  stateEl.dataset.rainLevel = String(rainLevel);
  stateText.textContent = `${flameLabels[flameLevel]} · ${rainLabels[rainLevel]}`;
  rainBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(i === rainLevel)));

  const hash = flameLevel === 1 && rainLevel === 1 ? '' : `#garden=${flameLevel}-${rainLevel}`;
  if (location.hash !== hash) {
    history.replaceState(null, '', location.pathname + location.search + hash);
  }
  for (const link of document.querySelectorAll('.langs a')) {
    link.hash = hash;
  }
  updateRainBed();
}

function readHash() {
  const m = location.hash.match(/^#garden=([0-2])-([0-2])$/);
  if (m) {
    flameLevel = Number(m[1]);
    rainLevel = Number(m[2]);
  } else {
    flameLevel = 1;
    rainLevel = 1;
  }
  flameDisplay = [0, 0.55, 1.0][flameLevel];
  syncState();
}

// Layout geometry
let W = 1680;
let H = 1060;
let geo = {};

function updateSize() {
  const narrow = window.innerWidth <= 640;
  W = narrow ? 1000 : 1680;
  H = narrow ? 1200 : 1060;
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  geo = narrow
    ? {
        narrow: true,
        lanternX: 315,
        lanternBaseY: 840,
        lanternScale: 0.9,
        basinX: 745,
        basinY: 940,
        bambooPivotX: 690,
        bambooPivotY: 748,
        puddleX: 430,
        puddleY: 1015,
        puddleRx: 350,
        puddleRy: 112,
      }
    : {
        narrow: false,
        lanternX: 555,
        lanternBaseY: 790,
        lanternScale: 1.05,
        basinX: 1320,
        basinY: 835,
        bambooPivotX: 1190,
        bambooPivotY: 642,
        puddleX: 775,
        puddleY: 915,
        puddleRx: 490,
        puddleRy: 106,
      };
}

// Actions
function triggerLamp() {
  flameLevel = (flameLevel + 1) % 3;
  playFlameSound(flameLevel);
  syncState();
}

function triggerBamboo() {
  unlockAudio();
  if (bambooPhase <= 0 || bambooPhase > 0.72) {
    bambooPhase = 0.01;
    bambooKlonked = false;
    bambooFill = 0;
  }
}

function triggerBasin() {
  playWaterDrop(0.9 + Math.random() * 0.25);
  basinShimmer = 1;
  ripples.push({ x: geo.basinX, y: geo.basinY - 12, r: 6, maxR: 88, life: 1, inBasin: true });
  ripples.push({
    x: geo.puddleX + (Math.random() - 0.5) * 140,
    y: geo.puddleY + (Math.random() - 0.5) * 32,
    r: 8,
    maxR: 96,
    life: 1,
  });
}

function triggerMaple() {
  playLeafRustle();
  branchVel += 0.24;
  const count = reduceMotion.matches ? 2 : 5;
  for (let i = 0; i < count; i++) {
    const startX = W * (0.52 + Math.random() * 0.42);
    const startY = H * (0.08 + Math.random() * 0.18);
    leaves.push({
      x: startX,
      y: startY,
      vx: -26 - Math.random() * 28,
      vy: 42 + Math.random() * 34,
      rot: Math.random() * TAU,
      vrot: (Math.random() - 0.5) * 2.4,
      size: 13 + Math.random() * 8,
      color: ['#b43025', '#d24e2b', '#e37f34', '#9c2420'][i % 4],
      landed: false,
      targetY: geo.puddleY + (Math.random() - 0.5) * (geo.puddleRy * 1.15),
      alpha: 1,
    });
  }
  if (leaves.length > 18) leaves.splice(0, leaves.length - 18);
}

// Drawing helpers
function drawMapleLeaf(c, x, y, size, rot, color, alpha = 1) {
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  c.globalAlpha = alpha;
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(0, size * 0.35);
  const lobes = [-1.9, -1.0, 0, 1.0, 1.9];
  const lens = [0.68, 0.96, 1.18, 0.96, 0.68];
  for (let i = 0; i < lobes.length; i++) {
    const a = lobes[i] - Math.PI / 2;
    const tipX = Math.cos(a) * size * lens[i];
    const tipY = Math.sin(a) * size * lens[i];
    const midA = a + 0.35;
    c.lineTo(tipX, tipY);
    if (i < lobes.length - 1) {
      c.lineTo(Math.cos(midA) * size * 0.42, Math.sin(midA) * size * 0.42);
    }
  }
  c.closePath();
  c.fill();
  c.strokeStyle = 'rgba(255, 224, 178, 0.28)';
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(0, size * 0.3);
  c.lineTo(0, -size * 0.72);
  c.stroke();
  c.restore();
}

function drawBambooGrove(c) {
  const stalks = [
    [0.05, 20, '#223a3d', 0.44], [0.11, 28, '#284546', 0.56], [0.16, 17, '#1d3438', 0.38],
    [0.23, 24, '#2b4746', 0.5], [0.46, 19, '#213a3d', 0.4], [0.54, 27, '#294646', 0.54],
    [0.64, 21, '#233e40', 0.45], [0.74, 30, '#2b4947', 0.58], [0.83, 23, '#20383c', 0.46],
    [0.92, 31, '#264443', 0.62],
  ];
  for (const [xf, width, col, alpha] of stalks) {
    const x = xf * W;
    const tilt = (xf - 0.5) * 24;
    c.save();
    c.globalAlpha = alpha;
    const grad = c.createLinearGradient(x - width / 2, 0, x + width / 2, 0);
    grad.addColorStop(0, '#142628');
    grad.addColorStop(0.36, col);
    grad.addColorStop(0.7, '#4f736a');
    grad.addColorStop(1, '#112023');
    c.fillStyle = grad;
    c.beginPath();
    c.moveTo(x - width / 2 + tilt, 0);
    c.lineTo(x + width / 2 + tilt, 0);
    c.lineTo(x + width / 2, H * 0.74);
    c.lineTo(x - width / 2, H * 0.74);
    c.closePath();
    c.fill();

    // Bamboo nodes & occasional misty bamboo leaf clusters
    for (let y = 80 + ((xf * 730) % 85); y < H * 0.66; y += 132) {
      const nx = x + tilt * (1 - y / (H * 0.74));
      c.fillStyle = 'rgba(215, 236, 222, 0.22)';
      c.fillRect(nx - width / 2 - 2, y, width + 4, 3.5);
      // Delicate slender bamboo leaves sprouting from alternating nodes
      if (((Math.floor(y) + Math.floor(xf * 100)) % 3) === 0 && y < H * 0.52) {
        const dir = xf < 0.5 ? 1 : -1;
        c.fillStyle = '#335750';
        for (let k = 0; k < 4; k++) {
          const ang = (dir > 0 ? 0.25 : Math.PI - 0.25) + (k - 1.5) * 0.26;
          c.save();
          c.translate(nx + dir * (width * 0.45), y);
          c.rotate(ang);
          c.beginPath();
          c.moveTo(0, 0);
          c.quadraticCurveTo(22, -6, 48 + k * 6, 0);
          c.quadraticCurveTo(22, 6, 0, 0);
          c.fill();
          c.restore();
        }
      }
    }
    c.restore();
  }
}

// Painterly multi-tuft moss patch with stippled mossy texture (no plastic ovals!)
function drawMossPatch(c, x, y, rx, ry, glowAmt, seedKey = 1) {
  c.save();
  let s = Math.floor(Math.abs(x * 13 + y * 29 + seedKey * 97)) % 2147483647 || 7;
  const rLocal = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  // Soft irregular cluster of overlapping mossy lobes
  const lobes = 7;
  for (let i = 0; i < lobes; i++) {
    const t = i / (lobes - 1) - 0.5;
    const lx = x + t * rx * 1.15 + (rLocal() - 0.5) * rx * 0.28;
    const ly = y + (rLocal() - 0.42) * ry * 0.45;
    const lrx = rx * (0.34 + rLocal() * 0.28);
    const lry = ry * (0.48 + rLocal() * 0.36);
    c.save();
    c.translate(lx, ly);
    c.scale(1, lry / Math.max(1, lrx));
    const g = c.createRadialGradient(-lrx * 0.2, -lrx * 0.3, 1, 0, 0, lrx);
    g.addColorStop(0, glowAmt > 0.25 ? '#8bb050' : '#6f9448');
    g.addColorStop(0.62, '#3d6336');
    g.addColorStop(1, 'rgba(24, 44, 30, 0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(0, 0, lrx, 0, TAU);
    c.fill();
    c.restore();
  }
  // Fine velvety moss stippling tufts
  const dots = Math.min(70, Math.max(18, Math.floor((rx + ry) * 0.45)));
  for (let i = 0; i < dots; i++) {
    const a = rLocal() * TAU;
    const d = Math.sqrt(rLocal());
    const px = x + Math.cos(a) * rx * 0.88 * d;
    const py = y + Math.sin(a) * ry * 0.78 * d;
    c.fillStyle = i % 3 === 0
      ? (glowAmt > 0.2 ? 'rgba(176, 206, 98, 0.42)' : 'rgba(146, 178, 92, 0.34)')
      : 'rgba(26, 52, 30, 0.38)';
    c.beginPath();
    c.arc(px, py, 1.3 + rLocal() * 2.2, 0, TAU);
    c.fill();
  }
  c.restore();
}

// Weathered granite grain stippling helper
function stippleStone(c, x, y, w, h, count, seedKey = 3) {
  let s = Math.floor(Math.abs(x * 17 + y * 31 + seedKey * 101)) % 2147483647 || 13;
  const rLocal = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  for (let i = 0; i < count; i++) {
    const px = x + rLocal() * w;
    const py = y + rLocal() * h;
    c.fillStyle = i % 2 ? 'rgba(210, 224, 218, 0.08)' : 'rgba(16, 24, 26, 0.14)';
    c.fillRect(px, py, 1.8 + rLocal() * 2, 1.5 + rLocal() * 1.6);
  }
}

function drawStoneLantern(c, x, baseY, sc, glow, tSec) {
  c.save();
  c.translate(x, baseY);
  c.scale(sc, sc);

  const flicker = reduceMotion.matches ? 0 : Math.sin(tSec * 6.3) * 0.045 + Math.sin(tSec * 14.1) * 0.025;
  const gVal = Math.max(0, glow * (1 + flicker));

  // Warm ambient lantern aura behind/around firebox
  if (gVal > 0.02) {
    const aura = c.createRadialGradient(0, -325, 16, 0, -310, 440);
    aura.addColorStop(0, `rgba(255, 206, 118, ${0.58 * gVal})`);
    aura.addColorStop(0.28, `rgba(238, 134, 52, ${0.24 * gVal})`);
    aura.addColorStop(1, 'rgba(238, 134, 52, 0)');
    c.fillStyle = aura;
    c.beginPath();
    c.arc(0, -310, 440, 0, TAU);
    c.fill();
  }

  // Stone shadow on ground
  c.fillStyle = 'rgba(8, 15, 16, 0.56)';
  c.beginPath();
  c.ellipse(12, 16, 128, 32, 0, 0, TAU);
  c.fill();

  // Helper for carved granite shading with optional warm top/bottom fire bounce
  function stoneFill(x0, x1) {
    const gr = c.createLinearGradient(x0, 0, x1, 0);
    gr.addColorStop(0, '#364649');
    gr.addColorStop(0.32, '#627271');
    gr.addColorStop(0.68, '#4c5c5c');
    gr.addColorStop(1, '#29373a');
    return gr;
  }

  // 1. Hexagonal Base (Kiso)
  c.fillStyle = stoneFill(-106, 106);
  c.beginPath();
  c.moveTo(-108, 10);
  c.lineTo(-92, -38);
  c.lineTo(92, -38);
  c.lineTo(108, 10);
  c.closePath();
  c.fill();
  // Carved lotus bevel
  c.fillStyle = stoneFill(-78, 78);
  c.beginPath();
  c.moveTo(-82, -38);
  c.quadraticCurveTo(-72, -62, -48, -66);
  c.lineTo(48, -66);
  c.quadraticCurveTo(72, -62, 82, -38);
  c.closePath();
  c.fill();

  // 2. Pillar (Sao)
  c.fillStyle = stoneFill(-42, 42);
  c.beginPath();
  c.moveTo(-40, -64);
  c.lineTo(-33, -242);
  c.lineTo(33, -242);
  c.lineTo(40, -64);
  c.closePath();
  c.fill();
  stippleStone(c, -38, -240, 76, 240, 95, 11);
  // Moss creeping organically up pillar and base
  drawMossPatch(c, -26, -98, 30, 16, gVal, 1);
  drawMossPatch(c, 24, -72, 34, 15, gVal, 2);
  drawMossPatch(c, -62, -24, 38, 16, gVal, 3);

  // 3. Middle Platform (Chudai)
  c.fillStyle = stoneFill(-96, 96);
  c.beginPath();
  c.moveTo(-54, -240);
  c.lineTo(-94, -276);
  c.lineTo(94, -276);
  c.lineTo(54, -240);
  c.closePath();
  c.fill();
  c.fillStyle = gVal > 0.1 ? `rgba(255, 198, 118, ${0.28 * gVal})` : 'rgba(200, 224, 218, 0.12)';
  c.fillRect(-88, -278, 176, 5);

  // 4. Firebox (Hibukuro) with glowing shoji paper window
  // Outer carved stone pillars of firebox
  c.fillStyle = '#2d3b3e';
  c.fillRect(-68, -376, 136, 100);

  // Inner translucent washi paper glow
  const paperGrad = c.createRadialGradient(0, -326, 6, 0, -326, 74);
  if (gVal > 0.05) {
    paperGrad.addColorStop(0, `rgba(255, 251, 226, ${Math.min(1, 0.72 + gVal * 0.28)})`);
    paperGrad.addColorStop(0.45, `rgba(255, 192, 92, ${Math.min(1, 0.65 + gVal * 0.35)})`);
    paperGrad.addColorStop(1, `rgba(196, 92, 34, ${Math.min(0.95, 0.45 + gVal * 0.5)})`);
  } else {
    paperGrad.addColorStop(0, '#5a6d6e');
    paperGrad.addColorStop(1, '#314246');
  }
  c.fillStyle = paperGrad;
  c.fillRect(-52, -366, 104, 84);

  // Inner dancing candle silhouette when lit
  if (gVal > 0.05) {
    const fH = 18 + gVal * 16 + flicker * 26;
    c.fillStyle = '#fffef2';
    c.beginPath();
    c.ellipse(0, -318 - fH * 0.25, 6 + gVal * 3, fH * 0.65, 0, 0, TAU);
    c.fill();
    // Little candle stub
    c.fillStyle = 'rgba(130, 62, 22, 0.55)';
    c.fillRect(-4, -304, 8, 22);
  }

  // Carved stone lattice mullions across the firebox
  c.fillStyle = stoneFill(-68, 68);
  c.fillRect(-68, -376, 18, 100);
  c.fillRect(50, -376, 18, 100);
  c.fillRect(-68, -376, 136, 12);
  // Delicate wooden/stone window crossbars
  c.strokeStyle = '#334042';
  c.lineWidth = 4;
  c.beginPath();
  c.moveTo(-18, -366);
  c.lineTo(-18, -280);
  c.moveTo(18, -366);
  c.lineTo(18, -280);
  c.moveTo(-52, -338);
  c.lineTo(52, -338);
  c.moveTo(-52, -310);
  c.lineTo(52, -310);
  c.stroke();

  // 5. Sweeping Carved Roof (Kasa)
  c.fillStyle = stoneFill(-164, 164);
  c.beginPath();
  c.moveTo(-162, -376);
  c.quadraticCurveTo(-110, -408, -46, -456);
  c.lineTo(46, -456);
  c.quadraticCurveTo(110, -408, 162, -376);
  c.quadraticCurveTo(148, -362, 122, -366);
  c.lineTo(-122, -366);
  c.quadraticCurveTo(-148, -362, -162, -376);
  c.closePath();
  c.fill();

  // Warm under-eave bounce light when lantern is lit
  if (gVal > 0.05) {
    c.strokeStyle = `rgba(255, 198, 112, ${0.55 * gVal})`;
    c.lineWidth = 5;
    c.beginPath();
    c.moveTo(-132, -369);
    c.lineTo(132, -369);
    c.stroke();
  }

  // Finial lotus jewel (Hoju) on top
  c.fillStyle = stoneFill(-32, 32);
  c.beginPath();
  c.moveTo(-34, -455);
  c.quadraticCurveTo(-24, -478, 0, -504);
  c.quadraticCurveTo(24, -478, 34, -455);
  c.closePath();
  c.fill();

  // Lush wet moss draped over the stone lantern roof
  stippleStone(c, -138, -450, 276, 82, 110, 19);
  drawMossPatch(c, -66, -408, 54, 19, gVal, 4);
  drawMossPatch(c, -108, -388, 38, 13, gVal, 5);
  drawMossPatch(c, 58, -420, 42, 16, gVal, 6);
  drawMossPatch(c, 110, -385, 32, 12, gVal, 7);

  // Two fallen red maple leaves resting on the damp mossy roof
  drawMapleLeaf(c, -74, -412, 15, -0.5, '#c84228', 0.95);
  drawMapleLeaf(c, 86, -389, 13, 0.8, '#dd6d2e', 0.92);

  c.restore();
}

function drawShishiOdoshiAndBasin(c, tSec, glow) {
  const { basinX, basinY, bambooPivotX, bambooPivotY, narrow } = geo;
  const sc = narrow ? 0.85 : 1;

  // 1. Stone water basin (Tsukubai)
  c.save();
  c.translate(basinX, basinY);
  c.scale(sc, sc);
  // Shadow
  c.fillStyle = 'rgba(8, 16, 18, 0.5)';
  c.beginPath();
  c.ellipse(6, 48, 135, 36, 0, 0, TAU);
  c.fill();
  // Carved round stone boulder body
  const bGrad = c.createRadialGradient(-36, -10, 12, 0, 12, 132);
  bGrad.addColorStop(0, '#687977');
  bGrad.addColorStop(0.55, '#465656');
  bGrad.addColorStop(1, '#263437');
  c.fillStyle = bGrad;
  c.beginPath();
  c.ellipse(0, 12, 126, 68, 0, 0, TAU);
  c.fill();
  // Moss clinging to basin left rim
  drawMossPatch(c, -86, 18, 42, 22, glow);
  drawMossPatch(c, 74, 34, 36, 18, glow);

  // Dark carved water well inside basin
  const waterGrad = c.createRadialGradient(-12, -16, 6, 0, -10, 88);
  waterGrad.addColorStop(0, glow > 0.2 ? '#4d655e' : '#355359');
  waterGrad.addColorStop(0.7, '#1d373d');
  waterGrad.addColorStop(1, '#122429');
  c.fillStyle = waterGrad;
  c.beginPath();
  c.ellipse(0, -10, 86, 36, 0, 0, TAU);
  c.fill();
  c.strokeStyle = 'rgba(210, 232, 224, 0.24)';
  c.lineWidth = 2;
  c.stroke();

  // Warm lantern glint on basin water
  if (glow > 0.1) {
    c.fillStyle = `rgba(255, 206, 124, ${0.22 * glow})`;
    c.beginPath();
    c.ellipse(-28, -12, 28, 11, -0.1, 0, TAU);
    c.fill();
  }
  if (basinShimmer > 0.02) {
    c.strokeStyle = `rgba(225, 245, 240, ${basinShimmer * 0.65})`;
    c.lineWidth = 2;
    c.beginPath();
    c.ellipse(0, -10, 18 + (1 - basinShimmer) * 62, 7 + (1 - basinShimmer) * 24, 0, 0, TAU);
    c.stroke();
  }
  c.restore();

  // 2. Bamboo water spout (Kakehi) from right edge pouring thin silver stream directly into shishi-odoshi mouth
  c.save();
  const spoutEndX = bambooPivotX + 86 * sc;
  const spoutEndY = bambooPivotY - 84 * sc;
  c.strokeStyle = '#4c6d45';
  c.lineWidth = 22 * sc;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(W + 20, spoutEndY - 34 * sc);
  c.lineTo(spoutEndX, spoutEndY);
  c.stroke();
  c.strokeStyle = 'rgba(182, 212, 146, 0.35)';
  c.lineWidth = 5 * sc;
  c.beginPath();
  c.moveTo(W + 20, spoutEndY - 39 * sc);
  c.lineTo(spoutEndX + 2, spoutEndY - 5 * sc);
  c.stroke();

  // Glistening falling water thread directly into the open right mouth of the bamboo rocker
  const streamAlpha = 0.36 + rainLevel * 0.16;
  c.strokeStyle = `rgba(216, 242, 245, ${streamAlpha})`;
  c.lineWidth = 3.2 * sc;
  c.beginPath();
  c.moveTo(spoutEndX - 2, spoutEndY + 5);
  c.quadraticCurveTo(spoutEndX - 8, spoutEndY + 38, spoutEndX - 10, bambooPivotY - 12 * sc);
  c.stroke();
  // Tiny silver bead where stream meets the bamboo rim
  c.fillStyle = `rgba(235, 250, 252, ${streamAlpha + 0.15})`;
  c.beginPath();
  c.arc(spoutEndX - 10, bambooPivotY - 12 * sc, 4 * sc, 0, TAU);
  c.fill();

  // 3. Wet stone anvil under back end of bamboo rocker
  c.fillStyle = '#243136';
  c.beginPath();
  c.ellipse(bambooPivotX - 96 * sc, bambooPivotY + 56 * sc, 36 * sc, 18 * sc, 0, 0, TAU);
  c.fill();

  // Support wooden fork posts
  c.strokeStyle = '#3d3024';
  c.lineWidth = 10 * sc;
  c.beginPath();
  c.moveTo(bambooPivotX - 8 * sc, bambooPivotY + 62 * sc);
  c.lineTo(bambooPivotX, bambooPivotY - 6 * sc);
  c.moveTo(bambooPivotX + 12 * sc, bambooPivotY + 62 * sc);
  c.lineTo(bambooPivotX + 4 * sc, bambooPivotY - 6 * sc);
  c.stroke();

  // Pivoted bamboo tube (Shishi-odoshi)
  // Compute tilt angle from bambooPhase
  let tilt = -0.26; // resting back on anvil
  if (bambooPhase > 0) {
    if (bambooPhase < 0.34) {
      // Tipping forward to spill water
      const k = bambooPhase / 0.34;
      tilt = -0.26 + 0.78 * (k * k);
    } else if (bambooPhase < 0.56) {
      // Hold spilled briefly
      tilt = 0.52;
    } else {
      // Swinging briskly back to strike anvil!
      const k = (bambooPhase - 0.56) / 0.44;
      tilt = 0.52 - 0.78 * (k * k);
    }
  } else {
    tilt = -0.26 + bambooFill * 0.1;
  }

  c.save();
  c.translate(bambooPivotX, bambooPivotY);
  c.rotate(tilt);
  const tubeLen = 190 * sc;
  const tubeH = 26 * sc;
  const bTube = c.createLinearGradient(0, -tubeH / 2, 0, tubeH / 2);
  bTube.addColorStop(0, '#90ae63');
  bTube.addColorStop(0.42, '#5a7d47');
  bTube.addColorStop(1, '#2b442b');
  c.fillStyle = bTube;
  c.beginPath();
  c.roundRect(-tubeLen * 0.52, -tubeH / 2, tubeLen, tubeH, 6 * sc);
  c.fill();
  // Slanted cut open mouth on right end
  c.fillStyle = '#1e3022';
  c.beginPath();
  c.ellipse(tubeLen * 0.47, 0, 7 * sc, tubeH * 0.44, 0.25, 0, TAU);
  c.fill();
  // Bamboo segment ring
  c.strokeStyle = 'rgba(218, 236, 178, 0.42)';
  c.lineWidth = 2.5 * sc;
  c.beginPath();
  c.moveTo(-16 * sc, -tubeH / 2);
  c.lineTo(-16 * sc, tubeH / 2);
  c.stroke();
  c.restore();

  // Pivot pin dot
  c.fillStyle = '#c8b68c';
  c.beginPath();
  c.arc(bambooPivotX, bambooPivotY, 4.5 * sc, 0, TAU);
  c.fill();
  c.restore();
}

function drawMapleCanopy(c, tSec, glow) {
  const sway = reduceMotion.matches ? 0 : branchSway + Math.sin(tSec * 1.1) * 0.015;
  c.save();
  c.translate(W + 10, 40);
  c.rotate(sway);

  // Dark calligraphic maple branches sweeping in from upper-right
  c.strokeStyle = '#261b18';
  c.lineCap = 'round';
  c.lineWidth = 14;
  c.beginPath();
  c.moveTo(0, 0);
  c.quadraticCurveTo(-240, 88, -560, 172);
  c.stroke();
  c.lineWidth = 7;
  c.beginPath();
  c.moveTo(-180, 56);
  c.quadraticCurveTo(-300, 155, -455, 224);
  c.moveTo(-340, 108);
  c.quadraticCurveTo(-480, 80, -640, 118);
  c.stroke();

  // Lush layered clusters of autumn Japanese maple leaves
  const cluster = [
    [-70, 26, 38, -0.3, '#7b1e1b'], [-120, 44, 36, -0.4, '#8f241f'], [-155, 22, 30, 0.5, '#b63425'],
    [-185, 74, 34, 0.3, '#b83526'], [-230, 42, 32, -0.5, '#d14d28'], [-255, 68, 38, -0.2, '#cc4b28'],
    [-290, 96, 28, 0.4, '#8d221e'], [-315, 118, 34, 0.5, '#a42a22'], [-358, 86, 31, -0.4, '#e17a34'],
    [-385, 108, 36, -0.3, '#d75c2c'], [-430, 128, 28, 0.6, '#b02f23'], [-450, 152, 32, 0.4, '#e07a34'],
    [-510, 134, 30, -0.6, '#b73626'], [-565, 158, 28, 0.2, '#d5592b'], [-415, 204, 28, 0.7, '#c23f27'],
    [-345, 186, 30, -0.5, '#e28137'], [-620, 116, 25, -0.3, '#c84829'], [-220, 128, 30, 0.6, '#9c2821'],
    [-488, 174, 24, -0.2, '#e8923e'], [-268, 154, 25, 0.3, '#c74528'],
  ];
  for (const [lx, ly, sz, rot, col] of cluster) {
    drawMapleLeaf(c, lx, ly, sz, rot, col, 0.96);
  }
  c.restore();

  // Small balancing crimson sprig on top-left corner
  c.save();
  c.translate(-10, 70);
  c.rotate(-sway * 0.6);
  c.strokeStyle = '#261b18';
  c.lineWidth = 8;
  c.beginPath();
  c.moveTo(0, 0);
  c.quadraticCurveTo(115, 42, 220, 96);
  c.stroke();
  for (const [lx, ly, sz, rot, col] of [
    [65, 28, 28, 0.4, '#9e2820'],
    [132, 54, 30, -0.2, '#c84628'],
    [195, 86, 25, 0.5, '#df7432'],
  ]) {
    drawMapleLeaf(c, lx, ly, sz, rot, col, 0.94);
  }
  c.restore();
}

function drawScene(now) {
  const tSec = now * 0.001;

  // 1. Rain-washed misty twilight sky
  const sky = ctx.createLinearGradient(0, 0, 0, H * 0.72);
  sky.addColorStop(0, '#162730');
  sky.addColorStop(0.45, '#27434b');
  sky.addColorStop(1, '#446664');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Distant bamboo grove silhouetted in fog
  drawBambooGrove(ctx);

  // Feathered soft mist clouds drifting across background bamboo grove (scaled space -> zero hard edges)
  for (const m of mistBands) {
    const mx = reduceMotion.matches ? m.x * W : ((m.x + tSec * m.speed + 10) % 1.2 - 0.1) * W;
    const my = m.y * H;
    const rx = m.rx * W;
    const ry = m.ry * H * 1.45;
    ctx.save();
    ctx.translate(mx, my);
    ctx.scale(1, ry / rx);
    const mg = ctx.createRadialGradient(0, 0, rx * 0.05, 0, 0, rx);
    mg.addColorStop(0, 'rgba(208, 228, 222, 0.22)');
    mg.addColorStop(0.55, 'rgba(195, 218, 214, 0.09)');
    mg.addColorStop(1, 'rgba(195, 218, 214, 0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // 2. Mossy courtyard ground & distant low stone garden wall
  const groundTop = H * (geo.narrow ? 0.62 : 0.65);
  const ground = ctx.createLinearGradient(0, groundTop, 0, H);
  ground.addColorStop(0, '#233b2e');
  ground.addColorStop(0.45, '#1d3228');
  ground.addColorStop(1, '#12211c');
  ctx.fillStyle = ground;
  ctx.fillRect(0, groundTop, W, H - groundTop);

  // Soft undulating mossy garden banks (organic curved ground silhouette + textured moss)
  ctx.fillStyle = '#2c4a32';
  ctx.beginPath();
  ctx.moveTo(0, groundTop + 30);
  ctx.quadraticCurveTo(W * 0.22, groundTop - 42, W * 0.48, groundTop + 18);
  ctx.quadraticCurveTo(W * 0.78, groundTop - 36, W, groundTop + 26);
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.closePath();
  ctx.fill();
  drawMossPatch(ctx, W * 0.16, groundTop + 34, W * 0.22, 68, flameDisplay, 21);
  drawMossPatch(ctx, W * 0.44, groundTop + 28, W * 0.2, 58, flameDisplay, 22);
  drawMossPatch(ctx, W * 0.84, groundTop + 42, W * 0.24, 72, flameDisplay, 23);

  // 3. Rainwater puddle in foreground reflecting the sky & warm lantern light!
  const { puddleX, puddleY, puddleRx, puddleRy } = geo;
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(puddleX, puddleY, puddleRx, puddleRy, 0, 0, TAU);
  const pudGrad = ctx.createRadialGradient(puddleX - 80, puddleY - 10, 20, puddleX, puddleY, puddleRx);
  pudGrad.addColorStop(0, '#2f4c53');
  pudGrad.addColorStop(0.65, '#1d353c');
  pudGrad.addColorStop(1, '#132429');
  ctx.fillStyle = pudGrad;
  ctx.fill();
  ctx.clip();

  // Warm orange reflection of stone lantern dancing on wet puddle surface
  if (flameDisplay > 0.03) {
    const reflX = geo.lanternX + 35;
    const reflGrad = ctx.createRadialGradient(reflX, puddleY - 12, 12, reflX, puddleY + 10, 260);
    reflGrad.addColorStop(0, `rgba(255, 198, 102, ${0.58 * flameDisplay})`);
    reflGrad.addColorStop(0.48, `rgba(228, 128, 48, ${0.24 * flameDisplay})`);
    reflGrad.addColorStop(1, 'rgba(228, 128, 48, 0)');
    ctx.fillStyle = reflGrad;
    ctx.fillRect(puddleX - puddleRx, puddleY - puddleRy, puddleRx * 2, puddleRy * 2);

    // Shimmering horizontal reflection bands
    ctx.fillStyle = `rgba(255, 224, 148, ${0.28 * flameDisplay})`;
    for (let i = 0; i < 6; i++) {
      const ry = puddleY - 46 + i * 18;
      const wobble = reduceMotion.matches ? 0 : Math.sin(tSec * 2.8 + i * 1.4) * 14;
      const rw = 84 - i * 8;
      ctx.beginPath();
      ctx.ellipse(reflX + wobble, ry, rw, 3.2, 0, 0, TAU);
      ctx.fill();
    }
  }

  // Concentric rain & tap ripples inside puddle
  for (const rp of ripples) {
    if (rp.inBasin) continue;
    ctx.strokeStyle = `rgba(218, 240, 236, ${rp.life * 0.52})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(rp.x, rp.y, rp.r, rp.r * 0.28, 0, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();

  // Wet dark stepping stones beside puddle
  for (const [sx, sy, rx, ry, rot] of geo.narrow
    ? [[155, 935, 92, 34, -0.1], [235, 1075, 110, 38, 0.06], [835, 1085, 105, 34, -0.08]]
    : [[220, 885, 118, 38, -0.08], [395, 995, 134, 42, 0.05], [1165, 975, 122, 36, -0.06]]) {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(rot);
    ctx.fillStyle = '#2b393c';
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
    ctx.fill();
    // Wet sheen on top of stepping stone
    ctx.fillStyle = flameDisplay > 0.2
      ? `rgba(255, 214, 152, ${0.14 * flameDisplay})`
      : 'rgba(205, 228, 232, 0.1)';
    ctx.beginPath();
    ctx.ellipse(-rx * 0.14, -ry * 0.22, rx * 0.65, ry * 0.42, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // 4. Hero Carved Moss Stone Lantern
  drawStoneLantern(ctx, geo.lanternX, geo.lanternBaseY, geo.lanternScale, flameDisplay, tSec);

  // 5. Bamboo Shishi-odoshi & Stone Water Basin
  drawShishiOdoshiAndBasin(ctx, tSec, flameDisplay);

  // 6. Floating & falling maple leaves
  for (const lf of leaves) {
    drawMapleLeaf(ctx, lf.x, lf.y, lf.size, lf.rot, lf.color, lf.alpha);
  }

  // 7. Overhanging autumn maple canopy
  drawMapleCanopy(ctx, tSec, flameDisplay);

  // 8. Silver diagonal rain streaks (scaled by rainLevel)
  const dropCount = [0, 56, 135][rainLevel];
  if (dropCount > 0) {
    ctx.strokeStyle = 'rgba(218, 238, 240, 0.26)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i < dropCount; i++) {
      const d = raindrops[i];
      const ry = reduceMotion.matches ? d.y : (d.y + tSec * d.speed) % 1;
      const rx = reduceMotion.matches ? d.x : (d.x - tSec * d.speed * 0.14 + 10) % 1;
      const px = rx * W;
      const py = ry * H;
      ctx.moveTo(px, py);
      ctx.lineTo(px - d.len * 0.16, py + d.len);
    }
    ctx.stroke();
  }

  // Water splashes from shishi-odoshi
  for (const sp of splashes) {
    ctx.fillStyle = `rgba(222, 244, 245, ${sp.life * 0.72})`;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, sp.r, 0, TAU);
    ctx.fill();
  }

  // 9. Subtle woodblock grain overlay
  if (grainPattern) {
    ctx.fillStyle = grainPattern;
    ctx.fillRect(0, 0, W, H);
  }
}

// Animation & physics loop
let lastFrame = performance.now();
let rippleTimer = 0;

function tick(now) {
  const dt = Math.min(0.05, (now - lastFrame) * 0.001);
  lastFrame = now;

  // Smooth flame transition
  const targetFlame = [0, 0.56, 1.0][flameLevel];
  flameDisplay += (targetFlame - flameDisplay) * Math.min(1, dt * 6);

  // Branch spring physics
  branchVel += (-branchSway * 26 - branchVel * 4.2) * dt;
  branchSway += branchVel * dt;

  // Basin ripple fade
  basinShimmer = Math.max(0, basinShimmer - dt * 1.15);

  // Bamboo shishi-odoshi automatic gentle fill + tipping cycle
  if (bambooPhase > 0) {
    bambooPhase += dt * (reduceMotion.matches ? 1.8 : 0.72);
    if (bambooPhase >= 0.34 && bambooPhase < 0.42 && splashes.length < 14) {
      // Spill splash into basin
      for (let i = 0; i < 5; i++) {
        splashes.push({
          x: geo.bambooPivotX + 75 + (Math.random() - 0.5) * 20,
          y: geo.bambooPivotY + 45,
          vx: 15 + Math.random() * 40,
          vy: 20 + Math.random() * 55,
          r: 2.5 + Math.random() * 2.5,
          life: 1,
        });
      }
      basinShimmer = 1;
    }
    if (bambooPhase >= 0.96 && !bambooKlonked) {
      bambooKlonked = true;
      if (audioUnlocked) playBambooKlonk();
      ripples.push({ x: geo.basinX, y: geo.basinY - 12, r: 8, maxR: 84, life: 1, inBasin: true });
    }
    if (bambooPhase >= 1) {
      bambooPhase = 0;
    }
  } else if (!reduceMotion.matches) {
    const fillRate = [0.025, 0.065, 0.12][rainLevel];
    bambooFill += dt * fillRate;
    if (bambooFill >= 1) {
      bambooFill = 0;
      bambooPhase = 0.01;
      bambooKlonked = false;
    }
  }

  // Ambient rain ripples on puddle
  if (!reduceMotion.matches && rainLevel > 0) {
    rippleTimer -= dt;
    if (rippleTimer <= 0) {
      rippleTimer = rainLevel === 2 ? 0.16 : 0.42;
      const a = Math.random() * TAU;
      const rad = Math.sqrt(Math.random()) * 0.85;
      ripples.push({
        x: geo.puddleX + Math.cos(a) * geo.puddleRx * rad,
        y: geo.puddleY + Math.sin(a) * geo.puddleRy * rad,
        r: 4,
        maxR: 38 + Math.random() * 44,
        life: 1,
      });
    }
  }

  for (let i = ripples.length - 1; i >= 0; i--) {
    const rp = ripples[i];
    rp.r += dt * (rp.maxR * 0.9);
    rp.life -= dt * 0.95;
    if (rp.life <= 0) ripples.splice(i, 1);
  }

  for (let i = splashes.length - 1; i >= 0; i--) {
    const sp = splashes[i];
    sp.x += sp.vx * dt;
    sp.y += sp.vy * dt;
    sp.vy += 190 * dt;
    sp.life -= dt * 1.9;
    if (sp.life <= 0) splashes.splice(i, 1);
  }

  for (const lf of leaves) {
    if (!lf.landed) {
      lf.x += (lf.vx + Math.sin(now * 0.003 + lf.rot) * 24) * dt;
      lf.y += lf.vy * dt;
      lf.rot += lf.vrot * dt;
      if (lf.y >= lf.targetY) {
        lf.y = lf.targetY;
        lf.landed = true;
        ripples.push({ x: lf.x, y: lf.y, r: 6, maxR: 58, life: 0.9 });
      }
    } else if (!reduceMotion.matches) {
      lf.x += Math.sin(now * 0.0008 + lf.rot) * 4 * dt;
    }
  }

  drawScene(now);
  requestAnimationFrame(tick);
}

// Wire interactions
spotLamp.addEventListener('click', triggerLamp);
spotBamboo.addEventListener('click', triggerBamboo);
spotBasin.addEventListener('click', triggerBasin);
spotMaple.addEventListener('click', triggerMaple);

const triggers = {
  lamp: triggerLamp,
  bamboo: triggerBamboo,
  basin: triggerBasin,
  maple: triggerMaple,
};
cueBtns.forEach((btn) => {
  btn.addEventListener('click', () => triggers[btn.dataset.trigger]?.());
});

rainBtns.forEach((btn, idx) => {
  btn.addEventListener('click', () => {
    rainLevel = idx;
    unlockAudio();
    syncState();
  });
});

muteBtn.addEventListener('click', () => {
  muted = !muted;
  muteBtn.setAttribute('aria-pressed', String(muted));
  muteBtn.textContent = muted ? `× ${muteBtn.dataset.off}` : `♪ ${muteBtn.dataset.on}`;
  updateRainBed();
});

resetBtn.addEventListener('click', () => {
  flameLevel = 1;
  rainLevel = 1;
  leaves.length = 0;
  ripples.length = 0;
  bambooPhase = 0;
  bambooFill = 0.25;
  syncState();
});

// Keyboard shortcuts (1-4 for courtyard spots, R for rain)
window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === '1') triggerLamp();
  else if (e.key === '2') triggerBamboo();
  else if (e.key === '3') triggerBasin();
  else if (e.key === '4') triggerMaple();
  else if (e.key === 'r' || e.key === 'R') {
    rainLevel = (rainLevel + 1) % 3;
    unlockAudio();
    syncState();
  }
});

// Clicking anywhere on puddle creates a quiet ripple
canvas.addEventListener('click', (e) => {
  const rect = canvas.getBoundingClientRect();
  const x = ((e.clientX - rect.left) * W) / rect.width;
  const y = ((e.clientY - rect.top) * H) / rect.height;
  const dx = (x - geo.puddleX) / geo.puddleRx;
  const dy = (y - geo.puddleY) / geo.puddleRy;
  if (dx * dx + dy * dy <= 1.15) {
    playWaterDrop(0.85 + Math.random() * 0.35);
    ripples.push({ x, y, r: 6, maxR: 88, life: 1 });
  }
});

updateSize();
window.addEventListener('resize', updateSize);
window.addEventListener('hashchange', readHash);
readHash();
requestAnimationFrame(tick);
