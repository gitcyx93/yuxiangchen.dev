// Pressed-flower herbarium folio studio (Canvas 2D botanical illustration + gentle paper sound)
const canvas = document.querySelector('#folio');
const ctx = canvas.getContext('2d');
const stateEl = document.querySelector('#folio-state');
const countText = document.querySelector('#count-text');
const specBtns = Array.from(document.querySelectorAll('[data-specimen]'));
const layoutBtns = Array.from(document.querySelectorAll('[data-layout]'));
const paperBtns = Array.from(document.querySelectorAll('[data-paper]'));
const rotLBtn = document.querySelector('#rot-l');
const rotRBtn = document.querySelector('#rot-r');
const flipBtn = document.querySelector('#flip-btn');
const tapeBtn = document.querySelector('#tape-btn');
const removeBtn = document.querySelector('#remove-btn');
const noteInput = document.querySelector('#specimen-note');
const muteBtn = document.querySelector('#mute-btn');
const exportBtn = document.querySelector('#export-btn');
const hintEl = document.querySelector('#folio-hint');

const TAU = Math.PI * 2;
const FOLIO_HEADER = stateEl.dataset.header || 'HERBARIUM FOLIO';
const COUNT_UNIT = stateEl.dataset.unit || '';
const EXPORTED_MSG = stateEl.dataset.exported || 'Saved PNG';
const SPEC_IDS = ['ginkgo', 'maple', 'camellia', 'foxtail', 'fern', 'hydrangea'];
const LATIN = {
  ginkgo: 'Ginkgo biloba',
  maple: 'Acer palmatum',
  camellia: 'Camellia japonica',
  foxtail: 'Setaria viridis',
  fern: 'Polystichum',
  hydrangea: 'Hydrangea macrophylla',
};

const PAPERS = [
  { bg: '#f8f2e4', card: '#fbf7ec', grid: 'rgba(138, 114, 78, 0.11)', rule: '#b9aa8d', ink: '#3b3228', sub: '#7a6c57', fox: 'rgba(182, 138, 80, 0.09)' },
  { bg: '#ebdcb9', card: '#f1e4c9', grid: 'rgba(122, 92, 54, 0.12)', rule: '#a8906c', ink: '#382c20', sub: '#6d5a42', fox: 'rgba(154, 102, 46, 0.13)' },
  { bg: '#dfe5e2', card: '#e8eeec', grid: 'rgba(66, 94, 102, 0.11)', rule: '#8ea0a2', ink: '#253338', sub: '#56686e', fox: 'rgba(84, 116, 122, 0.08)' },
];

// Curated starter arrangements (normalized x, y in 0..1 on the folio sheet)
const LAYOUTS = [
  // 0: Autumn Ridge (ginkgo + maple + fern + foxtail)
  [
    { type: 'fern', x: 0.235, y: 0.42, rot: -23, flip: 1, tape: true, scale: 1.04 },
    { type: 'ginkgo', x: 0.515, y: 0.315, rot: 16, flip: 1, tape: true, scale: 1.06 },
    { type: 'maple', x: 0.45, y: 0.70, rot: -28, flip: 1, tape: true, scale: 1.0 },
    { type: 'foxtail', x: 0.775, y: 0.43, rot: 22, flip: -1, tape: true, scale: 0.96 },
  ],
  // 1: Winter Camellia (camellia + hydrangea + fern)
  [
    { type: 'camellia', x: 0.34, y: 0.42, rot: -12, flip: 1, tape: true, scale: 1.06 },
    { type: 'hydrangea', x: 0.65, y: 0.36, rot: 16, flip: 1, tape: false, scale: 1.05 },
    { type: 'fern', x: 0.48, y: 0.68, rot: 34, flip: -1, tape: true, scale: 0.94 },
  ],
  // 2: Blank Sheet
  [],
];

// State
let paperIndex = 0;
let layoutIndex = 0;
let items = [];
let selectedIndex = -1;
let muted = false;
let audioCtx = null;
let noiseBuffer = null;

// Gentle WebAudio paper rustle / tape press (only created on interaction)
function ensureAudio() {
  if (muted) return null;
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    audioCtx = new AC();
    const len = audioCtx.sampleRate;
    noiseBuffer = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = last * 0.65 + w * 0.35;
      data[i] = last;
    }
  }
  if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  return audioCtx;
}

function playPaperSound(kind = 'place') {
  const ac = ensureAudio();
  if (!ac || !noiseBuffer) return;
  const now = ac.currentTime;
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = kind === 'tape' ? 2400 : 1550;
  filter.Q.value = kind === 'tape' ? 1.8 : 0.9;
  const g = ac.createGain();
  const dur = kind === 'tape' ? 0.14 : 0.11;
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(kind === 'tape' ? 0.022 : 0.018, now + 0.018);
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  src.connect(filter).connect(g).connect(ac.destination);
  src.start(now, Math.random() * 0.4, dur + 0.02);
}

