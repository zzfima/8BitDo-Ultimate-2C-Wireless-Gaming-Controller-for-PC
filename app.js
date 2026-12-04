const state = {
  selectedIndex: null,
  gamepad: null,
  previousTimestamp: 0,
  frameIntervals: [],
  traces: { left: [], right: [] },
  centers: { left: [], right: [] },
  rightAxes: [2, 3],
  mappedGamepadId: null,
  calibration: null,
  lastPressed: "—",
  lastButtonValue: "—",
  level: { active: null, progress: 0, lastTimestamp: 0, completed: 0 },
  stickLevel: { active: null, step: 0, progress: 0, lastTimestamp: 0, completed: 0, target: null },
  dpadMap: null,
  dpadCalibration: null,
};

const audioState = {
  context: null,
  musicEnabled: false,
  musicTimer: null,
  musicStep: 0,
  voiceEnabled: false,
};

const rideState = {
  active: false,
  context: null,
  width: 0,
  height: 0,
  speed: 0,
  distance: 0,
  bikeOffset: 0,
  steering: 0,
  hits: 0,
  obstacles: [],
  nextObstacleAt: 180,
  lastTimestamp: 0,
  keys: new Set(),
};

const leanPrompts = [
  { side: "LEFT", value: -0.35 },
  { side: "RIGHT", value: 0.55 },
  { side: "RIGHT", value: 0.3 },
  { side: "LEFT", value: -0.7 },
  { side: "LEFT", value: -0.5 },
  { side: "RIGHT", value: 0.75 },
];
const leanTolerance = 0.06;
const leanHoldDuration = 1.2;
const leanGame = {
  active: false,
  completed: false,
  step: 0,
  progress: 0,
  lastTimestamp: 0,
  current: 0,
  keyboardValue: 0,
  context: null,
  width: 0,
  height: 0,
};

const musicNotes = [261.63, 329.63, 392, 523.25, 392, 329.63, 293.66, 349.23, 440, 587.33, 440, 349.23];

const stickLevels = [
  { title: "Level 4 · Left-stick trail", side: "left", targets: 3 },
  { title: "Level 5 · Right-stick trail", side: "right", targets: 5 },
  {
    title: "Level 6 · Steer, brake & accelerate",
    side: "left",
    targets: 3,
    triggerTargets: { lt: { min: 35, max: 45 }, rt: { min: 65, max: 75 } },
  },
];

const stickTargetSpots = [
  { x: -0.5, y: -0.42 },
  { x: 0.52, y: -0.38 },
  { x: 0.05, y: 0.58 },
  { x: -0.53, y: 0.43 },
  { x: 0.51, y: 0.45 },
  { x: 0.02, y: -0.58 },
];

const dpadDirections = [
  { name: "up", label: "Up", semanticIndex: 12 },
  { name: "down", label: "Down", semanticIndex: 13 },
  { name: "left", label: "Left", semanticIndex: 14 },
  { name: "right", label: "Right", semanticIndex: 15 },
];

const levels = [
  {
    title: "Level 1 · Easy does it",
    instruction: "Use LT to brake. Hold the input in the green target band.",
    targets: { lt: { min: 45, max: 55 } },
  },
  {
    title: "Level 2 · Steady throttle",
    instruction: "Use RT to accelerate. Hold the input in the green target band.",
    targets: { rt: { min: 65, max: 75 } },
  },
  {
    title: "Level 3 · Brake & accelerate",
    instruction: "Balance both triggers together and keep each inside its target band.",
    targets: { lt: { min: 35, max: 45 }, rt: { min: 65, max: 75 } },
  },
];

function updateAudioButtons() {
  $("music-toggle").textContent = audioState.musicEnabled ? "♫ Music on" : "♫ Music off";
  $("music-toggle").setAttribute("aria-pressed", String(audioState.musicEnabled));
  $("voice-toggle").textContent = audioState.voiceEnabled ? "Voice on" : "Voice off";
  $("voice-toggle").setAttribute("aria-pressed", String(audioState.voiceEnabled));
}

function playMusicNote() {
  if (!audioState.context || !audioState.musicEnabled) return;

  const now = audioState.context.currentTime;
  const oscillator = audioState.context.createOscillator();
  const envelope = audioState.context.createGain();
  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(musicNotes[audioState.musicStep], now);
  envelope.gain.setValueAtTime(0.0001, now);
  envelope.gain.exponentialRampToValueAtTime(0.022, now + 0.025);
  envelope.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
  oscillator.connect(envelope);
  envelope.connect(audioState.context.destination);
  oscillator.start(now);
  oscillator.stop(now + 0.36);
  audioState.musicStep = (audioState.musicStep + 1) % musicNotes.length;
}

async function toggleMusic() {
  if (audioState.musicEnabled) {
    audioState.musicEnabled = false;
    window.clearInterval(audioState.musicTimer);
    audioState.musicTimer = null;
    try {
      if (audioState.context?.state === "running") await audioState.context.suspend();
      $("audio-status").textContent = audioState.voiceEnabled ? "Voice cues on" : "Audio off";
    } catch (error) {
      $("audio-status").textContent = `Music could not stop: ${error.message}`;
    }
    updateAudioButtons();
    return;
  }

  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) {
    $("audio-status").textContent = "Music is not supported in this browser.";
    return;
  }

  try {
    audioState.context ??= new AudioContextClass();
    await audioState.context.resume();
    audioState.musicEnabled = true;
    playMusicNote();
    audioState.musicTimer = window.setInterval(playMusicNote, 420);
    $("audio-status").textContent = "Music on";
  } catch (error) {
    audioState.musicEnabled = false;
    $("audio-status").textContent = `Music could not start: ${error.message}`;
  }
  updateAudioButtons();
}

function speak(text) {
  if (!audioState.voiceEnabled) return;
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
    $("audio-status").textContent = "Voice playback is not supported in this browser.";
    return;
  }

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = 1;
  utterance.pitch = 1;
  utterance.volume = 0.8;
  window.speechSynthesis.speak(utterance);
}

function toggleVoice() {
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
    $("audio-status").textContent = "Voice playback is not supported in this browser.";
    return;
  }

  audioState.voiceEnabled = !audioState.voiceEnabled;
  if (!audioState.voiceEnabled) window.speechSynthesis.cancel();
  updateAudioButtons();
  $("audio-status").textContent = audioState.voiceEnabled
    ? "Voice cues on"
    : audioState.musicEnabled ? "Music on" : "Audio off";
  if (audioState.voiceEnabled) speak("Voice cues enabled.");
}

function resizeMotorcycleCanvas() {
  const canvas = $("motorcycle-canvas");
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  const scale = window.devicePixelRatio || 1;
  canvas.width = Math.round(rect.width * scale);
  canvas.height = Math.round(rect.height * scale);
  rideState.context = canvas.getContext("2d");
  rideState.context.setTransform(scale, 0, 0, scale, 0, 0);
  rideState.width = rect.width;
  rideState.height = rect.height;
  drawMotorcycleScene();
}

