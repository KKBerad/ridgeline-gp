// ai.js — the five rival drivers. Each follows the centreline with a
// personal lateral offset and a personal pace; each reads the curvature
// ahead to brake for corners, and a gentle rubber band keeps the field
// close for a whole race without ever making the order feel fixed.

export const RIVALS = [
  { name: 'VOLT', color: '#f2b01e', accent: '#26221a', style: 'wedge', pace: 0.985, aggression: 0.7 },
  { name: 'MIRA', color: '#d8443c', accent: '#f5ede0', style: 'round', pace: 0.965, aggression: 0.45 },
  { name: 'OKTO', color: '#3e7cb1', accent: '#dcebf5', style: 'wing', pace: 0.95, aggression: 0.55 },
  { name: 'JUNO', color: '#4caf7d', accent: '#17352a', style: 'wedge', pace: 0.93, aggression: 0.35 },
  { name: 'PIXA', color: '#9b59c9', accent: '#efe4f7', style: 'round', pace: 0.905, aggression: 0.6 },
];

export function makeDriver(car, spec, seedPhase) {
  return {
    car,
    pace: spec.pace,
    aggression: spec.aggression,
    phase: seedPhase,
    laneOffset: 0,
    laneTimer: 0,
  };
}

// Corner speed from curvature: the sharper the bend, the slower the target.
function cornerTargetSpeed(track, index, pace) {
  let worst = 0;
  for (let k = 0; k < 26; k += 3) {
    const c = Math.abs(track.points[(index + k) % track.count].curvature);
    const discounted = c * (1 - k / 40);
    if (discounted > worst) worst = discounted;
  }
  const sharp = Math.min(worst * 5.2, 1);
  return (335 - sharp * 205) * pace;
}

export function driveAI(driver, dt, track, playerCar, raceTime) {
  const car = driver.car;
  driver.laneTimer -= dt;
  if (driver.laneTimer <= 0) {
    driver.laneTimer = 1.6 + driver.aggression * 1.8;
    // Wander between lanes; swing wider when close behind the player to
    // set up an overtake instead of sitting on their bumper.
    const nearPlayer = Math.hypot(playerCar.x - car.x, playerCar.y - car.y) < 130;
    const swing = nearPlayer ? 30 : 20;
    driver.laneOffset = Math.sin(raceTime * 0.35 + driver.phase) * swing;
  }
  const lookAhead = 7 + Math.floor(Math.abs(car.speed) / 26);
  const targetIndex = (car.trackIndex + lookAhead) % track.count;
  const tp = track.points[targetIndex];
  const tx = tp.x + tp.lx * driver.laneOffset;
  const ty = tp.y + tp.ly * driver.laneOffset;
  const desired = Math.atan2(ty - car.y, tx - car.x);
  let diff = desired - car.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const steer = Math.max(-1, Math.min(1, diff * 2.6));

  // Rubber band: rivals a long way behind gain a little pace, rivals a
  // long way ahead ease off a touch. Progress units are centreline samples.
  const gap = playerCar.totalProgress - car.totalProgress;
  const band = Math.max(-0.045, Math.min(0.06, gap / track.count * 0.05));
  const target = cornerTargetSpeed(track, car.trackIndex, driver.pace + band);

  let throttle = 0;
  let brake = false;
  if (car.speed < target - 6) throttle = 1;
  else if (car.speed > target + 16) brake = true;
  else throttle = 0.35;

  // A rival right on another car's tail lifts instead of piling in.
  const aheadX = car.x + Math.cos(car.angle) * 40;
  const aheadY = car.y + Math.sin(car.angle) * 40;
  if (Math.hypot(playerCar.x - aheadX, playerCar.y - aheadY) < 26 && car.speed > playerCar.speed) {
    throttle = 0;
    if (car.speed > playerCar.speed + 26) brake = true;
  }
  return { steer, throttle, brake, handbrake: false };
}