// Paper fiber texture canvas
let seed = 3141;
function rand() {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}
const fiberCanvas = document.createElement('canvas');
fiberCanvas.width = 240;
fiberCanvas.height = 240;
const fCtx = fiberCanvas.getContext('2d');
for (let i = 0; i < 3600; i++) {
  fCtx.fillStyle = i % 3 === 0 ? 'rgba(95, 74, 46, 0.035)' : 'rgba(255, 252, 244, 0.04)';
  fCtx.fillRect(rand() * 240, rand() * 240, 1.4, 1.4);
}
for (let i = 0; i < 65; i++) {
  fCtx.strokeStyle = 'rgba(130, 102, 68, 0.06)';
  fCtx.lineWidth = 0.7;
  const x = rand() * 240;
  const y = rand() * 240;
  fCtx.beginPath();
  fCtx.moveTo(x, y);
  fCtx.lineTo(x + (rand() - 0.5) * 14, y + (rand() - 0.5) * 14);
  fCtx.stroke();
}
const fiberPattern = ctx.createPattern(fiberCanvas, 'repeat');

// Dimensions
let W = 1440;
let H = 1000;
let sheet = { x: 48, y: 42, w: 1344, h: 916 };

function updateSize() {
  const narrow = window.innerWidth <= 640;
  W = narrow ? 1080 : 1440;
  H = narrow ? 1220 : 1000;
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  const padX = narrow ? 36 : 52;
  const padY = narrow ? 36 : 44;
  sheet = { x: padX, y: padY, w: W - padX * 2, h: H - padY * 2 };
  render(true);
}

// ============================================================
// Hand-crafted Botanical Specimen Painters (museum pressed look)
// ============================================================

function drawWashiTape(c, x, y, len, angle) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  const w = len;
  const h = 22;
  // Soft shadow under tape
  c.fillStyle = 'rgba(65, 50, 32, 0.09)';
  c.fillRect(-w / 2 + 2, -h / 2 + 3, w, h);
  // Translucent cream washi strip with torn serrated ends
  c.fillStyle = 'rgba(247, 239, 218, 0.78)';
  c.beginPath();
  c.moveTo(-w / 2, -h / 2);
  c.lineTo(w / 2, -h / 2);
  for (let i = 0; i <= 5; i++) {
    const ty = -h / 2 + (i / 5) * h;
    c.lineTo(w / 2 + (i % 2 ? -3 : 2), ty);
  }
  c.lineTo(-w / 2, h / 2);
  for (let i = 5; i >= 0; i--) {
    const ty = -h / 2 + (i / 5) * h;
    c.lineTo(-w / 2 + (i % 2 ? 3 : -2), ty);
  }
  c.closePath();
  c.fill();
  c.strokeStyle = 'rgba(176, 154, 118, 0.34)';
  c.lineWidth = 1;
  c.stroke();
  // Subtle diagonal fiber lines inside washi tape
  c.strokeStyle = 'rgba(255, 255, 255, 0.32)';
  c.beginPath();
  c.moveTo(-w * 0.35, -h * 0.2);
  c.lineTo(w * 0.3, -h * 0.25);
  c.moveTo(-w * 0.25, h * 0.22);
  c.lineTo(w * 0.38, h * 0.16);
  c.stroke();
  c.restore();
}

// Dry pigment and small age spots, repeatable on every redraw and export.
function leafGrain(c) {
  c.shadowColor = 'transparent';
  for (let i = 1; i < 430; i++) {
    const x = Math.sin(i * 77.3) * 108;
    const y = Math.sin(i * 41.7) * 106 - 12;
    c.fillStyle = i % 3 ? 'rgba(103,47,9,.22)' : 'rgba(255,240,160,.34)';
    c.beginPath();
    c.ellipse(x, y, i % 17 ? 0.65 : 2.2, i % 17 ? 1 : 1.6, i, 0, Math.PI * 2);
    c.fill();
  }
}

function drawGinkgo(c) {
  // Slender woody petiole stem
  c.strokeStyle = '#8b6830';
  c.lineWidth = 4.5;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(0, 118);
  c.quadraticCurveTo(-8, 62, 0, 18);
  c.stroke();

  // Golden fan-shaped bilobed leaf
  const g = c.createRadialGradient(0, 12, 10, 0, -45, 138);
  g.addColorStop(0, '#c6932b');
  g.addColorStop(0.45, '#e8bc48');
  g.addColorStop(0.84, '#f3d46a');
  g.addColorStop(1, '#d39c2e');
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(0, 22);
  c.bezierCurveTo(-56, 2, -108, -32, -106, -78);
  c.bezierCurveTo(-92, -112, -46, -124, -10, -102);
  // Central characteristic ginkgo cleft notch
  c.quadraticCurveTo(0, -68, 10, -102);
  c.bezierCurveTo(46, -124, 94, -112, 106, -76);
  c.bezierCurveTo(108, -32, 56, 2, 0, 22);
  c.closePath();
  c.fill();
  c.strokeStyle = 'rgba(136, 94, 24, 0.45)';
  c.lineWidth = 1.6;
  c.stroke();

  // Delicate radial dichotomous fan veins
  c.save();
  c.clip();
  leafGrain(c);
  c.strokeStyle = 'rgba(148, 100, 26, 0.34)';
  c.lineWidth = 1.1;
  for (let i = -14; i <= 14; i++) {
    const ang = -Math.PI / 2 + i * 0.088;
    const r = 162;
    c.beginPath();
    c.moveTo(0, 20);
    c.quadraticCurveTo(Math.cos(ang) * r * 0.5, 20 + Math.sin(ang) * r * 0.55, Math.cos(ang) * r, 20 + Math.sin(ang) * r);
    c.stroke();
  }
  c.restore();
}

