// hud.js — the interface, drawn on the canvas edges so it never sits on
// the road: lap counter and position top-left, timing tower under it,
// race clock and lap times top-right, a big speed readout bottom-right,
// a minimap bottom-left, and the centre messages (countdown, final lap,
// results) that only appear when they mean something.

import { speedKmh } from './car.js';

export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !isFinite(seconds)) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(10,12,16,0.62)';
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.stroke();
}

function ordinal(n) {
  return ['1st', '2nd', '3rd', '4th', '5th', '6th'][n - 1] ?? `${n}th`;
}

export function drawHud(ctx, state, viewW, viewH) {
  const player = state.cars.find((car) => car.isPlayer);
  const standings = [...state.cars].sort((a, b) => b.totalProgress - a.totalProgress);
  const playerPos = standings.indexOf(player) + 1;
  ctx.textBaseline = 'alphabetic';

  // Lap + position, top-left.
  panel(ctx, 16, 16, 196, 86);
  ctx.fillStyle = '#ffd23f';
  ctx.font = '700 30px system-ui, sans-serif';
  ctx.fillText(`LAP ${Math.min(player.lap, state.totalLaps)}/${state.totalLaps}`, 30, 55);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 24px system-ui, sans-serif';
  ctx.fillText(ordinal(playerPos), 30, 88);
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.font = '500 15px system-ui, sans-serif';
  ctx.fillText(`of ${state.cars.length}`, 92, 88);
  if (player.driftAmount > 0.35) {
    ctx.fillStyle = '#7ee2ff';
    ctx.font = '700 17px system-ui, sans-serif';
    ctx.fillText('DRIFT!', 128, 55);
  }

  // Timing tower under the lap panel: the whole field, gaps in seconds
  // of track distance at the leader's pace.
  panel(ctx, 16, 112, 196, 24 + standings.length * 21);
  ctx.font = '600 14px system-ui, sans-serif';
  standings.forEach((car, i) => {
    const y = 112 + 24 + i * 21;
    const gapSamples = standings[0].totalProgress - car.totalProgress;
    const gap = i === 0 ? 'Interval' : `+${(gapSamples / 52).toFixed(1)}`;
    ctx.fillStyle = car.isPlayer ? '#ffd23f' : 'rgba(255,255,255,0.88)';
    ctx.fillText(`${i + 1}  ${car.name}`, 28, y);
    ctx.textAlign = 'right';
    ctx.fillText(car.finished ? 'FIN' : gap, 200, y);
    ctx.textAlign = 'left';
  });

  // Race clock + lap times, top-right.
  panel(ctx, viewW - 232, 16, 216, 86);
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.font = '500 13px system-ui, sans-serif';
  ctx.fillText('TIME', viewW - 218, 38);
  ctx.fillText('LAST', viewW - 218, 62);
  ctx.fillText('BEST', viewW - 218, 86);
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 16px ui-monospace, monospace';
  ctx.textAlign = 'right';
  ctx.fillText(formatTime(state.raceTime), viewW - 30, 38);
  ctx.fillText(formatTime(player.lastLapTime), viewW - 30, 62);
  ctx.fillStyle = '#7ee2ff';
  ctx.fillText(formatTime(player.bestLapTime), viewW - 30, 86);
  ctx.textAlign = 'left';

  // Speed readout, bottom-right: a big number and a bar.
  panel(ctx, viewW - 232, viewH - 108, 216, 92);
  const kmh = speedKmh(player);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 46px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(String(kmh), viewW - 78, viewH - 56);
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.fillText('km/h', viewW - 28, viewH - 56);
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(viewW - 218, viewH - 40, 188, 9);
  ctx.fillStyle = player.offTrack ? '#e0a458' : '#ffd23f';
  ctx.fillRect(viewW - 218, viewH - 40, 188 * Math.min(kmh / 218, 1), 9);
  if (player.offTrack) {
    ctx.fillStyle = '#e0a458';
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillText('OFF TRACK', viewW - 218, viewH - 48);
  }

  drawMinimap(ctx, state, 16, viewH - 138, 168, 122);
}

