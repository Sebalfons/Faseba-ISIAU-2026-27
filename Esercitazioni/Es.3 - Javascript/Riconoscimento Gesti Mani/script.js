// script per riconoscere alcuni gesti della mano e applicarli al foglio
// gesti: pollice su/giù (una o due mani), dito medio, indice nel cerchio

// video e canvas per il rilevamento della mano
const video = document.getElementById("webcam");
const valueEl = document.getElementById("value");
const canvas = document.getElementById("overlay");
const ctx = canvas.getContext("2d");

// elemento del glifo da modificare in base al gesto
const glyph = document.querySelector(".glyph");

let detector = null;

// ------------------------------------------------------------------
// COSA SUCCEDE ALLA LETTERA PER OGNI GESTO
// "html": il testo da mostrare (può contenere <br> e <span>)
// assi del font Unica: wght 100-1000, wdth 62-100, ital 0-1
// "size": grandezza del testo. "cqw" = percentuale della larghezza del foglio
// "transform": rotate(90deg) gira le faccine verso il basso (gli occhi sopra, la bocca sotto)
// "anim" è il nome di un'animazione CSS (in style.css), oppure ""
// ------------------------------------------------------------------
const GESTURES = {
  none: {
    label: "-",
    // faccina neutra: il trattino ha la classe "flip", così a faccina girata resta orizzontale
    html: ':<span class="flip" style="position: relative; top: 0.05em">-</span>',
    wght: 400, wdth: 100, ital: 0,
    size: "95cqw", lineHeight: "100%",
    transform: "rotate(90deg)",
    anim: "",
  },
  thumbUp: {
    label: "Pollice su",
    html: ":)",
    wght: 400, wdth: 100, ital: 0,
    size: "95cqw", lineHeight: "100%",
    transform: "rotate(90deg)",
    anim: "",
  },
  thumbsUp2: {
    label: "Pollice su (due mani)",
    html: ":D",
    wght: 700, wdth: 100, ital: 0, // bold
    size: "95cqw", lineHeight: "100%",
    transform: "rotate(90deg)",
    anim: "",
  },
  thumbDown: {
    label: "Pollice giù",
    html: ":(",
    wght: 400, wdth: 100, ital: 0,
    size: "95cqw", lineHeight: "100%",
    transform: "rotate(90deg)",
    anim: "",
  },
  thumbsDown2: {
    label: "Pollice giù (due mani)",
    // la U ha la classe "flip" (vedi style.css): così, a faccina girata,
    // la bocca appare capovolta come una ∩ e la faccia è molto triste
    html: ':<span class="flip">U</span>',
    wght: 700, wdth: 100, ital: 0, // bold
    size: "95cqw", lineHeight: "100%",
    transform: "rotate(90deg)",
    anim: "",
  },
  middle: {
    label: "Dito medio",
    html: ":[",
    wght: 700, wdth: 100, ital: 0, // bold
    size: "95cqw", lineHeight: "100%",
    transform: "rotate(90deg)",
    anim: "",
  },
  through: {
    label: "Indice nel cerchio",
    html: ";)",
    wght: 400, wdth: 100, ital: 0,
    size: "95cqw", lineHeight: "100%",
    transform: "rotate(90deg)",
    anim: "",
  },
};

// quanti fotogrammi di fila deve durare un gesto prima di essere accettato
// (evita che la lettera "sfarfalli" quando il riconoscimento è incerto)
const FRAMES_TO_CONFIRM = 6;
// l'indice nel cerchio basta vederlo per meno fotogrammi
const FRAMES_TO_CONFIRM_THROUGH = 3;
// quando due mani si sovrappongono il modello a volte le perde per un attimo:
// dopo aver visto l'indice nel cerchio lo teniamo valido per questo tempo (ms)
const THROUGH_HOLD = 500;
let lastThroughTime = -Infinity;