function drawMaple(c) {
  // Slender dark-crimson stem
  c.strokeStyle = '#73352a';
  c.lineWidth = 3.8;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(0, 128);
  c.quadraticCurveTo(10, 74, 0, 22);
  c.stroke();

  // 7-lobed Japanese Momiji leaf
  const g = c.createRadialGradient(0, 12, 8, 0, -24, 130);
  g.addColorStop(0, '#962720');
  g.addColorStop(0.42, '#c83e28');
  g.addColorStop(0.82, '#dd6632');
  g.addColorStop(1, '#a93022');
  c.fillStyle = g;

  const lobes = [
    [-2.25, 0.56], [-1.52, 0.84], [-0.74, 1.02], [0, 1.18],
    [0.74, 1.02], [1.52, 0.84], [2.25, 0.56],
  ];
  const R = 108;
  c.beginPath();
  c.moveTo(0, 24);
  for (let i = 0; i < lobes.length; i++) {
    const [angOff, lenMul] = lobes[i];
    const a = -Math.PI / 2 + angOff;
    const length = R * lenMul;
    c.save();
    c.translate(0, 14);
    c.rotate(a);
    for (const side of [-1, 1]) {
      for (let j = 0; j <= 18; j++) {
        const t = 0.23 + 0.77 * (side < 0 ? j : 18 - j) / 18;
        const edge = Math.sin(Math.PI * t) * (j % 2 ? 0.184 : 0.143);
        c.lineTo(length * (t + (j % 2 ? 0.04 : 0)), length * edge * side);
      }
    }
    c.restore();
  }
  c.closePath();
  c.fill();
  c.strokeStyle = 'rgba(110, 28, 22, 0.42)';
  c.lineWidth = 1.4;
  c.stroke();

  c.save();
  c.clip();
  leafGrain(c);
  for (const [a, size] of lobes) {
    c.save();
    c.translate(0, 14);
    c.rotate(a);
    c.scale(size, size);
    c.strokeStyle = 'rgba(255,216,117,.45)';
    c.lineWidth = 0.8;
    c.beginPath();
    for (let j = 2; j < 9; j++) {
      for (const side of [-1, 1]) {
        c.moveTo(0, -j * 10);
        c.quadraticCurveTo(side * 7, -j * 10 - 9, side * 18, -j * 10 - 15);
      }
    }
    c.stroke();
    c.restore();
  }
  c.restore();

  // Palmate veins
  c.strokeStyle = 'rgba(248, 206, 152, 0.36)';
  c.lineWidth = 1.3;
  for (const [angOff, lenMul] of lobes) {
    const a = -Math.PI / 2 + angOff;
    c.beginPath();
    c.moveTo(0, 16);
    c.lineTo(Math.cos(a) * R * lenMul * 0.86, 14 + Math.sin(a) * R * lenMul * 0.86);
    c.stroke();
  }
}

function drawCamellia(c) {
  // Woody twig stem
  c.strokeStyle = '#5c4b37';
  c.lineWidth = 5;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(-4, 134);
  c.quadraticCurveTo(2, 68, 0, 0);
  c.stroke();

  // Two glossy dark-emerald pressed camellia leaves
  for (const [lx, ly, rot, sx] of [[-42, 46, -0.78, 1], [44, 52, 0.72, -1]]) {
    c.save();
    c.translate(lx, ly);
    c.rotate(rot);
    c.scale(sx, 1);
    const lg = c.createLinearGradient(0, -50, 0, 50);
    lg.addColorStop(0, '#3e6b47');
    lg.addColorStop(0.6, '#2b5136');
    lg.addColorStop(1, '#203c2a');
    c.fillStyle = lg;
    c.beginPath();
    c.moveTo(0, 48);
    c.bezierCurveTo(-34, 24, -36, -24, 0, -56);
    c.bezierCurveTo(36, -24, 34, 24, 0, 48);
    c.closePath();
    c.fill();
    c.strokeStyle = 'rgba(182, 212, 168, 0.38)';
    c.lineWidth = 1.3;
    c.beginPath();
    c.moveTo(0, 44);
    c.lineTo(0, -48);
    for (let k = -26; k <= 24; k += 14) {
      c.moveTo(0, k);
      c.lineTo(-16, k - 10);
      c.moveTo(0, k);
      c.lineTo(16, k - 10);
    }
    c.stroke();
    c.restore();
  }

  // Layered pressed crimson-rose petals (outer ring + inner ring)
  c.save();
  c.translate(0, -24);
  for (let ring = 0; ring < 2; ring++) {
    const count = ring === 0 ? 6 : 5;
    const dist = ring === 0 ? 44 : 26;
    const pr = ring === 0 ? 42 : 30;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + ring * 0.45;
      c.save();
      c.rotate(a);
      const pg = c.createRadialGradient(0, -dist * 0.4, 4, 0, -dist, pr * 1.4);
      pg.addColorStop(0, ring === 0 ? '#a72936' : '#c63b47');
      pg.addColorStop(0.6, ring === 0 ? '#d24c58' : '#e46c74');
      pg.addColorStop(1, '#f09aa0');
      c.fillStyle = pg;
      c.beginPath();
      c.ellipse(0, -dist, pr * 0.84, pr, 0, 0, TAU);
      c.fill();
      c.strokeStyle = 'rgba(130, 28, 38, 0.25)';
      c.lineWidth = 1.2;
      c.stroke();
      c.restore();
    }
  }
  // Golden stamen crown in center
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * TAU;
    const r = 10 + (i % 3) * 6;
    c.strokeStyle = '#f2d98c';
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    c.stroke();
    c.fillStyle = '#e5aa2b';
    c.beginPath();
    c.arc(Math.cos(a) * r, Math.sin(a) * r, 3.2, 0, TAU);
    c.fill();
  }
  c.restore();
}