function drawMinimap(ctx, state, x, y, w, h) {
  const track = state.track;
  panel(ctx, x, y, w, h);
  const scale = Math.min((w - 18) / track.worldWidth, (h - 18) / track.worldHeight);
  const ox = x + (w - track.worldWidth * scale) / 2;
  const oy = y + (h - track.worldHeight * scale) / 2;
  ctx.beginPath();
  track.points.forEach((p, i) => {
    if (i === 0) ctx.moveTo(ox + p.x * scale, oy + p.y * scale);
    else ctx.lineTo(ox + p.x * scale, oy + p.y * scale);
  });
  ctx.closePath();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 3;
  ctx.stroke();
  for (const car of state.cars) {
    ctx.fillStyle = car.isPlayer ? '#ffd23f' : car.color;
    ctx.beginPath();
    ctx.arc(ox + car.x * scale, oy + car.y * scale, car.isPlayer ? 4 : 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawCountdown(ctx, state, viewW, viewH) {
  const step = Math.ceil(state.countdown);
  // Three start lights that fill in, then green on GO.
  const lit = 3 - step;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(viewW / 2 - 52 + i * 52, 96, 19, 0, Math.PI * 2);
    ctx.fillStyle = state.countdown <= 0 ? '#39d353' : i < lit ? '#e5484d' : 'rgba(20,20,24,0.75)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 64px system-ui, sans-serif';
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 8;
  const label = state.countdown <= 0 ? 'GO!' : String(step);
  ctx.strokeText(label, viewW / 2, viewH * 0.34);
  ctx.fillText(label, viewW / 2, viewH * 0.34);
  ctx.textAlign = 'left';
}

export function drawCentreMessage(ctx, text, sub, viewW, viewH) {
  ctx.textAlign = 'center';
  ctx.font = '800 52px system-ui, sans-serif';
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 8;
  ctx.strokeText(text, viewW / 2, viewH * 0.36);
  ctx.fillStyle = '#ffd23f';
  ctx.fillText(text, viewW / 2, viewH * 0.36);
  if (sub) {
    ctx.font = '600 20px system-ui, sans-serif';
    ctx.lineWidth = 5;
    ctx.strokeText(sub, viewW / 2, viewH * 0.36 + 34);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(sub, viewW / 2, viewH * 0.36 + 34);
  }
  ctx.textAlign = 'left';
}

export function drawTitle(ctx, state, viewW, viewH) {
  ctx.fillStyle = 'rgba(8,10,14,0.45)';
  ctx.fillRect(0, 0, viewW, viewH);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23f';
  ctx.font = '900 76px system-ui, sans-serif';
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.lineWidth = 10;
  ctx.strokeText('RIDGELINE GP', viewW / 2, viewH * 0.3);
  ctx.fillText('RIDGELINE GP', viewW / 2, viewH * 0.3);
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 22px system-ui, sans-serif';
  ctx.fillText('Sunset Ridge Circuit · 3 laps · 6 cars', viewW / 2, viewH * 0.3 + 40);
  panel(ctx, viewW / 2 - 265, viewH * 0.52, 530, 128);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = '500 18px system-ui, sans-serif';
  ctx.fillText('Drive:  ↑ ↓ ← →  or  W A S D', viewW / 2, viewH * 0.52 + 38);
  ctx.fillText('Handbrake / drift:  SPACE      Brake early for the hairpin', viewW / 2, viewH * 0.52 + 68);
  ctx.fillText('Grass is slow. Rubbing is racing — but it costs speed.', viewW / 2, viewH * 0.52 + 98);
  ctx.fillStyle = '#ffd23f';
  ctx.font = '800 26px system-ui, sans-serif';
  ctx.fillText('Press ENTER to race', viewW / 2, viewH * 0.52 + 168);
  ctx.textAlign = 'left';
}

export function drawResults(ctx, state, viewW, viewH) {
  ctx.fillStyle = 'rgba(8,10,14,0.55)';
  ctx.fillRect(0, 0, viewW, viewH);
  const standings = [...state.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });
  const player = state.cars.find((car) => car.isPlayer);
  const playerPos = standings.indexOf(player) + 1;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23f';
  ctx.font = '900 54px system-ui, sans-serif';
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.lineWidth = 8;
  const headline = playerPos === 1 ? 'YOU WIN!' : `YOU FINISH ${ordinal(playerPos).toUpperCase()}`;
  ctx.strokeText(headline, viewW / 2, viewH * 0.2);
  ctx.fillText(headline, viewW / 2, viewH * 0.2);
  panel(ctx, viewW / 2 - 250, viewH * 0.27, 500, 52 + standings.length * 30);
  ctx.font = '600 18px system-ui, sans-serif';
  standings.forEach((car, i) => {
    const y = viewH * 0.27 + 40 + i * 30;
    ctx.fillStyle = car.isPlayer ? '#ffd23f' : 'rgba(255,255,255,0.92)';
    ctx.textAlign = 'left';
    ctx.fillText(`${i + 1}.  ${car.name}`, viewW / 2 - 228, y);
    ctx.textAlign = 'right';
    ctx.fillText(car.finished ? formatTime(car.finishTime) : `best ${formatTime(car.bestLapTime)}`, viewW / 2 + 228, y);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 19px system-ui, sans-serif';
  ctx.fillText(`Your best lap: ${formatTime(player.bestLapTime)}`, viewW / 2, viewH * 0.27 + 76 + standings.length * 30);
  ctx.fillStyle = '#ffd23f';
  ctx.font = '800 23px system-ui, sans-serif';
  ctx.fillText('Press R to race again', viewW / 2, viewH * 0.27 + 112 + standings.length * 30);
  ctx.textAlign = 'left';
}
