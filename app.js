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
};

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
    $("calibrate-right").disabled = false;
    $("calibration-status").textContent = "Axis mapping";
    if (state.level.active !== null) {
      state.level.active = null;
      state.level.progress = 0;
      $("level-session-status").textContent = "PAUSED";
      $("level-feedback").textContent = "Controller disconnected. Reconnect it to start again.";
      $("level-hold-fill").style.width = "0%";
      $("level-hold-time").textContent = "0.0 / 2.0 SEC";
    }
    updateTriggers(0, 0);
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
    const target = definition.targets[key];
    const row = $(`level-${key}-row`);
    row.hidden = !target;
    if (!target) continue;

    const percentage = value * 100;
    const inRange = percentage >= target.min && percentage <= target.max;
    row.classList.toggle("in-range", inRange);
    $(`level-${key}-value`).textContent = `${Math.round(percentage)}%`;
    $(`level-${key}-fill`).style.width = `${percentage}%`;
    $(`level-${key}-band`).style.left = `${target.min}%`;
    $(`level-${key}-band`).style.width = `${target.max - target.min}%`;
    $(`level-${key}-range`).textContent = `Target ${target.min}–${target.max}%`;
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
}

function updateLevelChallenge(lt, rt, timestamp) {
  if (state.level.active === null) return;

  const definition = levels[state.level.active];
  renderLevelTargets(lt, rt, definition);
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
      ? `Level ${finished + 2} is ready when you are.`
      : "All levels completed.";
    renderLevelCards();
  } else {
    $("level-feedback").textContent = inRange
      ? "Steady… keep holding inside the target band."
      : "Adjust the active trigger(s) until each value is in range.";
  }
}

function updateButtons(pad) {
  const padButtons = pad?.buttons ?? [];
  const raw8BitDo = Boolean(pad) && pad.mapping !== "standard" &&
    pad.id.toLowerCase().includes("2dc8") &&
    pad.id.toLowerCase().includes("301b");
  const buttonIndexes = raw8BitDo
    ? { 0: 0, 1: 1, 2: 3, 3: 4, 4: 5, 5: 6, 8: 8, 9: 9, 10: 10, 11: 11, 12: 12, 13: 13, 14: 14, 15: 15 }
    : Object.fromEntries(padButtons.map((_, index) => [index, index]));
  const pressed = padButtons.filter((button) => button.pressed || button.value > 0.5).length;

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
  $("pressed-count").textContent = String(pressed);
  $("quick-buttons").textContent = `${pressed} active`;
  $("button-summary").textContent = `${pressed} pressed`;
  $("button-status-number").textContent = String(pressed).padStart(2, "0");
  $("last-pressed").textContent = state.lastPressed;
  $("hold-value").textContent = state.lastButtonValue;
}

function drawStick(canvas, x, y, points) {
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
  drawStick($("left-canvas"), lx, ly, state.traces.left);
  drawStick($("right-canvas"), rx, ry, state.traces.right);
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
      updateLevelChallenge(lt, rt, timestamp);
      updateButtons(pad);
    } else {
      listGamepads();
    }
  }
  requestAnimationFrame(animationFrame);
}

function switchView(name) {
  document.querySelectorAll(".nav-link").forEach((button) => {
    button.classList.toggle("active", button.dataset.view === name);
  });
  document.querySelectorAll(".view-panel").forEach((panel) => {
    panel.classList.toggle("active", panel.id === `${name}-view`);
  });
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
document.querySelectorAll(".level-start").forEach((button) => {
  button.addEventListener("click", () => startLevel(Number(button.dataset.level)));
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
  if (state.gamepad) drawSticks(
    axisValue(state.gamepad, 0), axisValue(state.gamepad, 1),
    axisValue(state.gamepad, state.rightAxes[0]), axisValue(state.gamepad, state.rightAxes[1]),
  );
});
renderLevelCards();
listGamepads();
drawSticks(0, 0, 0, 0);
requestAnimationFrame(animationFrame);