function drawFoxtail(c) {
  // Arching grass culm stem & slender leaf blade
  c.strokeStyle = '#738243';
  c.lineWidth = 3.5;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(-16, 146);
  c.quadraticCurveTo(-18, 42, 8, -118);
  c.stroke();

  // Slender curving grass leaf
  c.fillStyle = '#6f8145';
  c.beginPath();
  c.moveTo(-16, 76);
  c.quadraticCurveTo(-68, 22, -74, -26);
  c.quadraticCurveTo(-48, 22, -13, 62);
  c.closePath();
  c.fill();

  // Feathery golden-sage bristle seed head
  for (let i = 0; i < 42; i++) {
    const t = i / 41;
    const cy = 6 - t * 134;
    const cx = -10 + t * 20 + Math.sin(t * Math.PI) * 6;
    const halfW = Math.sin(t * Math.PI) * 24 + 5;
    // Fine golden bristle awns
    c.strokeStyle = i % 2 ? 'rgba(182, 168, 92, 0.72)' : 'rgba(128, 145, 74, 0.72)';
    c.lineWidth = 1.2;
    for (const side of [-1, 1]) {
      c.beginPath();
      c.moveTo(cx, cy);
      c.lineTo(cx + side * (halfW + 14), cy - 11 - (i % 4) * 2);
      c.stroke();
    }
    // Plump seed husk grain
    c.fillStyle = i % 3 === 0 ? '#d8c273' : '#96a658';
    c.beginPath();
    c.ellipse(cx - halfW * 0.38, cy, 5.2, 3.1, -0.4, 0, TAU);
    c.ellipse(cx + halfW * 0.38, cy, 5.2, 3.1, 0.4, 0, TAU);
    c.fill();
  }
}

function drawFern(c) {
  // Slender arching woodland fern rachis
  c.strokeStyle = '#4c663d';
  c.lineWidth = 3.4;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(0, 148);
  c.quadraticCurveTo(-10, 20, 12, -142);
  c.stroke();

  // Graduated opposite pairs of delicate pinnae leaflets
  const pairs = 13;
  for (let i = 0; i < pairs; i++) {
    const t = i / (pairs - 1);
    const y = 96 - t * 224;
    const cx = -4 + t * 14 + Math.sin(t * Math.PI) * -6;
    const len = (Math.sin(t * Math.PI * 0.88 + 0.2) * 78 + 14);
    for (const side of [-1, 1]) {
      c.save();
      c.translate(cx, y);
      c.rotate(side * (0.28 + t * 0.22));
      const g = c.createLinearGradient(0, 0, side * len, 0);
      g.addColorStop(0, '#3c6138');
      g.addColorStop(0.65, '#598249');
      g.addColorStop(1, '#7ea05b');
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(0, 0);
      c.quadraticCurveTo(side * len * 0.45, -13, side * len, -2);
      c.quadraticCurveTo(side * len * 0.45, 11, 0, 4);
      c.closePath();
      c.fill();
      c.strokeStyle = 'rgba(210, 232, 178, 0.3)';
      c.lineWidth = 0.9;
      c.beginPath();
      c.moveTo(0, 1);
      c.lineTo(side * len * 0.85, -1);
      c.stroke();
      c.restore();
    }
  }
}

function drawHydrangea(c) {
  // Soft stem & small supporting leaf
  c.strokeStyle = '#5c7258';
  c.lineWidth = 4;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(0, 126);
  c.quadraticCurveTo(-6, 70, 0, 12);
  c.stroke();

  // Cluster of 6 translucent pressed 4-petal hydrangea florets
  const florets = [
    [-46, -42, 0.92, '#7c92c9', '#a9bce8'],
    [42, -46, 0.94, '#8b7ec2', '#b9aee6'],
    [-58, 12, 0.88, '#6c84bd', '#9cb3e0'],
    [52, 8, 0.88, '#7a8fc7', '#adc0eb'],
    [-6, -72, 0.96, '#8488c8', '#b7b9ea'],
    [2, -10, 1.04, '#6e86c2', '#a8bee9'],
  ];
  for (const [fx, fy, sc, colA, colB] of florets) {
    c.save();
    c.translate(fx, fy);
    c.scale(sc, sc);
    c.rotate((fx + fy) * 0.015);
    for (let p = 0; p < 4; p++) {
      c.save();
      c.rotate((p * Math.PI) / 2 + 0.35);
      const pg = c.createRadialGradient(0, -10, 2, 0, -24, 30);
      pg.addColorStop(0, colA);
      pg.addColorStop(0.7, colB);
      pg.addColorStop(1, 'rgba(222, 230, 248, 0.88)');
      c.fillStyle = pg;
      c.beginPath();
      c.ellipse(0, -22, 17, 21, 0, 0, TAU);
      c.fill();
      c.strokeStyle = 'rgba(72, 84, 134, 0.25)';
      c.lineWidth = 1;
      c.stroke();
      c.restore();
    }
    c.fillStyle = '#f2e8bd';
    c.beginPath();
    c.arc(0, 0, 4.5, 0, TAU);
    c.fill();
    c.restore();
  }
}

