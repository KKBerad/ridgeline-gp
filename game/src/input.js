// input.js — keyboard input for the player car.
// Arrows or WASD drive, Space is the handbrake, R restarts, Enter starts.

export function makeInput() {
  const keys = new Set();
  const pressed = new Set();
  const down = (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!keys.has(e.code)) pressed.add(e.code);
    keys.add(e.code);
  };
  const up = (e) => keys.delete(e.code);
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', () => keys.clear());

  const has = (...codes) => codes.some((c) => keys.has(c));
  return {
    // The driving input in the shape car.js stepCar consumes.
    drive() {
      let steer = 0;
      if (has('ArrowLeft', 'KeyA')) steer -= 1;
      if (has('ArrowRight', 'KeyD')) steer += 1;
      return {
        steer,
        throttle: has('ArrowUp', 'KeyW') ? 1 : 0,
        brake: has('ArrowDown', 'KeyS'),
        handbrake: has('Space'),
      };
    },
    // One-shot key presses since the last call (start / restart).
    takePress(code) {
      const hit = pressed.has(code);
      pressed.delete(code);
      return hit;
    },
    clearPresses() {
      pressed.clear();
    },
  };
}
