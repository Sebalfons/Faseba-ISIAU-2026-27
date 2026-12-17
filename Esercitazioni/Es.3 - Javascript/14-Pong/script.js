// pong per due giocatori, con le mani davanti alla webcam
// chi sta a sinistra muove la racchetta di sinistra, chi sta a destra quella di destra:
// la racchetta segue l'altezza della mano. Per iniziare, tutti e due fanno il pollice su

// video e canvas per il rilevamento della mano
const video = document.getElementById("webcam");
const valueEl = document.getElementById("value");
const canvas = document.getElementById("overlay");
const ctx = canvas.getContext("2d");

let detector = null;

// ------------------------------------------------------------------
// REGOLE E MISURE DEL PONG
// il campo è un foglio 7 x 10: le misure sono in "unità", 700 di larghezza e 1000 di altezza
// ------------------------------------------------------------------
const COURT_W = 700;
const COURT_H = 1000;
const WIN_SCORE = 5; // chi arriva primo a 5 vince

const PADDLE_H = 170; // altezza delle racchette
const PADDLE_W = 14; // spessore delle racchette
const PADDLE_MARGIN = 28; // distanza delle racchette dal bordo
const BALL = 18; // lato della palla (quadrata)

const BALL_SPEED = 520; // velocità iniziale (unità al secondo)
const BALL_SPEEDUP = 1.07; // a ogni colpo la palla va più veloce del 7%
const BALL_MAX_SPEED = 1200;
const MAX_ANGLE = 55; // angolo massimo di rimbalzo sulla racchetta (gradi)
// tempo che la racchetta impiega a raggiungere la mano (secondi, circa):
// più basso = più scattante, più alto = più morbida
const PADDLE_TAU = 0.045;

const COUNT_STEP = 800; // durata di ogni numero del conto 3, 2, 1 (ms)
const POINT_PAUSE = 1000; // pausa dopo un punto (ms)
const END_PAUSE = 4500; // quanto resta la scritta finale (ms)
const READY_TIME = 250; // per quanto tenere i pollici su insieme per partire (ms)

// ------------------------------------------------------------------
// STATO DELLA PARTITA
// "wait" = aspetta i due pollici su | "count" = 3, 2, 1 | "play" = si gioca
// "point" = pausa dopo un punto | "end" = qualcuno è arrivato a 5
// ------------------------------------------------------------------
const pong = {
  state: "wait",
  since: 0,
  left: { y: COURT_H / 2, target: COURT_H / 2, score: 0 },
  right: { y: COURT_H / 2, target: COURT_H / 2, score: 0 },
  ball: { x: COURT_W / 2, y: COURT_H / 2, vx: 0, vy: 0, speed: BALL_SPEED },
  serveTo: Math.random() < 0.5 ? -1 : 1, // -1 verso sinistra, 1 verso destra
  readySince: null, // da quando tutti e due tengono il pollice su
  lastTime: 0,
};

const court = document.getElementById("court");
const cctx = court.getContext("2d");
const scoreLeftEl = document.getElementById("score-left");
const scoreRightEl = document.getElementById("score-right");
const msgEl = document.getElementById("msg");
const readyLeftEl = document.getElementById("ready-left");
const readyRightEl = document.getElementById("ready-right");

// ------------------------------------------------------------------
// SCRITTE SUL FOGLIO
// assi del font Unica: wght 100-1000, wdth 62-100, ital 0-1; grandezza in cqw
// ------------------------------------------------------------------
const MESSAGES = {
  wait: { html: "Pollice su<br>tutti e due", wght: 100, ital: 0, size: "15cqw" },
  n3: { html: "3", wght: 300, ital: 0, size: "60cqw" },
  n2: { html: "2", wght: 600, ital: 0, size: "60cqw" },
  n1: { html: "1", wght: 1000, ital: 0, size: "60cqw" },
  leftWins: { html: "Vince<br>sinistra", wght: 1000, ital: 1, size: "20cqw" },
  rightWins: { html: "Vince<br>destra", wght: 1000, ital: 1, size: "20cqw" },
};

let shownMsg = undefined;
function showMsg(name) {
  if (name === shownMsg) return;
  shownMsg = name;
  if (!name) {
    msgEl.classList.remove("show");
    return;
  }
  const m = MESSAGES[name];
  msgEl.innerHTML = m.html;
  msgEl.style.fontSize = m.size;
  msgEl.style.fontVariationSettings = `"wght" ${m.wght}, "wdth" 100, "ital" ${m.ital}`;
  msgEl.classList.add("show");
}