const PAINTERS = {
  ginkgo: drawGinkgo,
  maple: drawMaple,
  camellia: drawCamellia,
  foxtail: drawFoxtail,
  fern: drawFern,
  hydrangea: drawHydrangea,
};

// Rasterize once at export resolution. Dragging only composites the pressed layers.
const cutouts = new Map();
for (const btn of specBtns) {
  const cutout = document.createElement('canvas');
  cutout.width = cutout.height = 520;
  const ink = cutout.getContext('2d');
  ink.translate(260, 260);
  ink.scale(1.5, 1.5);
  PAINTERS[btn.dataset.specimen](ink);
  cutouts.set(btn.dataset.specimen, cutout);
  const preview = btn.querySelector('canvas').getContext('2d');
  preview.translate(60, 60);
  preview.scale(0.37, 0.37);
  preview.rotate(-0.28);
  preview.drawImage(cutout, -260 / 1.5, -260 / 1.5, 520 / 1.5, 520 / 1.5);
}

function specimenScale(item) {
  return item.scale * (W === 1080 ? 1.21 : 1.34);
}

function drawSpecimen(c, item, showSelection) {
  const px = sheet.x + item.x * sheet.w;
  const py = sheet.y + item.y * sheet.h;
  const sc = specimenScale(item);

  c.save();
  c.translate(px, py);
  c.rotate((item.rot * Math.PI) / 180);
  c.scale((item.flip || 1) * sc, sc);

  // Subtle flat pressed-on-paper contact shadow
  c.save();
  c.shadowColor = 'rgba(54, 40, 24, 0.2)';
  c.shadowBlur = 10;
  c.shadowOffsetX = 3;
  c.shadowOffsetY = 5;
  c.drawImage(cutouts.get(item.type), -260 / 1.5, -260 / 1.5, 520 / 1.5, 520 / 1.5);
  c.restore();

  // Translucent washi tape across lower stem
  if (item.tape) {
    drawWashiTape(c, 0, 82, 92, -0.14 * (item.flip || 1));
  }

  // Delicate antique-brass corner brackets when selected (omitted during PNG export)
  if (showSelection) {
    c.save();
    c.strokeStyle = 'rgba(163, 74, 41, 0.72)';
    c.lineWidth = 2;
    const halfWidth = item.type === 'fern' || item.type === 'foxtail' ? 66 : 112;
    c.beginPath();
    for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
      c.moveTo(dx * (halfWidth - 16), dy * 146);
      c.lineTo(dx * halfWidth, dy * 146);
      c.lineTo(dx * halfWidth, dy * 130);
    }
    c.stroke();
    c.restore();
  }
  c.restore();
}

function drawSpecimenLabel(c, paper) {
  const narrow = W === 1080;
  const lw = narrow ? 433 : 410;
  const lh = narrow ? 154 : 162;
  const lx = sheet.x + sheet.w - lw - 42;
  const ly = sheet.y + sheet.h - lh - 38;

  // Slip shadow
  c.fillStyle = 'rgba(60, 44, 24, 0.08)';
  c.fillRect(lx + 3, ly + 4, lw, lh);

  // Label paper
  c.fillStyle = '#fffdf7';
  c.fillRect(lx, ly, lw, lh);
  c.strokeStyle = paper.rule;
  c.lineWidth = 1.6;
  c.strokeRect(lx, ly, lw, lh);
  c.strokeStyle = 'rgba(138, 114, 78, 0.32)';
  c.lineWidth = 1;
  c.strokeRect(lx + 6, ly + 6, lw - 12, lh - 12);

  // Header line
  c.fillStyle = paper.sub;
  c.font = '600 13px ui-monospace, Menlo, monospace';
  c.textAlign = 'left';
  c.textBaseline = 'top';
  c.fillText(FOLIO_HEADER, lx + 20, ly + 18);

  c.strokeStyle = 'rgba(138, 114, 78, 0.28)';
  c.beginPath();
  c.moveTo(lx + 18, ly + 40);
  c.lineTo(lx + lw - 18, ly + 40);
  c.stroke();

  // Dynamic Latin botanical names of placed specimens
  const uniqueLatin = [...new Set(items.map((it) => LATIN[it.type]).filter(Boolean))];
  const latinLine = uniqueLatin.length ? uniqueLatin.slice(0, 3).join(' · ') : '—';
  c.fillStyle = paper.sub;
  c.font = 'italic 15px Georgia, serif';
  c.fillText(latinLine, lx + 20, ly + 54, lw - 88);

  // Collector custom note
  const noteStr = noteInput.value.trim();
  c.fillStyle = paper.ink;
  c.font = `600 ${narrow ? 32 : 23}px "Songti SC", "Hiragino Mincho ProN", Georgia, serif`;
  c.fillText(noteStr, lx + 20, ly + 92, lw - 96);

  // Vermilion collector's square seal stamp on right
  const sx = lx + lw - 58;
  const sy = ly + lh - 64;
  c.save();
  c.strokeStyle = '#b43a24';
  c.lineWidth = 2.4;
  c.strokeRect(sx, sy, 36, 36);
  c.fillStyle = '#b43a24';
  c.font = '700 20px "Songti SC", "Hiragino Mincho ProN", serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('箋', sx + 18, sy + 19);
  c.restore();
}

