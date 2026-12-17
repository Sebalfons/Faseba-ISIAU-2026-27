const video = document.getElementById("webcam");
const valueEl = document.getElementById("value");
const canvas = document.getElementById("overlay");
const ctx = canvas.getContext("2d");

const grid = document.querySelector(".grid");
const aim = document.querySelector(".aim");
const cells = [...document.querySelectorAll(".cell")];
const glyphs = [...document.querySelectorAll(".glyph")];

let detector = null;
let audioCtx = null;
let analyser = null;
let audioData = null;
let micStatus = "";

// stato fluido
let aimX = 0.5;
let aimY = 0.5;
let targetAimX = 0.5;
let targetAimY = 0.5;

let lastKeypoints = null;
let indexDown = false;
let wasIndexDown = false;
let micLevel = 0;
let micCooldown = 0;
let lostFrames = 0;

// energia celle e griglia
const cellEnergy = new Array(9).fill(0);
const colFr = [1, 1, 1];
const rowFr = [1, 1, 1];

function map(v, a, b, c, d) {
  const t = Math.min(Math.max((v - a) / (b - a), 0), 1);
  return c + t * (d - c);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function dist(p, q) {
  return Math.hypot(p.x - q.x, p.y - q.y);
}

// piega indice
function getIndexPress(k) {
  const size = dist(k[0], k[9]) || 1;
  const ratio = dist(k[8], k[0]) / (dist(k[6], k[0]) || 1);
  const curl = map(ratio, 1.22, 0.96, 0, 1);
  const drop = map((k[8].y - k[6].y) / size, 0.0, 0.16, 0, 1);
  return Math.max(curl, drop);
}

// volume microfono
function readMic() {
  if (!analyser || !audioData) return 0;
  if (audioCtx && audioCtx.state === "suspended") return 0;

  analyser.getByteTimeDomainData(audioData);
  let sum = 0;
  for (let i = 0; i < audioData.length; i++) {
    const v = (audioData[i] - 128) / 128;
    sum += v * v;
  }
  const rms = Math.sqrt(sum / audioData.length);
  return map(rms, 0.02, 0.18, 0, 1);
}

const BONES = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [0, 9], [9, 10], [10, 11], [11, 12],
  [0, 13], [13, 14], [14, 15], [15, 16],
  [0, 17], [17, 18], [18, 19], [19, 20],
];

// disegno overlay
function drawOverlay(k, fired) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (k) {
    ctx.strokeStyle = fired ? "#0f0" : "#fff";
    ctx.lineWidth = 2;
    BONES.forEach(([a, b]) => {
      ctx.beginPath();
      ctx.moveTo(k[a].x, k[a].y);
      ctx.lineTo(k[b].x, k[b].y);
      ctx.stroke();
    });

    ctx.beginPath();
    ctx.arc(k[8].x, k[8].y, 6, 0, Math.PI * 2);
    ctx.fillStyle = fired ? "#0f0" : "#ff0";
    ctx.fill();
  }

  // barra microfono
  const barH = 6;
  ctx.fillStyle = "rgba(255,255,255,0.25)";
  ctx.fillRect(0, canvas.height - barH, canvas.width, barH);
  ctx.fillStyle = micLevel > 0.2 ? "#0f0" : "#fff";
  ctx.fillRect(0, canvas.height - barH, canvas.width * micLevel, barH);

  // stato microfono
  const label =
    micStatus || (audioCtx && audioCtx.state === "suspended" ? "CLICK PER MIC" : "");
  if (label) {
    ctx.save();
    ctx.scale(-1, 1);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 14px Helvetica, Arial, sans-serif";
    ctx.fillText(label, -canvas.width + 12, 22);
    ctx.restore();
  }
}