let currentGesture = "none"; // gesto applicato alla lettera
let candidate = "none"; // gesto visto negli ultimi fotogrammi
let candidateCount = 0;

// ------------------------------------------------------------------
// FUNZIONI DI SUPPORTO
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

// distanza tra un punto p e il segmento che va da a a b
function distToSegment(p, a, b) {
  const vx = b.x - a.x, vy = b.y - a.y;
  const len2 = vx * vx + vy * vy || 1;
  const t = Math.min(Math.max(((p.x - a.x) * vx + (p.y - a.y) * vy) / len2, 0), 1);
  return Math.hypot(p.x - (a.x + t * vx), p.y - (a.y + t * vy));
}

// "cerchio" fatto con pollice e indice: la punta del pollice tocca
// la punta dell'indice OPPURE una delle sue falangi (il cerchio non deve essere perfetto)
function isCircle(k) {
  const size = handSize(k);
  const touch = Math.min(
    dist(k[4], k[8]), // punta - punta
    dist(k[4], k[7]), // punta del pollice - ultima falange dell'indice
    distToSegment(k[4], k[6], k[8]), // punta del pollice - tratto finale dell'indice
  );
  return touch / size < 0.5;
}

// dito medio: medio disteso, indice, anulare e mignolo piegati
function isMiddleFinger(k) {
  const f = fingers(k);
  return f.middle.ext && f.index.curl && f.ring.curl && f.pinky.curl;
}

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
// GESTO A DUE MANI: indice che passa dentro il cerchio
// ------------------------------------------------------------------

// quanto può essere lontano l'indice dal centro del cerchio
// (in multipli del raggio): più alto = più facile da riconoscere
const THROUGH_TOLERANCE = 1.6;

// centro e raggio del cerchio formato da pollice e indice
function circleOf(k) {
  const ring = [k[2], k[3], k[4], k[5], k[6], k[7], k[8]];
  const c = center(ring);
  let r = 0;
  ring.forEach((p) => { r += dist(p, c); });
  return { x: c.x, y: c.y, r: r / ring.length };
}

// l'indice punta: la punta è più lontana dal polso della nocca centrale
// (meno severo di "disteso", perché quando passa nel cerchio a volte si piega un po')
function isPointing(k) {
  return dist(k[8], k[0]) > dist(k[6], k[0]);
}

function isIndexThrough(a, b) {
  // a fa il cerchio, b infila l'indice
  if (!isCircle(a) || !isPointing(b)) return false;
  const c = circleOf(a);
  // non solo la punta: basta che un tratto del dito (dalla nocca alla punta)
  // attraversi il cerchio, perché la punta spesso è nascosta o lo supera
  const d = Math.min(
    distToSegment(c, b[5], b[6]),
    distToSegment(c, b[6], b[7]),
    distToSegment(c, b[7], b[8]),
  );
  return d < c.r * THROUGH_TOLERANCE;
}

// disegna il cerchio riconosciuto sull'anteprima della webcam
// (verde se l'indice ci passa dentro, giallo se no): utile per capire cosa vede lo script
function drawCircle(k, inside) {
  const c = circleOf(k);
  ctx.strokeStyle = inside ? "#0f0" : "#ff0";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(c.x, c.y, c.r * THROUGH_TOLERANCE, 0, Math.PI * 2);
  ctx.stroke();
}