function render(includeSelection = true) {
  const paper = PAPERS[paperIndex] || PAPERS[0];

  // Warm antique wooden desk rim surrounding the archival sheet
  const desk = ctx.createLinearGradient(0, 0, W, H);
  desk.addColorStop(0, '#4d3b2d');
  desk.addColorStop(0.5, '#3b2d22');
  desk.addColorStop(1, '#2b2018');
  ctx.fillStyle = desk;
  ctx.fillRect(0, 0, W, H);

  // Sheet drop shadow
  ctx.fillStyle = 'rgba(15, 10, 6, 0.42)';
  ctx.fillRect(sheet.x + 8, sheet.y + 12, sheet.w, sheet.h);

  // Archival cotton paper body
  ctx.fillStyle = paper.card;
  ctx.fillRect(sheet.x, sheet.y, sheet.w, sheet.h);

  // Warm subtle corner vignette / vintage patina
  const patina = ctx.createRadialGradient(
    sheet.x + sheet.w * 0.5, sheet.y + sheet.h * 0.48, sheet.w * 0.25,
    sheet.x + sheet.w * 0.5, sheet.y + sheet.h * 0.5, sheet.w * 0.72
  );
  patina.addColorStop(0, 'rgba(255,255,255,0)');
  patina.addColorStop(1, paper.fox);
  ctx.fillStyle = patina;
  ctx.fillRect(sheet.x, sheet.y, sheet.w, sheet.h);

  // Delicate pencil graph grid inside inner margin
  const m = 28;
  ctx.save();
  ctx.beginPath();
  ctx.rect(sheet.x + m, sheet.y + m, sheet.w - m * 2, sheet.h - m * 2);
  ctx.clip();
  ctx.strokeStyle = paper.grid;
  ctx.lineWidth = 1;
  const step = 36;
  ctx.beginPath();
  for (let gx = sheet.x + m; gx <= sheet.x + sheet.w - m; gx += step) {
    ctx.moveTo(gx, sheet.y + m);
    ctx.lineTo(gx, sheet.y + sheet.h - m);
  }
  for (let gy = sheet.y + m; gy <= sheet.y + sheet.h - m; gy += step) {
    ctx.moveTo(sheet.x + m, gy);
    ctx.lineTo(sheet.x + sheet.w - m, gy);
  }
  ctx.stroke();
  ctx.restore();

  // Double engraved folio border frame
  ctx.strokeStyle = paper.rule;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(sheet.x + m, sheet.y + m, sheet.w - m * 2, sheet.h - m * 2);
  ctx.strokeStyle = 'rgba(138, 114, 78, 0.3)';
  ctx.lineWidth = 1;
  ctx.strokeRect(sheet.x + m + 7, sheet.y + m + 7, sheet.w - (m + 7) * 2, sheet.h - (m + 7) * 2);

  // A folded ribbon and a bent brass wire straddle the top edge.
  ctx.save();
  ctx.translate(sheet.x + sheet.w - 122, sheet.y);
  ctx.fillStyle = '#963f2e';
  ctx.beginPath();
  ctx.moveTo(-33, -11);
  ctx.lineTo(29, -11);
  ctx.lineTo(29, 124);
  ctx.lineTo(-2, 99);
  ctx.lineTo(-33, 124);
  ctx.fill();
  ctx.fillStyle = '#d79762';
  for (const x of [-27, 21]) ctx.fillRect(x, -10, 2, 122);
  ctx.rotate(0.06);
  ctx.beginPath();
  ctx.moveTo(-17, 5);
  ctx.arc(0, 5, 17, Math.PI, 2 * Math.PI);
  ctx.lineTo(17, 69);
  ctx.arc(3, 69, 14, 0, Math.PI);
  ctx.lineTo(-11, 15);
  ctx.arc(-2, 15, 9, Math.PI, 2 * Math.PI);
  ctx.lineTo(7, 61);
  ctx.shadowColor = '#48240c88';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 3;
  ctx.strokeStyle = '#926229';
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = '#ffdf93';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // Folio index mark at top-left
  ctx.fillStyle = paper.sub;
  ctx.font = '500 19px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(`FOLIO № 0${paperIndex + 1} · BOTANICAL ARCHIVE`, sheet.x + m + 20, sheet.y + m + 18);

  ctx.save();
  ctx.beginPath();
  ctx.rect(sheet.x, sheet.y, sheet.w, sheet.h);
  ctx.clip();
  items.forEach((item, idx) => {
    drawSpecimen(ctx, item, includeSelection && idx === selectedIndex);
  });
  ctx.restore();

  // Bottom-right museum specimen label
  drawSpecimenLabel(ctx, paper);

  // Fine archival cotton paper fiber overlay
  if (fiberPattern) {
    ctx.fillStyle = fiberPattern;
    ctx.fillRect(sheet.x, sheet.y, sheet.w, sheet.h);
  }
}