function updateScore() {
  scoreLeftEl.textContent = pong.left.score;
  scoreRightEl.textContent = pong.right.score;
}

function setPongState(state, now) {
  pong.state = state;
  pong.since = now;
}

// palla al centro, ferma
function resetBall() {
  pong.ball = { x: COURT_W / 2, y: COURT_H / 2, vx: 0, vy: 0, speed: BALL_SPEED };
}

// lancio: verso chi deve ricevere, con un angolo un po' a caso
function serve() {
  const a = ((Math.random() * 2 - 1) * 30 * Math.PI) / 180;
  pong.ball.vx = pong.serveTo * BALL_SPEED * Math.cos(a);
  pong.ball.vy = BALL_SPEED * Math.sin(a);
  pong.ball.speed = BALL_SPEED;
}

// ------------------------------------------------------------------
// FISICA
// ------------------------------------------------------------------
function paddleX(side) {
  return side === "left" ? PADDLE_MARGIN : COURT_W - PADDLE_MARGIN - PADDLE_W;
}

function bounceOnPaddle(side) {
  const b = pong.ball;
  const p = pong[side];
  // dove ha colpito la racchetta: -1 in cima, 0 al centro, 1 in fondo
  const offset = Math.max(-1, Math.min(1, (b.y - p.y) / (PADDLE_H / 2)));
  const a = (offset * MAX_ANGLE * Math.PI) / 180;
  b.speed = Math.min(b.speed * BALL_SPEEDUP, BALL_MAX_SPEED);
  const dir = side === "left" ? 1 : -1;
  b.vx = dir * b.speed * Math.cos(a);
  b.vy = b.speed * Math.sin(a);
}

function physics(dt, now) {
  const b = pong.ball;
  b.x += b.vx * dt;
  b.y += b.vy * dt;

  // rimbalzo sopra e sotto
  if (b.y < BALL / 2) { b.y = BALL / 2; b.vy = Math.abs(b.vy); }
  if (b.y > COURT_H - BALL / 2) { b.y = COURT_H - BALL / 2; b.vy = -Math.abs(b.vy); }

  // racchetta sinistra
  const lx = paddleX("left") + PADDLE_W;
  if (b.vx < 0 && b.x - BALL / 2 <= lx && b.x - BALL / 2 >= lx - PADDLE_W - BALL &&
      Math.abs(b.y - pong.left.y) <= PADDLE_H / 2 + BALL / 2) {
    b.x = lx + BALL / 2;
    bounceOnPaddle("left");
  }
  // racchetta destra
  const rx = paddleX("right");
  if (b.vx > 0 && b.x + BALL / 2 >= rx && b.x + BALL / 2 <= rx + PADDLE_W + BALL &&
      Math.abs(b.y - pong.right.y) <= PADDLE_H / 2 + BALL / 2) {
    b.x = rx - BALL / 2;
    bounceOnPaddle("right");
  }

  // punto: la palla esce da un lato
  if (b.x < -BALL || b.x > COURT_W + BALL) {
    const scorer = b.x < 0 ? "right" : "left";
    pong[scorer].score++;
    updateScore();
    // il prossimo lancio va verso chi ha perso il punto
    pong.serveTo = scorer === "left" ? -1 : 1;
    resetBall();
    if (pong[scorer].score >= WIN_SCORE) {
      showMsg(scorer === "left" ? "leftWins" : "rightWins");
      setPongState("end", now);
    } else {
      setPongState("point", now);
    }
  }
}

// ------------------------------------------------------------------
// DISEGNO DEL CAMPO
// ------------------------------------------------------------------
function drawCourt() {
  // il canvas ha la stessa grandezza del foglio, nitido anche sugli schermi ad alta densità
  const r = court.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const w = Math.round(r.width * dpr);
  const h = Math.round(r.height * dpr);
  if (court.width !== w || court.height !== h) {
    court.width = w;
    court.height = h;
  }
  cctx.setTransform(w / COURT_W, 0, 0, h / COURT_H, 0, 0);
  cctx.clearRect(0, 0, COURT_W, COURT_H);

  // linea centrale tratteggiata
  cctx.fillStyle = "#ccc";
  for (let y = 10; y < COURT_H; y += 40) cctx.fillRect(COURT_W / 2 - 1.5, y, 3, 20);

  // racchette
  cctx.fillStyle = "#000";
  cctx.fillRect(paddleX("left"), pong.left.y - PADDLE_H / 2, PADDLE_W, PADDLE_H);
  cctx.fillRect(paddleX("right"), pong.right.y - PADDLE_H / 2, PADDLE_W, PADDLE_H);

  // palla (si vede solo quando si gioca)
  if (pong.state === "play") {
    cctx.fillRect(pong.ball.x - BALL / 2, pong.ball.y - BALL / 2, BALL, BALL);
  }
}

