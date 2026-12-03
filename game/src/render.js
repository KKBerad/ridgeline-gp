// render.js — everything that draws the world: a pre-rendered static
// layer (grass, kerbs, asphalt, start line, scenery), a persistent
// skid-mark layer, particles for dust / smoke / sparks, the cars, and a
// camera that looks ahead of the player and breathes with speed.

import { drawCar } from './car.js';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function traceCentreline(ctx, track) {
  const pts = track.points;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

function drawStartLine(ctx, track) {
  const p = track.points[track.startIndex];
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(Math.atan2(p.ty, p.tx));
  const half = track.roadHalfWidth;
  const cell = (half * 2) / 8;
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 8; col++) {
      ctx.fillStyle = (row + col) % 2 === 0 ? '#f4f4f4' : '#17181c';
      ctx.fillRect(-cell + row * cell, -half + col * cell, cell, cell);
    }
  }
  ctx.restore();
}

function drawSceneryItem(ctx, item) {
  if (item.kind === 'tree') {
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath();
    ctx.ellipse(item.x + 4, item.y + 6, item.r, item.r * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5d3a1a';
    ctx.fillRect(item.x - 2, item.y - 2, 4, 7);
    ctx.fillStyle = item.shade > 0.5 ? '#2e6b27' : '#35792c';
    ctx.beginPath();
    ctx.arc(item.x, item.y, item.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = item.shade > 0.5 ? '#3f8a34' : '#489c3b';
    ctx.beginPath();
    ctx.arc(item.x - item.r * 0.25, item.y - item.r * 0.25, item.r * 0.62, 0, Math.PI * 2);
    ctx.fill();
  } else if (item.kind === 'tyres') {
    ctx.fillStyle = item.shade ? '#e8e8e8' : '#c8352c';
    ctx.beginPath();
    ctx.arc(item.x, item.y, item.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#22242a';
    ctx.beginPath();
    ctx.arc(item.x, item.y, item.r * 0.45, 0, Math.PI * 2);
    ctx.fill();
  } else if (item.kind === 'grandstand') {
    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate(item.angle);
    ctx.fillStyle = '#6b4a2f';
    ctx.fillRect(-95, -30, 190, 60);
    ctx.fillStyle = '#8a5a36';
    ctx.fillRect(-95, -30, 190, 10);
    const crowd = ['#e8e3d5', '#c84b41', '#e8b23a', '#4a7fb5', '#e8e3d5', '#58a05c'];
    for (let row = 0; row < 4; row++) {
      for (let i = 0; i < 30; i++) {
        ctx.fillStyle = crowd[(i * 7 + row * 3) % crowd.length];
        ctx.fillRect(-90 + i * 6, -16 + row * 11, 3.6, 5);
      }
    }
    ctx.fillStyle = '#3c3f47';
    ctx.fillRect(-102, -40, 204, 8);
    ctx.restore();
  }
}

function paintStaticLayer(track, scenery) {
  const layer = makeCanvas(track.worldWidth, track.worldHeight);
  const ctx = layer.getContext('2d');
  // Sunset grass: warm base with mowed diagonal bands and worn patches.
  const grad = ctx.createLinearGradient(0, 0, track.worldWidth, track.worldHeight);
  grad.addColorStop(0, '#4a8438');
  grad.addColorStop(0.55, '#3f7a30');
  grad.addColorStop(1, '#356b2b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, track.worldWidth, track.worldHeight);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, track.worldWidth, track.worldHeight);
  ctx.clip();
  ctx.rotate(-0.35);
  for (let x = -track.worldHeight; x < track.worldWidth + track.worldHeight; x += 92) {
    if ((x / 92) % 2 === 0) {
      ctx.fillStyle = 'rgba(255,255,220,0.05)';
      ctx.fillRect(x, -track.worldHeight, 46, track.worldHeight * 3);
    }
  }
  ctx.restore();

  // Shoulder, then red/white kerbs, then asphalt.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  traceCentreline(ctx, track);
  ctx.strokeStyle = '#9aa0a3';
  ctx.lineWidth = track.roadHalfWidth * 2 + 18;
  ctx.stroke();
  traceCentreline(ctx, track);
  ctx.strokeStyle = '#c8352c';
  ctx.lineWidth = track.roadHalfWidth * 2 + 10;
  ctx.stroke();
  traceCentreline(ctx, track);
  ctx.strokeStyle = '#f2f0ea';
  ctx.lineWidth = track.roadHalfWidth * 2 + 10;
  ctx.setLineDash([30, 30]);
  ctx.lineDashOffset = 15;
  ctx.stroke();
  ctx.setLineDash([]);
  traceCentreline(ctx, track);
  ctx.strokeStyle = '#3b3e45';
  ctx.lineWidth = track.roadHalfWidth * 2;
  ctx.stroke();
  // Edge lines just inside the asphalt.
  for (const side of ['left', 'right']) {
    ctx.beginPath();
    track.points.forEach((p, i) => {
      const inset = track.roadHalfWidth - 5;
      const x = p.x + p.lx * inset * (side === 'left' ? 1 : -1);
      const y = p.y + p.ly * inset * (side === 'left' ? 1 : -1);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.strokeStyle = 'rgba(240,240,235,0.8)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  // Centre dashes and corner chevrons.
  traceCentreline(ctx, track);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 4;
  ctx.setLineDash([24, 40]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(255,210,63,0.75)';
  for (let i = 20; i < track.count; i += 20) {
    const p = track.points[i];
    if (Math.abs(p.curvature) < 0.16) continue;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.atan2(p.ty, p.tx));
    for (let s = 0; s < 2; s++) {
      ctx.beginPath();
      ctx.moveTo(-6 + s * 13, -11);
      ctx.lineTo(5 + s * 13, 0);
      ctx.lineTo(-6 + s * 13, 11);
      ctx.lineTo(-1 + s * 13, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
  drawStartLine(ctx, track);
  // Grid slots behind the line.
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.lineWidth = 2;
  for (let slot = 0; slot < 6; slot++) {
    const idx = (track.startIndex - 12 - Math.floor(slot / 2) * 11 + track.count) % track.count;
    const p = track.points[idx];
    const side = slot % 2 === 0 ? 1 : -1;
    ctx.save();
    ctx.translate(p.x + p.lx * side * 26, p.y + p.ly * side * 26);
    ctx.rotate(Math.atan2(p.ty, p.tx));
    ctx.strokeRect(-19, -11, 38, 22);
    ctx.restore();
  }
  for (const item of scenery) drawSceneryItem(ctx, item);
  return layer;
}

export function makeRenderer(track, scenery) {
  const staticLayer = paintStaticLayer(track, scenery);
  const skidLayer = makeCanvas(track.worldWidth, track.worldHeight);
  const skidCtx = skidLayer.getContext('2d');
  const particles = [];
  const lastRear = new Map();

  const effects = {
    skid(car) {
      const backX = car.x - Math.cos(car.angle) * 11;
      const backY = car.y - Math.sin(car.angle) * 11;
      const lx = -Math.sin(car.angle);
      const ly = Math.cos(car.angle);
      skidCtx.strokeStyle = `rgba(18,18,20,${0.24 * car.driftAmount})`;
      skidCtx.lineWidth = 4.4;
      skidCtx.lineCap = 'round';
      for (const side of [-1, 1]) {
        const key = `${car.name}:${side}`;
        const x = backX + lx * side * 8;
        const y = backY + ly * side * 8;
        const old = lastRear.get(key);
        if (old) {
          skidCtx.beginPath();
          skidCtx.moveTo(old.x, old.y);
          skidCtx.lineTo(x, y);
          skidCtx.stroke();
        }
        lastRear.set(key, { x, y });
      }
    },
    dust(car) {
      if (particles.length > 260) return;
      particles.push({
        kind: 'dust',
        x: car.x - Math.cos(car.angle) * 14 + (Math.random() - 0.5) * 10,
        y: car.y - Math.sin(car.angle) * 14 + (Math.random() - 0.5) * 10,
        vx: -car.vx * 0.12 + (Math.random() - 0.5) * 22,
        vy: -car.vy * 0.12 + (Math.random() - 0.5) * 22,
        life: 0.55,
        age: 0,
        size: 5 + Math.random() * 6,
      });
    },
    smoke(car) {
      if (particles.length > 260) return;
      particles.push({
        kind: 'smoke',
        x: car.x - Math.cos(car.angle) * 12,
        y: car.y - Math.sin(car.angle) * 12,
        vx: (Math.random() - 0.5) * 16,
        vy: (Math.random() - 0.5) * 16,
        life: 0.7,
        age: 0,
        size: 6 + Math.random() * 7,
      });
    },
    sparks(x, y) {
      for (let i = 0; i < 7; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 40 + Math.random() * 90;
        particles.push({
          kind: 'spark', x, y,
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
          life: 0.32, age: 0, size: 2,
        });
      }
    },
  };

  const camera = { x: 0, y: 0, zoom: 1 };
  function updateCamera(player, dt, viewW, viewH) {
    const speedRatio = Math.min(Math.abs(player.speed) / 335, 1);
    const lookX = player.x + player.vx * 0.42;
    const lookY = player.y + player.vy * 0.42;
    const targetZoom = 1.12 - speedRatio * 0.3;
    const blend = Math.min(dt * 4.5, 1);
    camera.x += (lookX - camera.x) * blend;
    camera.y += (lookY - camera.y) * blend;
    camera.zoom += (targetZoom - camera.zoom) * Math.min(dt * 2, 1);
    // Keep the view inside the world where the world is bigger than the view.
    const halfW = viewW / 2 / camera.zoom;
    const halfH = viewH / 2 / camera.zoom;
    camera.x = Math.max(halfW - 60, Math.min(track.worldWidth - halfW + 60, camera.x));
    camera.y = Math.max(halfH - 60, Math.min(track.worldHeight - halfH + 60, camera.y));
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  function draw(ctx, state, viewW, viewH) {
    ctx.fillStyle = '#2c5a24';
    ctx.fillRect(0, 0, viewW, viewH);
    ctx.save();
    ctx.translate(viewW / 2, viewH / 2);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);
    ctx.drawImage(staticLayer, 0, 0);
    ctx.drawImage(skidLayer, 0, 0);
    for (const p of particles) {
      const fade = 1 - p.age / p.life;
      if (p.kind === 'spark') {
        ctx.fillStyle = `rgba(255,196,64,${fade})`;
        ctx.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
      } else {
        ctx.fillStyle = p.kind === 'dust'
          ? `rgba(168,142,96,${0.35 * fade})`
          : `rgba(225,225,228,${0.4 * fade})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1 + p.age * 1.6), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const ordered = [...state.cars].sort((a, b) => a.totalProgress - b.totalProgress);
    for (const car of ordered) {
      ctx.save();
      ctx.translate(car.x, car.y);
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(3, 5, 19, 10, car.angle, 0, Math.PI * 2);
      ctx.fill();
      drawCar(ctx, car);
      ctx.restore();
      if (car.isPlayer) {
        // A soft marker ring so the player's car is never lost in the pack.
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(car.x, car.y, 27 + Math.sin(state.time * 5) * 2, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
    // Speed vignette: the frame edges darken as the player goes faster.
    const player = state.cars.find((car) => car.isPlayer) ?? state.cars[0];
    const speedRatio = Math.min(Math.abs(player.speed) / 335, 1);
    if (speedRatio > 0.45) {
      const v = ctx.createRadialGradient(viewW / 2, viewH / 2, viewH * 0.42, viewW / 2, viewH / 2, viewH * 0.85);
      v.addColorStop(0, 'rgba(20,10,0,0)');
      v.addColorStop(1, `rgba(20,10,0,${(speedRatio - 0.45) * 0.5})`);
      ctx.fillStyle = v;
      ctx.fillRect(0, 0, viewW, viewH);
    }
  }

  return { effects, camera, updateCamera, updateParticles, draw, snapCameraTo(x, y) { camera.x = x; camera.y = y; } };
}
