// sasso carta forbice contro il foglio
// due pollici su avviano la partita, al "3" la fotocamera legge il gesto della mano,
// il foglio sceglie a caso, chi arriva primo a 3 punti vince

// video e canvas per il rilevamento della mano
const video = document.getElementById("webcam");
const valueEl = document.getElementById("value");
const canvas = document.getElementById("overlay");
const ctx = canvas.getContext("2d");

let detector = null;

// ------------------------------------------------------------------
// COSA MOSTRA IL FOGLIO
// qui puoi cambiare testo, assi del font e grandezza di ogni schermata
// assi del font Unica: wght 100-1000, wdth 62-100, ital 0-1
// "size": "cqw" = percentuale della larghezza del foglio
// ------------------------------------------------------------------
const SCREENS = {
  idle: { html: "Due pollici su<br>per giocare", wght: 100, wdth: 62, ital: 0, size: "17cqw", lineHeight: "90%" },
  n1: { html: "1", wght: 100, wdth: 100, ital: 0, size: "110cqw", lineHeight: "100%" },
  n2: { html: "2", wght: 500, wdth: 100, ital: 0, size: "110cqw", lineHeight: "100%" },
  n3: { html: "3", wght: 1000, wdth: 100, ital: 0, size: "110cqw", lineHeight: "100%" },
  sasso: { html: "Sasso", wght: 700, wdth: 100, ital: 0, size: "26cqw", lineHeight: "100%" },
  carta: { html: "Carta", wght: 700, wdth: 100, ital: 0, size: "28cqw", lineHeight: "100%" },
  forbice: { html: "Forbice", wght: 700, wdth: 100, ital: 0, size: "22cqw", lineHeight: "100%" },
  win: { html: "Hai<br>vinto", wght: 1000, wdth: 100, ital: 0, size: "38cqw", lineHeight: "90%" },
  // risultato del turno, dopo la mossa del foglio
  player: { html: "Punto<br>a te", wght: 1000, wdth: 100, ital: 0, size: "30cqw", lineHeight: "90%" }, // bold
  computer: { html: "Punto<br>al foglio", wght: 100, wdth: 100, ital: 0, size: "26cqw", lineHeight: "90%" }, // thin
  tie: { html: "Pareggio", wght: 400, wdth: 100, ital: 1, size: "22cqw", lineHeight: "100%" }, // italic
  none: { html: "Gesto<br>non visto", wght: 400, wdth: 100, ital: 0, size: "20cqw", lineHeight: "90%" },
  lose: { html: "Vince<br>il foglio", wght: 1000, wdth: 100, ital: 0, size: "22cqw", lineHeight: "90%" },
};

// ------------------------------------------------------------------
// REGOLE E TEMPI DEL GIOCO
// ------------------------------------------------------------------
const MOVES = ["sasso", "carta", "forbice"];
// chi batte chi: la chiave batte il valore
const BEATS = { sasso: "forbice", carta: "sasso", forbice: "carta" };

const WIN_SCORE = 3; // chi arriva primo a 3 vince
const COUNT_STEP = 1000; // durata di ogni numero (ms)
// finestra in cui leggo il gesto, in ms da quando compare il 3:
// si lascia un attimo per fare il gesto, poi si raccolgono i fotogrammi
const READ_FROM = 150;
const READ_TO = 900;
const MOVE_SHOW = 1200; // quanto resta la mossa del foglio prima del risultato (ms)
const OUTCOME_SHOW = 1800; // quanto resta il risultato prima del turno dopo (ms)
const END_PAUSE = 4000; // quanto resta la scritta finale prima di tornare all'inizio (ms)
const START_FRAMES = 6; // fotogrammi con due pollici su necessari per iniziare

// ------------------------------------------------------------------
// STATO DELLA PARTITA
// "idle" = attesa del pollice su | "count" = 1, 2, 3
// "result" = mossa del sito, poi il risultato del turno | "end" = qualcuno è arrivato a 3
// ------------------------------------------------------------------
const game = {
  state: "idle",
  since: 0, // quando è iniziato lo stato attuale
  player: 0,
  computer: 0,
  votes: { sasso: 0, carta: 0, forbice: 0 }, // fotogrammi visti per ogni gesto al 3
  startCount: 0,
  outcome: null, // risultato dell'ultimo turno: "player", "computer", "tie", "none"
};

const glyph = document.querySelector(".glyph");
const scorePlayerEl = document.getElementById("score-player");
const scoreComputerEl = document.getElementById("score-computer");

// ------------------------------------------------------------------
// CAMBIO DI SCHERMATA, con lo stesso passaggio morbido di prima:
// la vecchia si assottiglia e svanisce, la nuova compare sottile e cresce
// ------------------------------------------------------------------
const FADE_OUT = 220;
let swapTimer = null;
let shown = null;

function setAxes(wght, wdth, ital) {
  glyph.style.fontVariationSettings = `"wght" ${wght}, "wdth" ${wdth}, "ital" ${ital}`;
}

function show(name) {
  if (name === shown) return;
  shown = name;
  const s = SCREENS[name];
  clearTimeout(swapTimer);
  glyph.classList.add("out");
  setAxes(100, s.wdth, s.ital);
  swapTimer = setTimeout(() => {
    glyph.innerHTML = `<span class="txt">${s.html}</span>`;
    glyph.style.fontSize = s.size;
    glyph.style.lineHeight = s.lineHeight;
    glyph.classList.remove("out");
    requestAnimationFrame(() => {
      requestAnimationFrame(() => setAxes(s.wght, s.wdth, s.ital));
    });
  }, FADE_OUT);
}

