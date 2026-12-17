// editor di lettere con le mani
// mano destra: tocca il pollice con un dito per mettere una lettera (indice A, medio O, anulare !, mignolo *)
// mano sinistra: tocca il pollice con un dito per scegliere cosa cambiare (indice peso, medio grandezza,
// anulare italic), poi riapri e allarga le dita per cambiarlo; chiudi il pugno per fissare la modifica
// e passare a un'altra variabile. Apri il cerchio della destra per stampare la lettera sul foglio.
// due pollici su: salva il disegno come immagine PNG e pulisce il foglio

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
// SALVATAGGIO: un'immagine PNG del foglio
// il foglio viene prima scritto come SVG (con il font incorporato, UNICA_WOFF2 è in
// assets/unica-font.js), poi disegnato su un canvas e scaricato come PNG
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
text { font-family: "Unica Var", "Helvetica Neue", Helvetica, Arial, sans-serif; fill: #fff; text-anchor: middle; dominant-baseline: central; }
</style></defs>
<rect width="100%" height="100%" fill="#000"/>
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
  // l'SVG serve solo per disegnare l'immagine: si scarica soltanto il PNG
  const svg = buildSvg();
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
const left = {
  selected: null, // dito scelto (index, middle, ring), oppure null
  candidate: null,
  count: 0,
  value: 0,
  active: false, // il valore cambia solo dopo aver riaperto le dita (niente salti alla scelta)
  fistCount: 0,
  locked: new Set(), // variabili già fissate per la lettera in modifica
};
// fotogrammi di pugno della sinistra per fissare la modifica
const FIST_FRAMES = 6;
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
      left.locked = new Set();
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
// MANO SINISTRA
// - tocca il pollice con un dito: scegli la variabile (indice peso, medio grandezza, anulare italic)
// - riapri e allarga le dita: cambi il valore
// - chiudi il pugno: la modifica è fissata, e puoi sceglierne un'altra
// ------------------------------------------------------------------
function leftStep(l) {
  if (!l || !editor.editing) return;
  const fingersList = Object.keys(LEFT_VARS);

  // pugno: fissa la variabile che stai cambiando
  const fist = fingers(l);
  const isFist = fist.index.curl && fist.middle.curl && fist.ring.curl && fist.pinky.curl;
  left.fistCount = isFist ? left.fistCount + 1 : 0;
  if (left.fistCount === FIST_FRAMES && left.selected) {
    left.locked.add(LEFT_VARS[left.selected]);
    left.selected = null;
    left.active = false;
  }
  if (isFist) return; // nel pugno le dita sono vicine al pollice: non sono scelte

  // scelta della variabile: tocco del pollice con un dito
  const c = closestFinger(l, fingersList);
  if (c.d < PINCH_ON && c.finger !== left.selected) {
    left.count = c.finger === left.candidate ? left.count + 1 : 1;
    left.candidate = c.finger;
    if (left.count >= PINCH_FRAMES) {
      left.selected = c.finger;
      left.active = false; // il valore non cambia finché non riapri le dita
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
  // il valore inizia a cambiare solo dopo che hai riaperto le dita:
  // così toccare il pollice per scegliere non porta la variabile al minimo
  if (!left.active) {
    if (d < PINCH_OFF) return;
    left.active = true;
    left.value = t;
    left.locked.delete(LEFT_VARS[left.selected]); // la stai cambiando di nuovo
  }
  left.value += (t - left.value) * SPREAD_SMOOTH;
  editorSet(LEFT_VARS[left.selected], left.value);
}

// ------------------------------------------------------------------
// PANNELLO SUL FOGLIO: le tre variabili della lettera in modifica
// ------------------------------------------------------------------
const panelEl = document.getElementById("panel");
panelEl.innerHTML = Object.entries(LEFT_VARS).map(([finger, v]) =>
  `<div class="var" data-v="${v}"><span class="name">${VARIABLES[v].label}</span>` +
  `<span class="bar"><span class="fill"></span></span><span class="state"></span></div>`).join("");
const FINGER_NAMES = { index: "indice", middle: "medio", ring: "anulare" };

function updatePanel() {
  panelEl.hidden = !editor.editing;
  if (!editor.editing) return;
  Object.entries(LEFT_VARS).forEach(([finger, v]) => {
    const row = panelEl.querySelector(`[data-v="${v}"]`);
    const selected = left.selected === finger;
    const locked = left.locked.has(v);
    row.classList.toggle("selected", selected);
    row.classList.toggle("locked", locked && !selected);
    row.querySelector(".fill").style.width = editorGet(v) * 100 + "%";
    row.querySelector(".state").textContent = selected
      ? (left.active ? "pugno per fissare" : "apri le dita")
      : locked ? "fissato" : FINGER_NAMES[finger];
  });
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
// CURSORE SUL FOGLIO: dove nascerebbe la lettera con la mano destra
// il riconoscimento (15-30 volte al secondo) aggiorna solo "aim.target";
// il ciclo renderLoop (60 volte al secondo) muove il cursore verso il bersaglio
// in modo morbido, così non va a scatti
// ------------------------------------------------------------------

// filtro "One Euro": a mano quasi ferma toglie il tremolio,
// quando la muovi veloce filtra poco e non aggiunge ritardo
const FILTER_MIN_CUTOFF = 1.5; // più basso = meno tremolio da fermi, ma più ritardo
const FILTER_BETA = 6; // più alto = più reattivo nei movimenti veloci
// tempo che il cursore impiega a raggiungere la mano (secondi, circa)
const AIM_TAU = 0.04;

function makeFilter() {
  return { x: null, dx: 0, t: 0 };
}

function alpha(cutoff, dt) {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
}

function filterValue(f, value, t) {
  if (f.x === null) {
    f.x = value;
    f.t = t;
    return value;
  }
  const dt = Math.max((t - f.t) / 1000, 0.001);
  f.t = t;
  const dx = (value - f.x) / dt;
  f.dx += alpha(1, dt) * (dx - f.dx);
  const cutoff = FILTER_MIN_CUTOFF + FILTER_BETA * Math.abs(f.dx);
  f.x += alpha(cutoff, dt) * (value - f.x);
  return f.x;
}

const aimEl = document.getElementById("aim");
const aimLabelEl = aimEl.querySelector(".aim-label");
const aim = {
  visible: false,
  target: null, // { x, y } sul foglio (0-1), filtrato
  pos: null, // posizione disegnata, che insegue il bersaglio
  close: 0, // quanto è chiuso il cerchio: 0 aperto, 1 chiuso (bersaglio)
  closeNow: 0, // valore disegnato
  letter: "",
  fx: makeFilter(),
  fy: makeFilter(),
};

// chiamata dal riconoscimento: aggiorna solo il bersaglio
function aimStep(r, now) {
  aim.visible = !!r && !editor.editing;
  if (!aim.visible) {
    aim.fx.x = null; // quando la mano ricompare, il filtro riparte da capo
    aim.fy.x = null;
    aim.pos = null;
    return;
  }
  const c = closestFinger(r, Object.keys(RIGHT_LETTERS));
  const p = toSheet(center([r[4], r[TIPS[c.finger]]]));
  aim.target = { x: filterValue(aim.fx, p.x, now), y: filterValue(aim.fy, p.y, now) };
  // il cerchio si stringe mentre avvicini pollice e dito
  aim.close = 1 - Math.min(Math.max((c.d - PINCH_ON) / (0.9 - PINCH_ON), 0), 1);
  aim.letter = RIGHT_LETTERS[c.finger];
}

// grandezza del cerchio del cursore, in pixel: aperto e chiuso
const RING_OPEN = 44;
const RING_CLOSED = 10;

let lastRender = performance.now();
function renderLoop(now) {
  const dt = Math.min((now - lastRender) / 1000, 0.1);
  lastRender = now;
  aimEl.hidden = !aim.visible || !aim.target;
  if (!aimEl.hidden) {
    const k = 1 - Math.exp(-dt / AIM_TAU);
    if (!aim.pos) aim.pos = { ...aim.target };
    aim.pos.x += (aim.target.x - aim.pos.x) * k;
    aim.pos.y += (aim.target.y - aim.pos.y) * k;
    aim.closeNow += (aim.close - aim.closeNow) * k;
    aimEl.style.left = aim.pos.x * 100 + "%";
    aimEl.style.top = aim.pos.y * 100 + "%";
    aimEl.style.setProperty("--ring", RING_OPEN - aim.closeNow * (RING_OPEN - RING_CLOSED) + "px");
    // la lettera appare man mano che il cerchio si chiude
    aimEl.style.setProperty("--label", Math.max(0, (aim.closeNow - 0.3) / 0.7).toFixed(3));
    aimEl.classList.toggle("closing", aim.closeNow > 0.85);
    aimLabelEl.textContent = aim.letter;
  }
  requestAnimationFrame(renderLoop);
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
  aimStep(r, now);

  updatePanel();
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

requestAnimationFrame(renderLoop);
init();
