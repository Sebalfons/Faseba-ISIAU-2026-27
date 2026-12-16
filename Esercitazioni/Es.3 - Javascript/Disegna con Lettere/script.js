// editor di lettere con le mani
// mano destra: tocca il pollice con un dito per mettere una lettera (indice A, medio O, anulare !, mignolo *)
// mano sinistra: tocca il pollice con un dito per scegliere cosa cambiare (indice peso, medio grandezza,
// anulare italic), poi allarga le dita per cambiarlo. Apri il cerchio della destra per fissare la lettera.
// due pollici su: salva il disegno (SVG e PNG) e pulisce il foglio

// video e canvas per il rilevamento della mano
const video = document.getElementById("webcam");
const valueEl = document.getElementById("value");
const canvas = document.getElementById("overlay");
const ctx = canvas.getContext("2d");

let detector = null;

// ------------------------------------------------------------------
// LE VARIABILI DELLE LETTERE
// assi del font Unica: wght 100-1000, ital 0-1
// grandezza in cqw = percentuale della larghezza del foglio
// ------------------------------------------------------------------
const VARIABLES = {
  wght: { label: "Peso", min: 100, max: 1000, start: 400 },
  size: { label: "Grandezza", min: 4, max: 60, start: 20 },
  ital: { label: "Italic", min: 0, max: 1, start: 0 },
};

// ------------------------------------------------------------------
// STATO DEL DISEGNO
// ------------------------------------------------------------------
const sheetEl = document.getElementById("sheet");
const lettersEl = document.getElementById("letters");
const flashEl = document.getElementById("flash");

const editor = {
  letters: [], // lettere fissate: { char, x, y, wght, size, ital, el }
  editing: null, // lettera in modifica (stesso formato), oppure null
};

// applica posizione e variabili a una lettera sul foglio
function styleLetter(l) {
  l.el.style.left = l.x * 100 + "%";
  l.el.style.top = l.y * 100 + "%";
  l.el.style.fontSize = l.size + "cqw";
  l.el.style.fontVariationSettings = `"wght" ${Math.round(l.wght)}, "wdth" 100, "ital" ${l.ital.toFixed(2)}`;
}

// nuova lettera in modifica: x e y vanno da 0 a 1 (posizione sul foglio)
function editorStart(char, x, y) {
  if (editor.editing) editorCommit();
  const el = document.createElement("span");
  el.className = "letter editing";
  el.textContent = char;
  lettersEl.appendChild(el);
  editor.editing = {
    char, x, y, el,
    wght: VARIABLES.wght.start,
    size: VARIABLES.size.start,
    ital: VARIABLES.ital.start,
  };
  styleLetter(editor.editing);
}

// cambia una variabile della lettera in modifica: t va da 0 a 1
function editorSet(name, t) {
  const l = editor.editing;
  if (!l) return;
  const v = VARIABLES[name];
  l[name] = v.min + t * (v.max - v.min);
  styleLetter(l);
}

// valore attuale di una variabile, da 0 a 1
function editorGet(name) {
  const l = editor.editing;
  if (!l) return 0;
  const v = VARIABLES[name];
  return (l[name] - v.min) / (v.max - v.min);
}

// fissa la lettera in modifica sul foglio
function editorCommit() {
  const l = editor.editing;
  if (!l) return;
  l.el.classList.remove("editing");
  editor.letters.push(l);
  editor.editing = null;
}

function editorClear() {
  editor.letters.forEach((l) => l.el.remove());
  editor.letters = [];
}

// ------------------------------------------------------------------
// SALVATAGGIO: un file SVG e un'immagine PNG del foglio
// il font viene incorporato nell'SVG (UNICA_WOFF2 è in assets/unica-font.js),
// così il file si vede uguale anche su un altro computer
// ------------------------------------------------------------------
const SVG_W = 700; // il foglio è 7 x 10
const SVG_H = 1000;
const PNG_SCALE = 2; // il PNG è grande il doppio: 1400 x 2000 pixel

function escapeXml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]);
}

function buildSvg() {
  const texts = editor.letters.map((l) => {
    const size = (l.size / 100) * SVG_W;
    return `<text x="${(l.x * SVG_W).toFixed(1)}" y="${(l.y * SVG_H).toFixed(1)}" font-size="${size.toFixed(1)}" ` +
      `style="font-variation-settings: 'wght' ${Math.round(l.wght)}, 'wdth' 100, 'ital' ${l.ital.toFixed(2)}">${escapeXml(l.char)}</text>`;
  }).join("\n");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SVG_W}" height="${SVG_H}" viewBox="0 0 ${SVG_W} ${SVG_H}">
