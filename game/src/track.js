// track.js — the Sunset Ridge circuit: a closed loop defined by control
// points, smoothed into a Catmull-Rom spline and sampled into a centreline.
// Everything else (rendering, physics, AI, lap timing) reads the geometry
// from here: centreline points, edge points, curvature and the start line.

import { makeRng } from './random.js';

// Control points of the circuit, drawn clockwise. The shape is deliberately
// memorable: a fast opening sweep, a tight hairpin at the top, a downhill
// S through the middle and a long final corner onto the start straight.
const CONTROL_POINTS = [
  [300, 900], [760, 940], [1240, 900], [1560, 760],
  [1620, 520], [1420, 380], [1180, 430], [1040, 300],
  [1120, 150], [880, 90], [640, 170], [470, 120],
  [300, 240], [210, 470], [330, 640], [250, 790],
];

export const TRACK = buildTrack();

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function buildTrack() {
  const roadHalfWidth = 52;
  const samplesPerSegment = 26;
  const n = CONTROL_POINTS.length;
  const centre = [];
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL_POINTS[(i - 1 + n) % n];
    const p1 = CONTROL_POINTS[i];
    const p2 = CONTROL_POINTS[(i + 1) % n];
    const p3 = CONTROL_POINTS[(i + 2) % n];
    for (let s = 0; s < samplesPerSegment; s++) {
      centre.push(catmullRom(p0, p1, p2, p3, s / samplesPerSegment));
    }
  }
  const count = centre.length;
  const points = centre.map(([x, y], i) => {
    const [px, py] = centre[(i - 1 + count) % count];
    const [nx, ny] = centre[(i + 1) % count];
    let tx = nx - px;
    let ty = ny - py;
    const len = Math.hypot(tx, ty) || 1;
    tx /= len;
    ty /= len;
    // Left normal of the direction of travel.
    const lx = -ty;
    const ly = tx;
    return {
      x, y, tx, ty, lx, ly,
      leftX: x + lx * roadHalfWidth,
      leftY: y + ly * roadHalfWidth,
      rightX: x - lx * roadHalfWidth,
      rightY: y - ly * roadHalfWidth,
      dist: 0,
      curvature: 0,
    };
  });
  // Cumulative distance along the lap and a smoothed curvature per point,
  // which the AI uses to decide where to brake.
  let total = 0;
  for (let i = 0; i < count; i++) {
    const a = points[i];
    const b = points[(i + 1) % count];
    a.dist = total;
    total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  for (let i = 0; i < count; i++) {
    const a = points[(i - 4 + count) % count];
    const b = points[(i + 4) % count];
    const cross = a.tx * b.ty - a.ty * b.tx;
    points[i].curvature = cross;
  }
  return {
    points,
    count,
    roadHalfWidth,
    totalLength: total,
    worldWidth: 1850,
    worldHeight: 1080,
    startIndex: 0,
  };
}

// Index of the centreline point nearest to (x, y), searching a window
// around the last known index so per-frame cost stays tiny.
export function nearestIndex(track, x, y, hint, windowSize = 18) {
  const { points, count } = track;
  let best = hint;
  let bestDist = Infinity;
  for (let k = -windowSize; k <= windowSize; k++) {
    const i = (hint + k + count) % count;
    const dx = points[i].x - x;
    const dy = points[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  return best;
}

// Signed lateral offset of a position from the centreline at index i:
// positive means the car sits to the left of the direction of travel.
export function lateralOffset(track, i, x, y) {
  const p = track.points[i];
  return (x - p.x) * p.lx + (y - p.y) * p.ly;
}

// Scenery placed once with a fixed seed: trees, tyre stacks and the
// grandstand by the start line. Kept clear of the road itself.
export function buildScenery(track) {
  const rng = makeRng(20261203);
  const items = [];
  const clearOfRoad = (x, y) => {
    for (let i = 0; i < track.count; i += 6) {
      const p = track.points[i];
      const dx = p.x - x;
      const dy = p.y - y;
      if (dx * dx + dy * dy < 130 * 130) return false;
    }
    return x > 30 && y > 30 && x < track.worldWidth - 30 && y < track.worldHeight - 30;
  };
  let guard = 0;
  while (items.length < 90 && guard++ < 3000) {
    const x = 40 + rng() * (track.worldWidth - 80);
    const y = 40 + rng() * (track.worldHeight - 80);
    if (!clearOfRoad(x, y)) continue;
    items.push({ kind: 'tree', x, y, r: 13 + rng() * 15, shade: rng() });
  }
  // Tyre stacks hug the outside of the three sharpest corners.
  const sharp = [...track.points.keys()]
    .sort((a, b) => Math.abs(track.points[b].curvature) - Math.abs(track.points[a].curvature))
    .filter((idx, pos, arr) => arr.slice(0, pos).every((other) => Math.abs(other - idx) > 30))
    .slice(0, 3);
  for (const idx of sharp) {
    const p = track.points[idx];
    const side = p.curvature > 0 ? -1 : 1;
    for (let s = 0; s < 5; s++) {
      const along = track.points[(idx + s * 3 - 6 + track.count) % track.count];
      items.push({
        kind: 'tyres',
        x: along.x + along.lx * side * (track.roadHalfWidth + 16),
        y: along.y + along.ly * side * (track.roadHalfWidth + 16),
        r: 9,
        shade: s % 2,
      });
    }
  }
  // The grandstand sits beside the start straight, on the side away from
  // the circuit's centre so it never overlaps the road.
  const anchor = track.points[(track.startIndex + 10) % track.count];
  let cx = 0;
  let cy = 0;
  for (const p of track.points) {
    cx += p.x;
    cy += p.y;
  }
  cx /= track.count;
  cy /= track.count;
  const toCentre = (cx - anchor.x) * anchor.lx + (cy - anchor.y) * anchor.ly;
  const side = toCentre > 0 ? -1 : 1;
  items.push({
    kind: 'grandstand',
    x: anchor.x + anchor.lx * side * (track.roadHalfWidth + 84),
    y: anchor.y + anchor.ly * side * (track.roadHalfWidth + 84),
    angle: Math.atan2(anchor.ty, anchor.tx),
    r: 0,
    shade: 0,
  });
  return items;
}