// punteggio negli angoli: il foglio a sinistra, il giocatore a destra
function updateScore() {
  scoreComputerEl.textContent = `Foglio ${game.computer}`;
  scorePlayerEl.textContent = `Tu ${game.player}`;
}

function showScore(visible) {
  scoreComputerEl.hidden = !visible;
  scorePlayerEl.hidden = !visible;
}

function setState(state, now) {
  game.state = state;
  game.since = now;
}

function startRound(now) {
  game.votes = { sasso: 0, carta: 0, forbice: 0 };
  setState("count", now);
}

// il gesto più visto nella finestra del 3 (null se non ne ho visto nessuno)
function playerMove() {
  let best = null;
  MOVES.forEach((m) => {
    if (game.votes[m] > 0 && (best === null || game.votes[m] > game.votes[best])) best = m;
  });
  return best;
}

function resolveRound(now) {
  const computerMove = MOVES[Math.floor(Math.random() * 3)];
  const move = playerMove();
  show(computerMove);

  let outcome;
  if (move === null) outcome = "none";
  else if (move === computerMove) outcome = "tie";
  else if (BEATS[move] === computerMove) outcome = "player";
  else outcome = "computer";

  if (outcome === "player") game.player++;
  if (outcome === "computer") game.computer++;
  updateScore();
  game.outcome = outcome;
  setState("result", now);
}

// ------------------------------------------------------------------
// UN PASSO DEL GIOCO, a ogni fotogramma
// hand = cosa fanno le mani ora: "pollici" (due pollici su), "pollice",
// "sasso", "carta", "forbice" o null
// ------------------------------------------------------------------
function gameStep(hand, now) {
  const t = now - game.since;

  if (game.state === "idle") {
    show("idle");
    showScore(false);
    game.startCount = hand === "pollici" ? game.startCount + 1 : 0;
    if (game.startCount >= START_FRAMES) {
      game.startCount = 0;
      game.player = 0;
      game.computer = 0;
      updateScore();
      showScore(true);
      startRound(now);
    }
  } else if (game.state === "count") {
    // 1, 2, 3: un numero al secondo
    const n = Math.min(Math.floor(t / COUNT_STEP) + 1, 3);
    show("n" + n);
    // dal 3 in poi raccolgo i gesti
    const t3 = t - 2 * COUNT_STEP;
    if (t3 >= READ_FROM && t3 <= READ_TO && MOVES.includes(hand)) game.votes[hand]++;
    if (t3 > READ_TO) resolveRound(now);
  } else if (game.state === "result") {
    // prima la mossa del foglio (già mostrata), poi il risultato del turno
    if (t > MOVE_SHOW) show(game.outcome);
    if (t > MOVE_SHOW + OUTCOME_SHOW) {
      if (game.player >= WIN_SCORE || game.computer >= WIN_SCORE) {
        show(game.player >= WIN_SCORE ? "win" : "lose");
        setState("end", now);
      } else {
        startRound(now);
      }
    }
  } else if (game.state === "end") {
    if (t > END_PAUSE) {
      setState("idle", now);
    }
  }
}

// nomi da mostrare nell'intestazione
const HAND_LABELS = { pollici: "Due pollici su", pollice: "Pollice su", sasso: "Sasso", carta: "Carta", forbice: "Forbice" };
const STATE_LABELS = { idle: "in attesa", count: "conto", result: "risultato", end: "fine partita" };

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
// I GESTI DEL GIOCO
// ------------------------------------------------------------------

function allExtended(k) {
  const f = fingers(k);
  return f.index.ext && f.middle.ext && f.ring.ext && f.pinky.ext;
}

function allCurled(k) {
  const f = fingers(k);
  return f.index.curl && f.middle.curl && f.ring.curl && f.pinky.curl;
}

// V: indice e medio distesi, anulare e mignolo piegati
function isVictory(k) {
  const f = fingers(k);
  return f.index.ext && f.middle.ext && f.ring.curl && f.pinky.curl;
}

// cosa fanno le mani: "pollici", "pollice", "carta", "forbice", "sasso" oppure null
function readHand(hands) {
  if (hands.length === 0) return null;
  // due mani con il pollice su: serve per iniziare la partita
  const thumbsUp = hands.filter((h) => thumbDirection(h.keypoints) === "up").length;
  if (thumbsUp >= 2) return "pollici";
  // la prima mano che fa una mossa del gioco
  for (const h of hands) {
    const k = h.keypoints;
    // il pollice su ha anche lui le dita chiuse: non va scambiato per un sasso
    if (thumbDirection(k) === "up") continue;
    if (allExtended(k)) return "carta"; // mano aperta
    if (isVictory(k)) return "forbice"; // V
    if (allCurled(k)) return "sasso"; // pugno
  }
  if (thumbsUp === 1) return "pollice";
  return null;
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

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  hands.forEach((h) => drawHand(h.keypoints));

  const hand = readHand(hands);
  gameStep(hand, performance.now());

  valueEl.textContent =
    "Mani: " + (hand ? HAND_LABELS[hand] : "-") + " · " + STATE_LABELS[game.state];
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
        maxHands: 2, // due mani: servono i due pollici su per iniziare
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

updateScore();
gameStep(null, performance.now());
init();