<defs><style>
@font-face { font-family: "Unica Var"; src: url(data:font/woff2;base64,${UNICA_WOFF2}) format("woff2"); font-weight: 1 1000; }
text { font-family: "Unica Var", "Helvetica Neue", Helvetica, Arial, sans-serif; fill: #000; text-anchor: middle; dominant-baseline: central; }
</style></defs>
<rect width="100%" height="100%" fill="#fff"/>
${texts}
</svg>`;
}

function download(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// nome del file con data e ora, es. disegno-20261216-2030.svg
function fileName(ext) {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `disegno-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.${ext}`;
}

// disegna l'SVG su un canvas per ottenere il PNG
function svgToPng(svg) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = SVG_W * PNG_SCALE;
      c.height = SVG_H * PNG_SCALE;
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(resolve, "image/png");
    };
    img.onerror = reject;
    img.src = url;
  });
}

let saving = false;

async function editorSave() {
  if (saving) return;
  saving = true;
  editorCommit();
  const svg = buildSvg();
  download(new Blob([svg], { type: "image/svg+xml" }), fileName("svg"));
  try {
    download(await svgToPng(svg), fileName("png"));
  } catch (e) {
    console.log("PNG non creato:", e);
  }
  flash("Salvato");
  editorClear(); // foglio pulito per un nuovo disegno
  saving = false;
}

// scritta che compare un attimo al centro del foglio
let flashTimer = null;
function flash(text) {
  flashEl.textContent = text;
  flashEl.classList.add("show");
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => flashEl.classList.remove("show"), 1500);
}

// ------------------------------------------------------------------
// FUNZIONI DI SUPPORTO PER LA MANO
// ------------------------------------------------------------------

// calcola la distanza tra due punti
function dist(p, q) {
  return Math.hypot(p.x - q.x, p.y - q.y);
}

// media di un gruppo di punti (il loro centro)
function center(points) {
  let x = 0, y = 0;
  points.forEach((p) => { x += p.x; y += p.y; });
  return { x: x / points.length, y: y / points.length };
}

// grandezza della mano: distanza tra polso e base del medio
// tutte le misure vengono divise per questa, così non dipendono
// da quanto la mano è vicina o lontana dalla camera
function handSize(k) {
  return dist(k[0], k[9]);
}

// un dito è disteso se la punta è più lontana dal polso della nocca centrale
// indice: punta 8, nocca 6 | medio: 12, 10 | anulare: 16, 14 | mignolo: 20, 18
function isExtended(k, tip, pip) {
  return dist(k[tip], k[0]) > dist(k[pip], k[0]) * 1.1;
}

function isCurled(k, tip, pip) {
  return dist(k[tip], k[0]) < dist(k[pip], k[0]);
}

// legge lo stato di tutte le dita di una mano
function fingers(k) {
  return {
    index: { ext: isExtended(k, 8, 6), curl: isCurled(k, 8, 6) },
    middle: { ext: isExtended(k, 12, 10), curl: isCurled(k, 12, 10) },
    ring: { ext: isExtended(k, 16, 14), curl: isCurled(k, 16, 14) },
    pinky: { ext: isExtended(k, 20, 18), curl: isCurled(k, 20, 18) },
  };
}

// ------------------------------------------------------------------
// RICONOSCIMENTO DEI GESTI DI UNA MANO
// ------------------------------------------------------------------

// pollice su o giù: le quattro dita sono chiuse a pugno
// e il pollice è disteso verso l'alto o verso il basso
// restituisce "up", "down" oppure null
function thumbDirection(k) {
  const f = fingers(k);
  const fist = f.index.curl && f.middle.curl && f.ring.curl && f.pinky.curl;
  if (!fist) return null;

  const size = handSize(k);
  // vettore dalla base del pollice (2) alla punta (4)
  const dx = (k[4].x - k[2].x) / size;
  const dy = (k[4].y - k[2].y) / size;

  // il pollice deve essere lungo e più verticale che orizzontale
  // (nell'immagine la y cresce verso il basso)
  if (Math.abs(dy) < 0.5 || Math.abs(dy) < Math.abs(dx)) return null;
  return dy < 0 ? "up" : "down";
}

// ------------------------------------------------------------------
// I GESTI
// ------------------------------------------------------------------

// punte delle dita (numeri dei punti di MediaPipe)
const TIPS = { index: 8, middle: 12, ring: 16, pinky: 20 };

// mano destra: dito che tocca il pollice -> lettera
const RIGHT_LETTERS = { index: "A", middle: "O", ring: "!", pinky: "*" };
// mano sinistra: dito che tocca il pollice -> variabile da cambiare
const LEFT_VARS = { index: "wght", middle: "size", ring: "ital" };

// cerchio chiuso se la distanza pollice-dito (divisa per la grandezza della mano)
// è sotto PINCH_ON; si considera aperto solo sopra PINCH_OFF.
// la differenza evita che la lettera si fissi per un tremolio
const PINCH_ON = 0.25;
const PINCH_OFF = 0.45;
const PINCH_FRAMES = 3; // fotogrammi di fila per confermare chiusura o apertura
const LOST_HOLD = 600; // se la mano destra sparisce per più di così (ms), la lettera si fissa

// mano sinistra: distanza pollice-dito che corrisponde a 0 e a 1
const SPREAD_MIN = 0.2;
const SPREAD_MAX = 1.0;
const SPREAD_SMOOTH = 0.3; // morbidezza del valore (0-1)

// due pollici su per salvare
const SAVE_FRAMES = 8;
const SAVE_COOLDOWN = 3000; // dopo un salvataggio, aspetta prima di poterne fare un altro (ms)

// parte dell'inquadratura che corrisponde al foglio (come la vedi nell'anteprima specchiata)
const AREA = { left: 0.15, right: 0.85, top: 0.1, bottom: 0.9 };

const right = { candidate: null, count: 0, finger: null, offCount: 0, lostSince: null };
const left = { selected: null, candidate: null, count: 0, value: 0 };
let saveCount = 0;
let lastSave = -Infinity;

// distanza pollice-dito divisa per la grandezza della mano
function pinchDist(k, finger) {
  return dist(k[4], k[TIPS[finger]]) / handSize(k);
}

// il dito più vicino al pollice, tra quelli indicati
function closestFinger(k, list) {
  let best = null;
  list.forEach((f) => {
    const d = pinchDist(k, f);
    if (!best || d < best.d) best = { finger: f, d };
  });
  return best;
}

// posizione sul foglio (0-1) di un punto della camera
function toSheet(p) {
  const mx = 1 - p.x / video.videoWidth; // la camera non è specchiata: ribalto
  const my = p.y / video.videoHeight;
  return {
    x: Math.min(Math.max((mx - AREA.left) / (AREA.right - AREA.left), 0.02), 0.98),
    y: Math.min(Math.max((my - AREA.top) / (AREA.bottom - AREA.top), 0.02), 0.98),
  };
}

// centro del palmo
function palmCenter(k) {
  return center([k[0], k[5], k[9], k[13], k[17]]);
}

// separa mano destra e sinistra dalla posizione:
// l'anteprima è specchiata, quindi la tua mano destra ha la x più piccola nell'immagine
function splitHands(hands) {
  const sorted = [...hands].sort((a, b) => palmCenter(a.keypoints).x - palmCenter(b.keypoints).x);
  if (sorted.length >= 2) return { r: sorted[0].keypoints, l: sorted[1].keypoints };
  if (sorted.length === 1) {
    const k = sorted[0].keypoints;
    return palmCenter(k).x < video.videoWidth / 2 ? { r: k, l: null } : { r: null, l: k };
  }
  return { r: null, l: null };
}

// ------------------------------------------------------------------
// MANO DESTRA: chiudere il cerchio crea la lettera, aprirlo la fissa
// ------------------------------------------------------------------
function rightStep(r, now) {
  if (!editor.editing) {
    right.finger = null;
    if (!r) { right.count = 0; return; }
    const c = closestFinger(r, Object.keys(RIGHT_LETTERS));
    if (c.d < PINCH_ON) {
      right.count = c.finger === right.candidate ? right.count + 1 : 1;
      right.candidate = c.finger;
    } else {
      right.count = 0;
    }
    if (right.count >= PINCH_FRAMES) {
      // la lettera nasce dove si toccano pollice e dito
      const p = toSheet(center([r[4], r[TIPS[c.finger]]]));
      editorStart(RIGHT_LETTERS[c.finger], p.x, p.y);
      right.finger = c.finger;
      right.count = 0;
      left.selected = null; // per ogni lettera nuova, scegli di nuovo la variabile con la sinistra
      right.offCount = 0;
      right.lostSince = null;
    }
    return;
  }

  // lettera in modifica: si fissa quando il cerchio si apre
  if (!r) {
    if (right.lostSince === null) right.lostSince = now;
    if (now - right.lostSince > LOST_HOLD) editorCommit();
    return;
  }
  right.lostSince = null;
  if (right.finger && pinchDist(r, right.finger) > PINCH_OFF) {
    right.offCount++;
    if (right.offCount >= PINCH_FRAMES) editorCommit();
  } else {
    right.offCount = 0;
  }
}

// ------------------------------------------------------------------
// MANO SINISTRA: toccare il pollice sceglie la variabile, allargare cambia il valore
// ------------------------------------------------------------------
function leftStep(l) {
  if (!l || !editor.editing) return;
  const fingersList = Object.keys(LEFT_VARS);
  const c = closestFinger(l, fingersList);

  // scelta della variabile: tocco del pollice con un dito
  if (c.d < PINCH_ON && c.finger !== left.selected) {
    left.count = c.finger === left.candidate ? left.count + 1 : 1;
    left.candidate = c.finger;
    if (left.count >= PINCH_FRAMES) {
      left.selected = c.finger;
      left.value = 0;
      left.count = 0;
    }
  } else if (c.finger === left.selected) {
    left.count = 0;
  }
  if (!left.selected) return;

  // se un altro dito si sta avvicinando al pollice (stai cambiando variabile), non tocco il valore
  const approaching = fingersList.some(
    (f) => f !== left.selected && pinchDist(l, f) < PINCH_ON * 1.6,
  );
  if (approaching) return;

  const d = pinchDist(l, left.selected);
  const t = Math.min(Math.max((d - SPREAD_MIN) / (SPREAD_MAX - SPREAD_MIN), 0), 1);
  left.value += (t - left.value) * SPREAD_SMOOTH;
  editorSet(LEFT_VARS[left.selected], left.value);
}

// ------------------------------------------------------------------
// DUE POLLICI SU: salva
// ------------------------------------------------------------------
function saveStep(hands, now) {
  const ups = hands.filter((h) => thumbDirection(h.keypoints) === "up").length;
  saveCount = ups >= 2 ? saveCount + 1 : 0;
  if (saveCount >= SAVE_FRAMES && now - lastSave > SAVE_COOLDOWN) {
    saveCount = 0;
    lastSave = now;
    editorSave();
  }
}

// ------------------------------------------------------------------
// SEGNO SUL FOGLIO: dove nascerebbe la lettera con la mano destra
// ------------------------------------------------------------------
const aimEl = document.getElementById("aim");
function aimStep(r) {
  aimEl.hidden = !r || !!editor.editing;
  if (aimEl.hidden) return;
  const c = closestFinger(r, Object.keys(RIGHT_LETTERS));
  const p = toSheet(center([r[4], r[TIPS[c.finger]]]));
  aimEl.style.left = p.x * 100 + "%";
  aimEl.style.top = p.y * 100 + "%";
}

// testo per l'intestazione
function statusText() {
  const r = editor.editing ? `Destra: ${editor.editing.char} in modifica` : "Destra: -";
  const v = left.selected ? LEFT_VARS[left.selected] : null;
  const l = v ? `Sinistra: ${VARIABLES[v].label} ${editorGet(v).toFixed(2)}` : "Sinistra: -";
  return `${r} · ${l}`;
}

// ------------------------------------------------------------------
// DISEGNO DELLA MANO SUL CANVAS
// ------------------------------------------------------------------

// le ossa del dito: coppie di punti da collegare
const BONES = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [0, 9], [9, 10], [10, 11], [11, 12],
  [0, 13], [13, 14], [14, 15], [15, 16],
  [0, 17], [17, 18], [18, 19], [19, 20],
];

function drawHand(k) {
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 2;
  BONES.forEach(([a, b]) => {
    ctx.beginPath();
    ctx.moveTo(k[a].x, k[a].y);
    ctx.lineTo(k[b].x, k[b].y);
    ctx.stroke();
  });
  ctx.fillStyle = "#f00";
  k.forEach((p) => {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
    ctx.fill();
  });
}

// ------------------------------------------------------------------
// CICLO DI RILEVAMENTO
// ------------------------------------------------------------------
async function detect() {
  const hands = await detector.estimateHands(video, { flipHorizontal: false });
  const now = performance.now();

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  hands.forEach((h) => drawHand(h.keypoints));

  const { r, l } = splitHands(hands);
  saveStep(hands, now);
  rightStep(r, now);
  leftStep(l);
  aimStep(r);

  valueEl.textContent = statusText();
  requestAnimationFrame(detect);
}

// inizializzazione del video e del canvas, e avvio del rilevamento
async function init() {
  try {
    await tf.setBackend("webgl");
    await tf.ready();
    detector = await handPoseDetection.createDetector(
      handPoseDetection.SupportedModels.MediaPipeHands,
      {
        runtime: "mediapipe",
        solutionPath: "https://cdn.jsdelivr.net/npm/@mediapipe/hands",
        modelType: "full",
        maxHands: 2, // mano destra per le lettere, sinistra per le variabili
      },
    );
    video.srcObject = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 480 }, height: { ideal: 360 }, facingMode: "user" },
    });
    video.addEventListener("loadeddata", () => {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      detect();
    });
  } catch (e) {
    valueEl.textContent = "Error: " + e.message;
  }
}

init();