// ------------------------------------------------------------------
// UN PASSO DEL GIOCO, a ogni fotogramma dello schermo (circa 60 al secondo)
// input = {
//   leftY, rightY: altezza delle mani da 0 (in alto) a 1 (in basso), oppure null se non ci sono
//   leftUp, rightUp: true se quel giocatore fa il pollice su
// }
// ------------------------------------------------------------------
function pongStep(input, now) {
  const dt = Math.min((now - (pong.lastTime || now)) / 1000, 0.05);
  pong.lastTime = now;

  // racchette: raggiungono la mano in modo morbido, a ogni fotogramma dello schermo
  // (restano ferme se la mano non si vede)
  const k = 1 - Math.exp(-dt / PADDLE_TAU);
  [["left", input.leftY], ["right", input.rightY]].forEach(([side, y]) => {
    if (y !== null && y !== undefined) {
      pong[side].target = Math.max(PADDLE_H / 2, Math.min(COURT_H - PADDLE_H / 2, y * COURT_H));
    }
    pong[side].y += (pong[side].target - pong[side].y) * k;
  });

  const t = now - pong.since;

  if (pong.state === "wait") {
    showMsg("wait");
    readyLeftEl.textContent = input.leftUp ? "Sinistra pronta" : "Sinistra: pollice su";
    readyRightEl.textContent = input.rightUp ? "Destra pronta" : "Destra: pollice su";
    readyLeftEl.classList.toggle("on", !!input.leftUp);
    readyRightEl.classList.toggle("on", !!input.rightUp);
    if (input.leftUp && input.rightUp) {
      if (pong.readySince === null) pong.readySince = now;
    } else {
      pong.readySince = null;
    }
    if (pong.readySince !== null && now - pong.readySince >= READY_TIME) {
      pong.readySince = null;
      pong.left.score = 0;
      pong.right.score = 0;
      updateScore();
      readyLeftEl.textContent = "";
      readyRightEl.textContent = "";
      resetBall();
      setPongState("count", now);
    }
  } else if (pong.state === "count") {
    const n = 3 - Math.floor(t / COUNT_STEP);
    if (n >= 1) {
      showMsg("n" + n);
    } else {
      showMsg(null);
      serve();
      setPongState("play", now);
    }
  } else if (pong.state === "play") {
    // la fisica in piccoli passi: così la palla veloce non "salta" oltre la racchetta
    // anche quando il riconoscimento delle mani rallenta i fotogrammi
    const steps = Math.ceil(dt / 0.005);
    for (let i = 0; i < steps && pong.state === "play"; i++) physics(dt / steps, now);
  } else if (pong.state === "point") {
    if (t > POINT_PAUSE) {
      serve();
      setPongState("play", now);
    }
  } else if (pong.state === "end") {
    if (t > END_PAUSE) setPongState("wait", now);
  }

  drawCourt();
}

const PONG_LABELS = { wait: "in attesa", count: "via!", play: "si gioca", point: "punto", end: "fine partita" };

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
// DALLE MANI AI GIOCATORI
// ------------------------------------------------------------------

// parte dell'inquadratura usata per muovere le racchette in altezza:
// mano a TOP = racchetta in cima, mano a BOTTOM = racchetta in fondo
// (non serve arrivare ai bordi della camera)
const TOP = 0.2;
const BOTTOM = 0.8;

