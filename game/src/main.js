// main.js — Ridgeline GP: boots the game, owns the race state machine
// (title -> countdown -> racing -> finished), spawns the grid, steps the
// physics at a fixed rate, and wires input, audio, rendering and the HUD
// together. A "?shot=N" URL stages a deterministic scene for screenshots.

import { TRACK, buildScenery } from './track.js';
import { makeCar, stepCar, collideCars, updateProgress } from './car.js';
import { RIVALS, makeDriver, driveAI } from './ai.js';
import { makeInput } from './input.js';
import { makeAudio } from './audio.js';
import { makeRenderer } from './render.js';
import { drawHud, drawCountdown, drawCentreMessage, drawTitle, drawResults } from './hud.js';

const TOTAL_LAPS = 3;
const PLAYER_SPEC = { name: 'YOU', color: '#12b5cb', accent: '#ffd23f', style: 'wing' };

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let viewW = 0;
let viewH = 0;
function resize() {
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  canvas.width = viewW;
  canvas.height = viewH;
}
window.addEventListener('resize', resize);
resize();

const track = TRACK;
const scenery = buildScenery(track);
const renderer = makeRenderer(track, scenery);
const input = makeInput();
const audio = makeAudio();

const state = {
  mode: 'title', // 'title' | 'countdown' | 'racing' | 'finished'
  time: 0,
  raceTime: 0,
  countdown: 0,
  lastCountStep: 4,
  centreMessage: null,
  centreMessageUntil: 0,
  cars: [],
  drivers: [],
  track,
  totalLaps: TOTAL_LAPS,
};

function gridSlot(slot) {
  const row = Math.floor(slot / 2);
  const idx = (track.startIndex - 12 - row * 11 + track.count) % track.count;
  const p = track.points[idx];
  const side = slot % 2 === 0 ? 1 : -1;
  return {
    x: p.x + p.lx * side * 26,
    y: p.y + p.ly * side * 26,
    angle: Math.atan2(p.ty, p.tx),
    index: idx,
  };
}

function buildField() {
  const specs = [RIVALS[0], RIVALS[1], RIVALS[2], PLAYER_SPEC, RIVALS[3], RIVALS[4]];
  state.cars = specs.map((spec, slot) => {
    const pos = gridSlot(slot);
    const car = makeCar(spec, pos.x, pos.y, pos.angle);
    car.trackIndex = pos.index;
    car.lapProgress = pos.index;
    car.totalProgress = pos.index - track.count; // behind the line: lap 0 territory
    car.isPlayer = spec === PLAYER_SPEC;
    return car;
  });
  state.drivers = state.cars
    .filter((car) => !car.isPlayer)
    .map((car, i) => makeDriver(car, RIVALS.find((r) => r.name === car.name), i * 1.7 + 0.6));
}
buildField();

function playerCar() {
  return state.cars.find((car) => car.isPlayer);
}

function startRace() {
  buildField();
  state.mode = 'countdown';
  state.countdown = 3.2;
  state.lastCountStep = 4;
  state.raceTime = 0;
  const player = playerCar();
  renderer.snapCameraTo(player.x, player.y);
  audio.unlock();
}

function beginRacing() {
  state.mode = 'racing';
  state.raceTime = 0;
  audio.countBeep(true);
}

function stepRace(dt) {
  state.raceTime += dt;
  const player = playerCar();
  for (const car of state.cars) {
    let carInput;
    if (car.isPlayer && state.mode === 'racing') {
      carInput = input.drive();
    } else if (car.isPlayer && state.mode === 'finished') {
      if (!car.botDriver) car.botDriver = makeDriver(car, { pace: 0.97, aggression: 0.4 }, 2.2);
      carInput = driveAI(car.botDriver, dt, track, state.cars[0], state.raceTime);
    } else {
      const driver = state.drivers.find((d) => d.car === car);
      carInput = driveAI(driver, dt, track, player, state.raceTime);
    }
    const prevLap = car.lap;
    const prevFinished = car.finished;
    stepCar(car, carInput, dt, track, renderer.effects);
    if (car.driftAmount > 0.45 && Math.abs(car.speed) > 70) renderer.effects.smoke(car);
    updateProgress(car, track, state.raceTime, TOTAL_LAPS);
    if (car.isPlayer) {
      if (!prevFinished && car.finished) {
        state.mode = 'finished';
        state.centreMessage = null;
        audio.finishJingle();
      } else if (car.lap > prevLap) {
        audio.lapJingle();
        if (car.lap === TOTAL_LAPS) {
          state.centreMessage = 'FINAL LAP';
          state.centreMessageUntil = state.time + 2.2;
        }
      }
    }
  }
  for (let i = 0; i < state.cars.length; i++) {
    for (let j = i + 1; j < state.cars.length; j++) {
      collideCars(state.cars[i], state.cars[j], renderer.effects);
    }
  }
}

