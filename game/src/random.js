// random.js — a tiny seeded random number generator (mulberry32).
// The trackside scenery is placed with a fixed seed so the circuit looks
// identical on every load: the game never depends on Math.random.

export function makeRng(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randRange(rng, min, max) {
  return min + rng() * (max - min);
}

export function randPick(rng, list) {
  return list[Math.floor(rng() * list.length) % list.length];
}
