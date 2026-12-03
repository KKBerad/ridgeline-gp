// car.js — car physics and car drawing, shared by the player and the AI.
// Physics is the classic arcade split: velocity is decomposed into a
// forward and a lateral part each step; grip bleeds the lateral part away,
// and the handbrake lowers grip so the car slides into a drift.

import { lateralOffset, nearestIndex } from './track.js';

export const CAR_LENGTH = 34;
export const CAR_WIDTH = 17;
const MAX_SPEED = 335;          // px per second on tarmac, ~ 218 km/h on the HUD scale
const MAX_REVERSE = 90;
const ENGINE_FORCE = 300;
const BRAKE_FORCE = 420;
const DRAG = 0.55;
const GRASS_DRAG = 1.9;
const GRASS_MAX_SPEED = 130;
const GRIP = 9.5;               // lateral velocity killed per second
const DRIFT_GRIP = 2.1;

export function makeCar(spec, x, y, angle) {
  return {
    name: spec.name,
    color: spec.color,
    accent: spec.accent,
    style: spec.style,          // silhouette variant: 'wedge' | 'round' | 'wing'
    x, y, angle,
    vx: 0, vy: 0,
    steer: 0,
    throttle: 0,
    braking: false,
    handbrake: false,
    speed: 0,                   // signed forward speed, px/s
    driftAmount: 0,             // 0..1, drives smoke, skid marks and the HUD
    offTrack: false,
    trackIndex: 0,
    lapProgress: 0,             // centreline samples covered this lap
    totalProgress: 0,           // samples covered in the whole race
    lap: 1,
    lapStartTime: 0,
    lastLapTime: null,
    bestLapTime: null,
    finished: false,
    finishTime: null,
    isPlayer: false,
  };
}

export function speedKmh(car) {
  return Math.round(Math.abs(car.speed) * 0.65);
}

// One physics step. `input` is {steer:-1..1, throttle:0..1, brake, handbrake}.
export function stepCar(car, input, dt, track, effects) {
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const lx = -fy;
  const ly = fx;
  let forward = car.vx * fx + car.vy * fy;
  let lateral = car.vx * lx + car.vy * ly;

  car.trackIndex = nearestIndex(track, car.x, car.y, car.trackIndex);
  const offset = Math.abs(lateralOffset(track, car.trackIndex, car.x, car.y));
  car.offTrack = offset > track.roadHalfWidth - 4;

  // Steering bites harder at low speed and fades at the top end; reversing flips it.
  const speedRatio = Math.min(Math.abs(forward) / 120, 1);
  const steerRate = 2.45 * speedRatio * (1 - Math.min(Math.abs(forward) / MAX_SPEED, 1) * 0.38);
  car.steer = input.steer;
  if (forward !== 0) car.angle += input.steer * steerRate * dt * Math.sign(forward);

  // Engine, brakes and drag along the forward axis.
  if (input.throttle > 0) forward += ENGINE_FORCE * input.throttle * dt;
  if (input.brake) {
    if (forward > 12) forward -= BRAKE_FORCE * dt;
    else forward = Math.max(forward - ENGINE_FORCE * 0.55 * dt, -MAX_REVERSE);
  }
  const drag = car.offTrack ? GRASS_DRAG : DRAG;
  forward -= forward * drag * dt * (car.offTrack ? 1 : Math.abs(forward) / MAX_SPEED);
  const cap = car.offTrack ? GRASS_MAX_SPEED : MAX_SPEED;
  forward = Math.max(-MAX_REVERSE, Math.min(cap, forward));

  // Grip: the handbrake trades grip for slide angle.
  const grip = input.handbrake ? DRIFT_GRIP : GRIP;
  lateral -= lateral * Math.min(grip * dt, 1);
  car.driftAmount = Math.min(Math.abs(lateral) / 130, 1);

  const nfx = Math.cos(car.angle);
  const nfy = Math.sin(car.angle);
  car.vx = nfx * forward + -nfy * lateral;
  car.vy = nfy * forward + nfx * lateral;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = forward;
  car.throttle = input.throttle;
  car.braking = input.brake;
  car.handbrake = input.handbrake;

  if (effects) {
    if (car.driftAmount > 0.32 && Math.abs(forward) > 60) effects.skid(car);
    if (car.offTrack && Math.abs(forward) > 50) effects.dust(car);
  }
}

// Car-to-car contact: soft circles that push apart and trade a little speed.
export function collideCars(a, b, effects) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const minDist = 30;
  if (dist === 0 || dist >= minDist) return;
  const push = (minDist - dist) / 2;
  const nx = dx / dist;
  const ny = dy / dist;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rel < 0) {
    const impulse = -rel * 0.55;
    a.vx -= nx * impulse;
    a.vy -= ny * impulse;
    b.vx += nx * impulse;
    b.vy += ny * impulse;
    if (effects && rel < -70) effects.sparks((a.x + b.x) / 2, (a.y + b.y) / 2);
  }
}

