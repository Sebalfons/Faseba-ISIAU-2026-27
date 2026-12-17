const video = document.getElementById("webcam");
const valueEl = document.getElementById("value");
const canvas = document.getElementById("overlay");
const ctx = canvas.getContext("2d");

const grid = document.querySelector(".grid");
const glyph = document.querySelector(".glyph");

let detector = null;

// stato fluido
let posX = 0.5;
let posY = 0.5;
let cellW = 0.34;
let cellH = 0.34;

// valori target
let targetX = 0.5;
let targetY = 0.5;
let targetW = 0.34;
let targetH = 0.34;

let lostFrames = 0;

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

// misure rettangolo dita
function getQuadMetrics(hands) {
  const w = video.videoWidth || 480;
  const h = video.videoHeight || 360;

  const sorted = [...hands].sort((a, b) => b.keypoints[0].x - a.keypoints[0].x);
  const left = sorted[0].keypoints;
  const right = sorted[1].keypoints;

  const thumbL = left[4];
  const indexL = left[8];
  const thumbR = right[4];
  const indexR = right[8];

  const indexDist = dist(indexL, indexR) / w;
  const thumbDist = dist(thumbL, thumbR) / w;
  const avgWidth = (indexDist + thumbDist) * 0.5;

  const sizeL = dist(left[0], left[9]) || 1;
  const sizeR = dist(right[0], right[9]) || 1;
  const openL = dist(thumbL, indexL) / sizeL;
  const openR = dist(thumbR, indexR) / sizeR;
  const avgHeight = (openL + openR) * 0.5;

  const cx = 1 - ((thumbL.x + thumbR.x + indexL.x + indexR.x) * 0.25) / w;
  const cy = ((thumbL.y + thumbR.y + indexL.y + indexR.y) * 0.25) / h;

  return { thumbL, thumbR, indexL, indexR, avgWidth, avgHeight, cx, cy };
}

// disegno overlay
function drawOverlay(hands, m) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (m) {
    const { thumbR, thumbL, indexL, indexR } = m;
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(thumbR.x, thumbR.y);
    ctx.lineTo(thumbL.x, thumbL.y);
    ctx.lineTo(indexL.x, indexL.y);
    ctx.lineTo(indexR.x, indexR.y);
    ctx.lineTo(thumbR.x, thumbR.y);
    ctx.stroke();
  }

  hands.forEach((hand) => {
    const k = hand.keypoints;
    [k[4], k[8]].forEach((p, i) => {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
      ctx.fillStyle = i === 0 ? "#0f0" : "#ff0";
      ctx.fill();
    });
  });
}

// loop fluido 60fps
function renderLoop() {
  const smooth = 0.14;

  posX = lerp(posX, targetX, smooth);
  posY = lerp(posY, targetY, smooth);
  cellW = lerp(cellW, targetW, smooth);
  cellH = lerp(cellH, targetH, smooth);

  const remW = 1 - cellW;
  const leftW = remW * posX;
  const rightW = remW * (1 - posX);

  const remH = 1 - cellH;
  const topH = remH * posY;
  const botH = remH * (1 - posY);

  grid.style.gridTemplateColumns =
    `${(leftW * 100).toFixed(2)}% ${(cellW * 100).toFixed(2)}% ${(rightW * 100).toFixed(2)}%`;
  grid.style.gridTemplateRows =
    `${(topH * 100).toFixed(2)}% ${(cellH * 100).toFixed(2)}% ${(botH * 100).toFixed(2)}%`;

  if (glyph) {
    const wdth = map(cellW, 0.01, 0.98, 62, 100);
    const wght = map(cellH, 0.01, 0.98, 100, 900);
    glyph.style.fontVariationSettings = `"wght" ${wght.toFixed(0)}, "wdth" ${wdth.toFixed(0)}`;
  }

  if (valueEl) valueEl.textContent = `W:${(cellW * 100).toFixed(0)}% H:${(cellH * 100).toFixed(0)}%`;

  requestAnimationFrame(renderLoop);
}

// lettura mani
async function detectLoop() {
  try {
    if (video.readyState >= 2 && detector) {
      const hands = await detector.estimateHands(video, { flipHorizontal: false });

      if (hands.length === 2) {
        lostFrames = 0;
        const m = getQuadMetrics(hands);
        drawOverlay(hands, m);

        targetX = map(m.cx, 0.18, 0.82, 0, 1);
        targetY = map(m.cy, 0.18, 0.82, 0, 1);
        targetW = map(m.avgWidth, 0.04, 0.62, 0.01, 0.98);
        targetH = map(m.avgHeight, 0.18, 1.15, 0.01, 0.98);
      } else {
        drawOverlay(hands, null);
        lostFrames++;

        // attesa prima di tornare al centro
        if (lostFrames > 12) {
          targetX = 0.5;
          targetY = 0.5;
          targetW = 0.34;
          targetH = 0.34;
        }
      }
    }
  } catch (e) {
    if (valueEl) valueEl.textContent = "Error: " + e.message;
  }

  requestAnimationFrame(detectLoop);
}

// avvio webcam e modello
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
        maxHands: 2,
      }
    );

    video.srcObject = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 480 }, height: { ideal: 360 }, facingMode: "user" },
      audio: false,
    });

    video.addEventListener("loadeddata", () => {
      canvas.width = video.videoWidth || 480;
      canvas.height = video.videoHeight || 360;
      detectLoop();
    });
  } catch (e) {
    if (valueEl) valueEl.textContent = "Init error: " + e.message;
  }
}

renderLoop();
init();