function drawMotorcycleScene() {
  const { context: ctx, width, height } = rideState;
  if (!ctx || !width || !height) return;

  ctx.clearRect(0, 0, width, height);
  const horizonY = height * 0.2;
  const horizonRange = height - horizonY;
  const phase = (rideState.distance * 0.008) % 1;
  const roadCenterAt = (depth) =>
    width / 2 + Math.sin(rideState.distance / 310 + depth * 1.6) * width * 0.08 * depth;
  const roadHalfAt = (depth) => width * (0.1 + depth * 0.23);

  const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
  sky.addColorStop(0, "#101a27");
  sky.addColorStop(1, "#66706a");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#24432c";
  ctx.fillRect(0, horizonY, width, horizonRange);
  ctx.fillStyle = "#314838";
  ctx.beginPath();
  ctx.moveTo(0, horizonY + 12);
  ctx.lineTo(width * 0.12, horizonY - 5);
  ctx.lineTo(width * 0.24, horizonY + 8);
  ctx.lineTo(width * 0.38, horizonY - 10);
  ctx.lineTo(width * 0.55, horizonY + 8);
  ctx.lineTo(width * 0.72, horizonY - 8);
  ctx.lineTo(width * 0.88, horizonY + 7);
  ctx.lineTo(width, horizonY - 2);
  ctx.lineTo(width, horizonY + 35);
  ctx.lineTo(0, horizonY + 35);
  ctx.closePath();
  ctx.fill();

  const drawRoadShape = (extraWidth, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(roadCenterAt(0) - roadHalfAt(0) - extraWidth, horizonY);
    ctx.lineTo(roadCenterAt(1) - roadHalfAt(1) - extraWidth, height);
    ctx.lineTo(roadCenterAt(1) + roadHalfAt(1) + extraWidth, height);
    ctx.lineTo(roadCenterAt(0) + roadHalfAt(0) + extraWidth, horizonY);
    ctx.closePath();
    ctx.fill();
  };
  drawRoadShape(18, "#c8c2a8");
  drawRoadShape(8, "#4a4b43");
  drawRoadShape(0, "#30343b");

  for (let index = 0; index < 19; index += 1) {
    const depth = (index / 19 + phase) % 1;
    const y = horizonY + depth * horizonRange;
    const nextY = horizonY + Math.min(depth + 0.018 + depth * 0.045, 1) * horizonRange;
    const dashWidth = 1 + depth * 4;
    ctx.strokeStyle = `rgba(231, 228, 211, ${0.38 + depth * 0.5})`;
    ctx.lineWidth = dashWidth;
    for (const lane of [-1 / 3, 1 / 3]) {
      ctx.beginPath();
      ctx.moveTo(roadCenterAt(depth) + roadHalfAt(depth) * lane, y);
      ctx.lineTo(
        roadCenterAt(Math.min(depth + 0.018 + depth * 0.045, 1)) + roadHalfAt(Math.min(depth + 0.018 + depth * 0.045, 1)) * lane,
        nextY,
      );
      ctx.stroke();
    }

    if (index % 2 === 0) {
      const markerSize = 2 + depth * 10;
      ctx.fillStyle = "#f4e7b4";
      for (const side of [-1, 1]) {
        const x = roadCenterAt(depth) + side * (roadHalfAt(depth) + 10 + depth * 12);
        ctx.fillRect(x - markerSize / 2, y - markerSize * 2, markerSize, markerSize * 4);
      }
    }
  }

  const bikeY = height * 0.84;
  const bikeX = roadCenterAt(1) + rideState.bikeOffset * roadHalfAt(1);
  const lookAhead = 220;
  for (const obstacle of rideState.obstacles) {
    if (obstacle.hit) continue;
    const distanceAhead = obstacle.distance - rideState.distance;
    const depth = 1 - distanceAhead / lookAhead;
    if (depth < 0 || depth > 1.08) continue;

    const y = horizonY + depth * horizonRange;
    const x = roadCenterAt(depth) + obstacle.lane * roadHalfAt(depth);
    const carWidth = roadHalfAt(depth) * 0.42;
    const carHeight = Math.max(10, height * (0.025 + depth * 0.075));
    ctx.fillStyle = "#151920";
    ctx.fillRect(x - carWidth * 0.57, y - carHeight * 0.34, carWidth * 0.18, carHeight * 0.34);
    ctx.fillRect(x + carWidth * 0.39, y - carHeight * 0.34, carWidth * 0.18, carHeight * 0.34);
    ctx.fillRect(x - carWidth * 0.57, y + carHeight * 0.08, carWidth * 0.18, carHeight * 0.34);
    ctx.fillRect(x + carWidth * 0.39, y + carHeight * 0.08, carWidth * 0.18, carHeight * 0.34);
    ctx.fillStyle = obstacle.color;
    ctx.beginPath();
    ctx.moveTo(x - carWidth * 0.34, y - carHeight * 0.48);
    ctx.lineTo(x + carWidth * 0.34, y - carHeight * 0.48);
    ctx.lineTo(x + carWidth * 0.48, y + carHeight * 0.43);
    ctx.lineTo(x - carWidth * 0.48, y + carHeight * 0.43);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#a9d8e8";
    ctx.fillRect(x - carWidth * 0.27, y - carHeight * 0.28, carWidth * 0.54, carHeight * 0.2);
    ctx.fillStyle = "#f27070";
    ctx.fillRect(x - carWidth * 0.33, y + carHeight * 0.3, carWidth * 0.17, Math.max(2, depth * 5));
    ctx.fillRect(x + carWidth * 0.16, y + carHeight * 0.3, carWidth * 0.17, Math.max(2, depth * 5));
  }

  ctx.save();
  ctx.translate(bikeX, bikeY);
  ctx.rotate(rideState.steering * 0.12);
  const bikeScale = Math.min(1.3, Math.max(0.8, height / 540));
  ctx.scale(bikeScale, bikeScale);
  ctx.fillStyle = "#10131899";
  ctx.beginPath();
  ctx.ellipse(0, 9, 33, 54, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#07090c";
  ctx.beginPath();
  ctx.ellipse(0, 31, 10, 22, 0, 0, Math.PI * 2);
  ctx.ellipse(0, -31, 8, 19, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#c7c9c8";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 30);
  ctx.lineTo(0, -28);
  ctx.stroke();
  ctx.fillStyle = "#d74651";
  ctx.beginPath();
  ctx.moveTo(-20, 15);
  ctx.lineTo(-14, -10);
  ctx.lineTo(-9, -23);
  ctx.lineTo(9, -23);
  ctx.lineTo(14, -10);
  ctx.lineTo(20, 15);
  ctx.lineTo(9, 25);
  ctx.lineTo(-9, 25);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#20232a";
  ctx.fillRect(-11, 7, 22, 17);
  ctx.fillStyle = "#30343b";
  ctx.beginPath();
  ctx.ellipse(0, -24, 13, 14, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#b8d7df";
  ctx.beginPath();
  ctx.ellipse(0, -26, 8, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ff6464";
  ctx.fillRect(-5, 19, 10, 4);
  ctx.restore();

  if (!rideState.active) {
    ctx.fillStyle = "#090b1488";
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "#f4f5f8";
    ctx.textAlign = "center";
    ctx.font = "600 22px 'DM Sans', sans-serif";
    ctx.fillText("READY TO RIDE?", width / 2, height / 2 - 8);
    ctx.fillStyle = "#24e3c1";
    ctx.font = "11px 'DM Mono', monospace";
    ctx.fillText("PRESS START RIDE", width / 2, height / 2 + 19);
  }
}

function startMotorcycleRide() {
  rideState.active = true;
  rideState.speed = 0;
  rideState.distance = 0;
  rideState.bikeOffset = 0;
  rideState.steering = 0;
  rideState.hits = 0;
  rideState.obstacles = [];
  rideState.nextObstacleAt = 180;
  rideState.lastTimestamp = 0;
  $("motorcycle-speed").textContent = "0";
  $("motorcycle-distance").textContent = "0";
  $("motorcycle-hits").textContent = "0";
  $("motorcycle-start").textContent = "Restart ride";
  $("motorcycle-status").textContent = "Ride started. RT accelerates, LT brakes, and the left stick steers.";
  speak("Ride started. Use the left stick to steer, RT to accelerate, and LT to brake.");
  drawMotorcycleScene();
}

function updateMotorcycleRide(steering, brake, throttle, timestamp) {
  if (!document.querySelector("#motorcycle-view").classList.contains("active")) {
    rideState.lastTimestamp = timestamp;
    return;
  }
  if (!rideState.active) return;

  const elapsed = rideState.lastTimestamp
    ? Math.min((timestamp - rideState.lastTimestamp) / 1000, 0.05)
    : 0;
  rideState.lastTimestamp = timestamp;
  rideState.steering = steering;
  rideState.bikeOffset = Math.max(-1.05, Math.min(1.05,
    rideState.bikeOffset + steering * elapsed * (0.72 + rideState.speed / 180 * 0.35)));
  rideState.speed = Math.max(0, Math.min(180,
    rideState.speed + throttle * 88 * elapsed - brake * 150 * elapsed - 9 * elapsed));
  if (Math.abs(rideState.bikeOffset) > 0.82) {
    rideState.speed = Math.max(0, rideState.speed - 38 * elapsed);
  }
  rideState.distance += rideState.speed / 3.6 * elapsed;

  const lanes = [-0.56, 0, 0.56];
  const colors = ["#4c82d8", "#db8840", "#4d9d76", "#ae75c7"];
  while (rideState.nextObstacleAt <= rideState.distance + 220) {
    rideState.obstacles.push({
      distance: rideState.nextObstacleAt,
      lane: lanes[Math.floor(Math.random() * lanes.length)],
      color: colors[Math.floor(Math.random() * colors.length)],
      hit: false,
    });
    rideState.nextObstacleAt += 230 + Math.random() * 100;
  }

  for (const obstacle of rideState.obstacles) {
    if (!obstacle.hit &&
        Math.abs(rideState.distance - obstacle.distance) < 7 &&
        Math.abs(rideState.bikeOffset - obstacle.lane) < 0.18) {
      obstacle.hit = true;
      rideState.hits += 1;
      rideState.speed *= 0.35;
      $("motorcycle-hits").textContent = String(rideState.hits);
      $("motorcycle-status").textContent = "Traffic hit. Slow down and steer around the next vehicle.";
      speak("Watch out. Traffic hit.");
    }
  }
  rideState.obstacles = rideState.obstacles.filter(
    (obstacle) => rideState.distance <= obstacle.distance + 20,
  );

  $("motorcycle-speed").textContent = String(Math.round(rideState.speed));
  $("motorcycle-distance").textContent = String(Math.floor(rideState.distance));
  if (rideState.distance >= 1800) {
    rideState.active = false;
    $("motorcycle-status").textContent = `Finish line! You rode ${Math.floor(rideState.distance)} meters with ${rideState.hits} traffic hits.`;
    $("motorcycle-start").textContent = "Ride again";
    speak("Finish line. Ride complete.");
  }
  drawMotorcycleScene();
}

function updateMotorcycleKeys(event, pressed) {
  const key = event.key.toLowerCase();
  const controlledKeys = ["arrowleft", "arrowright", "arrowup", "arrowdown", "a", "d", "w", "s", " "];
  if (!controlledKeys.includes(key)) return;
  const motorcycleActive = document.querySelector("#motorcycle-view").classList.contains("active");
  const leanActive = document.querySelector("#lean-view").classList.contains("active");
  if (motorcycleActive) {
    if (pressed) rideState.keys.add(key);
    else rideState.keys.delete(key);
  }
  if (leanActive && pressed && ["arrowleft", "a", "arrowright", "d"].includes(key)) {
    const direction = key === "arrowleft" || key === "a" ? -1 : 1;
    leanGame.keyboardValue = clamp(leanGame.keyboardValue + direction * 0.05, -1, 1);
  }
  if (motorcycleActive || leanActive) {
    event.preventDefault();
  }
}

function resizeLeanCanvas() {
  const canvas = $("lean-canvas");
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  const scale = window.devicePixelRatio || 1;
  canvas.width = Math.round(rect.width * scale);
  canvas.height = Math.round(rect.height * scale);
  leanGame.context = canvas.getContext("2d");
  leanGame.context.setTransform(scale, 0, 0, scale, 0, 0);
  leanGame.width = rect.width;
  leanGame.height = rect.height;
  drawLeanScene();
}

function drawLeanScene() {
  const { context: ctx, width, height } = leanGame;
  if (!ctx || !width || !height) return;

  ctx.clearRect(0, 0, width, height);
  const horizon = height * 0.39;
  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, "#111928");
  sky.addColorStop(1, "#52646a");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, horizon);
  ctx.fillStyle = "#263b35";
  ctx.beginPath();
  ctx.moveTo(0, horizon + 16);
  ctx.lineTo(width * 0.13, horizon - 29);
  ctx.lineTo(width * 0.27, horizon + 12);
  ctx.lineTo(width * 0.44, horizon - 20);
  ctx.lineTo(width * 0.62, horizon + 9);
  ctx.lineTo(width * 0.81, horizon - 27);
  ctx.lineTo(width, horizon + 12);
  ctx.lineTo(width, height);
  ctx.lineTo(0, height);
  ctx.closePath();
  ctx.fill();

  const road = ctx.createLinearGradient(0, horizon, 0, height);
  road.addColorStop(0, "#343940");
  road.addColorStop(1, "#171b22");
  ctx.fillStyle = road;
  ctx.beginPath();
  ctx.moveTo(width * 0.47, horizon);
  ctx.lineTo(width * 0.53, horizon);
  ctx.lineTo(width * 0.91, height);
  ctx.lineTo(width * 0.09, height);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#d9d4b8";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(width * 0.47, horizon);
  ctx.lineTo(width * 0.09, height);
  ctx.moveTo(width * 0.53, horizon);
  ctx.lineTo(width * 0.91, height);
  ctx.stroke();
  for (let index = 0; index < 5; index += 1) {
    const depth = (index + 1) / 6;
    const y = horizon + depth * (height - horizon);
    const dashHeight = 2 + depth * 14;
    const dashWidth = 1 + depth * 5;
    ctx.fillStyle = "#ece7d6";
    ctx.fillRect(width / 2 - dashWidth / 2, y, dashWidth, dashHeight);
  }

  const scale = Math.min(1.35, Math.max(0.75, height / 420));
  ctx.save();
  ctx.translate(width / 2, height * 0.77);
  ctx.rotate(leanGame.current * 0.3);
  ctx.scale(scale, scale);

  ctx.fillStyle = "#080a0dcc";
  ctx.beginPath();
  ctx.ellipse(0, 4, 66, 22, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#090b10";
  ctx.beginPath();
  ctx.ellipse(0, 2, 13, 51, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#66717b";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, 2, 6, 43, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = "#aeb5bd";
  ctx.fillRect(-3, -45, 6, 44);
  ctx.fillStyle = "#202630";
  ctx.beginPath();
  ctx.moveTo(-26, -48);
  ctx.lineTo(-18, -67);
  ctx.lineTo(18, -67);
  ctx.lineTo(26, -48);
  ctx.lineTo(18, -34);
  ctx.lineTo(-18, -34);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#d84b56";
  ctx.beginPath();
  ctx.moveTo(-17, -63);
  ctx.lineTo(-11, -81);
  ctx.lineTo(11, -81);
  ctx.lineTo(17, -63);
  ctx.lineTo(25, -46);
  ctx.lineTo(15, -39);
  ctx.lineTo(-15, -39);
  ctx.lineTo(-25, -46);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#f36a63";
  ctx.fillRect(-8, -49, 16, 6);

  ctx.fillStyle = "#11151c";
  ctx.beginPath();
  ctx.moveTo(-21, -77);
  ctx.lineTo(-31, -99);
  ctx.lineTo(-21, -116);
  ctx.lineTo(21, -116);
  ctx.lineTo(31, -99);
  ctx.lineTo(21, -77);
  ctx.lineTo(12, -65);
  ctx.lineTo(-12, -65);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#2b323c";
  ctx.beginPath();
  ctx.ellipse(0, -124, 19, 20, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#56616d";
  ctx.beginPath();
  ctx.ellipse(0, -130, 13, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#171b22";
  ctx.lineWidth = 9;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-18, -103);
  ctx.lineTo(-37, -79);
  ctx.lineTo(-47, -83);
  ctx.moveTo(18, -103);
  ctx.lineTo(37, -79);
  ctx.lineTo(47, -83);
  ctx.stroke();
  ctx.restore();

  if (!leanGame.active) {
    ctx.fillStyle = "#090b1488";
    ctx.fillRect(0, 0, width, height);
    ctx.textAlign = "center";
    ctx.fillStyle = "#f4f5f8";
    ctx.font = "600 22px 'DM Sans', sans-serif";
    ctx.fillText(leanGame.completed ? "TEST COMPLETE" : "READY TO LEAN?", width / 2, height / 2 - 8);
    ctx.fillStyle = "#24e3c1";
    ctx.font = "11px 'DM Mono', monospace";
    ctx.fillText(leanGame.completed ? "ALL TARGETS HELD" : "MATCH THE LEAN PROMPT", width / 2, height / 2 + 19);
  }
}

function renderLeanPrompt() {
  const prompt = leanPrompts[leanGame.step];
  if (!prompt) return;

  const percentage = Math.round(Math.abs(prompt.value) * 100);
  $("lean-step").textContent = `${leanGame.step + 1} / ${leanPrompts.length}`;
  $("lean-target-title").textContent = `${prompt.side} · ${percentage}%`;
  $("lean-meter-band").style.left = `${((prompt.value - leanTolerance + 1) / 2) * 100}%`;
  $("lean-meter-band").style.width = `${(leanTolerance * 2 / 2) * 100}%`;
}

function startLeanGame() {
  leanGame.active = true;
  leanGame.completed = false;
  leanGame.step = 0;
  leanGame.progress = 0;
  leanGame.lastTimestamp = 0;
  $("lean-start").textContent = "Restart test";
  $("lean-status").textContent = "Lean to the target and hold steady. The timer resets if you drift outside ±6%.";
  $("lean-hold").textContent = `0.0 / ${leanHoldDuration.toFixed(1)} SEC`;
  renderLeanPrompt();
  speak("Lean test started. Match the requested direction and strength, then hold steady.");
  drawLeanScene();
}

function updateLeanGame(leftX, timestamp) {
  if (!document.querySelector("#lean-view").classList.contains("active")) {
    leanGame.lastTimestamp = timestamp;
    return;
  }

  leanGame.current = clamp(leftX, -1, 1);
  const meterPosition = ((leanGame.current + 1) / 2) * 100;
  $("lean-meter-marker").style.left = `${meterPosition}%`;
  $("lean-meter-value").textContent = `${leanGame.current > 0 ? "+" : ""}${Math.round(leanGame.current * 100)}%`;

  if (leanGame.active) {
    const prompt = leanPrompts[leanGame.step];
    const inTarget = Math.abs(leanGame.current - prompt.value) <= leanTolerance;
    const elapsed = leanGame.lastTimestamp
      ? Math.min((timestamp - leanGame.lastTimestamp) / 1000, 0.1)
      : 0;
    leanGame.lastTimestamp = timestamp;
    leanGame.progress = inTarget ? leanGame.progress + elapsed : 0;
    $("lean-hold").textContent = `${Math.min(leanGame.progress, leanHoldDuration).toFixed(1)} / ${leanHoldDuration.toFixed(1)} SEC`;
    $("lean-status").textContent = inTarget
      ? "On target — hold that lean steady."
      : `Adjust to ${prompt.side.toLowerCase()} ${Math.abs(prompt.value * 100)}% (±${Math.round(leanTolerance * 100)}%).`;

    if (leanGame.progress >= leanHoldDuration) {
      leanGame.step += 1;
      leanGame.progress = 0;
      leanGame.lastTimestamp = timestamp;
      if (leanGame.step >= leanPrompts.length) {
        leanGame.active = false;
        leanGame.completed = true;
        $("lean-step").textContent = `${leanPrompts.length} / ${leanPrompts.length}`;
        $("lean-target-title").textContent = "All targets held";
        $("lean-hold").textContent = `${leanHoldDuration.toFixed(1)} SEC`;
        $("lean-status").textContent = "Great precision! You completed all six lean targets.";
        $("lean-start").textContent = "Play again";
        speak("Excellent control. You completed the lean test.");
      } else {
        renderLeanPrompt();
        speak(`Next: lean ${leanPrompts[leanGame.step].side.toLowerCase()} ${Math.round(Math.abs(leanPrompts[leanGame.step].value) * 100)} percent.`);
      }
    }
  }

  drawLeanScene();
}

const buttonNames = {
  0: "A", 1: "B", 2: "X", 3: "Y", 4: "LB", 5: "RB",
  6: "LT", 7: "RT", 8: "View", 9: "Menu", 10: "L3", 11: "R3",
  12: "D-pad up", 13: "D-pad down", 14: "D-pad left", 15: "D-pad right",
};

const $ = (id) => document.getElementById(id);
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const deadzone = (value) => Math.abs(value) < 0.015 ? 0 : value;

function listGamepads() {
  const gamepads = [...navigator.getGamepads()].filter(Boolean);
  const select = $("controller-select");
  const previous = select.value;
  select.replaceChildren();

  if (!gamepads.length) {
    select.add(new Option("No devices", ""));
    select.disabled = true;
    state.gamepad = null;
    state.selectedIndex = null;
    updateConnection();
    return;
  }

  gamepads.forEach((pad) => select.add(new Option(pad.id, String(pad.index))));
  select.disabled = false;
  const matching = gamepads.find((pad) => String(pad.index) === previous);
  const chosen = matching || gamepads.find((pad) => pad.index === state.selectedIndex) || gamepads[0];
  select.value = String(chosen.index);
  state.selectedIndex = chosen.index;
  state.gamepad = chosen;
  configureAxisSelectors(chosen);
  updateConnection();
}

function configureAxisSelectors(pad) {
  if (state.mappedGamepadId !== pad.id) {
    state.mappedGamepadId = pad.id;
    state.dpadCalibration = null;
    state.dpadMap = null;
    const raw8BitDoId = pad.id.toLowerCase();
    // This controller reports its right stick on raw axes 2 and 5.
    state.rightAxes = pad.mapping === "standard"
      ? [2, 3]
      : raw8BitDoId.includes("2dc8") && raw8BitDoId.includes("301b")
        ? [2, 5]
        : [2, 3];
    try {
      const saved = JSON.parse(localStorage.getItem(`controller-lab-axes-v2:${pad.id}`));
      if (Array.isArray(saved) && saved.length === 2 &&
          saved.every((axis) => Number.isInteger(axis) && axis >= 0 && axis < pad.axes.length) &&
          saved[0] !== saved[1]) {
        state.rightAxes = saved;
      }
    } catch (error) {
      console.warn("Could not read the saved controller axis mapping.", error);
    }
    try {
      const saved = JSON.parse(localStorage.getItem(`controller-lab-dpad-v1:${pad.id}`));
      const valid = saved && dpadDirections.every(({ name }) => {
        const mapping = saved[name];
        if (mapping?.type === "button") {
          return Number.isInteger(mapping.index) && mapping.index >= 0 && mapping.index < pad.buttons.length;
        }
        return mapping?.type === "axis" && Array.isArray(mapping.axes) &&
          mapping.axes.length > 0 && mapping.axes.every(({ index, value }) =>
            Number.isInteger(index) && index >= 0 && index < pad.axes.length && Number.isFinite(value),
          );
      });
      if (valid) state.dpadMap = saved;
    } catch (error) {
      console.warn("Could not read the saved D-pad mapping.", error);
    }
    $("calibrate-dpad").disabled = false;
    $("dpad-calibration-status").textContent = state.dpadMap
      ? "Saved D-pad mapping loaded."
      : "If directions do not light up, calibrate them once.";
  }

  for (const [dimension, elementId] of [["x", "right-x-axis"], ["y", "right-y-axis"]]) {
    const select = $(elementId);
    if (select.options.length !== pad.axes.length) {
      select.replaceChildren(...pad.axes.map((_, index) =>
        new Option(`Axis ${index} · ${Number(pad.axes[index]).toFixed(2)}`, String(index)),
      ));
    }
    select.value = String(state.rightAxes[dimension === "x" ? 0 : 1]);
  }
  $("calibration-status").textContent = `Using axes ${state.rightAxes[0]} & ${state.rightAxes[1]}`;
}

function setRightAxis(dimension, value) {
  const axis = Number(value);
  const offset = dimension === "x" ? 0 : 1;
  const other = state.rightAxes[1 - offset];
  if (!Number.isInteger(axis) || axis < 0 || axis >= (state.gamepad?.axes.length ?? 0) || axis === other) {
    $("calibration-status").textContent = "Choose a different axis for X and Y.";
    $(`right-${dimension}-axis`).value = String(state.rightAxes[offset]);
    return;
  }
  state.rightAxes[offset] = axis;
  $("calibration-status").textContent = `Using axes ${state.rightAxes[0]} & ${state.rightAxes[1]}`;
  if (state.gamepad) {
    try {
      localStorage.setItem(`controller-lab-axes-v2:${state.gamepad.id}`, JSON.stringify(state.rightAxes));
    } catch (error) {
      console.warn("Could not save the controller axis mapping.", error);
    }
  }
}

function startRightStickCalibration() {
  if (!state.gamepad) {
    $("calibration-status").textContent = "Connect a controller first.";
    return;
  }
  state.calibration = {
    endsAt: performance.now() + 4000,
    ranges: Array.from({ length: state.gamepad.axes.length }, () => ({ min: Infinity, max: -Infinity })),
  };
  $("calibrate-right").disabled = true;
  $("calibration-status").textContent = "Rotate only the right stick…";
}

function finishRightStickCalibration() {
  const ranked = state.calibration.ranges
    .map((range, axis) => ({ axis, span: range.max - range.min }))
    .filter(({ span }) => span >= 0.2)
    .sort((a, b) => b.span - a.span)
    .slice(0, 2)
    .sort((a, b) => a.axis - b.axis);
  state.calibration = null;
  $("calibrate-right").disabled = false;
  if (ranked.length !== 2) {
    $("calibration-status").textContent = "Not enough movement detected. Try again.";
    return;
  }
  state.rightAxes = ranked.map(({ axis }) => axis);
  configureAxisSelectors(state.gamepad);
  $("calibration-status").textContent = `Detected axes ${state.rightAxes[0]} & ${state.rightAxes[1]}`;
  try {
    localStorage.setItem(`controller-lab-axes-v2:${state.gamepad.id}`, JSON.stringify(state.rightAxes));
  } catch (error) {
    console.warn("Could not save the controller axis mapping.", error);
  }
}

function startDpadCalibration() {
  if (!state.gamepad) {
    $("dpad-calibration-status").textContent = "Connect a controller first.";
    return;
  }
  state.dpadMap = null;
  state.dpadCalibration = {
    directionIndex: 0,
    phase: "press",
    baselineAxes: [...state.gamepad.axes],
    baselineButtons: state.gamepad.buttons.map((button) => ({ pressed: button.pressed, value: button.value })),
    mappings: {},
  };
  $("calibrate-dpad").disabled = true;
  $("dpad-calibration-status").textContent = "Press and release D-pad Up.";
}

function finishDpadCalibration() {
  const mappings = state.dpadCalibration.mappings;
  state.dpadMap = mappings;
  state.dpadCalibration = null;
  $("calibrate-dpad").disabled = false;
  $("dpad-calibration-status").textContent = "D-pad calibrated and saved.";
  try {
    localStorage.setItem(`controller-lab-dpad-v1:${state.gamepad.id}`, JSON.stringify(mappings));
  } catch (error) {
    console.warn("Could not save the D-pad mapping.", error);
  }
}

function updateDpadCalibration(pad) {
  const calibration = state.dpadCalibration;
  if (!calibration) return;

  const direction = dpadDirections[calibration.directionIndex];
  if (calibration.phase === "press") {
    const buttonIndex = pad.buttons.findIndex((button, index) =>
      (button.pressed && !calibration.baselineButtons[index].pressed) ||
      button.value - calibration.baselineButtons[index].value > 0.5,
    );
    if (buttonIndex >= 0) {
      calibration.mappings[direction.name] = { type: "button", index: buttonIndex };
      calibration.releasedButton = buttonIndex;
    } else {
      const changedAxes = pad.axes
        .map((value, index) => ({ index, value }))
        .filter(({ index, value }) => Math.abs(value - calibration.baselineAxes[index]) >= 0.1);
      if (!changedAxes.length) return;
      calibration.mappings[direction.name] = { type: "axis", axes: changedAxes };
      calibration.releasedAxes = changedAxes.map(({ index }) => index);
    }
    calibration.phase = "release";
    $("dpad-calibration-status").textContent = `Release D-pad ${direction.label}.`;
    return;
  }

  const released = calibration.releasedButton !== undefined
    ? !pad.buttons[calibration.releasedButton].pressed &&
      pad.buttons[calibration.releasedButton].value <= calibration.baselineButtons[calibration.releasedButton].value + 0.2
    : calibration.releasedAxes.every((index) =>
      Math.abs(pad.axes[index] - calibration.baselineAxes[index]) < 0.08,
    );
  if (!released) return;

  calibration.directionIndex += 1;
  if (calibration.directionIndex >= dpadDirections.length) {
    finishDpadCalibration();
    return;
  }
  calibration.phase = "press";
  calibration.baselineAxes = [...pad.axes];
  calibration.baselineButtons = pad.buttons.map((button) => ({ pressed: button.pressed, value: button.value }));
  calibration.releasedButton = undefined;
  calibration.releasedAxes = undefined;
  $("dpad-calibration-status").textContent =
    `Press and release D-pad ${dpadDirections[calibration.directionIndex].label}.`;
}

function updateConnection() {
  const connected = Boolean(state.gamepad);
  $("connection-indicator").classList.toggle("connected", connected);
  document.querySelector(".topbar-right .live-dot").classList.toggle("connected", connected);
  $("header-status").textContent = connected ? "CONTROLLER CONNECTED" : "WAITING FOR CONTROLLER";
  $("connection-title").textContent = connected ? "Controller connected" : "No controller detected";
  $("connection-detail").textContent = connected
    ? `${state.gamepad.id} · ${state.gamepad.mapping || "raw"} mapping`
    : "Connect your controller, then press any button to wake it.";
  $("telemetry-device").textContent = connected ? "Controller is live" : "Waiting for input";
  $("input-mode").textContent = state.gamepad?.mapping === "standard" ? "STANDARD" : "GAMEPAD API";
  if (!connected) {
    $("polling-rate").textContent = "—";
    $("pressed-count").textContent = "0";
    $("quick-buttons").textContent = "0 active";
    $("quick-triggers").textContent = "0% / 0%";
    state.calibration = null;
    state.dpadCalibration = null;
    $("calibrate-right").disabled = false;
    $("calibrate-dpad").disabled = false;
    $("calibration-status").textContent = "Axis mapping";
    $("dpad-calibration-status").textContent = "Connect a controller to calibrate the D-pad.";
    if (state.level.active !== null) {
      state.level.active = null;
      state.level.progress = 0;
      $("level-session-status").textContent = "PAUSED";
      $("level-feedback").textContent = "Controller disconnected. Reconnect it to start again.";
      $("level-hold-fill").style.width = "0%";
      $("level-hold-time").textContent = "0.0 / 2.0 SEC";
    }
    if (state.stickLevel.active !== null) {
      state.stickLevel.active = null;
      state.stickLevel.target = null;
      state.stickLevel.progress = 0;
      $("stick-level-status").textContent = "PAUSED";
      $("stick-level-feedback").textContent = "Controller disconnected. Reconnect it to start again.";
      $("stick-hold-fill").style.width = "0%";
      $("stick-hold-time").textContent = "0.0 / 5.0 SEC";
      renderStickLevelCards();
    }
    updateTriggers(0, 0);
    renderStickTriggerTargets(0, 0, null);
    renderLevelTargets(0, 0, null);
    updateButtons(null);
    drawSticks(0, 0, 0, 0);
  }
}

function buttonValue(pad, index) {
  return pad.buttons[index]?.value ?? 0;
}

function axisValue(pad, index) {
  return deadzone(pad.axes[index] ?? 0);
}

function getTriggerValues(pad) {
  const id = pad.id.toLowerCase();
  if (pad.mapping !== "standard" && id.includes("2dc8") && id.includes("301b")) {
    return [
      clamp(((pad.axes[3] ?? -1) + 1) / 2, 0, 1),
      clamp(((pad.axes[4] ?? -1) + 1) / 2, 0, 1),
    ];
  }
  return [buttonValue(pad, 6), buttonValue(pad, 7)];
}

function updateTriggers(left, right) {
  for (const [prefix, value] of [["lt", left], ["rt", right]]) {
    const percent = Math.round(value * 100);
    $(`${prefix}-value`).innerHTML = `${percent}<span>%</span>`;
    $(`${prefix}-raw`).textContent = value.toFixed(2);
    $(`${prefix}-fill`).style.width = `${percent}%`;
    $(`${prefix}-marker`).style.left = `${percent}%`;
  }
  $("quick-triggers").textContent = `${Math.round(left * 100)}% / ${Math.round(right * 100)}%`;
}

function renderLevelCards() {
  levels.forEach((_, index) => {
    const locked = index > state.level.completed;
    const complete = index < state.level.completed;
    const card = $(`level-card-${index}`);
    const button = document.querySelector(`.level-start[data-level="${index}"]`);
    card.classList.toggle("is-locked", locked);
    card.classList.toggle("is-complete", complete);
    card.classList.toggle("is-active", state.level.active === index);
    $(`level-state-${index}`).textContent = locked ? "LOCKED" : complete ? "COMPLETE" : "READY";
    button.disabled = locked;
    button.textContent = locked ? "Locked" : complete ? "Play again" : `Start level ${index + 1}`;
  });
}

function renderLevelTargets(lt, rt, definition) {
  for (const [key, value] of [["lt", lt], ["rt", rt]]) {
    const target = definition?.targets[key];
    const row = $(`level-${key}-row`);
    const percentage = value * 100;
    const band = $(`level-${key}-band`);
    const inRange = target && percentage >= target.min && percentage <= target.max;
    row.classList.toggle("in-range", Boolean(inRange));
    $(`level-${key}-value`).textContent = `${Math.round(percentage)}%`;
    $(`level-${key}-fill`).style.width = `${percentage}%`;
    band.hidden = !target;
    if (target) {
      band.style.left = `${target.min}%`;
      band.style.width = `${target.max - target.min}%`;
    }
    $(`level-${key}-range`).textContent = target
      ? `Target ${target.min}–${target.max}%`
      : "No active target";
  }
}

function startLevel(index) {
  if (!state.gamepad) {
    $("level-feedback").textContent = "Connect your controller before starting a level.";
    return;
  }
  if (index > state.level.completed) return;

  state.level.active = index;
  state.level.progress = 0;
  state.level.lastTimestamp = 0;
  renderLevelCards();
  $("level-active-title").textContent = levels[index].title;
  $("level-instructions").textContent = levels[index].instruction;
  $("level-session-status").textContent = "IN PROGRESS";
  $("level-feedback").textContent = "Move the trigger into its target band to begin.";
  $("level-hold-fill").style.width = "0%";
  $("level-hold-time").textContent = "0.0 / 2.0 SEC";
  speak(`${levels[index].title.replace(" · ", ". ")}. ${levels[index].instruction}`);
}

function updateLevelChallenge(lt, rt, timestamp) {
  const definition = state.level.active === null ? null : levels[state.level.active];
  renderLevelTargets(lt, rt, definition);
  if (!definition) return;

  const inputs = { lt: lt * 100, rt: rt * 100 };
  const inRange = Object.entries(definition.targets).every(([key, target]) =>
    inputs[key] >= target.min && inputs[key] <= target.max,
  );
  const elapsed = state.level.lastTimestamp
    ? Math.min((timestamp - state.level.lastTimestamp) / 1000, 0.1)
    : 0;
  state.level.lastTimestamp = timestamp;
  state.level.progress = inRange ? state.level.progress + elapsed : 0;
  const progress = Math.min(state.level.progress / 2, 1);
  $("level-hold-fill").style.width = `${progress * 100}%`;
  $("level-hold-time").textContent = `${Math.min(state.level.progress, 2).toFixed(1)} / 2.0 SEC`;

  if (state.level.progress >= 2) {
    const finished = state.level.active;
    state.level.completed = Math.max(state.level.completed, finished + 1);
    state.level.active = null;
    $("level-active-title").textContent = "Level complete!";
    $("level-session-status").textContent = "COMPLETE";
    $("level-instructions").textContent = finished + 1 < levels.length
      ? "Great control. The next level is unlocked."
      : "Course complete. You mastered all three trigger challenges.";
    $("level-feedback").textContent = finished + 1 < levels.length
      ? `Level ${finished + 2} is starting now.`
      : "Trigger levels complete. Starting the stick course.";
    renderLevelCards();
    if (finished + 1 < levels.length) {
      startLevel(finished + 1);
    } else {
      startStickLevel(0);
    }
  } else {
    $("level-feedback").textContent = inRange
      ? "Steady… keep holding inside the target band."
      : "Adjust the active trigger(s) until each value is in range.";
  }
}

function renderStickLevelCards() {
  stickLevels.forEach((_, index) => {
    const locked = index > state.stickLevel.completed;
    const complete = index < state.stickLevel.completed;
    const card = $(`stick-level-card-${index}`);
    const button = document.querySelector(`.stick-level-start[data-stick-level="${index}"]`);
    card.classList.toggle("is-locked", locked);
    card.classList.toggle("is-complete", complete);
    card.classList.toggle("is-active", state.stickLevel.active === index);
    $(`stick-level-state-${index}`).textContent = locked ? "LOCKED" : complete ? "COMPLETE" : "READY";
    button.disabled = locked;
    button.textContent = locked ? "Locked" : complete ? "Play again" : `Start level ${index + 4}`;
  });
}

function startStickLevel(index) {
  if (!state.gamepad) {
    $("stick-level-feedback").textContent = "Connect your controller before starting a level.";
    return;
  }
  if (index > state.stickLevel.completed) return;

  const definition = stickLevels[index];
  state.stickLevel.active = index;
  state.stickLevel.step = 0;
  state.stickLevel.progress = 0;
  state.stickLevel.lastTimestamp = 0;
  state.stickLevel.target = stickTargetSpots[index % stickTargetSpots.length];
  $("stick-level-title").textContent = definition.title;
  $("stick-level-status").textContent = "IN PROGRESS";
  const instructions = definition.triggerTargets
    ? "Hold the left stick in each target zone while keeping LT at 35–45% and RT at 65–75%."
    : `Move the ${definition.side} stick into the target zone and hold it steady for 5 seconds.`;
  $("stick-level-instructions").textContent = instructions;
  $("stick-target-count").textContent = `1 / ${definition.targets}`;
  $("stick-hold-time").textContent = "0.0 / 5.0 SEC";
  $("stick-hold-fill").style.width = "0%";
  $("stick-level-feedback").textContent = "Move the stick dot into the highlighted target area.";
  speak(`${definition.title.replace(" · ", ". ")}. ${instructions}`);
  renderStickLevelCards();
  const pad = navigator.getGamepads()[state.selectedIndex];
  if (pad) {
    drawSticks(
      axisValue(pad, 0), axisValue(pad, 1),
      axisValue(pad, state.rightAxes[0]), axisValue(pad, state.rightAxes[1]),
    );
  }
}

function renderStickTriggerTargets(lt, rt, definition) {
  const targets = definition?.triggerTargets;
  $("stick-trigger-targets").hidden = !targets;
  if (!targets) return;

  for (const [key, value] of [["lt", lt], ["rt", rt]]) {
    const target = targets[key];
    const row = $(`stick-${key}-row`);
    const band = $(`stick-${key}-band`);
    const percentage = value * 100;
    const inRange = percentage >= target.min && percentage <= target.max;
    row.classList.toggle("in-range", inRange);
    $(`stick-${key}-value`).textContent = `${Math.round(percentage)}%`;
    $(`stick-${key}-fill`).style.width = `${percentage}%`;
    band.style.left = `${target.min}%`;
    band.style.width = `${target.max - target.min}%`;
    $(`stick-${key}-range`).textContent = `Target ${target.min}–${target.max}%`;
  }
}

function updateStickChallenge(lx, ly, rx, ry, lt, rt, timestamp) {
  const definition = state.stickLevel.active === null
    ? null
    : stickLevels[state.stickLevel.active];
  renderStickTriggerTargets(lt, rt, definition);
  if (!definition) return;

  const [x, y] = definition.side === "left" ? [lx, ly] : [rx, ry];
  const stickInTarget = Math.hypot(x - state.stickLevel.target.x, y - state.stickLevel.target.y) <= 0.18;
  const triggersInRange = !definition.triggerTargets ||
    Object.entries(definition.triggerTargets).every(([key, target]) => {
      const value = (key === "lt" ? lt : rt) * 100;
      return value >= target.min && value <= target.max;
    });
  const inTarget = stickInTarget && triggersInRange;
  const elapsed = state.stickLevel.lastTimestamp
    ? Math.min((timestamp - state.stickLevel.lastTimestamp) / 1000, 0.1)
    : 0;
  state.stickLevel.lastTimestamp = timestamp;
  state.stickLevel.progress = inTarget ? state.stickLevel.progress + elapsed : 0;
  const progress = Math.min(state.stickLevel.progress / 5, 1);
  $("stick-hold-fill").style.width = `${progress * 100}%`;
  $("stick-hold-time").textContent = `${Math.min(state.stickLevel.progress, 5).toFixed(1)} / 5.0 SEC`;

  if (state.stickLevel.progress >= 5) {
    state.stickLevel.step += 1;
    state.stickLevel.progress = 0;
    state.stickLevel.lastTimestamp = timestamp;
    $("stick-hold-fill").style.width = "0%";
    $("stick-hold-time").textContent = "0.0 / 5.0 SEC";
    if (state.stickLevel.step >= definition.targets) {
      const finished = state.stickLevel.active;
      state.stickLevel.completed = Math.max(state.stickLevel.completed, finished + 1);
      state.stickLevel.active = null;
      state.stickLevel.target = null;
      $("stick-target-count").textContent = `${definition.targets} / ${definition.targets}`;
      renderStickLevelCards();
      if (finished + 1 < stickLevels.length) {
        startStickLevel(finished + 1);
      } else {
        $("stick-level-title").textContent = "Stick level complete!";
        $("stick-level-status").textContent = "COMPLETE";
        $("stick-level-instructions").textContent = "You completed all stick and trigger challenges.";
        $("stick-level-feedback").textContent = "All challenge levels completed.";
        speak("Course complete. All six levels completed. Great job.");
      }
      return;
    }

    state.stickLevel.target = stickTargetSpots[
      (state.stickLevel.active + state.stickLevel.step) % stickTargetSpots.length
    ];
    $("stick-target-count").textContent = `${state.stickLevel.step + 1} / ${definition.targets}`;
    $("stick-level-feedback").textContent = `Target moved. Track spot ${state.stickLevel.step + 1}.`;
    speak(`Target ${state.stickLevel.step + 1} of ${definition.targets}.`);
  } else {
    $("stick-level-feedback").textContent = inTarget
      ? "Nice. Hold steady until the target moves."
      : !stickInTarget
        ? "Move the stick dot into the highlighted target area."
        : "Keep LT at 35–45% and RT at 65–75% while holding the stick in the target.";
  }
}

function updateButtons(pad) {
  const padButtons = pad?.buttons ?? [];
  const raw8BitDo = Boolean(pad) && pad.mapping !== "standard" &&
    pad.id.toLowerCase().includes("2dc8") &&
    pad.id.toLowerCase().includes("301b");
  const buttonIndexes = raw8BitDo
    ? { 0: 0, 1: 1, 2: 3, 3: 4, 4: 5, 5: 6, 8: 8, 9: 9, 10: 10, 11: 11 }
    : Object.fromEntries(padButtons.map((_, index) => [index, index]).filter(([index]) => index < 12 || index > 15));
  let pressed = padButtons.filter((button) => button.pressed || button.value > 0.5).length;

  Object.entries(buttonIndexes).forEach(([semanticIndex, rawIndex]) => {
    const button = padButtons[rawIndex];
    if (!button) return;
    const index = Number(semanticIndex);
    const isPressed = button.pressed || button.value > 0.5;
    if (isPressed) {
      state.lastPressed = buttonNames[index] || `Button ${index + 1}`;
      state.lastButtonValue = button.value.toFixed(2);
    }
    document.querySelectorAll(`[data-button="${index}"]`).forEach((el) => {
      el.classList.toggle("pressed", isPressed);
    });
  });

  dpadDirections.forEach(({ name, label, semanticIndex }) => {
    const mapping = state.dpadMap?.[name];
    let isPressed = false;
    if (mapping?.type === "button") {
      const button = padButtons[mapping.index];
      isPressed = Boolean(button && (button.pressed || button.value > 0.5));
    } else if (mapping?.type === "axis") {
      isPressed = Boolean(pad) && mapping.axes.every(({ index, value }) =>
        Math.abs(pad.axes[index] - value) < 0.06,
      );
      if (isPressed) pressed += 1;
    } else {
      const button = padButtons[semanticIndex];
      isPressed = Boolean(button && (button.pressed || button.value > 0.5));
    }

    if (isPressed) {
      state.lastPressed = `D-pad ${label}`;
      state.lastButtonValue = "1.00";
    }
    document.querySelectorAll(`[data-button="${semanticIndex}"]`).forEach((el) => {
      el.classList.toggle("pressed", isPressed);
    });
  });
  $("pressed-count").textContent = String(pressed);
  $("quick-buttons").textContent = `${pressed} active`;
  $("button-summary").textContent = `${pressed} pressed`;
  $("button-status-number").textContent = String(pressed).padStart(2, "0");
  $("last-pressed").textContent = state.lastPressed;
  $("hold-value").textContent = state.lastButtonValue;
}

function drawStick(canvas, x, y, points, target = null) {
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const size = Math.max(100, Math.floor(rect.width));
  if (canvas.width !== Math.floor(size * dpr) || canvas.height !== Math.floor(size * dpr)) {
    canvas.width = Math.floor(size * dpr);
    canvas.height = Math.floor(size * dpr);
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);
  const center = size / 2;
  const radius = size * 0.465;

  ctx.strokeStyle = "rgba(235, 220, 49, 0.88)";
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.arc(center, center, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = "rgba(132, 141, 160, 0.21)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(center, center - radius);
  ctx.lineTo(center, center + radius);
  ctx.moveTo(center - radius, center);
  ctx.lineTo(center + radius, center);
  ctx.stroke();

  if (points.length > 1) {
    ctx.strokeStyle = "rgba(36, 227, 193, 0.36)";
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    points.forEach((point, index) => {
      const px = center + point.x * radius;
      const py = center + point.y * radius;
      if (index === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
  }

  if (target) {
    const targetX = center + target.x * radius;
    const targetY = center + target.y * radius;
    ctx.fillStyle = "rgba(232, 219, 49, 0.13)";
    ctx.strokeStyle = "rgba(232, 219, 49, 0.95)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(targetX, targetY, radius * 0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  const px = center + x * radius;
  const py = center + y * radius;
  ctx.fillStyle = "rgba(242, 43, 92, 0.16)";
  ctx.beginPath();
  ctx.arc(center, center, size * 0.058, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(242, 43, 92, 0.75)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(center, center, size * 0.058, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "#24e3c1";
  ctx.shadowColor = "#24e3c1";
  ctx.shadowBlur = 9;
  ctx.beginPath();
  ctx.arc(px, py, Math.max(4, size * 0.021), 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
}

function drawSticks(lx, ly, rx, ry) {
  const active = state.stickLevel.active === null ? null : stickLevels[state.stickLevel.active];
  const leftTarget = active?.side === "left" ? state.stickLevel.target : null;
  const rightTarget = active?.side === "right" ? state.stickLevel.target : null;
  drawStick($("left-canvas"), lx, ly, state.traces.left, leftTarget);
  drawStick($("right-canvas"), rx, ry, state.traces.right, rightTarget);
  drawStick(
    $("stick-target-canvas"),
    active?.side === "right" ? rx : lx,
    active?.side === "right" ? ry : ly,
    active?.side === "right" ? state.traces.right : state.traces.left,
    state.stickLevel.target,
  );
  $("left-readout").innerHTML = `X <b>${lx.toFixed(2)}</b> &nbsp; Y <b>${ly.toFixed(2)}</b>`;
  $("right-readout").innerHTML = `X <b>${rx.toFixed(2)}</b> &nbsp; Y <b>${ry.toFixed(2)}</b>`;

  for (const [side, x, y] of [["left", lx, ly], ["right", rx, ry]]) {
    const radius = Math.hypot(x, y);
    const circleError = Math.max(0, Math.abs(radius - 1) * 100);
    const center = state.centers[side];
    center.push({ x, y });
    if (center.length > 90) center.shift();
    const drift = Math.hypot(
      center.reduce((sum, point) => sum + point.x, 0) / center.length,
      center.reduce((sum, point) => sum + point.y, 0) / center.length,
    ) * 100;
    $(`${side}-circle-error`).textContent = radius < 0.02 ? "—" : `${circleError.toFixed(1)}%`;
    const driftElement = $(`${side}-drift`);
    driftElement.textContent = `${drift.toFixed(1)}%`;
    driftElement.classList.toggle("warning", drift > 4);
  }
}

function animationFrame(timestamp) {
  let leftX = 0;
  if (state.gamepad) {
    const pad = navigator.getGamepads()[state.selectedIndex];
    if (pad) {
      state.gamepad = pad;
      if (state.previousTimestamp) {
        const interval = timestamp - state.previousTimestamp;
        if (interval > 0 && interval < 1000) {
          state.frameIntervals.push(interval);
          if (state.frameIntervals.length > 45) state.frameIntervals.shift();
        }
      }
      state.previousTimestamp = timestamp;
      const average = state.frameIntervals.reduce((sum, value) => sum + value, 0) /
        Math.max(1, state.frameIntervals.length);
      $("polling-rate").textContent = state.frameIntervals.length
        ? String(Math.round(1000 / average))
        : "—";
      const lx = axisValue(pad, 0);
      const ly = axisValue(pad, 1);
      leftX = lx;
      if (state.calibration) {
        pad.axes.forEach((value, index) => {
          const range = state.calibration.ranges[index];
          range.min = Math.min(range.min, value);
          range.max = Math.max(range.max, value);
        });
        if (timestamp >= state.calibration.endsAt) finishRightStickCalibration();
      }
      const rx = axisValue(pad, state.rightAxes[0]);
      const ry = axisValue(pad, state.rightAxes[1]);
      ["right-x-axis", "right-y-axis"].forEach((id) => {
        const select = $(id);
        [...select.options].forEach((option, axis) => {
          option.textContent = `Axis ${axis} · ${pad.axes[axis].toFixed(2)}`;
        });
      });
      state.traces.left.push({ x: lx, y: ly });
      state.traces.right.push({ x: rx, y: ry });
      if (state.traces.left.length > 700) state.traces.left.shift();
      if (state.traces.right.length > 700) state.traces.right.shift();
      drawSticks(lx, ly, rx, ry);

      const [lt, rt] = getTriggerValues(pad);
      updateTriggers(lt, rt);
      updateStickChallenge(lx, ly, rx, ry, lt, rt, timestamp);
      updateLevelChallenge(lt, rt, timestamp);
      updateDpadCalibration(pad);
      updateButtons(pad);
    } else {
      listGamepads();
    }
  }
  const ridePad = state.gamepad ? navigator.getGamepads()[state.selectedIndex] : null;
  const [rideBrake, rideThrottle] = ridePad ? getTriggerValues(ridePad) : [0, 0];
  const steerLeft = rideState.keys.has("a") || rideState.keys.has("arrowleft");
  const steerRight = rideState.keys.has("d") || rideState.keys.has("arrowright");
  const keyboardSteer = Number(steerRight) - Number(steerLeft);
  const steering = steerLeft || steerRight
    ? keyboardSteer
    : ridePad ? axisValue(ridePad, 0) : 0;
  const brake = Math.max(rideBrake, Number(
    rideState.keys.has("s") || rideState.keys.has("arrowdown") || rideState.keys.has(" "),
  ));
  const throttle = Math.max(rideThrottle, Number(
    rideState.keys.has("w") || rideState.keys.has("arrowup"),
  ));
  updateMotorcycleRide(steering, brake, throttle, timestamp);
  const leanLeftX = ridePad ? leftX : leanGame.keyboardValue;
  updateLeanGame(leanLeftX, timestamp);
  requestAnimationFrame(animationFrame);
}

function switchView(name) {
  document.querySelectorAll(".nav-link").forEach((button) => {
    button.classList.toggle("active", button.dataset.view === name);
  });
  document.querySelectorAll(".view-panel").forEach((panel) => {
    panel.classList.toggle("active", panel.id === `${name}-view`);
  });
  if (name === "motorcycle") resizeMotorcycleCanvas();
  if (name === "lean") resizeLeanCanvas();
  requestAnimationFrame(() => drawSticks(
    state.gamepad ? axisValue(state.gamepad, 0) : 0,
    state.gamepad ? axisValue(state.gamepad, 1) : 0,
    state.gamepad ? axisValue(state.gamepad, state.rightAxes[0]) : 0,
    state.gamepad ? axisValue(state.gamepad, state.rightAxes[1]) : 0,
  ));
}

document.querySelectorAll(".nav-link").forEach((button) => {
  button.addEventListener("click", () => switchView(button.dataset.view));
});
document.querySelectorAll("[data-go]").forEach((button) => {
  button.addEventListener("click", () => switchView(button.dataset.go));
});
document.querySelectorAll(".level-start[data-level]").forEach((button) => {
  button.addEventListener("click", () => startLevel(Number(button.dataset.level)));
});
document.querySelectorAll(".stick-level-start").forEach((button) => {
  button.addEventListener("click", () => startStickLevel(Number(button.dataset.stickLevel)));
});
$("controller-select").addEventListener("change", (event) => {
  state.selectedIndex = Number(event.target.value);
  state.gamepad = navigator.getGamepads()[state.selectedIndex] || null;
  if (state.gamepad) configureAxisSelectors(state.gamepad);
  updateConnection();
});
$("right-x-axis").addEventListener("change", (event) => setRightAxis("x", event.target.value));
$("right-y-axis").addEventListener("change", (event) => setRightAxis("y", event.target.value));
$("calibrate-right").addEventListener("click", startRightStickCalibration);
$("calibrate-dpad").addEventListener("click", startDpadCalibration);
$("music-toggle").addEventListener("click", () => { void toggleMusic(); });
$("voice-toggle").addEventListener("click", toggleVoice);
$("motorcycle-start").addEventListener("click", startMotorcycleRide);
$("lean-start").addEventListener("click", startLeanGame);
window.addEventListener("keydown", (event) => updateMotorcycleKeys(event, true));
window.addEventListener("keyup", (event) => updateMotorcycleKeys(event, false));
window.addEventListener("blur", () => {
  rideState.keys.clear();
  leanGame.keyboardValue = 0;
});
$("connect-button").addEventListener("click", () => {
  if (!("getGamepads" in navigator)) {
    $("connection-detail").textContent = "This browser does not support the Gamepad API. Try a current version of Chrome or Edge.";
    return;
  }
  listGamepads();
  if (!state.gamepad) {
    $("connection-detail").textContent = "No controller yet. Connect it, then press any button and try again.";
  }
});
$("reset-button").addEventListener("click", () => {
  state.traces.left = [];
  state.traces.right = [];
  state.centers.left = [];
  state.centers.right = [];
  state.frameIntervals = [];
  drawSticks(0, 0, 0, 0);
});
window.addEventListener("gamepadconnected", listGamepads);
window.addEventListener("gamepaddisconnected", listGamepads);
window.addEventListener("resize", () => {
  if (document.querySelector("#motorcycle-view").classList.contains("active")) {
    resizeMotorcycleCanvas();
  }
  if (document.querySelector("#lean-view").classList.contains("active")) {
    resizeLeanCanvas();
  }
  if (state.gamepad) drawSticks(
    axisValue(state.gamepad, 0), axisValue(state.gamepad, 1),
    axisValue(state.gamepad, state.rightAxes[0]), axisValue(state.gamepad, state.rightAxes[1]),
  );
});
const hasAudioContext = Boolean(window.AudioContext || window.webkitAudioContext);
const hasSpeechSynthesis = Boolean(window.speechSynthesis && window.SpeechSynthesisUtterance);
$("music-toggle").disabled = !hasAudioContext;
$("voice-toggle").disabled = !hasSpeechSynthesis;
if (!hasAudioContext || !hasSpeechSynthesis) {
  $("audio-status").textContent = "Some audio features are unavailable in this browser.";
}
updateAudioButtons();
renderLevelCards();
renderStickLevelCards();
listGamepads();
drawSticks(0, 0, 0, 0);
requestAnimationFrame(animationFrame);