// Progress bookkeeping: wraps the centreline index into lap counts and
// keeps a monotone total so the running order is a single comparison.
export function updateProgress(car, track, now, totalLaps) {
  const idx = car.trackIndex;
  let delta = idx - car.lapProgress;
  if (delta < -track.count / 2) {
    // Crossed the start line forwards. The grid sits behind the line, so
    // the first crossing only starts the clock for lap 1; later crossings
    // complete a lap.
    car.lapProgress = idx;
    if (!car.finished) {
      if (car.lapStartTime > 0) {
        const lapTime = now - car.lapStartTime;
        car.lastLapTime = lapTime;
        if (car.bestLapTime === null || lapTime < car.bestLapTime) car.bestLapTime = lapTime;
        if (car.lap >= totalLaps) {
          car.finished = true;
          car.finishTime = now;
        } else {
          car.lap += 1;
        }
      }
      car.lapStartTime = now;
    }
  } else if (delta > track.count / 2) {
    car.lapProgress = idx; // crossed backwards; no lap change
  } else {
    car.lapProgress = idx;
  }
  car.totalProgress = (car.lap - 1) * track.count + idx;
  if (car.finished) car.totalProgress += track.count;
}

// Draws one car centred on the origin, nose pointing +x. Three silhouettes
// (wedge, round, wing) keep the field told apart at a glance, per the brief.
export function drawCar(ctx, car) {
  const L = CAR_LENGTH;
  const W = CAR_WIDTH;
  ctx.save();
  ctx.rotate(car.angle);
  // Tyres.
  ctx.fillStyle = '#15161a';
  const tw = 5;
  const th = 9;
  for (const [tx, ty] of [[-L * 0.32, -W / 2 - 1], [L * 0.3, -W / 2 - 1], [-L * 0.32, W / 2 - th + 5], [L * 0.3, W / 2 - th + 5]]) {
    ctx.fillRect(tx, ty, th, tw + 1);
  }
  // Body by silhouette.
  ctx.fillStyle = car.color;
  ctx.beginPath();
  if (car.style === 'wedge') {
    ctx.moveTo(L / 2 + 3, 0);
    ctx.lineTo(L * 0.1, -W / 2);
    ctx.lineTo(-L / 2, -W / 2 + 2);
    ctx.lineTo(-L / 2, W / 2 - 2);
    ctx.lineTo(L * 0.1, W / 2);
    ctx.closePath();
  } else if (car.style === 'round') {
    ctx.ellipse(0, 0, L / 2 + 1, W / 2, 0, 0, Math.PI * 2);
  } else {
    ctx.moveTo(L / 2, 0);
    ctx.lineTo(L * 0.05, -W / 2 - 1);
    ctx.lineTo(-L / 2, -W / 2 + 1);
    ctx.lineTo(-L / 2, W / 2 - 1);
    ctx.lineTo(L * 0.05, W / 2 + 1);
    ctx.closePath();
  }
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
  // Racing stripe / accent panel.
  ctx.fillStyle = car.accent;
  if (car.style === 'round') {
    ctx.beginPath();
    ctx.ellipse(-1, 0, L * 0.3, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillRect(-L * 0.34, -3.2, L * 0.62, 6.4);
  }
  // Cockpit.
  ctx.fillStyle = '#101319';
  ctx.beginPath();
  ctx.ellipse(L * 0.02, 0, 7.5, 5.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(140,200,235,0.85)';
  ctx.beginPath();
  ctx.ellipse(L * 0.06, 0, 4.4, 3.4, 0, 0, Math.PI * 2);
  ctx.fill();
  // Rear wing on the 'wing' silhouette, nose cone on all.
  if (car.style === 'wing') {
    ctx.fillStyle = car.accent;
    ctx.fillRect(-L / 2 - 2, -W / 2 - 2, 4.5, W + 4);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.moveTo(L / 2 + 3, 0);
  ctx.lineTo(L / 2 - 4, -2.4);
  ctx.lineTo(L / 2 - 4, 2.4);
  ctx.closePath();
  ctx.fill();
  // Brake lights while braking.
  if (car.braking) {
    ctx.fillStyle = '#ff2d2d';
    ctx.fillRect(-L / 2 - 1.5, -W / 2 + 1.5, 2.4, 4);
    ctx.fillRect(-L / 2 - 1.5, W / 2 - 5.5, 2.4, 4);
  }
  ctx.restore();
}