// ============================================================
// State persistence (#sheet=...) & UI sync
// ============================================================

function encodeHash() {
  const parts = items.map((it) => {
    const ti = SPEC_IDS.indexOf(it.type);
    const { x, y, rot, scale } = it;
    const f = it.flip < 0 ? 1 : 0;
    const tp = it.tape ? 1 : 0;
    return [ti, x, y, rot, f, tp, scale].join(':');
  });
  const noteEnc = encodeURIComponent(noteInput.value.trim());
  return `#sheet=${paperIndex}|${parts.join(',')}|${noteEnc}`;
}

function syncUI(pushHash = true) {
  stateEl.dataset.count = String(items.length);
  specBtns.forEach((btn) => { btn.disabled = items.length >= 14; });
  const sel = items[selectedIndex];
  stateEl.dataset.selectedRot = sel ? String(Math.round(sel.rot)) : '0';
  countText.textContent = `${items.length} ${COUNT_UNIT}`;

  const hasSel = Boolean(sel);
  for (const b of [rotLBtn, rotRBtn, flipBtn, tapeBtn, removeBtn]) {
    b.disabled = !hasSel;
  }
  tapeBtn.setAttribute('aria-pressed', String(Boolean(sel && sel.tape)));

  paperBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(i === paperIndex)));
  layoutBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(i === layoutIndex)));

  if (pushHash) {
    const hash = encodeHash();
    if (location.hash !== hash) {
      history.replaceState(null, '', location.pathname + location.search + hash);
    }
  }
  for (const link of document.querySelectorAll('.langs a')) link.hash = location.hash;
  render(true);
}

function loadLayout(idx, pushHash = true) {
  layoutIndex = idx;
  items = LAYOUTS[idx].map((it) => ({ ...it }));
  selectedIndex = items.length ? 0 : -1;
  syncUI(pushHash);
}

function readHash() {
  const m = location.hash.match(/^#sheet=([0-2])\|([^|]*)\|(.*)$/);
  noteInput.value = '';
  if (!m) {
    noteInput.value = noteInput.defaultValue;
    paperIndex = 0;
    loadLayout(0, false);
    return;
  }
  paperIndex = Number(m[1]);
  layoutIndex = -1;
  items = [];
  if (m[2]) {
    for (const seg of m[2].split(',').slice(0, 14)) {
      const nums = seg.split(':').map(Number);
      if (nums.length === 7 && nums.every(Number.isFinite) && SPEC_IDS[nums[0]]) {
        items.push({
          type: SPEC_IDS[nums[0]],
          x: Math.max(0.1, Math.min(0.9, nums[1])),
          y: Math.max(0.1, Math.min(0.9, nums[2])),
          rot: nums[3],
          flip: nums[4] ? -1 : 1,
          tape: Boolean(nums[5]),
          scale: Math.max(0.9, Math.min(1.1, nums[6])),
        });
      }
    }
  }
  try {
    const decoded = decodeURIComponent(m[3]);
    if (decoded) noteInput.value = decoded.slice(0, 28);
  } catch {}
  selectedIndex = items.length ? items.length - 1 : -1;
  syncUI(false);
}

// ============================================================
// Pointer drag & keyboard controls
// ============================================================

let dragging = false;
let dragOff = { x: 0, y: 0 };

function pointerToCanvas(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - rect.left) * W) / rect.width,
    y: ((e.clientY - rect.top) * H) / rect.height,
  };
}

function hitTest(px, py) {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    const ix = sheet.x + it.x * sheet.w;
    const iy = sheet.y + it.y * sheet.h;
    if (Math.hypot(px - ix, py - iy) < 130 * specimenScale(it)) return i;
  }
  return -1;
}