// ------------------------------------------------------------------
// SCEGLIE IL GESTO A PARTIRE DALLE MANI VISTE
// l'ordine conta: i gesti più specifici vengono controllati prima
// ------------------------------------------------------------------
function classify(hands) {
  // 1. indice nel cerchio (serve due mani)
  if (hands.length >= 2) {
    const a = hands[0].keypoints;
    const b = hands[1].keypoints;
    if (isIndexThrough(a, b) || isIndexThrough(b, a)) return "through";
  }

  // 2. pollici: conto quante mani hanno il pollice su e quante giù
  const thumbs = hands.map((h) => thumbDirection(h.keypoints));
  const ups = thumbs.filter((t) => t === "up").length;
  const downs = thumbs.filter((t) => t === "down").length;
  if (ups >= 2) return "thumbsUp2";
  if (downs >= 2) return "thumbsDown2";

  // 3. gesti di una mano sola
  for (const hand of hands) {
    const k = hand.keypoints;
    if (isMiddleFinger(k)) return "middle";
  }
  if (ups === 1) return "thumbUp";
  if (downs === 1) return "thumbDown";
  return "none";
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
// APPLICA IL GESTO ALLA LETTERA
// ------------------------------------------------------------------
// durata della prima metà del passaggio (la reazione vecchia che svanisce), in ms
const FADE_OUT = 220;
let swapTimer = null;

// mette nel glifo testo, grandezza e rotazione di un gesto
function setGlyphContent(g) {
  // il testo sta dentro uno span, così <br> e le lettere girate funzionano
  glyph.innerHTML = `<span class="txt">${g.html}</span>`;
  glyph.style.fontSize = g.size;
  glyph.style.lineHeight = g.lineHeight;
  glyph.style.transform = g.transform;
  glyph.style.animation = g.anim ? `${g.anim} 0.6s ease-in-out infinite` : "none";
}

function setAxes(wght, wdth, ital) {
  glyph.style.fontVariationSettings = `"wght" ${wght}, "wdth" ${wdth}, "ital" ${ital}`;
}

// passaggio in due tempi:
// 1. la reazione vecchia diventa sottile, si rimpicciolisce e svanisce (classe "out")
// 2. compare quella nuova, sottile, e cresce fino al suo peso
function applyGlyph(name, instant = false) {
  const g = GESTURES[name];
  clearTimeout(swapTimer);

  if (instant) {
    setGlyphContent(g);
    setAxes(g.wght, g.wdth, g.ital);
    return;
  }

  // 1. uscita
  glyph.classList.add("out");
  setAxes(100, g.wdth, g.ital);

  swapTimer = setTimeout(() => {
    // 2. entrata: cambio il testo mentre è invisibile, ancora sottile
    setGlyphContent(g);
    setAxes(100, g.wdth, g.ital);
    glyph.classList.remove("out");
    // al fotogramma dopo porto il peso al valore finale: la transizione lo anima
    requestAnimationFrame(() => {
      requestAnimationFrame(() => setAxes(g.wght, g.wdth, g.ital));
    });
  }, FADE_OUT);
}

// ------------------------------------------------------------------
// CICLO DI RILEVAMENTO
// ------------------------------------------------------------------
async function detect() {
  const hands = await detector.estimateHands(video, { flipHorizontal: false });

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  hands.forEach((h) => drawHand(h.keypoints));

  let seen = classify(hands);
  const now = performance.now();

  // cerchi visibili sull'anteprima della webcam
  if (hands.length >= 2) {
    hands.forEach((h) => {
      if (isCircle(h.keypoints)) drawCircle(h.keypoints, seen === "through");
    });
  }

  // tolleranza: se l'indice nel cerchio si "perde" per un attimo, lo teniamo
  if (seen === "through") {
    lastThroughTime = now;
  } else if (currentGesture === "through" && now - lastThroughTime < THROUGH_HOLD) {
    seen = "through";
  }

  // conferma il gesto solo se resta uguale per alcuni fotogrammi
  if (seen === candidate) {
    candidateCount++;
  } else {
    candidate = seen;
    candidateCount = 1;
  }
  const needed = candidate === "through" ? FRAMES_TO_CONFIRM_THROUGH : FRAMES_TO_CONFIRM;
  if (candidateCount >= needed && candidate !== currentGesture) {
    currentGesture = candidate;
    applyGlyph(currentGesture);
  }

  valueEl.textContent = "Gesto: " + GESTURES[currentGesture].label;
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
        maxHands: 2, // due mani, per il gesto dell'indice nel cerchio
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

applyGlyph("none", true);
init();