// loop fluido 60fps
function renderLoop() {
  micLevel = lerp(micLevel, readMic(), 0.4);
  if (micCooldown > 0) micCooldown--;

  aimX = lerp(aimX, targetAimX, 0.24);
  aimY = lerp(aimY, targetAimY, 0.24);

  const hitCol = Math.min(2, Math.max(0, Math.floor(aimX * 3)));
  const hitRow = Math.min(2, Math.max(0, Math.floor(aimY * 3)));
  const hitIndex = hitRow * 3 + hitCol;

  const indexJustFired = indexDown && !wasIndexDown;
  const micJustFired = micLevel > 0.2 && micCooldown === 0;
  if (micJustFired) micCooldown = 12;

  const isFiring = indexDown || micLevel > 0.2;

  // impulso e decadimento
  for (let i = 0; i < 9; i++) {
    if (i === hitIndex && (indexJustFired || micJustFired)) {
      cellEnergy[i] = 1;
    } else if (i === hitIndex && indexDown) {
      cellEnergy[i] = Math.max(cellEnergy[i] * 0.94, 0.78);
    } else {
      cellEnergy[i] *= 0.89;
      if (cellEnergy[i] < 0.005) cellEnergy[i] = 0;
    }
  }
  wasIndexDown = indexDown;

  // aggiorna mirino
  const aimScale = 1 + cellEnergy[hitIndex] * 0.7;
  aim.style.left = `${(aimX * 100).toFixed(2)}%`;
  aim.style.top = `${(aimY * 100).toFixed(2)}%`;
  aim.style.transform = `translate(-50%, -50%) scale(${aimScale.toFixed(2)})`;
  aim.classList.toggle("is-fired", isFiring || cellEnergy[hitIndex] > 0.35);

  // aggiorna griglia
  let maxEnergy = 0;
  const colMax = [0, 0, 0];
  const rowMax = [0, 0, 0];

  for (let i = 0; i < 9; i++) {
    const e = cellEnergy[i];
    if (e > maxEnergy) maxEnergy = e;
    const c = i % 3;
    const r = Math.floor(i / 3);
    if (e > colMax[c]) colMax[c] = e;
    if (e > rowMax[r]) rowMax[r] = e;
  }

  for (let i = 0; i < 3; i++) {
    const tCol = 1 + colMax[i] * 2.8 - (maxEnergy - colMax[i]) * 0.45;
    const tRow = 1 + rowMax[i] * 2.8 - (maxEnergy - rowMax[i]) * 0.45;
    colFr[i] = lerp(colFr[i], Math.max(0.45, tCol), 0.22);
    rowFr[i] = lerp(rowFr[i], Math.max(0.45, tRow), 0.22);
  }

  grid.style.gridTemplateColumns = colFr.map((v) => `${v.toFixed(3)}fr`).join(" ");
  grid.style.gridTemplateRows = rowFr.map((v) => `${v.toFixed(3)}fr`).join(" ");

  // aggiorna celle e font
  cells.forEach((cell, i) => {
    const e = cellEnergy[i];
    const aimed = i === hitIndex;
    cell.classList.toggle("is-active", e > 0.16);

    if (e > 0.01) {
      const wght = lerp(850, 100, e);
      const wdth = lerp(80, 100, e);
      const sc = 1 + e * 0.85;
      glyphs[i].style.fontVariationSettings =
        `"wght" ${wght.toFixed(0)}, "wdth" ${wdth.toFixed(0)}, "ital" ${e.toFixed(2)}`;
      glyphs[i].style.transform = `scale(${sc.toFixed(3)})`;
    } else if (aimed) {
      glyphs[i].style.fontVariationSettings = `"wght" 650, "wdth" 88, "ital" 0`;
      glyphs[i].style.transform = `scale(1.08)`;
    } else {
      glyphs[i].style.fontVariationSettings = `"wght" 850, "wdth" 80, "ital" 0`;
      glyphs[i].style.transform = `scale(1)`;
    }
  });

  drawOverlay(lastKeypoints, isFiring);

  if (valueEl) {
    valueEl.textContent = `Index:${indexDown ? "1" : "0"} Mic:${micLevel.toFixed(2)}`;
  }

  requestAnimationFrame(renderLoop);
}

// lettura mani
async function detectLoop() {
  try {
    if (video.readyState >= 2 && detector) {
      const hands = await detector.estimateHands(video, { flipHorizontal: false });

      if (hands.length > 0) {
        lostFrames = 0;
        const k = hands[0].keypoints;
        lastKeypoints = k;

        const press = getIndexPress(k);
        indexDown = press > 0.45;

        // blocca mira durante lo sparo
        if (press < 0.25) {
          const nx = 1 - k[8].x / (video.videoWidth || 480);
          const ny = k[8].y / (video.videoHeight || 360);
          targetAimX = map(nx, 0.22, 0.78, 0.02, 0.98);
          targetAimY = map(ny, 0.22, 0.78, 0.02, 0.98);
        }
      } else {
        lostFrames++;
        if (lostFrames > 10) {
          lastKeypoints = null;
          indexDown = false;
        }
      }
    }
  } catch (e) {
    if (valueEl) valueEl.textContent = "Error: " + e.message;
  }

  requestAnimationFrame(detectLoop);
}

// setup audio
function setupAudio(stream) {
  const audioTracks = stream.getAudioTracks();
  if (audioTracks.length === 0) {
    micStatus = "NO MIC";
    return;
  }

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  audioCtx = new AudioCtx();
  const micStream = new MediaStream(audioTracks);
  const source = audioCtx.createMediaStreamSource(micStream);
  analyser = audioCtx.createAnalyser();
  analyser.fftSize = 256;
  source.connect(analyser);
  audioData = new Uint8Array(analyser.fftSize);

  const unlock = () => {
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
  };
  unlock();
  window.addEventListener("pointerdown", unlock);
  window.addEventListener("keydown", unlock);
}

// avvio permessi e modello
async function init() {
  try {
    let stream = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 480 }, height: { ideal: 360 }, facingMode: "user" },
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
    } catch (e) {
      micStatus = "NO MIC";
      stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 480 }, height: { ideal: 360 }, facingMode: "user" },
        audio: false,
      });
    }

    setupAudio(stream);
    video.srcObject = new MediaStream(stream.getVideoTracks());

    const startSize = () => {
      canvas.width = video.videoWidth || 480;
      canvas.height = video.videoHeight || 360;
    };
    if (video.readyState >= 2) startSize();
    else video.addEventListener("loadeddata", startSize);

    await tf.setBackend("webgl");
    await tf.ready();

    detector = await handPoseDetection.createDetector(
      handPoseDetection.SupportedModels.MediaPipeHands,
      {
        runtime: "mediapipe",
        solutionPath: "https://cdn.jsdelivr.net/npm/@mediapipe/hands",
        modelType: "full",
        maxHands: 1,
      }
    );

    detectLoop();
  } catch (e) {
    if (valueEl) valueEl.textContent = "Init error: " + e.message;
  }
}

renderLoop();
init();