canvas.addEventListener('pointerdown', (e) => {
  if (!e.isPrimary) return;
  const pt = pointerToCanvas(e);
  const hit = hitTest(pt.x, pt.y);
  if (hit >= 0) {
    // Bring picked specimen to top layer
    const [picked] = items.splice(hit, 1);
    items.push(picked);
    selectedIndex = items.length - 1;
    dragging = true;
    canvas.classList.add('dragging');
    const ix = sheet.x + picked.x * sheet.w;
    const iy = sheet.y + picked.y * sheet.h;
    dragOff = { x: pt.x - ix, y: pt.y - iy };
    canvas.setPointerCapture?.(e.pointerId);
    playPaperSound('place');
    syncUI(true);
  } else {
    selectedIndex = -1;
    syncUI(false);
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (!dragging || selectedIndex < 0) return;
  const pt = pointerToCanvas(e);
  const it = items[selectedIndex];
  it.x = Math.max(0.12, Math.min(0.88, (pt.x - dragOff.x - sheet.x) / sheet.w));
  it.y = Math.max(0.14, Math.min(0.84, (pt.y - dragOff.y - sheet.y) / sheet.h));
  render(true);
});

function finishDrag() {
  if (!dragging) return;
  dragging = false;
  canvas.classList.remove('dragging');
  layoutIndex = -1;
  syncUI(true);
}
canvas.addEventListener('pointerup', finishDrag);
canvas.addEventListener('pointercancel', finishDrag);

// Keyboard manipulation on canvas
canvas.addEventListener('keydown', (e) => {
  if (e.key === ' ' && items.length) {
    e.preventDefault();
    selectedIndex = (selectedIndex + 1) % items.length;
    syncUI(false);
    return;
  }
  if (selectedIndex < 0 && items.length > 0) {
    selectedIndex = items.length - 1;
  }
  const it = items[selectedIndex];
  if (!it) return;
  const step = 0.025;
  if (e.key === 'ArrowLeft') { e.preventDefault(); it.x = Math.max(0.12, it.x - step); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); it.x = Math.min(0.88, it.x + step); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); it.y = Math.max(0.14, it.y - step); }
  else if (e.key === 'ArrowDown') { e.preventDefault(); it.y = Math.min(0.84, it.y + step); }
  else if (e.key === '[' || e.key === 'q' || e.key === 'Q') { e.preventDefault(); it.rot -= 12; }
  else if (e.key === ']' || e.key === 'e' || e.key === 'E') { e.preventDefault(); it.rot += 12; }
  else if (e.key === 'f' || e.key === 'F') { e.preventDefault(); it.flip *= -1; playPaperSound('place'); }
  else if (e.key === 't' || e.key === 'T') { e.preventDefault(); it.tape = !it.tape; playPaperSound('tape'); }
  else if (e.key === 'Delete' || e.key === 'Backspace') {
    e.preventDefault();
    items.splice(selectedIndex, 1);
    selectedIndex = items.length - 1;
    playPaperSound('place');
  } else return;
  layoutIndex = -1;
  syncUI(true);
});

// Add specimen from tray
specBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    const type = btn.dataset.specimen;
    if (!SPEC_IDS.includes(type)) return;
    if (items.length >= 14) return;
    const jitterX = (Math.random() - 0.5) * 0.24;
    const jitterY = (Math.random() - 0.5) * 0.2;
    items.push({
      type,
      x: Math.max(0.2, Math.min(0.78, 0.48 + jitterX)),
      y: Math.max(0.22, Math.min(0.72, 0.46 + jitterY)),
      rot: Math.round((Math.random() - 0.5) * 36),
      flip: 1,
      tape: true,
      scale: 1,
    });
    selectedIndex = items.length - 1;
    layoutIndex = -1;
    playPaperSound('place');
    syncUI(true);
  });
});

// Toolbar actions
rotLBtn.addEventListener('click', () => {
  if (selectedIndex < 0) return;
  items[selectedIndex].rot -= 15;
  layoutIndex = -1;
  playPaperSound('place');
  syncUI(true);
});
rotRBtn.addEventListener('click', () => {
  if (selectedIndex < 0) return;
  items[selectedIndex].rot += 15;
  layoutIndex = -1;
  playPaperSound('place');
  syncUI(true);
});
flipBtn.addEventListener('click', () => {
  if (selectedIndex < 0) return;
  items[selectedIndex].flip *= -1;
  layoutIndex = -1;
  playPaperSound('place');
  syncUI(true);
});
tapeBtn.addEventListener('click', () => {
  if (selectedIndex < 0) return;
  items[selectedIndex].tape = !items[selectedIndex].tape;
  layoutIndex = -1;
  playPaperSound('tape');
  syncUI(true);
});
removeBtn.addEventListener('click', () => {
  if (selectedIndex < 0) return;
  items.splice(selectedIndex, 1);
  selectedIndex = items.length - 1;
  layoutIndex = -1;
  playPaperSound('place');
  syncUI(true);
});

layoutBtns.forEach((btn, idx) => {
  btn.addEventListener('click', () => {
    playPaperSound('place');
    loadLayout(idx, true);
  });
});

paperBtns.forEach((btn, idx) => {
  btn.addEventListener('click', () => {
    paperIndex = idx;
    playPaperSound('place');
    syncUI(true);
  });
});

noteInput.addEventListener('input', () => syncUI(true));

muteBtn.addEventListener('click', () => {
  muted = !muted;
  muteBtn.setAttribute('aria-pressed', String(muted));
  muteBtn.textContent = muted ? `× ${muteBtn.dataset.off}` : `♪ ${muteBtn.dataset.on}`;
});

// Clean PNG card export (renders temporarily without selection brackets!)
exportBtn.addEventListener('click', () => {
  playPaperSound('tape');
  render(false);
  const card = document.createElement('canvas');
  card.width = W;
  card.height = H;
  const print = card.getContext('2d');
  print.fillStyle = '#fffefa';
  print.fillRect(0, 0, W, H);
  print.drawImage(canvas, sheet.x, sheet.y, sheet.w, sheet.h, sheet.x, sheet.y, sheet.w, sheet.h);
  const url = card.toDataURL('image/png');
  render(true);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'herbarium-folio.png';
  a.click();
  const prev = hintEl.textContent;
  hintEl.textContent = EXPORTED_MSG;
  setTimeout(() => {
    if (hintEl.textContent === EXPORTED_MSG) hintEl.textContent = prev;
  }, 2400);
});

updateSize();
window.addEventListener('resize', updateSize);
window.addEventListener('hashchange', readHash);
readHash();