function frame(nowMs) {
  requestAnimationFrame(frame);
  const now = nowMs / 1000;
  if (state.lastNow === undefined) state.lastNow = now;
  let dt = Math.min(now - state.lastNow, 0.1);
  state.lastNow = now;
  state.time += dt;

  if (state.mode === 'countdown') {
    state.countdown -= dt;
    const step = Math.ceil(state.countdown);
    if (step < state.lastCountStep && step >= 1) {
      state.lastCountStep = step;
      audio.countBeep(false);
    }
    if (state.countdown <= 0) beginRacing();
  } else if (state.mode === 'racing' || state.mode === 'finished') {
    // Fixed-step physics: two substeps per 60fps frame keep the cars
    // stable when the tab's frame rate wobbles.
    const steps = Math.max(1, Math.round(dt / (1 / 120)));
    const h = dt / steps;
    for (let s = 0; s < steps; s++) stepRace(h);
  }

  const player = playerCar();
  if (state.mode === 'title') {
    const start = track.points[track.startIndex];
    renderer.snapCameraTo(start.x + 150 + Math.sin(state.time * 0.12) * 46, start.y - 120);
    renderer.camera.zoom = 1.02;
  } else {
    renderer.updateCamera(player, dt, viewW, viewH);
  }
  renderer.updateParticles(dt);
  renderer.draw(ctx, state, viewW, viewH);

  if (state.mode === 'title') drawTitle(ctx, state, viewW, viewH);
  if (state.mode === 'countdown') {
    drawHud(ctx, state, viewW, viewH);
    drawCountdown(ctx, state, viewW, viewH);
  }
  if (state.mode === 'racing') {
    drawHud(ctx, state, viewW, viewH);
    if (state.centreMessage && state.time < state.centreMessageUntil) {
      drawCentreMessage(ctx, state.centreMessage, '', viewW, viewH);
    }
  }
  if (state.mode === 'finished') drawResults(ctx, state, viewW, viewH);
  audio.update(player);

  if (input.takePress('Enter') && state.mode === 'title') startRace();
  if (input.takePress('KeyR') && (state.mode === 'finished' || state.mode === 'racing')) startRace();
}

// ---- Screenshot staging -------------------------------------------------
// "?shot=1" title over the grid, "?shot=2" mid-race action, "?shot=3" a
// drift through the hairpin, "?shot=4" the results screen. Each scene is
// produced by the game's own simulation at a fixed step, so a screenshot
// is a real render of the game, never a mock-up.
function stageShot(n) {
  const player = playerCar();
  const bot = makeDriver(player, { pace: 1.0, aggression: 0.5 }, 1.1);
  const simStep = (seconds, playerDrive) => {
    const h = 1 / 60;
    const steps = Math.round(seconds / h);
    for (let s = 0; s < steps; s++) {
      state.raceTime += h;
      state.time += h;
      for (const car of state.cars) {
        const carInput = car.isPlayer
          ? playerDrive(car, h)
          : driveAI(state.drivers.find((d) => d.car === car), h, track, player, state.raceTime);
        stepCar(car, carInput, h, track, renderer.effects);
        updateProgress(car, track, state.raceTime, TOTAL_LAPS);
      }
      for (let i = 0; i < state.cars.length; i++) {
        for (let j = i + 1; j < state.cars.length; j++) collideCars(state.cars[i], state.cars[j], null);
      }
      renderer.updateParticles(h);
    }
  };
  const botDrive = (car, h) => driveAI(bot, h, track, state.cars[1], state.raceTime);
  // Keep the staged camera inside the world, as updateCamera does live,
  // so a screenshot never shows the void beyond the world's edge.
  const clampCamera = () => {
    const cam = renderer.camera;
    const halfW = viewW / 2 / cam.zoom;
    const halfH = viewH / 2 / cam.zoom;
    cam.x = Math.max(halfW - 60, Math.min(track.worldWidth - halfW + 60, cam.x));
    cam.y = Math.max(halfH - 60, Math.min(track.worldHeight - halfH + 60, cam.y));
  };

  if (n === 1) {
    state.mode = 'title';
    const start = track.points[track.startIndex];
    renderer.snapCameraTo(start.x + 170, start.y - 110);
    renderer.camera.zoom = 1.05;
  } else if (n === 2) {
    state.mode = 'racing';
    simStep(26, botDrive);
    state.mode = 'racing';
    renderer.updateCamera(player, 0.5, viewW, viewH);
    renderer.snapCameraTo(player.x + player.vx * 0.42, player.y + player.vy * 0.42);
    clampCamera();
  } else if (n === 3) {
    state.mode = 'racing';
    // Run to the hairpin, then hold a handbrake drift for the camera.
    simStep(9, botDrive);
    const driftDrive = (car, h) => {
      const base = driveAI(bot, h, track, state.cars[1], state.raceTime);
      return { ...base, handbrake: Math.abs(car.speed) > 120, throttle: 1 };
    };
    simStep(1.4, driftDrive);
    renderer.camera.zoom = 1.18;
    renderer.snapCameraTo(player.x + player.vx * 0.3, player.y + player.vy * 0.3);
    clampCamera();
  } else if (n === 4) {
    state.mode = 'racing';
    let guard = 0;
    while (!player.finished && guard++ < 60 * 240) {
      simStep(0.5, botDrive);
    }
    state.mode = 'finished';
    renderer.updateCamera(player, 0.5, viewW, viewH);
  }
  renderer.draw(ctx, state, viewW, viewH);
  if (state.mode === 'title') drawTitle(ctx, state, viewW, viewH);
  else if (state.mode === 'finished') drawResults(ctx, state, viewW, viewH);
  else drawHud(ctx, state, viewW, viewH);
  document.title = `shot-${n}-ready`;
}

// A read-only handle for automated play-testing in a real browser.
window.__race = state;

const shotParam = new URLSearchParams(window.location.search).get('shot');
if (shotParam) {
  stageShot(Number(shotParam));
} else {
  requestAnimationFrame(frame);
}