// ------------------------------------------------------------------
// FILTRO "ONE EURO" sulla posizione della mano
// quando la mano è quasi ferma filtra molto (niente tremolio),
// quando la muovi veloce filtra poco (niente ritardo)
// ------------------------------------------------------------------
const FILTER_MIN_CUTOFF = 1.5; // più basso = meno tremolio da fermi, ma più ritardo
const FILTER_BETA = 6; // più alto = più reattivo nei movimenti veloci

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
  f.dx += alpha(1, dt) * (dx - f.dx); // velocità, filtrata
  const cutoff = FILTER_MIN_CUTOFF + FILTER_BETA * Math.abs(f.dx);
  f.x += alpha(cutoff, dt) * (value - f.x);
  return f.x;
}

const filters = { left: makeFilter(), right: makeFilter() };

// centro del palmo
function palmCenter(k) {
  return center([k[0], k[5], k[9], k[13], k[17]]);
}

// ogni mano appartiene al giocatore della metà dell'inquadratura in cui si trova.
// l'anteprima della webcam è specchiata: chi è a sinistra nell'anteprima
// nell'immagine vera ha la x più grande
function readPlayers(hands, now) {
  const input = { leftY: null, rightY: null, leftUp: false, rightUp: false };
  hands.forEach((h) => {
    const k = h.keypoints;
    const p = palmCenter(k);
    const side = p.x > video.videoWidth / 2 ? "left" : "right";
    const y = Math.min(Math.max((p.y / video.videoHeight - TOP) / (BOTTOM - TOP), 0), 1);
    input[side + "Y"] = filterValue(filters[side], y, now);
    if (thumbDirection(k) === "up") input[side + "Up"] = true;
  });
  // mano sparita: il filtro riparte da capo quando ricompare
  if (input.leftY === null) filters.left.x = null;
  if (input.rightY === null) filters.right.x = null;
  return input;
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
// DUE CICLI SEPARATI
// - il riconoscimento delle mani va alla sua velocità (15-30 volte al secondo)
//   e aggiorna solo "latestInput", cioè dove sono le mani
// - il gioco si disegna a ogni fotogramma dello schermo (60 volte al secondo),
//   così racchette e palla si muovono fluide anche se il riconoscimento è più lento
// ------------------------------------------------------------------
let latestInput = { leftY: null, rightY: null, leftUp: false, rightUp: false };

async function detect() {
  const hands = await detector.estimateHands(video, { flipHorizontal: false });

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  hands.forEach((h) => drawHand(h.keypoints));
  // linea che divide l'inquadratura tra i due giocatori
  ctx.strokeStyle = "rgba(255,255,255,0.6)";
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(canvas.width / 2, 0);
  ctx.lineTo(canvas.width / 2, canvas.height);
  ctx.stroke();
  ctx.setLineDash([]);

  latestInput = readPlayers(hands, performance.now());
  requestAnimationFrame(detect);
}

function gameLoop(now) {
  pongStep(latestInput, now);
  if (startupMsg) valueEl.textContent = startupMsg;
  else valueEl.textContent =
    "Sinistra: " + (latestInput.leftY === null ? "-" : "c'è") +
    " · Destra: " + (latestInput.rightY === null ? "-" : "c'è") +
    " · " + PONG_LABELS[pong.state];
  requestAnimationFrame(gameLoop);
}

// inizializzazione del video e del canvas, e avvio del rilevamento
// messaggio di stato o di errore: se c'è, resta nell'intestazione al posto del punteggio
let startupMsg = "Avvio della fotocamera…";

async function init() {
  try {
    // 1. prima la fotocamera, così si accende subito
    video.srcObject = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 480 }, height: { ideal: 360 }, facingMode: "user" },
    });
    await new Promise((resolve) => video.addEventListener("loadeddata", resolve, { once: true }));
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    // 2. poi il modello che riconosce le mani (può metterci qualche secondo)
    startupMsg = "Caricamento del riconoscimento delle mani…";
    await tf.setBackend("webgl");
    await tf.ready();
    detector = await handPoseDetection.createDetector(
      handPoseDetection.SupportedModels.MediaPipeHands,
      {
        runtime: "mediapipe",
        solutionPath: "https://cdn.jsdelivr.net/npm/@mediapipe/hands",
        modelType: "full",
        maxHands: 2, // una mano per giocatore
      },
    );
    startupMsg = null;
    detect();
  } catch (e) {
    // l'errore resta visibile nell'intestazione
    startupMsg = "Errore: " + (e && e.message ? e.message : e);
    console.error(e);
  }
}

// il gioco parte subito, anche mentre il modello si carica
updateScore();
requestAnimationFrame(gameLoop);
init();
